import type { Route } from "../firebase/hybrid";

/**
 * The badge. This component is the product.
 *
 * It only ever renders a `Route` that came from `response.inferenceSource`.
 * There is no "unknown" variant and no default: if the SDK did not say,
 * `generate()` throws before anything reaches here, so this badge cannot
 * display a guess. That constraint is enforced by the type — `route` is not
 * optional.
 *
 * Green for on-device, blue for cloud, and those two colors are reserved for
 * this purpose across the whole app (see tokens.css). The moment a button is
 * green, the badge stops being information.
 */

interface RouteBadgeProps {
  route: Route;
  /** `sm` for inline use in a list row; `md` above a result. */
  size?: "sm" | "md";
  /** Shown as a secondary line — "1.2s", say. */
  detail?: string | undefined;
}

const COPY: Record<Route, { label: string; title: string }> = {
  "on-device": {
    label: "On-device",
    title: "Gemini Nano ran inside this browser. Your notes did not leave this device.",
  },
  cloud: {
    label: "Cloud",
    title: "Cloud Gemini ran this request. Your notes were sent to Google to be processed.",
  },
};

export function RouteBadge({ route, size = "md", detail }: RouteBadgeProps) {
  const copy = COPY[route];
  const tone =
    route === "on-device"
      ? "border-on-device/45 bg-on-device-tint text-on-device"
      : "border-cloud/45 bg-cloud-tint text-cloud";

  const scale = size === "sm" ? "px-2 py-0.5 text-[11px] gap-1.5" : "px-2.5 py-1 text-[12px] gap-2";

  return (
    <span
      title={copy.title}
      className={`inline-flex items-center rounded-[var(--radius-chip)] border font-semibold ${tone} ${scale}`}
    >
      <Glyph route={route} />
      {copy.label}
      {detail ? <span className="tabular font-normal opacity-70">{detail}</span> : null}
    </span>
  );
}

/**
 * A chip and a cloud. Two silhouettes rather than two colored dots, so the
 * badge still reads for someone who cannot tell the green from the blue.
 * `currentColor` so it inherits the tone above and cannot drift from it.
 */
function Glyph({ route }: { route: Route }) {
  if (route === "on-device") {
    return (
      <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        <rect
          x="3.5"
          y="3.5"
          width="7"
          height="7"
          rx="1.4"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M7 1v2.5M7 10.5V13M1 7h2.5M10.5 7H13M3.2 1.8l1.3 1.3M9.5 9.5l1.3 1.3M10.8 1.8L9.5 3.1M4.5 9.5 3.2 10.8"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg width="13" height="11" viewBox="0 0 16 12" fill="none" aria-hidden="true">
      <path
        d="M4.6 10.5h7.1a2.9 2.9 0 0 0 .3-5.78A4 4 0 0 0 4.3 4.1 2.95 2.95 0 0 0 4.6 10.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * The same two colors applied to the voice route.
 *
 * `browser` is its own case and is deliberately NOT green. Chrome's
 * SpeechRecognition may stream audio to Google's servers unless the browser
 * confirms local processing, so calling it "on-device" would be a privacy
 * claim we cannot support. It is labelled "Browser" in neutral grey, with the
 * caveat in the tooltip.
 */
export function VoiceBadge({
  route,
  detail,
}: {
  route: "on-device" | "browser" | "cloud";
  detail?: string | undefined;
}) {
  if (route === "browser") {
    return (
      <span
        title={
          "Your browser's own dictation. It may send the audio to the browser maker's servers — " +
          "Chrome does not guarantee this stays local, so it is not labelled on-device."
        }
        className="inline-flex items-center gap-1.5 rounded-[var(--radius-chip)] border border-border-strong bg-surface-high px-2 py-0.5 text-[11px] font-semibold text-text-muted"
      >
        Browser
        {detail ? <span className="tabular font-normal opacity-70">{detail}</span> : null}
      </span>
    );
  }
  return <RouteBadge route={route} size="sm" detail={detail} />;
}
