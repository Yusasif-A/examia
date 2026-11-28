import { useState } from "react";

/**
 * A snippet, with a copy button and line numbers.
 *
 * Deliberately no syntax highlighting. A highlighter is 40–200 KB of bundle
 * for a decoration, and in a "find the bug" exercise it actively hurts: a
 * highlighter that colours the broken line the same as every other line adds
 * nothing, and one that flags it gives the answer away. Monospace, line
 * numbers and good contrast are what reading code actually needs.
 */

interface CodeBlockProps {
  code: string;
  language?: string;
  /** "broken" tints the gutter red — used for the debug challenge. */
  tone?: "plain" | "broken" | "fixed";
  /** Line numbers are noise on a two-line snippet. */
  numbered?: boolean;
}

export function CodeBlock({ code, language, tone = "plain", numbered = true }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const lines = code.replace(/\s+$/, "").split("\n");

  const gutter = {
    plain: "text-text-muted",
    broken: "text-negative",
    fixed: "text-on-device",
  }[tone];

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard is blocked on insecure origins and in some embedded views.
      // The code is on screen and selectable, so this is not worth an error.
    }
  }

  return (
    <div className="overflow-hidden rounded-[var(--radius-control)] border border-border bg-bg">
      <div className="flex items-center justify-between border-b border-border bg-surface px-3 py-1.5">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-text-muted">
          {language || "code"}
        </span>
        <button
          type="button"
          onClick={() => void copy()}
          className="text-[11.5px] font-semibold text-text-muted active:text-accent"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <pre className="m-0 overflow-x-auto p-3 font-[family-name:var(--font-mono)] text-[12.5px] leading-[1.65]">
        <code>
          {lines.map((line, index) => (
            <div key={index} className="flex">
              {numbered ? (
                <span
                  aria-hidden="true"
                  className={`tabular mr-3 inline-block w-5 shrink-0 select-none text-right opacity-50 ${gutter}`}
                >
                  {index + 1}
                </span>
              ) : null}
              {/* A non-breaking space keeps an empty line's height. */}
              <span className="whitespace-pre">{line || " "}</span>
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}

/**
 * Content hidden until the student asks for it.
 *
 * Used for hints, bugs and solutions. The entire pedagogical value of a debug
 * challenge is the minute spent staring at the code before the answer appears,
 * so the answer has to cost a deliberate tap.
 */
export function Reveal({
  label,
  tone = "neutral",
  children,
}: {
  label: string;
  tone?: "neutral" | "answer";
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-[var(--radius-control)] border border-border bg-surface">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={`flex min-h-11 w-full items-center justify-between gap-3 px-3.5 text-left text-[13px] font-semibold ${
          tone === "answer" ? "text-accent" : "text-text"
        }`}
      >
        {open ? `Hide ${label.toLowerCase()}` : label}
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
        >
          <path
            d="m6 4 4 4-4 4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open ? <div className="px-3.5 pb-3.5">{children}</div> : null}
    </div>
  );
}
