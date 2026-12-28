import {
  type FittedModule,
  fits,
  holdingsOf,
  HULL,
  HULL_HEIGHT,
  HULL_WIDTH,
  MODULE_IDS,
  type ModuleEffects,
  type ModuleId,
  MODULES,
  refitShip,
  shapeOf,
  type ShipStats,
  type Square,
  squaresOf,
  type Station,
  statsOf,
  storageAt,
  type Turns,
  wholeUnits,
} from "@idle/shared";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { orders } from "../net/connection";
import { useGame } from "../net/store";
import { formatSpeed } from "./format";
import { closeMenu } from "./state";

/** The right half of the ship's outline, from the nose to the stern. One unit is one square of the grid. */
const HALF_OUTLINE = [
  [6.5, -1],
  [7.2, -0.3],
  [7.4, 0.7],
  [8.3, 1],
  [8.3, 4.5],
  [10.3, 4.8],
  [10.3, 7.7],
  [11.8, 7.8],
  [11.8, 4.7],
  [12.3, 4.5],
  [12.3, 3.2],
  [12.7, 3.2],
  [12.7, 4.5],
  [13.2, 4.7],
  [13.2, 10],
  [12.9, 10.4],
  [10.4, 10.9],
  [10.3, 15],
  [9.8, 15.7],
  [7.2, 15.7],
  [6.8, 15],
  [6.8, 12.3],
] as const;
const mirrored = [...HALF_OUTLINE].reverse().map(([x, y]) => [HULL_WIDTH - x, y] as const);
const OUTLINE = [...HALF_OUTLINE, ...mirrored].map((point) => point.join()).join(" ");

const SLOT_NAMES = { engine: "Engine bay", mount: "Needs a hardpoint", hull: "Hull" } as const;

const EFFECT_NAMES: Record<keyof ModuleEffects, (value: number) => string> = {
  speed: (value) => `+${value} m/s`,
  acceleration: (value) => `+${value} m/s²`,
  ftl: (value) => `+${Math.round(value * 100)}% FTL and warp speed`,
  hold: (value) => `+${value} hold`,
  mining: (value) => `+${Math.round(value * 100)}% mining speed`,
  shield: (value) => `+${value} shield`,
  firepower: (value) => `+${value} firepower`,
};

function describeEffects(id: ModuleId): string {
  const effects = Object.entries(MODULES[id].effects) as [keyof ModuleEffects, number][];
  return effects.map(([effect, value]) => EFFECT_NAMES[effect](value)).join(", ");
}

/** A module that is about to be placed. */
interface Hand {
  module: ModuleId;
  turns: Turns;
}

/** The first way to put a module over a square, with its middle if possible. */
function placeOver(fitting: readonly FittedModule[], { module, turns }: Hand, square: Square): FittedModule | null {
  const shape = shapeOf(module, turns);
  const middle = { x: Math.max(...shape.map(({ x }) => x)) / 2, y: Math.max(...shape.map(({ y }) => y)) / 2 };
  const away = ({ x, y }: Square) => Math.hypot(x - middle.x, y - middle.y);
  for (const grip of [...shape].sort((a, b) => away(a) - away(b))) {
    const fitted = { module, turns, x: square.x - grip.x, y: square.y - grip.y };
    if (fits(fitting, fitted)) return fitted;
  }
  return null;
}

