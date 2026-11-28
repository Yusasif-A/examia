# Hybrid Study Kit — Build Document

**Hackathon:** #BuildHybridAI 2026 (Firebase AI Logic)  
**Platform (pick at least one):** Web (Chrome) · Android · iOS  
**One-line:** Study from your own notes — AI runs on-device when it can, cloud when it must, and always shows which path ran.

---

## 1. What to build

A small study app where a student pastes or types **their own notes** (or a short topic) and gets:

- Quiz questions  
- Flashcards  
- A plain-language explanation or hints  

**Hybrid rule**

| Condition | Route |
|-----------|--------|
| On-device model available (Gemini Nano / Apple Foundation Models) | Prefer **on-device** |
| No local model, or request fails on-device | Fall back to **cloud** Gemini |
| User chooses “on-device only” | Refuse cloud; show a clear message |

Every AI answer must show a badge: **On-device** or **Cloud** (from the SDK, not a guess).

No real school accounts required for MVP. Local notes + optional Firebase Auth is enough.

---

## 2. Core user flow

```
Open app
    ↓
Paste notes / type a topic (or upload a short image of notes if supported)
    ↓
Choose action: Quiz · Flashcards · Explain
    ↓
Firebase AI Logic hybrid call (PREFER_ON_DEVICE)
    ↓
Show result + badge (On-device | Cloud)
    ↓
Optional: save quiz/cards locally for offline review
```

**Offline behavior (be honest in the README)**

- Reviewing saved quizzes/flashcards → works offline  
- Generating new AI content → works offline **only if** the on-device model is ready  
- Otherwise → needs network for cloud fallback  

---

## 3. Screens (MVP)

| Screen | Purpose |
|--------|---------|
| **Home** | Paste notes / enter topic · three actions |
| **Consent / first run** | Short note that AI may run on-device or in cloud; App Check runs in background |
| **Result** | Questions, cards, or explanation · **route badge** · Save |
| **Saved** | List of saved sets (local or Firestore offline) |
| **Settings** | Prefer on-device · On-device only · (optional) sign-in |

Keep UI simple and readable on phone and desktop.

---

## 4. What to use from Firebase

### Required

| Product | Why |
|---------|-----|
| **Firebase AI Logic** (Hybrid Inference SDK) | All AI calls. On-device when available, cloud fallback. |
| **App Check** | Required by Firebase AI Logic. Debug tokens OK for the hackathon. |

### Strongly recommended

| Product | Why |
|---------|-----|
| **Authentication** | Optional Google or anonymous — link saved sets to a user |
| **Firestore** | Save quizzes/notes; enable offline persistence |
| **Remote Config** | Tune prompts or default route mode without reshipping the app |
| **Hosting** (Web) | Deploy the web/Chrome demo |

Do **not** call other model APIs as the main path. Judges look for Firebase AI Logic used at runtime in code.

---

## 5. How to use Firebase AI Logic (hybrid)

### Modes you should support

| Mode | Behavior |
|------|----------|
| `PREFER_ON_DEVICE` | Default. Use local model if ready; else cloud. |
| `ONLY_ON_DEVICE` | Privacy mode. No cloud. Error if local model unavailable. |
| `PREFER_IN_CLOUD` / `ONLY_IN_CLOUD` | Optional for demos or heavy tasks |

### Implementation outline (conceptual)

1. Init Firebase app + **App Check**.  
2. `getAI(app, { backend: ... })` per current Firebase AI Logic docs.  
3. `getGenerativeModel(ai, { mode: PREFER_ON_DEVICE, inCloudParams: { model: "<cloud-model-id>" } })`.  
4. On a **user gesture**, call `initializeDeviceModel()` if the platform requires it (e.g. Chrome).  
5. `generateContent(...)` with a short, structured prompt (quiz JSON, flashcard list, etc.).  
6. Read **`response.inferenceSource`** (or equivalent) and show **On-device** / **Cloud** on the result.  

Exact API names and import paths: follow the official docs for your platform (they can change slightly by SDK version).

### Docs to use

| Resource | URL |
|----------|-----|
| Hybrid overview | https://firebase.google.com/docs/ai-logic/hybrid-on-device-inference |
| Web hybrid get started | https://firebase.google.com/docs/ai-logic/hybrid/web/get-started |
| Hackathon | https://firebasehybridaihackathon.devpost.com/ |

### Prompt design (keep small for on-device)

- Prefer **single-turn** generation (on-device often does not support full multi-turn chat).  
- Ask for **short structured output** (e.g. JSON: 5 questions with options + answers).  
- Cap note length for on-device (e.g. first N characters); longer notes → cloud or chunk.  
- Ground answers in the **user’s pasted text** so the model does not invent syllabus facts.

---

## 6. Suggested tech choices

| Path | Stack |
|------|--------|
| **Web (Chrome)** | Vite + JS/TS · Firebase JS SDK · Gemini Nano via hybrid · Hosting |
| **Android** | Kotlin · Firebase Android SDK · Gemini Nano via Firebase AI Logic |
| **iOS** | Swift · Firebase iOS SDK · Apple Foundation Models via Firebase AI Logic |

Multi-platform is valued for Grand Prize consideration; one solid platform is enough to submit.

---

## 7. Project structure (suggested)

```
hybrid-study-kit/
  README.md
  .env.example          # no real keys
  src/ or app/          # UI + Firebase AI Logic calls
  firebase.json         # if using Hosting
  docs/                 # optional screenshots
```

README must include:

1. How to create a Firebase project and enable AI Logic + App Check  
2. Where to put config (no secrets in git)  
3. How to run locally  
4. How hybrid routing works and how to see the badge  
5. Honest offline matrix (what works in airplane mode)

---

## 8. Build checklist

- [ ] Firebase project · AI Logic · App Check (debug token for dev)  
- [ ] Hybrid model with `PREFER_ON_DEVICE`  
- [ ] `initializeDeviceModel` on user gesture where required  
- [ ] Quiz and/or flashcards from pasted notes  
- [ ] Visible **On-device / Cloud** badge from SDK response  
- [ ] Optional `ONLY_ON_DEVICE` privacy toggle  
- [ ] Save results locally or in Firestore  
- [ ] Public GitHub/GitLab repo with runnable code  
- [ ] Demo video: on-device path + cloud fallback path  
- [ ] No production API keys in the repo  

---

## 9. Out of scope (MVP)

- Full LMS / school roster  
- Replacing teachers  
- Claiming the app works offline for all AI on every device  
- Using a non-Firebase model API as the primary brain  

---

## 10. GitHub repository description

Use one of these (short text under the repo name):

**Option A (recommended)**  
`Study notes → quiz & flashcards. Firebase AI Logic hybrid: on-device first, cloud fallback. Shows inference route on every answer.`

**Option B**  
`Hybrid AI study kit for #BuildHybridAI — Gemini on-device when available, cloud when not. Firebase AI Logic + App Check.`

**Option C**  
`Paste your notes. Get quizzes and flashcards. Runs on-device when it can, cloud when it must.`

**Topics / tags to add on GitHub:**  
`firebase` · `ai` · `hybrid-inference` · `gemini` · `education` · `hackathon`

---

## 11. One-line pitch (Devpost / README)

> Hybrid Study Kit turns a student’s own notes into quizzes and flashcards using Firebase AI Logic — on-device when the local model is ready, cloud when it isn’t — and always shows which path ran.

---

**This document is only about this project and what is needed to build it.**
