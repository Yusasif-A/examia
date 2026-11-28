/**
 * Speech to text, hybrid.
 *
 *   on-device  the browser's `SpeechRecognition`. Note the honest caveat below.
 *   cloud      record with MediaRecorder, post the clip to `/api/voice/stt`,
 *              which forwards it to ElevenLabs Scribe behind our key.
 *
 * ── The honest caveat, which the UI repeats ──
 * Chrome's `SpeechRecognition` is NOT guaranteed to be on-device. Unless the
 * page sets `processLocally`, Chrome may stream the audio to Google's servers.
 * So this module checks `SpeechRecognition.availableOnDevice` and sets
 * `processLocally = true` when the browser supports it, and only then claims
 * the on-device badge. When it cannot make that guarantee it says "browser"
 * rather than "on-device", because a privacy badge that is wrong is worse than
 * no badge.
 *
 * In `only-on-device` mode, dictation is refused outright unless the browser
 * confirms local processing. The notes a student dictates are the content the
 * mode exists to protect.
 */

export type SttRoute = "on-device" | "browser" | "cloud";

export interface Transcript {
  text: string;
  route: SttRoute;
}

const VOICE_API = (import.meta.env.VITE_VOICE_API as string | undefined)?.trim() || "/api/voice";

/* ───────────────── browser SpeechRecognition typings ───────────────── */
/* Typed locally: TypeScript's DOM lib has no SpeechRecognition, and the
   on-device additions (`processLocally`, `availableOnDevice`) are newer than
   anything shipped in @types. */

interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly length: number;
  readonly isFinal: boolean;
  item(index: number): RecognitionAlternative;
  [index: number]: RecognitionAlternative;
}
interface RecognitionResultList {
  readonly length: number;
  item(index: number): RecognitionResult;
  [index: number]: RecognitionResult;
}
interface RecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: RecognitionResultList;
}
interface RecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message?: string;
}
interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
}
interface RecognitionConstructor {
  new (): Recognition;
  availableOnDevice?: (lang: string) => Promise<string>;
  installOnDevice?: (lang: string) => Promise<boolean>;
}

