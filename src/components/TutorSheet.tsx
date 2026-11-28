import { useEffect, useRef, useState } from "react";
import { askTutor, TUTOR_SUGGESTIONS, type TutorAction, type TutorTurn } from "../ai/tutor";
import { MicButton } from "./MicButton";
import { RouteBadge } from "./RouteBadge";
import { SpeakButton } from "./SpeakButton";
import { Spinner } from "./Button";
import { speak, stopSpeaking } from "../voice/tts";
import { useSettings } from "../lib/settings";
import type { QuizQuestion } from "../ai/types";

/**
 * The tutor, opened from a question the student has answered.
 *
 * It is a bottom sheet rather than a separate screen on purpose: the question
 * stays on screen behind it. An explanation detached from its question is
 * unverifiable — the student cannot tell whether the tutor is talking about
 * the thing they actually got wrong.
 *
 * Every tutor reply carries its own route badge, because the tutor goes
 * through the same hybrid path as everything else and the student is entitled
 * to the same honesty about where their words went.
 */

interface TutorSheetProps {
  question: QuizQuestion;
  chosen: number | undefined;
  questionNumber: number;
  onClose: () => void;
}

export function TutorSheet({ question, chosen, questionNumber, onClose }: TutorSheetProps) {
  const [settings] = useSettings();
  const [turns, setTurns] = useState<TutorTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [handsFree, setHandsFree] = useState(false);

  const abort = useRef<AbortController | null>(null);
  const live = useRef(true);
  const scroller = useRef<HTMLDivElement>(null);
  const beforeDictation = useRef("");

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      abort.current?.abort();
      stopSpeaking();
    };
  }, []);

  // Keep the newest turn in view. Without this the reply lands below the fold
  // and looks like nothing happened.
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  async function send(action: TutorAction, message?: string) {
    if (busy) return;
    setError(null);
    setBusy(true);
    stopSpeaking();

    const studentSaid =
      action === "ask"
        ? (message ?? "").trim()
        : (TUTOR_SUGGESTIONS.find((s) => s.id === action)?.label ?? action);

    const history = [...turns, { role: "student" as const, text: studentSaid }];
    setTurns(history);

    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;

    try {
      const reply = await askTutor({
        question,
        chosen,
        action,
        ...(message ? { message } : {}),
        history: turns,
        routeMode: settings.routeMode,
        signal: controller.signal,
      });
      if (!live.current) return;
      setTurns([...history, { role: "tutor", text: reply.text, route: reply.route }]);

      // Hands-free: read the reply out without another tap. Only when the
      // student turned it on, because audio starting by itself in a library
      // is its own kind of failure.
      if (handsFree) {
        void speak(reply.text, settings.voice).catch(() => {
          /* the text is on screen; a silent failure is acceptable here */
        });
      }
    } catch (cause) {
      if (!live.current || controller.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : String(cause));
      // Drop the student turn that got no answer, so retrying does not stack
      // the same question twice in the history.
      setTurns(turns);
    } finally {
      if (live.current) setBusy(false);
    }
  }

  const askedAnything = turns.length > 0;
  const gotItWrong = chosen !== undefined && chosen !== question.answer;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button
        type="button"
        aria-label="Close the tutor"
        onClick={onClose}
        className="absolute inset-0 bg-black/60"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tutor"
        className="relative flex max-h-[88dvh] w-full max-w-[520px] flex-col rounded-t-[20px] border-t border-border bg-surface"
      >
        {/* header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 pb-3 pt-4">
          <div className="min-w-0">
            <p className="m-0 text-[11px] font-bold uppercase tracking-[0.14em] text-text-muted">
              Tutor · Question {questionNumber}
            </p>
            <p className="m-0 truncate pt-1 text-[13.5px] font-semibold">{question.stem}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-[var(--radius-chip)] border border-border bg-bg px-3 py-1.5 text-[12px] font-semibold text-text-muted"
          >
            Close
          </button>
        </div>

        {/* conversation */}
        <div ref={scroller} className="flex-1 overflow-y-auto px-5 py-4">
          {!askedAnything ? (
            <div className="rounded-[var(--radius-card)] border border-border bg-bg p-3.5">
              <p className="m-0 text-[13px] leading-relaxed text-text-muted">
                {gotItWrong
                  ? "You picked the wrong one. Ask why — that is where the learning is."
                  : "Got it right. Ask anything about it, or get a similar one to be sure."}
              </p>
            </div>
          ) : null}

          <div className="flex flex-col gap-3 pt-1">
            {turns.map((turn, index) =>
              turn.role === "student" ? (
                <p
                  key={index}
                  className="m-0 self-end rounded-[var(--radius-card)] rounded-br-sm bg-accent-tint px-3.5 py-2.5 text-[13.5px] leading-relaxed text-text"
                  style={{ maxWidth: "85%" }}
                >
                  {turn.text}
                </p>
              ) : (
                <div key={index} className="flex flex-col gap-2" style={{ maxWidth: "92%" }}>
                  <div className="rounded-[var(--radius-card)] rounded-bl-sm border border-border bg-bg px-3.5 py-3">
                    <p className="m-0 whitespace-pre-wrap text-[13.5px] leading-relaxed">
                      {turn.text}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {turn.route ? <RouteBadge route={turn.route} size="sm" /> : null}
                    <SpeakButton text={turn.text} preference={settings.voice} label="Listen" />
                  </div>
                </div>
              ),
            )}

            {busy ? (
              <div className="flex items-center gap-2.5 self-start rounded-[var(--radius-card)] border border-border bg-bg px-3.5 py-3">
                <Spinner className="text-accent" />
                <span className="text-[13px] text-text-muted">Thinking…</span>
              </div>
            ) : null}
          </div>

          {error ? (
            <p className="m-0 pt-3 text-[12.5px] leading-relaxed text-negative">{error}</p>
          ) : null}
        </div>

        {/* actions */}
        <div className="border-t border-border px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-2.5">
            {TUTOR_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.id}
                type="button"
                disabled={busy}
                onClick={() => void send(suggestion.id)}
                className="shrink-0 rounded-[var(--radius-chip)] border border-border-strong bg-bg px-3 py-2 text-[12.5px] font-semibold text-text disabled:opacity-40"
              >
                {suggestion.label}
              </button>
            ))}
          </div>

          <div className="flex items-end gap-2">
            <textarea
              rows={1}
              value={draft}
              disabled={busy}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // Enter sends; Shift+Enter makes a new line. A phone keyboard
                // has no Shift, so the Ask button is the real path there.
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (draft.trim()) {
                    void send("ask", draft.trim());
                    setDraft("");
                  }
                }
              }}
              placeholder="Ask your own question…"
              className="min-h-11 flex-1 resize-none rounded-[var(--radius-control)] border border-border-strong bg-bg px-3 py-3 text-[13.5px] outline-none placeholder:text-[13px] focus:border-accent"
            />
            <button
              type="button"
              disabled={busy || !draft.trim()}
              onClick={() => {
                void send("ask", draft.trim());
                setDraft("");
              }}
              className="min-h-11 shrink-0 rounded-[var(--radius-control)] bg-accent px-4 text-[13.5px] font-semibold text-on-accent disabled:opacity-40"
            >
              Ask
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5">
            <MicButton
              allowCloud={settings.routeMode !== "only-on-device"}
              disabled={busy}
              onStart={() => {
                beforeDictation.current = draft;
              }}
              onPartial={(text) => setDraft(join(beforeDictation.current, text))}
              onFinal={(text) => {
                const spoken = join(beforeDictation.current, text).trim();
                setDraft("");
                // Speaking a question means you want it asked, not typed into
                // a box for you to press a second button.
                if (spoken) void send("ask", spoken);
              }}
            />

            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-text-muted">
              <input
                type="checkbox"
                checked={handsFree}
                onChange={(event) => setHandsFree(event.target.checked)}
                className="size-4 accent-[var(--accent)]"
              />
              Read replies aloud
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

function join(existing: string, addition: string): string {
  if (!existing.trim()) return addition;
  if (!addition.trim()) return existing;
  return `${existing.replace(/\s+$/, "")} ${addition.replace(/^\s+/, "")}`;
}
