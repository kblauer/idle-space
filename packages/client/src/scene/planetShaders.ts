import type { PlanetType } from "@idle/shared";

/** All of it depends on the uniform `seed`, so that planets of one type differ. */
const NOISE = /* glsl */ `
uniform float seed;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.13));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 p) {
  p += seed;
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float sum = 0.0;
  float size = 0.5;
  for (int i = 0; i < 7; i++) {
    sum += noise(p) * size;
    p = p * 2.03 + 11.7;
    size *= 0.5;
  }
  return sum;
}
/** Bright lines where the noise crosses its middle. */
float ridges(vec3 p) {
  float sum = 0.0;
  float size = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += (1.0 - abs(noise(p) * 2.0 - 1.0)) * size;
    p = p * 2.1 + 7.3;
    size *= 0.5;
  }
  return sum;
}
/** Negative in the pits, positive on their rims. */
float craters(vec3 p) {
  p += seed;
  vec3 cell = floor(p);
  float height = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 c = cell + vec3(x, y, z);
    vec3 center = c + 0.2 + 0.6 * vec3(hash(c), hash(c + 31.0), hash(c + 67.0));
    float d = length(p - center) / (0.18 + 0.3 * hash(c + 5.0));
    height += smoothstep(1.25, 1.0, d) * (smoothstep(0.55, 1.0, d) * 1.4 - 1.0);
  }
  return height;
}`;

/** Each sets `color` and `height` (0 to 1) for a point p on the unit sphere. */
const SURFACES: Record<PlanetType, string> = {
  terran: /* glsl */ `
    float h = fbm(p * 1.7 + 0.6 * fbm(p * 2.3)) + 0.12 * (fbm(p * 9.0) - 0.5);
    float cold = abs(p.y) + 0.25 * (fbm(p * 5.0) - 0.5);
    vec3 sea = mix(vec3(0.012, 0.05, 0.14), vec3(0.03, 0.21, 0.3), smoothstep(0.35, 0.52, h));
    vec3 land = mix(vec3(0.42, 0.36, 0.2), vec3(0.09, 0.2, 0.06), smoothstep(0.52, 0.55, h + 0.06 * (noise(p * 14.0) - 0.5)));
    land = mix(land, vec3(0.5, 0.4, 0.23), smoothstep(0.5, 0.7, fbm(p * 3.0 + 9.0)) * smoothstep(0.65, 0.2, abs(p.y)));
    land = mix(land, vec3(0.25, 0.21, 0.17), smoothstep(0.6, 0.68, h));
    color = mix(sea, land, smoothstep(0.516, 0.524, h));
    color = mix(color, vec3(0.85, 0.9, 0.95), max(smoothstep(0.8, 0.86, cold), smoothstep(0.7, 0.75, h)));
    height = max(h, 0.52);`,
  lava: /* glsl */ `
    float crack = ridges(p * 2.6 + 0.8 * fbm(p * 3.0));
    float plates = fbm(p * 5.0);
    color = mix(vec3(0.05, 0.04, 0.04), vec3(0.2, 0.13, 0.1), plates);
    height = 1.0 - smoothstep(0.72, 0.9, crack) + 0.15 * (plates - 0.5);`,
  ice: /* glsl */ `
    float h = fbm(p * 2.2);
    float crack = smoothstep(0.76, 0.88, ridges(p * 3.5 + fbm(p * 4.0)));
    color = mix(vec3(0.42, 0.62, 0.75), vec3(0.85, 0.92, 0.96), smoothstep(0.35, 0.6, h));
    color = mix(color, vec3(0.14, 0.33, 0.47), crack);
    height = h - 0.2 * crack;`,
  desert: /* glsl */ `
    float h = fbm(p * 2.0 + 0.5 * fbm(p * 4.0));
    float layers = 0.5 + 0.5 * sin(h * 60.0 + p.y * 8.0);
    color = mix(vec3(0.36, 0.17, 0.07), vec3(0.72, 0.48, 0.25), smoothstep(0.3, 0.7, h));
    color *= 0.86 + 0.14 * layers;
    color = mix(color, vec3(0.8, 0.74, 0.65), smoothstep(0.96, 1.0, abs(p.y) + 0.1 * h));
    height = h + 0.07 * craters(p * 6.0);`,
  gas: /* glsl */ `
    float swirl = fbm(vec3(p.x * 3.0, p.y * 9.0, p.z * 3.0));
    float band = p.y * 13.0 + 1.9 * swirl + 0.5 * fbm(p * 14.0);
    float a = 0.5 + 0.5 * sin(band);
    float b = 0.5 + 0.5 * sin(band * 2.3 + 1.0);
    color = tint * mix(0.45, 1.05, a);
    color = mix(color, vec3(0.85, 0.8, 0.72), 0.45 * b);
    vec3 toStorm = (p - normalize(vec3(0.5, -0.36, 0.75))) * vec3(1.0, 2.0, 1.0);
    float storm = smoothstep(0.24, 0.1, length(toStorm) + 0.05 * swirl);
    color = mix(color, tint * vec3(0.8, 0.4, 0.3), storm);
    height = 0.5;`,
  barren: /* glsl */ `
    float h = fbm(p * 2.4);
    float pits = craters(p * 4.0) * 0.6 + craters(p * 9.0) * 0.35 + craters(p * 21.0) * 0.2;
    color = tint * mix(0.3, 0.75, smoothstep(0.3, 0.7, h)) * (1.0 + 0.3 * pits);
    height = h + 0.12 * pits;`,
};

