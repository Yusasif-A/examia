/**
 * The tutor — pinned to one question the student just got wrong.
 *
 * Why this exists: a quiz that marks you wrong and stops is a test, not
 * teaching. The student's actual question at that moment is "but why?", and
 * until now there was nowhere to ask it.
 *
 * ── The hybrid constraint that shapes everything here ──
 * On-device inference is SINGLE-TURN. AI Logic's hybrid path does not support
 * multi-turn chat on-device at all; `ONLY_ON_DEVICE` throws for it. So this
 * cannot use a chat session. Instead every turn rebuilds one self-contained
 * prompt: the pinned question, what the student answered, the conversation so
 * far, and this turn's instruction.
 *
 * That is a cost — the whole history is re-sent each turn, against a 9216
 * token budget — but it is the only design that works identically on both
 * routes. A chat that silently stopped working offline would break the app's
 * central promise.
 */

import { modelFor, readRoute, type Route, type RouteMode } from "../firebase/hybrid";
import type { QuizQuestion } from "./types";

export type TutorAction =
  | "explain"
  | "why-wrong"
  | "differently"
  | "similar"
  | "yoruba"
  | "ask";

export const TUTOR_SUGGESTIONS: ReadonlyArray<{ id: TutorAction; label: string }> = [
  { id: "explain", label: "Explain this" },
  { id: "why-wrong", label: "Why are the other options wrong?" },
  { id: "differently", label: "Explain it differently" },
  { id: "similar", label: "Give me a similar question" },
  { id: "yoruba", label: "Ṣàlàyé ní Yorùbá" },
];

/**
 * Actions that cannot run on Gemini Nano.
 *
 * Nano is a small English model. Asked for Yoruba it produces confident
 * nonsense — which is worse than refusing, because a student who does not
 * read Yoruba well cannot tell the difference. So this one action is sent to
 * the cloud even when the student prefers on-device, and is refused outright
 * in Offline only rather than answered badly.
 */
const CLOUD_ONLY: ReadonlySet<TutorAction> = new Set<TutorAction>(["yoruba"]);

export interface TutorTurn {
  role: "student" | "tutor";
  text: string;
  /** Only on tutor turns — which engine wrote it. */
  route?: Route;
}

/**
 * What the model is told to do this turn.
 *
 * Carried over from the reference app's tutor, which earned this wording
 * against real students: the instructions are specific about the *shape* of
 * the reply, because a small model given "explain this" writes an essay.
 */
const INSTRUCTIONS: Record<TutorAction, string> = {
  explain: (
    "Explain this question to the student. If they answered it wrongly, start from their " +
    "specific mistake rather than the topic in general, then explain why the correct answer is " +
    "correct. Keep it under 120 words."
  ),
  "why-wrong": (
    "Take each incorrect option in turn and say briefly what makes it wrong, and what a student " +
    "who picked it was probably thinking. One short line each."
  ),
  differently: (
    "Your last explanation did not land. Explain the same point again from a genuinely different " +
    "angle — a different example, analogy or starting point. Do not repeat your previous wording."
  ),
  similar: (
    "Write one new practice question testing the same idea at the same difficulty, with four " +
    "options labelled A to D. Work the answer out yourself first and check that exactly one " +
    "option is right. Do NOT reveal the answer — ask the student to attempt it."
  ),
  yoruba: (
    "Explain this question to the student IN YORUBA. Write natural Yoruba with correct tone " +
    "marks and diacritics, the way a Nigerian teacher would speak to a secondary school class. " +
    "Keep the technical terms and the option letters (A, B, C, D) in English, because that is " +
    "how the exam will be written — explain around them in Yoruba. If they answered wrongly, " +
    "start from their mistake. Keep it under 120 words."
  ),
  ask: (
    "The student's message is a question of their own. Answer it. Stay on this question's topic; " +
    "if they have drifted off it, answer briefly and bring them back. If they wrote in Yoruba, " +
    "reply in Yoruba."
  ),
};

/**
 * Rules repeated every turn.
 *
 * These are the things evaluation showed a tutor getting wrong, and a small
 * model drops them first — so they are restated rather than said once.
 */
const RULES = [
  "ACCURACY RULES:",
  "- The CORRECT ANSWER given below is the answer key. Never contradict it, and never say " +
    'another option is also right or "technically" right.',
  "- Only state facts you are sure of. Settle the point first, then write it once — do not argue " +
    "with yourself in the reply.",
  "- Write plain prose for a student reading on a phone. No markdown, no headings, no asterisks.",
  "- Be brief. You are one turn in a conversation, not a textbook.",
].join("\n");

