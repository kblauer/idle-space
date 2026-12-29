import {
  AU,
  type Battle,
  battleAt,
  dockedAt,
  findPlace,
  findRock,
  findSystem,
  type Flight,
  isMining,
  isOpenEnded,
  KM,
  MINERALS,
  type MiningJob,
  sampleFlight,
} from "@idle/shared";

const number = (value: number, digits: number) =>
  value.toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function formatDistance(metres: number): string {
  if (metres < KM) return `${Math.round(metres)} m`;
  if (metres < 100 * KM) return `${number(metres / KM, 1)} km`;
  if (metres < 1e9) return `${number(metres / KM, 0)} km`;
  if (metres < 0.1 * AU) return `${number(metres / 1e9, 1)}M km`;
  return `${number(metres / AU, 2)} AU`;
}

const LIGHT_SPEED = 299_792_458;

export function formatSpeed(metresPerSecond: number): string {
  if (metresPerSecond < 10 * KM) return `${Math.round(metresPerSecond)} m/s`;
  if (metresPerSecond < 0.1 * LIGHT_SPEED) return `${number(metresPerSecond / KM, 0)} km/s`;
  return `${number(metresPerSecond / LIGHT_SPEED, 1)} c`;
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export function formatCredits(credits: number): string {
  return `${number(credits, 0)} cr`;
}

/** Production, in units per minute. */
export function formatRate(perMinute: number): string {
  return `${perMinute.toLocaleString("en", { maximumFractionDigits: 2 })}/min`;
}

interface Doing {
  flight: Flight;
  mining: MiningJob | null;
  battle: Battle | null;
}

export function describeShip({ flight, mining, battle }: Doing, now: number): string {
  if (battle) {
    if (now < battle.startAt) return "On the way to a fight";
    const { result } = battleAt(battle, now);
    return result ? "Circling after a fight" : "Fighting the Riven";
  }
  const rock = findRock(mining?.rockId);
  if (!rock || now >= mining!.endAt) return describeFlight(flight, now);
  const { name } = MINERALS[rock.mineral];
  return isMining(mining, now) ? `Mining ${name}` : `Approaching ${name} asteroid`;
}

function describeFlight(flight: Flight, now: number): string {
  const { arrived, leg, systemId } = sampleFlight(flight, now);
  const place = findPlace(flight.destinationId);
  if (dockedAt(flight, now)) return `Docked at ${place!.name}`;
  if (!arrived && !isOpenEnded(leg)) return place ? `En route to ${place.name}` : "Manoeuvring";
  if (place) return `${place.kind === "planet" ? "In orbit of" : "Near"} ${place.name}`;
  if (leg.mode === "helm" && leg.throttle > 0) return "Under manual control";
  return `Holding position in ${findSystem(systemId)!.name}`;
}
