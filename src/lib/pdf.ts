/**
 * Pull the text out of a PDF, in the browser.
 *
 * Why extract text rather than send the file to the model:
 *
 *   1. The on-device path cannot take a PDF at all. AI Logic's hybrid docs are
 *      explicit — on-device accepts inline JPEG and PNG only, no PDF, no
 *      audio, no video. Uploading the file would silently force every PDF to
 *      the cloud, and the app's whole promise is that you can work offline.
 *   2. Text costs a fraction of the tokens a rendered page does, and the
 *      on-device budget is 9216 tokens total.
 *   3. It keeps one code path. The model is handed text whatever the student
 *      started from — typed, dictated or uploaded.
 *
 * The cost is that a scanned PDF (pages that are photographs of paper) yields
 * nothing, because there is no text layer to extract. That is detected and
 * reported honestly rather than handing the model an empty string and letting
 * it invent a quiz from nothing.
 */

import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// pdf.js parses on a worker thread. Vite resolves the worker to a real URL at
// build time with `?url`, which is what keeps this working in the production
// bundle as well as in dev.
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Pages beyond this are ignored — far past any model's budget already. */
const MAX_PAGES = 40;

export interface PdfText {
  text: string;
  pages: number;
  /** Pages actually read, when the document was longer than `MAX_PAGES`. */
  pagesRead: number;
}

export class PdfError extends Error {}

export async function extractPdfText(file: File): Promise<PdfText> {
  if (file.size > 25 * 1024 * 1024) {
    throw new PdfError("That PDF is over 25 MB. Try a single chapter rather than a whole book.");
  }

  let document: pdfjs.PDFDocumentProxy;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    document = await pdfjs.getDocument({ data: bytes }).promise;
  } catch (error) {
    throw new PdfError(
      `That file could not be opened as a PDF. ${error instanceof Error ? error.message : ""}`.trim(),
    );
  }

  const pagesRead = Math.min(document.numPages, MAX_PAGES);
  const chunks: string[] = [];

  for (let pageNumber = 1; pageNumber <= pagesRead; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();

    /*
     * pdf.js returns positioned text runs, not lines. Joining them with a
     * space gives one long paragraph per page and loses every list and
     * heading — which matters, because a model reading "Photosynthesis 1.
     * Light stage 2. Dark stage" as one line writes much worse questions than
     * one reading it as three.
     *
     * `hasEOL` is pdf.js's own end-of-line marker, so line breaks come from
     * the document's layout rather than from guessing at coordinates.
     */
    const line = content.items
      .map((item) => {
        if (!("str" in item)) return "";
        return item.hasEOL ? `${item.str}\n` : item.str;
      })
      .join("");

    chunks.push(line);
    // Release the page's resources as we go; a 40-page document otherwise
    // holds every page's operator list in memory at once.
    page.cleanup();
  }

  await document.destroy();

  const text = tidy(chunks.join("\n\n"));

  if (text.length < 40) {
    throw new PdfError(
      "No readable text in that PDF. It is probably a scan — pages that are photographs of " +
        "paper have no text to extract. Try a PDF you can select text in, or dictate the notes.",
    );
  }

  return { text, pages: document.numPages, pagesRead };
}

/**
 * Clean up the usual PDF extraction debris.
 *
 * Hyphenated line breaks are the one that actually changes model output: a
 * word split as "photosyn-\nthesis" reaches the model as two nonsense tokens
 * and comes back in a question as "photosyn".
 */
function tidy(raw: string): string {
  return (
    raw
      // Re-join words broken across a line by a hyphen.
      .replace(/(\w)-\n(\w)/g, "$1$2")
      // Collapse the runs of spaces that positioned text leaves behind.
      .replace(/[ \t]{2,}/g, " ")
      // Three or more newlines become a paragraph break.
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]+\n/g, "\n")
      .trim()
  );
}
