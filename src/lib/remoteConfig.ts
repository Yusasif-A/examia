/**
 * Remote Config — the two knobs worth turning without reshipping.
 *
 * Scope is deliberately narrow, and the line it draws matters:
 *
 *   TUNABLE   the on-device character budget, and the first-run default route.
 *             Both are product guesses. `ON_DEVICE_NOTE_LIMIT` is derived from
 *             a token estimate, and if real devices turn out to cope with more
 *             (or choke on less) that should be fixable in the console during
 *             a demo rather than in a redeploy.
 *
 *   NOT       anything the student has chosen. A privacy setting a server can
 *             change remotely is not a privacy setting. `only-on-device`, once
 *             picked, is untouchable from here — `defaultRouteMode` is read
 *             only for someone who has never opened Settings.
 *
 * Every read is a safe fallback: if Remote Config is not set up, is offline,
 * or returns nonsense, the compiled-in values are used and nothing logs an
 * error at the student.
 */

import { ON_DEVICE_NOTE_LIMIT } from "../ai/prompts";
import { loadSettings, saveSettings } from "./settings";
import type { RouteMode } from "../firebase/hybrid";

const VALID_MODES: readonly RouteMode[] = [
  "prefer-on-device",
  "only-on-device",
  "prefer-cloud",
  "only-cloud",
];

let noteLimit = ON_DEVICE_NOTE_LIMIT;

/** The live on-device budget. Call sites read this, not the constant. */
export function onDeviceNoteLimit(): number {
  return noteLimit;
}

/**
 * Fetch and activate, then apply what came back.
 *
 * Fire-and-forget from startup: nothing waits on it, because a config fetch on
 * a bad connection must not delay the first paint of a study app. The values
 * take effect for the next generation rather than this one, which is fine —
 * they are tuning, not correctness.
 */
export async function primeRemoteConfig(): Promise<void> {
  try {
    const [{ getFirebaseApp }, rc] = await Promise.all([
      import("../firebase/app"),
      import("firebase/remote-config"),
    ]);

    const config = rc.getRemoteConfig(getFirebaseApp());

    // Defaults so a value is available before the first fetch ever completes,
    // and after a failed one.
    config.defaultConfig = {
      on_device_note_limit: ON_DEVICE_NOTE_LIMIT,
      default_route_mode: "prefer-on-device",
    };
    // 1 hour. The SDK's 12-hour default would make a console change during a
    // live demo look like it did nothing.
    config.settings.minimumFetchIntervalMillis = 3_600_000;

    await rc.fetchAndActivate(config);

    const limit = rc.getNumber(config, "on_device_note_limit");
    // Sanity-bounded: a typo of 50 in the console would make every result an
    // empty quiz, and a typo of 500000 would blow the on-device context.
    if (Number.isFinite(limit) && limit >= 500 && limit <= 32000) {
      noteLimit = Math.floor(limit);
    }

    applyDefaultRoute(rc.getString(config, "default_route_mode"));
  } catch (error) {
    // Expected whenever Remote Config has not been set up for the project.
    console.info("[remote-config] not applied; using built-in defaults", error);
  }
}

/**
 * Move the default route only for someone who has not chosen one.
 *
 * `consented` is the marker for "has used the app". Before that, there is no
 * choice to respect; after it, there is, and this leaves it alone.
 */
function applyDefaultRoute(value: string): void {
  const mode = value.trim() as RouteMode;
  if (!VALID_MODES.includes(mode)) return;

  const current = loadSettings();
  if (current.consented) return;
  if (current.routeMode === mode) return;

  saveSettings({ routeMode: mode });
}
