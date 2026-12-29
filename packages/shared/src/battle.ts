import { type Enemy, type EnemyId, ENEMIES } from "./enemies";
import { type Loadout, statsOf } from "./fitting";
import { type ModuleId, MODULES } from "./modules";
import { createRandom, hash } from "./random";
import { SHIPS } from "./ships";

/** Every ship has guns of its own, which need no hardpoint. The others are modules. */
export type WeaponId = "guns" | Extract<ModuleId, "autocannon" | "railgun" | "plasmaLance">;

interface Weapon {
  reloadMs: number;
  /** How likely it hits enemies of each size. */
  accuracy: Readonly<Record<"small" | "medium" | "large", number>>;
  /** Part of the damage that two other enemies get as well. */
  splash: number;
}

const WEAPONS: Readonly<Record<WeaponId, Weapon>> = {
  guns: { reloadMs: 800, accuracy: { small: 0.95, medium: 1, large: 1 }, splash: 0 },
  autocannon: { reloadMs: 600, accuracy: { small: 0.95, medium: 1, large: 1 }, splash: 0 },
  railgun: { reloadMs: 3_000, accuracy: { small: 0.6, medium: 0.95, large: 1 }, splash: 0 },
  plasmaLance: { reloadMs: 4_000, accuracy: { small: 0.75, medium: 0.9, large: 1 }, splash: 0.3 },
};

export const ABILITY_IDS = ["overcharge", "brace", "pulse"] as const;
/** Only the pilot uses these. Left alone, a ship fights without them. */
export type AbilityId = (typeof ABILITY_IDS)[number];

interface Ability {
  name: string;
  description: string;
  /** From one use to the next. */
  cooldownMs: number;
  durationMs: number;
}

export const ABILITIES: Readonly<Record<AbilityId, Ability>> = {
  overcharge: {
    name: "Overcharge",
    description: "Weapons reload twice as fast for 5 s. Best against an enemy that is charging a heavy shot",
    cooldownMs: 20_000,
    durationMs: 5_000,
  },
  brace: {
    name: "Brace",
    description: "The ship takes 80% less damage for 3 s. Best just before a heavy shot",
    cooldownMs: 14_000,
    durationMs: 3_000,
  },
  pulse: {
    name: "Ion pulse",
    description: "Stuns all enemies for 3 s and interrupts heavy shots",
    cooldownMs: 30_000,
    durationMs: 3_000,
  },
};

/** Part of the damage that gets through while the ship braces. */
const BRACED = 0.2;
/** Enemies that charge a heavy shot open their armour, and take this many times the damage. */
const EXPOSED = 1.6;
export const CHARGE_MS = 3_000;
/** Enemies only fight once they have come close. */
export const APPROACH_MS = 2_500;
/** Between the end of a wave and the next one. */
const WAVE_GAP_MS = 4_000;
/** Part of the whole shield that comes back per second, while enemies are about and between waves. */
const RECHARGE = { fighting: 0.006, resting: 0.04 };

const TICK_MS = 200;
/** A battle that takes longer counts as lost. */
const LONGEST_MS = 20 * 60_000;
/** Orders in one battle. More than anyone has a use for. */
const COMMAND_LIMIT = 400;
/** Shots are forgotten after this time. */
const EVENTS_MS = 3_000;

/** What a ship is worth in a battle. */
export interface Fighter {
  integrity: number;
  shield: number;
  /** How likely an ordinary shot misses it. */
  evasion: number;
  /** Damage per second of its own guns. */
  guns: number;
  weapons: readonly WeaponId[];
}

export type BattleCommand =
  /** All weapons fire at this enemy. Null lets each choose its own again. */
  { kind: "focus"; enemy: number | null; at: number } | { kind: AbilityId; at: number };

/** Without the time, which the server adds. */
export type BattleOrder = { kind: "focus"; enemy: number | null } | { kind: AbilityId };

/**
 * Everything that decides a battle, which is a pure function of time like a flight: the same orders at the same times
 * always lead to the same end, on the server and on every client. It goes on while the pilot is offline.
 */
export interface Battle {
  contractId: string;
  waves: readonly (readonly EnemyId[])[];
  /** Server epoch ms. In the future while the ship is on its way. */
  startAt: number;
  /** The ship as it was when it set out. */
  fighter: Fighter;
  /** In the order in which they were given. */
  commands: readonly BattleCommand[];
}

