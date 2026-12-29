import {
  type Battle,
  battleAt,
  type BattleEvent,
  type BattleState,
  CHARGE_MS,
  createRandom,
  type Enemy,
  ENEMIES,
  isFighting,
  MODULES,
  sampleFlight,
  type WeaponId,
} from "@idle/shared";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  Color,
  ConeGeometry,
  type Group,
  Matrix4,
  type Mesh,
  MeshBasicMaterial,
  Quaternion,
  type ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import { orders } from "../../net/connection";
import type { Ship } from "../../net/store";
import { frame } from "../frame";
import { DESIGNS, placeOf } from "../ships/shipModel";
import { materialsOf } from "../surfaces";
import { EMBER, ENEMY_DESIGNS, enemyModel } from "./enemyModels";
import { enemyOffset, isShown, SHOT_MS } from "./maneuvers";
import { Beams, Glows } from "./sprites";

/** Battles are not drawn from further away, like ships. */
const MAX_DISTANCE = 60_000;
const ORIGIN = new Vector3();
const UP = new Vector3(0, 1, 0);
const EXPLOSION_MS = 1_500;

/** What a weapon looks like when it fires. `beam` is there at once and fades, all others fly. */
const SHOTS: Readonly<Record<WeaponId, { color: string; width: number; length: number; beam?: boolean }>> = {
  guns: { color: "#ffd27a", width: 0.35, length: 22 },
  autocannon: { color: "#ff9a4a", width: 0.45, length: 30 },
  railgun: { color: "#a9d8ff", width: 0.8, length: 0, beam: true },
  plasmaLance: { color: "#ff5fae", width: 1.7, length: 34 },
};
const BEAM_MS = 380;
const HEAVY_MS = 700;

// Reused in every frame.
const from = new Vector3();
const to = new Vector3();
const head = new Vector3();
const tail = new Vector3();
const drift = new Vector3();
const next = new Vector3();
const facing = new Quaternion();
const matrix = new Matrix4();

const FLAME = new ConeGeometry(0.5, 1, 8, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
const FLAME_MATERIAL = new MeshBasicMaterial({
  color: EMBER,
  transparent: true,
  opacity: 0.7,
  blending: AdditiveBlending,
  depthWrite: false,
  toneMapped: false,
});
const LIGHT_MATERIAL = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });

/** The enemies of a ship, and everything that is fired. */
export function BattleMesh({ ship, battle, own }: { ship: Ship; battle: Battle; own: boolean }) {
  const group = useRef<Group>(null);
  const enemies = useMemo(() => battle.waves.flat().map((type, id) => ({ type, id })), [battle.waves]);

  // Follows the ship, so that everything inside is relative to it.
  useFrame(() => {
    if (!group.current) return;
    const { systemId, position } = sampleFlight(ship.flight, frame.now);
    const origin = frame.own.position;
    group.current.position.set(position.x - origin.x, position.y - origin.y, position.z - origin.z);
    group.current.visible =
      frame.now >= battle.startAt && systemId === frame.own.systemId && group.current.position.length() < MAX_DISTANCE;
  }, -1);

  return (
    <group ref={group} visible={false}>
      {enemies.map(({ type, id }) => (
        <EnemyMesh key={id} id={id} type={type} ship={ship} battle={battle} own={own} />
      ))}
      <Effects ship={ship} battle={battle} />
    </group>
  );
}

interface EnemyMeshProps {
  id: number;
  type: Enemy["type"];
  ship: Ship;
  battle: Battle;
  own: boolean;
}

