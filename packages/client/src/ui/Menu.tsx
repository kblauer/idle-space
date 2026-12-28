import type { ReactNode } from "react";
import { formatCredits } from "./format";
import { type MenuItem, toggleMenu, useUi } from "./state";

/** Outlines on a 24 by 24 grid. */
const ICONS: Record<MenuItem, ReactNode> = {
  map: <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20" />,
  cargo: <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" />,
  sell: <path d="M12 3v18M16.5 7.5c-1-1.3-2.5-2-4.5-2-2.5 0-4.5 1.2-4.5 3.2 0 4.3 9 2.3 9 6.6 0 2-2 3.2-4.5 3.2-2 0-3.7-.8-4.7-2.2" />,
  station: <path d="M4 20V9l5 3V9l5 3V4h5v16zM8 16h2M13 16h2" />,
  ship: <path d="M12 2.5 14.5 8v4l6 3.5v3l-6-1.5V20l-2.5 1.5L9.5 20v-3l-6 1.5v-3l6-3.5V8z" />,
  pilots: <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.3c2.1.8 3.5 2.8 3.5 5.7" />,
  settings: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5" />,
  account: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5" />,
};

interface MenuProps {
  name: string;
  credits: number;
  /** Null while there is no connection. */
  pilotsOnline: number | null;
  docked: boolean;
}

/** The pilot, their credits, and everything that can be opened. */
export function Menu({ name, credits, pilotsOnline, docked }: MenuProps) {
  return (
    <nav className="panel menu" aria-label="Menu">
      <strong className="menu-name" data-testid="own-name">
        {name}
      </strong>
      <span className="menu-credits" data-testid="credits">
        {formatCredits(credits)}
      </span>
      <MenuButton item="map" label="Map" />
      <MenuButton item="cargo" label="Cargo" />
      <MenuButton item="sell" label="Sell" hint={docked ? undefined : "Sell (at stations only)"} disabled={!docked} />
      <MenuButton item="station" label="Station" hint="Station storage and factories" />
      <MenuButton item="ship" label="Ship" hint="Ship modules" />
      <MenuButton item="pilots" label="Pilots" />
      <span className="muted menu-online" role="status">
        {pilotsOnline === null ? "Connecting…" : `${pilotsOnline} online`}
      </span>
      <MenuButton item="settings" label="Settings" />
      <MenuButton item="account" label="Account" />
    </nav>
  );
}

interface MenuButtonProps {
  item: MenuItem;
  label: string;
  /** Shown instead of the label under the mouse. */
  hint?: string;
  disabled?: boolean;
}

function MenuButton({ item, label, hint = label, disabled }: MenuButtonProps) {
  const open = useUi((state) => state.open === item);
  return (
    <span className="menu-item">
      <button type="button" aria-label={label} aria-pressed={open} disabled={disabled} onClick={() => toggleMenu(item)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {ICONS[item]}
        </svg>
      </button>
      <span className="menu-hint" aria-hidden="true">
        {hint}
      </span>
    </span>
  );
}
