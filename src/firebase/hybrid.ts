/**
 * The hybrid inference layer — the one place this app decides where a model
 * runs, and the one place it learns where a model actually ran.
 *
 * Two things are deliberately separated and must not be confused:
 *
 *   INTENT  — the mode we asked for (`PREFER_ON_DEVICE`, `ONLY_ON_DEVICE`, ...).
 *   OUTCOME — `response.inferenceSource`, which the SDK sets after the fact.
 *
 * The badge in the UI shows the OUTCOME. Showing intent would be a guess
 * dressed up as a fact: `PREFER_ON_DEVICE` silently falls back to cloud when
 * Gemini Nano has not finished downloading, so intent and outcome disagree
 * exactly in the case a student most needs to be told about.
 *
 * On-device limits worth knowing before you edit a prompt (from the AI Logic
 * hybrid docs):
 *   - single-turn only; chat is cloud-only
 *   - 9216 token ceiling
 *   - no tools, no function calling, no grounding
 *   - images: inline JPEG/PNG only; no audio, video or PDF
 */

import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource,
  type GenerativeModel,
} from "firebase/ai";
import { getFirebaseApp } from "./app";

/** Where a reply actually came from, as reported by the SDK. */
export type Route = "on-device" | "cloud";

/** What the user asked for in Settings. Maps onto `InferenceMode`. */
export type RouteMode = "prefer-on-device" | "only-on-device" | "prefer-cloud" | "only-cloud";

/**
 * The four modes, named for what they cost the student rather than for the
 * `InferenceMode` they map to.
 *
 * "Offline" and "Online" are the words used everywhere the student chooses
 * something. The badge on a result still reads "On-device" and "Cloud" —
 * those are fixed terms and the badge is a statement of fact about what ran,
 * not a setting — so each option names the badge it tends to produce. That is
 * the one place the two vocabularies have to meet, and it is cheaper to
 * explain it here once than to make the badge vague.
 */
export const ROUTE_MODES: ReadonlyArray<{
  id: RouteMode;
  label: string;
  detail: string;
}> = [
  {
    id: "prefer-on-device",
    label: "Offline first",
    detail:
      "Use this device when it can, go online when it cannot. Costs you no data most of the time. Usually shows On-device.",
  },
  {
    id: "only-on-device",
    label: "Offline only",
    detail:
      "Your notes never leave this device. If the offline engine is not ready, the app tells you instead of quietly going online. Always On-device.",
  },
  {
    id: "prefer-cloud",
    label: "Online first",
    detail:
      "Better questions when you have data, and it still works on this device when you do not. Usually shows Cloud.",
  },
  {
    id: "only-cloud",
    label: "Online only",
    detail: "Always use the cloud. The best answers, and it always uses data. Always Cloud.",
  },
];

const MODE_MAP: Record<RouteMode, (typeof InferenceMode)[keyof typeof InferenceMode]> = {
  "prefer-on-device": InferenceMode.PREFER_ON_DEVICE,
  "only-on-device": InferenceMode.ONLY_ON_DEVICE,
  "prefer-cloud": InferenceMode.PREFER_IN_CLOUD,
  "only-cloud": InferenceMode.ONLY_IN_CLOUD,
};

/**
 * One model instance per mode, cached.
 *
 * Config is fixed when the instance is created — the SDK gives no way to
 * change the mode or the model afterwards — so switching either means
 * discarding these, not mutating them.
 */
const models = new Map<string, GenerativeModel>();

const MODEL_KEY = "hsk.cloudModel";

/** Shipped default, overridable by `.env` and then at runtime in Settings. */
const DEFAULT_CLOUD_MODEL =
  (import.meta.env.VITE_CLOUD_MODEL as string | undefined)?.trim() || "gemini-3.5-flash-lite";

/**
 * Cloud models the app offers, cheapest-and-fastest first.
 *
 * This list exists because a model id is not a permanent thing. One of these
 * was retired mid-build ("gemini-2.5-flash is no longer available to new
 * users"), and another spent an afternoon returning 500 "high demand". Both
 * failures look identical to a student: the app is broken. Being able to
 * switch without a redeploy turns a dead afternoon into a dropdown.
 */
