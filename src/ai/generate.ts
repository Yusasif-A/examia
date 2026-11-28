/**
 * Generate a study set, and report where it was generated.
 *
 * The contract of this module: it never guesses the route. If the SDK does not
 * report `inferenceSource`, this throws. A badge that is sometimes a guess is
 * worthless — a student deciding whether their notes left the device cannot
 * act on "probably on-device". So the honest failure is to say the SDK did not
 * tell us, and that is what happens.
 */

import { modelFor, readRoute, type Route, type RouteMode } from "../firebase/hybrid";
import {
  buildPrompt,
  modeOf,
  needsSource,
  trimNotes,
  CLOUD_NOTE_LIMIT,
  type CodeContext,
} from "./prompts";
import { onDeviceNoteLimit } from "../lib/remoteConfig";
import { asArray, asOptionalText, asRecord, asText, parseAs, ShapeError } from "./json";
import type {
  Action,
  CodeExplanation,
  CodingTask,
  DebugChallenge,
  Flashcard,
  Payload,
  QuizQuestion,
  Result,
} from "./types";

export { ShapeError };

/** Raised when the request could not be routed at all. Distinct from a bad reply. */
export class RouteError extends Error {
  constructor(
    message: string,
    /** True when the cause is that `ONLY_ON_DEVICE` had no local model. */
    readonly deviceUnavailable: boolean,
    /**
     * True when trying the exact same request again might just work.
     *
     * Kept separate from the message because the UI acts on it: a retryable
     * failure gets a "Try again" button, everything else gets instructions.
     * Offering retry on a bad API key would be cruel.
     */
    readonly retryable = false,
  ) {
    super(message);
    this.name = "RouteError";
  }
}

/**
 * Upstream capacity problems, which are the model's weather rather than a
 * fault in the app: 429 (rate limited), 500/503 (overloaded), and Google's
 * "high demand" wording.
 *
 * These are worth retrying automatically because they clear in seconds and
 * the alternative is a student concluding the app is broken.
 */
function isTransient(message: string): boolean {
  return /(429|500|502|503|504)|high demand|overloaded|unavailable at this time|try again later|rate.?limit/i.test(
    message,
  );
}

const RETRIES = 2;
/** 1s then 3s. Long enough for a demand spike to pass, short enough to wait through. */
const BACKOFF_MS = [1000, 3000];

/**
 * Per-attempt timeout.
 *
 * The SDK's own default is 180 SECONDS. With two retries on top that is a
 * nine-minute worst case spent staring at a spinner, which is what "the quiz
 * has been running for over 2 minutes" actually was. A quiz that has not come
 * back in 45 seconds is not coming back — the cloud model answers in two to
 * eight, and a hung connection just stays hung.
 *
 * Retrying a fresh connection beats waiting on a dead one, so this is
 * deliberately short.
 */
const ATTEMPT_TIMEOUT_MS = 45_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * How much of the source to send.
 *
 * On-device-ish modes are trimmed to the on-device budget even though the
 * request might end up in the cloud. Sending the full text otherwise would
 * mean the same request gets different content depending on a download we
 * cannot predict — so a student comparing the two routes would be comparing
 * two different prompts, and the app's central claim ("same question, two
 * engines") would be a lie.
 */
function limitFor(mode: RouteMode): number {
  return mode === "prefer-cloud" || mode === "only-cloud"
    ? CLOUD_NOTE_LIMIT
    : // Read live, not from the constant: Remote Config may have moved it.
      onDeviceNoteLimit();
}

export interface GenerateOptions {
  action: Action;
  /** The notes, or the code to explain. Empty for self-generating code actions. */
  source: string;
  routeMode: RouteMode;
  code?: CodeContext;
  /** Aborts the whole run, including any pending retry. Wired to a Stop button. */
  signal?: AbortSignal;
}

/** Thrown when the caller aborted. Not a failure, so the UI shows no error. */
export class CancelledError extends Error {
  constructor() {
    super("cancelled");
    this.name = "CancelledError";
  }
}

