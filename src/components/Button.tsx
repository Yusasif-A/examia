import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  children: ReactNode;
}

/**
 * One accent-solid action per screen.
 *
 * Note what is missing: there is no `success` or `info` variant. Green and
 * blue belong to the route badge and nothing else — a green "Save" button
 * would teach a student that green means "good" rather than "ran locally",
 * and the badge would stop carrying information.
 *
 * Disabled dims to 40% rather than greying out, so the label stays readable.
 */
const variants: Record<Variant, string> = {
  primary: "bg-accent text-on-accent active:bg-accent-pressed",
  secondary: "bg-surface-high text-text border border-border-strong active:bg-surface",
  ghost: "bg-transparent text-text-muted active:text-text",
  danger: "bg-transparent text-negative border border-negative/40 active:bg-negative-tint",
};

export function Button({ variant = "primary", className = "", ...props }: ButtonProps) {
  return (
    <button
      type="button"
      // min-h-12 is a 48px touch target — the minimum that is reliably
      // tappable on a phone held one-handed.
      className={`w-full min-h-12 rounded-[var(--radius-control)] px-4 text-[15px] font-semibold
        transition-[opacity,background-color] disabled:cursor-not-allowed disabled:opacity-40
        ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Working"
      className={`hs-spin inline-block size-4 rounded-full border-2 border-current border-t-transparent ${className}`}
    />
  );
}
