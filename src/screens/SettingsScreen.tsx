import { useEffect, useState } from "react";
import { TabBar } from "../components/TabBar";
import { EngineCard } from "../components/EngineCard";
import {
  CLOUD_MODELS,
  cloudModel,
  ROUTE_MODES,
  setCloudModel,
  type RouteMode,
} from "../firebase/hybrid";
import { localDictationAvailable } from "../voice/stt";
import { useSettings } from "../lib/settings";
import type { VoicePreference } from "../voice/tts";

/**
 * Settings — route for the brain, route for the voice.
 *
 * `only-on-device` is listed with the consequence spelled out rather than
 * sold: it is the slowest and weakest option, and a student who picks it
 * expecting better answers has been misled. The honest framing is that it
 * trades quality for privacy, so that is what it says.
 */

const VOICE_OPTIONS: ReadonlyArray<{ id: VoicePreference; label: string; detail: string }> = [
  {
    id: "prefer-on-device",
    label: "Your phone's voice",
    detail: "Free, instant, works offline. It sounds robotic, but it never costs you data.",
  },
  {
    id: "prefer-cloud",
    label: "Natural voice",
    detail:
      "Sounds like a real person reading to you. Uses data, and the text being read is sent out to be turned into audio.",
  },
  {
    id: "only-on-device",
    label: "Phone voice only",
    detail: "Never send anything out to be read aloud, even if your phone's voice fails.",
  },
];

export function SettingsScreen() {
  const [settings, update] = useSettings();
  const [localDictation, setLocalDictation] = useState<boolean | null>(null);
  const [model, setModel] = useState(cloudModel);

  useEffect(() => {
    void localDictationAvailable().then(setLocalDictation);
  }, []);

  return (
    <div className="app-column pb-24">
      <div className="flex-1 px-5 pb-6 pt-7">
        <header>
          <h1 className="m-0 font-[family-name:var(--font-display)] text-[24px] font-bold">
            Settings
          </h1>
        </header>

        <div className="pt-5">
          <EngineCard mode={settings.routeMode} />
        </div>

        <Group
          title="Offline or online"
          note="This is what the app tries first. Whatever happens, the badge on each answer tells you what actually ran — it is never a guess."
        >
          {ROUTE_MODES.map((option) => (
            <Choice
              key={option.id}
              label={option.label}
              detail={option.detail}
              selected={settings.routeMode === option.id}
              onSelect={() => update({ routeMode: option.id as RouteMode })}
            />
          ))}
        </Group>

        <Group
          title="Cloud model"
          note="Which model runs when the request goes online. If one is busy or retired, switch — the app does not need redeploying."
        >
          {CLOUD_MODELS.map((option) => (
            <Choice
              key={option.id}
              label={option.label}
              detail={option.detail}
              selected={model === option.id}
              onSelect={() => {
                setCloudModel(option.id);
                setModel(option.id);
              }}
            />
          ))}
        </Group>

        <Group title="Reading aloud" note="Used by the Listen buttons on questions and cards.">
          {VOICE_OPTIONS.map((option) => (
            <Choice
              key={option.id}
              label={option.label}
              detail={option.detail}
              selected={settings.voice === option.id}
              onSelect={() => update({ voice: option.id })}
            />
          ))}
        </Group>

        <Group
          title="Dictation"
          note={
            localDictation === null
              ? "Checking…"
              : localDictation
                ? "This browser can turn your speech into text without sending the audio anywhere, so dictation is badged On-device."
                : "Careful: this browser may send your recording to the browser maker's servers to turn it into text. We cannot promise it stays on your device, so it is badged Browser rather than On-device. In Offline only mode, dictation is refused rather than risked."
          }
        >
          <></>
        </Group>

        <Group title="About">
          <p className="m-0 text-[12.5px] leading-relaxed text-text-muted">
            All generation goes through Firebase AI Logic's hybrid inference: Gemini Nano inside
            this browser when it is ready, cloud Gemini when it is not. The route shown on each
            answer is read from the SDK's own{" "}
            <code className="font-[family-name:var(--font-mono)] text-[11.5px] text-text">
              inferenceSource
            </code>
            , never guessed.
          </p>
        </Group>
      </div>

      <TabBar />
    </div>
  );
}

function Group({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="pt-7">
      <h2 className="m-0 text-[13px] font-semibold text-text-muted">{title}</h2>
      {note ? (
        <p className="m-0 pt-1.5 text-[12.5px] leading-relaxed text-text-muted opacity-80">
          {note}
        </p>
      ) : null}
      <div className="grid gap-2 pt-3 lg:grid-cols-2">{children}</div>
    </section>
  );
}

function Choice({
  label,
  detail,
  selected,
  onSelect,
}: {
  label: string;
  detail: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full items-start gap-3 rounded-[var(--radius-card)] border p-3.5 text-left
        transition-colors ${
          selected ? "border-accent bg-accent-tint" : "border-border bg-surface active:bg-surface-high"
        }`}
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2 ${
          selected ? "border-accent" : "border-border-strong"
        }`}
      >
        {selected ? <span className="size-2 rounded-full bg-accent" /> : null}
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-[14px] font-semibold">{label}</span>
        <span className="text-[12.5px] leading-relaxed text-text-muted">{detail}</span>
      </span>
    </button>
  );
}