/** The ship from above, and what can be built into it from the storage of the station. */
export function ShipView({ docked, now, online }: { docked?: Station; now: number; online: boolean }) {
  const assets = useGame((state) => state.assets);
  const { fitting } = assets;
  const [hand, setHand] = useState<Hand | null>(null);
  /** An installed module, as the same object that is in the fitting. */
  const [chosen, setChosen] = useState<FittedModule | null>(null);
  const [hover, setHover] = useState<Square | null>(null);
  const columns = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);

  const selected = chosen && fitting.includes(chosen) ? chosen : null;
  const stored = docked ? wholeUnits(storageAt(holdingsOf(assets, docked.id), now)) : {};
  const available = MODULE_IDS.filter((id) => stored[id]);
  // A module that moves does not block itself.
  const others = hand && selected ? fitting.filter((fitted) => fitted !== selected) : fitting;
  const canRefit = (next: readonly FittedModule[]) => !!docked && online && !!refitShip(assets, docked.id, next, now);
  const ghost = hand && hover && placeOver(others, hand, hover);

  const tap = (square: Square) => {
    if (hand) {
      const placed = placeOver(others, hand, square);
      if (!placed || !canRefit([...others, placed])) return;
      orders.refit([...others, placed]);
      setHand(null);
      setChosen(null);
      return;
    }
    setChosen(fitting.find((fitted) => squaresOf(fitted).some(({ x, y }) => x === square.x && y === square.y)) ?? null);
  };
  const turn = () => hand && setHand({ ...hand, turns: ((hand.turns + 1) % 4) as Turns });
  const take = (next: Hand) => {
    setHand(next);
    // On phones the ship is above the list, and may be out of sight.
    columns.current?.scrollTo({ top: 0 });
  };
  const drop = () => {
    setHand(null);
    setChosen(null);
  };
  const without = fitting.filter((fitted) => fitted !== selected);

  return (
    <div
      ref={dialog}
      className="map ship-view"
      role="dialog"
      aria-label="Ship"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.code === "KeyR") turn();
      }}
    >
      <header>
        <strong>Ship modules</strong>
        <button type="button" aria-label="Close ship" onClick={closeMenu}>
          ✕
        </button>
      </header>
      <div ref={columns} className="ship-columns">
        <ShipGrid
          fitting={others}
          selected={hand ? null : selected}
          ghost={ghost}
          hand={hand}
          onTap={tap}
          onHover={setHover}
        />
        <div className="ship-side">
          <section className="panel" aria-label="Module">
            {hand ? (
              <>
                <strong>{MODULES[hand.module].name}</strong>
                <p className="muted">
                  {HULL_SQUARES.some((square) => placeOver(others, hand, square))
                    ? "Choose one of the bright squares."
                    : "There is no room for it this way. Rotate it, or move other modules."}
                </p>
                <div className="actions">
                  <button type="button" onClick={turn}>
                    Rotate
                  </button>
                  <button type="button" onClick={drop}>
                    Put back
                  </button>
                </div>
              </>
            ) : selected ? (
              <>
                <strong>{MODULES[selected.module].name}</strong>
                <p className="muted">{describeEffects(selected.module)}</p>
                {docked && (
                  <div className="actions">
                    <button
                      type="button"
                      disabled={!online}
                      onClick={() => take({ module: selected.module, turns: selected.turns })}
                    >
                      Move
                    </button>
                    <button type="button" disabled={!canRefit(without)} onClick={() => orders.refit(without)}>
                      {!online || canRefit(without) ? "Remove" : "Unload cargo first"}
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="muted">
                {docked
                  ? "Choose a module from the storage, or one that is installed."
                  : "Dock at a station to change modules."}
              </p>
            )}
          </section>
          <Stats stats={statsOf(fitting)} />
          {docked && (
            <section aria-label="Stored modules">
              <h2>In storage at {docked.name}</h2>
              {available.length === 0 && (
                <p className="muted">There are no modules here. Shipyards in your factories build them.</p>
              )}
              <ul className="modules">
                {available.map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      aria-pressed={hand?.module === id && !selected}
                      disabled={!online}
                      onClick={() => {
                        setChosen(null);
                        take({ module: id, turns: 0 });
                      }}
                    >
                      <ShapeIcon id={id} />
                      <span>
                        {MODULES[id].name} × {stored[id]}
                        <span className="muted">
                          {describeEffects(id)} · {SLOT_NAMES[MODULES[id].slot]}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function ShapeIcon({ id }: { id: ModuleId }) {
  return (
    <svg viewBox="0 0 5 5" className="shape-icon" aria-hidden="true">
      {shapeOf(id, 0).map(({ x, y }) => (
        <rect key={`${x},${y}`} x={x} y={y} width="0.9" height="0.9" fill={MODULES[id].color} />
      ))}
    </svg>
  );
}

const HULL_SQUARES = HULL.flatMap((row, y) => [...row].flatMap((kind, x) => (kind === "." ? [] : [{ x, y, kind }])));
const SQUARE_CLASSES: Record<string, string> = { "#": "hull-square", T: "hull-square hardpoint", E: "hull-square bay" };
/** Around the grid, for the outline. */
const VIEW = { x: -0.5, y: -1.3, width: HULL_WIDTH + 1, height: HULL_HEIGHT + 2.3 };

interface ShipGridProps {
  fitting: readonly FittedModule[];
  selected: FittedModule | null;
  ghost: FittedModule | null;
  hand: Hand | null;
  onTap(square: Square): void;
  onHover(square: Square | null): void;
}

function ShipGrid({ fitting, selected, ghost, hand, onTap, onHover }: ShipGridProps) {
  const squareOf = (event: PointerEvent<SVGSVGElement>): Square => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.floor(VIEW.x + ((event.clientX - box.left) / box.width) * VIEW.width),
      y: Math.floor(VIEW.y + ((event.clientY - box.top) / box.height) * VIEW.height),
    };
  };
  return (
    <svg
      className="ship-grid"
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
      role="img"
      aria-label="Ship from above"
      data-testid="ship-grid"
      onPointerUp={(event) => onTap(squareOf(event))}
      onPointerMove={(event) => onHover(squareOf(event))}
      onPointerLeave={() => onHover(null)}
    >
      <polygon points={OUTLINE} className="ship-outline" />
      {HULL_SQUARES.map(({ x, y, kind }) => (
        <rect
          key={`${x},${y}`}
          x={x + 0.04}
          y={y + 0.04}
          width="0.92"
          height="0.92"
          rx="0.08"
          className={`${SQUARE_CLASSES[kind]}${hand && placeOver(fitting, hand, { x, y }) ? " hull-free" : ""}`}
        />
      ))}
      {fitting.map((fitted) => (
        <ModuleShape key={`${fitted.x},${fitted.y},${fitted.module}`} fitted={fitted} selected={fitted === selected} />
      ))}
      {ghost && (
        <g opacity="0.6">
          <ModuleShape fitted={ghost} selected={false} />
        </g>
      )}
    </svg>
  );
}

/** Its squares, joined where they touch. */
function ModuleShape({ fitted, selected }: { fitted: FittedModule; selected: boolean }) {
  const squares = squaresOf(fitted);
  const { color, name } = MODULES[fitted.module];
  const has = (x: number, y: number) => squares.some((square) => square.x === x && square.y === y);
  const path = squares.map(({ x, y }) => {
    const width = has(x + 1, y) ? 1.1 : 0.84;
    const height = has(x, y + 1) ? 1.1 : 0.84;
    // One arm to the right and one down. The corner between four squares is filled as well.
    const corner = has(x + 1, y) && has(x, y + 1) && has(x + 1, y + 1);
    const bridge = `M${x + 0.08} ${y + 0.08}h${width}v0.84h${-width}zM${x + 0.08} ${y + 0.08}h0.84v${height}h-0.84z`;
    return corner ? `${bridge}M${x + 0.8} ${y + 0.8}h0.4v0.4h-0.4z` : bridge;
  });
  return (
    <path d={path.join("")} fill={color} className={selected ? "module module-selected" : "module"}>
      <title>{name}</title>
    </path>
  );
}

function Stats({ stats }: { stats: ShipStats }) {
  const { speed, acceleration, ftl, hold, miningCycleMs, shield, firepower } = stats;
  const rows = [
    ["Top speed", formatSpeed(speed)],
    ["Acceleration", `${acceleration} m/s²`],
    ["FTL and warp speed", `${Math.round(ftl * 100)}%`],
    ["Hold", `${hold} units`],
    ["Mining", `${(60_000 / miningCycleMs).toFixed(1)} units/min`],
    ["Shield", shield],
    ["Firepower", firepower],
  ] as const;
  return (
    <section className="panel" aria-label="Performance">
      <dl className="stats">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {(shield > 0 || firepower > 0) && (
        <p className="muted">Shields and weapons have no use yet, because nothing can attack ships so far.</p>
      )}
    </section>
  );
}