export async function generate({
  action,
  source,
  routeMode,
  code,
  signal,
}: GenerateOptions): Promise<Result> {
  const raw = source.trim();
  if (needsSource(action) && !raw) {
    throw new Error(
      action === "explain-code" ? "Paste some code first." : "Paste some notes or type a topic first.",
    );
  }

  const limit = limitFor(routeMode);
  const sent = trimNotes(raw, limit);
  const prompt = buildPrompt(action, sent, code);

  const model = modelFor(routeMode);
  const startedAt = performance.now();

  /*
   * Retry transient upstream failures in place.
   *
   * The loop sits here rather than in the UI because a demand spike is not
   * information the student can act on — being told "high demand, press this
   * button" when pressing it is all that is needed is just making them do the
   * computer's job. Non-transient errors break out immediately.
   */
  let response: { text(): string; inferenceSource?: unknown } | undefined;
  let parsed: Payload | undefined;
  let routeUsed: Route | undefined;
  let lastError: unknown;

  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    if (signal?.aborted) throw new CancelledError();

    // One controller per attempt: a timed-out attempt must not poison the
    // retry, and the user's Stop must kill whichever attempt is in flight.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
    const relayAbort = () => controller.abort();
    signal?.addEventListener("abort", relayAbort);

    try {
      const call = await model.generateContent(prompt, { signal: controller.signal });
      const candidate = call.response;
      const route = readRoute(candidate.inferenceSource);
      if (!route) {
        throw new RouteError(
          "The SDK did not report which engine ran, so this answer cannot be labelled. " +
            "`inferenceSource` needs Firebase JS SDK 12.5.0 or newer.",
          false,
        );
      }

      /*
       * Parse inside the loop, not after it.
       *
       * A malformed reply IS worth retrying, even though a given reply will
       * never parse differently — because the retry asks for a NEW reply, and
       * at temperature 0.4 the next one is usually fine. Models drop a
       * closing brace maybe one time in five on a long quiz, and showing a
       * student "the answer could not be read" when pressing the button again
       * would have worked is a self-inflicted failure.
       */
      try {
        parsed = parsePayload(action, candidate.text());
      } catch (shape) {
        if (shape instanceof ShapeError) {
          // The only record of what needs hardening next.
          console.warn(`[generate] unparseable ${action} reply from ${route}:`, shape.raw);
        }
        throw shape;
      }

      response = candidate;
      routeUsed = route;
      break;
    } catch (error) {
      lastError = error;
      if (signal?.aborted) throw new CancelledError();

      const message = error instanceof Error ? error.message : String(error);
      // An abort here is ours: the attempt timed out. Treat it as transient,
      // because a fresh connection often succeeds where a stalled one never
      // will.
      const timedOut = controller.signal.aborted;
      if (timedOut) lastError = new Error(`that attempt timed out after 45 seconds`);
      const worthRetrying = timedOut || isTransient(message) || error instanceof ShapeError;
      if (attempt === RETRIES || !worthRetrying) break;
      await sleep(BACKOFF_MS[attempt] ?? 3000);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", relayAbort);
    }
  }

  if (!response || !parsed || !routeUsed) {
    // A shape failure that survived every retry is the model's fault, not a
    // routing one, so it keeps its own error type and its own advice.
    if (lastError instanceof ShapeError) throw lastError;
    throw asRouteError(lastError, routeMode);
  }

  const elapsedMs = Math.round(performance.now() - startedAt);

  return {
    id: newId(),
    createdAt: Date.now(),
    title: titleOf(action, raw, code),
    source: raw,
    mode: modeOf(action),
    route: routeUsed,
    elapsedMs,
    ...(sent.length < raw.length ? { trimmedFrom: raw.length } : {}),
    payload: parsed,
  };
}

/**
 * Turn an SDK throw into something the UI can act on.
 *
 * The case worth separating is `ONLY_ON_DEVICE` with no local model: that is
 * not a fault, it is the privacy mode doing exactly what it promised, and the
 * UI should offer to turn it off rather than show an error.
 */