const isWeapon = (id: ModuleId): id is Exclude<WeaponId, "guns"> => Object.hasOwn(WEAPONS, id);

export function fighterOf(loadout: Loadout): Fighter {
  const { integrity, shield, evasion } = statsOf(loadout);
  const weapons = loadout.fitting.map(({ module }) => module).filter(isWeapon);
  return { integrity, shield, evasion, guns: SHIPS[loadout.ship].guns, weapons };
}

/** What can be seen of a battle, besides its enemies. */
export type BattleEvent =
  /** From the ship. `mount` is the weapon's place in `Fighter.weapons`, or -1 for the ship's own guns. */
  | { kind: "shot"; at: number; weapon: WeaponId; mount: number; enemy: number; hit: boolean }
  | { kind: "attack"; at: number; enemy: number; heavy: boolean; hit: boolean; shielded: boolean }
  | { kind: "pulse"; at: number };

/** How a battle stands at `now`. Moves on in small steps. */
export class BattleState {
  now: number;
  integrity: number;
  shield: number;
  /** From 0, or -1 before the first one. */
  wave = -1;
  /** Of all waves so far, by their id. */
  readonly enemies: Enemy[] = [];
  /** Those that are not destroyed. */
  alive: Enemy[] = [];
  focus: number | null = null;
  readonly activeUntil: Record<AbilityId, number> = { overcharge: 0, brace: 0, pulse: 0 };
  readonly readyAt: Record<AbilityId, number> = { overcharge: 0, brace: 0, pulse: 0 };
  /** The latest ones, oldest first. */
  events: BattleEvent[] = [];
  result: "won" | "lost" | null = null;
  overAt = Infinity;

  private readonly random: () => number;
  private readonly weapons: { id: WeaponId; mount: number; damage: number; reloaded: number }[];
  private nextWaveAt: number;
  private commandsDone = 0;

  constructor(private battle: Battle) {
    const { contractId, startAt, fighter } = battle;
    this.now = startAt;
    this.nextWaveAt = startAt;
    this.integrity = fighter.integrity;
    this.shield = fighter.shield;
    this.random = createRandom(hash(`${contractId} ${startAt}`));
    this.weapons = (["guns", ...fighter.weapons] as const).map((id, i) => {
      const firepower = id === "guns" ? fighter.guns : MODULES[id].effects.firepower!;
      const { reloadMs } = WEAPONS[id];
      // They do not all fire at the same moment.
      return { id, mount: i - 1, damage: (firepower * reloadMs) / 1_000, reloaded: ((i * 0.37) % 1) * reloadMs };
    });
  }

  /** Goes on with the same battle after more orders were added at its end. */
  continueWith(battle: Battle): void {
    this.battle = battle;
  }

  advance(until: number): void {
    while (!this.result && this.now + TICK_MS <= until) this.step();
  }

  /** Whether an enemy has come close enough to fight. */
  isNear({ spawnAt, destroyedAt }: Enemy): boolean {
    return destroyedAt === null && this.now >= spawnAt + APPROACH_MS;
  }

  private step(): void {
    const { startAt, fighter, waves } = this.battle;
    this.now += TICK_MS;
    this.obey();
    if (this.alive.length === 0 && this.now >= this.nextWaveAt) this.spawnWave();

    const near = this.alive.filter((enemy) => this.isNear(enemy));
    this.fire(near);
    for (const enemy of near) if (enemy.destroyedAt === null) this.attack(enemy);
    this.alive = this.alive.filter(({ destroyedAt }) => destroyedAt === null);

    const recharge = this.alive.length > 0 ? RECHARGE.fighting : RECHARGE.resting;
    this.shield = Math.min(fighter.shield, this.shield + (fighter.shield * recharge * TICK_MS) / 1_000);
    while (this.events[0] && this.events[0].at < this.now - EVENTS_MS) this.events.shift();

    if (this.integrity <= 0 || this.now - startAt > LONGEST_MS) this.end("lost");
    else if (near.length > 0 && this.alive.length === 0) {
      if (this.wave === waves.length - 1) this.end("won");
      else this.nextWaveAt = this.now + WAVE_GAP_MS;
    }
  }

  private end(result: "won" | "lost"): void {
    this.result = result;
    this.overAt = this.now;
    this.integrity = Math.max(0, this.integrity);
  }

  private obey(): void {
    const { commands } = this.battle;
    // Orders count from the first step after them, so that they never change a step that is already done.
    for (let next = commands[this.commandsDone]; next && next.at < this.now; next = commands[++this.commandsDone]) {
      if (next.kind === "focus") this.focus = next.enemy;
      else this.use(next.kind, next.at);
    }
  }

