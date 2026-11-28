/**
 * The voice proxy — the only server-side code in this project.
 *
 * It exists for exactly one reason: `ELEVENLABS_API_KEY` must not ship in a
 * client bundle. Anything in `dist/` is public, so a key put there is a key
 * given away, and ElevenLabs bills per character.
 *
 * Two routes, both POST:
 *   /api/voice/tts   { text }            -> audio/mpeg
 *   /api/voice/stt   multipart: audio    -> { text }
 *
 * Hosting rewrites `/api/voice/**` here (see firebase.json); in dev Vite
 * proxies the same path to the emulator. The client therefore uses one URL.
 *
 * Deliberately NOT here: any text generation. The hackathon rule is that
 * Firebase AI Logic is the brain, and it is — the brain runs in the browser,
 * on-device or in cloud Gemini. This function only turns text into sound and
 * sound into text.
 */

import { onRequest } from "firebase-functions/v2/https";
import { setGlobalOptions } from "firebase-functions/v2";
import Busboy from "busboy";

setGlobalOptions({ region: "us-central1", maxInstances: 10 });

const ELEVENLABS_BASE = "https://api.elevenlabs.io/v1";

/** 5000 characters is about four minutes of speech, and a hard stop on cost. */
const MAX_TTS_CHARS = 5000;
/** 10 MB of audio is roughly ten minutes of opus. */
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

function env(name, fallback) {
  const value = (process.env[name] ?? "").trim();
  return value || fallback;
}

export const voice = onRequest(
  { cors: true, timeoutSeconds: 120, memory: "512MiB" },
  async (request, response) => {
    // Hosting passes the full original path through, so `/api/voice/tts`
    // arrives as `/api/voice/tts`; the emulator sees just `/tts`. Matching on
    // the tail covers both without the client needing to know which it hit.
    const route = request.path.replace(/\/+$/, "").split("/").pop();

    if (request.method === "OPTIONS") {
      response.status(204).send("");
      return;
    }
    if (request.method !== "POST") {
      response.status(405).json({ error: "POST only" });
      return;
    }

    try {
      if (route === "tts") return await handleTts(request, response);
      if (route === "stt") return await handleStt(request, response);
      response.status(404).json({ error: `unknown voice route: ${route}` });
    } catch (error) {
      // Log the detail, return the message. The client surfaces it next to the
      // badge, and "cloud voice returned 500" with no reason is unfixable.
      console.error(`[voice:${route}]`, error);
      response.status(502).json({ error: String(error?.message ?? error) });
    }
  },
);

/* ─────────────────────────── text to speech ─────────────────────────── */

async function handleTts(request, response) {
  const text = String(request.body?.text ?? "").trim();
  if (!text) {
    response.status(400).json({ error: "body must be { text: string }" });
    return;
  }

  const clipped = text.slice(0, MAX_TTS_CHARS);
  const backend = env("VOICE_BACKEND", "elevenlabs");

  const audio =
    backend === "breeze" ? await breezeTts(clipped) : await elevenLabsTts(clipped);

  response.set("Content-Type", "audio/mpeg");
  // Same text gives the same audio, so let the browser reuse it. A student
  // replaying a flashcard should not be billed twice for the same sentence.
  response.set("Cache-Control", "private, max-age=86400");
  response.status(200).send(Buffer.from(audio));
}

async function elevenLabsTts(text) {
  const key = env("ELEVENLABS_API_KEY");
  if (!key) throw new Error("ELEVENLABS_API_KEY is not set in functions/.env");

  const voiceId = env("ELEVENLABS_VOICE_ID", "21m00Tcm4TlvDq8ikWAM");
  const modelId = env("ELEVENLABS_TTS_MODEL", "eleven_turbo_v2_5");

  const result = await fetch(
    `${ELEVENLABS_BASE}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: modelId,
        // Stability up and style down: this is a study voice reading a
        // definition, not a performance. The default settings add expressive
        // variation that makes a list of facts sound unserious.
        voice_settings: {
          stability: 0.55,
          similarity_boost: 0.75,
          style: 0,
          use_speaker_boost: true,
        },
      }),
    },
  );

  if (!result.ok) {
    throw new Error(`ElevenLabs TTS ${result.status}: ${(await result.text()).slice(0, 300)}`);
  }
  return await result.arrayBuffer();
}

/** OpenAI-compatible `/audio/speech`, for a self-hosted alternative. */
async function breezeTts(text) {
  const base = env("BREEZE_TTS_URL");
  if (!base) throw new Error("VOICE_BACKEND=breeze but BREEZE_TTS_URL is not set");

  const result = await fetch(`${base.replace(/\/+$/, "")}/audio/speech`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(env("BREEZE_TTS_API_KEY")
        ? { Authorization: `Bearer ${env("BREEZE_TTS_API_KEY")}` }
        : {}),
    },
    body: JSON.stringify({
      input: text,
      voice: env("BREEZE_TTS_VOICE", "default"),
      response_format: "mp3",
    }),
  });

  if (!result.ok) {
    throw new Error(`Breeze TTS ${result.status}: ${(await result.text()).slice(0, 300)}`);
  }
  return await result.arrayBuffer();
}

/* ─────────────────────────── speech to text ─────────────────────────── */

async function handleStt(request, response) {
  const key = env("ELEVENLABS_API_KEY");
  if (!key) {
    response.status(500).json({ error: "ELEVENLABS_API_KEY is not set in functions/.env" });
    return;
  }

  const clip = await readAudio(request);
  if (!clip) {
    response.status(400).json({ error: "no audio part found in the upload" });
    return;
  }

  const form = new FormData();
  form.append("file", new Blob([clip.buffer], { type: clip.mimeType }), clip.filename);
  form.append("model_id", env("ELEVENLABS_STT_MODEL", "scribe_v1"));
  // The student is dictating their own notes in one language; asking for
  // diarization would add latency for a speaker count we already know is one.
  form.append("diarize", "false");

  const result = await fetch(`${ELEVENLABS_BASE}/speech-to-text`, {
    method: "POST",
    headers: { "xi-api-key": key },
    body: form,
  });

  if (!result.ok) {
    throw new Error(`ElevenLabs STT ${result.status}: ${(await result.text()).slice(0, 300)}`);
  }

  const body = await result.json();
  response.status(200).json({ text: String(body?.text ?? "").trim() });
}

/**
 * Pull the audio part out of a multipart body.
 *
 * Firebase Functions has already consumed the stream and left the bytes on
 * `request.rawBody`, so busboy is fed that rather than the request — piping
 * the request would hang forever waiting for data that has already arrived.
 */
function readAudio(request) {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({
      headers: request.headers,
      limits: { files: 1, fileSize: MAX_AUDIO_BYTES },
    });

    let found = null;
    let truncated = false;

    busboy.on("file", (_field, stream, info) => {
      const chunks = [];
      stream.on("data", (chunk) => chunks.push(chunk));
      stream.on("limit", () => {
        truncated = true;
      });
      stream.on("end", () => {
        found = {
          buffer: Buffer.concat(chunks),
          mimeType: info.mimeType || "audio/webm",
          filename: info.filename || "clip.webm",
        };
      });
    });

    busboy.on("error", reject);
    busboy.on("finish", () => {
      if (truncated) {
        reject(new Error(`audio larger than ${MAX_AUDIO_BYTES / 1024 / 1024} MB`));
        return;
      }
      resolve(found);
    });

    busboy.end(request.rawBody);
  });
}
