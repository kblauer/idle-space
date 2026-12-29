import { battleAt, type BattleEvent, CHARGE_MS, deployedMiners, dockedAt, isDriveEngaged, isFighting, isMining, length, miningCycles, statsOf } from "@idle/shared";
import { type Ship, useGame } from "../net/store";
import { frame } from "../scene/frame";
import { useUi } from "../ui/state";
import { useWindows } from "../ui/windows";
import { type Effect, EFFECTS } from "./effects";
import { createMixer, type Mixer, setChannel } from "./mixer";
import { createMusic, type Mood } from "./music";
import { createShipHum, type HumLevels, SILENCE } from "./shipHum";
import { useVolume } from "./volume";

const TICK_MS = 80;
/** How far ahead music is planned, in seconds. Longer than any pause between two ticks. */
const LOOKAHEAD = 1;
/** The same effect does not play again within this time, in seconds. */
const MIN_GAP = 0.045;

let context: AudioContext | null = null;
let mixer: Mixer | null = null;
const playedAt = new Map<Effect, number>();

/** Does nothing until the player has touched the page. */
export function play(effect: Effect): void {
  if (!mixer || context?.state !== "running" || useVolume.getState().effects === 0) return;
  const now = context.currentTime;
  if (now - (playedAt.get(effect) ?? -Infinity) < MIN_GAP) return;
  playedAt.set(effect, now);
  EFFECTS[effect](mixer, mixer.channels.effects, now);
}

/** Plays music, and sounds for whatever happens in the game. Call once. */
export function startAudio(): void {
  // Browsers only allow sound after one of these. Phones can also take it away later, as for a call.
  for (const type of ["pointerup", "keydown", "click"]) addEventListener(type, wake, { capture: true });
  document.addEventListener("visibilitychange", () => {
    if (!context) return;
    if (document.hidden) void context.suspend();
    else wake();
  });

  const onClick = ({ target }: MouseEvent) => {
    if (target instanceof Element && target.closest("button")) play("click");
  };
  addEventListener("click", onClick, { capture: true });
  useUi.subscribe((ui, before) => {
    if (!!ui.factory !== !!before.factory) play(ui.factory ? "open" : "close");
    if (ui.selection && ui.selection !== before.selection) play("select");
  });
  useWindows.subscribe(({ open }, before) => {
    if (open.length !== before.open.length) play(open.length > before.open.length ? "open" : "close");
  });
  useGame.subscribe(({ status, assets }, before) => {
    // What the pilot already had when joining is no news.
    if (status !== "online" || before.status !== "online" || assets === before.assets) return;
    if (assets.credits > before.assets.credits) play("earn");
    else if (assets.credits < before.assets.credits) play("spend");
    const { ship, fitting } = before.assets;
    if (assets.ship !== ship || JSON.stringify(assets.fitting) !== JSON.stringify(fitting)) play("refit");
  });
}

function wake(): void {
  if (document.hidden) return;
  context ??= start();
  // Fails when the browser waits for another gesture.
  if (context.state !== "running") context.resume().catch(() => {});
}

function start(): AudioContext {
  const context = new AudioContext();
  const created = createMixer(context);
  mixer = created;
  const applyVolume = () => {
    const { music, effects } = useVolume.getState();
    setChannel(created, "music", music);
    setChannel(created, "effects", effects);
  };
  applyVolume();
  useVolume.subscribe(applyVolume);

  const planMusic = createMusic(created, mood);
  const hum = createShipHum(created);
  setInterval(() => {
    if (context.state !== "running") return;
    if (useVolume.getState().music > 0) planMusic(context.currentTime + LOOKAHEAD);
    hum(followShip());
  }, TICK_MS);
  return context;
}

function ownShip(): Ship | undefined {
  const { ships, playerId } = useGame.getState();
  return playerId ? ships[playerId] : undefined;
}

