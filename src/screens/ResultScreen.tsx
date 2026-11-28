import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "../components/Button";
import { CodeBlock, Reveal } from "../components/CodeBlock";
import { RouteBadge } from "../components/RouteBadge";
import { SpeakButton } from "../components/SpeakButton";
import { TutorSheet } from "../components/TutorSheet";
import { speakableQuestion } from "../voice/speakable";
import { isSaved, saveSet } from "../lib/store";
import { useSettings } from "../lib/settings";
import type {
  CodeExplanation,
  CodingTask,
  DebugChallenge,
  Flashcard,
  QuizQuestion,
  Result,
} from "../ai/types";
import type { VoicePreference } from "../voice/tts";

/**
 * The result, with the badge above it.
 *
 * The badge is placed above the content, not below, and that ordering is the
 * point: a student should know which engine answered before they read the
 * answer, because it changes how much they should trust it. The offline model
 * is small; its questions are weaker, and hiding that until after they have
 * revised from it would be the dishonest design.
 */

interface ResultScreenProps {
  result: Result | null;
}

const HEADINGS: Record<Result["payload"]["action"], string> = {
  quiz: "Quiz",
  flashcards: "Flashcards",
  explain: "Explanation",
  "code-quiz": "Code quiz",
  debug: "Find the bug",
  task: "Your task",
  "explain-code": "Code explained",
};

