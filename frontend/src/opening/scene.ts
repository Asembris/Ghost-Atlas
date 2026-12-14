// Lazily loaded. Three.js stays out of the core bundle and is never needed for the evidence.
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  LineSegments,
  Mesh,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  WebGLRenderer,
} from "three";
import type { Geometry } from "../map/geometry";

export type Beat = 0 | 1 | 2 | 3;
export type Options = {
  /** Screen rectangle of the page's world map, where the unrolled atlas should land. */
  target: () => DOMRect | null;
  beat: (beat: Beat) => void;
  end: () => void;
};

const TAU = Math.PI * 2;
const W = TAU; // Equal-scale unroll: one radian of longitude is one world unit.
const FOV = 34;
const NORTH_AMERICA = 4; // Index in map/geometry regions.

// Keyframes in seconds. Illustrative choreography only, never measured timing.
const T = {
  intro: [0.1, 1.5],
  turn: [0.5, 3.0],
  glow: [1.9, 2.8],
  vanish: [3.2, 4.6],
  morph: [5.0, 7.1],
  restore: [6.0, 7.2],
  end: 7.45,
} as const;

const smooth = (t: number, [a, b]: readonly [number, number]) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const rotate = /* glsl */ `
  vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
  vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
  vec3 place(vec3 sphere, vec3 plane, float stagger) {
    float m = clamp(uMorph * 1.25 - stagger * 0.25, 0.0, 1.0);
    m = m * m * (3.0 - 2.0 * m);
    return mix(rotX(rotY(sphere, uSpin), uTilt), plane, m);
  }
`;

const pointVertex = /* glsl */ `
  attribute vec3 aPlane;
  attribute float aKind;
  attribute float aSeed;
  uniform float uMorph, uSpin, uTilt, uIntro, uGlow, uVanish, uRestore, uScale, uFlat, uTime;
  varying vec3 vColor;
  varying float vGhost;
  varying float vAlpha;
  ${rotate}
  void main() {
    // Unroll from the centre outward, like a sheet laid flat on the table.
    vec3 p = place(position, aPlane, abs(aPlane.x) / 3.1416);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float gone = aKind * smoothstep(aSeed * 0.7, aSeed * 0.7 + 0.3, uVanish) * (1.0 - uRestore);
    vec3 amber = vec3(1.0, 0.66, 0.26);
    vec3 sodium = vec3(1.0, 0.74, 0.32);
    vec3 silver = vec3(0.50, 0.60, 0.72);
    vec3 ghost = vec3(0.56, 0.89, 0.95);
    vec3 lit = mix(amber * 0.72, silver, uRestore * (1.0 - aKind));
    lit = mix(lit, sodium * 1.15, aKind * max(uGlow, uRestore));
    vColor = mix(lit, ghost, gone);
    vGhost = gone;
    float twinkle = 0.86 + 0.14 * sin(uTime * 2.3 + aSeed * 61.0);
    vAlpha = uIntro * mix(twinkle * 0.62, 0.15, gone) * mix(1.0, 0.42 + 0.3 * aKind, uMorph);
    float size = 1.5 + aKind * (uGlow * (1.0 - uRestore)) * 0.9;
    size *= mix(1.0, 1.9, gone);
    gl_PointSize = size * mix(uScale / -mv.z, uFlat, uMorph);
  }
`;
const pointFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vGhost;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord * 2.0 - 1.0);
    if (d > 1.0) discard;
    float disc = 1.0 - smoothstep(0.2, 1.0, d);
    float ring = 1.0 - smoothstep(0.02, 0.22, abs(d - 0.72));
    gl_FragColor = vec4(vColor, mix(disc, ring, vGhost) * vAlpha);
  }
