import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { getFirebaseApp } from "./firebase/app";
import { primeRemoteConfig } from "./lib/remoteConfig";
import "./styles/index.css";

/**
 * Firebase is initialised here, before React mounts, for one reason: App Check
 * must be running before the first AI Logic call. Enabling AI Logic in the
 * console turns on App Check enforcement, and a request made in the gap
 * between mount and App Check coming up returns 403 — which looks like a model
 * failure and is not one.
 *
 * A configuration error is caught and rendered rather than thrown into a blank
 * page, because the first thing anyone cloning this repo will hit is a missing
 * `.env`, and a white screen does not say that.
 */

const host = document.getElementById("root");
if (!host) throw new Error("#root is missing from index.html");

try {
  getFirebaseApp();
  createRoot(host).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  registerServiceWorker();
  // Not awaited: a config fetch on a bad connection must not hold up the
  // first paint. The values apply from the next generation onward.
  void primeRemoteConfig();
} catch (error) {
  host.innerHTML = `
    <div style="max-width:520px;margin:12vh auto;padding:0 20px;font:400 15px/1.6 Inter,system-ui,sans-serif;color:#f2f4fb">
      <p style="font:700 13px/1 Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#98a0ba;margin:0">
        Not configured
      </p>
      <h1 style="font-size:24px;margin:10px 0 0">Firebase config is missing</h1>
      <p style="color:#98a0ba;margin:14px 0 0">${escapeHtml(String((error as Error).message))}</p>
      <p style="color:#98a0ba;margin:14px 0 0">
        Copy <code>.env.example</code> to <code>.env</code> and fill it from the Firebase console,
        then restart <code>npm run dev</code>.
      </p>
    </div>`;
}

/**
 * Register the offline shell.
 *
 * Only in a production build: a service worker in front of Vite's dev server
 * serves stale modules and makes every edit look like it did not apply.
 */
function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("/sw.js")
      .catch((error: unknown) => console.warn("[sw] registration failed", error));
  });
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ??
      character,
  );
}
