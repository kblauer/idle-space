import { Client, type Room } from "@colyseus/sdk";
import {
  type Assets,
  type BattleOrder,
  type Blueprint,
  type BlueprintList,
  type BlueprintResult,
  type Cargo,
  CLOSE_REPLACED,
  type DebugOrder,
  type DesignOrder,
  type FireOrder,
  type FittedModule,
  GALAXY_ROOM,
  type HelmOrder,
  MSG,
  type NameResult,
  type ShipId,
  type SwitchOrder,
  type Welcome,
} from "@idle/shared";
import { loadAccount, renewSession } from "./account";
import { setClockOffset, type Ship, useGame } from "./store";

interface SyncedShip {
  name: string;
  flight: string;
  mining: string;
  model: ShipId;
  mounts: string;
  battle: string;
}

interface SyncedState {
  ships?: { forEach(callback: (ship: SyncedShip, id: string) => void): void };
}

const CLOCK_SYNC_INTERVAL_MS = 60_000;
const MAX_RETRY_MS = 10_000;

// The session cookie identifies the pilot. Browsers send it to every port of a host.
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
  mine: (rockId: string) => room?.send(MSG.mine, rockId),
  fireMiner: (order: FireOrder) => room?.send(MSG.fireMiner, order),
  recallMiner: (id: number) => room?.send(MSG.recallMiner, id),
  sell: (cargo: Cargo) => room?.send(MSG.sell, cargo),
  sellStored: (cargo: Cargo) => room?.send(MSG.sellStored, cargo),
  store: (cargo: Cargo) => room?.send(MSG.store, cargo),
  load: (cargo: Cargo) => room?.send(MSG.load, cargo),
  buyFactory: () => room?.send(MSG.buyFactory),
  design: (order: DesignOrder) => room?.send(MSG.design, order),
  switchFactory: (order: SwitchOrder) => room?.send(MSG.switchFactory, order),
  refit: (fitting: readonly FittedModule[]) => room?.send(MSG.refit, fitting),
  tradeShip: (ship: ShipId) => room?.send(MSG.tradeShip, ship),
  acceptContract: (id: string) => room?.send(MSG.acceptContract, id),
  turnInContract: (id: string) => room?.send(MSG.turnInContract, id),
  abandonContract: (id: string) => room?.send(MSG.abandonContract, id),
  engage: (contractId: string) => room?.send(MSG.engage, contractId),
  battle: (order: BattleOrder) => room?.send(MSG.battle, order),
  /** Ignored unless this pilot may debug. */
  debug: (order: DebugOrder) => room?.send(MSG.debug, order),
};

export async function rename(name: string): Promise<NameResult> {
  try {
    return (await room?.request(MSG.rename, name)) ?? "failed";
  } catch {
    return "failed";
  }
}

/** Null when they could not be loaded. */
export async function loadBlueprints(): Promise<Blueprint[] | null> {
  try {
    return ((await room?.request(MSG.blueprints)) as BlueprintList | undefined)?.blueprints ?? null;
  } catch {
    return null;
  }
}

export async function saveBlueprint(blueprint: Omit<Blueprint, "id">): Promise<BlueprintResult> {
  try {
    return (await room?.request(MSG.saveBlueprint, blueprint)) ?? { result: "failed" };
  } catch {
    return { result: "failed" };
  }
}

export async function deleteBlueprint(id: string): Promise<boolean> {
  try {
    return (await room?.request(MSG.deleteBlueprint, id)) ?? false;
  } catch {
    return false;
  }
}

/** Keeps the pilot connected until another tab or device takes over, or until the player has to sign in or choose a name. */
export async function connect(): Promise<void> {
  void renewSession();
  for (let attempt = 0; ; attempt++) {
    useGame.setState({ status: "connecting" });
    try {
      const account = await loadAccount();
      useGame.setState({ account });
      if (!account.signedIn || !account.name) {
        useGame.setState({ status: account.signedIn ? "unnamed" : "signedOut" });
        return;
      }
      const joined: Room = await client.joinOrCreate(GALAXY_ROOM);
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
  joined.onMessage(MSG.welcome, ({ playerId, assets }: Welcome) => {
    useGame.setState({ playerId, assets, status: "online" });
  });
  joined.onMessage(MSG.assets, (assets: Assets) => useGame.setState({ assets }));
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
  state.ships?.forEach(({ name, flight, mining, model, mounts, battle }, id) => {
    const ship = known[id];
    const source = flight + mining + model + mounts + battle;
    if (ship?.source === source && ship.name === name) ships[id] = ship;
    else {
      const parsed = {
        flight: JSON.parse(flight),
        mining: JSON.parse(mining),
        mounts: JSON.parse(mounts),
        battle: JSON.parse(battle),
      };
      ships[id] = { id, name, model, ...parsed, source };
    }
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
