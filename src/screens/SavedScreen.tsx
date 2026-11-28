import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { RouteBadge } from "../components/RouteBadge";
import { TabBar } from "../components/TabBar";
import { allSets, deleteSet, onSetsChanged } from "../lib/store";
import type { Result } from "../ai/types";

/**
 * Saved sets — the part of the app that genuinely works with no network.
 *
 * Each row keeps the badge from when it was generated. That is deliberate
 * history, not decoration: a student comparing two quizzes on the same notes
 * can see that the thin one came from the on-device model and the thorough one
 * came from the cloud, which is the clearest way the hybrid trade-off ever
 * shows itself.
 */

interface SavedScreenProps {
  onOpen: (result: Result) => void;
}

export function SavedScreen({ onOpen }: SavedScreenProps) {
  const [sets, setSets] = useState<Result[]>(allSets);
  const navigate = useNavigate();

  useEffect(() => onSetsChanged(() => setSets(allSets())), []);

  return (
    <div className="app-column pb-24">
      <div className="flex-1 px-5 pb-6 pt-7">
        <header>
          <h1 className="m-0 font-[family-name:var(--font-display)] text-[24px] font-bold">
            Saved
          </h1>
          <p className="m-0 pt-1.5 text-[13px] text-text-muted">
            {sets.length === 0
              ? "Nothing saved yet."
              : `${sets.length} set${sets.length === 1 ? "" : "s"} on this device. These open with no network.`}
          </p>
        </header>

        {sets.length === 0 ? (
          <div className="mt-8 rounded-[var(--radius-card)] border border-dashed border-border-strong p-6 text-center">
            <p className="m-0 text-[13.5px] leading-relaxed text-text-muted">
              Make a quiz or some flashcards, then press Save. Saved sets stay on this device and
              work in airplane mode.
            </p>
          </div>
        ) : (
          <ul className="m-0 grid list-none grid-cols-1 gap-2.5 p-0 pt-5 lg:grid-cols-2">
            {sets.map((set) => (
              <li key={set.id}>
                <article className="rounded-[var(--radius-card)] border border-border bg-surface p-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      onOpen(set);
                      navigate("/result");
                    }}
                    className="w-full text-left"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="m-0 text-[14px] font-semibold leading-snug">{set.title}</p>
                      <RouteBadge route={set.route} size="sm" />
                    </div>
                    <p className="m-0 pt-1.5 text-[12px] text-text-muted">
                      {describe(set)} · {when(set.createdAt)}
                    </p>
                  </button>
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => deleteSet(set.id)}
                      className="min-h-9 rounded-[var(--radius-chip)] px-2.5 text-[12px] font-semibold text-text-muted active:text-negative"
                    >
                      Delete
                    </button>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </div>

      <TabBar />
    </div>
  );
}

function describe(set: Result): string {
  const payload = set.payload;
  switch (payload.action) {
    case "quiz":
      return `${payload.questions.length} questions`;
    case "code-quiz":
      return `${payload.questions.length} code questions`;
    case "flashcards":
      return `${payload.cards.length} flashcards`;
    case "explain":
      return "Explanation";
    case "debug":
      return `${payload.challenge.language} · find the bug`;
    case "task":
      return `${payload.task.language} · coding task`;
    case "explain-code":
      return "Code explained";
    default:
      // Unreachable for current payloads, but a set saved by a newer build
      // should still list rather than crash the whole Saved screen.
      return "Saved set";
  }
}

/**
 * Relative time, because an absolute timestamp on a study set is noise — what
 * a student wants to know is whether this is the set they made this morning.
 */
function when(timestamp: number): string {
  const minutes = Math.round((Date.now() - timestamp) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}
