import { siteConfig } from "@/lib/site";
import { authFetch } from "@/services/auth";

export async function getHealth(): Promise<{ status: string }> {
  const res = await fetch(`${siteConfig.apiBaseUrl}/health`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return res.json();
}

export interface RoleQuestion { q: string; topic: string; ideal: string }

export interface ResumeAnalysisResult {
  status: "role_match" | "role_mismatch";
  analysis_source: "nlp" | "llm" | "rules";
  resume_skills: string[];
  comparison: {
    supported_role: true;
    target_role: string;
    match_score: number;
    matched_skills: string[];
    missing_skills: string[];
    extracted_skills: string[];
  };
  suggested_roles: {
    role: string;
    match_score: number;
    matched_skills: string[];
    rationale?: string;
  }[];
  /** Output of the backend NLP model (Naive Bayes + TF-IDF), see backend/app/nlp. */
  nlp_analysis?: {
    extracted_skills: { name: string; evidence: string }[];
    relevant_projects: string[];
    experience_summary: string[];
    role_requirements: string[];
    matched_requirements: string[];
    missing_requirements: string[];
    match_score: number;
    fit_rationale: string;
    interview_questions?: RoleQuestion[];
    predicted_role?: string;
    predicted_role_confidence?: number;
    sections_found?: string[];
  };
}

export async function analyzeResume(file: File, targetRole: string): Promise<ResumeAnalysisResult> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("target_role", targetRole);

  const response = await fetch(`${siteConfig.apiBaseUrl}/resumes/analyze`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const errorData = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    throw new Error(
      typeof errorData?.detail === "string"
        ? errorData.detail
        : `Resume analysis failed with status ${response.status}`,
    );
  }

  return response.json() as Promise<ResumeAnalysisResult>;
}

// ---------- Interview sessions (signed-in users) ----------

export interface ResumeContext {
  skills: string[];
  missing_skills: string[];
  projects: string[];
  experience: string[];
  /** Role and resume specific questions for the room; not sent to the server. */
  questions?: RoleQuestion[];
}

export interface InterviewSummary {
  id: string;
  role: string;
  status: string;
  started_at: string;
  ended_at: string | null;
  duration_ms: number;
  interviewer: "realtime" | "offline";
  overall: number | null;
  camera_score: number | null;
  speech_score: number | null;
  wpm: number | null;
  fillers_per_100_words: number | null;
  eye_contact_percent: number | null;
  questions: number;
}

async function jsonOrThrow<T>(response: Response, action: string): Promise<T> {
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    throw new Error(typeof data?.detail === "string" ? data.detail : `${action} failed (${response.status})`);
  }
  return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
}

export function resumeContextFrom(result: ResumeAnalysisResult | null): ResumeContext | undefined {
  if (!result) return undefined;
  return {
    skills: result.nlp_analysis?.extracted_skills.map((skill) => skill.name) ?? result.resume_skills,
    missing_skills: result.comparison.missing_skills,
    projects: result.nlp_analysis?.relevant_projects ?? [],
    experience: result.nlp_analysis?.experience_summary ?? [],
    questions: result.nlp_analysis?.interview_questions ?? [],
  };
}

export async function createInterviewSession(role: string, aiCoaching: boolean, resume?: ResumeContext) {
  const response = await authFetch("/interviews/sessions", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role, ai_coaching: aiCoaching, resume: resume ? { ...resume, questions: undefined } : undefined }),
  });
  if (response.status === 401) throw new Error("Please sign in again to start an interview.");
  return jsonOrThrow<{ session_id: string; ws_ticket: string; expires_in: number }>(response, "Starting the interview");
}

export async function listInterviews() {
  return jsonOrThrow<{ sessions: InterviewSummary[] }>(await authFetch("/interviews", { cache: "no-store" }), "Loading history");
}

export async function getInterview<T = unknown>(id: string) {
  return jsonOrThrow<T>(await authFetch(`/interviews/${encodeURIComponent(id)}`, { cache: "no-store" }), "Loading the interview");
}

export interface TranscriptTurn { speaker: "interviewer" | "candidate"; text: string; at_ms: number }

export async function saveInterviewTranscript(id: string, turns: TranscriptTurn[], interviewer: "realtime" | "offline") {
  return jsonOrThrow<void>(await authFetch(`/interviews/${encodeURIComponent(id)}/transcript`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ turns, interviewer }),
  }), "Saving the transcript");
}

export interface AnswerEvaluation {
  available: boolean;
  /** "nlp" = marked by the browser NLP model (features/interview/nlp). */
  source?: "nlp" | "llm";
  reason?: string;
  score?: number;
  verdict?: "Strong" | "Good" | "Needs improvement" | "Weak";
  correct?: string;
  missing?: string;
  better_answer?: string;
  follow_up?: string;
  criteria?: Record<"accuracy" | "depth" | "structure" | "communication" | "relevance", number>;
  strengths?: string[];
  improvements?: string[];
  key_points?: string[];
}

/** Instant AI feedback on one answer (available=false when the server has no AI key). */
export async function evaluateAnswer(id: string, payload: { question: string; answer: string; kind: "technical" | "behavioural"; topic?: string; reference?: string }) {
  return jsonOrThrow<AnswerEvaluation>(await authFetch(`/interviews/${encodeURIComponent(id)}/evaluate`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }), "Evaluating the answer");
}

export async function saveAttireCheck(id: string, attire: object) {
  return jsonOrThrow<void>(await authFetch(`/interviews/${encodeURIComponent(id)}/attire`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(attire),
  }), "Saving the outfit check");
}

export interface ProctoringLog {
  events: { at_ms: number; code: string; reason: string }[];
  terminated: boolean;
  max_warnings: number;
  voice_checked: boolean;
  single_screen: boolean;
}

/** Saves each answer's NLP marks with the interview (for the report, the PDF and the admin panel). */
export async function saveInterviewAnswers(id: string, answers: object[]) {
  return jsonOrThrow<void>(await authFetch(`/interviews/${encodeURIComponent(id)}/answers`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers }),
  }), "Saving the answer marks");
}

/** Saves the interview's proctoring warnings; the server works out the integrity score. */
export async function saveProctoring(id: string, log: ProctoringLog) {
  return jsonOrThrow<void>(await authFetch(`/interviews/${encodeURIComponent(id)}/proctoring`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(log),
  }), "Saving the proctoring log");
}

export async function createQuizRoom(payload: { mode: "proctor" | "participate"; count: number; name: string }) {
  return jsonOrThrow<{ code: string; host_token: string; max_guests: number }>(await authFetch("/quiz/rooms", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }), "Creating the quiz room");
}

export async function getQuizRoom(code: string) {
  const response = await fetch(`${siteConfig.apiBaseUrl}/quiz/rooms/${encodeURIComponent(code.toUpperCase())}`, { cache: "no-store" });
  return jsonOrThrow<{ code: string; mode: string; count: number; host_name: string; guests: number; full: boolean; started: boolean }>(response, "Opening the quiz room");
}

/** Short-lived TURN servers (optional); an empty list means direct connections only. */
export async function getTurnServers(): Promise<RTCIceServer[]> {
  try {
    const response = await fetch(`${siteConfig.apiBaseUrl}/quiz/turn`, { cache: "no-store" });
    if (!response.ok) return [];
    const data = (await response.json()) as { iceServers?: RTCIceServer[] };
    return Array.isArray(data.iceServers) ? data.iceServers : [];
  } catch {
    return [];
  }
}
