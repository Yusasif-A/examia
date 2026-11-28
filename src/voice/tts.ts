/**
 * Text to speech, hybrid — the same on-device-first idea as the brain, applied
 * to the voice.
 *
 *   on-device  the browser's own `speechSynthesis`. Free, instant, offline,
 *              no audio leaves the machine. Quality is whatever the OS ships.
 *   cloud      ElevenLabs through our Function proxy. Much better voice,
 *              costs a request, needs a network, and the text does leave the
 *              device — which is exactly why the badge exists.
 *
 * The key never reaches the browser. The client posts text to `/api/voice/tts`
 * and gets audio back; the Function holds `ELEVENLABS_API_KEY`. In dev Vite
 * proxies that path to the Functions emulator, so this file has no idea
 * whether it is in dev or prod.
 *
 * `ONLY_ON_DEVICE` mode is honoured here too. Routing voice to the cloud while
 * the brain is pinned on-device would leak the very content the mode promised
 * to keep local — the notes are *in* the text being spoken.
 */

import { speakable } from "./speakable";
import type { Route } from "../firebase/hybrid";

export type VoicePreference = "prefer-on-device" | "only-on-device" | "prefer-cloud";

const VOICE_API = (import.meta.env.VITE_VOICE_API as string | undefined)?.trim() || "/api/voice";

export interface SpeakResult {
  route: Route;
  /** Set when the chosen route failed and the other one was used instead. */
  fellBackBecause?: string;
}

/** A handle on speech in progress, so a screen can stop it on unmount. */
export interface Speaking {
  stop(): void;
}

let current: Speaking | null = null;

/** Stop whatever is being said. Safe to call when nothing is. */
export function stopSpeaking(): void {
  current?.stop();
  current = null;
}

export function deviceVoiceSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Speak some text, resolving once speech has *finished* — not once it starts.
 *
 * Callers use that to re-enable a button, so resolving early would let a
 * student queue six overlapping voices by tapping fast.
 */
export async function speak(
  text: string,
  preference: VoicePreference,
  onRoute?: (result: SpeakResult) => void,
): Promise<SpeakResult> {
  stopSpeaking();

  const spoken = speakable(text);
  if (!spoken) return { route: "on-device" };

  const cloudFirst = preference === "prefer-cloud";
  const cloudAllowed = preference !== "only-on-device";

  if (cloudFirst && cloudAllowed) {
    try {
      const result: SpeakResult = { route: "cloud" };
      onRoute?.(result);
      await speakViaCloud(spoken);
      return result;
    } catch (error) {
      if (!deviceVoiceSupported()) throw error;
      const result: SpeakResult = {
        route: "on-device",
        fellBackBecause: describe(error),
      };
      onRoute?.(result);
      await speakViaDevice(spoken);
      return result;
    }
  }

  if (deviceVoiceSupported()) {
    try {
      const result: SpeakResult = { route: "on-device" };
      onRoute?.(result);
      await speakViaDevice(spoken);
      return result;
    } catch (error) {
      if (!cloudAllowed) throw error;
      const result: SpeakResult = { route: "cloud", fellBackBecause: describe(error) };
      onRoute?.(result);
      await speakViaCloud(spoken);
      return result;
    }
  }

  if (!cloudAllowed) {
    throw new Error(
      "Phone voice only is on, and this browser has no built-in voice. Nothing was sent out.",
    );
  }
  const result: SpeakResult = {
    route: "cloud",
    fellBackBecause: "this browser has no built-in speech",
  };
  onRoute?.(result);
  await speakViaCloud(spoken);
  return result;
}

/* ─────────────────────────── on-device ─────────────────────────── */

/**
 * Pick the least robotic English voice the OS offers.
 *
 * Chrome's default is often the worst one installed, and on Windows the
 * "Natural" voices are dramatically better, so it is worth looking.
 */
function pickDeviceVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;

  const english = voices.filter((voice) => voice.lang.toLowerCase().startsWith("en"));
  const pool = english.length > 0 ? english : voices;

  const preferred = pool.find((voice) => /natural|neural|premium|enhanced/i.test(voice.name));
  return preferred ?? pool.find((voice) => voice.localService) ?? pool[0] ?? null;
}

function speakViaDevice(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickDeviceVoice();
    if (voice) utterance.voice = voice;
    // Slightly under the default. Revision audio read at full speed is hard
    // to follow, and a student can always read faster than they can listen.
    utterance.rate = 0.95;
    utterance.pitch = 1;

    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      current = null;
      if (error) reject(error);
      else resolve();
    };

    utterance.onend = () => finish();
    utterance.onerror = (event) => {
      // A deliberate stop() fires 'error' with reason 'interrupted' or
      // 'canceled'. That is not a failure and must not trigger a cloud
      // fallback — otherwise pressing stop would start the cloud voice.
      if (event.error === "interrupted" || event.error === "canceled") finish();
      else finish(new Error(`browser speech failed: ${event.error}`));
    };

    current = {
      stop() {
        window.speechSynthesis.cancel();
        finish();
      },
    };

    window.speechSynthesis.speak(utterance);
  });
}

/**
 * Voices load asynchronously in Chrome: the first `getVoices()` returns [].
 * Call this once at startup so the first tap is not the silent one.
 */
export function warmDeviceVoices(): void {
  if (!deviceVoiceSupported()) return;
  if (window.speechSynthesis.getVoices().length > 0) return;
  const handler = () => {
    window.speechSynthesis.removeEventListener("voiceschanged", handler);
  };
  window.speechSynthesis.addEventListener("voiceschanged", handler);
  window.speechSynthesis.getVoices();
}

/* ─────────────────────────── cloud ─────────────────────────── */

async function speakViaCloud(text: string): Promise<void> {
  const response = await fetch(`${VOICE_API}/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    throw new Error(`cloud voice returned ${response.status}: ${await safeText(response)}`);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);

  await new Promise<void>((resolve, reject) => {
    const audio = new Audio(url);
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      current = null;
      if (error) reject(error);
      else resolve();
    };

    audio.onended = () => finish();
    audio.onerror = () => finish(new Error("the returned audio could not be played"));

    current = {
      stop() {
        audio.pause();
        finish();
      },
    };

    void audio.play().catch((error: unknown) => finish(error as Error));
  });
}

async function safeText(response: Response): Promise<string> {
  try {
    return (await response.text()).slice(0, 200);
  } catch {
    return "(no body)";
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