`;
const lineVertex = /* glsl */ `
  attribute vec3 aPlane;
  uniform float uMorph, uSpin, uTilt;
  varying float vDepth;
  ${rotate}
  void main() {
    vec3 p = place(position, aPlane, abs(aPlane.x) / 3.1416);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // Fade the far side of the globe; the flat atlas is fully visible.
    vDepth = mix(clamp(p.z * 0.9 + 0.35, 0.0, 1.0), 1.0, uMorph);
    gl_Position = projectionMatrix * mv;
  }
`;
const lineFragment = /* glsl */ `
  uniform float uOpacity;
  varying float vDepth;
  void main() { gl_FragColor = vec4(0.55, 0.66, 0.8, uOpacity * vDepth); }
`;
const glowVertex = /* glsl */ `
  varying vec3 vNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const atmosphereFragment = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vNormal;
  void main() {
    // A thin limb of scattered light hugging the silhouette.
    // Back faces of a larger shell: brightest at the limb, fading into space.
    float f = pow(max(0.0, -dot(vNormal, vec3(0.0, 0.0, 1.0))), 1.6);
    gl_FragColor = vec4(vec3(0.22, 0.4, 0.85) * f * 0.85 * uOpacity, 1.0);
  }
`;
const bodyFragment = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vNormal;
  void main() {
    float rim = pow(1.0 - max(0.0, dot(vNormal, vec3(0.0, 0.0, 1.0))), 3.0);
    vec3 night = vec3(0.012, 0.018, 0.03);
    gl_FragColor = vec4(night + vec3(0.12, 0.2, 0.36) * rim * 0.55 * uOpacity, 1.0);
  }
`;

function sphere(x: number, y: number, out: Float32Array, i: number) {
  const lon = (x - 0.5) * TAU,
    lat = (0.5 - y) * Math.PI;
  out[i] = Math.cos(lat) * Math.sin(lon);
  out[i + 1] = Math.sin(lat);
  out[i + 2] = Math.cos(lat) * Math.cos(lon);
}
function plane(x: number, y: number, out: Float32Array, i: number) {
  out[i] = (x - 0.5) * W;
  out[i + 1] = (0.5 - y) * (W / 2);
  out[i + 2] = 1;
}
// Deterministic per-record stagger for the animation. Never moves a record.
const seed = (i: number) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

