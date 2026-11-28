import { useEffect, useRef, useState } from "react";
import { listen, type Listening, type SttRoute } from "../voice/stt";
import { VoiceBadge } from "./RouteBadge";

/**
 * Dictate notes instead of typing them.
 *
 * This is the feature that makes the app usable for the student it is actually
 * for: someone revising from a textbook who is not going to retype two pages
 * into a phone. They read it aloud instead.
 *
 * `onPartial` streams words into the textarea while they talk, so they can see
 * it working. The final transcript is *appended* to whatever is already in the
 * box rather than replacing it — a student who dictates, stops to think, then
 * dictates again expects two paragraphs, not the second one only.
 */

interface MicButtonProps {
  /**
   * Called the moment the mic opens, before any audio.
   *
   * The caller needs this to snapshot whatever is already in the textarea:
   * interim results stream in as replacements, so without a snapshot taken at
   * start the first partial would wipe text the student typed by hand.
   */
  onStart?: () => void;
  /** Called with interim text while speaking (browser route only). */
  onPartial: (text: string) => void;
  /** Called once with the final transcript. */
  onFinal: (text: string) => void;
  /** False in on-device-only mode: refuse rather than send audio out. */
  allowCloud: boolean;
  disabled?: boolean;
}

export function MicButton({
  onStart,
  onPartial,
  onFinal,
  allowCloud,
  disabled,
}: MicButtonProps) {
  const [active, setActive] = useState(false);
  const [route, setRoute] = useState<SttRoute | null>(null);
  const [error, setError] = useState<string | null>(null);
  const session = useRef<Listening | null>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      // Cancel, not stop: a half-finished transcript should not land in a
      // textarea on a screen the student has already left.
      session.current?.cancel();
      session.current = null;
    };
  }, []);

  function start() {
    setError(null);
    setRoute(null);
    // Before `listen` — if it throws because the mode forbids the only
    // available route, the caller's snapshot is harmless, but taking it after
    // a successful start would race the first partial result.
    onStart?.();

    let handle: { session: Listening; result: Promise<{ text: string; route: SttRoute }> };
    try {
      handle = listen(allowCloud, {
        onPartial,
        onRoute: (value) => {
          if (live.current) setRoute(value);
        },
      });
    } catch (cause) {
      // Thrown synchronously when the mode forbids the only available route.
      setError(cause instanceof Error ? cause.message : String(cause));
      return;
    }

    session.current = handle.session;
    setActive(true);

    handle.result
      .then(({ text }) => {
        if (live.current && text) onFinal(text);
      })
      .catch((cause: unknown) => {
        const message = cause instanceof Error ? cause.message : String(cause);
        if (live.current && message !== "cancelled") setError(message);
      })
      .finally(() => {
        if (live.current) setActive(false);
        session.current = null;
      });
  }

  function stop() {
    session.current?.stop();
    setActive(false);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={active ? stop : start}
          aria-pressed={active}
          className={`inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-chip)] border px-3
            text-[13px] font-semibold transition-colors disabled:opacity-40
            ${
              active
                ? "border-accent bg-accent-tint text-accent"
                : "border-border-strong bg-surface-high text-text active:bg-surface"
            }`}
        >
          {active ? (
            <span className="hs-pulse inline-block size-2.5 rounded-full bg-accent" />
          ) : (
            <MicGlyph />
          )}
          {active ? "Stop & use" : "Dictate"}
        </button>

        {route ? <VoiceBadge route={route} /> : null}
      </div>

      {active ? (
        <p className="m-0 text-[12px] text-text-muted">
          Listening. Read your notes aloud, then press stop.
        </p>
      ) : null}
      {error ? <p className="m-0 text-[12px] text-negative">{error}</p> : null}
    </div>
  );
}

function MicGlyph() {
  return (
    <svg width="13" height="14" viewBox="0 0 14 16" fill="none" aria-hidden="true">
      <rect x="4.8" y="1.2" width="4.4" height="7.6" rx="2.2" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M2.4 7.4a4.6 4.6 0 0 0 9.2 0M7 12v2.6"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