  private use(ability: AbilityId, at: number): void {
    const { cooldownMs, durationMs } = ABILITIES[ability];
    this.readyAt[ability] = at + cooldownMs;
    this.activeUntil[ability] = at + durationMs;
    if (ability !== "pulse") return;
    this.events.push({ kind: "pulse", at: this.now });
    for (const enemy of this.alive) {
      enemy.stunnedUntil = at + durationMs;
      if (enemy.chargedAt === null) continue;
      enemy.chargedAt = null;
      enemy.nextChargeAt = this.now + this.pauseOf(enemy.type);
    }
  }

  private spawnWave(): void {
    this.wave++;
    this.focus = null;
    for (const type of this.battle.waves[this.wave]!) {
      const near = this.now + APPROACH_MS;
      const enemy: Enemy = {
        id: this.enemies.length,
        type,
        health: ENEMIES[type].health,
        spawnAt: this.now,
        nextShotAt: near + this.random() * ENEMIES[type].reloadMs,
        nextChargeAt: near + this.pauseOf(type) * 0.6,
        chargedAt: null,
        stunnedUntil: 0,
        destroyedAt: null,
      };
      this.enemies.push(enemy);
      this.alive.push(enemy);
    }
  }

  /** Between two heavy shots. */
  private pauseOf(type: EnemyId): number {
    const { heavy } = ENEMIES[type];
    return heavy ? heavy.pauseMs * (0.8 + 0.4 * this.random()) : Infinity;
  }

  private fire(near: readonly Enemy[]): void {
    const speed = this.now < this.activeUntil.overcharge ? 2 : 1;
    let targets = near;
    for (const [i, weapon] of this.weapons.entries()) {
      const { reloadMs, accuracy, splash } = WEAPONS[weapon.id];
      weapon.reloaded = Math.min(reloadMs, weapon.reloaded + TICK_MS * speed);
      if (weapon.reloaded < reloadMs || targets.length === 0) continue;
      weapon.reloaded = 0;
      // Left alone, the weapons spread their fire.
      const target = targets.find(({ id }) => id === this.focus) ?? targets[i % targets.length]!;
      const hit = this.random() < accuracy[ENEMIES[target.type].size];
      this.events.push({ kind: "shot", at: this.now, weapon: weapon.id, mount: weapon.mount, enemy: target.id, hit });
      if (!hit) continue;
      this.damage(target, weapon.damage);
      if (splash > 0) {
        const others = targets.filter((enemy) => enemy !== target).slice(0, 2);
        for (const other of others) this.damage(other, weapon.damage * splash);
      }
      targets = targets.filter(({ destroyedAt }) => destroyedAt === null);
    }
  }

  private damage(enemy: Enemy, amount: number): void {
    enemy.health -= enemy.chargedAt === null ? amount : amount * EXPOSED;
    if (enemy.health > 0) return;
    enemy.health = 0;
    enemy.destroyedAt = this.now;
    if (this.focus === enemy.id) this.focus = null;
  }

  private attack(enemy: Enemy): void {
    const { damage, reloadMs, heavy } = ENEMIES[enemy.type];
    if (this.now < enemy.stunnedUntil) return;
    if (enemy.chargedAt !== null) {
      if (this.now < enemy.chargedAt) return;
      enemy.chargedAt = null;
      enemy.nextChargeAt = this.now + this.pauseOf(enemy.type);
      this.suffer(enemy, heavy!.damage, true, true);
    } else if (heavy && this.now >= enemy.nextChargeAt) {
      enemy.chargedAt = this.now + CHARGE_MS;
    } else if (this.now >= enemy.nextShotAt) {
      enemy.nextShotAt = this.now + reloadMs * (0.8 + 0.4 * this.random());
      this.suffer(enemy, damage, false, this.random() >= this.battle.fighter.evasion);
    }
  }

  private suffer({ id }: Enemy, damage: number, heavy: boolean, hit: boolean): void {
    this.events.push({ kind: "attack", at: this.now, enemy: id, heavy, hit, shielded: this.shield > 0 });
    if (!hit) return;
    const taken = this.now < this.activeUntil.brace ? damage * BRACED : damage;
    const absorbed = Math.min(this.shield, taken);
    this.shield -= absorbed;
    this.integrity -= taken - absorbed;
  }
}

