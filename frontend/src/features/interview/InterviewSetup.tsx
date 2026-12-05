"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/Button";
import { Container, Eyebrow } from "@/components/Container";
import { ArrowRight } from "@/components/Icons";
import { TextField } from "@/components/forms/Field";
import { MAX_RESUME_MB, siteConfig } from "@/lib/site";
import { validateResumeFile } from "@/lib/validation";
import { analyzeResume, resumeContextFrom, type ResumeAnalysisResult } from "@/services/api";
import { saveResumeProfile } from "@/lib/skillProfile";
import { LiveInterviewRoom } from "./LiveInterviewRoom";
import { useCandidateOnly } from "@/services/admin";
import { usePageViews } from "@/services/activity";

const roles = ["Data Analyst", "Python Developer", "Software Developer", "Machine Learning Engineer", "Frontend Developer", "Java Developer", "Backend Developer", "Full Stack Developer", "Data Scientist", "DevOps Engineer"];

export function InterviewSetup() {
  useCandidateOnly();
  usePageViews();
  const router = useRouter();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode");
  const startParam = searchParams.get("start");

  const [role, setRole] = useState(() => searchParams.get("role") || "");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<{ role?: string; file?: string }>({});
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState("");
  const [result, setResult] = useState<ResumeAnalysisResult | null>(null);
  const [liveRole, setLiveRole] = useState("");

  const requestStartInterview = useCallback(() => {
    const targetRole = role.trim();
    if (!targetRole || targetRole.length > 120) {
      setErrors((prev) => ({ ...prev, role: "Enter a target role of up to 120 characters." }));
      document.getElementById("interview-role")?.focus();
      return;
    }
    setLiveRole(targetRole);
  }, [role]);

  useEffect(() => {
    window.addEventListener("start-interview", requestStartInterview);
    return () => window.removeEventListener("start-interview", requestStartInterview);
  }, [requestStartInterview]);

  useEffect(() => {
    if (modeParam === "live" || startParam === "true") {
      requestStartInterview();
      router.replace("/interview", { scroll: false });
    }
  }, [modeParam, startParam, requestStartInterview, router]);

  if (liveRole) {
    return <LiveInterviewRoom role={liveRole} resume={resumeContextFrom(result)} onExit={() => setLiveRole("")} />;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = { role: role.trim() ? undefined : "Enter a target role.", file: validateResumeFile(file, MAX_RESUME_MB) };
    setErrors(next);
    setServerError("");
    setResult(null);
    if (next.role || next.file || !file) return;

    setLoading(true);
    try {
      const analysed = await analyzeResume(file, role.trim());
      setResult(analysed);
      // Keep the skills in this browser so the quiz and the interview can personalise questions.
      const context = resumeContextFrom(analysed);
      if (context) saveResumeProfile({ role: role.trim(), skills: context.skills, missing: context.missing_skills, projects: context.projects });
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Resume analysis failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Container className="pb-28 pt-32 md:pt-40">
      <Eyebrow>Interview setup</Eyebrow>
      <h1 className="mt-6 max-w-3xl font-display text-display">Practice for your <span className="italic text-cobalt">interview.</span></h1>
      <p className="mt-6 max-w-2xl text-lg text-ink/65">Choose a role to start a live practice session. You can also upload a resume to check how it matches the role.</p>

      <div className="mt-12 grid gap-10 lg:grid-cols-12">
        <form onSubmit={onSubmit} noValidate className="space-y-6 lg:col-span-7">
          <div>
            <TextField id="interview-role" label="Target role" list="roles" maxLength={120} value={role} onChange={(e) => setRole(e.target.value)} error={errors.role} placeholder="e.g. Python Developer" />
            <datalist id="roles">{roles.map((r) => <option key={r} value={r} />)}</datalist>
          </div>

          <Button type="button" onClick={requestStartInterview}>Start practice <ArrowRight /></Button>

          <div>
            <label htmlFor="resume" className="mb-2 block text-xs font-medium uppercase tracking-[0.16em] text-mute">Resume (PDF or DOCX, up to {MAX_RESUME_MB} MB)</label>
            <input
              id="resume"
              type="file"
              accept=".pdf,.docx"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              aria-invalid={errors.file ? true : undefined}
              className="block w-full rounded-xl border border-dashed border-cobalt/30 bg-card p-5 text-sm text-ink/75 file:mr-4 file:rounded-full file:border-0 file:bg-cobalt file:px-4 file:py-2 file:text-sm file:font-medium file:text-white"
            />
            {errors.file && <p className="mt-2 text-sm text-red-600 font-medium">{errors.file}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={loading}>
              {loading ? "Analyzing..." : "Analyze resume"} {!loading && <ArrowRight />}
            </Button>
          </div>

          {serverError && (
            <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
              {serverError}
            </div>
          )}

          {result && (
            <section aria-live="polite" className="space-y-5 rounded-2xl border border-line bg-card p-6">
              <div>
                <h2 className="font-display text-3xl">
                  {result.status === "role_match" ? "Strong role match" : "Role match needs work"}
                </h2>
                <p className="mt-2 text-ink/70">
                  {result.comparison.match_score}% match for {result.comparison.target_role}
                </p>
                <p className="mt-1 text-xs uppercase tracking-wide text-mute">
                  Analysis: {result.analysis_source === "nlp" ? "NLP model (Naive Bayes + TF-IDF)" : "skills-based"}
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <h3 className="font-medium">
                    {result.analysis_source === "nlp" ? "Requirements met" : "Matched skills"}
                  </h3>
                  <p className="mt-1 text-sm text-ink/70">
                    {result.comparison.matched_skills.join(", ") || "No matched skills"}
                  </p>
                </div>
                <div>
                  <h3 className="font-medium">
                    {result.analysis_source === "nlp" ? "Requirements to build" : "Skills to build"}
                  </h3>
                  <p className="mt-1 text-sm text-ink/70">
                    {result.comparison.missing_skills.join(", ") || "No missing skills"}
                  </p>
                </div>
              </div>

              {result.nlp_analysis && (
                <div className="space-y-4 border-t border-line pt-4">
                  <div>
                    <h3 className="font-medium">Why this match</h3>
                    <p className="mt-1 text-sm text-ink/70">{result.nlp_analysis.fit_rationale}</p>
                  </div>
                  {result.nlp_analysis.extracted_skills.length > 0 && (
                    <div>
                      <h3 className="font-medium">Skills found in your resume</h3>
                      <ul className="mt-1 space-y-1 text-sm text-ink/70">
                        {result.nlp_analysis.extracted_skills.map((skill) => (
                          <li key={skill.name}>
                            <span className="font-medium">{skill.name}:</span> {skill.evidence}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {result.nlp_analysis.relevant_projects.length > 0 && (
                    <div>
                      <h3 className="font-medium">Relevant projects</h3>
                      <ul className="mt-1 list-inside list-disc space-y-1 text-sm text-ink/70">
                        {result.nlp_analysis.relevant_projects.map((project) => (
                          <li key={project}>{project}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {result.nlp_analysis.experience_summary.length > 0 && (
                    <div>
                      <h3 className="font-medium">Experience highlights</h3>
                      <ul className="mt-1 list-inside list-disc space-y-1 text-sm text-ink/70">
                        {result.nlp_analysis.experience_summary.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {result.suggested_roles.length > 0 && (
                <div>
                  <h3 className="font-medium">Other roles to consider</h3>
                  <ul className="mt-1 space-y-1 text-sm text-ink/70">
                    {result.suggested_roles.map((suggestion) => (
                      <li key={suggestion.role}>
                        <span className="font-medium">{suggestion.role} — {suggestion.match_score}% match</span>
                        {suggestion.rationale && <span>: {suggestion.rationale}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Start Interview Action Banner (Unlocked after analysis) */}
              <div className="mt-6 pt-6 border-t border-line flex flex-col sm:flex-row items-center justify-between gap-4 bg-cobalt/5 -mx-6 -mb-6 p-6 rounded-b-2xl">
                <div>
                  <h3 className="font-display text-lg text-ink">Ready for your live interview?</h3>
                  <p className="text-xs text-ink/70">
                    Resume analyzed successfully ({result.comparison.match_score}% match). Open your camera and start your interview for {result.comparison.target_role}.
                  </p>
                </div>
                <Button
                  type="button"
                  onClick={() => setLiveRole(result.comparison.target_role.slice(0, 120))}
                  className="w-full sm:w-auto shadow-lift flex items-center gap-2"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                    <path d="M15 10l5-5v14l-5-5" />
                    <path d="M4 6h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />
                  </svg>
                  Start Interview <ArrowRight />
                </Button>
              </div>
            </section>
          )}
        </form>

        <aside className="rounded-3xl border border-line bg-card p-8 lg:col-span-5 space-y-6">
          <div>
            <h2 className="font-display text-title">AI resume analysis</h2>
            <p className="mt-3 text-sm leading-relaxed text-ink/65">
              Choose from {roles.join(", ")}. With AI configured, extracted resume text is sent to Google Gemini / OpenAI, and other roles are also supported. API:{" "}
              <code className="font-mono text-cobalt">{siteConfig.apiBaseUrl}</code>.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="font-display text-base text-ink">Interview with Camera</h3>
            <p className="mt-1.5 text-xs text-ink/70 leading-relaxed">
              Maya, an AI interviewer, talks with you in real time. Live tracking covers eye contact, posture, movement, expressions, voice pitch, pace and crutch words, plus an outfit colour tip before you start.
            </p>
          </div>
        </aside>
      </div>
    </Container>
  );
}