function asRouteError(error: unknown, mode: RouteMode): Error {
  const message = error instanceof Error ? error.message : String(error);
  const looksLikeNoDeviceModel = /on-?device|not available|unavailable|LanguageModel/i.test(message);

  if (mode === "only-on-device" && looksLikeNoDeviceModel) {
    return new RouteError(
      "Offline only is on, and the offline engine is not ready yet. Nothing was sent " +
        "anywhere. Set it up on the home screen, or switch to Offline first in Settings.",
      true,
    );
  }

  // A retired model id is a config problem with an exact fix, so say the fix
  // rather than forwarding Google's paragraph about a different product.
  if (/no longer available|not found|404/i.test(message)) {
    return new RouteError(
      `The cloud model this app is pointed at is not available. Set VITE_CLOUD_MODEL in .env to a ` +
        `current model and restart the dev server. (${message})`,
      false,
    );
  }

  /*
   * App Check, split into its two distinct causes because they have different
   * fixes and the SDK's own wording does not distinguish them:
   *
   *   401  a token was presented and Firebase does not recognise it — the
   *        debug token has not been registered in the console yet.
   *   403  no usable token at all, or AI Logic is not enabled on the project.
   *
   * When the token is pinned in `.env` we can name it, so the fix is a
   * copy-paste rather than a hunt through the console output.
   */
  if (/401|token is invalid/i.test(message)) {
    const pinned = (import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined)?.trim();
    return new RouteError(
      "Firebase does not recognise this app yet. Register the App Check debug token " +
        (pinned ? `"${pinned}" ` : "printed in the browser console ") +
        "under App Check -> Apps -> Manage debug tokens, then reload.",
      false,
    );
  }

  if (/app.?check|403|permission/i.test(message)) {
    return new RouteError(
      "Firebase rejected the request. Check that AI Logic is enabled on the project and that " +
        `App Check has a registered debug token. (${message})`,
      false,
    );
  }

  if (/timed out/i.test(message)) {
    return new RouteError(
      "No answer came back in time, twice over. The connection may be stalled rather than slow. " +
        "Try again, or switch to Offline first in Settings so it uses your device instead.",
      false,
      true,
    );
  }

  if (isTransient(message)) {
    return new RouteError(
      "The cloud model is busy right now — this happens when a lot of people are using it at " +
        "once. It already retried twice. Wait a few seconds and try again, or switch to Offline " +
        "first in Settings so it uses your device instead.",
      false,
      true,
    );
  }

  return new RouteError(message, false);
}

/* ─────────────────────────── validation ─────────────────────────── */

function parsePayload(action: Action, text: string): Payload {
  switch (action) {
    case "quiz":
      return { action, questions: parseAs(text, readQuiz) };
    case "flashcards":
      return { action, cards: parseAs(text, readCards) };
    case "explain":
      return { action, explanation: parseAs(text, readExplanation) };
    case "code-quiz":
      return { action, questions: parseAs(text, readQuiz) };
    case "debug":
      return { action, challenge: parseAs(text, readDebug) };
    case "task":
      return { action, task: parseAs(text, readTask) };
    case "explain-code":
      return { action, explanation: parseAs(text, readCodeExplanation) };
  }
}

function readQuiz(value: unknown): QuizQuestion[] {
  // Accept a bare array as well as {questions: [...]} — small models do both,
  // and rejecting the bare array would throw away a correct answer over
  // packaging.
  const list = Array.isArray(value)
    ? value
    : asArray(asRecord(value, "reply").questions, "questions");
  if (list.length === 0) throw new Error("no questions");

  return list.map((entry, index) => {
    const row = asRecord(entry, `question ${index + 1}`);
    const options = asArray(row.options, `question ${index + 1} options`).map((option, slot) =>
      asText(option, `question ${index + 1} option ${slot + 1}`),
    );
    if (options.length < 2) {
      throw new Error(`question ${index + 1} has ${options.length} options`);
    }

    const answer = Number(row.answer);
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) {
      // An out-of-range index would render a quiz with no right answer, which
      // is worse than no quiz.
      throw new Error(
        `question ${index + 1} marks option ${row.answer} correct, but there are ${options.length}`,
      );
    }

    const code = asOptionalText(row.code);
    return {
      stem: asText(row.stem ?? row.question, `question ${index + 1} stem`),
      options,
      answer,
      why: asOptionalText(row.why ?? row.explanation),
      ...(code ? { code } : {}),
    };
  });
}

