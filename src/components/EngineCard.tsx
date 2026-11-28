import { useCallback, useEffect, useState } from "react";
import { deviceStatus, startDeviceDownload, type DeviceStatus, type RouteMode } from "../firebase/hybrid";

/**
 * The on-device model's status, and the button that fetches it.
 *
 * The download button exists as a real button because Chrome requires it to.
 * `initializeDeviceModel()` is gated behind user activation, so starting the
 * download from a `useEffect` on mount fails with no useful error. Making the
 * gesture explicit also means a student on metered data chooses to spend a few
 * gigabytes rather than discovering it afterwards.
 *
 * What this card must never do is lie about readiness. "Downloading" stays
 * "downloading" until Chrome says `available` — the badge on a result is the
 * authority on what ran, and this card is only a forecast.
 */

interface EngineCardProps {
  mode: RouteMode;
  /** Told when readiness changes, so Home can re-word its primary action. */
  onReadyChange?: (ready: boolean) => void;
}

export function EngineCard({ mode, onReadyChange }: EngineCardProps) {
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const next = await deviceStatus();
    setStatus(next);
    onReadyChange?.(next.kind === "ready");
  }, [onReadyChange]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function download() {
    setFailure(null);
    setPercent(0);
    setStatus({ kind: "downloading", percent: 0 });
    try {
      await startDeviceDownload(mode, setPercent);
      await refresh();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
      await refresh();
    } finally {
      setPercent(null);
    }
  }

  if (!status) {
    return (
      <Shell>
        <p className="m-0 text-[13px] text-text-muted">Checking this device…</p>
      </Shell>
    );
  }

  if (status.kind === "ready") {
    return (
      <Shell tone="ready">
        <Row
          title="Offline mode is ready"
          detail="You can make quizzes with no data and no network. Your notes stay on this device."
        />
      </Shell>
    );
  }

  if (status.kind === "downloading") {
    const shown = percent ?? status.percent;
    return (
      <Shell tone="busy">
        <Row
          title="Setting up offline mode"
          detail={
            shown === null
              ? "Downloading. Keep working — it uses data until this finishes, then it stops."
              : `${shown.toFixed(1)}% done. Keep working — it uses data until this finishes, then it stops.`
          }
        />
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-[var(--radius-chip)] bg-surface-high">
          {shown === null ? (
            <div className="hs-sweep h-full w-1/3 rounded-[var(--radius-chip)] bg-warn" />
          ) : (
            <div
              className="h-full rounded-[var(--radius-chip)] bg-warn transition-[width]"
              style={{ width: `${Math.min(shown, 100)}%` }}
            />
          )}
        </div>
      </Shell>
    );
  }

  if (status.kind === "downloadable") {
    return (
      <Shell tone="busy">
        <Row
          title="Set up offline mode"
          detail="A one-time download of a few gigabytes over Wi-Fi. After that, making quizzes costs you no data at all, and your notes never leave this device."
        />
        <button
          type="button"
          onClick={() => void download()}
          className="mt-3 min-h-11 w-full rounded-[var(--radius-chip)] border border-accent bg-accent-tint px-3 text-[13px] font-semibold text-accent"
        >
          Download it now (Wi-Fi recommended)
        </button>
        {failure ? <p className="m-0 pt-2 text-[12px] text-negative">{failure}</p> : null}
      </Shell>
    );
  }

  // unsupported | unavailable — both mean cloud-only, and both deserve the
  // actual reason rather than a shrug. A student whose browser cannot do this
  // should know it is the browser, not them.
  return (
    <Shell tone="off">
      <Row
        title={status.kind === "unsupported" ? "Offline mode is not available here" : "This device cannot run offline mode"}
        detail={status.reason}
      />
      <p className="m-0 pt-2 text-[12px] text-text-muted">
        Everything still works, it just uses data each time — and the badge will say Cloud so you know.
      </p>
    </Shell>
  );
}

/* ─────────────────────────── chrome ─────────────────────────── */

function Shell({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "ready" | "busy" | "off";
}) {
  // The border carries the tone; the fill stays flat. A card that changed
  // background with status competed with the badge for attention.
  const border = {
    neutral: "border-border",
    ready: "border-on-device/40",
    busy: "border-warn/40",
    off: "border-border",
  }[tone];

  return (
    <section className={`rounded-[var(--radius-card)] border bg-surface p-3.5 ${border}`}>
      {children}
    </section>
  );
}

function Row({ title, detail }: { title: string; detail: string }) {
  return (
    <>
      <p className="m-0 text-[13.5px] font-semibold">{title}</p>
      <p className="m-0 pt-1 text-[12.5px] leading-relaxed text-text-muted">{detail}</p>
    </>
  );
}
