/**
 * Firebase app, App Check and Auth — initialised once, lazily.
 *
 * App Check is initialised BEFORE anything touches AI Logic. Enabling AI Logic
 * in the Firebase console turns on App Check enforcement for it, so a call made
 * before App Check is ready comes back 403 and looks like a model failure
 * rather than a configuration one.
 *
 * Nothing here is defaulted in source. A missing `VITE_FIREBASE_*` raises at
 * first use with the name of the variable, so a half-filled `.env` stops with
 * a readable message instead of failing later against Google's API with an
 * opaque 400.
 */

import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
} from "firebase/app-check";
import { getAuth, signInAnonymously, type Auth, type User } from "firebase/auth";

declare global {
  // eslint-disable-next-line no-var
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;
}

function required(name: string): string {
  const value = (import.meta.env[name] as string | undefined)?.trim();
  if (!value) {
    throw new Error(
      `${name} is not set. Copy .env.example to .env and fill it from the Firebase console ` +
        `(Project settings -> General -> Your apps -> SDK setup and configuration).`,
    );
  }
  return value;
}

let app: FirebaseApp | undefined;
let appCheckStarted = false;

export function getFirebaseApp(): FirebaseApp {
  if (app) return app;

  app = initializeApp({
    apiKey: required("VITE_FIREBASE_API_KEY"),
    authDomain: required("VITE_FIREBASE_AUTH_DOMAIN"),
    projectId: required("VITE_FIREBASE_PROJECT_ID"),
    storageBucket: required("VITE_FIREBASE_STORAGE_BUCKET"),
    messagingSenderId: required("VITE_FIREBASE_MESSAGING_SENDER_ID"),
    appId: required("VITE_FIREBASE_APP_ID"),
  });

  startAppCheck(app);
  return app;
}

/**
 * App Check, debug provider on localhost.
 *
 * Setting `FIREBASE_APPCHECK_DEBUG_TOKEN = true` makes the SDK print a debug
 * token to the console on first run; that token has to be registered once at
 * App Check -> Apps -> (your app) -> Manage debug tokens. Do NOT work around
 * this by adding localhost to the reCAPTCHA allowed domains — that weakens
 * the production check for everybody.
 */
function startAppCheck(instance: FirebaseApp): void {
  if (appCheckStarted) return;
  appCheckStarted = true;

  const siteKey = (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined)?.trim();
  const debug = import.meta.env.VITE_APPCHECK_DEBUG === "true";

  /*
   * Must be set BEFORE initializeAppCheck, or the SDK has already chosen the
   * real attestation path by the time it is read.
   *
   * `true` makes each browser mint its own token, which then has to be
   * registered separately — a fresh one for every laptop, every incognito
   * window and every automated test run. Setting a fixed string instead makes
   * every dev browser present the SAME token, so it is registered once.
   *
   * This belongs in dev only, and `.env` is gitignored. A pinned token in a
   * production build would be a permanent bypass of App Check for anyone who
   * read the bundle.
   */
  if (debug) {
    const pinned = (import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined)?.trim();
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = pinned || true;
  }

  if (!siteKey && !debug) {
    // Not fatal — AI Logic will refuse the call and the UI says so — but say
    // it here too, because this is the actual cause of that refusal.
    console.warn(
      "[app-check] Neither VITE_RECAPTCHA_SITE_KEY nor VITE_APPCHECK_DEBUG is set. " +
        "Firebase AI Logic enforces App Check and will reject every request.",
    );
    return;
  }

  /*
   * `initializeAppCheck` must be called even in debug mode.
   *
   * This is the subtle part, and getting it wrong is silent: with
   * FIREBASE_APPCHECK_DEBUG_TOKEN set but initializeAppCheck never called, no
   * token is minted, nothing is printed to the console, and every AI Logic
   * call comes back 403 — which reads as "App Check is blocking me" when the
   * truth is "App Check was never started".
   *
   * In debug mode the provider is a required placeholder and is never
   * exercised: the SDK swaps in the debug exchange and never loads reCAPTCHA,
   * so the site key below is not used and does not need to be real.
   */
  /*
   * v3 is the default, not Enterprise.
   *
   * The provider here MUST match the one the app is registered with in the
   * console, and the two fail differently: a mismatch does not error at
   * startup, it mints a token the backend then refuses, which surfaces as an
   * opaque 401 on the first model call.
   *
   * v3 is the default because an Enterprise key means creating one in Google
   * Cloud with billing attached, while a v3 key is free from the reCAPTCHA
   * admin console. Set VITE_RECAPTCHA_PROVIDER=enterprise to switch.
   */
  const useEnterprise =
    (import.meta.env.VITE_RECAPTCHA_PROVIDER as string | undefined)?.trim().toLowerCase() ===
    "enterprise";

  try {
    initializeAppCheck(instance, {
      provider:
        siteKey && useEnterprise
          ? new ReCaptchaEnterpriseProvider(siteKey)
          : new ReCaptchaV3Provider(siteKey || "app-check-debug-mode-placeholder"),
      isTokenAutoRefreshEnabled: true,
    });

    if (debug) {
      console.info(
        "[app-check] Debug mode. Copy the debug token logged just above this line into " +
          "Firebase console -> App Check -> Apps -> Manage debug tokens. " +
          "Until you do, AI Logic returns 403.",
      );
    }
  } catch (error) {
    console.error("[app-check] initialisation failed", error);
  }
}

let auth: Auth | undefined;

export function getFirebaseAuth(): Auth {
  auth ??= getAuth(getFirebaseApp());
  return auth;
}

/**
 * Sign in anonymously so saved sets have an owner.
 *
 * Returns null rather than throwing when Anonymous sign-in is not enabled in
 * the console: the app is designed to work with a purely local store, so a
 * missing auth provider costs you cross-device sync and nothing else.
 */
export async function ensureSignedIn(): Promise<User | null> {
  const instance = getFirebaseAuth();
  if (instance.currentUser) return instance.currentUser;
  try {
    const credential = await signInAnonymously(instance);
    return credential.user;
  } catch (error) {
    console.warn(
      "[auth] anonymous sign-in failed; saved sets will stay on this device only.",
      error,
    );
    return null;
  }
}
