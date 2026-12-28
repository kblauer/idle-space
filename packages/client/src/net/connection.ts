import { Client, type Room } from "@colyseus/sdk";
import { CLOSE_REPLACED, GALAXY_ROOM, type HelmOrder, MSG } from "@idle/shared";
import { setClockOffset, type Ship, useGame } from "./store";
import { pilotToken } from "./token";

interface SyncedState {
  ships?: { forEach(callback: (ship: { name: string; flight: string }, id: string) => void): void };
}

const CLOCK_SYNC_INTERVAL_MS = 60_000;
const MAX_RETRY_MS = 10_000;

// In development Vite serves the page and the game server runs on its own port.
const endpoint = import.meta.env.DEV ? `http://${location.hostname}:2567` : location.origin;
const client = new Client(endpoint);

let room: Room | null = null;

/** Orders to the server. It ignores those that are not possible at the moment. */
export const orders = {
  setCourse: (placeId: string) => room?.send(MSG.setCourse, placeId),
  approach: (shipId: string) => room?.send(MSG.approach, shipId),
  helm: (order: HelmOrder) => room?.send(MSG.helm, order),
  stop: () => room?.send(MSG.stop),
  undock: () => room?.send(MSG.undock),
};

/** Keeps the pilot connected until another tab or device takes over. */
export async function connect(): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    useGame.setState({ status: "connecting" });
    try {
      const joined: Room = await client.joinOrCreate(GALAXY_ROOM, { token: pilotToken() });
      attempt = 0;
      if ((await play(joined)) === CLOSE_REPLACED) {
        useGame.setState({ status: "replaced" });
        return;
      }
    } catch (error) {
      console.warn("Could not join", error);
    }
    // Jitter keeps clients from all returning at once after a deploy.
    const delay = Math.min(MAX_RETRY_MS, 500 * 2 ** Math.min(attempt, 6));
    await sleep(delay * (0.5 + Math.random() / 2));
  }
}

/** Runs one session and resolves with its close code. */
async function play(joined: Room): Promise<number> {
  // Rejoining by token restores everything and also works after a redeploy,
  // when the SDK's own reconnection tokens are no longer valid.
  joined.reconnection.enabled = false;
  room = joined;

  const closed = new Promise<number>((resolve) => {
    joined.onLeave((code) => resolve(code));
  });
  joined.onError((code, message) => console.warn("Room error", code, message));
  joined.onMessage("welcome", ({ playerId }: { playerId: string }) => {
    useGame.setState({ playerId, status: "online" });
  });
  joined.onStateChange((state: SyncedState) => useGame.setState({ ships: readShips(state) }));

  void syncClock(joined);
  const timer = setInterval(() => void syncClock(joined), CLOCK_SYNC_INTERVAL_MS);
  const code = await closed;
  clearInterval(timer);
  room = null;
  return code;
}

/** Keeps unchanged ships identical, so that only what changed is parsed and rendered again. */
function readShips(state: SyncedState): Record<string, Ship> {
  const known = useGame.getState().ships;
  const ships: Record<string, Ship> = {};
  state.ships?.forEach(({ name, flight }, id) => {
    const ship = known[id];
    ships[id] = ship?.source === flight ? ship : { id, name, flight: JSON.parse(flight), source: flight };
  });
  return ships;
}

/** Estimates the clock offset from the fastest of a few round trips. */
async function syncClock(target: Room): Promise<void> {
  let bestRoundTrip = Infinity;
  try {
    for (let i = 0; i < 4; i++) {
      const sent = Date.now();
      const serverTime: number = await target.request(MSG.time);
      const received = Date.now();
      if (received - sent < bestRoundTrip) {
        bestRoundTrip = received - sent;
        setClockOffset(serverTime - (sent + received) / 2);
      }
    }
  } catch {
    // The connection closed; the next session syncs again.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
