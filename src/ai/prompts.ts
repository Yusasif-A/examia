import type { Action, Language, Level, StudyMode } from "./types";

/**
 * Prompts for both modes, written small on purpose.
 *
 * Gemini Nano's whole context is 9216 tokens — prompt, source and answer
 * together. Every word of instruction is a word of the student's notes that
 * does not fit, so these say the minimum and lean on the system instruction in
 * `onDeviceParams.createOptions.initialPrompts` for the persona.
 */

/**
 * Notes mode: the student's text is the only permitted source of fact.
 *
 * A study app that invents syllabus content is worse than no study app,
 * because the student cannot tell which half is wrong.
 */
const GROUND_IN_NOTES =
  "Use ONLY the facts in the NOTES below. If the notes do not cover something, leave it out — " +
  "do not fill the gap from general knowledge. Reply with JSON only, no prose before or after.";

/**
 * Code mode: there is no source text, so the model must generate the material.
 *
 * That is acceptable here in a way it is not for notes, because programming
 * claims are checkable — the student can run the code. The rules below exist
 * because small models get code subtly wrong in predictable ways: they invent
 * library functions, and they write "what does this print" questions whose
 * stated answer does not match the snippet.
 */
const CODE_RULES = [
  "Write real, runnable code. Use only the language's standard library unless told otherwise.",
  "Before you write the answer, mentally execute the code and check the answer matches what it " +
    "actually does. If they disagree, fix the code, not the answer.",
  "Keep snippets under 20 lines. Use \\n for newlines inside JSON strings.",
  "Reply with JSON only, no prose before or after.",
].join(" ");

const NOTE_TEMPLATES: Record<string, string> = {
  quiz:
    "Write 5 multiple-choice questions that test the NOTES.\n" +
    "Each question has exactly 4 options. Exactly one is correct.\n" +
    "Before you write the options, work out the answer yourself, then check that the three " +
    "others are actually wrong.\n" +
    'Shape: {"questions":[{"stem":"...","options":["...","...","...","..."],"answer":0,' +
    '"why":"one sentence"}]}\n' +
    '"answer" is the 0-based index of the correct option.',

  flashcards:
    "Write 8 flashcards from the NOTES.\n" +
    "Front: a term, question or prompt. Back: the answer, under 25 words.\n" +
    "One idea per card. Do not put the answer on the front.\n" +
    'Shape: {"cards":[{"front":"...","back":"..."}]}',

  explain:
    "Explain what the NOTES are about to a student who has not understood them yet.\n" +
    "No jargon unless the notes use it, and then define it.\n" +
    '"summary" is 2–3 sentences. "points" is 3–5 short bullet points, each a complete thought.\n' +
    'Shape: {"summary":"...","points":["...","..."]}',
};

const CODE_TEMPLATES: Record<string, string> = {
  "code-quiz":
    "Write 5 multiple-choice questions about {LANGUAGE} at {LEVEL} level on this topic: {TOPIC}\n" +
    "Mix the kinds: what does this print, spot the error, which syntax is right, what is the " +
    "type/value.\n" +
    'Put the snippet in "code" when the question is about one; otherwise omit "code".\n' +
    "Exactly 4 options, exactly one correct.\n" +
    'Shape: {"questions":[{"stem":"...","code":"x = 1\\nprint(x)","options":["a","b","c","d"],' +
    '"answer":0,"why":"one sentence"}]}',

  debug:
    "Write ONE short {LANGUAGE} program at {LEVEL} level about: {TOPIC}\n" +
    "It must contain exactly one realistic bug — the kind a learner actually writes, like an " +
    "off-by-one, a wrong comparison, a mutated loop variable, a missing return. Not a typo and " +
    "not a syntax error.\n" +
    '"brief" says what the code is SUPPOSED to do, without mentioning the bug.\n' +
    '"hint" points at the right area without naming the fault.\n' +
    '"bug" names the fault and explains why it behaves that way.\n' +
    '"fixedCode" is the same program, corrected.\n' +
    'Shape: {"language":"{LANGUAGE}","brief":"...","brokenCode":"...","hint":"...","bug":"...",' +
    '"fixedCode":"..."}',

  task:
    "Write ONE small {LANGUAGE} coding task at {LEVEL} level about: {TOPIC}\n" +
    "It should take a learner 10–20 minutes. Not a full application.\n" +
    '"requirements" is 2–4 checkable statements.\n' +
    '"starterCode" is a stub with the signature and a TODO — never the answer.\n' +
    '"tests" are 2–3 concrete input/expected pairs they can check by hand.\n' +
    'Shape: {"language":"{LANGUAGE}","title":"...","brief":"...","requirements":["..."],' +
    '"starterCode":"...","solution":"...","tests":[{"input":"...","expected":"..."}]}',

  "explain-code":
    "Explain the CODE below to someone learning {LANGUAGE}.\n" +
    '"summary" is 2–3 sentences on what it does overall.\n' +
    '"walkthrough" goes in order. Each "line" is a short quoted fragment of the real code, and ' +
    '"meaning" says what it does in plain words. 3–7 entries.\n' +
    '"gotchas" is 0–3 things that would trip someone up. Use [] if there are none.\n' +
    'Shape: {"summary":"...","walkthrough":[{"line":"for i in range(n):","meaning":"..."}],' +
    '"gotchas":["..."]}',
};