export function ResultScreen({ result }: ResultScreenProps) {
  const [settings] = useSettings();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (result) setSaved(isSaved(result.id));
  }, [result]);

  // Reached by refreshing /result, which loses the in-memory result. Sending
  // them Home is kinder than an empty screen.
  if (!result) {
    return (
      <div className="app-column">
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-5 text-center">
          <p className="m-0 text-[14px] text-text-muted">
            That result is no longer in memory. Saved sets are under Saved.
          </p>
          <Link to="/study" className="text-[14px] font-semibold text-accent">
            Back to the start
          </Link>
        </div>
      </div>
    );
  }

  const voice = settings.voice;
  const { payload } = result;

  return (
    <div className="app-column pb-10">
      <div className="app-reading flex-1 px-5 pb-8 pt-6">
        <header className="flex items-start justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => navigate("/study")}
              className="m-0 text-[13px] font-semibold text-text-muted"
            >
              ‹ Back
            </button>
            <h1 className="m-0 pt-1 font-[family-name:var(--font-display)] text-[22px] font-bold">
              {HEADINGS[payload.action]}
            </h1>
          </div>
          <div className="pt-1">
            <RouteBadge route={result.route} detail={`${(result.elapsedMs / 1000).toFixed(1)}s`} />
          </div>
        </header>

        {result.trimmedFrom ? (
          <p className="m-0 pt-3 text-[12px] leading-relaxed text-warn">
            Your notes were {result.trimmedFrom.toLocaleString()} characters — longer than the
            offline budget, so this used the first part only.
          </p>
        ) : null}

        <div className="pt-5">
          {payload.action === "quiz" || payload.action === "code-quiz" ? (
            <Quiz questions={payload.questions} voice={voice} />
          ) : null}
          {payload.action === "flashcards" ? <Cards cards={payload.cards} voice={voice} /> : null}
          {payload.action === "explain" ? (
            <Explain
              summary={payload.explanation.summary}
              points={payload.explanation.points}
              voice={voice}
            />
          ) : null}
          {payload.action === "debug" ? (
            <Debug challenge={payload.challenge} voice={voice} />
          ) : null}
          {payload.action === "task" ? <Task task={payload.task} voice={voice} /> : null}
          {payload.action === "explain-code" ? (
            <CodeExplained explanation={payload.explanation} voice={voice} />
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5 pt-7">
          <Button
            disabled={saved}
            onClick={() => {
              saveSet(result);
              setSaved(true);
            }}
          >
            {saved ? "Saved for offline review" : "Save this set"}
          </Button>
          <Button variant="ghost" onClick={() => navigate("/study")}>
            Make something else
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── quiz ─────────────────────────── */

function Quiz({ questions, voice }: { questions: QuizQuestion[]; voice: VoicePreference }) {
  // One answer per question, by index. Kept here rather than per-question so
  // the score line can count them without lifting state later.
  const [picked, setPicked] = useState<Record<number, number>>({});
  const answered = Object.keys(picked).length;
  const correct = useMemo(
    () =>
      Object.entries(picked).filter(([index, choice]) => questions[Number(index)]?.answer === choice)
        .length,
    [picked, questions],
  );

  return (
    <div className="flex flex-col gap-4">
      {answered > 0 ? (
        <p className="tabular m-0 text-[13px] font-semibold text-text-muted">
          {correct} of {answered} right
          {answered < questions.length ? ` · ${questions.length - answered} to go` : ""}
        </p>
      ) : null}

      {questions.map((question, index) => (
        <QuizRow
          key={index}
          number={index + 1}
          question={question}
          chosen={picked[index]}
          onPick={(choice) => setPicked((prior) => ({ ...prior, [index]: choice }))}
          voice={voice}
        />
      ))}
    </div>
  );
}

function QuizRow({
  number,
  question,
  chosen,
  onPick,
  voice,
}: {
  number: number;
  question: QuizQuestion;
  chosen: number | undefined;
  onPick: (choice: number) => void;
  voice: VoicePreference;
}) {
  const settled = chosen !== undefined;
  const [tutorOpen, setTutorOpen] = useState(false);
  const wrong = settled && chosen !== question.answer;

  return (
    <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
      <p className="tabular m-0 text-[11px] font-bold uppercase tracking-[0.14em] text-text-muted">
        Question {number}
      </p>
      <p className="m-0 pt-2 text-[15px] font-semibold leading-relaxed">{question.stem}</p>

      {question.code ? (
        <div className="pt-3">
          <CodeBlock code={question.code} numbered={question.code.split("\n").length > 2} />
        </div>
      ) : null}

      <div className="flex flex-col gap-2 pt-3">
        {question.options.map((option, index) => {
          const letter = String.fromCharCode(65 + index);
          const isAnswer = index === question.answer;
          const isChoice = index === chosen;

          // After answering, the correct option is marked whether or not it
          // was chosen — a quiz that only says "wrong" teaches nothing.
          const tone = !settled
            ? "border-border bg-bg active:bg-surface-high"
            : isAnswer
              ? "border-on-device/50 bg-on-device-tint"
              : isChoice
                ? "border-negative/50 bg-negative-tint"
                : "border-border bg-bg opacity-55";

          return (
            <button
              key={index}
              type="button"
              disabled={settled}
              onClick={() => onPick(index)}
              className={`flex min-h-12 w-full items-center gap-3 rounded-[var(--radius-control)]
                border px-3 py-2 text-left text-[14px] leading-snug transition-colors
                disabled:cursor-default ${tone}`}
            >
              <span className="tabular shrink-0 text-[12px] font-bold text-text-muted">
                {letter}
              </span>
              <span className="flex-1">{option}</span>
              {settled && isAnswer ? <Tick /> : null}
            </button>
          );
        })}
      </div>

      {settled && question.why ? (
        <p className="m-0 pt-3 text-[13px] leading-relaxed text-text-muted">
          <span className="font-semibold text-text">Why: </span>
          {question.why}
        </p>
      ) : null}

      {/*
        * The tutor opens only after an answer.
        *
        * Before that it would be a way to get the answer without trying,
        * which is the one thing a study app must not sell. Afterwards it is
        * the whole point: being marked wrong with nowhere to ask why is a
        * test, not teaching.
        */}
      {settled ? (
        <div className="flex flex-wrap items-center gap-2 pt-3">
          <button
            type="button"
            onClick={() => setTutorOpen(true)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-chip)] border px-3 text-[13px] font-semibold transition-colors ${
              wrong
                ? "border-accent bg-accent-tint text-accent"
                : "border-border-strong bg-surface-high text-text active:bg-surface"
            }`}
          >
            <TutorGlyph />
            {wrong ? "Why am I wrong?" : "Ask the tutor"}
          </button>
          <SpeakButton
            text={speakableQuestion(question.stem, question.options)}
            preference={voice}
            label="Read aloud"
          />
        </div>
      ) : (
        <div className="pt-3">
          <SpeakButton
            text={speakableQuestion(question.stem, question.options)}
            preference={voice}
            label="Read aloud"
          />
        </div>
      )}

      {tutorOpen ? (
        <TutorSheet
          question={question}
          chosen={chosen}
          questionNumber={number}
          onClose={() => setTutorOpen(false)}
        />
      ) : null}
    </article>
  );
}

function TutorGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M14 10.2a1.4 1.4 0 0 1-1.4 1.4H5.4L2.6 14V3.4A1.4 1.4 0 0 1 4 2h8.6A1.4 1.4 0 0 1 14 3.4v6.8Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M6.4 5.4h4M6.4 8h2.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function Tick() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-on-device"
    >
      <path
        d="m3.5 8.5 3 3 6-7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ─────────────────────────── flashcards ─────────────────────────── */

function Cards({ cards, voice }: { cards: Flashcard[]; voice: VoicePreference }) {
  const [flipped, setFlipped] = useState<Set<number>>(new Set());

  function flip(index: number) {
    setFlipped((prior) => {
      const next = new Set(prior);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-2.5">
      <p className="m-0 pb-1 text-[12.5px] text-text-muted">
        Try to answer before you turn each one over. {cards.length} cards.
      </p>
      {cards.map((card, index) => {
        const open = flipped.has(index);
        return (
          <article
            key={index}
            className="rounded-[var(--radius-card)] border border-border bg-surface p-4"
          >
            <button
              type="button"
              onClick={() => flip(index)}
              aria-expanded={open}
              className="w-full text-left"
            >
              <p className="m-0 text-[14.5px] font-semibold leading-relaxed">{card.front}</p>
              {open ? (
                <p className="m-0 pt-2.5 text-[14px] leading-relaxed text-text-muted">{card.back}</p>
              ) : (
                <p className="m-0 pt-2 text-[12px] font-semibold text-accent">Show answer</p>
              )}
            </button>
            {open ? (
              <div className="pt-3">
                <SpeakButton
                  text={`${card.front}. ${card.back}`}
                  preference={voice}
                  label="Listen"
                />
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

/* ─────────────────────────── explanation ─────────────────────────── */

function Explain({
  summary,
  points,
  voice,
}: {
  summary: string;
  points: string[];
  voice: VoicePreference;
}) {
  return (
    <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
      <p className="m-0 text-[15px] leading-relaxed">{summary}</p>
      {points.length > 0 ? <Bullets items={points} /> : null}
      <div className="pt-4">
        <SpeakButton
          text={[summary, ...points].join(". ")}
          preference={voice}
          layout="wide"
          label="Read the whole explanation"
        />
      </div>
    </article>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0 pt-4">
      {items.map((item, index) => (
        <li key={index} className="flex gap-2.5 text-[14px] leading-relaxed text-text-muted">
          <span aria-hidden="true" className="shrink-0 pt-1.5 text-accent">
            <svg width="6" height="6" viewBox="0 0 6 6" fill="currentColor">
              <circle cx="3" cy="3" r="3" />
            </svg>
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/* ─────────────────────────── debug challenge ─────────────────────────── */

function Debug({ challenge, voice }: { challenge: DebugChallenge; voice: VoicePreference }) {
  return (
    <div className="flex flex-col gap-3">
      <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
        <p className="m-0 text-[11px] font-bold uppercase tracking-[0.14em] text-text-muted">
          It should
        </p>
        <p className="m-0 pt-1.5 text-[14.5px] leading-relaxed">{challenge.brief}</p>
        <p className="m-0 pt-2.5 text-[13px] leading-relaxed text-warn">
          There is exactly one bug. Read it before you open anything below.
        </p>
      </article>

      <CodeBlock code={challenge.brokenCode} language={challenge.language} tone="broken" />

      {challenge.hint ? (
        <Reveal label="Give me a hint">
          <p className="m-0 text-[13.5px] leading-relaxed text-text-muted">{challenge.hint}</p>
        </Reveal>
      ) : null}

      <Reveal label="What is the bug?" tone="answer">
        <p className="m-0 text-[13.5px] leading-relaxed text-text-muted">{challenge.bug}</p>
        <div className="pt-3">
          <SpeakButton text={challenge.bug} preference={voice} label="Listen" />
        </div>
      </Reveal>

      {challenge.fixedCode ? (
        <Reveal label="Show the fixed code" tone="answer">
          <CodeBlock code={challenge.fixedCode} language={challenge.language} tone="fixed" />
        </Reveal>
      ) : null}
    </div>
  );
}

/* ─────────────────────────── coding task ─────────────────────────── */

function Task({ task, voice }: { task: CodingTask; voice: VoicePreference }) {
  // The student's attempt. Local to this screen and deliberately not saved:
  // half-written code restored days later is more confusing than a clean slate.
  const [attempt, setAttempt] = useState(task.starterCode);

  return (
    <div className="flex flex-col gap-3">
      <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
        <h2 className="m-0 font-[family-name:var(--font-display)] text-[18px] font-bold leading-tight">
          {task.title}
        </h2>
        <p className="m-0 pt-2 text-[14px] leading-relaxed text-text-muted">{task.brief}</p>

        {task.requirements.length > 0 ? (
          <>
            <p className="m-0 pt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-text-muted">
              It must
            </p>
            <Bullets items={task.requirements} />
          </>
        ) : null}

        <div className="pt-4">
          <SpeakButton
            text={[task.title, task.brief, ...task.requirements].join(". ")}
            preference={voice}
            label="Read the brief"
          />
        </div>
      </article>

      {task.tests.length > 0 ? (
        <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
          <p className="m-0 pb-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-text-muted">
            Check yourself against
          </p>
          <div className="flex flex-col gap-2">
            {task.tests.map((test, index) => (
              <div
                key={index}
                className="rounded-[var(--radius-control)] border border-border bg-bg p-2.5 font-[family-name:var(--font-mono)] text-[12px]"
              >
                <div className="flex gap-2">
                  <span className="shrink-0 text-text-muted">in </span>
                  <span className="break-all">{test.input}</span>
                </div>
                <div className="flex gap-2 pt-1">
                  <span className="shrink-0 text-text-muted">out</span>
                  <span className="break-all text-on-device">{test.expected}</span>
                </div>
              </div>
            ))}
          </div>
        </article>
      ) : null}

      <div>
        <label
          htmlFor="attempt"
          className="block pb-2 text-[13px] font-semibold text-text-muted"
        >
          Your attempt
        </label>
        <textarea
          id="attempt"
          value={attempt}
          onChange={(event) => setAttempt(event.target.value)}
          rows={10}
          spellCheck={false}
          placeholder="Write it here, then compare with the solution."
          className="w-full rounded-[var(--radius-card)] border border-border bg-surface p-3.5
            font-[family-name:var(--font-mono)] text-[12.5px] leading-[1.6] outline-none
            focus:border-border-strong"
        />
        <p className="m-0 pt-1.5 text-[11.5px] text-text-muted">
          This box does not run your code — paste it into your editor to test it.
        </p>
      </div>

      {task.solution ? (
        <Reveal label="Show a worked solution" tone="answer">
          <CodeBlock code={task.solution} language={task.language} tone="fixed" />
        </Reveal>
      ) : null}
    </div>
  );
}

/* ─────────────────────────── code explained ─────────────────────────── */

function CodeExplained({
  explanation,
  voice,
}: {
  explanation: CodeExplanation;
  voice: VoicePreference;
}) {
  return (
    <div className="flex flex-col gap-3">
      <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
        <p className="m-0 text-[15px] leading-relaxed">{explanation.summary}</p>
        <div className="pt-4">
          <SpeakButton text={explanation.summary} preference={voice} label="Listen" />
        </div>
      </article>

      {explanation.walkthrough.length > 0 ? (
        <article className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
          <p className="m-0 pb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-text-muted">
            Line by line
          </p>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {explanation.walkthrough.map((step, index) => (
              <li key={index} className="border-l-2 border-accent/40 pl-3">
                <code className="block overflow-x-auto whitespace-pre font-[family-name:var(--font-mono)] text-[12.5px] text-text">
                  {step.line}
                </code>
                <p className="m-0 pt-1.5 text-[13.5px] leading-relaxed text-text-muted">
                  {step.meaning}
                </p>
              </li>
            ))}
          </ol>
        </article>
      ) : null}

      {explanation.gotchas.length > 0 ? (
        <article className="rounded-[var(--radius-card)] border border-warn/40 bg-warn-tint p-4">
          <p className="m-0 text-[11px] font-bold uppercase tracking-[0.14em] text-warn">
            Watch out
          </p>
          <Bullets items={explanation.gotchas} />
        </article>
      ) : null}
    </div>
  );
}
