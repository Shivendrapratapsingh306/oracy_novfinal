export const MAX_INTERVIEW_MS = 20 * 60 * 1000;
/** Planned conversation length; the interviewer wraps up around this time. */
export const TARGET_INTERVIEW_MS = 15 * 60 * 1000;

export type Side = "left" | "right";
export type ShoulderAlignment = "level" | "left-high" | "right-high" | "out-of-frame";
export type HeadAlignment = "centered" | Side | "out-of-frame";

export interface FaceCues {
  eyeContact: "camera" | "away" | "eyes-not-visible" | "no-face";
  headTilt: "straight" | Side | "no-face";
  faceDirection: "forward" | Side | "no-face";
  facePosition: "centered" | Side | "high" | "low" | "no-face";
}

export interface HeadPose { yaw: number; pitch: number; roll: number }

/** Upper-body reading from one pose frame (shoulder widths are the unit of distance). */
export interface PostureReading {
  shoulderTiltDeg: number;
  slouchRatio: number;
  lean: "in" | "back" | "neutral";
  upright: boolean;
}

export interface MotionReading {
  /** Mean wrist speed in shoulder widths per second (0 when hands are out of view). */
  wristSpeed: number;
  /** Shoulder midpoint speed in shoulder widths per second. */
  sway: number;
  handToFace: boolean;
  handsVisible: boolean;
}

export interface ExpressionReading {
  smile: boolean;
  browTension: boolean;
  lipPress: boolean;
  neutral: boolean;
  eyesClosed: boolean;
}

export interface VisionFrame {
  atMs: number;
  face: boolean;
  centered: boolean;
  blendshapes: Record<string, number>;
  faceCues: FaceCues;
  shoulders: ShoulderAlignment | "loading" | "unavailable";
  headAlignment: HeadAlignment;
  headPose?: HeadPose;
  /** Calibrated on-camera estimate: null when eyes or face are not usable. */
  onCamera: boolean | null;
  gazeOffsetDeg: number | null;
  posture?: PostureReading;
  motion?: MotionReading;
  expression?: ExpressionReading;
  lighting?: { faceLuma: number; backlit: boolean };
  calibrated: boolean;
}

export type UndertoneLabel = "warm" | "cool" | "neutral";
export type DepthLabel = "light" | "medium" | "tan" | "deep";

export interface ColourSwatch { name: string; hex: string }

export interface AttireResult {
  verdict: "works" | "could-improve" | "poor-lighting" | "no-person";
  reason: string;
  undertone?: UndertoneLabel;
  depth?: DepthLabel;
  garments: string[];
  shirts: ColourSwatch[];
  blazers: ColourSwatch[];
  lightingTip?: string;
}

export type VisionWorkerMessage =
  | { type: "ready" }
  | { type: "frame"; sample: VisionFrame }
  | { type: "calibrated"; ok: boolean }
  | { type: "attire"; result: AttireResult }
  | { type: "error" };

export interface InterviewWord {
  text: string;
  start_ms: number;
  end_ms: number;
  filler: boolean;
}

export interface PitchReading { median_hz: number | null; range_st: number | null; monotone: boolean | null }

export interface InterviewMetrics {
  type: "metrics";
  pitch?: PitchReading;
  volume_dbfs?: number | null;
  pace_band?: "too-slow" | "good" | "too-fast" | null;
  crutches?: InterviewWord[];
  repetitions?: number;
  start_ms: number;
  end_ms: number;
  question_index: number | null;
  rolling_wpm: number | null;
  rolling_pauses: number;
  speech_available: boolean;
  fillers: number;
  words: InterviewWord[];
  grammar: GrammarSuggestion[];
}

export interface GrammarSuggestion {
  start_ms: number;
  end_ms: number;
  original: string;
  suggestion: string;
  explanation: string;
}

export interface InterviewTone {
  type: "tone";
  question_index: number;
  end_ms: number;
  tone: { label: string; probability: number } | null;
  delivery_confidence: number | null;
  tone_available: boolean;
}

export interface InterviewReport {
  type: "report";
  source: "llm" | "measurements";
  summary: string;
  notice: string | null;
  moments: { start_ms: number; end_ms: number; observation: string; next_step: string }[];
  stats?: InterviewReportStats;
  session_id?: string;
}

export interface BodyStats {
  score: number | null;
  eye_contact: { percent: number | null; away_events: number; observed_frames: number };
  posture: { upright_percent: number | null; slouch_percent: number | null; lean_in_percent: number | null; lean_back_percent: number | null; shoulder_tilt_deg: number | null };
  motion: { fidget_seconds: number; hand_to_face: number; nods: number; shakes: number; energy: number | null };
  expression: { smile_percent: number | null; neutral_percent: number | null; brow_tension_percent: number | null; lip_press_percent: number | null; blinks_per_minute: number | null };
  lighting: { face_luma: number | null; backlit_percent: number | null };
}

export interface VoiceStats {
  pitch_median_hz: number | null;
  pitch_range_st: number | null;
  monotone_answers: number;
  volume_dbfs: number | null;
  quiet_percent: number | null;
  pace_bands: { "too-slow": number; good: number; "too-fast": number };
  crutches: number;
  top_crutches: { word: string; count: number }[];
  repetitions: number;
}

interface CameraSignal {
  percent: number | null;
  observed_frames: number;
}

export interface InterviewReportStats {
  overall?: number | null;
  body?: BodyStats;
  voice?: VoiceStats;
  duration_ms: number;
  answered: number;
  drills: string[];
  camera: {
    score: number | null;
    frames: number;
    face_visible_percent: number | null;
    signals: Record<"framing" | "gaze" | "shoulders" | "head", CameraSignal>;
  };
  speech: {
    score: number | null;
    words: number;
    answer_ms: number;
    wpm: number | null;
    fillers: number;
    fillers_per_100_words: number | null;
    pauses: number;
    grammar_count: number;
    grammar_examples: GrammarSuggestion[];
    top_fillers: { word: string; count: number }[];
    tone_windows: number;
    tones: { label: string; percent: number }[];
  };
  answers: {
    question: string;
    words: number;
    answer_ms: number;
    wpm: number | null;
    fillers: number;
    grammar_count: number;
    tone: string | null;
    pace_band?: "too-slow" | "good" | "too-fast" | null;
    pitch_range_st?: number | null;
    eye_contact_percent?: number | null;
    crutches?: number;
  }[];
}

export type InterviewMessage = { type: "ready"; session_id?: string } | InterviewMetrics | InterviewTone | InterviewReport | { type: "error"; message: string };
