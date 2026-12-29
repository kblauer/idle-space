import { type Rock, rockReach, rocksOf } from "./asteroids";
import { BASE_DRIVE, type Drive } from "./fitting";
import { hash } from "./random";
import { berthAt, isFree, isInside, PADS, SHIP_SIZES, type ShipSize, wayIn } from "./stationLayout";
import {
  findPlace,
  findSystem,
  fromStation,
  parkedHeading,
  parkingSpot,
  type Place,
  type StarSystem,
  type Station,
  toStation,
} from "./universe";
import { add, distance, dot, length, normalize, scale, sub, type Vec3 } from "./vec";

/** Places closer than this are reached with normal engines, everything else in the system with the FTL drive. */
export const IMPULSE_RANGE = 50_000;
const FTL_SPOOL_MS = 5_000;
const WARP_SPOOL_MS = 12_000;
/** Each of the two halves: out of the old system and into the new one. */
const WARP_HALF_MS = 4_000;
/** How far a ship visibly travels in each half. */
const WARP_RUN = 1e13;

/** Time constant with which a ship under manual control follows its orders. */
const HELM_RESPONSE_S = 1.2;
const BRAKE_MS = 3_600;

/** Approaching ships stop this far from each other, plus their own length. */
const APPROACH_GAP = 110;
/** In metres per second, for all ships. */
const PATROL_SPEED = 130;

/** Mining works up to this far from a rock's surface. */
const MINING_RANGE = 1_000;
/** Distance to the surface at which the autopilot stops to mine. */
const MINING_GAP = 200;

/** Follows a fixed path. */
export interface PathLeg {
  mode: "impulse" | "ftl" | "warpOut" | "warpIn";
  systemId: string;
  path: Vec3[];
  departAt: number;
  arriveAt: number;
  /** The engines at the departure. Like `DriftLeg.speed`, missing in flights from before ships could be upgraded. */
  engine?: Engine;
}

type Engine = Pick<Drive, "speed" | "acceleration">;

/** Eases from the initial velocity towards `throttle` along `heading`. */
export interface DriftLeg {
  /** `helm` is open-ended: it lasts until the next order. */
  mode: "helm" | "brake" | "spoolFtl" | "spoolWarp";
  systemId: string;
  from: Vec3;
  velocity: Vec3;
  heading: Vec3;
  throttle: number;
  departAt: number;
  arriveAt: number;
  /** Top speed of the ship. */
  speed?: number;
}

/** Circles at a site where there is something to fight. Open-ended, like `helm`. */
export interface PatrolLeg {
  mode: "patrol";
  systemId: string;
  center: Vec3;
  radius: number;
  /** Where on the circle it begins, in radians. */
  angle: number;
  departAt: number;
  arriveAt: number;
}

export type Leg = PathLeg | DriftLeg | PatrolLeg;

/**
 * Everything a ship will do until its next order, as a pure function of time.
 * The server only syncs the plan; every client derives the position from it, so
 * ships in flight cost no bandwidth and keep travelling while their pilot is
 * offline. All times are server epoch ms.
 */
export interface Flight {
  /** The place where the flight ends. Null in open space and under manual control. */
  destinationId: string | null;
  /** Never empty, and without gaps in time. */
  legs: Leg[];
}

export interface FlightSample {
  leg: Leg;
  systemId: string;
  position: Vec3;
  velocity: Vec3;
  /** Unit vector the ship's nose points to. */
  heading: Vec3;
  /** Linear progress of the current leg in [0, 1]. */
  progress: number;
  arrived: boolean;
}