export const CLOUD_MODELS = [
  {
    id: "gemini-3.5-flash-lite",
    label: "Flash Lite 3.5",
    detail: "Default. Answers in about 3 seconds. Good enough for quizzes and cards.",
  },
  {
    id: "gemini-flash-lite-latest",
    label: "Flash Lite (latest)",
    detail: "Fastest measured — about 2 seconds. Tracks whatever Google ships, so it can change under you.",
  },
  {
    id: "gemini-3.5-flash",
    label: "Flash 3.5",
    detail: "Noticeably better answers, and about 17 seconds. Worth it for long notes.",
  },
  {
    id: "gemini-3.8-flash",
    label: "Flash 3.8",
    detail: "Newest and strongest, but frequently returns 'high demand'. Try it; fall back if it is busy.",
  },
] as const;

export function cloudModel(): string {
  try {
    const stored = localStorage.getItem(MODEL_KEY)?.trim();
    if (stored) return stored;
  } catch {
    /* private mode — fall through to the default */
  }
  return DEFAULT_CLOUD_MODEL;
}

/**
 * Change the cloud model.
 *
 * Clears the cached model instances, because `getGenerativeModel` fixes its
 * config at construction — without this, switching in Settings would appear
 * to do nothing until a reload.
 */
export function setCloudModel(id: string): void {
  try {
    if (id.trim()) localStorage.setItem(MODEL_KEY, id.trim());
    else localStorage.removeItem(MODEL_KEY);
  } catch {
    /* nothing to do; the in-memory reset below still applies */
  }
  models.clear();
}

/**
 * The system instruction given to the on-device model at creation time.
 *
 * It is short on purpose. Gemini Nano's whole budget is 9216 tokens and the
 * student's notes have to fit inside it; a long persona preamble is paid for
 * out of the notes.
 */
const DEVICE_SYSTEM_PROMPT =
  "You are a study assistant. You work only from the student's own notes. " +
  "You never invent facts that are not in the notes. You answer with JSON only.";

function aiInstance() {
  return getAI(getFirebaseApp(), { backend: new GoogleAIBackend() });
}

/**
 * What the caller wants back.
 *
 *   json   quizzes, flashcards, tasks — parsed into a known shape.
 *   prose  the tutor, which writes to a student and must not be JSON.
 *
 * These need genuinely different model instances, not one with a flag.
 * `responseMimeType: "application/json"` is set when the instance is built
 * and cannot be changed per call, so a tutor sharing the JSON instance has no
 * way to opt out — it dutifully wrapped its explanation as
 * `[{"response": "Imagine a cell is like a tiny factory…"}]`, and the student
 * saw raw JSON in the chat bubble.
 */
export type Shape = "json" | "prose";

const SYSTEM_PROMPTS: Record<Shape, string> = {
  json: DEVICE_SYSTEM_PROMPT,
  prose:
    "You are a patient tutor helping one student. You answer in plain prose, never JSON and " +
    "never markdown. You are brief and you never invent facts.",
};

export function modelFor(mode: RouteMode, shape: Shape = "json"): GenerativeModel {
  const key = `${mode}:${shape}`;
  const cached = models.get(key);
  if (cached) return cached;

  const model = getGenerativeModel(aiInstance(), {
    mode: MODE_MAP[mode],
    inCloudParams: {
      model: cloudModel(),
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 2048,
        // Only the structured path asks for JSON. Setting it for the tutor
        // too is what produced JSON-wrapped prose.
        ...(shape === "json" ? { responseMimeType: "application/json" } : {}),
      },
    },
    onDeviceParams: {
      createOptions: {
        expectedInputs: [{ type: "text" }],
        expectedOutputs: [{ type: "text" }],
        initialPrompts: [
          { role: "system", content: [{ type: "text", value: SYSTEM_PROMPTS[shape] }] },
        ],
      },
    },
  });

  models.set(key, model);
  return model;
}