/**
 * Characters of source allowed through on the on-device path.
 *
 * Derived, not guessed: 9216 tokens at roughly 4 characters per token is about
 * 36k characters for everything. The instruction block costs ~500, the answer
 * needs ~2500 reserved, and Nano degrades well before its stated ceiling. 8000
 * leaves real headroom and still covers a long lecture page.
 *
 * Sources longer than this are trimmed, and `Result.trimmedFrom` records the
 * original length so the UI can say so rather than quietly dropping the end of
 * someone's revision.
 */
export const ON_DEVICE_NOTE_LIMIT = 8000;

/** The cloud model has room for far more, but an unbounded paste helps nobody. */
export const CLOUD_NOTE_LIMIT = 60000;

/**
 * Trim at a paragraph or sentence boundary rather than mid-word.
 *
 * A note cut off at "the mitochondri" teaches the model to write a question
 * about a word that does not exist.
 */
export function trimNotes(notes: string, limit: number): string {
  const clean = notes.trim();
  if (clean.length <= limit) return clean;

  const window = clean.slice(0, limit);
  for (const breakAt of ["\n\n", "\n", ". ", " "]) {
    const index = window.lastIndexOf(breakAt);
    // Only accept a boundary in the last fifth, or we throw away good source
    // chasing a tidy cut.
    if (index > limit * 0.8) return window.slice(0, index).trim();
  }
  return window.trim();
}

export interface CodeContext {
  language: Language;
  level: Level;
  /** Free text — "list comprehensions", "async/await". May be blank. */
  topic: string;
}

export function modeOf(action: Action): StudyMode {
  return action in NOTE_TEMPLATES ? "notes" : "code";
}

export function buildPrompt(action: Action, source: string, code?: CodeContext): string {
  if (modeOf(action) === "notes") {
    return `${NOTE_TEMPLATES[action]}\n\n${GROUND_IN_NOTES}\n\nNOTES:\n${source}`;
  }

  const context = code ?? { language: "Python" as Language, level: "Beginner" as Level, topic: "" };
  const template = (CODE_TEMPLATES[action] ?? "")
    .replaceAll("{LANGUAGE}", context.language)
    .replaceAll("{LEVEL}", context.level)
    // A blank topic must not leave the literal placeholder in the prompt, and
    // "anything" is a better instruction to a small model than an empty string.
    .replaceAll("{TOPIC}", context.topic.trim() || "the fundamentals of the language");

  // Only "explain this code" has a source; the others generate their own.
  const body = action === "explain-code" ? `\n\nCODE:\n${source}` : "";
  return `${template}\n\n${CODE_RULES}${body}`;
}

/** True when the action needs the student to supply text. */
export function needsSource(action: Action): boolean {
  return modeOf(action) === "notes" || action === "explain-code";
}
