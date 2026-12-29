import type { ComponentProps, ReactNode } from "react";
import { classes } from "./classes";

/** A name above its input. */
export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

export function TextInput({ className, ...props }: ComponentProps<"input">) {
  return <input autoComplete="off" spellCheck={false} className={classes("input", className)} {...props} />;
}

export function NumberInput({ className, ...props }: ComponentProps<"input">) {
  return <input type="number" inputMode="numeric" className={classes("input input-number", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={classes("input select", className)} {...props} />;
}

export function Checkbox(props: ComponentProps<"input">) {
  return <input type="checkbox" className="checkbox" {...props} />;
}
