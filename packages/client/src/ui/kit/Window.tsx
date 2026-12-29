import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef } from "react";
import {
  closeWindow,
  fit,
  raiseWindow,
  roomBelow,
  saveWindows,
  setBounds,
  takeFocus,
  useWindows,
  type WindowId,
} from "../windows";
import { CloseButton } from "./Button";
import { classes } from "./classes";
import { TitleBar } from "./display";

/** Follows a pointer from where it was pressed until it is released. */
function drag({ pointerId, clientX, clientY }: PointerEvent, onMove: (dx: number, dy: number) => void): void {
  const controller = new AbortController();
  const { signal } = controller;
  const move = (event: globalThis.PointerEvent) => {
    if (event.pointerId === pointerId) onMove(event.clientX - clientX, event.clientY - clientY);
  };
  const end = (event: globalThis.PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    controller.abort();
    saveWindows();
  };
  addEventListener("pointermove", move, { signal });
  addEventListener("pointerup", end, { signal });
  addEventListener("pointercancel", end, { signal });
}

interface WindowProps {
  id: WindowId;
  title: string;
  /** Next to the title. */
  aside?: ReactNode;
  /** The contents use exactly the space there is, instead of scrolling. */
  fill?: boolean;
  onKeyDown?(event: KeyboardEvent): void;
  children: ReactNode;
}

/** Can be moved and resized, and stays open next to others. What the pilot does with it is remembered. */
export function Window({ id, title, aside, fill, onKeyDown, children }: WindowProps) {
  const frame = useRef<HTMLDivElement>(null);
  const stored = useWindows((state) => state.bounds[id]);
  const area = useWindows((state) => state.area);
  const level = useWindows((state) => state.open.indexOf(id));
  const front = useWindows((state) => state.open.at(-1) === id);
  useEffect(() => {
    if (takeFocus(id)) frame.current?.focus();
  }, [id]);
  if (!stored) return null;

  const bounds = fit(stored, area);
  const { x, y, width, height } = bounds;
  const move = (event: PointerEvent) => {
    if (event.button !== 0 || (event.target as Element).closest("button")) return;
    drag(event, (dx, dy) => setBounds(id, { ...bounds, x: x + dx, y: y + dy }));
  };
  const resize = (event: PointerEvent) => {
    const start = frame.current!.offsetHeight;
    // The top left corner stays where it is.
    drag(event, (dx, dy) =>
      setBounds(id, {
        ...bounds,
        width: Math.min(width + dx, area.right - x),
        height: Math.min(start + dy, area.bottom - y),
      }),
    );
  };

  return (
    <div
      ref={frame}
      className={classes("window", front && "window-front")}
      style={{ left: x, top: y, width, height: height ?? undefined, maxHeight: height ?? roomBelow(y, area), zIndex: level }}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      data-window={id}
      onKeyDown={onKeyDown}
      onPointerDownCapture={() => raiseWindow(id)}
      onFocusCapture={() => raiseWindow(id)}
    >
      <TitleBar title={title} aside={aside} className="window-handle" onPointerDown={move}>
        <CloseButton label={`Close ${title.toLowerCase()}`} onClick={() => closeWindow(id)} />
      </TitleBar>
      <div className={classes("window-body", fill && "window-fill")}>{children}</div>
      <div className="window-corner" aria-hidden="true" onPointerDown={resize} />
    </div>
  );
}
