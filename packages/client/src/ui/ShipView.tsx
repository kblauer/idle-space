import {
  type Cargo,
  effectsIn,
  type FittedModule,
  fits,
  holdingsOf,
  MODULE_IDS,
  type ModuleEffects,
  type ModuleId,
  MODULES,
  refitShip,
  shapeOf,
  type ShipId,
  SHIPS,
  type ShipStats,
  type Square,
  squaresOf,
  type Station,
  statsOf,
  storageAt,
  type Turns,
  wholeUnits,
} from "@idle/shared";
import { type PointerEvent, useMemo, useRef, useState } from "react";
import { orders } from "../net/connection";
import { useGame } from "../net/store";
import { formatSpeed } from "./format";
import { Button } from "./kit/Button";
import { Actions, Panel, Readout, Section } from "./kit/display";
import { Window } from "./kit/Window";
import { ShipOutline, viewOf } from "./ShipOutline";
import { Shipyard } from "./Shipyard";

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

function describeEffects(ship: ShipId, id: ModuleId): string {
  const effects = Object.entries(effectsIn(ship, id)) as [keyof ModuleEffects, number][];
  return effects.map(([effect, value]) => EFFECT_NAMES[effect](value)).join(", ");
}

/** A module that is about to be placed. */
interface Hand {
  module: ModuleId;
  turns: Turns;
}

/** The first way to put a module over a square, with its middle if possible. */
function placeOver(
  ship: ShipId,
  fitting: readonly FittedModule[],
  { module, turns }: Hand,
  square: Square,
): FittedModule | null {
  const shape = shapeOf(module, turns);
  const middle = { x: Math.max(...shape.map(({ x }) => x)) / 2, y: Math.max(...shape.map(({ y }) => y)) / 2 };
  const away = ({ x, y }: Square) => Math.hypot(x - middle.x, y - middle.y);
  for (const grip of [...shape].sort((a, b) => away(a) - away(b))) {
    const fitted = { module, turns, x: square.x - grip.x, y: square.y - grip.y };
    if (fits(ship, fitting, fitted)) return fitted;
  }
  return null;
}

interface ShipViewProps {
  /** In the hold. */
  cargo: Cargo;
  docked?: Station;
  now: number;
  online: boolean;
}

