import {
  BAY,
  distance,
  findPlace,
  findSystem,
  type Flight,
  type FlightSample,
  sampleFlight,
  type Station,
  type Vec3,
} from "@idle/shared";
import { create } from "zustand";
import { serverNow, useGame } from "../net/store";

const START = findPlace("haven") as Station;

/** Shown until the pilot is connected: the view of the first station from outside its entrance. */
const PREVIEW: Flight = {
  destinationId: null,
  legs: [
    {
      mode: "impulse",
      systemId: START.systemId,
      path: [
        {
          x: START.rest.x + 2 * (START.rest.x - START.position.x),
          y: START.rest.y,
          z: START.rest.z + 2 * (START.rest.z - START.position.z),
        },
        START.rest,
      ],
      departAt: 0,
      arriveAt: Number.MAX_SAFE_INTEGER,
    },
  ],
};

export interface Frame {
  now: number;
  own: FlightSample;
  /** Where the pilot steers to right now, ahead of what the server confirmed. */
  helmHeading: Vec3 | null;
  /** 0 to 1. */
  ftl: number;
  warp: number;
  flash: number;
  /** In a docking bay, with walls between the ship and everything else. */
  indoors: boolean;
}

/**
 * What is true for the frame being drawn. Everything in the scene is placed
 * relative to `own.position`: GPUs calculate with 32 bits, which is only precise
 * enough close to zero.
 */
export const frame: Frame = {
  now: 0,
  own: sampleFlight(PREVIEW, 0),
  helmHeading: null,
  ftl: 0,
  warp: 0,
  flash: 0,
  indoors: false,
};

/** The system to show. A store, because React renders its contents. */
export const useSystemId = create(() => frame.own.systemId);

export function updateFrame(): void {
  const { ships, playerId } = useGame.getState();
  const flight = (playerId && ships[playerId]?.flight) || PREVIEW;
  frame.now = serverNow();
  frame.own = sampleFlight(flight, frame.now);

  const { leg, progress, arrived, systemId } = frame.own;
  const mode = arrived ? null : leg.mode;
  frame.ftl = mode === "ftl" ? Math.min(1, progress * 6, (1 - progress) * 6) : 0;
  frame.warp = mode === "warpOut" ? Math.min(1, progress * 2.5) : mode === "warpIn" ? Math.min(1, (1 - progress) * 2) : 0;
  // Covers the switch from one system to the other.
  frame.flash =
    mode === "warpOut" ? Math.max(0, progress - 0.85) / 0.15 : mode === "warpIn" ? Math.max(0, 1 - progress / 0.18) : 0;

  frame.indoors = findSystem(systemId)!.places.some(
    (place) => place.kind === "station" && distance(place.position, frame.own.position) < BAY.front,
  );
  if (useSystemId.getState() !== systemId) useSystemId.setState(systemId, true);
}

export function headingOf(sample: FlightSample): Vec3 {
  return sample === frame.own && frame.helmHeading ? frame.helmHeading : sample.heading;
}