function EnemyMesh({ id, type, ship, battle, own }: EnemyMeshProps) {
  const group = useRef<Group>(null);
  const { engines, length } = ENEMY_DESIGNS[type];
  const { body, lights } = enemyModel(type);

  useFrame(() => {
    if (!group.current) return;
    const { now } = frame;
    const enemy = now >= battle.startAt ? battleAt(battle, now).enemies[id] : undefined;
    const shown = !!enemy && isShown(enemy, battle, now);
    group.current.visible = shown;
    if (!shown) return;
    enemyOffset(enemy, ship, battle, now, group.current.position);
    enemyOffset(enemy, ship, battle, now + 200, next).sub(group.current.position);
    // Small ones look where they fly, and large ones at the ship.
    const agile = ENEMIES[type].size === "small" ? 0.6 : 0.15;
    drift.copy(group.current.position).normalize().negate().lerp(next.normalize(), agile);
    facing.setFromRotationMatrix(matrix.lookAt(drift, ORIGIN, UP));
    group.current.quaternion.copy(facing);
    // Stunned ones tumble.
    if (now < enemy.stunnedUntil) group.current.rotateZ(Math.sin(now / 90 + id) * 0.25);
  });

  return (
    <group
      ref={group}
      visible={false}
      onClick={(event) => {
        if (!own || event.delta > 5) return;
        event.stopPropagation();
        orders.battle({ kind: "focus", enemy: id });
      }}
    >
      <mesh geometry={body.geometry} material={materialsOf(body.finishes)} />
      <mesh geometry={lights.geometry} material={LIGHT_MATERIAL} />
      {engines.map(({ at, width }) => (
        <mesh key={at.join()} geometry={FLAME} material={FLAME_MATERIAL} position={[...at]} scale={[width, width, width * 2 + length * 0.08]} />
      ))}
    </group>
  );
}

/** Where the weapons of a ship are, relative to its middle and with its nose towards +z. The last one is for its own guns. */
function muzzlesOf(ship: Ship): Vector3[] {
  const { square, mountScale } = DESIGNS[ship.model];
  const weapons = ship.mounts.filter(({ module }) => MODULES[module].effects.firepower);
  const muzzles = weapons.map((weapon) => {
    const { at } = placeOf(ship.model, weapon, ship.mounts);
    return new Vector3(at[0], at[1], at[2] + 5 * mountScale);
  });
  return [...muzzles, new Vector3(0, 0, square.front)];
}

/** Everything that glows: shots, hits, explosions and the shield. */
function Effects({ ship, battle }: { ship: Ship; battle: Battle }) {
  const beams = useMemo(() => new Beams(160), []);
  const glows = useMemo(() => new Glows(220), []);
  const rings = useMemo(() => new Glows(24, true), []);
  useEffect(() => () => [beams, glows, rings].forEach((batch) => batch.release()), [beams, glows, rings]);
  const muzzles = useMemo(() => muzzlesOf(ship), [ship]);

  useFrame(({ camera }) => {
    const batches = [beams, glows, rings];
    for (const batch of batches) batch.begin();
    const { now } = frame;
    if (now >= battle.startAt) {
      const state = battleAt(battle, now);
      const { heading } = sampleFlight(ship.flight, now);
      facing.setFromRotationMatrix(matrix.lookAt(next.set(heading.x, heading.y, heading.z), ORIGIN, UP));
      const context = { ship, battle, state, muzzles, beams, glows, rings, camera: camera.quaternion };
      for (const event of state.events) drawEvent(event, context);
      for (const enemy of state.enemies) drawEnemy(enemy, context);
    }
    for (const batch of batches) batch.end();
  });

  return (
    <>
      <primitive object={beams} />
      <primitive object={glows} />
      <primitive object={rings} />
      <Shield ship={ship} battle={battle} />
    </>
  );
}

interface Context {
  ship: Ship;
  battle: Battle;
  state: BattleState;
  muzzles: readonly Vector3[];
  beams: Beams;
  glows: Glows;
  rings: Glows;
  camera: Quaternion;
}

/** A shot on its way, from `from` to `to`. */
function drawBolt({ beams }: Context, progress: number, color: string, width: number, length: number): void {
  const total = from.distanceTo(to);
  head.lerpVectors(from, to, progress);
  tail.lerpVectors(from, to, Math.max(0, progress - length / total));
  beams.draw(tail, head, width, color, 1);
}

