import { Button } from "../components/Button";
import { BooksArt, CodeArt } from "../components/StudyArt";
import { ROUTE_MODES } from "../firebase/hybrid";
import { useSettings } from "../lib/settings";

/**
 * Screen 1 — the pitch.
 *
 * Nothing above the fold names a model, a vendor or an SDK. A student deciding
 * whether to use a study app does not care which engine is inside; they care
 * whether it saves them an evening and whether it costs them data.
 *
 * The page answers, in order: what is it, what do I get, how does it work,
 * what does it cost me. The engine story arrives last and in the student's own
 * terms — see ConsentScreen, which is the next screen.
 */

/**
 * `live: true` means the tutor genuinely answers in that language today — not
 * a roadmap. Advertising a language that is not wired up would be found out in
 * ten seconds by the first person who speaks it.
 */
const LANGUAGE_CHIPS: ReadonlyArray<{ name: string; live: boolean }> = [
  { name: "English", live: true },
  { name: "Yorùbá", live: true },
  { name: "Hausa", live: false },
  { name: "Igbo", live: false },
  { name: "Pidgin", live: false },
];

const WHAT_YOU_GET = [
  {
    title: "Quiz me",
    body: "Five questions with the answers marked and a reason for each. Reading your notes again is not studying; being asked is.",
    glyph: QuizGlyph,
  },
  {
    title: "Flashcards",
    body: "Front and back, from your own material. Tap to turn over, and have them read to you while your hands are busy.",
    glyph: CardsGlyph,
  },
  {
    title: "Explain it",
    body: "The bit you did not follow, put in plain words with no jargon, built from the same page you are stuck on.",
    glyph: ExplainGlyph,
  },
  {
    title: "Practise code",
    body: "Twelve languages. Find the planted bug, take a small build task, or paste a snippet and get it explained line by line.",
    glyph: CodeGlyph,
  },
];

const STEPS = [
  { n: "1", title: "Give it your material", body: "Paste it, upload a PDF, or just read it aloud." },
  { n: "2", title: "Pick what you want", body: "A quiz, flashcards, an explanation, or a coding task." },
  { n: "3", title: "It tells you where it ran", body: "On your device, or in the cloud. Never a guess." },
];

interface LandingScreenProps {
  onStart: () => void;
  /**
   * Set when this is being revisited from inside the app rather than shown as
   * first-run onboarding. The page is identical either way — only the chrome
   * changes, because someone who already uses the app does not need to be
   * sold it again, they came here to look something up.
   */
  revisit?: boolean;
}