function mood(): Mood {
  const { systemId } = frame.own;
  const flight = ownShip()?.flight;
  if (flight && isDriveEngaged(flight, frame.now)) return { systemId, scene: "drive" };
  if (useUi.getState().factory) return { systemId, scene: "factory" };
  if (isFighting(ownShip()?.battle, frame.now)) return { systemId, scene: "battle" };
  return { systemId, scene: flight && dockedAt(flight, frame.now) ? "station" : "space" };
}

/** What the ship did at the last tick. */
interface Moment {
  docked: boolean;
  /** The drive is engaged. */
  driving: boolean;
  /** Null when the ship has arrived. */
  mode: string | null;
  rockId: string | null;
  units: number;
  /** Auto-miners that the ship has fired, without those that are recalled. */
  fired: number;
}

let last: Moment | null = null;

/** Plays the sounds for what has changed, and returns those that go on. */
function followShip(): HumLevels {
  const ship = ownShip();
  if (!ship) {
    last = null;
    return SILENCE;
  }
  const { now, ftl, warp } = frame;
  const { leg, arrived, progress, velocity } = frame.own;
  const mode = arrived ? null : leg.mode;
  const job = isMining(ship.mining, now) ? ship.mining : null;
  const moment: Moment = {
    docked: !!dockedAt(ship.flight, now),
    driving: isDriveEngaged(ship.flight, now),
    mode,
    rockId: job?.rockId ?? null,
    units: job ? Math.floor(miningCycles(job, now)) : 0,
    fired: deployedMiners(useGame.getState().assets).filter(({ launchAt }) => now >= launchAt).length,
  };
  followBattle(ship, now);
  if (last) playChanges(last, moment, !!ship.mining && now >= ship.mining.endAt);
  last = moment;

  const speed = Math.min(1, length(velocity) / statsOf(useGame.getState().assets).speed);
  const throttle = mode === "helm" ? useUi.getState().throttle : speed;
  const engines = mode === "impulse" || mode === "helm" || mode === "brake" || mode === "patrol";
  return {
    idle: moment.docked ? 0 : 1,
    thrust: engines ? (speed + throttle) / 2 : 0,
    spoolFtl: mode === "spoolFtl" ? progress : 0,
    spoolWarp: mode === "spoolWarp" ? progress : 0,
    ftl,
    warp,
    laser: job ? 1 : 0,
  };
}

const SHOTS = { guns: "guns", autocannon: "guns", railgun: "railgun", plasmaLance: "plasma" } as const;

/** Up to when the sounds of the battle were played. */
let heardUntil = 0;

function followBattle({ battle }: Ship, now: number): void {
  const since = Math.max(heardUntil, now - 500);
  heardUntil = now;
  if (!battle || now < battle.startAt) return;
  const state = battleAt(battle, now);
  const isNew = (at: number) => at > since && at <= now;
  for (const event of state.events) if (isNew(event.at)) play(soundOf(event));
  if (state.enemies.some(({ spawnAt }) => isNew(spawnAt))) play("alarm");
  for (const { chargedAt, destroyedAt, type } of state.enemies) {
    if (destroyedAt !== null && isNew(destroyedAt)) play(type === "gnat" || type === "talon" ? "burst" : "explosion");
    if (chargedAt !== null && isNew(chargedAt - CHARGE_MS)) play("charge");
  }
  if (isNew(state.overAt)) play(state.result === "won" ? "victory" : "defeat");
}

function soundOf(event: BattleEvent): Effect {
  if (event.kind === "shot") return SHOTS[event.weapon];
  if (event.kind === "pulse") return "pulse";
  return event.heavy ? "heavyHit" : event.hit ? "hit" : "miss";
}

function playChanges(before: Moment, after: Moment, full: boolean): void {
  if (after.driving && !before.driving) play(after.mode === "ftl" ? "ftl" : "warp");
  else if (before.driving && !after.driving) play("dropOut");
  else if (before.mode === "impulse" && !after.mode && !after.docked) play("arrive");
  if (after.docked !== before.docked) play(after.docked ? "dock" : "undock");
  if (after.fired > before.fired) play("launch");
  if (after.rockId && after.rockId === before.rockId && after.units > before.units) play("unit");
  if (before.rockId && !after.rockId && full) play("holdFull");
}