export function sampleFlight(flight: Flight, now: number): FlightSample {
  const leg = flight.legs.find((candidate) => now < candidate.arriveAt) ?? flight.legs.at(-1)!;
  const arrived = hasArrived(flight, now);
  const duration = leg.arriveAt - leg.departAt;
  const progress = duration > 0 ? Math.min(1, Math.max(0, (now - leg.departAt) / duration)) : 1;
  const common = { leg, systemId: leg.systemId, progress, arrived };

  if ("from" in leg) return { ...common, ...drift(leg, now), heading: leg.heading };

  if (leg.mode === "patrol") return { ...common, ...patrol(leg, now) };

  const { position, heading, speed } = followPath(leg, progress);
  const place = arrived ? findPlace(flight.destinationId) : undefined;
  return {
    ...common,
    position,
    velocity: scale(heading, speed),
    heading: place ? parkedHeading(place, position) : heading,
  };
}

/** Manual flights and patrols never arrive. */
export function hasArrived(flight: Flight, now: number): boolean {
  const last = flight.legs.at(-1)!;
  return !isOpenEnded(last) && now >= last.arriveAt;
}

/** Whether it lasts until the next order. */
export function isOpenEnded({ mode }: Leg): boolean {
  return mode === "helm" || mode === "patrol";
}

/** The station a ship is docked at, if any. */
export function dockedAt(flight: Flight, now: number): Station | undefined {
  const place = findPlace(flight.destinationId);
  return place?.kind === "station" && hasArrived(flight, now) ? place : undefined;
}

/** Where a flight ends. */
export function endOf(flight: Flight): Vec3 {
  return sampleFlight(flight, Infinity).position;
}

/** The berths of ships that are docked at a station or on their way there. */
function berthsTaken(station: Station, others: readonly Flight[]): Vec3[] {
  return others.filter(({ destinationId }) => destinationId === station.id).map(endOf);
}

/** Whether a station has pads that are large enough for a ship. */
export function canDock({ layout }: Station, size: ShipSize): boolean {
  return layout.berths.some((berth) => SHIP_SIZES.indexOf(berth.size) >= SHIP_SIZES.indexOf(size));
}

function spotAt(place: Place, shipId: string, size: ShipSize, others: readonly Flight[]): Vec3 {
  return parkingSpot(place, shipId, size, place.kind === "station" ? berthsTaken(place, others) : []);
}

/**
 * Finds another berth for a docked ship if somebody took its own while the pilot was away, if it is too large for it, or
 * if the station was rebuilt. All other flights stay as they are.
 */
export function returnToBerth(
  flight: Flight,
  shipId: string,
  now: number,
  { size }: Drive,
  others: readonly Flight[],
): Flight {
  const station = dockedAt(flight, now);
  if (!station) return flight;
  const spot = endOf(flight);
  const isTaken = berthsTaken(station, others).some((other) => distance(other, spot) < 1);
  const berth = berthAt(station.layout, toStation(station, spot));
  if (!isTaken && berth && SHIP_SIZES.indexOf(berth.size) >= SHIP_SIZES.indexOf(size)) return flight;
  return parkedAt(station, shipId, now, size, others);
}

/** True between the end of the spool-up and the arrival. Nothing can change a ship's course then. */
export function isDriveEngaged(flight: Flight, now: number): boolean {
  const { leg, arrived } = sampleFlight(flight, now);
  return !arrived && (leg.mode === "ftl" || leg.mode === "warpOut" || leg.mode === "warpIn");
}

function drift(leg: DriftLeg, now: number): { position: Vec3; velocity: Vec3 } {
  const end = leg.mode === "helm" ? now : Math.min(now, leg.arriveAt);
  const seconds = Math.max(0, end - leg.departAt) / 1000;
  const target = scale(leg.heading, leg.throttle * (leg.speed ?? BASE_DRIVE.speed));
  const excess = sub(leg.velocity, target);
  const decay = Math.exp(-seconds / HELM_RESPONSE_S);
  return {
    position: add(leg.from, add(scale(target, seconds), scale(excess, HELM_RESPONSE_S * (1 - decay)))),
    velocity: add(target, scale(excess, decay)),
  };
}

