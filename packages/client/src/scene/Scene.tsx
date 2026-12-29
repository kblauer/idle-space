import { add, deployedMiners, findSystem, isEclipsed, isIndoors, normalize, scale, type StarSystem } from "@idle/shared";
import { Canvas, useFrame } from "@react-three/fiber";
import { useRef, useState } from "react";
import { type DirectionalLight, MathUtils } from "three";
import { useGame } from "../net/store";
import { select } from "../ui/state";
import { AdaptiveResolution, START_RESOLUTION } from "./AdaptiveResolution";
import { AsteroidsMesh } from "./AsteroidsMesh";
import { BattleMesh } from "./battle/BattleMesh";
import { ChaseCamera } from "./ChaseCamera";
import { SOFTWARE_RENDERING } from "./device";
import { DriveEffect } from "./DriveEffect";
import { frame, updateFrame, useSystemId } from "./frame";
import { updateMarkers } from "./markers";
import { PlanetMesh } from "./PlanetMesh";
import { ShipMesh } from "./ShipMesh";
import { MinerMesh } from "./MinerMesh";
import { MiningBeam } from "./MiningBeam";
import { Dust, Sky } from "./Sky";
import { StarMesh } from "./StarMesh";
import { StationLight, StationMesh } from "./StationMesh";

export function Scene() {
  const system = findSystem(useSystemId())!;
  const ships = useGame((state) => state.ships);
  const playerId = useGame((state) => state.playerId);
  const assets = useGame((state) => state.assets);
  const [resolution, setResolution] = useState(START_RESOLUTION);

  return (
    <Canvas
      dpr={resolution}
      // One picture contains gun barrels and stars, at their real distances.
      gl={{ logarithmicDepthBuffer: true, antialias: !SOFTWARE_RENDERING }}
      camera={{ near: 1, far: 1e15 }}
      onPointerMissed={() => select(null)}
    >
      <FrameUpdates />
      <AdaptiveResolution resolution={resolution} onChange={setResolution} />
      <ChaseCamera />
      <color attach="background" args={["#020308"]} />
      <Sky systemId={system.id} tint={system.star.color} />
      <Dust />
      <Sunlight system={system} />
      <StationLight system={system} />
      <Places system={system} />
      {Object.values(ships).map((ship) => (
        <ShipMesh key={ship.id} ship={ship} own={ship.id === playerId} />
      ))}
      {Object.values(ships).map((ship) => ship.mining && <MiningBeam key={ship.id} ship={ship} job={ship.mining} />)}
      {Object.values(ships).map(
        (ship) =>
          ship.battle && (
            <BattleMesh
              key={`${ship.id} ${ship.battle.contractId} ${ship.battle.startAt}`}
              ship={ship}
              battle={ship.battle}
              own={ship.id === playerId}
            />
          ),
      )}
      {deployedMiners(assets).map((deployed) => (
        // Ids are only unique at each station.
        <MinerMesh key={`${deployed.id}:${deployed.rockId}:${deployed.launchAt}`} deployed={deployed} />
      ))}
      <DriveEffect />
    </Canvas>
  );
}

function Places({ system }: { system: StarSystem }) {
  return system.places.map((place) => {
    switch (place.kind) {
      case "star":
        return <StarMesh key={place.id} star={place} />;
      case "planet":
        return <PlanetMesh key={place.id} planet={place} sunColor={system.star.color} />;
      case "station":
        return <StationMesh key={place.id} station={place} />;
      case "asteroids":
        return <AsteroidsMesh key={place.id} field={place} />;
    }
  });
}

/** Negative priorities run first: the frame, then the camera, then everything that depends on them. */
function FrameUpdates() {
  useFrame(updateFrame, -2);
  useFrame(({ camera, size }) => updateMarkers(camera, size.width, size.height));
  return null;
}

/** Lights ships, stations and asteroids. Planets are too far apart to share one direction. */
function Sunlight({ system }: { system: StarSystem }) {
  const light = useRef<DirectionalLight>(null);
  useFrame(({ camera }, delta) => {
    if (!light.current) return;
    const { x, y, z } = normalize(scale(frame.own.position, -1));
    light.current.position.set(x, y, z);
    // Walls cast no shadows, but only a little sunlight comes in through the entrance.
    const eye = add(frame.own.position, camera.position);
    const indoors = system.places.some((place) => place.kind === "station" && isIndoors(place, eye));
    const intensity = isEclipsed(system, frame.own.position) ? 0.12 : indoors ? 0.5 : 3.2;
    light.current.intensity = MathUtils.damp(light.current.intensity, intensity, 3, delta);
  });
  return (
    <>
      <directionalLight ref={light} color={system.star.color} />
      {/* Keeps the side facing away from the sun readable. */}
      <hemisphereLight args={["#9fb4dc", "#4a4652", 1.7]} />
    </>
  );
}
