import { Button } from "../components/Button";

/**
 * Screen 2 — "what this costs you", answered honestly, in the student's terms.
 *
 * The first draft of this screen explained the architecture: which model was
 * larger, whose servers it ran on, that the badge came from the SDK rather
 * than a guess. All true, none of it the student's problem. Someone deciding
 * whether to tap "start" wants to know three things:
 *
 *     will this work when my data runs out?
 *     is it going to cost me?
 *     where do my notes go?
 *
 * So that is what this answers, in that order. The engines are described by
 * what they buy you — free and offline, or sharper and online — rather than by
 * what they are. The one genuinely technical sentence left is the privacy one,
 * because a student is entitled to know when their notes leave the device, and
 * no amount of friendly wording makes it acceptable to skip that.
 */

const MODES = [
  {
    tone: "on-device" as const,
    title: "Offline",
    cost: "No data",
    lines: [
      "Works with your data finished, on a bad network, or in airplane mode.",
      "Your notes never leave this device.",
      "Questions are simpler — it is a small model running on your own hardware.",
    ],
  },
  {
    tone: "cloud" as const,
    title: "Online",
    cost: "Uses data",
    lines: [
      "Sharper questions and better explanations, especially on long notes.",
      "Your notes are sent to Google to be processed, then the answer comes back.",
      "Needs a network.",
    ],
  },
];

interface ConsentScreenProps {
  onAccept: () => void;
  onBack: () => void;
}

export function ConsentScreen({ onAccept, onBack }: ConsentScreenProps) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col px-5 pb-8 pt-6">
      <button
        type="button"
        onClick={onBack}
        className="self-start text-[13px] font-semibold text-text-muted"
      >
        ‹ Back
      </button>

      <div className="pt-6">
        <h1 className="m-0 font-[family-name:var(--font-display)] text-[26px] font-bold leading-tight">
          It works with or without data
        </h1>
        <p className="m-0 pt-2.5 text-[14px] leading-relaxed text-text-muted">
          The app picks whichever is available and tells you which one it used. You are never left
          guessing, and you can force either one in Settings.
        </p>
      </div>

      <div className="flex flex-col gap-3 pt-6">
        {MODES.map((mode) => (
          <ModeCard key={mode.title} {...mode} />
        ))}
      </div>

      <div className="rounded-[var(--radius-card)] border border-border bg-surface p-3.5 mt-5">
        <p className="m-0 text-[13px] font-semibold">If you would rather stay offline always</p>
        <p className="m-0 pt-1.5 text-[12.5px] leading-relaxed text-text-muted">
          Turn on <span className="font-semibold text-text">Offline only</span> in Settings. Your
          notes will never be sent anywhere — and if the offline engine is not ready, the app will
          say so rather than quietly going online behind your back.
        </p>
      </div>

      <div className="mt-auto flex flex-col gap-3 pt-8">
        <Button onClick={onAccept}>Got it — start studying</Button>
        <p className="m-0 text-center text-[11.5px] leading-relaxed text-text-muted opacity-75">
          Saved quizzes stay on this device. No account needed.
        </p>
      </div>
    </div>
  );
}

function ModeCard({
  tone,
  title,
  cost,
  lines,
}: {
  tone: "on-device" | "cloud";
  title: string;
  cost: string;
  lines: string[];
}) {
  // The two route colors, used here for the first time so the student meets
  // them attached to a benefit rather than to a technical label.
  const accent =
    tone === "on-device"
      ? "border-on-device/45 bg-on-device-tint text-on-device"
      : "border-cloud/45 bg-cloud-tint text-cloud";

  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 font-[family-name:var(--font-display)] text-[17px] font-bold">
          {title}
        </h2>
        <span
          className={`rounded-[var(--radius-chip)] border px-2.5 py-1 text-[11.5px] font-semibold ${accent}`}
        >
          {cost}
        </span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0 pt-3">
        {lines.map((line) => (
          <li key={line} className="flex gap-2.5 text-[13px] leading-relaxed text-text-muted">
            <span aria-hidden="true" className="pt-[7px] shrink-0 opacity-60">
              <svg width="5" height="5" viewBox="0 0 6 6" fill="currentColor">
                <circle cx="3" cy="3" r="3" />
              </svg>
            </span>
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
