import { useEffect, useRef, useState } from "react";
import { speak, stopSpeaking, type VoicePreference } from "../voice/tts";
import { VoiceBadge } from "./RouteBadge";

/**
 * Speak-this-aloud, with the route it used.
 *
 * It is a toggle, not a fire-and-forget: tapping while speaking stops. The
 * first draft only started playback, and the result was that a student who
 * tapped the wrong card had to listen to the whole thing or reload the page.
 *
 * Speech is cancelled on unmount. Browser speech synthesis is a window-level
 * singleton, so navigating away mid-sentence otherwise leaves a disembodied
 * voice reading a flashcard on a screen that no longer exists.
 */

interface SpeakButtonProps {
  text: string;
  preference: VoicePreference;
  /** `inline` for a row of cards; `wide` for the one under a question. */
  layout?: "inline" | "wide";
  label?: string;
}

export function SpeakButton({
  text,
  preference,
  layout = "inline",
  label = "Listen",
}: SpeakButtonProps) {
  const [busy, setBusy] = useState(false);
  const [route, setRoute] = useState<"on-device" | "cloud" | null>(null);
  /* Why the preferred voice was not used. Shown quietly — the student still
     got their audio, so this is a note, not a failure. */
  const [fellBack, setFellBack] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      stopSpeaking();
    };
  }, []);

  async function toggle() {
    if (busy) {
      stopSpeaking();
      setBusy(false);
      return;
    }

    setError(null);
    setFellBack(null);
    setBusy(true);
    try {
      await speak(text, preference, (result) => {
        if (!live.current) return;
        setRoute(result.route);
        setFellBack(result.fellBackBecause ?? null);
      });
    } catch (cause) {
      if (live.current) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (live.current) setBusy(false);
    }
  }

  const wide = layout === "wide";

  return (
    <div className={wide ? "flex flex-col gap-1.5" : "inline-flex flex-col items-start gap-1"}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void toggle()}
          aria-pressed={busy}
          className={`inline-flex min-h-9 items-center gap-2 rounded-[var(--radius-chip)] border
            border-border-strong bg-surface-high px-3 text-[13px] font-semibold text-text
            active:bg-surface ${wide ? "w-full justify-center" : ""}`}
        >
          {busy ? <StopGlyph /> : <SpeakerGlyph />}
          {busy ? "Stop" : label}
        </button>
        {route && !error ? <VoiceBadge route={route} /> : null}
      </div>
      {error ? <p className="m-0 text-[12px] text-negative">{error}</p> : null}
      {!error && fellBack ? (
        <p className="m-0 text-[11.5px] leading-snug text-text-muted">
          Used the other voice — {fellBack}
        </p>
      ) : null}
    </div>
  );
}

function SpeakerGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8.5 2.5 5 5.5H2.5v5H5l3.5 3v-11Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M11 5.6a3.3 3.3 0 0 1 0 4.8M12.9 3.5a6 6 0 0 1 0 9"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function StopGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor" />
    </svg>
  );
}