function airports(geo: Geometry) {
  let count = 0;
  for (const flag of geo.flags) if (flag & 8) count++;
  const pos = new Float32Array(count * 3),
    flat = new Float32Array(count * 3),
    kind = new Float32Array(count),
    seeds = new Float32Array(count);
  let j = 0;
  for (let i = 0; i < geo.flags.length; i++) {
    const flag = geo.flags[i] ?? 0;
    // T1 scope: small, medium and large airports, in CSV order.
    if (!(flag & 8)) continue;
    const x = geo.x[i] ?? 0,
      y = geo.y[i] ?? 0;
    sphere(x, y, pos, j * 3);
    plane(x, y, flat, j * 3);
    kind[j] = (flag & 7) === NORTH_AMERICA ? 1 : 0;
    seeds[j] = seed(i) * 0.55 + x * 0.45; // A west-to-east sweep with grain.
    j++;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("aPlane", new BufferAttribute(flat, 3));
  g.setAttribute("aKind", new BufferAttribute(kind, 1));
  g.setAttribute("aSeed", new BufferAttribute(seeds, 1));
  return g;
}

function graticule() {
  const pos: number[] = [],
    flat: number[] = [];
  const push = (x: number, y: number) => {
    const a = new Float32Array(3),
      b = new Float32Array(3);
    sphere(x, y, a, 0);
    plane(x, y, b, 0);
    pos.push(...a);
    flat.push(...b);
  };
  const steps = 96;
  for (let lon = -150; lon <= 180; lon += 30) {
    const x = (lon + 180) / 360;
    for (let s = 0; s < steps; s++) {
      push(x, s / steps);
      push(x, (s + 1) / steps);
    }
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = (90 - lat) / 180;
    for (let s = 0; s < steps * 2; s++) {
      push(s / (steps * 2), y);
      push((s + 1) / (steps * 2), y);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("aPlane", new BufferAttribute(new Float32Array(flat), 3));
  return g;
}

export function createOpening(canvas: HTMLCanvasElement, geo: Geometry, options: Options) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(new Color("#06080c"), 1);
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);

  const shared = {
    uMorph: { value: 0 },
    uSpin: { value: 0 },
    uTilt: { value: 0 },
  };
  const u = {
    uIntro: { value: 0 },
    uGlow: { value: 0 },
    uVanish: { value: 0 },
    uRestore: { value: 0 },
    uScale: { value: 1 },
    uFlat: { value: 1 },
    uTime: { value: 0 },
  };
  const lineOpacity = { value: 0 },
    bodyOpacity = { value: 0 },
    airOpacity = { value: 0 };
  const pointMaterial = new ShaderMaterial({
    vertexShader: pointVertex,
    fragmentShader: pointFragment,
    uniforms: { ...shared, ...u },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const lineMaterial = new ShaderMaterial({
    vertexShader: lineVertex,
    fragmentShader: lineFragment,
    uniforms: { ...shared, uOpacity: lineOpacity },
    transparent: true,
    depthWrite: false,
  });
  const bodyMaterial = new ShaderMaterial({
    vertexShader: glowVertex,
    fragmentShader: bodyFragment,
    uniforms: { uOpacity: bodyOpacity },
  });
  const airMaterial = new ShaderMaterial({
    vertexShader: glowVertex,
    fragmentShader: atmosphereFragment,
    uniforms: { uOpacity: airOpacity },
    side: BackSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

  const pointGeometry = airports(geo);
  const lineGeometry = graticule();
  const bodyGeometry = new SphereGeometry(0.992, 96, 48);
  const airGeometry = new SphereGeometry(1.14, 96, 48);
  const body = new Mesh(bodyGeometry, bodyMaterial);
  const air = new Mesh(airGeometry, airMaterial);
  const points = new Points(pointGeometry, pointMaterial);
  const lines = new LineSegments(lineGeometry, lineMaterial);
  body.renderOrder = 0;
  lines.renderOrder = 1;
  points.renderOrder = 2;
  air.renderOrder = 3;
  scene.add(body, lines, points, air);

  let landing: { x: number; y: number; z: number } | null = null;
  let width = 0,
    height = 0;
  function resize() {
    landing = null;
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    // Keep the globe inside narrow portrait screens.
    camera.fov = camera.aspect < 0.8 ? FOV / Math.max(0.55, camera.aspect * 1.15) : FOV;
    camera.updateProjectionMatrix();
    const ratio = renderer.getPixelRatio();
    const tan = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((FOV * Math.PI) / 360);
    u.uScale.value = (ratio * height * 0.0052) / tan;
    u.uFlat.value = ratio * Math.max(1.1, Math.min(1.6, width / 900));
  }
  resize();
  window.addEventListener("resize", resize);

  // Camera end state: the flat atlas covers the page map exactly.
  function land() {
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    let rect = options.target();
    if (!rect || rect.width < 40 || rect.top > height * 0.92 || rect.bottom < height * 0.08) {
      const w = Math.min(width * 0.92, height * 1.5);
      rect = new DOMRect((width - w) / 2, (height - w / 2) / 2, w, w / 2);
    }
    const d = (W * height) / (2 * tan * rect.width);
    const perPixel = (2 * d * tan) / height;
    return {
      x: -(rect.left + rect.width / 2 - width / 2) * perPixel,
      y: (rect.top + rect.height / 2 - height / 2) * perPixel,
      z: 1 + d,
    };
  }

  const start = performance.now();
  let frame = 0;
  let last: Beat | -1 = -1;
  let ended = false;
  function render(now: number) {
    const t = (now - start) / 1000;
    const intro = smooth(t, T.intro),
      turn = smooth(t, T.turn),
      morph = smooth(t, T.morph);
    if (morph > 0 && !landing) landing = land();
    u.uTime.value = t;
    u.uIntro.value = intro;
    u.uGlow.value = smooth(t, T.glow);
    u.uVanish.value = smooth(t, T.vanish);
    u.uRestore.value = smooth(t, T.restore);
    // Open over Africa and Europe, turn to North America, then return to the atlas frame.
    const toward = mix(-0.35, (100 * Math.PI) / 180, turn);
    shared.uSpin.value = mix(toward, 0, smooth(t, [T.morph[0] - 0.3, T.morph[1] - 0.4]));
    shared.uTilt.value = mix(
      mix(0.08, 0.5, turn),
      0,
      smooth(t, [T.morph[0] - 0.3, T.morph[1] - 0.5]),
    );
    shared.uMorph.value = morph;
    lineOpacity.value = 0.13 * intro;
    bodyOpacity.value = intro;
    body.scale.setScalar(Math.max(0.0001, 1 - smooth(t, [T.morph[0], T.morph[0] + 0.25])));
    airOpacity.value = intro * (1 - smooth(t, [T.morph[0] - 0.4, T.morph[0] + 0.25]));
    const globeZ = mix(4.9, 3.7, turn);
    const end = landing ?? { x: 0, y: 0, z: globeZ };
    const k = smooth(t, [T.morph[0] - 0.1, T.morph[1]]);
    // Wide screens set the globe right of the caption; tall screens set it above.
    const wide = camera.aspect > 1.1;
    const ox = wide ? -0.62 * (globeZ / 3.7) : 0,
      oy = wide ? -0.04 : -0.62 * (globeZ / 3.7);
    camera.position.set(mix(ox, end.x, k), mix(oy, end.y, k), mix(globeZ, end.z, k));
    camera.lookAt(camera.position.x, camera.position.y, 0);
    try {
      renderer.render(scene, camera);
    } catch {
      ended = true;
      options.end();
      return;
    }
    const beat: Beat = t < 1.9 ? 0 : t < 3.75 ? 1 : t < 5.4 ? 2 : 3;
    if (beat !== last) {
      last = beat;
      options.beat(beat);
    }
    if (t >= T.end && !ended) {
      ended = true;
      options.end();
    }
    if (!ended) frame = requestAnimationFrame(render);
  }
  frame = requestAnimationFrame(render);

  return {
    dispose() {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      for (const g of [pointGeometry, lineGeometry, bodyGeometry, airGeometry]) g.dispose();
      for (const m of [pointMaterial, lineMaterial, bodyMaterial, airMaterial]) m.dispose();
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
}

// ── Colophon globe ──────────────────────────────────────────────────────────
// All records on a slowly turning globe. Drag to turn it; it coasts and settles back
// into a slow drift. Renders only while visible.
const colophonVertex = /* glsl */ `
  attribute float aKind;
  attribute float aSeed;
  uniform float uSpin, uTilt, uScale, uTime;
  varying vec3 vColor;
  varying float vAlpha;
  vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
  vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
  void main() {
    vec4 mv = modelViewMatrix * vec4(rotX(rotY(position, uSpin), uTilt), 1.0);
    gl_Position = projectionMatrix * mv;
    vColor = mix(vec3(0.5, 0.6, 0.72), vec3(1.0, 0.72, 0.3), aKind);
    float twinkle = 0.85 + 0.15 * sin(uTime * 1.7 + aSeed * 53.0);
    vAlpha = mix(0.55, 0.72, aKind) * twinkle;
    gl_PointSize = mix(1.0, 1.35, aKind) * uScale / -mv.z;
  }
`;
const colophonFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord * 2.0 - 1.0);
    if (d > 1.0) discard;
    gl_FragColor = vec4(vColor, (1.0 - smoothstep(0.2, 1.0, d)) * vAlpha);
  }
`;

export function createColophon(canvas: HTMLCanvasElement, geo: Geometry, failed: () => void) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 4.7);

  const count = geo.flags.length;
  const pos = new Float32Array(count * 3),
    kind = new Float32Array(count),
    seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const flag = geo.flags[i] ?? 0;
    sphere(geo.x[i] ?? 0, geo.y[i] ?? 0, pos, i * 3);
    kind[i] = (flag & 7) === NORTH_AMERICA && flag & 8 ? 1 : 0;
    seeds[i] = seed(i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(pos, 3));
  geometry.setAttribute("aKind", new BufferAttribute(kind, 1));
  geometry.setAttribute("aSeed", new BufferAttribute(seeds, 1));
  const u = {
    uSpin: { value: (100 * Math.PI) / 180 },
    uTilt: { value: 0.42 },
    uScale: { value: 1 },
    uTime: { value: 0 },
  };
  const material = new ShaderMaterial({
    vertexShader: colophonVertex,
    fragmentShader: colophonFragment,
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const bodyGeometry = new SphereGeometry(0.992, 64, 32);
  const airGeometry = new SphereGeometry(1.14, 64, 32);
  const body = new Mesh(
    bodyGeometry,
    new ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: bodyFragment,
      uniforms: { uOpacity: { value: 1 } },
    }),
  );
  const air = new Mesh(
    airGeometry,
    new ShaderMaterial({
      vertexShader: glowVertex,
      fragmentShader: atmosphereFragment,
      uniforms: { uOpacity: { value: 0.9 } },
      side: BackSide,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  const points = new Points(geometry, material);
  body.renderOrder = 0;
  points.renderOrder = 1;
  air.renderOrder = 2;
  scene.add(body, points, air);

  function draw() {
    try {
      renderer.render(scene, camera);
    } catch {
      failed();
    }
  }
  function resize() {
    const size = canvas.clientWidth;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(size, canvas.clientHeight, false);
    camera.aspect = size / Math.max(1, canvas.clientHeight);
    camera.updateProjectionMatrix();
    u.uScale.value = ratio * canvas.clientHeight * 0.0125;
    if (!running) draw();
  }
  let running = false;
  resize();
  window.addEventListener("resize", resize);

  // Drag with inertia. Horizontal drags turn the globe; vertical page scrolling still works.
  const drift = 0.06;
  let velocity = drift,
    dragging = false,
    lastX = 0,
    lastT = 0;
  const down = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0) return;
    dragging = true;
    lastX = e.clientX;
    lastT = performance.now();
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!dragging || !e.isPrimary) return;
    const now = performance.now();
    const dx = e.clientX - lastX;
    const turn = (dx / Math.max(1, canvas.clientWidth)) * Math.PI * 1.4;
    u.uSpin.value += turn;
    velocity = Math.max(-3, Math.min(3, turn / Math.max(0.008, (now - lastT) / 1000)));
    if (!running) draw();
    lastX = e.clientX;
    lastT = now;
  };
  const up = () => {
    dragging = false;
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("lostpointercapture", up);

  let frame = 0,
    last = performance.now();
  const start = last;
  function tick(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!dragging) {
      // Coast, then ease back toward the slow drift.
      velocity += (drift - velocity) * Math.min(1, dt * 1.6);
      u.uSpin.value += velocity * dt;
    }
    u.uTime.value = (now - start) / 1000;
    draw();
    if (running) frame = requestAnimationFrame(tick);
  }
  return {
    turn(direction: number) {
      u.uSpin.value += (direction * Math.PI) / 6;
      velocity = drift;
      if (!running) draw();
    },
    setActive(on: boolean) {
      if (on === running) return;
      running = on;
      if (on) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      } else {
        dragging = false;
        cancelAnimationFrame(frame);
      }
    },
    dispose() {
      running = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("lostpointercapture", up);
      for (const g of [geometry, bodyGeometry, airGeometry]) g.dispose();
      material.dispose();
      (body.material as ShaderMaterial).dispose();
      (air.material as ShaderMaterial).dispose();
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
}
