import logging
import os
import re
from collections import deque
from dataclasses import dataclass
from functools import cached_property
from threading import Lock

import numpy as np
from pydantic import BaseModel, Field

from app.core.config import settings
from app.services.interview_grammar import find_grammar_suggestions

SAMPLE_RATE = 16_000
FILLERS = {"um", "umm", "uh", "uhh", "erm", "er", "hmm", "ah", "uhm", "mm"}
# Whisper drops disfluencies unless the prompt shows them, so the prompt keeps "um"/"uh" in the transcript.
DISFLUENT_PROMPT = "Umm, so, uh, I mean, like, you know, I was, hmm, working on it. Uh, basically, yeah."
# Words that are fine in a sentence but often used as verbal crutches (counted separately from fillers).
CRUTCH_WORDS = {"basically", "actually", "literally", "honestly", "like", "so", "right", "okay"}
CRUTCH_PHRASES = {("you", "know"), ("i", "mean"), ("kind", "of"), ("sort", "of")}
SLOW_WPM = 110
FAST_WPM = 170
TONE_LABELS = {"neu": "neutral", "hap": "upbeat", "ang": "intense", "sad": "subdued"}
logger = logging.getLogger(__name__)


class Word(BaseModel):
    text: str
    start_ms: int
    end_ms: int
    filler: bool
    probability: float = Field(default=1.0, exclude=True)


class Tone(BaseModel):
    label: str
    probability: float
    distribution: list[float] = Field(default_factory=list, exclude=True)


@dataclass
class AudioFeatures:
    words: list[Word]
    tone: Tone | None = None
    level_variation: float = 0.0
    clipped_fraction: float = 0.0


class AudioModels:
    def __init__(self):
        self.speech_lock = Lock()
        self.tone_lock = Lock()
        self.status: dict[str, str] = {}

    def warm(self, kind: str):
        lock = self.speech_lock if kind == "speech" else self.tone_lock
        with lock:
            try:
                if kind == "speech":
                    _ = self.whisper
                else:
                    _ = self.tone_classifier
                self.status[kind] = "ready"
            except Exception as error:
                self.status[kind] = f"error: {type(error).__name__}: {str(error)[:160]}"
                logger.exception("Could not preload interview %s model", kind)

    @cached_property
    def whisper(self):
        from faster_whisper import WhisperModel
        from huggingface_hub.errors import LocalEntryNotFoundError

        options = {"device": "cpu", "compute_type": "int8", "cpu_threads": min(4, os.cpu_count() or 1),
                   "download_root": str(settings.interview_model_cache)}
        try:
            return WhisperModel(settings.interview_whisper_model, local_files_only=True, **options)
        except LocalEntryNotFoundError:
            return WhisperModel(settings.interview_whisper_model, **options)

    @cached_property
    def tone_classifier(self):
        import torch
        from transformers import AutoFeatureExtractor, AutoModelForAudioClassification

        torch.set_num_threads(min(4, os.cpu_count() or 1))
        model_id = settings.interview_tone_model
        cache = str(settings.interview_model_cache)
        try:
            extractor = AutoFeatureExtractor.from_pretrained(model_id, cache_dir=cache, local_files_only=True)
            model = AutoModelForAudioClassification.from_pretrained(model_id, cache_dir=cache, local_files_only=True)
        except OSError:
            extractor = AutoFeatureExtractor.from_pretrained(model_id, cache_dir=cache)
            model = AutoModelForAudioClassification.from_pretrained(model_id, cache_dir=cache)
        model.eval()
        return extractor, model

    def transcribe(self, audio: np.ndarray, offset_ms: int, start_ms: int, end_ms: int, previous_end_ms: int):
        with self.speech_lock:
            segments, _ = self.whisper.transcribe(
                audio, language="en", beam_size=1, word_timestamps=True, vad_filter=True,
                initial_prompt=DISFLUENT_PROMPT,
                vad_parameters={"min_silence_duration_ms": 400}, condition_on_previous_text=False,
            )
            words = []
            for segment in segments:
                for word in segment.words or []:
                    text = word.word.strip()
                    begin = max(0, offset_ms + round(word.start * 1000))
                    end = min(end_ms, offset_ms + round(word.end * 1000))
                    if text and end > start_ms and end > begin and begin >= previous_end_ms - 50:
                        normalized = re.sub(r"[^a-z]", "", text.lower())
                        words.append(Word(text=text, start_ms=begin, end_ms=end, filler=normalized in FILLERS,
                                          probability=word.probability))
            return words

    def classify_tone(self, audio: np.ndarray):
        import torch

        with self.tone_lock, torch.inference_mode():
            extractor, model = self.tone_classifier
            inputs = extractor(audio, sampling_rate=SAMPLE_RATE, return_tensors="pt")
            probabilities = model(**inputs).logits.softmax(dim=-1)[0]
            index = int(probabilities.argmax().item())
            label = model.config.id2label[index]
            return Tone(label=TONE_LABELS.get(label, label), probability=round(float(probabilities[index]), 3),
                        distribution=probabilities.tolist())


