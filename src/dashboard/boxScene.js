// The 3D mystery box, drawn with three.js. Loaded only when it's about to be
// seen. The sleeves that fly out are blank: Spotify artwork can't be animated.
import {
  NeutralToneMapping, AmbientLight, CircleGeometry, Color, CylinderGeometry, DirectionalLight, Group,
  InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Object3D, PCFSoftShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, PointLight, Scene, ShadowMaterial, WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// ── Settings ────────────────────────────────────────────────────────────────
const RATTLE = 0.6; // seconds of shaking before it pops
const FLIGHT = 0.9; // seconds for a sleeve to leave the box
const STAGGER = 0.12;
const LID_OPEN = -1.95;
const RESTING_YAW = -0.55;
const CONFETTI = 70;
const CREAM = "#fff8e7";
const BLACK = "#141716";

// A damped spring: low damping gives the wobble that makes things feel physical
const spring = (value, stiffness, damping) => ({
  value, target: value, speed: 0,
  step(dt) {
    this.speed += ((this.target - this.value) * stiffness - this.speed * damping) * dt;
    this.value += this.speed * dt;
  },
});

export function createBoxScene(canvas, { onTap, calm = false }) {
  // ── Stage ─────────────────────────────────────────────────────────────────
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true }); // throws without WebGL
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.45;
  const camera = new PerspectiveCamera(32, 1, 0.1, 50);

  const sun = new DirectionalLight("#fff", 2);
  sun.position.set(3.5, 7, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
  sun.shadow.radius = 6;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, new AmbientLight("#fff", 0.35));

  const ground = new Mesh(new PlaneGeometry(30, 30), new ShadowMaterial({ opacity: 0.22 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // ── Glossy toy plastic ────────────────────────────────────────────────────
  const plastic = (color) => new MeshPhysicalMaterial({ color, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.18 });
  const shell = plastic("#1d3fae");
  const accent = plastic("#ffcf33");
  const cream = plastic(CREAM);
  const black = plastic(BLACK);

  const add = (parent, geometry, material, [x, y, z]) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const slab = (w, h, d, r = 0.08) => new RoundedBoxGeometry(w, h, d, 4, r);

  // ── Box: five walls, so it is really hollow when it opens ─────────────────
  const box = new Group();
  scene.add(box);
  const [W, H, D, T] = [2.5, 1.5, 1.9, 0.16];
  add(box, slab(W, T, D), shell, [0, T / 2, 0]);
  add(box, slab(W, H, T), shell, [0, H / 2, D / 2 - T / 2]);
  add(box, slab(W, H, T), shell, [0, H / 2, -D / 2 + T / 2]);
  add(box, slab(T, H, D), shell, [W / 2 - T / 2, H / 2, 0]);
  add(box, slab(T, H, D), shell, [-W / 2 + T / 2, H / 2, 0]);
  const bumper = slab(0.42, 0.42, 0.42, 0.13);
  for (const x of [-1, 1]) for (const z of [-1, 1]) add(box, bumper, cream, [x * (W / 2 - 0.12), 0.2, z * (D / 2 - 0.12)]);

  // A record set into the front, which turns
  const record = new Group();
  record.position.set(0, 0.68, D / 2 + 0.03);
  record.rotation.x = Math.PI / 2;
  box.add(record);
  add(record, new CylinderGeometry(0.5, 0.5, 0.1, 48), black, [0, 0, 0]);
  add(record, new CylinderGeometry(0.2, 0.2, 0.13, 32), accent, [0, 0, 0]);
  add(record, new CylinderGeometry(0.035, 0.035, 0.15, 16), black, [0, 0, 0]);
  add(record, slab(0.16, 0.02, 0.05, 0.01), cream, [0.33, 0.05, 0]); // glint, so the turning shows

  // Lid, hinged at the back edge
  const lid = new Group();
  lid.position.set(0, H, -D / 2);
  box.add(lid);
  add(lid, slab(W + 0.16, 0.42, D + 0.16, 0.16), accent, [0, 0.2, D / 2]);
  for (const x of [-0.72, 0.72]) add(lid, slab(0.3, 0.5, D + 0.24, 0.12), cream, [x, 0.2, D / 2]);
  add(lid, slab(0.46, 0.42, 0.18, 0.08), cream, [0, 0.02, D + 0.1]);

  // Light spilling out of the open box
  const glowSurface = new MeshBasicMaterial({ color: "#ffe9a3", transparent: true, opacity: 0 });
  const glow = new Mesh(new PlaneGeometry(W - 2 * T, D - 2 * T), glowSurface);
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.3;
  const lamp = new PointLight("#ffd978", 0, 7);
  lamp.position.y = 1.1;
  box.add(glow, lamp);

  // ── What flies out ────────────────────────────────────────────────────────
  const sleeves = [accent, cream, shell].map((material) => {
    const sleeve = new Group();
    add(sleeve, slab(1.05, 1.05, 0.07, 0.03), material, [0, 0, 0]);
    const hole = add(sleeve, new CircleGeometry(0.2, 32), black, [0, 0, 0.037]);
    hole.castShadow = false;
    sleeve.visible = false;
    scene.add(sleeve);
    return sleeve;
  });

  const confetti = new InstancedMesh(
    slab(0.11, 0.11, 0.04, 0.02), new MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 1 }), CONFETTI
  );
  confetti.frustumCulled = false;
  confetti.visible = false;
  scene.add(confetti);
  const bits = Array.from({ length: CONFETTI }, () => ({ at: [0, 0, 0], speed: [0, 0, 0], spin: 0 }));
  const dummy = new Object3D();

  function burst() {
    bits.forEach((bit) => {
      const angle = Math.random() * Math.PI * 2;
      const push = 0.6 + Math.random() * 2;
      bit.at = [0, 1.3, 0];
      bit.speed = [Math.cos(angle) * push, 4 + Math.random() * 3.5, Math.sin(angle) * push];
      bit.spin = Math.random() * 12 - 6;
    });
    confetti.visible = true;
  }

  // ── Motion state ──────────────────────────────────────────────────────────
  const yaw = spring(RESTING_YAW, 60, 7);
  const pitch = spring(0, 90, 10);
  const squash = spring(0, 420, 13);
  const hinge = spring(0, 130, 9);
  let drag = null;
  let opening = null; // { time, popped, resolve }
  let clock = 0;

  // ── Touch: press squashes it, dragging spins it, a tap opens it ───────────
  const down = (event) => {
    drag = { x: event.clientX, y: event.clientY, yaw: yaw.target, moved: false };
    canvas.setPointerCapture(event.pointerId);
    squash.target = 0.13;
  };
  const move = (event) => {
    if (!drag) return;
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    yaw.target = drag.yaw + dx * 0.012;
    pitch.target = Math.max(-0.25, Math.min(0.45, dy * 0.005));
  };
  const up = (event) => {
    if (!drag) return;
    const tapped = event.type === "pointerup" && !drag.moved;
    drag = null;
    squash.target = 0;
    pitch.target = 0;
    // Settle facing forward, whichever way round it was spun
    yaw.target = Math.round((yaw.target - RESTING_YAW) / (Math.PI * 2)) * Math.PI * 2 + RESTING_YAW;
    if (tapped) onTap();
  };
  const handlers = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
  Object.entries(handlers).forEach(([name, handler]) => canvas.addEventListener(name, handler));

  // ── Frame ─────────────────────────────────────────────────────────────────
  function stepOpening(dt) {
    if (!opening) return 0;
    opening.time += dt;
    if (!opening.popped) {
      if (opening.time < RATTLE) return opening.time / RATTLE; // shake harder and harder
      opening.popped = true;
      hinge.target = LID_OPEN;
      squash.target = 0;
      squash.speed = -5; // stretch upward as it bursts
      burst();
      navigator.vibrate?.([30, 40, 60]);
    }
    const since = opening.time - RATTLE;
    sleeves.forEach((sleeve, i) => {
      const p = (since - i * STAGGER) / FLIGHT;
      sleeve.visible = p > 0 && p < 1;
      if (!sleeve.visible) return;
      const rise = Math.sin(Math.min(1, p * 1.25) * Math.PI * 0.5);
      sleeve.position.set((i - 1) * 1.15 * rise, 0.6 + rise * 2.1 - p * p * 0.4, 0.4 + p * 1.8);
      sleeve.rotation.set(0, (1 - rise) * Math.PI * 3, (1 - i) * 0.12 * rise);
      sleeve.scale.setScalar(Math.min(1, 0.4 + p * 2) * (p > 0.85 ? (1 - p) / 0.15 : 1));
    });
    if (since > FLIGHT + STAGGER * 2) {
      opening.resolve();
      opening = null;
    }
    return 0;
  }

  function stepConfetti(dt) {
    if (!confetti.visible) return;
    let flying = false;
    bits.forEach((bit, i) => {
      bit.speed[1] -= 9.8 * dt;
      bit.at = bit.at.map((v, axis) => v + bit.speed[axis] * dt);
      if (bit.at[1] > -1) flying = true;
      dummy.position.set(...bit.at);
      dummy.rotation.set(clock * bit.spin, clock * bit.spin * 0.7, 0);
      dummy.scale.setScalar(bit.at[1] > 0.05 ? 1 : 0);
      dummy.updateMatrix();
      confetti.setMatrixAt(i, dummy.matrix);
    });
    confetti.instanceMatrix.needsUpdate = true;
    confetti.visible = flying;
  }

  function step(dt) {
    clock += dt;
    const shake = stepOpening(dt);
    // Springs need small steps to stay stable on slow frames
    for (let t = dt; t > 0; t -= 1 / 120) {
      [yaw, pitch, squash, hinge].forEach((s) => s.step(Math.min(t, 1 / 120)));
    }
    stepConfetti(dt);

    const idle = calm || opening || drag ? 0 : 1;
    box.rotation.set(pitch.value, yaw.value + Math.sin(clock * 0.9) * 0.08 * idle, Math.sin(clock * 55) * 0.07 * shake);
    box.position.y = Math.abs(Math.sin(clock * 27)) * 0.12 * shake;
    const s = Math.max(-0.3, Math.min(0.3, squash.value));
    box.scale.set(1 + s * 0.5, 1 - s, 1 + s * 0.5);
    lid.rotation.x = Math.min(0, hinge.value) + Math.sin(clock * 48) * 0.05 * shake - 0.05 * shake;
    if (!calm) record.rotation.y = -clock * (1.2 + shake * 14);
    const openness = Math.min(1, Math.max(0, hinge.value / LID_OPEN));
    glowSurface.opacity = openness * 0.95;
    lamp.intensity = openness * 14 + shake * 3;
  }

  // ── Size and loop: only runs while on screen ──────────────────────────────
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole box in view on narrow stages
    const distance = Math.max(8, 8 / Math.min(1, camera.aspect * 1.1));
    camera.position.set(0, distance * 0.42, distance);
    camera.lookAt(0, 1.2, 0);
    camera.updateProjectionMatrix();
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  resize();

  let last = 0;
  const frame = (now) => {
    step(Math.min(0.05, (now - (last || now)) / 1000));
    last = now;
    renderer.render(scene, camera);
  };
  const visibility = new IntersectionObserver(([entry]) => {
    last = 0;
    // An opening box must finish even if it is scrolled away
    renderer.setAnimationLoop(entry.isIntersecting || opening ? frame : null);
  });
  visibility.observe(canvas);

  // ── Controls for React ────────────────────────────────────────────────────
  return {
    setColors({ ink, pop }) {
      shell.color.copy(new Color(ink));
      accent.color.copy(new Color(pop));
      const palette = [ink, pop, CREAM, "#ff6f61"].map((c) => new Color(c));
      bits.forEach((_, i) => confetti.setColorAt(i, palette[i % palette.length]));
      confetti.instanceColor.needsUpdate = true;
    },
    // Resolves when the sleeves have landed
    open() {
      if (calm) {
        hinge.value = hinge.target = LID_OPEN;
        return Promise.resolve();
      }
      return new Promise((resolve) => { opening = { time: 0, popped: false, resolve }; });
    },
    close() {
      hinge.target = 0;
      if (calm) hinge.value = 0;
    },
    dispose() {
      renderer.setAnimationLoop(null);
      visibility.disconnect();
      sizes.disconnect();
      Object.entries(handlers).forEach(([name, handler]) => canvas.removeEventListener(name, handler));
      scene.traverse((object) => {
        object.geometry?.dispose();
        object.material?.dispose();
      });
      confetti.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
