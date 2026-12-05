import { ButtonLink } from "@/components/Button";
import { Container } from "@/components/Container";
import { ArrowRight } from "@/components/Icons";
import { Reveal, SplitText } from "@/components/Reveal";
import { StartLink } from "@/components/StartLink";
import { Magnetic } from "@/components/Magnetic";
import { InterviewScene } from "@/features/landing/InterviewScene";
import { RoleTicker } from "@/features/landing/RoleTicker";
import { LogoMark } from "@/components/Logo";

export function Hero() {
  return (
    <section className="relative isolate flex min-h-[100svh] flex-col overflow-hidden">
      <div className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_70%_60%_at_75%_30%,rgba(97,120,145,0.22),transparent_70%)]" aria-hidden="true" />
      <Container className="grid flex-1 items-center gap-14 pb-20 pt-32 lg:grid-cols-12 lg:gap-8 lg:pt-36">
        <div className="lg:col-span-7">
          <Reveal>
            <p className="mb-7 inline-flex items-center gap-2.5 rounded-full border border-cobalt/25 bg-card/80 py-1.5 pl-1.5 pr-4 text-sm font-medium text-ink shadow-card">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-cobalt/10"><LogoMark className="h-5 w-5" /></span>
              AI mock interview &amp; interview preparation
            </p>
          </Reveal>
          <SplitText as="h1" text="Beyond Answers. Towards Excellence." accent="Excellence." className="font-display text-[clamp(2.8rem,5.9vw,6rem)] leading-[0.98] tracking-[-0.025em]" />

          <Reveal delay={250}>
            <p className="mt-8 max-w-xl text-lg leading-relaxed text-ink/70 md:text-xl">
              Practise real job interviews with Maya, an AI interviewer. Upload your resume, answer role-specific questions on camera, and get a score for every answer, plus feedback on your voice, eye contact and body language.
            </p>
            <RoleTicker />
            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Magnetic>
                <StartLink className="px-8 py-4 text-base">
                  Start Your Interview <ArrowRight />
                </StartLink>
              </Magnetic>
              <ButtonLink href="/#how-it-works" variant="outline" className="px-8 py-4 text-base">
                See how it works
              </ButtonLink>
            </div>
            <dl className="mt-14 grid max-w-xl grid-cols-3 gap-6 border-t border-line pt-6">
              {[["Words", "Answer analysis"], ["Voice", "Speech fluency"], ["Presence", "Posture and gaze"]].map(([k, v]) => (
                <div key={k}>
                  <dt className="font-display text-3xl text-cobalt">{k}</dt>
                  <dd className="mt-1 text-sm text-ink/60">{v}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>

        <Reveal className="lg:col-span-5 lg:pl-6" variant="scale" delay={200}>
          <InterviewScene />
        </Reveal>
      </Container>

    </section>
  );
}
