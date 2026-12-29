import { centreOf, distance, fromStation, type StarSystem, type Station } from "@idle/shared";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, DoubleSide, type Group, type PointLight } from "three";
import { At } from "./At";
import { frame } from "./frame";
import { buildBlocks } from "./geometry";
import { prepare } from "./prepare";
import { selectable } from "./select";
import { STATION_TILE, stationBlocks } from "./stationModel";
import { materialsOf } from "./surfaces";

/** In radii. From here a station is less than two pixels wide. */
const MAX_DISTANCE = 1_600;

export function StationMesh({ station }: { station: Station }) {
  const { gl, camera, scene } = useThree();
  const group = useRef<Group>(null);
  const ready = useRef(false);
  const { hull, lights } = useMemo(() => {
    const blocks = stationBlocks(station.layout);
    return { hull: buildBlocks(blocks.hull, STATION_TILE), lights: buildBlocks(blocks.lights, STATION_TILE) };
  }, [station]);
  useEffect(
    () => () => {
      hull.geometry.dispose();
      lights.geometry.dispose();
    },
    [hull, lights],
  );
  useEffect(() => {
    let mounted = true;
    void prepare(gl, group.current!, camera, scene).then(() => {
      if (mounted) ready.current = true;
    });
    return () => {
      mounted = false;
      ready.current = false;
    };
  }, [gl, camera, scene, hull]);
  useFrame(() => {
    if (!group.current) return;
    group.current.visible = ready.current && distance(station.position, frame.own.position) < MAX_DISTANCE * station.radius;
  });

  const { entry } = station.layout;
  return (
    <At position={station.position}>
      <group ref={group} rotation={[0, station.facing, 0]} {...selectable({ kind: "place", id: station.id })}>
        <mesh geometry={hull.geometry} material={materialsOf(hull.finishes)} />
        <mesh geometry={lights.geometry}>
          <meshBasicMaterial vertexColors toneMapped={false} />
        </mesh>
        {/* The field that keeps the air in. Ships pass through. */}
        {entry && (
          <mesh position={[0, 0, entry.front]}>
            <planeGeometry args={[entry.halfWidth * 2, entry.halfHeight * 2]} />
            <meshBasicMaterial
              color="#1f7fae"
              transparent
              opacity={0.16}
              blending={AdditiveBlending}
              side={DoubleSide}
              depthWrite={false}
            />
          </mesh>
        )}
      </group>
    </At>
  );
}

/**
 * Lights the berths of the nearest station. There is always exactly one, because all materials are compiled again when
 * the number of lights changes.
 */
export function StationLight({ system }: { system: StarSystem }) {
  const light = useRef<PointLight>(null);
  useFrame(() => {
    const origin = frame.own.position;
    let nearest: Station | undefined;
    for (const place of system.places) {
      if (place.kind !== "station") continue;
      if (!nearest || distance(place.position, origin) < distance(nearest.position, origin)) nearest = place;
    }
    if (!light.current) return;
    light.current.intensity = 0;
    if (!nearest) return;
    const { room, entry } = nearest.layout;
    const centre = centreOf(room);
    const height = room.max.y - room.min.y;
    // Under the ceiling, or not too far above the platforms.
    const { x, y, z } = fromStation(nearest, { ...centre, y: room.min.y + height * (entry ? 0.8 : 0.4) });
    light.current.position.set(x - origin.x, y - origin.y, z - origin.z);
    const reach = room.max.z - room.min.z;
    light.current.distance = reach * 1.6;
    // Halls of any size are equally bright.
    light.current.intensity = (entry ? 3 : 0.8) * (reach / 2) ** light.current.decay;
  });
  return <pointLight ref={light} color="#dbe9ff" decay={0.4} />;
}