const BAKE_HEAD = /* glsl */ `
varying vec2 vUv;
uniform vec3 tint;
${NOISE}
vec3 pointOnSphere() {
  // The same mapping as SphereGeometry.
  float phi = vUv.x * 6.283185307;
  float theta = (1.0 - vUv.y) * 3.141592654;
  return vec3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));
}`;

export const FULLSCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** All maps store square roots of colours, for precision in dark areas. This one has the height in a. */
export function surfaceShader(type: PlanetType): string {
  return /* glsl */ `${BAKE_HEAD}
void main() {
  vec3 p = pointOnSphere();
  vec3 color;
  float height;
  ${SURFACES[type]}
  gl_FragColor = vec4(sqrt(clamp(color, 0.0, 1.0)), clamp(height, 0.0, 1.0));
}`;
}

export const CLOUD_SHADER = /* glsl */ `${BAKE_HEAD}
void main() {
  vec3 p = pointOnSphere();
  float shape = fbm(p * vec3(2.2, 3.6, 2.2) + 0.9 * fbm(p * 3.1));
  float cover = smoothstep(0.48, 0.72, shape + 0.1 * (fbm(p * 12.0) - 0.5));
  gl_FragColor = vec4(cover, cover, cover, 1.0);
}`;

export const NEBULA_SHADER = /* glsl */ `${BAKE_HEAD}
void main() {
  vec3 p = pointOnSphere();
  // A band across the sky, like a galaxy seen from within.
  float band = exp(-pow(dot(p, normalize(vec3(0.35, 0.9, 0.25))) * 3.2, 2.0));
  float cloud = fbm(p * 2.5 + fbm(p * 4.0));
  float dust = smoothstep(0.45, 0.65, fbm(p * 5.0 + 40.0));
  vec3 color = mix(vec3(0.016, 0.024, 0.06), vec3(0.07, 0.045, 0.065), cloud) * band * (0.25 + cloud) * (1.0 - 0.7 * dust);
  color += tint * 0.008 * smoothstep(0.5, 0.8, fbm(p * 1.7 + 80.0));
  gl_FragColor = vec4(sqrt(color), 1.0);
}`;

