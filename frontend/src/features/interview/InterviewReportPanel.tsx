import { Button } from "@/components/Button";
import { AttireTip } from "./CameraCheck";
import type { AttireResult, BodyStats, InterviewReport, InterviewReportStats, VoiceStats } from "./interviewProtocol";

const CAMERA_SIGNALS = [
  ["framing", "Face centered"], ["gaze", "Estimated eye contact"],
  ["shoulders", "Shoulders level"], ["head", "Head straight"],
] as const;

export function formatInterviewTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function Score({ value }: { value: number | null }) {
  return value == null ? <p className="mt-3 text-sm font-medium text-mute">Insufficient data for a score</p> : (
    <div className="mt-2 flex items-baseline gap-2">
      <span className="font-display text-6xl tabular-nums text-ink">{value}</span>
      <span className="text-sm text-mute">/ 100</span>
    </div>
  );
}

function Scorecard({ stats }: { stats: InterviewReportStats }) {
  const { camera, speech } = stats;
  return (
    <div className="mt-6 grid items-start gap-4 md:grid-cols-2">
      <section className="rounded-2xl border border-line bg-paper p-5" aria-labelledby="camera-score-title">
        <h3 id="camera-score-title" className="font-display text-2xl">Holistic appearance</h3>
        <p className="mt-1 text-xs text-mute">Camera presence during answers</p>
        <Score value={camera.score} />
        <dl className="mt-4 space-y-3 text-sm">
          {CAMERA_SIGNALS.map(([key, label]) => {
            const signal = camera.signals[key];
            return (
              <div key={key}>
                <div className="flex justify-between gap-3"><dt>{label}</dt><dd className="font-medium tabular-nums">{signal.percent == null ? "—" : `${signal.percent}%`}</dd></div>
                {signal.percent != null && <meter aria-label={label} min={0} max={100} value={signal.percent} className="mt-1 block w-full" />}
              </div>
            );
          })}
        </dl>
        <p className="mt-4 text-xs text-mute">{camera.frames ? `${camera.frames} frames analyzed${camera.face_visible_percent == null ? "" : ` · face visible in ${camera.face_visible_percent}%`}.` : "No camera frames were analyzed during your answers."}</p>
      </section>

      <section className="rounded-2xl border border-line bg-paper p-5" aria-labelledby="speech-score-title">
        <h3 id="speech-score-title" className="font-display text-2xl">Speech analysis</h3>
        <p className="mt-1 text-xs text-mute">Pace, crutch words, and pauses</p>
        <Score value={speech.score} />
        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div><dt className="text-mute">Average pace</dt><dd className="font-medium">{speech.wpm == null ? "—" : `${speech.wpm} wpm`}</dd></div>
          <div><dt className="text-mute">Crutch words</dt><dd className="font-medium">{speech.words ? (stats.voice?.crutches ?? 0) : "—"}</dd></div>
          <div><dt className="text-mute">Long pauses</dt><dd className="font-medium">{speech.words ? speech.pauses : "—"}</dd></div>
          <div><dt className="text-mute">Possible grammar issues</dt><dd className="font-medium">{speech.words ? speech.grammar_count : "—"}</dd></div>
        </dl>
        {(stats.voice?.top_crutches?.length ?? 0) > 0 && <p className="mt-4 text-xs text-mute">Common crutch words · {stats.voice!.top_crutches.map((item) => `${item.word} ×${item.count}`).join(" · ")}</p>}
        {speech.tones.length > 0 && <p className="mt-2 text-xs text-mute">Vocal tone · {speech.tones.map((tone) => `${tone.label} ${tone.percent}%`).join(" · ")} across {speech.tone_windows} speech {speech.tone_windows === 1 ? "sample" : "samples"}</p>}
        <p className="mt-2 text-xs text-mute">{speech.words} recognized words · {formatInterviewTime(speech.answer_ms)} answer time</p>
      </section>
    </div>
  );
}

const show = (value: number | null | undefined, suffix = "") => (value == null ? "—" : `${value}${suffix}`);