function recognitionCtor(): RecognitionConstructor | null {
  const scope = globalThis as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function dictationSupported(): boolean {
  return recognitionCtor() !== null || typeof MediaRecorder !== "undefined";
}

/**
 * Can the browser transcribe without sending audio anywhere?
 *
 * Returns false when the API exists but gives no local guarantee — which is
 * the common case today, and the reason this function exists rather than
 * assuming.
 */
export async function localDictationAvailable(lang = "en-US"): Promise<boolean> {
  const Ctor = recognitionCtor();
  if (!Ctor?.availableOnDevice) {
    localReady = false;
    return false;
  }
  try {
    const state = await Ctor.availableOnDevice(lang);
    localReady = state === "available";
    // "downloadable" means the pack exists but is not installed yet. Start the
    // download in the background so the next attempt can be a true on-device
    // one; this attempt still uses the browser route.
    if (state === "downloadable" && Ctor.installOnDevice) {
      void Ctor.installOnDevice(lang)
        .then((ok) => {
          if (ok) localReady = true;
        })
        .catch(() => {});
    }
    return localReady;
  } catch {
    localReady = false;
    return false;
  }
}

/**
 * Whether the local language pack is installed, as last measured.
 *
 * This is cached because `listen()` has to be synchronous — it must be called
 * straight from the click, or the browser refuses the microphone — so it
 * cannot await an availability check of its own.
 *
 * It matters because of a real failure: asking for `processLocally` when the
 * pack is NOT installed makes Chrome reject the session with
 * `language-not-supported`, and the student sees "dictation failed" on a
 * browser whose ordinary dictation works perfectly well. Requesting local
 * processing only when it is actually available keeps the feature working and
 * only costs the On-device badge.
 */
let localReady: boolean | null = null;

/** A dictation session in progress. */
export interface Listening {
  /** Finish and resolve the promise returned by `listen`. */
  stop(): void;
  /** Throw the session away without resolving a transcript. */
  cancel(): void;
}

export interface ListenHandlers {
  /** Fired as words arrive, so the textarea fills live. Browser route only. */
  onPartial?: (text: string) => void;
  /** Fired once the route is settled, before any audio is captured. */
  onRoute?: (route: SttRoute) => void;
}

/**
 * Start dictating. Returns the session handle plus a promise for the final
 * transcript — the caller needs the handle immediately (to wire a stop
 * button) and the text later.
 *
 * MUST be called from a user gesture: both `getUserMedia` and
 * `SpeechRecognition.start()` need user activation, and the microphone
 * permission prompt will not appear without it.
 */
export function listen(
  allowCloud: boolean,
  handlers: ListenHandlers = {},
): { session: Listening; result: Promise<Transcript> } {
  const Ctor = recognitionCtor();

  if (Ctor) {
    return listenViaBrowser(Ctor, allowCloud, handlers);
  }
  if (!allowCloud) {
    throw new Error(
      "Offline only is on, and this browser has no built-in dictation. No audio was recorded.",
    );
  }
  return listenViaCloud(handlers);
}

/* ─────────────────────────── browser route ─────────────────────────── */

function listenViaBrowser(
  Ctor: RecognitionConstructor,
  allowCloud: boolean,
  handlers: ListenHandlers,
): { session: Listening; result: Promise<Transcript> } {
  const recognition = new Ctor();
  recognition.lang = "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  // Ask for local processing. When the browser honours it the route is a true
  // "on-device"; when the property is simply ignored we must not claim that.
  let claimsLocal = false;
  if ("processLocally" in recognition && localReady === true) {
    recognition.processLocally = true;
    claimsLocal = recognition.processLocally === true;
  }
  const route: SttRoute = claimsLocal ? "on-device" : "browser";

  if (!allowCloud && route !== "on-device") {
    recognition.abort();
    throw new Error(
      "Offline only is on, but this browser cannot promise your recording stays on this " +
        "device — it may send the audio to its own servers. Nothing was recorded.",
    );
  }

  handlers.onRoute?.(route);

  let settled = false;
  let finalText = "";
  let cancelled = false;
  /** Captured so a synchronous `start()` failure can settle the promise. */
  let fail: (error: Error) => void = () => {};

  const result = new Promise<Transcript>((resolve, reject) => {
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve({ text: finalText.trim(), route });
    };
    fail = finish;

    recognition.onresult = (event) => {
      let interim = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const entry = event.results[index];
        if (!entry) continue;
        const text = entry[0]?.transcript ?? "";
        if (entry.isFinal) finalText += text;
        else interim += text;
      }
      handlers.onPartial?.(`${finalText}${interim}`.trim());
    };

    recognition.onerror = (event) => {
      // 'aborted' and 'no-speech' are a person pressing stop or saying
      // nothing. Neither is an error worth showing.
      if (event.error === "aborted" || event.error === "no-speech") return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        finish(new Error("Microphone access was blocked. Allow it in the address bar to dictate."));
        return;
      }
      if (event.error === "language-not-supported") {
        finish(
          new Error(
            "This browser has no speech pack installed for English yet. Type your question " +
              "instead, or try dictating again in a minute.",
          ),
        );
        return;
      }
      if (event.error === "network") {
        finish(new Error("Dictation needs the network on this browser, and it is offline."));
        return;
      }
      finish(new Error(`Dictation stopped: ${event.error}. Type your question instead.`));
    };

    recognition.onend = () => {
      if (cancelled) finish(new Error("cancelled"));
      else finish();
    };
  });

  /*
   * `start()` can throw synchronously — `InvalidStateError` if a session is
   * already running, or a platform error where the speech service is missing.
   *
   * Rethrowing alone would leave `result` pending forever, because nothing
   * else will ever settle it: no `onend`, no `onerror`. The caller would see
   * a mic button that never comes back. So the promise is settled first, then
   * the error is rethrown for the synchronous caller.
   */
  try {
    recognition.start();
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error));
    // The caller never receives `result` on this path — `listen()` throws
    // instead of returning — so nothing would attach a rejection handler and
    // the browser would log an unhandled rejection on top of the real error.
    // Settle it, swallow it here, and let the throw carry the message.
    result.catch(() => {});
    fail(failure);
    throw failure;
  }

  return {
    session: {
      stop: () => recognition.stop(),
      cancel: () => {
        cancelled = true;
        recognition.abort();
      },
    },
    result,
  };
}

/* ─────────────────────────── cloud route ─────────────────────────── */

function listenViaCloud(handlers: ListenHandlers): {
  session: Listening;
  result: Promise<Transcript>;
} {
  handlers.onRoute?.("cloud");

  let stopRecording: (() => void) | null = null;
  let cancel = false;

  const result = (async (): Promise<Transcript> => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { mimeType: pickMimeType() });

    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };

    stopRecording = () => {
      if (recorder.state !== "inactive") recorder.stop();
    };

    recorder.start();
    await stopped;
    // Release the microphone, or Chrome keeps showing the recording dot.
    for (const track of stream.getTracks()) track.stop();

    if (cancel) throw new Error("cancelled");
    if (chunks.length === 0) return { text: "", route: "cloud" };

    const audio = new Blob(chunks, { type: recorder.mimeType });
    const form = new FormData();
    form.append("audio", audio, `clip.${extensionFor(recorder.mimeType)}`);

    const response = await fetch(`${VOICE_API}/stt`, { method: "POST", body: form });
    if (!response.ok) {
      throw new Error(`transcription returned ${response.status}`);
    }
    const body = (await response.json()) as { text?: string };
    return { text: (body.text ?? "").trim(), route: "cloud" };
  })();

  return {
    session: {
      stop: () => stopRecording?.(),
      cancel: () => {
        cancel = true;
        stopRecording?.();
      },
    },
    result,
  };
}

/** Chrome gives webm/opus, Safari mp4. Ask for what the browser actually has. */
function pickMimeType(): string {
  for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

function extensionFor(mimeType: string): string {
  if (mimeType.includes("mp4")) return "mp4";
  return "webm";
}
