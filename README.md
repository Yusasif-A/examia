# Hybrid Study Kit

Paste your notes. Get quizzes and flashcards. Runs on-device when it can, cloud when it must — and
tells you which one answered, every time.

Built for **#BuildHybridAI 2026** with **Firebase AI Logic** hybrid inference.

---

## What it does

A student pastes or **dictates** a page of their own notes and picks one of three actions:

**From your notes** — pasted, dictated, or lifted out of an uploaded PDF:

| Action         | Output                                                       |
| -------------- | ------------------------------------------------------------ |
| **Quiz me**    | 5 multiple-choice questions, marked, with a reason for each  |
| **Flashcards** | 8 front/back cards, tap to turn over                         |
| **Explain**    | A plain-language summary plus 3–5 points                     |

**Or programming practice** — 12 languages, 3 levels, no notes needed:

| Action               | Output                                                            |
| -------------------- | ----------------------------------------------------------------- |
| **Quiz me**          | What does this print, spot the error, which syntax is right        |
| **Find the bug**     | One planted realistic bug. Hint → bug → fix, each behind a tap     |
| **Give me a task**   | Brief, requirements, starter stub, test cases, worked solution     |
| **Explain this code**| Paste a snippet, get it walked through line by line, plus gotchas  |

Every answer carries a badge — **On-device** or **Cloud** — read from the SDK's own
`response.inferenceSource`. Not inferred, not guessed. See [Why the badge is the product](#why-the-badge-is-the-product).

Voice is hybrid on the same principle: the browser's own speech engine first, ElevenLabs when you
want a better voice, and **the voice gets its own badge too**.

---

## The hybrid rule

| Condition                                        | Route                              |
| ------------------------------------------------ | ---------------------------------- |
| Gemini Nano downloaded and ready                 | **on-device**                      |
| No local model, still downloading, or it failed  | **cloud** Gemini                   |
| User picked "On-device only"                     | refuse, with a clear message       |

The mode is `PREFER_ON_DEVICE` by default. All four `InferenceMode` values are selectable in
Settings.

---

## Why the badge is the product

The interesting engineering problem in a hybrid app is not making two engines work. It is being
honest about which one ran, because the two are not equivalent:

- Gemini Nano has a **9,216-token** budget and is a much smaller model. Its quiz questions are
  thinner.
- Cloud Gemini is better, and **your notes are sent to Google** to get that.

A student deciding whether to trust an answer, or whether their notes left the laptop, cannot act
on "probably on-device". So this app enforces two rules in code:

1. **`src/ai/generate.ts` throws if the SDK did not report a route.** There is no "unknown" badge
   and no fallback guess. If we cannot label it honestly, it is an error.
2. **`RouteBadge`'s `route` prop is not optional.** The type system makes an unlabelled result
   unrenderable.

The same honesty applies to voice. Chrome's `SpeechRecognition` may stream your audio to Google
unless the browser confirms local processing — so when it cannot confirm, dictation is badged
**"Browser"** in neutral grey, *not* green "On-device". A privacy badge that is wrong is worse than
no badge. See the comment at the top of `src/voice/stt.ts`.

---

## Honest offline matrix

| In airplane mode                      | Works?                                            |
| ------------------------------------- | ------------------------------------------------- |
| Opening the app                       | ✅ after the first load                            |
| Reviewing **saved** quizzes and cards | ✅ always — they are in `localStorage`             |
| Generating something new              | ⚠️ **only if** Gemini Nano has finished downloading |
| Device voice (browser TTS)            | ✅                                                  |
| The good voice (ElevenLabs)           | ❌ needs network                                    |
| Dictation                             | ⚠️ depends on the browser; cloud STT needs network |

Generating offline is **not** a general claim. It needs Chrome 139+, the flag below, and a
completed model download. The app says so on the Home screen rather than finding out mid-exam.

---

## Setup

### 1. Prerequisites

- **Node 20+**
- **Desktop Chrome 139 or newer** for the on-device path. Check at `chrome://settings/help`.
- Enable this flag, then restart Chrome:
  ```
  chrome://flags/#prompt-api-for-gemini-nano-multimodal-input
  ```
  Set it to **Enabled**. Without it there is no on-device model and everything routes to cloud —
  the app still works, it just never shows a green badge.
- A few GB of free disk for the Gemini Nano download.

### 2. Firebase project

1. Create a project at [console.firebase.google.com](https://console.firebase.google.com) — a
   normal project, nothing special.
2. **Build → AI Logic → Get started.** Pick the **Gemini Developer API** backend. This also turns
   on App Check enforcement for AI Logic automatically.
3. **Add a Web app** (Project settings → General → Your apps → Web). Copy the config.
4. **App Check → Apps → your web app.** You will register a debug token in step 4 below.
5. *(Optional)* **Authentication → Sign-in method → Anonymous → Enable.** Only needed for
   cross-device sync; the app works fully without it.
6. *(Optional)* **Firestore → Create database.** Also only for sync.

### 3. Configure

```bash
cp .env.example .env
```

Fill in the six `VITE_FIREBASE_*` values from step 2.3. These ship in the client bundle — that is
normal and expected for Firebase web config. **App Check is what prevents abuse, not hiding the
config.**

For the voice proxy:

```bash
cp functions/.env.example functions/.env
```

Put your ElevenLabs key in `functions/.env`. It stays server-side. Both `.env` files are gitignored.

### 4. Run

```bash
npm install
npm run dev
```

Open the printed URL in Chrome. On first load, the console prints an App Check debug token:

```
App Check debug token: 1a2b3c4d-...
```

Copy it to **Firebase console → App Check → Apps → ⋮ → Manage debug tokens**. Without this, AI
Logic returns 403 and the app will tell you so.

> Do **not** add `localhost` to your reCAPTCHA allowed domains instead. That weakens the production
> check for every real user.

For cloud voice in dev, run the Functions emulator in a second terminal:

```bash
cd functions && npm install && cd ..
firebase emulators:start --only functions
```

Vite proxies `/api/voice/*` to it. Without the emulator, device voice still works; cloud voice
reports a connection error next to its badge, which is the honest failure.

### 5. Seeing both routes

The demo worth recording:

1. Settings → **Cloud only** → generate a quiz → **blue Cloud badge**.
2. Home → **Download the on-device model** → wait for it.
3. Settings → **On-device only** → generate → **green On-device badge**.
4. Turn off Wi-Fi → generate again → still green, still works.
5. Settings → **On-device only**, with the model deleted → generate → refuses, and says nothing was
   sent anywhere.

---

## Deploy

```bash
cp .firebaserc.example .firebaserc   # put your project id in it
npm run build
firebase deploy
```

Hosting serves `dist/` and rewrites `/api/voice/**` to the `voice` function. Functions needs the
Blaze plan; without it, deploy Hosting only (`firebase deploy --only hosting`) and the app runs with
device voice.

Before real users: swap App Check's debug provider for reCAPTCHA Enterprise. Set
`VITE_RECAPTCHA_SITE_KEY` and `VITE_APPCHECK_DEBUG=false`.

---

## How it is put together

```
src/
  firebase/
    app.ts          Firebase init + App Check. Nothing defaulted in source.
    hybrid.ts       THE routing layer. Modes, availability, download, route reading.
  ai/
    generate.ts     Calls the model; throws rather than guess a route.
    prompts.ts      Small prompts + the on-device note budget and how it trims.
    json.ts         Reads JSON out of a plain-text reply. Works on both routes.
    types.ts        Result shapes. `route` is non-optional by design.
  voice/
    tts.ts          Hybrid speech out: browser engine -> ElevenLabs.
    stt.ts          Hybrid speech in, with the honest "Browser" caveat.
    speakable.ts    Makes "9.8 m/s^2" and "H2SO4" pronounceable.
  screens/
    LandingScreen.tsx  The pitch. Names no model, no vendor, no SDK.
    ConsentScreen.tsx  The trade-off, priced in data rather than described in architecture.
  components/
    RouteBadge.tsx  The badge. The product.
    EngineCard.tsx  Device status + the user-gesture download button.
  lib/
    store.ts        localStorage first, Firestore as fire-and-forget sync.
    settings.ts     Route + voice preferences.
functions/
  index.js          The ONLY server code. Voice proxy. No text generation here.
```

### Design notes worth knowing before you edit

- **`initializeDeviceModel()` must be called from a click.** Chrome gates the model download behind
  user activation. Calling it from a `useEffect` fails with no useful error. That is why
  `EngineCard` has a real button.
- **Notes are trimmed to the on-device budget even in `prefer-on-device`,** not just when the local
  model is actually used. Otherwise the same request sends different content depending on a
  download you cannot predict, and comparing the two routes would be comparing two prompts.
- **Green and blue are reserved for the route badge.** There is intentionally no `success` variant
  on `Button`. A green Save button would teach "green = good" and the badge would stop meaning
  "ran locally".
- **Two vocabularies, on purpose.** Everywhere the student *chooses* something it says "Offline"
  and "Online", because that is what the choice costs them. The badge on a result still says
  "On-device" and "Cloud", because that is a statement of fact about what ran, not a preference.
  They meet in one place: each Settings option names the badge it tends to produce.
- **No text generation in `functions/`.** The brain is Firebase AI Logic, in the browser. The
  function only turns text into sound and sound into text.

---

## Firebase products used

| Product                                     | Used for                                            |
| ------------------------------------------- | --------------------------------------------------- |
| **AI Logic** (hybrid inference SDK)         | All generation. The whole point.                    |
| **App Check**                               | Required by AI Logic. Debug provider in dev.        |
| **Cloud Functions**                         | Voice proxy, so the ElevenLabs key is not shipped.  |
| **Hosting**                                 | Serving the app + the `/api/voice` rewrite.         |
| **Authentication** (anonymous, optional)    | Gives saved sets an owner.                          |
| **Firestore** (optional)                    | Cross-device sync of saved sets.                    |

---

## Things that will bite you (and are handled)

Written down because each one cost real time and each one looks like "the app is broken":

| Symptom                                   | Cause                                                                 | What the app does now                                      |
| ----------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------- |
| Spinner forever                           | The SDK's default request timeout is **180s**; with retries, 9 minutes | 45s per attempt, live counter, and a **Stop** button        |
| `model is no longer available to new users`| Model ids get retired mid-project                                     | Model is a **picker in Settings**, not a build constant     |
| `500 high demand`                         | Google capacity, not your config                                      | Retries twice with backoff, then offers **Try again**       |
| `The answer could not be read`            | Models emit malformed JSON maybe 1 run in 5                           | Repairs trailing commas / raw newlines, then regenerates    |
| Good voice never plays                    | `process.env` is empty in `vite.config.ts`, so the proxy 404s         | Uses `loadEnv`; fallback now says **why** it used the other voice |

### Cloud models, measured against this project

Verified by probing, not by reading docs — half the plausible ids do not exist:

| Model                      | Status | Notes                                     |
| -------------------------- | ------ | ----------------------------------------- |
| `gemini-3.5-flash-lite`    | ✅ 3.2s | **Default.** Reliable.                     |
| `gemini-flash-lite-latest` | ✅ 2.1s | Fastest, but the alias can move under you |
| `gemini-3.5-flash`         | ✅ 17.5s| Better answers, much slower               |
| `gemini-3.8-flash`         | ⚠️      | Frequently 500s                           |
| `gemini-3-flash`, `gemini-3.8-pro`, `gemini-2.5-flash-lite`, `gemini-3.8-flash-lite` | ❌ | Do not exist |

## Known limits

- **On-device is Chrome-desktop only** today, behind a flag. Firefox, Safari and mobile Chrome get
  the cloud path and a blue badge — which is correct behaviour, not a bug.
- **On-device answers are weaker.** 9,216 tokens and a small model. The quiz from Nano is noticeably
  thinner than the cloud one. The badge is there so you know which you are reading.
- **Single-turn only on-device.** There is no follow-up chat; AI Logic's hybrid path does not
  support multi-turn on-device, so the app does not pretend to.
- **Chrome dictation may not be local.** Covered above and in the UI.
- **No image input yet.** AI Logic supports inline JPEG/PNG on-device; photographing a page of
  notes is the obvious next feature.
- **Scanned PDFs yield nothing.** Text is extracted in the browser with pdf.js, so a PDF whose
  pages are photographs of paper has no text layer to read. The app says so rather than handing
  the model an empty string.
- **No spaced repetition yet.** Flashcards are generated and saved, but nothing schedules them
  for review. That is the highest-value thing still missing.

---

## Licence

MIT — see [LICENSE](LICENSE).
