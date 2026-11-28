import type { Route } from "../firebase/hybrid";

/**
 * Two kinds of study, because they are genuinely different problems.
 *
 *   notes  the student supplies the material. The model's job is to test them
 *          on it and invent nothing.
 *   code   the student supplies a language and a topic. There is no source
 *          text, so the model must generate the material as well — and that
 *          is only safe because programming facts are checkable by running
 *          them, unlike a syllabus claim.
 *
 * That difference is why grounding rules differ per mode in `prompts.ts`.
 */
export type StudyMode = "notes" | "code";

export type Action =
  // notes mode
  | "quiz"
  | "flashcards"
  | "explain"
  // code mode
  | "code-quiz"
  | "debug"
  | "task"
  | "explain-code";

export interface ActionSpec {
  id: Action;
  label: string;
  blurb: string;
  mode: StudyMode;
}

export const ACTIONS: readonly ActionSpec[] = [
  { id: "quiz", label: "Quiz me", blurb: "Five questions from your notes", mode: "notes" },
  { id: "flashcards", label: "Flashcards", blurb: "Front and back, for drilling", mode: "notes" },
  { id: "explain", label: "Explain", blurb: "Plain language, no jargon", mode: "notes" },

  {
    id: "code-quiz",
    label: "Quiz me",
    blurb: "What does this print? Spot the error. Pick the right syntax.",
    mode: "code",
  },
  {
    id: "debug",
    label: "Find the bug",
    blurb: "Broken code. You find what is wrong before it tells you.",
    mode: "code",
  },
  {
    id: "task",
    label: "Give me a task",
    blurb: "A small build with a brief and a worked solution",
    mode: "code",
  },
  {
    id: "explain-code",
    label: "Explain this code",
    blurb: "Paste code, get it explained line by line",
    mode: "code",
  },
];

export function actionsFor(mode: StudyMode): readonly ActionSpec[] {
  return ACTIONS.filter((action) => action.mode === mode);
}

/** The languages offered in code mode. */
export const LANGUAGES = [
  "Python",
  "JavaScript",
  "TypeScript",
  "Java",
  "C",
  "C++",
  "C#",
  "Go",
  "Rust",
  "SQL",
  "HTML & CSS",
  "PHP",
] as const;

export type Language = (typeof LANGUAGES)[number];

export const LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;
export type Level = (typeof LEVELS)[number];

/* ─────────────────────────── payload shapes ─────────────────────────── */

export interface QuizQuestion {
  stem: string;
  /** Usually four, labelled A–D in the UI by index. */
  options: string[];
  /** Index into `options`. Validated in range, so the UI can trust it. */
  answer: number;
  /** Why that option is right. May be empty if the model skipped it. */
  why: string;
  /**
   * Optional snippet the question is about — "what does this print?".
   * Rendered in a monospace block above the options.
   */
  code?: string;
}

export interface Flashcard {
  front: string;
  back: string;
}

export interface Explanation {
  summary: string;
  points: string[];
}

/**
 * A deliberately broken program.
 *
 * `hint` comes before `bug` in the UI and both are hidden until asked for:
 * handing over the answer with the question would make this a reading
 * exercise. The whole value is the minute spent staring at it first.
 */
export interface DebugChallenge {
  language: string;
  /** What the code is supposed to do. Without this there is no bug, just code. */
  brief: string;
  brokenCode: string;
  /** Nudge toward the right area without naming the fault. */
  hint: string;
  /** What is actually wrong, and why it behaves that way. */
  bug: string;
  fixedCode: string;
}

export interface CodingTask {
  language: string;
  title: string;
  brief: string;
  requirements: string[];
  /** A stub to start from, so the blank page is not the hard part. */
  starterCode: string;
  solution: string;
  /** Concrete input/output pairs the student can check themselves against. */
  tests: { input: string; expected: string }[];
}

export interface CodeExplanation {
  summary: string;
  /** Walked through in order. `line` is a quoted fragment, not a number. */
  walkthrough: { line: string; meaning: string }[];
  /** Things that will bite them. Optional — may be empty. */
  gotchas: string[];
}

export type Payload =
  | { action: "quiz"; questions: QuizQuestion[] }
  | { action: "flashcards"; cards: Flashcard[] }
  | { action: "explain"; explanation: Explanation }
  | { action: "code-quiz"; questions: QuizQuestion[] }
  | { action: "debug"; challenge: DebugChallenge }
  | { action: "task"; task: CodingTask }
  | { action: "explain-code"; explanation: CodeExplanation };

/**
 * One generated result, with the facts about how it was produced.
 *
 * `route` is what the SDK reported, never what we asked for, and it is
 * non-optional: if the SDK did not say, `generate` throws rather than guess.
 * A badge that might be wrong is worse than no badge.
 */
export interface Result {
  id: string;
  createdAt: number;
  /** First line of the source, for the Saved list. */
  title: string;
  /** What this was made from, so a saved set can be re-read or regenerated. */
  source: string;
  mode: StudyMode;
  route: Route;
  /** Milliseconds from request to parsed reply. On-device should be faster. */
  elapsedMs: number;
  /** Set when the source was trimmed to fit the on-device token budget. */
  trimmedFrom?: number;
  payload: Payload;
}