/* ─────────────────────────── availability ─────────────────────────── */

export type DeviceStatus =
  /** Chrome has the model and it is ready to answer right now. */
  | { kind: "ready" }
  /** The model exists for this device but has to be fetched first. */
  | { kind: "downloadable" }
  /** A download is running. `percent` is null until Chrome reports progress. */
  | { kind: "downloading"; percent: number | null }
  /** This browser has no Prompt API at all — e.g. Firefox, Safari, old Chrome. */
  | { kind: "unsupported"; reason: string }
  /** The API is present but this device cannot run Nano (storage, hardware). */
  | { kind: "unavailable"; reason: string };

/**
 * Chrome's own Prompt API surface. Typed locally because it is a browser API
 * that TypeScript's DOM lib does not know about yet, and because the AI Logic
 * SDK does not re-export an availability check of its own.
 */
type LanguageModelAvailability = "available" | "downloadable" | "downloading" | "unavailable";
interface LanguageModelGlobal {
  availability(): Promise<LanguageModelAvailability>;
}

function promptApi(): LanguageModelGlobal | null {
  const candidate = (globalThis as { LanguageModel?: LanguageModelGlobal }).LanguageModel;
  return candidate && typeof candidate.availability === "function" ? candidate : null;
}

export async function deviceStatus(): Promise<DeviceStatus> {
  const api = promptApi();
  if (!api) {
    return {
      kind: "unsupported",
      reason:
        "This browser has no built-in AI model. Desktop Chrome 139 or newer is needed, with " +
        "the prompt-api-for-gemini-nano-multimodal-input flag enabled.",
    };
  }

  try {
    switch (await api.availability()) {
      case "available":
        return { kind: "ready" };
      case "downloadable":
        return { kind: "downloadable" };
      case "downloading":
        return { kind: "downloading", percent: null };
      default:
        return {
          kind: "unavailable",
          reason:
            "Chrome reports the built-in model cannot run on this device. It is usually free " +
            "disk space — Gemini Nano needs a few GB.",
        };
    }
  } catch (error) {
    return { kind: "unavailable", reason: String(error) };
  }
}

/**
 * Start (or resume) the Gemini Nano download.
 *
 * MUST be called from inside a click handler. Chrome gates the download behind
 * user activation, so calling this on mount — on an interval, or from a
 * `useEffect` — fails with no useful error. That is why the Home screen has a
 * real button for it rather than doing it quietly on first load.
 *
 * Resolves when the download finishes. For `PREFER_*` modes you do not need to
 * await it: those modes fall back to cloud while the download runs, which is
 * the behaviour we want — the student gets an answer now and a faster, private
 * one later.
 */
export async function startDeviceDownload(
  mode: RouteMode,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const model = modelFor(mode);
  await model.initializeDeviceModel((fraction: number) => {
    // The SDK reports a fraction; two decimal places of a percent is what the
    // docs' own example shows, and it is enough to see that it is moving.
    onProgress?.(Math.round(fraction * 10000) / 100);
  });
}

/**
 * Translate `inferenceSource` into our own `Route`.
 *
 * Compared against the SDK's own `InferenceSource` constant rather than a
 * string literal, because the two are easy to get wrong: the published docs
 * show the *constant names* (`ON_DEVICE`), while the values the SDK actually
 * sets are `"on_device"` and `"in_cloud"`. Hardcoding what the docs show would
 * have produced an app where the badge never resolved.
 *
 * The uppercase comparison is a deliberate second net, so that a future SDK
 * switching to the uppercase form does not silently break every badge. Both
 * spellings normalise here, once, and nothing else in the app knows either.
 */
export function readRoute(inferenceSource: unknown): Route | null {
  if (inferenceSource === InferenceSource.ON_DEVICE) return "on-device";
  if (inferenceSource === InferenceSource.IN_CLOUD) return "cloud";

  const upper = String(inferenceSource ?? "").toUpperCase();
  if (upper === "ON_DEVICE") return "on-device";
  if (upper === "IN_CLOUD") return "cloud";
  return null;
}