function drawEvent(event: BattleEvent, context: Context): void {
  const { ship, battle, state, muzzles, beams, glows, rings, camera } = context;
  const { now } = frame;
  const age = now - event.at;
  const { view } = DESIGNS[ship.model];
  if (event.kind === "pulse") {
    const t = age / 900;
    if (t < 1) rings.draw(ORIGIN, 60 + 900 * t ** 0.6, "#7fe9ff", (1 - t) * 0.9, camera);
    return;
  }
  const enemy = state.enemies[event.enemy]!;
  const { length, muzzle } = ENEMY_DESIGNS[enemy.type];

  if (event.kind === "shot") {
    const { color, width, beam, length: tracer } = SHOTS[event.weapon];
    if (age > Math.max(BEAM_MS, SHOT_MS + 200)) return;
    from.copy(muzzles.at(event.mount)!).applyQuaternion(facing);
    enemyOffset(enemy, ship, battle, Math.min(now, event.at + SHOT_MS), to);
    // Not always in the middle, and next to it for those that miss.
    const random = createRandom(event.at + event.mount * 31);
    const scatter = event.hit ? length * 0.25 : length * 0.8 + 25;
    drift.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(scatter);
    to.add(drift);
    if (!event.hit) to.multiplyScalar(1.6);
    const size = width * (0.6 + 0.4 * view);
    if (beam) {
      if (age < BEAM_MS) beams.draw(from, to, size * (1 - age / BEAM_MS), color, 1 - age / BEAM_MS);
    } else if (age < SHOT_MS) drawBolt(context, age / SHOT_MS, color, size, tracer);
    if (age < 90) glows.draw(from, size * 7, color, 1 - age / 90, camera);
    const sparks = (age - (beam ? 0 : SHOT_MS)) / 200;
    if (event.hit && sparks >= 0 && sparks < 1) glows.draw(to, size * (9 + 12 * sparks), color, 1 - sparks, camera);
    return;
  }

  enemyOffset(enemy, ship, battle, event.heavy ? now : Math.min(now, event.at + 50), from);
  muzzleOf(from, muzzle);
  if (event.heavy) {
    const light = 1 - age / HEAVY_MS;
    if (light <= 0) return;
    const width = (1.2 + length * 0.022) * light;
    beams.draw(from, ORIGIN, width, "#ffd0b0", light);
    beams.draw(from, ORIGIN, width * 2.6, "#ff2a1a", light * 0.6);
    glows.draw(from, length * 0.35 * light, "#ff5a2a", light, camera);
    glows.draw(ORIGIN, 34 * view * light, "#ff6a3a", light * 0.8, camera);
    return;
  }
  const random = createRandom(event.at + event.enemy * 17);
  to.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar((event.hit ? 14 : 90) * view);
  if (age < SHOT_MS) drawBolt(context, age / SHOT_MS, "#ff3d2e", 0.4 + length * 0.006, 24 + length * 0.1);
  const sparks = (age - SHOT_MS) / 220;
  if (event.hit && sparks >= 0 && sparks < 1) {
    glows.draw(to, (5 + length * 0.05) * (1 + sparks), event.shielded ? "#6fd8ff" : "#ff8a3a", 1 - sparks, camera);
  }
}

/** Moves a position to the muzzle of an enemy there, which points at the ship. */
function muzzleOf(position: Vector3, muzzle: readonly [number, number, number]): void {
  position.addScaledVector(drift.copy(position).normalize(), -muzzle[2]);
}