function readCards(value: unknown): Flashcard[] {
  const list = Array.isArray(value) ? value : asArray(asRecord(value, "reply").cards, "cards");
  if (list.length === 0) throw new Error("no cards");

  return list.map((entry, index) => {
    const row = asRecord(entry, `card ${index + 1}`);
    return {
      front: asText(row.front ?? row.term ?? row.question, `card ${index + 1} front`),
      back: asText(row.back ?? row.definition ?? row.answer, `card ${index + 1} back`),
    };
  });
}

function readExplanation(value: unknown) {
  const row = asRecord(value, "reply");
  const points = Array.isArray(row.points)
    ? row.points.map((point, index) => asText(point, `point ${index + 1}`))
    : [];
  return { summary: asText(row.summary ?? row.explanation, "summary"), points };
}

function readDebug(value: unknown): DebugChallenge {
  const row = asRecord(value, "reply");
  return {
    language: asOptionalText(row.language) || "code",
    brief: asText(row.brief ?? row.description ?? row.task, "brief"),
    brokenCode: asText(row.brokenCode ?? row.broken_code ?? row.code, "brokenCode"),
    hint: asOptionalText(row.hint),
    bug: asText(row.bug ?? row.explanation, "bug"),
    // A challenge with no fix shown is still usable — the student has the bug
    // description — so this is the one field allowed to be missing.
    fixedCode: asOptionalText(row.fixedCode ?? row.fixed_code ?? row.solution),
  };
}

function readTask(value: unknown): CodingTask {
  const row = asRecord(value, "reply");
  const requirements = Array.isArray(row.requirements)
    ? row.requirements.map((item, index) => asText(item, `requirement ${index + 1}`))
    : [];

  const tests = Array.isArray(row.tests)
    ? row.tests.flatMap((entry) => {
        if (typeof entry !== "object" || entry === null) return [];
        const test = entry as Record<string, unknown>;
        const input = asOptionalText(test.input);
        const expected = asOptionalText(test.expected ?? test.output);
        // Half a test pair teaches nothing, so drop it rather than render
        // "input: foo -> expected: (blank)".
        return input && expected ? [{ input, expected }] : [];
      })
    : [];

  return {
    language: asOptionalText(row.language) || "code",
    title: asText(row.title ?? row.name, "title"),
    brief: asText(row.brief ?? row.description, "brief"),
    requirements,
    starterCode: asOptionalText(row.starterCode ?? row.starter_code ?? row.starter),
    solution: asOptionalText(row.solution ?? row.answer),
    tests,
  };
}

function readCodeExplanation(value: unknown): CodeExplanation {
  const row = asRecord(value, "reply");
  const walkthrough = Array.isArray(row.walkthrough)
    ? row.walkthrough.flatMap((entry) => {
        if (typeof entry !== "object" || entry === null) return [];
        const step = entry as Record<string, unknown>;
        const line = asOptionalText(step.line ?? step.code);
        const meaning = asOptionalText(step.meaning ?? step.explanation);
        return line && meaning ? [{ line, meaning }] : [];
      })
    : [];

  return {
    summary: asText(row.summary ?? row.explanation, "summary"),
    walkthrough,
    gotchas: Array.isArray(row.gotchas)
      ? row.gotchas.map((item) => asOptionalText(item)).filter(Boolean)
      : [],
  };
}

/* ─────────────────────────── small helpers ─────────────────────────── */

function newId(): string {
  // crypto.randomUUID is unavailable on insecure origins other than
  // localhost; a saved set with a colliding id would silently overwrite
  // someone's revision, so there is a fallback rather than a crash.
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `set-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * A label for the Saved list.
 *
 * Code sets have no pasted source to take a first line from, so they are named
 * for what was asked for instead — "Python · list comprehensions" beats
 * "Untitled".
 */
function titleOf(action: Action, source: string, code?: CodeContext): string {
  if (modeOf(action) === "code" && code) {
    const topic = code.topic.trim();
    return topic ? `${code.language} · ${topic}` : `${code.language} · ${code.level}`;
  }

  const line = source
    .split("\n")
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0);
  if (!line) return "Untitled notes";
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line;
}
