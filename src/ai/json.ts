/**
 * Read a JSON object out of a model's plain-text reply.
 *
 * Why parse rather than use a response schema: the cloud model honours
 * `responseMimeType: "application/json"`, but the on-device path goes through
 * Chrome's Prompt API, where the same guarantee does not hold — Gemini Nano
 * returns JSON wrapped in a ```json fence, which is what a chat model does
 * when told to answer with JSON. Asking plainly and parsing is one code path
 * that works identically on both routes, instead of two that drift.
 *
 * This is also the difference between "the model was wrong" and "the model
 * was fine and we could not read it". Those need different handling, so they
 * get different errors.
 */

/** ```json … ``` or ``` … ``` — how a chat model hands back JSON. */
const FENCE = /```(?:json)?\s*([\s\S]*?)\s*```/;

export class ShapeError extends Error {
  constructor(
    message: string,
    /** The raw reply, kept so the UI can offer "show what the model said". */
    readonly raw: string,
  ) {
    super(message);
    this.name = "ShapeError";
  }
}

/**
 * Return the JSON body of a reply, with any code fence removed.
 *
 * Falls back to the outermost `{...}` or `[...]` span, so a model that adds a
 * sentence before or after the object is still understood. Small models do
 * this often enough that treating it as a failure would throw away good
 * answers.
 */
export function extractJson(text: string): string {
  const fenced = FENCE.exec(text);
  if (fenced?.[1]) return fenced[1].trim();

  const objectStart = text.indexOf("{");
  const objectEnd = text.lastIndexOf("}");
  const arrayStart = text.indexOf("[");
  const arrayEnd = text.lastIndexOf("]");

  // Prefer whichever bracket type opens first and closes last.
  const objectOk = objectStart !== -1 && objectEnd > objectStart;
  const arrayOk = arrayStart !== -1 && arrayEnd > arrayStart;

  if (objectOk && (!arrayOk || objectStart < arrayStart)) {
    return text.slice(objectStart, objectEnd + 1).trim();
  }
  if (arrayOk) {
    return text.slice(arrayStart, arrayEnd + 1).trim();
  }
  return text.trim();
}

/**
 * Parse a reply and hand it to a validator.
 *
 * The validator both narrows the type and states what the shape has to be, in
 * one place, so a model that returns `{questions: {...}}` instead of
 * `{questions: [...]}` fails here with a readable message rather than three
 * screens later with `undefined is not a function`.
 *
 * Throws `ShapeError`, which is deterministic for a given reply. Callers must
 * not retry it as though it were a transient fault — retrying the same prompt
 * at temperature 0.4 might work, but retrying *this reply* never will.
 */
export function parseAs<T>(text: string, validate: (value: unknown) => T): T {
  const body = extractJson(text);

  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch (first) {
    // Second chance with the common model mistakes repaired. Worth trying
    // because the alternative is throwing away an otherwise good set of
    // questions over a trailing comma.
    try {
      data = JSON.parse(repair(body));
    } catch {
      throw new ShapeError(
        `The model's reply was not valid JSON: ${(first as Error).message}`,
        text,
      );
    }
  }

  try {
    return validate(data);
  } catch (error) {
    throw new ShapeError(
      `The model's reply did not have the expected shape: ${(error as Error).message}`,
      text,
    );
  }
}

/**
 * Repair the JSON mistakes language models actually make.
 *
 * Each of these was observed, not imagined. The repairs are deliberately
 * conservative — they only touch structure, never the content of a string, so
 * a repaired reply still says exactly what the model said.
 */
function repair(body: string): string {
  let out = "";
  let inString = false;
  let escaped = false;

  for (let index = 0; index < body.length; index += 1) {
    const char = body[index] as string;

    if (escaped) {
      out += char;
      escaped = false;
      continue;
    }
    if (char === "\\") {
      out += char;
      escaped = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      out += char;
      continue;
    }

    if (inString) {
      // A raw newline inside a string is illegal JSON, and models emit them
      // constantly when a value holds code — which is most of code mode.
      // Escaped rather than dropped, so the snippet keeps its line breaks.
      if (char === "\n") {
        out += "\\n";
        continue;
      }
      if (char === "\r") continue;
      if (char === "\t") {
        out += "\\t";
        continue;
      }
      out += char;
      continue;
    }

    // Outside a string: drop a comma that only has a closing bracket after
    // it. A trailing comma is the single most common thing a model gets
    // wrong, and it invalidates an otherwise perfect reply.
    if (char === ",") {
      if (/^\s*[}\]]/.test(body.slice(index + 1))) continue;
    }
    out += char;
  }

  return out;
}
/* ───────────────── small validator helpers ───────────────── */

export function asRecord(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${where} should be an object, got ${describe(value)}`);
  }
  return value as Record<string, unknown>;
}

export function asArray(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${where} should be an array, got ${describe(value)}`);
  }
  return value;
}

export function asText(value: unknown, where: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${where} should be a non-empty string, got ${describe(value)}`);
  }
  return value.trim();
}

/**
 * A string that may legitimately be absent — an explanation the model chose
 * not to write, say. Returns "" rather than undefined so callers can render it
 * without a guard.
 */
export function asOptionalText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function describe(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return `an array of ${value.length}`;
  return typeof value;
}
