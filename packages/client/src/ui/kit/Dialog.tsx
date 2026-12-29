import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef } from "react";
import { CloseButton } from "./Button";
import { classes } from "./classes";
import { TitleBar } from "./display";

interface DialogProps {
  title: string;
  ref?: Ref<HTMLDialogElement>;
  className?: string;
  onClose(): void;
  children: ReactNode;
}

/** Covers everything until it is closed. For what a pilot can keep open, use `Window`. */
export function Dialog({ title, ref, className, onClose, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useImperativeHandle(ref, () => dialog.current!);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      className={classes("dialog", className)}
      aria-label={title}
      onClose={onClose}
      // Keys must not change what is behind it.
      onKeyDown={(event) => event.stopPropagation()}
    >
      <TitleBar title={title}>
        <CloseButton label={`Close ${title.toLowerCase()}`} onClick={onClose} />
      </TitleBar>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}