export function LandingScreen({ onStart, revisit = false }: LandingScreenProps) {
  return (
    /*
     * Phone-first, but NOT phone-only.
     *
     * The first version was a fixed 560px column centred on every screen —
     * correct for a phone, and on a laptop a narrow strip of app marooned in
     * black on both sides. This widens at `lg` and lays the content out in
     * columns, so the same markup reads as a phone app on a phone and as a
     * web page on a desktop.
     */
    <div className="mx-auto w-full max-w-[560px] px-5 pb-10 pt-6 lg:max-w-[1080px] lg:px-8 lg:pt-10">
      <header className="flex items-center justify-between">
        <span className="font-[family-name:var(--font-display)] text-[19px] font-bold">
          Study<span className="text-accent">Kit</span>
        </span>
        {revisit ? (
          <button
            type="button"
            onClick={onStart}
            className="rounded-[var(--radius-chip)] border border-border bg-surface px-3 py-1.5 text-[12px] font-semibold text-text-muted"
          >
            Close
          </button>
        ) : (
          <span className="rounded-[var(--radius-chip)] border border-border bg-surface px-2.5 py-1.5 text-[11px] text-text-muted">
            Free · No sign-up
          </span>
        )}
      </header>

      {/* ── hero: stacked on a phone, side by side on a desktop ── */}
      <div className="lg:grid lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-12 lg:pt-6">
        <div className="flex flex-col gap-3 pt-10 lg:pt-0">
          {/*
            * "Your notes. Your quiz." sold this short.
            *
            * It framed the app as a quiz generator, when a quiz is only the
            * last step. The thing it actually does is sit with a student
            * through the whole loop — understand the hard part, revise it,
            * get tested, then ask why they got it wrong. The headline now
            * names that loop, and the paragraph names the four jobs.
            */}
          <p className="m-0 text-[12.5px] font-bold uppercase tracking-[0.14em] text-accent">
            Your AI academic assistant
          </p>
          <h1 className="m-0 font-[family-name:var(--font-display)] text-[clamp(2rem,8vw,2.6rem)] font-bold leading-[1.05] tracking-[-0.02em] lg:text-[3.4rem]">
            Understand it.
            <br />
            Practise it.
            <br />
            <span className="text-accent">Pass it.</span>
          </h1>
          <p className="m-0 text-[15px] leading-[1.55] text-text-muted lg:max-w-[48ch] lg:text-[16.5px]">
            Have a difficult concept explained in plain words. Turn a chapter into questions and
            flashcards. Get tutored through the ones you got wrong — by typing or just by talking.
            All of it built from your own notes, textbooks and PDFs, so nothing is off-syllabus.
          </p>
          <p className="m-0 text-[14px] leading-[1.55] text-text-muted lg:max-w-[48ch]">
            And when you are learning to code, it sets the tasks and hunts the bugs with you.
          </p>

          {/* On desktop the call to action belongs beside the pitch, not
              4,000 pixels below it. On a phone it stays at the bottom. */}
          <div className="hidden pt-5 lg:block">
            <div className="max-w-[300px]">
              <Button onClick={onStart}>{revisit ? "Back to studying" : "Start studying"}</Button>
            </div>
            <p className="m-0 pt-2.5 text-[12.5px] text-text-muted">
              Nothing to install. Nothing to pay. No account.
            </p>
          </div>
        </div>

        <div className="pt-9 lg:pt-0">
          <PreviewCard />
        </div>
      </div>

      <ul className="m-0 grid grid-cols-3 gap-2 p-0 pt-9 lg:gap-4 lg:pt-12">
        {[
          { figure: "Explain · Quiz · Tutor", label: "all from your own material" },
          { figure: "No data", label: "works offline once set up" },
          { figure: "Ask by voice", label: "and hear the answer back" },
        ].map((item) => (
          <li
            key={item.figure}
            className="flex list-none flex-col gap-1 rounded-[var(--radius-card)] border border-border bg-surface p-3 text-center"
          >
            <span className="text-[12.5px] font-bold leading-tight">{item.figure}</span>
            <span className="text-[11px] leading-[1.3] text-text-muted">{item.label}</span>
          </li>
        ))}
      </ul>

      {/* ── who it is for, shown rather than described ── */}
      <Section eyebrow="Two kinds of studying" title="Whatever you are revising">
        <div className="grid gap-3 md:grid-cols-2 md:gap-4">
          <article className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
            <BooksArt priority />
            <div className="p-4">
              <h3 className="m-0 text-[15px] font-semibold">From your own books</h3>
              <p className="m-0 pt-1.5 text-[13px] leading-relaxed text-text-muted">
                Type your notes, upload a PDF, or read a page out loud. The questions come from{" "}
                <span className="font-semibold text-text">your</span> material, so nothing is
                off-syllabus.
              </p>
            </div>
          </article>

          <article className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
            <CodeArt />
            <div className="p-4">
              <h3 className="m-0 text-[15px] font-semibold">Or learning to code</h3>
              <p className="m-0 pt-1.5 text-[13px] leading-relaxed text-text-muted">
                Twelve languages, three levels. Hunt a planted bug, take a small build task, or
                paste code and have it explained line by line. No notes needed.
              </p>
            </div>
          </article>
        </div>
      </Section>

      {/* ── what you get ── */}
      <Section eyebrow="What you get" title="Four ways to actually learn it">
        <div className="grid gap-2.5 md:grid-cols-2 md:gap-3">
          {WHAT_YOU_GET.map((item) => (
            <article
              key={item.title}
              className="flex gap-3.5 rounded-[var(--radius-card)] border border-border bg-surface p-4"
            >
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] border border-accent/30 bg-accent-tint text-accent">
                <item.glyph />
              </span>
              <div>
                <h3 className="m-0 text-[14.5px] font-semibold">{item.title}</h3>
                <p className="m-0 pt-1 text-[13px] leading-relaxed text-text-muted">{item.body}</p>
              </div>
            </article>
          ))}
        </div>
      </Section>

      {/* ── how it works ── */}
      <Section eyebrow="How it works" title="Three steps, no account">
        <ol className="m-0 flex list-none flex-col gap-0 p-0 md:grid md:grid-cols-3 md:gap-6">
          {STEPS.map((step, index) => (
            <li key={step.n} className="flex gap-3.5">
              <div className="flex flex-col items-center">
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-accent/40 bg-accent-tint text-[13px] font-bold text-accent">
                  {step.n}
                </span>
                {/* The connector makes it read as a sequence rather than a
                    list. Dropped after the last step so it does not dangle. */}
                {index < STEPS.length - 1 ? (
                  <span aria-hidden="true" className="w-px flex-1 bg-border-strong" />
                ) : null}
              </div>
              <div className={index < STEPS.length - 1 ? "pb-5" : ""}>
                <h3 className="m-0 text-[14px] font-semibold">{step.title}</h3>
                <p className="m-0 pt-1 text-[13px] leading-relaxed text-text-muted">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      {/* ── the routing diagram ── */}
      <Section
        eyebrow="The honest part"
        title="You always know where your notes went"
      >
        <RouteDiagram />
        <p className="m-0 pt-4 text-[13px] leading-relaxed text-text-muted">
          Most apps send everything to a server and say nothing. This one tries your device first,
          falls back only when it has to, and puts a badge on every single answer saying which
          happened. You can also force it to never leave your device at all.
        </p>
      </Section>

      {/* ── the tutor ── */}
      <Section eyebrow="When you get it wrong" title="You can ask why">
        <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
          <div className="flex flex-col gap-2.5">
            <p className="m-0 self-end rounded-[var(--radius-card)] rounded-br-sm bg-accent-tint px-3.5 py-2.5 text-[13px] text-text">
              Why are the other options wrong?
            </p>
            <div className="rounded-[var(--radius-card)] rounded-bl-sm border border-border bg-bg px-3.5 py-2.5">
              <p className="m-0 text-[13px] leading-relaxed text-text-muted">
                B says the nucleus — that is where DNA is kept, not where energy is released. C is
                the cell membrane, which controls what enters…
              </p>
            </div>
          </div>
          <p className="m-0 pt-3.5 text-[13px] leading-relaxed text-text-muted">
            Every question has a tutor behind it. Ask in your own words, by typing or by speaking,
            and have the answer read back to you.
          </p>
        </article>
      </Section>

      {/* ── choose the engine, before entering ── */}
      <Section eyebrow="Your choice" title="Offline or online — you decide">
        <EnginePicker />
      </Section>

      <Section eyebrow="Your own language" title="Ṣàlàyé ní Yorùbá">
        <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
          <p className="m-0 text-[13px] leading-relaxed text-text-muted">
            A student can sit the exam in English and still be{" "}
            <span className="font-semibold text-text">taught in the language they think in</span>.
            Ask the tutor to explain in <span className="font-semibold text-text">Yoruba</span> and
            it explains in Yoruba — keeping the technical terms and the option letters in English,
            because that is how the exam will be written.
          </p>
          <div className="flex flex-wrap gap-2 pt-3">
            {LANGUAGE_CHIPS.map(({ name, live }) => (
              <span
                key={name}
                className={`rounded-[var(--radius-chip)] border px-2.5 py-1 text-[11.5px] font-semibold ${
                  live
                    ? "border-on-device/45 bg-on-device-tint text-on-device"
                    : "border-border bg-bg text-text-muted"
                }`}
              >
                {live ? name : `${name} · soon`}
              </span>
            ))}
          </div>
          <p className="m-0 pt-3 text-[12px] leading-relaxed text-text-muted opacity-80">
            Yoruba runs on the online model — the on-device one only speaks English, and a wrong
            answer in Yoruba is worse than none. Hausa, Igbo and Pidgin come next.
          </p>
        </article>
      </Section>

      <div className="mx-auto flex max-w-[460px] flex-col gap-3 pt-10 lg:hidden">
        <Button onClick={onStart}>{revisit ? "Back to studying" : "Start studying"}</Button>
        <p className="m-0 text-center text-[12.5px] leading-relaxed text-text-muted">
          Nothing to install. Nothing to pay. No account.
        </p>
      </div>
    </div>
  );
}

/**
 * Pick the engine before entering the app.
 *
 * It writes the real setting, not a preview — so a student who chooses
 * "Offline only" here is already in that mode when the first screen loads,
 * rather than being told about a toggle they then have to go and find.
 */
function EnginePicker() {
  const [settings, update] = useSettings();

  return (
    <div className="grid gap-2 md:grid-cols-2">
      {ROUTE_MODES.map((option) => {
        const selected = settings.routeMode === option.id;
        const offline = option.id.includes("on-device");
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => update({ routeMode: option.id })}
            aria-pressed={selected}
            className={`flex items-start gap-3 rounded-[var(--radius-card)] border p-3.5 text-left transition-colors ${
              selected ? "border-accent bg-accent-tint" : "border-border bg-surface"
            }`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2 ${
                selected ? "border-accent" : "border-border-strong"
              }`}
            >
              {selected ? <span className="size-2 rounded-full bg-accent" /> : null}
            </span>
            <span className="flex flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-semibold">{option.label}</span>
                <span
                  className={`rounded-[var(--radius-chip)] border px-2 py-0.5 text-[10.5px] font-semibold ${
                    offline
                      ? "border-on-device/45 bg-on-device-tint text-on-device"
                      : "border-cloud/45 bg-cloud-tint text-cloud"
                  }`}
                >
                  {offline ? "No data" : "Uses data"}
                </span>
              </span>
              <span className="text-[12.5px] leading-relaxed text-text-muted">{option.detail}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ─────────────────────────── sections ─────────────────────────── */

function Section({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="pt-12 lg:pt-16">
      <p className="m-0 text-[11.5px] font-bold uppercase tracking-[0.14em] text-accent">
        {eyebrow}
      </p>
      <h2 className="m-0 pb-4 pt-2 font-[family-name:var(--font-display)] text-[21px] font-bold leading-tight lg:pb-6 lg:text-[26px]">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * A mock of the thing they are about to get.
 *
 * Showing the real output beats describing it, and it introduces the badge
 * before anything has to explain it — by the time they read "every answer
 * tells you which engine ran", they have already seen one.
 */
function PreviewCard() {
  return (
    <div>
      {/*
        * The tab strip is why this card is not misleading.
        *
        * On its own, a quiz question as the hero image says "this is a quiz
        * app" — which is the impression the whole page then has to undo. The
        * tabs put it back in its place as one of four things the assistant
        * does, before the reader has processed the card at all.
        *
        * They are labels, not controls: a landing page that invites you to
        * click something inert is worse than one that does not invite it.
        */}
      <div
        aria-hidden="true"
        className="no-scrollbar flex gap-1.5 overflow-x-auto pb-2.5"
      >
        {["Explain", "Quiz", "Flashcards", "Code"].map((tab) => (
          <span
            key={tab}
            className={`shrink-0 rounded-[var(--radius-chip)] border px-2.5 py-1 text-[11.5px] font-semibold ${
              tab === "Quiz"
                ? "border-accent bg-accent-tint text-accent"
                : "border-border bg-surface text-text-muted"
            }`}
          >
            {tab}
          </span>
        ))}
      </div>

      <div className="relative">
      {/* The stack behind, so it reads as "a set", not a single question. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-3 -top-2 h-full rounded-[var(--radius-card)] border border-border bg-surface/60"
      />
      <article className="relative rounded-[var(--radius-card)] border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-text-muted">
            Question 1 of 5
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-chip)] border border-on-device/45 bg-on-device-tint px-2 py-0.5 text-[11px] font-semibold text-on-device">
            <ChipGlyph />
            On-device
          </span>
        </div>

        <p className="m-0 pt-2.5 text-[14.5px] font-semibold leading-relaxed">
          Where in the cell do the light-dependent reactions happen?
        </p>

        <div className="flex flex-col gap-1.5 pt-3">
          <MockOption letter="A" text="The mitochondria" />
          <MockOption letter="B" text="The thylakoid membrane" correct />
          <MockOption letter="C" text="The nucleus" />
        </div>

        {/* The tutor line, because being marked wrong and left there is the
            gap this app exists to close. */}
        <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
          <span aria-hidden="true" className="text-accent">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
              <path
                d="M14 10.2a1.4 1.4 0 0 1-1.4 1.4H5.4L2.6 14V3.4A1.4 1.4 0 0 1 4 2h8.6A1.4 1.4 0 0 1 14 3.4v6.8Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="text-[12px] font-semibold text-accent">Why am I wrong?</span>
          <span className="text-[11.5px] text-text-muted">· ask in your own words</span>
        </div>
      </article>
      </div>
    </div>
  );
}

function MockOption({
  letter,
  text,
  correct,
}: {
  letter: string;
  text: string;
  correct?: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-2.5 rounded-[var(--radius-control)] border px-2.5 py-2 text-[13px] ${
        correct ? "border-on-device/50 bg-on-device-tint" : "border-border bg-bg opacity-60"
      }`}
    >
      <span className="text-[11px] font-bold text-text-muted">{letter}</span>
      <span className="flex-1">{text}</span>
      {correct ? (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="text-on-device">
          <path
            d="m3.5 8.5 3 3 6-7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
    </div>
  );
}

/**
 * The routing decision, drawn.
 *
 * This is the one diagram worth having, because the whole product rests on it
 * and a sentence describing a branch is always worse than the branch drawn.
 * Laid out as a column on purpose — a left-to-right flowchart at 360px wide
 * becomes unreadable, and this is a phone-first app.
 */
function RouteDiagram() {
  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
      <Node label="Your notes" tone="neutral" />
      <Connector />
      <Node label="Can this device do it?" tone="question" />

      <div className="flex gap-3 pt-2">
        <Branch
          answer="Yes"
          tone="on-device"
          badge="On-device"
          detail="Nothing leaves your phone. No data used."
        />
        <Branch
          answer="No"
          tone="cloud"
          badge="Cloud"
          detail="Sent to Google, better answer back."
        />
      </div>
    </div>
  );
}

function Node({ label, tone }: { label: string; tone: "neutral" | "question" }) {
  return (
    <div
      className={`rounded-[var(--radius-control)] border px-3 py-2.5 text-center text-[13px] font-semibold ${
        tone === "question"
          ? "border-accent/40 bg-accent-tint text-accent"
          : "border-border bg-bg text-text"
      }`}
    >
      {label}
    </div>
  );
}

function Connector() {
  return (
    <div aria-hidden="true" className="flex justify-center py-1.5">
      <svg width="10" height="18" viewBox="0 0 10 18" fill="none">
        <path
          d="M5 0v13M1 9.5 5 14l4-4.5"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-border-strong"
        />
      </svg>
    </div>
  );
}

function Branch({
  answer,
  tone,
  badge,
  detail,
}: {
  answer: string;
  tone: "on-device" | "cloud";
  badge: string;
  detail: string;
}) {
  const colour =
    tone === "on-device"
      ? "border-on-device/45 bg-on-device-tint text-on-device"
      : "border-cloud/45 bg-cloud-tint text-cloud";

  return (
    <div className="flex-1">
      <p className="m-0 pb-1.5 text-center text-[11px] font-bold uppercase tracking-[0.12em] text-text-muted">
        {answer}
      </p>
      <div className="rounded-[var(--radius-control)] border border-border bg-bg p-2.5 text-center">
        <span
          className={`inline-flex items-center gap-1.5 rounded-[var(--radius-chip)] border px-2 py-0.5 text-[11px] font-semibold ${colour}`}
        >
          {tone === "on-device" ? <ChipGlyph /> : <CloudGlyph />}
          {badge}
        </span>
        <p className="m-0 pt-2 text-[11.5px] leading-snug text-text-muted">{detail}</p>
      </div>
    </div>
  );
}

/* ─────────────────────────── glyphs ─────────────────────────── */

function ChipGlyph() {
  return (
    <svg width="10" height="10" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.4" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M7 1v2.5M7 10.5V13M1 7h2.5M10.5 7H13"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CloudGlyph() {
  return (
    <svg width="12" height="10" viewBox="0 0 16 12" fill="none" aria-hidden="true">
      <path
        d="M4.6 10.5h7.1a2.9 2.9 0 0 0 .3-5.78A4 4 0 0 0 4.3 4.1 2.95 2.95 0 0 0 4.6 10.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function QuizGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M7 6.8a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <circle cx="9" cy="12.6" r="0.9" fill="currentColor" />
    </svg>
  );
}

function CardsGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <rect x="2" y="5" width="11" height="9" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M5.5 5V3.6A1.6 1.6 0 0 1 7.1 2h7.3A1.6 1.6 0 0 1 16 3.6v7.2a1.6 1.6 0 0 1-1.6 1.6H13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ExplainGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="M15.5 11.2a1.6 1.6 0 0 1-1.6 1.6H6.3L3 15.8V4.1a1.6 1.6 0 0 1 1.6-1.6h9.3a1.6 1.6 0 0 1 1.6 1.6v7.1Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M6 6.4h6.5M6 9.2h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function CodeGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path
        d="m6 5.5-3.5 3.6L6 12.7M12 5.5l3.5 3.6-3.5 3.6M10.4 3.4 7.6 14.6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