function patrol({ center, radius, angle, departAt }: PatrolLeg, now: number) {
  const seconds = Math.max(0, now - departAt) / 1000;
  const decay = Math.exp(-seconds / HELM_RESPONSE_S);
  const at = angle + (PATROL_SPEED * (seconds - HELM_RESPONSE_S * (1 - decay))) / radius;
  const heading = { x: -Math.sin(at), y: 0, z: Math.cos(at) };
  return {
    position: add(center, { x: Math.cos(at) * radius, y: 0, z: Math.sin(at) * radius }),
    velocity: scale(heading, PATROL_SPEED * (1 - decay)),
    heading,
  };
}

function followPath({ mode, path, departAt, arriveAt, engine = BASE_DRIVE }: PathLeg, progress: number) {
  const total = pathLength(path);
  const seconds = (arriveAt - departAt) / 1000;
  const profile =
    mode === "impulse" ? impulseProfile(total, progress * seconds, engine) : driveProfile(mode, total, progress, seconds);
  const speed = progress >= 1 ? 0 : profile.speed;

  let remaining = progress >= 1 ? Infinity : profile.distance;
  for (let i = 1; ; i++) {
    const from = path[i - 1]!;
    const to = path[i] ?? from;
    const size = distance(from, to);
    if (remaining <= size || i >= path.length - 1) {
      const heading = normalize(sub(to, from));
      return { position: remaining >= size ? to : add(from, scale(heading, remaining)), heading, speed };
    }
    remaining -= size;
  }
}

