import { type ReactNode, useLayoutEffect, useRef } from "react";
import { formatCredits } from "./format";
import { Button } from "./kit/Button";
import { toggleWindow, useWindows, type WindowId } from "./windows";

/** Outlines on a 24 by 24 grid. */
const ICONS: Record<WindowId, ReactNode> = {
  map: <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20" />,
  cargo: <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" />,
  sell: <path d="M12 3v18M16.5 7.5c-1-1.3-2.5-2-4.5-2-2.5 0-4.5 1.2-4.5 3.2 0 4.3 9 2.3 9 6.6 0 2-2 3.2-4.5 3.2-2 0-3.7-.8-4.7-2.2" />,
  station: <path d="M4 20V9l5 3V9l5 3V4h5v16zM8 16h2M13 16h2" />,
  contracts: <path d="M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M9 14.5h7M9 18h4" />,
  ship: <path d="M12 2.5 14.5 8v4l6 3.5v3l-6-1.5V20l-2.5 1.5L9.5 20v-3l-6 1.5v-3l6-3.5V8z" />,
  pilots: <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.3c2.1.8 3.5 2.8 3.5 5.7" />,
  settings: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5" />,
  account: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5" />,
  debug: <path d="M8 8h8v8.5L12 20l-4-3.5zM9 8V5h6v3M8 11H4V8M8 15H4v3M16 11h4V8M16 15h4v3M12 11v6" />,
};

interface MenuProps {
  name: string;
  credits: number;
  /** Null while there is no connection. */
  pilotsOnline: number | null;
  docked: boolean;
  mayDebug: boolean;
}

/** The pilot, their credits, and everything that can be opened. */
export function Menu({ name, credits, pilotsOnline, docked, mayDebug }: MenuProps) {
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => watchArea(nav.current!), []);
  return (
    <nav ref={nav} className="panel menu" aria-label="Menu">
      <div className="menu-pilot">
      <strong className="menu-name" data-testid="own-name">
        {name}
      </strong>
      <span className="menu-credits" data-testid="credits">
        {formatCredits(credits)}
      </span>
      <span className="muted menu-online" role="status">
        {pilotsOnline === null ? "Connecting…" : `${pilotsOnline} online`}
      </span>
      </div>
      <div className="menu-items">
      <MenuButton item="map" label="Map" />
      <MenuButton item="cargo" label="Cargo" />
      <MenuButton item="sell" label="Sell" hint={docked ? undefined : "Sell (at stations only)"} disabled={!docked} />
      <MenuButton item="station" label="Station" hint="Station storage and factories" />
      <MenuButton item="contracts" label="Contracts" />
      <MenuButton item="ship" label="Ship" hint="Ship modules" />
      <MenuButton item="pilots" label="Pilots" />
      <MenuButton item="settings" label="Settings" />
      <MenuButton item="account" label="Account" />
      {mayDebug && <MenuButton item="debug" label="Debug" />}
      </div>
    </nav>
  );
}

/** Keeps windows next to the menu, or below it where it is a bar at the top. */
function watchArea(nav: HTMLElement): () => void {
  const update = () => {
    const narrow = matchMedia("(max-width: 600px)").matches;
    const box = nav.getBoundingClientRect();
    const [right, bottom] = [innerWidth, innerHeight];
    const area = narrow
      ? { left: 0, top: box.bottom + 8, right, bottom, narrow }
      : { left: box.right + 12, top: 0, right, bottom, narrow };
    useWindows.setState({ area });
  };
  update();
  const observer = new ResizeObserver(update);
  observer.observe(nav);
  addEventListener("resize", update);
  return () => {
    observer.disconnect();
    removeEventListener("resize", update);
  };
}

interface MenuButtonProps {
  item: WindowId;
  label: string;
  /** Shown instead of the label under the mouse. */
  hint?: string;
  disabled?: boolean;
}

function MenuButton({ item, label, hint = label, disabled }: MenuButtonProps) {
  const open = useWindows((state) => state.open.includes(item));
  return (
    <span className="menu-item">
      <Button
        variant="quiet"
        aria-label={label}
        pressed={open}
        disabled={disabled && !open}
        onClick={() => toggleWindow(item)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {ICONS[item]}
        </svg>
      </Button>
      <span className="menu-hint" aria-hidden="true">
        {hint}
      </span>
    </span>
  );
}
