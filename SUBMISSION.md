# Devpost submission — #BuildHybridAI 2026

Copy each block below into the matching field on the Devpost submission form.
The last section is a pre-submit checklist and is **not** meant to be pasted anywhere.

---

## Project name

Examiia

## Tagline (one line)

Paste your notes, get a quiz — answered on your own phone when it can be, in the cloud when it must be, and it tells you which one answered.

## Links

| Field | Value |
| --- | --- |
| Try it out (live app) | https://examiia.web.app |
| Repository (public, MIT) | https://github.com/Yusasif-A/examia |
| Demo video | https://youtu.be/Tf_sE3P72VM |

## Built with

`firebase-ai-logic` · `hybrid-inference` · `gemini-nano` · `gemini-3.5-flash-lite` · `firebase-app-check` · `cloud-functions` · `firebase-hosting` · `firestore` · `firebase-auth` · `remote-config` · `react` · `typescript` · `vite` · `pdf.js` · `web-speech-api` · `elevenlabs`

---

## About the project

### Inspiration

A Nigerian secondary-school student revising for an exam runs into three walls at once, and each one has a number attached to it.

**Four in ten have no broadband.** The NCC put broadband penetration at 59% in September 2026, which leaves roughly two in five people without a broadband subscription at all — and that figure counts subscriptions, not people, so the share of *students* without reliable data is no better. An AI study tool that needs a round trip to a datacentre for every question is not a study tool for them. It is a study tool for somebody else.

**Sixty-three children to a class.** UBEC's own compendium puts the average public junior secondary class at about 63 pupils, against a national guideline of 40. Nobody in that room gets to ask every question they have. And when a student is marked wrong, there is rarely anyone left to explain *why* they were wrong, which is the part that actually teaches.

**Forty-eight million think in Yorùbá and sit the exam in English.** Ethnologue counts around 48 million first-language Yorùbá speakers. The concept is not the hard part for those students; the English wrapper around the concept is. A tutor that can only explain in the language of the exam is explaining into a wall.

### What it does

Examiia runs the AI **on the student's own device wherever the browser can**, and falls back to the cloud when it cannot — and it is honest about which one just happened.

That single design decision answers all three walls:

- **On-device means no data spent.** A chapter can be studied on a phone with no bundle left. Gemini Nano runs inside the browser; nothing leaves the device.
- **The tutor is always available.** Every wrong answer has a "Why am I wrong?" button that opens a tutor pinned to that exact question, which names the student's actual mistake before it explains the rule.
- **It explains in Yorùbá.** Same notes, same question, explanation in the language the student thinks in.

The student pastes a page of notes, **dictates** them, or **uploads a PDF** (parsed in the browser with pdf.js — the file never leaves the device), then picks an action:

| Action | What comes back |
| --- | --- |
| **Explain** | The concept in plain language, or in Yorùbá |
| **Quiz** | Five multiple-choice questions built only from that text |
| **Flashcards** | Front/back cards, each with a Listen button |
| **Tutor** | A follow-up conversation pinned to the question they got wrong |

Every answer is marked and **cites the line from the student's own notes** that settles it, so the app is grounded in their syllabus rather than in whatever the model remembers about it.

There is also a **Programming mode** that needs no notes at all: twelve languages, three levels, a topic of your choosing, and it will either set code questions with a snippet to read or plant a bug for you to hunt, with a hint if you need one and the fix explained afterwards.

And it talks, both ways. Dictation in, read-aloud out — so a student can revise with their eyes off the screen.

### How we built it

All generation goes through **Firebase AI Logic hybrid inference**. One model handle, `PREFER_ON_DEVICE`, with `inCloudParams` naming the cloud model behind it:

