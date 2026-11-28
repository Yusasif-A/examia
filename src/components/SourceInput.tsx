import { useEffect, useRef, useState } from "react";
import { MicButton } from "./MicButton";
import { extractPdfText, PdfError } from "../lib/pdf";

/**
 * The three ways text gets into this app: typed, spoken, or lifted out of a PDF.
 *
 * They are deliberately equal citizens sitting side by side rather than
 * "type here, and also there's an upload option somewhere". The app is for a
 * student revising from a textbook, and for that person typing is the least
 * likely of the three.
 */

interface SourceInputProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  allowCloud: boolean;
  disabled: boolean;
  /** Code wants a monospace box; notes want prose. */
  monospace?: boolean;
  /** Code-mode "explain this" has no use for a PDF. */
  allowPdf?: boolean;
}

export function SourceInput({
  value,
  onChange,
  label,
  placeholder,
  allowCloud,
  disabled,
  monospace = false,
  allowPdf = true,
}: SourceInputProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const beforeDictation = useRef("");

  const [pdfBusy, setPdfBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);

  // Autosize: a textarea that scrolls internally hides the start of the notes
  // while you are still pasting them.
  useEffect(() => {
    const node = area.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 420)}px`;
  }, [value]);

  async function takePdf(file: File) {
    setNotice(null);
    setPdfBusy(true);
    try {
      const { text, pages, pagesRead } = await extractPdfText(file);
      // Append rather than replace: someone who uploads two chapters expects
      // both, and someone who typed a note first should not lose it.
      onChange(join(value, text));
      setNotice({
        kind: "ok",
        text:
          pagesRead < pages
            ? `Read the first ${pagesRead} of ${pages} pages — that is already more than the model can take.`
            : `Read ${pages} page${pages === 1 ? "" : "s"}.`,
      });
    } catch (error) {
      setNotice({
        kind: "bad",
        text:
          error instanceof PdfError
            ? error.message
            : `That PDF could not be read. ${error instanceof Error ? error.message : ""}`,
      });
    } finally {
      setPdfBusy(false);
      // Clear the input so re-picking the same file fires `change` again.
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <section>
      <label htmlFor="source" className="block pb-2 text-[13px] font-semibold text-text-muted">
        {label}
      </label>

      <textarea
        id="source"
        ref={area}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        rows={6}
        spellCheck={!monospace}
        className={`w-full rounded-[var(--radius-card)] border border-border bg-surface p-3.5
          leading-relaxed outline-none placeholder:text-[13px] focus:border-border-strong
          ${monospace ? "font-[family-name:var(--font-mono)] text-[13px]" : "text-[14.5px]"}`}
      />

      <div className="flex flex-wrap items-start gap-2 pt-2.5">
        <MicButton
          allowCloud={allowCloud}
          disabled={disabled}
          onStart={() => {
            beforeDictation.current = value;
          }}
          onPartial={(text) => onChange(join(beforeDictation.current, text))}
          onFinal={(text) => {
            const combined = join(beforeDictation.current, text);
            beforeDictation.current = combined;
            onChange(combined);
          }}
        />

        {allowPdf ? (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void takePdf(file);
              }}
            />
            <button
              type="button"
              disabled={disabled || pdfBusy}
              onClick={() => fileInput.current?.click()}
              className="inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-chip)]
                border border-border-strong bg-surface-high px-3 text-[13px] font-semibold
                text-text active:bg-surface disabled:opacity-40"
            >
              {pdfBusy ? (
                <span className="hs-spin inline-block size-3.5 rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <PdfGlyph />
              )}
              {pdfBusy ? "Reading…" : "Upload PDF"}
            </button>
          </>
        ) : null}

        <span className="tabular ml-auto shrink-0 pt-2.5 text-[12px] text-text-muted">
          {value.trim().length.toLocaleString()} chars
        </span>
      </div>

      {notice ? (
        <p
          className={`m-0 pt-2 text-[12px] leading-relaxed ${
            notice.kind === "ok" ? "text-text-muted" : "text-negative"
          }`}
        >
          {notice.text}
        </p>
      ) : null}
    </section>
  );
}

function PdfGlyph() {
  return (
    <svg width="13" height="14" viewBox="0 0 14 16" fill="none" aria-hidden="true">
      <path
        d="M8.2 1.2H3.4a1.2 1.2 0 0 0-1.2 1.2v11.2a1.2 1.2 0 0 0 1.2 1.2h7.2a1.2 1.2 0 0 0 1.2-1.2V4.8L8.2 1.2Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M8.2 1.2V4.8h3.6" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/** Join new text onto existing text without doubling the spacing. */
function join(existing: string, addition: string): string {
  if (!existing.trim()) return addition;
  if (!addition.trim()) return existing;
  return `${existing.replace(/\s+$/, "")}\n\n${addition.replace(/^\s+/, "")}`;
}
