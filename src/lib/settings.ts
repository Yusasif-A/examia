/**
 * Settings, with a hook so every screen sees a change at once.
 *
 * Settings live in localStorage, not Remote Config, for one reason: the
 * on-device-only toggle is a privacy promise, and a privacy promise that a
 * server can change remotely is not one. Remote Config is used for the prompt
 * tuning and the default route (see `remoteConfig.ts`), which are product
 * decisions rather than promises.
 */

import { useEffect, useState } from "react";
import type { RouteMode } from "../firebase/hybrid";
import type { VoicePreference } from "../voice/tts";
import type { Language, Level, StudyMode } from "../ai/types";

export interface Settings {
  routeMode: RouteMode;
  voice: VoicePreference;
  /** Set once the first-run consent card has been acknowledged. */
  consented: boolean;

  /* Code mode. Persisted because a student practising Python this week is
     practising Python next week too, and re-picking it every visit is a tax
     on the thing they do most. */
  studyMode: StudyMode;
  language: Language;
  level: Level;
  topic: string;
}

const KEY = "hsk.settings.v1";

/**
 * `routeMode` starts at `prefer-on-device` so the app shows off the thing it
 * is for. Remote Config can move this default for people who have not chosen
 * yet (see `remoteConfig.ts`) — it never overrides a choice already made.
 */
const DEFAULTS: Settings = {
  routeMode: "prefer-on-device",
  voice: "prefer-on-device",
  consented: false,
  studyMode: "notes",
  language: "Python",
  level: "Beginner",
  topic: "",
};

const listeners = new Set<(settings: Settings) => void>();

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    // Spread over the defaults rather than trusting the stored object, so a
    // setting added in a later version has a value for an existing user.
    return { ...DEFAULTS, ...parsed };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(update: Partial<Settings>): Settings {
  const next = { ...loadSettings(), ...update };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch (error) {
    console.warn("[settings] could not persist", error);
  }
  for (const listener of listeners) listener(next);
  return next;
}

/**
 * Read settings reactively.
 *
 * Returns a setter rather than exposing `saveSettings` directly so that a
 * screen cannot update storage without the rest of the app being told — which
 * is how the route badge and the Settings screen got out of step in the first
 * draft.
 */
export function useSettings(): [Settings, (update: Partial<Settings>) => void] {
  const [settings, setSettings] = useState<Settings>(loadSettings);

  useEffect(() => {
    listeners.add(setSettings);
    return () => {
      listeners.delete(setSettings);
    };
  }, []);

  return [settings, (update) => setSettings(saveSettings(update))];
}

/** True when the student has asked for nothing to leave the device. */
export function isPrivateMode(settings: Settings): boolean {
  return settings.routeMode === "only-on-device";
}