function pathLength(path: Vec3[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += distance(path[i - 1]!, path[i]!);
  return total;
}

interface Profile {
  distance: number;
  speed: number;
}

function impulseTiming(total: number, { speed: topSpeed, acceleration }: Engine) {
  const ramp = Math.min(topSpeed / acceleration, Math.sqrt(total / acceleration));
  const speed = acceleration * ramp;
  return { ramp, speed, seconds: speed > 0 ? ramp + total / speed : 0 };
}

/** Accelerates, cruises and brakes. */
function impulseProfile(total: number, elapsed: number, engine: Engine): Profile {
  const { acceleration } = engine;
  const { ramp, speed, seconds } = impulseTiming(total, engine);
  const left = Math.max(0, seconds - elapsed);
  if (left < ramp && left < elapsed) {
    return { distance: total - (acceleration * left ** 2) / 2, speed: acceleration * left };
  }
  if (elapsed < ramp) {
    return { distance: (acceleration * elapsed ** 2) / 2, speed: acceleration * elapsed };
  }
  return { distance: speed * (elapsed - ramp / 2), speed };
}

/**
 * Exponential, so that both the first kilometres and the last ones are visible
 * even when the trip spans billions of them.
 */
function driveProfile(mode: "ftl" | "warpOut" | "warpIn", total: number, t: number, seconds: number): Profile {
  if (mode === "ftl") {
    return t < 0.5
      ? driveProfile("warpOut", total / 2, t * 2, seconds / 2)
      : shift(driveProfile("warpIn", total / 2, t * 2 - 1, seconds / 2), total / 2);
  }
  if (mode === "warpIn") {
    const mirrored = driveProfile("warpOut", total, 1 - t, seconds);
    return { distance: total - mirrored.distance, speed: mirrored.speed };
  }
  const k = Math.log(1 + total / 1_000);
  const scaleBy = total / Math.expm1(k);
  return { distance: scaleBy * Math.expm1(k * t), speed: (scaleBy * k * Math.exp(k * t)) / seconds };
}

function shift({ distance, speed }: Profile, by: number): Profile {
  return { distance: distance + by, speed };
}

function ftlDurationMs(total: number): number {
  return Math.round(4_000 + 2_000 * Math.max(0, Math.log10(total / IMPULSE_RANGE)));
}

/** A flight that is already over. Ends in front of a station if the ship is too large for it. */
export function parkedAt(
  place: Place,
  shipId: string,
  now: number,
  size = BASE_DRIVE.size,
  others: readonly Flight[] = [],
): Flight {
  const spot = spotAt(place, shipId, size, others);
  return {
    destinationId: place.kind === "station" && !canDock(place, size) ? null : place.id,
    legs: [{ mode: "impulse", systemId: place.systemId, path: [spot], departAt: now, arriveAt: now }],
  };
}

/**
 * Plans the trip to a place. Null when the order has no effect, as while a drive is engaged, or when the ship is too
 * large for the station. `others` are the flights
 * of all other ships, which may have taken berths.
 */
export function planCourse(
  flight: Flight,
  shipId: string,
  place: Place,
  now: number,
  drive = BASE_DRIVE,
  others: readonly Flight[] = [],
): Flight | null {
  if (flight.destinationId === place.id || isDriveEngaged(flight, now)) return null;
  if (place.kind === "station" && !canDock(place, drive.size)) return null;
  const plan = new Planner(flight, now, drive);
  if (place.systemId !== plan.system.id) {
    // Warp drives only lock on to stars.
    if (place.kind !== "star") return null;
    plan.warpTo(findSystem(place.systemId)!, spotAt(place, shipId, drive.size, others));
  } else {
    plan.flyTo(spotAt(place, shipId, drive.size, others), place.kind === "station" ? place : undefined);
  }
  return plan.finish(place.id);
}

/** Plans a trip to where another ship is now, or to the station it is at. */
export function planApproach(
  flight: Flight,
  shipId: string,
  target: Flight,
  now: number,
  drive = BASE_DRIVE,
  others: readonly Flight[] = [],
): Flight | null {
  if (isDriveEngaged(flight, now) || isDriveEngaged(target, now)) return null;
  const other = sampleFlight(target, now);
  const plan = new Planner(flight, now, drive);
  if (plan.system.id !== other.systemId) return null;
  const station = stationAround(plan.system, other.position);
  if (station) return planCourse(flight, shipId, station, now, drive, others);

  const gap = sub(plan.position, other.position);
  const wanted = APPROACH_GAP + 2 * PADS[drive.size].reach;
  if (length(gap) < 2 * wanted) return null;
  plan.flyTo(add(other.position, scale(normalize(gap), wanted)));
  return plan.finish(null);
}

export function isInMiningRange(flight: Flight, rock: Rock, now: number): boolean {
  const { systemId, position } = sampleFlight(flight, now);
  return systemId === rock.systemId && distance(position, rock.position) <= rockReach(rock) + MINING_RANGE;
}

/**
 * Gets a ship ready to mine: the same flight if it already waits in range, or else a trip to the rock. Mining can
 * start at `startAt`. Null when a drive is engaged or the rock is in another system.
 */
export function planMining(
  flight: Flight,
  rock: Rock,
  now: number,
  drive = BASE_DRIVE,
): { flight: Flight; startAt: number } | null {
  const { leg, systemId, velocity, arrived } = sampleFlight(flight, now);
  if (systemId !== rock.systemId || isDriveEngaged(flight, now)) return null;
  const waiting = arrived || (leg.mode === "helm" && leg.throttle === 0 && length(velocity) < 5);
  if (waiting && isInMiningRange(flight, rock, now)) return { flight, startAt: now };
  const plan = new Planner(flight, now, drive);
  plan.flyTo(spotBeside(rock, plan.system, plan.position));
  const trip = plan.finish(null);
  return { flight: trip, startAt: trip.legs.at(-1)!.arriveAt };
}

/**
 * Flies to a site and circles there: the same flight if the ship already does. It is there at `startAt`. Null when a
 * drive is engaged or the site is in another system.
 */
export function planPatrol(
  flight: Flight,
  shipId: string,
  systemId: string,
  site: Vec3,
  now: number,
  drive = BASE_DRIVE,
): { flight: Flight; startAt: number } | null {
  const here = sampleFlight(flight, now);
  if (here.systemId !== systemId || isDriveEngaged(flight, now)) return null;
  // Ships at the same site have different circles.
  const seed = hash(shipId);
  const center = add(site, { x: 0, y: ((seed % 5) - 2) * 80, z: 0 });
  const radius = 900 + (Math.floor(seed / 5) % 6) * 170;
  if (here.leg.mode === "patrol" && distance(here.leg.center, center) < 1) return { flight, startAt: now };
  const plan = new Planner(flight, now, drive);
  plan.patrol(center, radius);
  const trip = plan.finish(null);
  return { flight: trip, startAt: trip.legs.at(-1)!.departAt };
}

/** Leaves the station and waits in front of the entrance. */
export function planUndock(flight: Flight, now: number, drive = BASE_DRIVE): Flight | null {
  if (!dockedAt(flight, now)) return null;
  const plan = new Planner(flight, now, drive);
  plan.leaveStation();
  return plan.finish(null);
}

/** Applies a helm order. Null when the ship is docked or a drive is engaged. */
export function planHelm(
  flight: Flight,
  heading: Vec3,
  throttle: number,
  now: number,
  { speed } = BASE_DRIVE,
): Flight | null {
  if (dockedAt(flight, now) || isDriveEngaged(flight, now)) return null;
  const { systemId, position, velocity } = sampleFlight(flight, now);
  return {
    destinationId: null,
    legs: [{ mode: "helm", systemId, from: position, velocity, heading, throttle, speed, departAt: now, arriveAt: now }],
  };
}

/** Lets go of the helm, so that a ship without a pilot does not fly on forever. Trips stay as they are. */
export function releaseHelm(flight: Flight, now: number): Flight {
  const leg = flight.legs[0]!;
  if (leg.mode !== "helm" || leg.throttle === 0) return flight;
  return planHelm(flight, leg.heading, 0, now) ?? flight;
}

/** Builds a flight leg by leg, starting from where a ship is now. */
class Planner {
  system: StarSystem;
  position: Vec3;
  private velocity: Vec3;
  private heading: Vec3;
  private time: number;
  private readonly legs: Leg[] = [];

  constructor(
    flight: Flight,
    now: number,
    private readonly drive: Drive,
  ) {
    const here = sampleFlight(flight, now);
    this.system = findSystem(here.systemId)!;
    this.position = here.position;
    this.velocity = here.velocity;
    this.heading = here.heading;
    this.time = now;
  }

  finish(destinationId: string | null): Flight {
    return { destinationId, legs: this.legs };
  }

  /** `dock` is the station that contains the spot. */
  flyTo(spot: Vec3, dock?: Station): void {
    if (distance(this.position, spot) <= IMPULSE_RANGE) {
      this.brake();
      this.impulse(this.nearbyPath(spot, dock));
      return;
    }
    this.leaveStation();
    const target = dock ? gateOf(dock) : spot;
    this.drift("spoolFtl", FTL_SPOOL_MS / this.drive.ftl, this.routeTo(target)[0]!);
    this.follow("ftl", this.routeTo(target), (total) => ftlDurationMs(total) / this.drive.ftl);
    if (dock) this.impulse(dockingPath(dock, spot));
  }

  /** Enters the circle in the direction in which it arrives. */
  patrol(center: Vec3, radius: number): void {
    const { x, z } = sub(center, this.position);
    const angle = Math.atan2(-x, z);
    this.flyTo(add(center, { x: Math.cos(angle) * radius, y: 0, z: Math.sin(angle) * radius }));
    const common = { systemId: this.system.id, departAt: this.time, arriveAt: this.time };
    this.legs.push({ mode: "patrol", center, radius, angle, ...common });
  }

  warpTo(target: StarSystem, spot: Vec3): void {
    this.leaveStation();
    const run = scale(normalize(sub(target.galaxyPosition, this.system.galaxyPosition)), WARP_RUN);
    this.drift("spoolWarp", WARP_SPOOL_MS / this.drive.ftl, this.routeTo(add(this.position, run))[0]!);
    this.follow("warpOut", this.routeTo(add(this.position, run)), () => WARP_HALF_MS / this.drive.ftl);
    this.system = target;
    this.position = sub(spot, run);
    this.follow("warpIn", this.routeTo(spot), () => WARP_HALF_MS / this.drive.ftl);
  }

  leaveStation(): void {
    const station = stationAround(this.system, this.position);
    if (!station) return;
    this.brake();
    this.impulse(exitPath(station, this.position));
  }

  private nearbyPath(spot: Vec3, dock?: Station): Vec3[] {
    const around = stationAround(this.system, this.position);
    if (dock && around === dock) {
      const here = toStation(dock, this.position);
      const path = dockingPath(dock, spot);
      // From inside, the way does not lead through the door again.
      if (isInside(dock.layout.room, here)) return path.slice(-2);
      if (isFree(dock.layout, here)) return path;
    }
    const exit = around ? exitPath(around, this.position) : [];
    const outside = exit.at(-1) ?? this.position;
    const path = route(this.system, outside, dock ? gateOf(dock) : spot);
    return [...exit, ...path, ...(dock ? dockingPath(dock, spot) : [])];
  }

  private routeTo(target: Vec3): Vec3[] {
    return route(this.system, this.position, target);
  }

  private brake(): void {
    if (length(this.velocity) > 5) this.drift("brake", BRAKE_MS, add(this.position, scale(this.heading, 1_000)));
  }

  private impulse(points: Vec3[]): void {
    this.follow("impulse", points, (total) => impulseTiming(total, this.drive).seconds * 1000);
  }

  private drift(mode: "brake" | "spoolFtl" | "spoolWarp", durationMs: number, lookAt: Vec3): void {
    const heading = normalize(sub(lookAt, this.position));
    const leg: DriftLeg = {
      mode,
      systemId: this.system.id,
      from: this.position,
      velocity: this.velocity,
      heading,
      throttle: 0,
      departAt: this.time,
      arriveAt: this.time + Math.round(durationMs),
    };
    this.push(leg, drift(leg, leg.arriveAt).position, heading);
  }

  private follow(mode: PathLeg["mode"], points: Vec3[], durationMs: (total: number) => number): void {
    const path = [this.position, ...points];
    const arriveAt = this.time + Math.ceil(durationMs(pathLength(path)));
    const heading = normalize(sub(path.at(-1)!, path.at(-2)!));
    const { speed, acceleration } = this.drive;
    const engine = mode === "impulse" ? { engine: { speed, acceleration } } : {};
    const leg: PathLeg = { mode, systemId: this.system.id, path, departAt: this.time, arriveAt, ...engine };
    this.push(leg, path.at(-1)!, heading);
  }

  private push(leg: Leg, position: Vec3, heading: Vec3): void {
    this.legs.push(leg);
    this.position = position;
    this.heading = heading;
    this.velocity = { x: 0, y: 0, z: 0 };
    this.time = leg.arriveAt;
  }
}

function gateOf(station: Station): Vec3 {
  return fromStation(station, { x: 0, y: 0, z: station.layout.gate });
}

/** The station whose structure a ship could touch at this position. */
function stationAround(system: StarSystem, position: Vec3): Station | undefined {
  return system.places.find(
    (place): place is Station => place.kind === "station" && distance(place.position, position) < clearanceOf(place),
  );
}

/** Whether a ship is in the hall or the tunnel of a station, with walls around it. */
export function isIndoors(station: Station, position: Vec3): boolean {
  const { layout } = station;
  const here = toStation(station, position);
  return !!layout.entry && here.z < layout.entry.front && isFree(layout, here);
}

/** From the gate to a berth. */
function dockingPath(station: Station, berth: Vec3): Vec3[] {
  const way = wayIn(station.layout, toStation(station, berth)).map((point) => fromStation(station, point));
  // Not rounded, because the ship is found by it later.
  return [...way.slice(0, -1), berth];
}

function exitPath(station: Station, position: Vec3): Vec3[] {
  const here = toStation(station, position);
  if (isFree(station.layout, here)) return [...dockingPath(station, position).slice(0, -1).reverse(), gateOf(station)];
  return [add(station.position, scale(normalize(sub(position, station.position)), station.layout.gate))];
}

/** On the side of the rock that faces the ship, unless another rock is there. */
function spotBeside(rock: Rock, system: StarSystem, from: Vec3): Vec3 {
  const towards = normalize(sub(from, rock.position));
  const spots = [0, 1, -1, 3, -3].map((lift) => {
    const direction = normalize({ ...towards, y: towards.y + lift });
    return add(rock.position, scale(direction, rockReach(rock) + MINING_GAP));
  });
  const others = rocksNear(system, rock.position).filter((other) => other !== rock);
  const isFree = (spot: Vec3) => others.every((other) => distance(spot, other.position) > rockReach(other) + 50);
  return spots.find(isFree) ?? spots[0]!;
}

function rocksNear(system: StarSystem, position: Vec3): readonly Rock[] {
  const field = system.places.find(
    (place) => place.kind === "asteroids" && distance(place.position, position) < place.radius * 1.5,
  );
  return field?.kind === "asteroids" ? rocksOf(field) : [];
}

function clearanceOf(place: Place): number {
  switch (place.kind) {
    case "station":
      return place.radius * 1.05;
    case "star":
      return place.radius * 2;
    case "planet":
      return place.radius * 1.15;
    case "asteroids":
      return 0;
  }
}

interface Obstacle {
  position: Vec3;
  clearance: number;
}

/** Points that lead from `from` to `to` around everything solid. Excludes `from`. */
function route(system: StarSystem, from: Vec3, to: Vec3): Vec3[] {
  const obstacles: Obstacle[] = system.places.map((place) => ({
    position: place.position,
    clearance: clearanceOf(place),
  }));
  // Rocks only matter at the ends of a trip: nothing crosses a field on its way to somewhere else.
  for (const rock of new Set([...rocksNear(system, from), ...rocksNear(system, to)])) {
    obstacles.push({ position: rock.position, clearance: rockReach(rock) });
  }
  return routeAround(obstacles, from, to, 0);
}

function routeAround(obstacles: readonly Obstacle[], from: Vec3, to: Vec3, depth: number): Vec3[] {
  let detour: Vec3 | undefined;
  let nearest = Infinity;
  for (const { position, clearance } of obstacles) {
    const via = detourAround(position, clearance, from, to);
    const away = distance(from, position);
    if (via && away < nearest) {
      detour = via;
      nearest = away;
    }
  }
  if (!detour || depth >= 4) return [to];
  return [...routeAround(obstacles, from, detour, depth + 1), ...routeAround(obstacles, detour, to, depth + 1)];
}

/** Where the tangents from both ends to a sphere meet, or undefined if the straight line is clear. */
function detourAround(center: Vec3, clearance: number, from: Vec3, to: Vec3): Vec3 | undefined {
  const a = sub(from, center);
  const b = sub(to, center);
  if (length(a) <= clearance || length(b) <= clearance) return undefined;

  const line = sub(b, a);
  const t = Math.min(1, Math.max(0, -dot(a, line) / dot(line, line)));
  if (!(length(add(a, scale(line, t))) < clearance)) return undefined;

  // Slightly outside, so that the tangents themselves count as clear.
  const radius = clearance * 1.02;
  const u = normalize(a);
  let side = sub(b, scale(u, dot(b, u)));
  // Exactly opposite: any side will do.
  if (length(side) < length(b) * 1e-9) side = Math.abs(u.y) < 0.9 ? { x: -u.z, y: 0, z: u.x } : { x: 1, y: 0, z: 0 };
  const v = normalize(side);

  const angle = Math.acos(Math.min(1, Math.max(-1, dot(u, normalize(b)))));
  const fromTangent = Math.acos(Math.min(0.99, radius / length(a)));
  const toTangent = Math.acos(Math.min(0.99, radius / length(b)));
  const half = Math.max(0, angle - fromTangent - toTangent) / 2;
  const turn = fromTangent + half;
  const size = radius / Math.cos(half);
  return add(center, add(scale(u, Math.cos(turn) * size), scale(v, Math.sin(turn) * size)));
}
