import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Button, Spinner } from "../components/Button";
import { EngineCard } from "../components/EngineCard";
import { SourceInput } from "../components/SourceInput";
import { TabBar } from "../components/TabBar";
import { CancelledError, generate, RouteError, ShapeError } from "../ai/generate";
import { needsSource } from "../ai/prompts";
import {
  actionsFor,
  LANGUAGES,
  LEVELS,
  type Action,
  type Language,
  type Level,
  type Result,
  type StudyMode,
} from "../ai/types";
import { onDeviceNoteLimit } from "../lib/remoteConfig";
import { useSettings } from "../lib/settings";

/**
 * Home — pick what you are studying, give it something to work from, choose
 * an action.
 *
 * The mode switch is at the top because it changes everything below it: notes
 * mode needs a source and refuses to invent material, code mode generates its
 * own and needs a language instead. Putting it anywhere else would make the
 * form appear to change by itself.
 */

interface HomeScreenProps {
  onResult: (result: Result) => void;
}

const MODES: { id: StudyMode; label: string; hint: string }[] = [
  { id: "notes", label: "My notes", hint: "Quiz yourself on material you already have" },
  { id: "code", label: "Programming", hint: "Practise a language — no notes needed" },
];

export function HomeScreen({ onResult }: HomeScreenProps) {
  const [settings, update] = useSettings();
  const navigate = useNavigate();

  const [source, setSource] = useState("");
  const [busy, setBusy] = useState<Action | null>(null);
  /** Seconds since the current request started, for the live counter. */
  const [elapsed, setElapsed] = useState(0);
  const abort = useRef<AbortController | null>(null);

  /*
   * A visible counter while it works.
   *
   * Without it there is no difference on screen between "thinking" and
   * "hung", so a slow answer and a dead connection look identical — which is
   * how a request that had actually stalled got left running for two minutes.
   */
  useEffect(() => {
    if (!busy) {
      setElapsed(0);
      return;
    }
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [busy]);

  // Abort in flight if the screen goes away, or the request outlives the page.
  useEffect(() => () => abort.current?.abort(), []);
  const [error, setError] = useState<{
    message: string;
    offerCloud: boolean;
    retry: Action | null;
  } | null>(null);

  const mode = settings.studyMode;
  const actions = actionsFor(mode);

  async function run(action: Action) {
    setError(null);
    setBusy(action);
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    try {
      const result = await generate({
        action,
        source,
        routeMode: settings.routeMode,
        code: { language: settings.language, level: settings.level, topic: settings.topic },
        signal: controller.signal,
      });
      onResult(result);
      navigate("/result");
    } catch (cause) {
      // The student pressed Stop. That is not a failure and gets no red box.
      if (cause instanceof CancelledError) return;
      setError({
        message: describe(cause),
        // Only offered when the failure *was* the privacy mode, so the escape
        // hatch never appears for an unrelated fault.
        offerCloud: cause instanceof RouteError && cause.deviceUnavailable,
        // Retry is offered only where it can actually help. A button that
        // reruns a request guaranteed to fail the same way is worse than no
        // button, because it reads as "your fault, try harder".
        retry: cause instanceof RouteError && cause.retryable ? action : null,
      });
    } finally {
      if (abort.current === controller) abort.current = null;
      setBusy(null);
    }
  }

  function stop() {
    abort.current?.abort();
    abort.current = null;
    setBusy(null);
  }

  const trimmed = source.trim();
  const limit = onDeviceNoteLimit();
  const routesToDevice = settings.routeMode !== "prefer-cloud" && settings.routeMode !== "only-cloud";
  const tooLong = routesToDevice && trimmed.length > limit;

  return (
    <div className="app-column pb-24">
      <div className="flex-1 px-5 pb-6 pt-7">
        {/*
          * Home says what the app is, every time, not just on day one.
          *
          * The first build put all the explaining on a first-run page and
          * then never showed it again, so by the second visit Home was a bare
          * form with no indication of what it made or why the badge mattered.
          * Someone who opens the app once a week should not have to remember.
          * The full page is still one tap away at /about.
          */}
        <header>
          <div className="flex items-center justify-between gap-3">
            <p className="m-0 text-[12px] font-bold uppercase tracking-[0.14em] text-text-muted">
              Study Kit
            </p>
            <button
              type="button"
              onClick={() => navigate("/")}
              className="rounded-[var(--radius-chip)] border border-border bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-text-muted"
            >
              About this app
            </button>
          </div>

          <h1 className="m-0 pt-2 font-[family-name:var(--font-display)] text-[25px] font-bold leading-tight">
            What are we working on?
          </h1>
          <p className="m-0 pt-2 text-[13.5px] leading-relaxed text-text-muted">
            Give it your notes, a PDF or your voice, and it will explain the hard parts, test you
            on them, and tutor you through whatever you get wrong. Or practise a programming
            language with no notes at all.
          </p>

          <div className="mt-3.5 flex items-start gap-2.5 rounded-[var(--radius-card)] border border-border bg-surface p-3">
            <span aria-hidden="true" className="mt-0.5 shrink-0 text-on-device">
              <svg width="15" height="15" viewBox="0 0 14 14" fill="none">
                <rect
                  x="3.5"
                  y="3.5"
                  width="7"
                  height="7"
                  rx="1.4"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M7 1v2.5M7 10.5V13M1 7h2.5M10.5 7H13"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <p className="m-0 text-[12.5px] leading-relaxed text-text-muted">
              It runs on <span className="font-semibold text-text">your device</span> when it can,
              so it costs no data — and every answer tells you which engine made it.
            </p>
          </div>
        </header>

        <div className="flex gap-2 pt-5">
          {MODES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => {
                update({ studyMode: entry.id });
                setError(null);
              }}
              aria-pressed={mode === entry.id}
              className={`flex-1 rounded-[var(--radius-card)] border p-3 text-left transition-colors ${
                mode === entry.id
                  ? "border-accent bg-accent-tint"
                  : "border-border bg-surface active:bg-surface-high"
              }`}
            >
              <span className="block text-[14px] font-semibold">{entry.label}</span>
              <span className="block pt-0.5 text-[11.5px] leading-snug text-text-muted">
                {entry.hint}
              </span>
            </button>
          ))}
        </div>

        <div className="pt-5">
          <EngineCard mode={settings.routeMode} />
        </div>

        {mode === "code" ? (
          <CodeControls
            language={settings.language}
            level={settings.level}
            topic={settings.topic}
            onChange={update}
          />
        ) : null}

        {/* Below this point the screen is two columns on a desktop: what you
            are working from on the left, what to do with it on the right. */}
        <div className="app-split pt-5">
        <div>
          <SourceInput
            value={source}
            onChange={setSource}
            label={mode === "notes" ? "Your notes" : "Code to explain (optional)"}
            placeholder={
              mode === "notes"
                ? "Paste your notes, upload a PDF, or read them out loud.\n\ne.g. Photosynthesis happens in the chloroplast…"
                : "Only needed for “Explain this code”. Paste a snippet here.\n\nThe other three make their own code."
            }
            allowCloud={settings.routeMode !== "only-on-device"}
            disabled={busy !== null}
            monospace={mode === "code"}
            allowPdf={mode === "notes"}
          />

          {tooLong ? (
            <p className="m-0 pt-2 text-[12px] leading-relaxed text-warn">
              Longer than the offline engine's budget. The first {limit.toLocaleString()} characters
              will be used, cut at a paragraph break — switch to Online first in Settings to use all
              of it.
            </p>
          ) : null}

        {busy ? (
          <div className="mt-6 flex items-center gap-3 rounded-[var(--radius-card)] border border-accent/40 bg-accent-tint p-3.5">
            <Spinner className="shrink-0 text-accent" />
            <div className="flex-1">
              <p className="m-0 text-[13px] font-semibold">Working…</p>
              <p className="tabular m-0 pt-0.5 text-[12px] text-text-muted">
                {elapsed}s
                {elapsed >= 20 ? " · taking longer than usual" : ""}
                {elapsed >= 45 ? " · retrying on a fresh connection" : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={stop}
              className="shrink-0 rounded-[var(--radius-chip)] border border-border-strong bg-surface px-3 py-2 text-[12.5px] font-semibold text-text"
            >
              Stop
            </button>
          </div>
        ) : null}
        </div>


        <section className="pt-6 lg:pt-0">
          <h2 className="m-0 pb-2.5 text-[13px] font-semibold text-text-muted">
            What should it make?
          </h2>
          <div className="flex flex-col gap-2.5">
            {actions.map((action, index) => {
              const requires = needsSource(action.id);
              const ready = !requires || trimmed.length >= 40;
              return (
                <ActionRow
                  key={action.id}
                  label={action.label}
                  blurb={action.blurb}
                  disabled={!ready || busy !== null}
                  busy={busy === action.id}
                  // One accent-solid element per screen: the first action is
                  // the primary, the rest are secondary.
                  primary={index === 0}
                  onClick={() => void run(action.id)}
                />
              );
            })}
          </div>

          {mode === "notes" && trimmed.length > 0 && trimmed.length < 40 ? (
            <p className="m-0 pt-2.5 text-[12px] text-text-muted">
              A little more to work from — at least a couple of sentences.
            </p>
          ) : null}
          {mode === "notes" && trimmed.length === 0 ? (
            <p className="m-0 pt-2.5 text-[12px] text-text-muted">
              Add some notes above and these light up.
            </p>
          ) : null}
        </section>
        </div>

        {error ? (
          <div className="mt-5 rounded-[var(--radius-card)] border border-negative/40 bg-negative-tint p-3.5">
            <p className="m-0 text-[13px] font-semibold">That did not work</p>
            <p className="m-0 pt-1.5 text-[12.5px] leading-relaxed text-text-muted">
              {error.message}
            </p>
            {error.offerCloud ? (
              <p className="m-0 pt-2 text-[12.5px] leading-relaxed text-text-muted">
                Nothing was sent anywhere. Set up offline mode above, or change the mode in
                Settings.
              </p>
            ) : null}
            {error.retry ? (
              <button
                type="button"
                onClick={() => void run(error.retry as Action)}
                disabled={busy !== null}
                className="mt-3 min-h-11 w-full rounded-[var(--radius-chip)] border border-accent
                  bg-accent-tint px-3 text-[13px] font-semibold text-accent disabled:opacity-40"
              >
                {busy ? "Trying…" : "Try again"}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <TabBar />
    </div>
  );
}

/* ─────────────────────────── code controls ─────────────────────────── */

function CodeControls({
  language,
  level,
  topic,
  onChange,
}: {
  language: Language;
  level: Level;
  topic: string;
  onChange: (update: { language?: Language; level?: Level; topic?: string }) => void;
}) {
  return (
    <section className="pt-5">
      <h2 className="m-0 pb-2.5 text-[13px] font-semibold text-text-muted">Language</h2>

      {/* A horizontal scroller rather than a <select>: twelve languages is
          few enough to show, and seeing the list is how someone discovers the
          app covers theirs. Bleeds to the screen edge so the row visibly runs
          off the side — that is the affordance telling you it scrolls. */}
      <div className="scroll-fade -mx-5">
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-5 py-1">
        {LANGUAGES.map((entry) => (
          <button
            key={entry}
            type="button"
            onClick={() => onChange({ language: entry })}
            aria-pressed={language === entry}
            className={`shrink-0 rounded-[var(--radius-chip)] border px-3 py-2 text-[13px] font-semibold transition-colors ${
              language === entry
                ? "border-accent bg-accent-tint text-accent"
                : "border-border bg-surface text-text-muted active:bg-surface-high"
            }`}
          >
              {entry}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 pt-3">
        {LEVELS.map((entry) => (
          <button
            key={entry}
            type="button"
            onClick={() => onChange({ level: entry })}
            aria-pressed={level === entry}
            className={`min-h-10 flex-1 rounded-[var(--radius-control)] border text-[13px] font-semibold transition-colors ${
              level === entry
                ? "border-accent bg-accent-tint text-accent"
                : "border-border bg-surface text-text-muted active:bg-surface-high"
            }`}
          >
            {entry}
          </button>
        ))}
      </div>

      <input
        type="text"
        value={topic}
        onChange={(event) => onChange({ topic: event.target.value })}
        placeholder="Topic — e.g. loops, recursion, async/await (optional)"
        className="mt-3 w-full rounded-[var(--radius-control)] border border-border bg-surface px-3.5
          py-3 text-[14px] outline-none placeholder:text-[13px] focus:border-border-strong"
      />
    </section>
  );
}

/* ─────────────────────────── action row ─────────────────────────── */

function ActionRow({
  label,
  blurb,
  disabled,
  busy,
  primary,
  onClick,
}: {
  label: string;
  blurb: string;
  disabled: boolean;
  busy: boolean;
  primary: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant={primary ? "primary" : "secondary"}
      disabled={disabled}
      onClick={onClick}
      className="flex items-center justify-between gap-3 text-left"
    >
      <span className="flex flex-col">
        <span>{label}</span>
        <span className="text-[12px] font-normal leading-snug opacity-70">{blurb}</span>
      </span>
      {busy ? <Spinner /> : <Chevron />}
    </Button>
  );
}

function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="m6 4 4 4-4 4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function describe(cause: unknown): string {
  if (cause instanceof ShapeError) {
    // A shape failure is the model's fault, not the student's, and retrying
    // genuinely does help — say so rather than showing a parser message.
    return `The model's answer could not be read. Try that again. (${cause.message})`;
  }
  if (cause instanceof Error) return cause.message;
  return String(cause);
}
