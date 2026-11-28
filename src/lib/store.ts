/**
 * Saved study sets.
 *
 * localStorage is the primary store, not Firestore, and that is a deliberate
 * choice rather than a shortcut. The app's offline promise is "reviewing what
 * you saved always works" — and localStorage is the only store that keeps that
 * promise with no network, no sign-in and no SDK initialisation. Firestore is
 * the *sync* layer on top: nice to have, allowed to fail.
 *
 * So a write goes to localStorage first and resolves. The Firestore mirror is
 * fire-and-forget. A student on a bad connection is never blocked, and a
 * student with no Firebase Auth provider enabled loses nothing but sync.
 */

import type { Result } from "../ai/types";

const KEY = "hsk.sets.v1";
/** Keeps the store inside localStorage's ~5 MB budget with room to spare. */
const MAX_SETS = 100;

type Listener = (sets: Result[]) => void;
const listeners = new Set<Listener>();

function read(): Result[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Anything that does not look like a Result is dropped rather than
    // crashing the Saved screen — a half-written record from an older build
    // should not make the app unopenable.
    return parsed.filter(isResult);
  } catch {
    return [];
  }
}

function isResult(value: unknown): value is Result {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Partial<Result>;
  return (
    typeof row.id === "string" &&
    typeof row.createdAt === "number" &&
    typeof row.route === "string" &&
    typeof row.payload === "object" &&
    row.payload !== null
  );
}

function write(sets: Result[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(sets.slice(0, MAX_SETS)));
  } catch (error) {
    // QuotaExceededError. Drop the oldest half and retry once: losing old
    // sets is better than refusing to save the one the student just made.
    console.warn("[store] save failed, trimming", error);
    try {
      localStorage.setItem(KEY, JSON.stringify(sets.slice(0, Math.floor(MAX_SETS / 2))));
    } catch {
      /* give up silently; the set is still on screen */
    }
  }
  for (const listener of listeners) listener(read());
}

export function allSets(): Result[] {
  return read().sort((a, b) => b.createdAt - a.createdAt);
}

export function saveSet(result: Result): void {
  const existing = read().filter((entry) => entry.id !== result.id);
  write([result, ...existing]);
  void mirrorToFirestore(result);
}

export function deleteSet(id: string): void {
  write(read().filter((entry) => entry.id !== id));
}

export function isSaved(id: string): boolean {
  return read().some((entry) => entry.id === id);
}

/** Subscribe to changes. Returns the unsubscribe function. */
export function onSetsChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/* ─────────────────────────── optional sync ─────────────────────────── */

/**
 * Mirror a set to Firestore under the signed-in uid.
 *
 * Imported dynamically so that the Firestore SDK is not in the initial bundle
 * and an unconfigured project cannot break saving. Every failure here is a
 * warning, never a throw: the set is already safely in localStorage by the
 * time this runs.
 */
async function mirrorToFirestore(result: Result): Promise<void> {
  try {
    const [{ ensureSignedIn, getFirebaseApp }, firestore] = await Promise.all([
      import("../firebase/app"),
      import("firebase/firestore"),
    ]);

    const user = await ensureSignedIn();
    if (!user) return;

    const db = firestore.getFirestore(getFirebaseApp());
    await firestore.setDoc(
      firestore.doc(db, "users", user.uid, "sets", result.id),
      // `source` can be a long paste; Firestore's 1 MB document limit is
      // generous but the notes are already on the device, so only a preview
      // is synced. The point of sync is finding the set again, not archiving.
      { ...result, source: result.source.slice(0, 4000) },
    );
  } catch (error) {
    console.warn("[store] Firestore mirror skipped", error);
  }
}