function Row({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/70 py-2 last:border-0">
      <dt className="text-ink/80">{label}{note && <span className="block text-xs text-mute">{note}</span>}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function BodyLanguage({ body }: { body: BodyStats }) {
  return (
    <section className="rounded-2xl border border-line bg-paper p-5" aria-labelledby="body-title">
      <h3 id="body-title" className="font-display text-2xl">Body language</h3>
      <p className="mt-1 text-xs text-mute">Eye contact, posture, movement and expressions while you answered</p>
      <Score value={body.score} />
      <dl className="mt-3 text-sm">
        <Row label="Eye contact" value={show(body.eye_contact.percent, "%")} note={body.eye_contact.away_events ? `${body.eye_contact.away_events} long look-aways (over 2 s)` : undefined} />
        <Row label="Upright posture" value={show(body.posture.upright_percent, "%")} note={body.posture.slouch_percent ? `Slouching ${body.posture.slouch_percent}% of the time` : undefined} />
        <Row label="Leaning" value={body.posture.lean_in_percent || body.posture.lean_back_percent ? `in ${show(body.posture.lean_in_percent, "%")} · back ${show(body.posture.lean_back_percent, "%")}` : "—"} />
        <Row label="Fidgeting" value={`${body.motion.fidget_seconds} s`} note={body.motion.hand_to_face ? `Hand near face in ${body.motion.hand_to_face} readings` : undefined} />
        <Row label="Head nods / shakes" value={`${body.motion.nods} / ${body.motion.shakes}`} />
        <Row label="Smiling" value={show(body.expression.smile_percent, "%")} note={body.expression.neutral_percent != null ? `Neutral face ${body.expression.neutral_percent}%` : undefined} />
        <Row label="Brow tension · lip press" value={`${show(body.expression.brow_tension_percent, "%")} · ${show(body.expression.lip_press_percent, "%")}`} />
        <Row label="Blinks per minute" value={show(body.expression.blinks_per_minute)} />
        {body.lighting.backlit_percent != null && body.lighting.backlit_percent > 20 && <Row label="Backlit" value={`${body.lighting.backlit_percent}%`} note="A light behind you darkens your face" />}
      </dl>
    </section>
  );
}

function Voice({ voice }: { voice: VoiceStats }) {
  const bands = voice.pace_bands;
  const total = bands["too-slow"] + bands.good + bands["too-fast"];
  return (
    <section className="rounded-2xl border border-line bg-paper p-5" aria-labelledby="voice-title">
      <h3 id="voice-title" className="font-display text-2xl">Voice</h3>
      <p className="mt-1 text-xs text-mute">Pitch, loudness, pace and verbal habits</p>
      <dl className="mt-3 text-sm">
        <Row label="Typical pitch" value={show(voice.pitch_median_hz, " Hz")} />
        <Row label="Pitch variety" value={show(voice.pitch_range_st, " semitones")} note={voice.monotone_answers ? `${voice.monotone_answers} answer(s) sounded flat (under 2.5 semitones)` : "Above ~3 semitones sounds lively"} />
        <Row label="Loudness" value={show(voice.volume_dbfs, " dBFS")} note={voice.quiet_percent ? `Quiet in ${voice.quiet_percent}% of your speech` : undefined} />
        <Row label="Pace" value={total ? `${Math.round(100 * bands.good / total)}% in range` : "—"} note={total ? `Too slow ${bands["too-slow"]} · good ${bands.good} · too fast ${bands["too-fast"]} (speech samples; 110–170 wpm is the target)` : undefined} />
        <Row label="Verbal crutches" value={`${voice.crutches}`} note={voice.top_crutches.length ? voice.top_crutches.map((item) => `${item.word} ×${item.count}`).join(" · ") : "basically, like, you know…"} />
        <Row label="Repeated words" value={`${voice.repetitions}`} note="e.g. “I I think”" />
      </dl>
    </section>
  );
}

export function InterviewReportPanel({ report, attire, onPracticeAgain, onDownloadPdf }: { report: InterviewReport; attire?: AttireResult; onPracticeAgain?: () => void; onDownloadPdf?: () => void }) {
  const stats = report.stats;
  return (
    <section className="rounded-2xl border border-line bg-card p-5 sm:p-7" aria-labelledby="report-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-medium text-cobalt">{report.source === "llm" ? "AI coaching" : "Session measurements"}</p>
          <h2 id="report-title" className="font-display text-4xl">Coaching report</h2>
        </div>
        <div className="flex flex-col items-end gap-2">
          {onDownloadPdf && <Button onClick={onDownloadPdf}>Download PDF</Button>}
          {stats && <p className="text-sm text-mute">{formatInterviewTime(stats.duration_ms)} session{stats.answers.length > 0 && ` · ${stats.answered} of ${stats.answers.length} asked questions answered`}</p>}
        </div>
      </div>
      {report.notice && <p role="status" className="mt-3 text-sm text-mute">{report.notice}</p>}
      <p className="mt-3 max-w-3xl text-ink/80">{report.summary}</p>

      {stats && <>
        {stats.overall != null && <p className="mt-4 flex items-baseline gap-3"><span className="font-display text-7xl tabular-nums">{stats.overall}</span><span className="text-sm text-mute">overall practice score / 100 · speech and presence combined, not a hiring prediction</span></p>}
        <Scorecard stats={stats} />
        {(stats.body || stats.voice) && <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
          {stats.body && <BodyLanguage body={stats.body} />}
          {stats.voice && <Voice voice={stats.voice} />}
        </div>}
        {attire && attire.verdict !== "no-person" && <section className="mt-4 rounded-2xl border border-line bg-paper p-5 text-sm">
          <h3 className="mb-2 font-display text-2xl">Outfit colour tip</h3>
          <AttireTip result={attire} />
        </section>}
        <details className="mt-3 text-xs leading-relaxed text-mute">
          <summary className="cursor-pointer font-medium">How practice scores are calculated</summary>
          <p className="mt-2 max-w-3xl">Camera presence weights framing and estimated eye contact at 30% each and shoulder and head alignment at 20% each. Available cues are reweighted and adjusted for face visibility. The speech score weights pace at 50%, fillers at 35%, and longer pauses at 15%. Scores need at least 30 analyzed camera frames with usable cues or 12 recognized words over five seconds. Tone and possible grammar issues are shown separately.</p>
        </details>
        {stats.drills.length > 0 && <section className="mt-6 rounded-2xl bg-cobalt/5 p-5">
          <h3 className="font-display text-2xl">Focus for your next take</h3>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink/80">{stats.drills.map((drill) => <li key={drill}>{drill}</li>)}</ul>
        </section>}
        {stats.answers.length > 0 && <section className="mt-6">
          <h3 className="font-display text-2xl">By question</h3>
          <ol className="mt-3 space-y-3">
            {stats.answers.map((answer, index) => <li key={`${index}-${answer.question}`} className="rounded-xl border border-line p-4">
              <h4 className="font-medium text-ink">{answer.question}</h4>
              <p className="mt-2 text-sm text-mute">{answer.words ? [
                `${answer.words} words`, formatInterviewTime(answer.answer_ms),
                answer.wpm == null ? null : `${answer.wpm} wpm`,
                answer.crutches ? `${answer.crutches} crutch ${answer.crutches === 1 ? "word" : "words"}` : null,
                `${answer.grammar_count} grammar ${answer.grammar_count === 1 ? "flag" : "flags"}`,
                answer.tone ? `${answer.tone} tone` : null,
                answer.pace_band === "too-fast" ? "too fast" : answer.pace_band === "too-slow" ? "too slow" : null,
                answer.eye_contact_percent != null ? `eye contact ${answer.eye_contact_percent}%` : null,
                answer.crutches ? `${answer.crutches} crutch words` : null,
              ].filter(Boolean).join(" · ") : "No answer speech recognized"}</p>
            </li>)}
          </ol>
        </section>}
        {stats.speech.grammar_examples.length > 0 && <section className="mt-6">
          <h3 className="font-display text-2xl">Grammar examples</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {stats.speech.grammar_examples.map((item) => <li key={`${item.start_ms}-${item.end_ms}`} className="rounded-xl border border-line p-3">
              <p><span className="mr-2 font-mono text-xs text-cobalt">{formatInterviewTime(item.start_ms)}</span>“{item.original}” → <strong>“{item.suggestion}”</strong></p>
              <p className="mt-1 text-mute">{item.explanation}</p>
            </li>)}
          </ul>
        </section>}
      </>}

      {report.moments.length > 0 && <section className="mt-6">
        <h3 className="font-display text-2xl">Timestamped coaching</h3>
        <ol className="mt-3 space-y-3">
          {report.moments.map((moment) => <li key={moment.start_ms} className="rounded-xl border border-line p-4">
            <p className="font-mono text-xs font-medium text-cobalt">{formatInterviewTime(moment.start_ms)}–{formatInterviewTime(moment.end_ms)}</p>
            <p className="mt-2 text-ink">{moment.observation}</p>
            <p className="mt-1 text-sm text-mute">{moment.next_step}</p>
          </li>)}
        </ol>
      </section>}
      {onPracticeAgain && <Button variant="outline" className="mt-6" onClick={onPracticeAgain}>Practice again</Button>}
    </section>
  );
}
