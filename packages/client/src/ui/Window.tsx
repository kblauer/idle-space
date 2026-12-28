import { type ReactNode, useEffect, useRef } from "react";
import { closeMenu } from "./state";

/** What a menu item opens, next to the menu. The scene stays visible and usable. */
export function Window({ title, children }: { title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);

  return (
    <div ref={dialog} className="panel window" role="dialog" aria-label={title} tabIndex={-1}>
      <header>
        <strong>{title}</strong>
        <button type="button" aria-label={`Close ${title.toLowerCase()}`} onClick={closeMenu}>
          ✕
        </button>
      </header>
      {children}
    </div>
  );
}
