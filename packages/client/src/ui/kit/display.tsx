import type { ComponentProps, ReactNode } from "react";
import { classes } from "./classes";

/** A framed surface. `label` names it for screen readers. */
export function Panel({ label, className, ...props }: ComponentProps<"section"> & { label: string }) {
  return <section className={classes("panel", className)} aria-label={label} {...props} />;
}

interface SectionProps {
  title: string;
  /** Next to the title, such as a count. */
  aside?: ReactNode;
  /** The accessible name, if the title is not enough. */
  label?: string;
  children: ReactNode;
}

/** A part of a window, under a heading with a rule. */
export function Section({ title, aside, label = title, children }: SectionProps) {
  return (
    <section className="section" aria-label={label}>
      <h2 className="section-title">
        {title} {aside !== undefined && <span className="muted">{aside}</span>}
      </h2>
      {children}
    </section>
  );
}

/** Buttons that share a row. */
export function Actions({ className, ...props }: ComponentProps<"div">) {
  return <div className={classes("actions", className)} {...props} />;
}

/** Names and values, such as measurements. */
export function Readout({ rows }: { rows: readonly (readonly [name: string, value: ReactNode])[] }) {
  return (
    <dl className="readout">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface MeterProps {
  label: string;
  value: number;
  max?: number;
  /** `drive` is larger, for what the pilot is waiting for. */
  tone?: "drive";
}

export function Meter({ label, value, max = 1, tone }: MeterProps) {
  return <progress className={classes("meter", tone && `meter-${tone}`)} value={value} max={max} aria-label={label} />;
}

export function Table({ columns, className, children }: { columns: string[]; className?: string; children: ReactNode }) {
  return (
    <table className={classes("table", className)}>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column}>{column}</th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

/** The top of a window, dialog or screen. */
export function TitleBar({ title, aside, children, className, ...props }: TitleBarProps) {
  return (
    <header className={classes("title-bar", className)} {...props}>
      <strong className="title">
        {title} {aside && <span className="title-aside">{aside}</span>}
      </strong>
      {children}
    </header>
  );
}

interface TitleBarProps extends Omit<ComponentProps<"header">, "title"> {
  title: string;
  aside?: ReactNode;
}
