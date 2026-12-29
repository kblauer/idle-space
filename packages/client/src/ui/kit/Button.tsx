import type { ComponentProps } from "react";
import { classes } from "./classes";

interface ButtonProps extends ComponentProps<"button"> {
  /** `primary` is what a panel is for, and `quiet` has no frame until it is used. */
  variant?: "primary" | "danger" | "quiet";
  /** For choices that stay. Shown as lit while true. */
  pressed?: boolean;
  /** As wide as its container. */
  wide?: boolean;
}

export function Button({ variant, pressed, wide, className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={classes("btn", variant && `btn-${variant}`, wide && "btn-wide", className)}
      {...props}
    />
  );
}

export function CloseButton({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <button type="button" className="btn btn-quiet btn-close" aria-label={label} onClick={onClick}>
      <svg viewBox="0 0 12 12" aria-hidden="true">
        <path d="M1 1 11 11M11 1 1 11" />
      </svg>
    </button>
  );
}

interface SegmentedProps<T> {
  /** Names the group for screen readers. */
  label: string;
  options: readonly (readonly [value: T, name: string | number])[];
  value: T;
  onChange(value: NoInfer<T>): void;
}

/** One of a few choices, all in view. */
export function Segmented<T extends string | number>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([option, name]) => (
        <Button key={option} pressed={option === value} onClick={() => onChange(option)}>
          {name}
        </Button>
      ))}
    </div>
  );
}