const states = new WeakMap<Battle, BattleState>();

/** How a battle stands. The same object is used again for later times, so read it at once. */
export function battleAt(battle: Battle, now: number): BattleState {
  let state = states.get(battle);
  // Estimates of the server's time can go back a little.
  if (!state || state.now > Math.max(now, battle.startAt)) states.set(battle, (state = new BattleState(battle)));
  state.advance(now);
  return state;
}

/** Whether a battle has begun and is not over yet. The ship cannot be steered meanwhile. */
export function isFighting(battle: Battle | null | undefined, now: number): battle is Battle {
  return !!battle && now >= battle.startAt && !battleAt(battle, now).result;
}

/** Gives an order in a battle. Null when it is malformed, not possible, or would change nothing. */
export function commandBattle(battle: Battle | null, order: unknown, now: number): Battle | null {
  if (!isFighting(battle, now) || battle.commands.length >= COMMAND_LIMIT) return null;
  const { kind, enemy } = (order ?? {}) as Record<string, unknown>;
  const state = battleAt(battle, now);
  let command: BattleCommand;
  if (kind === "focus") {
    const target = enemy === null ? null : state.alive.find(({ id }) => id === enemy)?.id;
    if (target === undefined || target === state.focus) return null;
    command = { kind, enemy: target, at: now };
  } else {
    const ability = ABILITY_IDS.find((id) => id === kind);
    // The state only knows about it after the next step.
    const last = battle.commands.findLast((given) => given.kind === ability);
    if (!ability || (last && now < last.at + ABILITIES[ability].cooldownMs)) return null;
    command = { kind: ability, at: now };
  }
  const next = { ...battle, commands: [...battle.commands, command] };
  // Saves starting over. The old battle must not use the same state any more.
  states.delete(battle);
  state.continueWith(next);
  states.set(next, state);
  return next;
}

/** What an attentive pilot would do now, if anything. */
function advise(state: BattleState): BattleOrder | null {
  const near = state.alive.filter((enemy) => state.isNear(enemy));
  if (near.length === 0) return null;
  const ready = (ability: AbilityId) => state.now >= state.readyAt[ability];
  const charging = near.filter(({ chargedAt }) => chargedAt !== null);
  if (charging.some(({ chargedAt }) => chargedAt! - state.now <= 1_200) && state.now >= state.activeUntil.brace) {
    if (ready("brace")) return { kind: "brace" };
    if (ready("pulse")) return { kind: "pulse" };
  }
  if (near.length >= 4 && charging.length === 0 && ready("pulse")) return { kind: "pulse" };
  if (ready("overcharge")) return { kind: "overcharge" };
  if (state.focus !== null && charging.length === 0) return null;
  // First the one that does the most harm for the least effort.
  const worth = ({ type, health, chargedAt }: Enemy) =>
    ((ENEMIES[type].damage / ENEMIES[type].reloadMs) * (chargedAt === null ? 1 : 3)) / health;
  const target = near.reduce((a, b) => (worth(a) >= worth(b) ? a : b));
  return state.focus === target.id ? null : { kind: "focus", enemy: target.id };
}

/** Fights a whole battle at once. A `skilled` pilot gives an order every second if there is a good one. */
export function rehearse(battle: Battle, skilled: boolean): BattleState {
  let current = battle;
  const state = new BattleState(battle);
  for (let now = battle.startAt + 1_000; !state.result; now += 1_000) {
    state.advance(now);
    const order = skilled && !state.result ? advise(state) : null;
    if (!order) continue;
    current = { ...current, commands: [...current.commands, { ...order, at: now }] };
    state.continueWith(current);
  }
  return state;
}

/** `easy` fights can be left alone, `risky` ones sometimes. `skill` needs a pilot who takes part. */
export type Forecast = "easy" | "risky" | "skill" | "hopeless";
const REHEARSALS = 5;

/** How a ship is likely to do against these waves. */
export function forecastOf(waves: Battle["waves"], fighter: Fighter): Forecast {
  const wins = (skilled: boolean) =>
    Array.from({ length: REHEARSALS }, (_, i) =>
      rehearse({ contractId: "rehearsal", waves, startAt: i * 7_919, fighter, commands: [] }, skilled),
    ).filter(({ result }) => result === "won").length;
  const alone = wins(false);
  if (alone === REHEARSALS) return "easy";
  if (alone > 0) return "risky";
  return wins(true) > REHEARSALS / 2 ? "skill" : "hopeless";
}