function drawEnemy(enemy: Enemy, { ship, battle, beams, glows, rings, camera }: Context): void {
  const { now } = frame;
  const { length, muzzle } = ENEMY_DESIGNS[enemy.type];
  const { chargedAt, destroyedAt } = enemy;
  if (chargedAt !== null && now < chargedAt) {
    const charge = 1 - (chargedAt - now) / CHARGE_MS;
    muzzleOf(enemyOffset(enemy, ship, battle, now, from), muzzle);
    const flicker = 0.85 + 0.15 * Math.sin(now / 35);
    glows.draw(from, (6 + length * 0.3) * charge * flicker, "#ff4a22", 0.4 + 0.6 * charge, camera);
    glows.draw(from, (2 + length * 0.1) * charge, "#ffe0c0", charge, camera);
    // Rings that close in on the muzzle, and a line that shows who is meant.
    const closing = ((now / 700) % 1) ** 0.7;
    rings.draw(from, (12 + length * 0.55) * (1 - closing), "#ff4a22", closing * 0.6, camera);
    beams.draw(from, ORIGIN, 0.25 + length * 0.001, "#ff2a1a", 0.15 + 0.5 * charge * flicker);
  }
  const age = destroyedAt === null ? -1 : now - destroyedAt - SHOT_MS;
  const duration = EXPLOSION_MS * (0.6 + length / 170);
  if (destroyedAt === null || age < 0 || age > duration) return;

  // It keeps the place that it had, seen from the ship.
  enemyOffset(enemy, ship, battle, destroyedAt + SHOT_MS, from);
  const t = age / duration;
  const reach = 8 + length * 0.75;
  const flash = 1 - age / 220;
  if (flash > 0) glows.draw(from, reach * 1.7, "#fff0d8", flash, camera);
  glows.draw(from, reach * (0.5 + 0.7 * t), "#ff7a2e", (1 - t) ** 2, camera);
  rings.draw(from, reach * 2 * t ** 0.5, "#ffb27a", (1 - t) ** 2 * 0.35, camera);
  const random = createRandom(enemy.id + 5);
  for (let i = 0; i < 9; i++) {
    to.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
    const speed = reach * (0.8 + 1.6 * random());
    glows.draw(to.multiplyScalar(speed * t ** 0.7).add(from), (1.5 + length * 0.05) * (1 - t), "#ff9a4a", 1 - t, camera);
  }
  if (length < 100) return;
  // Large ones break up in several explosions.
  for (let i = 0; i < 6; i++) {
    const start = random() * 0.6;
    to.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(length * 0.7).add(from);
    const own = (t - start) / 0.3;
    if (own > 0 && own < 1) glows.draw(to, length * 0.3 * (0.4 + own), "#ff8a3a", (1 - own) ** 2, camera);
  }
}

const BUBBLE = new SphereGeometry(1, 32, 20);

/** A bubble that lights up where its edge is seen. */
function createShield() {
  return {
    uniforms: { color: { value: new Color("#5fd0ff") }, light: { value: 0 } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vNormalView;
      varying vec3 vToCamera;
      void main() {
        vNormalView = normalMatrix * normal;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vToCamera = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 color;
      uniform float light;
      varying vec3 vNormalView;
      varying vec3 vToCamera;
      void main() {
        #include <logdepthbuf_fragment>
        float edge = 1.0 - abs(dot(normalize(vNormalView), normalize(vToCamera)));
        gl_FragColor = vec4(color * (pow(edge, 3.0) + 0.04) * light, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  };
}

/** Shows for a moment when the shield is hit, and as long as the ship braces. */
function Shield({ ship, battle }: { ship: Ship; battle: Battle }) {
  const mesh = useRef<Mesh>(null);
  const material = useRef<ShaderMaterial>(null);
  const args = useMemo(() => createShield(), []);

  useFrame(() => {
    if (!mesh.current || !material.current) return;
    const { now } = frame;
    const { color, light } = material.current.uniforms;
    let power = 0;
    if (isFighting(battle, now)) {
      const state = battleAt(battle, now);
      const braced = now < state.activeUntil.brace;
      (color!.value as Color).set(braced ? "#ffc04a" : "#5fd0ff");
      if (braced) power = 0.9;
      for (const event of state.events) {
        if (event.kind !== "attack" || !event.hit || !event.shielded) continue;
        const age = now - event.at - (event.heavy ? 0 : SHOT_MS);
        const duration = event.heavy ? 800 : 300;
        if (age >= 0 && age < duration) power = Math.max(power, (event.heavy ? 1.3 : 0.35) * (1 - age / duration));
      }
    }
    mesh.current.visible = power > 0.01;
    light!.value = power;
  });

  const { front } = DESIGNS[ship.model].square;
  return (
    <mesh ref={mesh} visible={false} geometry={BUBBLE} scale={front * 1.25} raycast={() => {}}>
      <shaderMaterial ref={material} args={[args]} />
    </mesh>
  );
}