function describeQuestion(question: QuizQuestion, chosen: number | undefined): string {
  const lines = [`QUESTION: ${question.stem}`];
  if (question.code) lines.push(`CODE:\n${question.code}`);
  lines.push(
    "OPTIONS: " +
      question.options
        .map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`)
        .join(" | "),
  );
  lines.push(
    `CORRECT ANSWER: ${String.fromCharCode(65 + question.answer)}. ${question.options[question.answer]}`,
  );
  if (chosen !== undefined && question.options[chosen]) {
    lines.push(
      chosen === question.answer
        ? "THE STUDENT ANSWERED THIS CORRECTLY."
        : `THE STUDENT ANSWERED: ${String.fromCharCode(65 + chosen)}. ${question.options[chosen]} (wrong)`,
    );
  }
  return lines.join("\n");
}

/**
 * How much conversation to carry.
 *
 * The whole history is re-sent every turn, so it has to be bounded or a long
 * conversation eventually exceeds the on-device budget and the tutor starts
 * failing mid-chat. Six turns is enough to keep "explain it differently"
 * meaningful without unbounded growth.
 */
const HISTORY_TURNS = 6;

function describeHistory(history: readonly TutorTurn[]): string {
  if (history.length === 0) return "";
  const recent = history.slice(-HISTORY_TURNS);
  const lines = recent.map((turn) =>
    turn.role === "student" ? `STUDENT: ${turn.text}` : `YOU: ${turn.text}`,
  );
  return `\n\nCONVERSATION SO FAR:\n${lines.join("\n\n")}`;
}

export interface TutorReply {
  text: string;
  route: Route;
}

export async function askTutor(options: {
  question: QuizQuestion;
  chosen: number | undefined;
  action: TutorAction;
  /** The student's own words, when `action` is "ask". */
  message?: string;
  history: readonly TutorTurn[];
  routeMode: RouteMode;
  signal?: AbortSignal;
}): Promise<TutorReply> {
  const { question, chosen, action, message, history, routeMode, signal } = options;

  const task =
    action === "ask" && message?.trim()
      ? `${INSTRUCTIONS.ask}\n\nTHE STUDENT ASKS: ${message.trim()}`
      : INSTRUCTIONS[action];

  const prompt = [
    "You are a patient tutor helping a student with one practice question.",
    describeQuestion(question, chosen),
    RULES,
    describeHistory(history).trim(),
    `THIS TURN: ${task}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  // Yoruba needs the cloud model. Upgrading the route silently would break the
  // app's one promise — that the badge is never a guess — so the reply still
  // carries whatever engine actually ran, and Offline only is refused outright
  // rather than quietly sent out to the network.
  let effectiveMode = routeMode;
  if (CLOUD_ONLY.has(action)) {
    if (routeMode === "only-on-device") {
      throw new Error(
        "Yoruba explanations need the online model — the on-device one only speaks English. " +
          "Switch to Online first in Settings if you want this.",
      );
    }
    if (routeMode === "prefer-on-device") effectiveMode = "prefer-cloud";
  }

  const model = modelFor(effectiveMode, "prose");

  // Same 45s ceiling as generation — the SDK's own default is 180s, which is
  // far too long to sit in front of a chat box with no reply.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  const relay = () => controller.abort();
  signal?.addEventListener("abort", relay);

  try {
    const call = await model.generateContent(prompt, { signal: controller.signal });
    const route = readRoute(call.response.inferenceSource);
    if (!route) throw new Error("The SDK did not report which engine ran.");

    const text = call.response.text().trim();
    if (!text) throw new Error("The tutor returned an empty reply. Try asking again.");

    return { text: stripMarkdown(unwrapJson(text)), route };
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) {
      throw new Error("The tutor took too long to reply. Try again.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", relay);
  }
}

/**
 * Last line of defence against a JSON-wrapped explanation.
 *
 * The tutor runs on a prose model instance, so this should never fire. It
 * exists because when it did fire, the student saw
 * `[{"response": "Imagine a cell is like a tiny factory…"}]` in the chat
 * bubble — and a tutor that outputs visible JSON is worse than no tutor. A
 * model that decides to wrap its answer anyway should cost us the wrapper,
 * not the answer.
 */
function unwrapJson(text: string): string {
  if (!/^\s*[[{]/.test(text)) return text;

  try {
    const parsed: unknown = JSON.parse(text);
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    if (typeof first === "string") return first;
    if (first && typeof first === "object") {
      for (const key of ["response", "text", "answer", "explanation", "reply", "message"]) {
        const value = (first as Record<string, unknown>)[key];
        if (typeof value === "string" && value.trim()) return value;
      }
    }
  } catch {
    // Not JSON after all — a reply that merely opens with a bracket.
  }
  return text;
}

/**
 * Strip the markdown the model emits despite being told not to.
 *
 * It is rendered as plain text in a chat bubble, so leftover asterisks read as
 * literal asterisks — and worse, get spoken aloud as "asterisk" by the voice.
 */
function stripMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\s)\*(\S[^*]*?)\*/g, "$1$2")
    .replace(/^\s*[*-]\s+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