export const NEBULA_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D map;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  vec3 texel = texture2D(map, vUv).rgb;
  gl_FragColor = vec4(texel * texel, 1.0);
  #include <colorspace_fragment>
}`;

/** World space is relative to the player's ship, so the camera is always close to the origin. */
export const SPHERE_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vFromCamera;
void main() {
  vUv = uv;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vFromCamera = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;

export const PLANET_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D surface;
uniform sampler2D clouds;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 atmosphere;
uniform float relief;
uniform float water;
uniform float glow;
uniform float cloudiness;
uniform float cloudShift;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vFromCamera;

void main() {
  #include <logdepthbuf_fragment>
  vec4 texel = texture2D(surface, vUv);
  vec3 ground = texel.rgb * texel.rgb;
  vec3 up = normalize(vNormalW);
  vec3 view = normalize(vFromCamera);

  vec2 step = 1.0 / vec2(textureSize(surface, 0));
  float slopeU = texture2D(surface, vUv + vec2(step.x, 0.0)).a - texture2D(surface, vUv - vec2(step.x, 0.0)).a;
  float slopeV = texture2D(surface, vUv + vec2(0.0, step.y)).a - texture2D(surface, vUv - vec2(0.0, step.y)).a;
  vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), up) + vec3(1e-5, 0.0, 0.0));
  vec3 bumped = normalize(up - relief * (slopeU * east + slopeV * cross(up, east)));

  float sunHeight = dot(up, sunDirection);
  float day = smoothstep(-0.12, 0.2, sunHeight);
  float light = max(dot(bumped, sunDirection), 0.0) * day;

  vec3 color = ground * sunColor * (light * 2.6 + 0.012);
  float sea = water * (1.0 - smoothstep(0.52, 0.525, texel.a));
  float glint = pow(max(dot(reflect(view, up), sunDirection), 0.0), 60.0);
  color += sunColor * glint * sea * day * 0.9;
  color += vec3(1.0, 0.2, 0.02) * glow * pow(1.0 - smoothstep(0.0, 0.75, texel.a), 2.0) * 1.3;

  float cover = cloudiness * texture2D(clouds, vUv + vec2(cloudShift, 0.0)).r;
  color = mix(color, sunColor * (max(sunHeight, 0.0) * 2.3 * day + 0.01), cover);

  // Haze towards the edge, reddish where the sun is low.
  float edge = pow(1.0 - max(dot(up, -view), 0.0), 3.0);
  vec3 haze = mix(vec3(1.0, 0.45, 0.2) * length(atmosphere), atmosphere, smoothstep(-0.05, 0.35, sunHeight));
  color += haze * edge * smoothstep(-0.25, 0.3, sunHeight) * 1.1;

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * The glow around a planet. Thin on the day side, and bright all around the edge
 * when the sun is behind the planet: air scatters light mostly forward.
 */
export const ATMOSPHERE_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 atmosphere;
/** From the camera to the planet's centre, in planet radii. */
uniform vec3 center;
uniform float reach;
varying vec3 vFromCamera;

void main() {
  #include <logdepthbuf_fragment>
  vec3 view = normalize(vFromCamera);
  // The point on the line of sight that is closest to the planet.
  vec3 nearest = view * dot(view, center) - center;
  float height = clamp((length(nearest) - 1.0) / (reach - 1.0), 0.0, 1.0);
  vec3 up = normalize(nearest);

  float behind = max(dot(view, sunDirection), 0.0);
  float thin = exp(-height * 9.0);
  float wide = exp(-height * 3.5) * (1.0 - height);
  vec3 sunOnDisc = sunDirection - view * dot(view, sunDirection) + 1e-4;
  float towardsSun = 0.35 + 0.65 * smoothstep(-0.6, 0.9, dot(up, normalize(sunOnDisc)));

  vec3 color = atmosphere * thin * smoothstep(-0.3, 0.4, dot(up, sunDirection)) * 0.9;
  float shine = pow(behind, 6.0) * towardsSun;
  color += mix(atmosphere, sunColor, 0.3) * thin * shine * 5.0;
  color += mix(atmosphere, vec3(1.0, 0.5, 0.25), 0.35) * wide * shine * (0.6 + 5.0 * pow(towardsSun, 5.0));

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const STAR_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
uniform float time;
varying vec3 vNormalW;
varying vec3 vFromCamera;
${NOISE}
void main() {
  #include <logdepthbuf_fragment>
  float facing = max(dot(normalize(vNormalW), -normalize(vFromCamera)), 0.0);
  float grain = fbm(vNormalW * 9.0 + time * 0.05) * 0.7 + ridges(vNormalW * 22.0 - time * 0.08) * 0.5;
  vec3 surface = color * (0.7 + 1.5 * grain) * (0.45 + 0.9 * pow(facing, 0.6));
  gl_FragColor = vec4(surface * 0.95, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