/** The ship from above, what can be built into it from the storage of the station, and other ships. */
export function ShipView({ cargo, docked, now, online }: ShipViewProps) {
  const assets = useGame((state) => state.assets);
  const { ship, fitting } = assets;
  const [hand, setHand] = useState<Hand | null>(null);
  /** An installed module, as the same object that is in the fitting. */
  const [chosen, setChosen] = useState<FittedModule | null>(null);
  const [hover, setHover] = useState<Square | null>(null);
  const columns = useRef<HTMLDivElement>(null);

  const selected = chosen && fitting.includes(chosen) ? chosen : null;
  const stored = docked ? wholeUnits(storageAt(holdingsOf(assets, docked.id), now)) : {};
  const available = MODULE_IDS.filter((id) => stored[id]);
  // A module that moves does not block itself.
  const others = hand && selected ? fitting.filter((fitted) => fitted !== selected) : fitting;
  const canRefit = (next: readonly FittedModule[]) => !!docked && online && !!refitShip(assets, docked.id, next, now);
  const ghost = hand && hover && placeOver(ship, others, hand, hover);

  const tap = (square: Square) => {
    if (hand) {
      const placed = placeOver(ship, others, hand, square);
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
  const free = useMemo(() => freeSquares(ship, others, hand), [ship, others, hand]);
  const without = fitting.filter((fitted) => fitted !== selected);

  return (
    <Window
      id="ship"
      title="Ship"
      aside={SHIPS[ship].name}
      fill
      onKeyDown={(event) => {
        if (event.code !== "KeyR" || !hand) return;
        // It must not steer the ship as well.
        event.stopPropagation();
        turn();
      }}
    >
      <div ref={columns} className="ship-columns">
        <ShipGrid
          ship={ship}
          fitting={others}
          selected={hand ? null : selected}
          ghost={ghost}
          free={free}
          onTap={tap}
          onHover={setHover}
        />
        <div className="ship-side">
          <Panel label="Module">
            {hand ? (
              <>
                <strong>{MODULES[hand.module].name}</strong>
                <p className="muted">
                  {free.size > 0
                    ? "Choose one of the bright squares."
                    : "There is no room for it this way. Rotate it, or move other modules."}
                </p>
                <Actions>
                  <Button onClick={turn}>
                    Rotate
                  </Button>
                  <Button onClick={drop}>
                    Put back
                  </Button>
                </Actions>
              </>
            ) : selected ? (
              <>
                <strong>{MODULES[selected.module].name}</strong>
                <p className="muted">{describeEffects(ship, selected.module)}</p>
                {docked && (
                  <Actions>
                    <Button
                      disabled={!online}
                      onClick={() => take({ module: selected.module, turns: selected.turns })}
                    >
                      Move
                    </Button>
                    <Button disabled={!canRefit(without)} onClick={() => orders.refit(without)}>
                      {!online || canRefit(without) ? "Remove" : "Unload cargo first"}
                    </Button>
                  </Actions>
                )}
              </>
            ) : (
              <p className="muted">
                {docked
                  ? "Choose a module from the storage, or one that is installed."
                  : "Dock at a station to change modules."}
              </p>
            )}
          </Panel>
          <Stats stats={statsOf(assets)} />
          {docked && (
            <Section title={`In storage at ${docked.name}`} label="Stored modules">
              {available.length === 0 && (
                <p className="muted">There are no modules here. Shipyards in your factories build them.</p>
              )}
              <ul className="modules">
                {available.map((id) => (
                  <li key={id}>
                    <Button
                      pressed={hand?.module === id && !selected}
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
                          {describeEffects(ship, id)} · {SLOT_NAMES[MODULES[id].slot]}
                        </span>
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {docked && <Shipyard cargo={cargo} docked={docked} now={now} online={online} />}
        </div>
      </div>
    </Window>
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

const hullSquares = (ship: ShipId) =>
  SHIPS[ship].hull.flatMap((row, y) => [...row].flatMap((kind, x) => (kind === "." ? [] : [{ x, y, kind }])));
const keyOf = ({ x, y }: Square) => `${x},${y}`;

/** The keys of all squares where the module in hand can go. */
function freeSquares(ship: ShipId, fitting: readonly FittedModule[], hand: Hand | null): ReadonlySet<string> {
  if (!hand) return new Set();
  return new Set(hullSquares(ship).filter((square) => placeOver(ship, fitting, hand, square)).map(keyOf));
}

const SQUARE_CLASSES: Record<string, string> = { "#": "hull-square", T: "hull-square hardpoint", E: "hull-square bay" };

interface ShipGridProps {
  ship: ShipId;
  fitting: readonly FittedModule[];
  selected: FittedModule | null;
  ghost: FittedModule | null;
  /** Squares to highlight. */
  free: ReadonlySet<string>;
  onTap(square: Square): void;
  onHover(square: Square | null): void;
}

function ShipGrid({ ship, fitting, selected, ghost, free, onTap, onHover }: ShipGridProps) {
  const view = viewOf(ship);
  const squareOf = (event: PointerEvent<SVGSVGElement>): Square => {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.floor(view.x + ((event.clientX - box.left) / box.width) * view.width),
      y: Math.floor(view.y + ((event.clientY - box.top) / box.height) * view.height),
    };
  };
  return (
    <svg
      className="ship-grid"
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      role="img"
      aria-label="Ship from above"
      data-testid="ship-grid"
      onPointerUp={(event) => onTap(squareOf(event))}
      onPointerMove={(event) => onHover(squareOf(event))}
      onPointerLeave={() => onHover(null)}
    >
      <ShipOutline ship={ship} />
      {hullSquares(ship).map(({ x, y, kind }) => (
        <rect
          key={`${x},${y}`}
          x={x + 0.04}
          y={y + 0.04}
          width="0.92"
          height="0.92"
          className={`${SQUARE_CLASSES[kind]}${free.has(keyOf({ x, y })) ? " hull-free" : ""}`}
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
    <Panel label="Performance">
      <Readout rows={rows} />
      {(shield > 0 || firepower > 0) && (
        <p className="muted">Shields and weapons have no use yet, because nothing can attack ships so far.</p>
      )}
    </Panel>
  );
}