models = AudioModels()


class AudioAnalysis:
    def __init__(self):
        self.speech_errors = 0
        self.tone_failed = False
        self.confidence = deque(maxlen=4)
        self.fluency = deque(maxlen=4)
        self.reset_speech()
        self.reset_tone()

    def reset_speech(self):
        self.last_word_end = 0
        self.previous_words: list[Word] = []
        self.fluency.clear()

    @property
    def speech_failed(self) -> bool:
        return self.speech_errors >= 3

    def reset_tone(self):
        self.confidence.clear()
        self.previous_tone: list[float] = []

    def speech(self, pcm: bytes, context: bytes, start_ms: int, end_ms: int):
        signal = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
        frames = signal[: signal.size // 320 * 320].reshape(-1, 320)
        rms = np.sqrt(np.mean(frames ** 2, axis=1))
        active = rms[rms >= 0.006]
        if active.size < 10 or self.speech_failed:
            return AudioFeatures([])

        prefix = np.frombuffer(context, dtype="<i2").astype(np.float32) / 32768
        try:
            words = models.transcribe(
                np.concatenate((prefix, signal)), start_ms - round(prefix.size / 16),
                start_ms, end_ms, self.last_word_end,
            )
        except Exception:
            logger.exception("Interview speech inference failed")
            self.speech_errors += 1
            return AudioFeatures([])
        self.speech_errors = 0
        if words:
            self.last_word_end = words[-1].end_ms
        return AudioFeatures(
            words,
            level_variation=float(np.std(active) / np.mean(active)),
            clipped_fraction=float(np.mean(np.abs(signal) >= 0.98)),
        )

    def vocal_tone(self, pcm: bytes, words: list[Word], start_ms: int):
        if self.tone_failed or not words or not settings.interview_tone_enabled:
            return None
        speech_start = max(0, words[0].start_ms - start_ms - 80) * 32
        speech_end = (words[-1].end_ms - start_ms + 80) * 32
        signal = np.frombuffer(pcm[speech_start:speech_end], dtype="<i2").astype(np.float32) / 32768
        if signal.size < SAMPLE_RATE // 2:
            return None
        try:
            return models.classify_tone(signal)
        except Exception:
            logger.exception("Interview vocal tone inference failed")
            self.tone_failed = True
            return None

    def speech_metrics(self, analysis: AudioFeatures, start_ms: int, end_ms: int):
        words = analysis.words
        fillers = sum(word.filler for word in words)
        prior = self.previous_words
        combined = prior + words
        grammar = find_grammar_suggestions(combined, len(prior)) if words else []
        adjacent = prior[-1:] + words
        pauses = sum(750 <= after.start_ms - before.end_ms <= 5000
                     for before, after in zip(adjacent, adjacent[1:]))
        if words:
            self.previous_words = combined[-2:]
        self.fluency.append((len(words) - fillers, end_ms - start_ms, pauses))
        word_count = sum(item[0] for item in self.fluency)
        observed_ms = sum(item[1] for item in self.fluency)
        pace = round(word_count * 60_000 / observed_ms) if word_count else None
        return {
            "words": words, "fillers": fillers, "grammar": grammar,
            "rolling_wpm": pace if not self.speech_failed else None,
            "rolling_pauses": sum(item[2] for item in self.fluency),
            "pause_count": pauses,
        }

    def delivery_score(self, analysis: AudioFeatures):
        words = analysis.words
        fillers = sum(word.filler for word in words)
        current_tone = analysis.tone.distribution if analysis.tone else []
        if len(words) >= 3 and analysis.tone is not None:
            # Tone stability compares distributions without rewarding any tone category.
            speaking_span = max(800, words[-1].end_ms - words[0].start_ms)
            speaking_rate = len(words) * 60_000 / speaking_span
            pacing = max(0.0, 1 - abs(speaking_rate - 150) / 160)
            steadiness = max(0.0, 1 - analysis.level_variation / 1.5)
            articulation = max(0.0, 1 - 2 * fillers / len(words) - 10 * analysis.clipped_fraction)
            score = 0.30 * pacing + 0.30 * steadiness + 0.40 * articulation
            if self.previous_tone and len(self.previous_tone) == len(current_tone):
                change = sum(abs(previous - current) for previous, current in zip(self.previous_tone, current_tone)) / 2
                score = 0.90 * score + 0.10 * (1 - change)
            self.confidence.append(100 * score)
        else:
            self.confidence.append(None)
        self.previous_tone = current_tone
        scores = [score for score in self.confidence if score is not None]
        return round(sum(scores) / len(scores)) if scores and words and analysis.tone else None


def _norm(text: str) -> str:
    return re.sub(r"[^a-z']", "", text.lower())


def find_crutches(words: list[Word], previous: list[Word] | None = None) -> list[Word]:
    """Verbal crutches such as sentence-initial "so", "basically" or "you know," (not ordinary uses)."""
    context = (previous or [])[-1:]
    combined = context + words
    found = []
    for index in range(len(context), len(combined)):
        word = combined[index]
        before = combined[index - 1] if index else None
        after = combined[index + 1] if index + 1 < len(combined) else None
        text = _norm(word.text)
        sentence_start = before is None or bool(re.search(r"[.!?]$", before.text)) or word.start_ms - before.end_ms > 700
        comma_after = word.text.rstrip().endswith(",")
        if before is not None and (_norm(before.text), text) in CRUTCH_PHRASES and (comma_after or text in {"know", "mean"}):
            if text in {"know", "mean"} and not (comma_after or after is None or sentence_start):
                continue
            found.append(Word(text=f"{before.text.strip(',')} {word.text}", start_ms=before.start_ms, end_ms=word.end_ms,
                              filler=False))
            continue
        if text in {"basically", "actually", "literally", "honestly"}:
            found.append(word)
        elif text == "like" and (comma_after or (before is not None and before.text.rstrip().endswith(","))):
            found.append(word)
        elif text in {"so", "okay", "right"} and sentence_start and (comma_after or text == "so"):
            found.append(word)
    return found


def count_repetitions(words: list[Word], previous: list[Word] | None = None) -> int:
    """Immediate word repeats such as "I I think" (stammer or restart), ignoring fillers."""
    spoken = [w for w in (previous or [])[-1:] + words if not w.filler]
    return sum(1 for a, b in zip(spoken, spoken[1:]) if _norm(a.text) and _norm(a.text) == _norm(b.text)
               and _norm(a.text) not in {"that", "had", "very"} and b.start_ms - a.end_ms < 600)


def pace_band(wpm: int | None) -> str | None:
    if wpm is None:
        return None
    return "too-slow" if wpm < SLOW_WPM else "too-fast" if wpm > FAST_WPM else "good"


def _yin_f0(frame: np.ndarray, sample_rate: int = SAMPLE_RATE, fmin: float = 70, fmax: float = 400,
            threshold: float = 0.15) -> float | None:
    """Fundamental frequency of one frame with the YIN method (None when unvoiced)."""
    tau_min, tau_max = int(sample_rate / fmax), int(sample_rate / fmin)
    if frame.size < tau_max * 2:
        return None
    window = frame.size - tau_max
    diff = np.array([np.sum((frame[:window] - frame[tau:tau + window]) ** 2) for tau in range(tau_max + 1)])
    cumulative = np.cumsum(diff[1:])
    cmnd = np.ones_like(diff)
    cmnd[1:] = diff[1:] * np.arange(1, tau_max + 1) / np.maximum(cumulative, 1e-12)
    candidates = np.where(cmnd[tau_min:] < threshold)[0]
    if not candidates.size:
        return None
    tau = candidates[0] + tau_min
    while tau + 1 <= tau_max and cmnd[tau + 1] < cmnd[tau]:
        tau += 1
    if 0 < tau < tau_max:
        a, b, c = cmnd[tau - 1], cmnd[tau], cmnd[tau + 1]
        shift = (a - c) / (2 * (a - 2 * b + c)) if (a - 2 * b + c) else 0
        tau = tau + shift
    return float(sample_rate / tau)


def voice_features(pcm: bytes) -> dict:
    """Pitch (median Hz, range in semitones), loudness (dBFS) and a monotone flag for one window."""
    signal = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    frame_len, hop = 640, 320  # 40 ms frames every 20 ms
    if signal.size < frame_len:
        return {"pitch": {"median_hz": None, "range_st": None, "monotone": None}, "volume_dbfs": None}
    starts = range(0, signal.size - frame_len + 1, hop)
    rms = np.array([np.sqrt(np.mean(signal[i:i + frame_len] ** 2)) for i in starts])
    active = rms >= 0.01
    volume = round(float(20 * np.log10(np.median(rms[active]) + 1e-9)), 1) if active.sum() >= 10 else None
    pitches = []
    for index, start in enumerate(starts):
        # Every second active frame keeps the CPU cost low (~25 ms per 3 s window).
        if active[index] and index % 2 == 0:
            f0 = _yin_f0(signal[start:start + frame_len])
            if f0 is not None:
                pitches.append(f0)
    if len(pitches) < 12:
        return {"pitch": {"median_hz": None, "range_st": None, "monotone": None}, "volume_dbfs": volume}
    low, mid, high = np.percentile(pitches, [10, 50, 90])
    range_st = float(12 * np.log2(high / low)) if low > 0 else 0.0
    return {"pitch": {"median_hz": round(float(mid)), "range_st": round(range_st, 1), "monotone": range_st < 2.5},
            "volume_dbfs": volume}
