import { NavLink } from "react-router";

/**
 * Three destinations, fixed to the bottom.
 *
 * Fixed rather than sticky, and the app column carries matching bottom padding
 * (`pb-24`), because a sticky bar on iOS Safari slides under the home
 * indicator and eats the last row of a long flashcard list.
 */

const TABS = [
  { to: "/study", label: "Study", glyph: StudyGlyph },
  { to: "/saved", label: "Saved", glyph: SavedGlyph },
  { to: "/settings", label: "Settings", glyph: SettingsGlyph },
] as const;

export function TabBar() {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 backdrop-blur"
    >
      <div className="mx-auto flex w-full max-w-[520px] items-stretch">
        {TABS.map(({ to, label, glyph: Glyph }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/study"}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-1 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]
               text-[11px] font-semibold transition-colors ${
                 isActive ? "text-accent" : "text-text-muted"
               }`
            }
          >
            {({ isActive }) => (
              <>
                <Glyph active={isActive} />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

/* Glyphs are stroked, and fill only when active — a filled icon at rest makes
   every tab look selected. `currentColor` so they follow the NavLink class. */

function StudyGlyph({ active }: { active: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M3 4.2h5a2 2 0 0 1 2 2v9.6a1.6 1.6 0 0 0-1.6-1.6H3V4.2ZM17 4.2h-5a2 2 0 0 0-2 2v9.6a1.6 1.6 0 0 1 1.6-1.6H17V4.2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        fill={active ? "currentColor" : "none"}
        fillOpacity={active ? 0.18 : 0}
      />
    </svg>
  );
}

function SavedGlyph({ active }: { active: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M5.5 3h9a1 1 0 0 1 1 1v12.3l-5.5-3.2L4.5 16.3V4a1 1 0 0 1 1-1Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        fill={active ? "currentColor" : "none"}
        fillOpacity={active ? 0.18 : 0}
      />
    </svg>
  );
}

function SettingsGlyph({ active }: { active: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle
        cx="10"
        cy="10"
        r="2.6"
        stroke="currentColor"
        strokeWidth="1.5"
        fill={active ? "currentColor" : "none"}
        fillOpacity={active ? 0.25 : 0}
      />
      <path
        d="M10 2.4v2M10 15.6v2M3.6 10h2M14.4 10h2M5.2 5.2l1.4 1.4M13.4 13.4l1.4 1.4M14.8 5.2l-1.4 1.4M6.6 13.4l-1.4 1.4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