- **On device:** Gemini Nano in the browser. No request leaves the machine.
- **In cloud:** `gemini-3.5-flash-lite`, chosen by measurement rather than by guess (3.2s median against this project's prompts; the alternatives we probed were either slower, flakier, or did not exist).
- **The badge:** the app reads `response.inferenceSource` and shows **On-device** or **Cloud** on every single answer.
- **`ONLY_ON_DEVICE`:** a privacy toggle in Settings that refuses the cloud outright. If the local model is not there, the app says so rather than quietly sending the student's notes somewhere.

**The badge is the product, not decoration.** A student on a metered connection deserves to know whether the answer they just read cost them data. So the app never claims on-device unless the SDK says so — and the same honesty rule shows up in the voice code: Chrome's `SpeechRecognition` may stream audio to Google's servers, so dictation only wears the on-device badge when the browser confirms a local speech pack via `availableOnDevice` and honours `processLocally`. Otherwise it says "browser", because a privacy badge that is wrong is worse than no badge at all.

**Firebase products used**

| Product | Used for |
| --- | --- |
| **AI Logic** (hybrid inference SDK) | All generation. The whole point. |
| **App Check** | Required by AI Logic; attests every call. |
| **Cloud Functions** | Voice proxy, so the TTS key is never shipped to the browser. |
| **Hosting** | Serving the app and the `/api/voice` rewrite. |
| **Firestore** | Saved sets, with offline persistence. |
| **Authentication** | Anonymous sign-in, so saved sets have an owner. |
| **Remote Config** | Tuning prompts and the default route without reshipping. |

### Challenges we ran into

**The 180-second spinner.** The SDK's default request timeout is 180s, and with retries that is nine minutes of a student staring at nothing. Capped at 45s per attempt with a live counter and a Stop button.

**Model ids retire mid-project.** `model is no longer available to new users` arrived in the middle of the build. The cloud model is now a picker in Settings rather than a build constant, and half the plausible ids we probed turned out not to exist at all.

**Models emit malformed JSON about one run in five.** Trailing commas, raw newlines inside strings. The parser repairs what it can and regenerates when it cannot, instead of showing the student a stack trace.

**Asking for local speech processing can break dictation.** Setting `processLocally` when the language pack is *not* installed makes Chrome reject the session with `language-not-supported` — so the student sees "dictation failed" on a browser whose ordinary dictation works perfectly. Now the app checks availability first, starts the pack downloading in the background, and only requests local processing when it will actually be honoured. That bug was caught while recording the demo.

### Accomplishments that we're proud of

**The badge is honest, including when that costs us.** It would have been easy to print "On-device" everywhere and let judges assume. Instead the app reads `inferenceSource` and says Cloud when it means Cloud — and the dictation code refuses the on-device badge unless the browser actually confirms a local speech pack. Being right mattered more than looking good.

**It is a real product, not a demo path.** PDF upload, dictation, read-aloud, flashcards, a tutor pinned to the question you got wrong, Yorùbá explanations, and a whole second mode for programming across twelve languages. Nothing in the video is a screen that only works in the video.

**We measured instead of guessing.** The cloud model was chosen by probing candidates against this project's own prompts — 3.2s median for the one we shipped — and half the plausible model ids turned out not to exist. The same went for the three figures in the pitch: NCC for broadband, UBEC for class size, Ethnologue for Yorùbá speakers. An earlier draft claimed "a hundred students in a classroom" and we cut it, because we could not source it.

**We fixed a real bug the recording exposed.** The dictation failure described above was found while filming, not reported by a user afterwards.

### What we learned

That the interesting part of hybrid inference is not the fallback — the SDK handles that in one line. It is **what you tell the user about it**. On-device and cloud are not interchangeable: the on-device answer is thinner (9,216 tokens and a small model), it is single-turn only, and it is free. A student making a revision decision needs to know which one they are reading, and the moment you hide that you have built something less useful than the thing you were trying to make.

### What's next for Examiia

Spaced repetition on the saved flashcards — they are generated and stored but nothing schedules them yet, and that is the highest-value thing still missing. Then image input, since AI Logic already supports inline JPEG on-device: photograph a page of notes instead of typing it. Then more Nigerian languages, starting with Hausa and Igbo.

**Honest limits today.** Stated here because judges will test it and should not have to discover these for themselves:

- **On-device is Chrome-desktop only today**, behind a flag. Firefox, Safari and mobile Chrome get the cloud path and a blue badge. That is correct behaviour, not a bug — and it is exactly why the badge exists.
- **On-device answers are weaker than cloud ones.** The badge is there so you know which you are reading.
- **No multi-turn on device.** AI Logic's hybrid path does not support it, so the app does not pretend to.


---

## Pre-submit checklist — not part of the submission

Against the stated requirements (working demo · public repo with a license · video ≤ 3 minutes · project description · Firebase AI Logic doing the inference · App Check enabled, debug tokens accepted):

| Requirement | State |
| --- | --- |
| Public repo | ✅ https://github.com/Yusasif-A/examia |
| Open-source license | ✅ MIT `LICENSE` added — GitHub previously reported `license: null` |
| Working live demo | ✅ https://examiia.web.app returns 200 |
| Video ≤ 3 min | ✅ 2:56 — `Examia-Demo-V2.mp4` |
| Video hosted at a public URL | ✅ https://youtu.be/Tf_sE3P72VM |
| Video contains the project URL | ✅ the outro card shows `examiia.web.app` |
| Firebase AI Logic does the inference | ✅ `src/firebase/hybrid.ts`, `PREFER_ON_DEVICE` + `inferenceSource` |
| App Check enabled | ⚠️ debug provider — accepted for submission, but see below |

Three things worth doing before the deadline, in order of how much a judge would notice:

1. **Confirm the video is public or unlisted, not private.** A private link is unviewable to judges and the submission cannot be scored.
2. **Read-aloud degrades on the live URL.** `POST /api/voice/tts` returns 404 on `examiia.web.app` because the Cloud Function is not deployed — the project needs the Blaze plan and `firebase deploy --only functions`. The app does fall back to the browser's own `speechSynthesis` and tells the user why, so nothing breaks outright; a judge just hears the robotic voice instead of the natural one the video shows. Worth closing if Blaze is acceptable.
3. **Swap App Check to reCAPTCHA v3 before judging opens.** The debug token currently ships in the public bundle. Debug tokens are explicitly accepted for submissions, so this is not a rule violation — but anyone who reads the bundle can mint attested calls against the project. The exact four-line swap is documented in `.env`.

Also worth a minute: the deadline reported by third-party listings is **30 November 2026, 5:00 PM EST / 2:00 PM PST**, but the official Devpost rules page blocks automated reads, so confirm the closing time, the video length limit and the eligibility terms yourself at https://firebasehybridaihackathon.devpost.com/ before relying on any of it.
