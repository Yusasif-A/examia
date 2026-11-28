import { defineConfig, loadEnv, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * The client always talks to `/api/voice/*`. In production Hosting rewrites
 * that path to the `voice` Cloud Function; in dev this proxy does the same
 * job against the Functions emulator. The frontend therefore has one voice
 * URL and no `import.meta.env.DEV` branch anywhere near the audio code.
 *
 * `VITE_FIREBASE_PROJECT_ID` is read here rather than hardcoded because the
 * emulator's URL embeds the project id.
 */
const emulatorProxy = (projectId: string): Record<string, ProxyOptions> => ({
  "/api/voice": {
    target: `http://127.0.0.1:5001`,
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api\/voice/, `/${projectId}/us-central1/voice`),
  },
});

export default defineConfig(({ mode }) => {
  /*
   * `loadEnv`, not `process.env`.
   *
   * Vite does not put `.env` values on `process.env` inside this config file —
   * only `import.meta.env` in app code gets them. Reading `process.env` here
   * silently yielded `undefined`, the fallback project id was used, and every
   * cloud-voice request proxied to a project that does not exist and came back
   * 404. The app then fell back to the device voice and said nothing, so the
   * only symptom was "the good voice never plays".
   */
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const projectId = env.VITE_FIREBASE_PROJECT_ID?.trim() || "demo-hybrid-study-kit";
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      // Spread rather than `proxy: undefined` — `exactOptionalPropertyTypes`
      // treats an explicit undefined as a different thing from absent.
      ...(mode === "development" ? { proxy: emulatorProxy(projectId) } : {}),
    },
    // Sourcemaps in dev only. A deployed sourcemap serves the entire original
    // source, comments included, to anyone who asks for it — including the
    // comments in this repo explaining exactly where App Check is enforced.
    build: { outDir: "dist", sourcemap: mode !== "production" },
  };
});
