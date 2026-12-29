// oceanLiners.js
// Procedural, non-emissive ocean-liner wrecks for OCEAN WORLD.
// Three.js ES module. Local ship axis: +Z = bow, +Y = deck/up.
// Requires a browser canvas (document.createElement) for procedural corrosion maps.
//
// Usage:
// import { createOceanLiners, updateOceanLiners, setSonarReveal } from './oceanLiners.js';
// const wrecks = createOceanLiners();
// wrecks.groups.forEach(w => scene.add(w));
// // animation loop: updateOceanLiners(wrecks, clock.elapsedTime);
// // sonar ping: setSonarReveal(wrecks, true); later setSonarReveal(wrecks, false);

import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function corrosionTexture(base, rust, algae, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const random = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 256);

  // Diffuse rust blooms, streaking and algae growth.
  for (let i = 0; i < 180; i++) {
    const x = random() * 512, y = random() * 256;
    const r = 5 + random() * 36;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rust + 'bb');
    g.addColorStop(0.55, rust + '55');
    g.addColorStop(1, rust + '00');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  for (let i = 0; i < 130; i++) {
    const x = random() * 512, y = 105 + random() * 151;
    ctx.globalAlpha = 0.12 + random() * 0.25;
    ctx.fillStyle = algae;
    ctx.beginPath();
    ctx.ellipse(x, y, 3 + random() * 25, 2 + random() * 13, random() * 2, 0, TAU);
    ctx.fill();
    if (i % 3 === 0) {
      ctx.globalAlpha = 0.1 + random() * 0.2;
      ctx.fillRect(x, y - 35 - random() * 35, 1 + random() * 3, 30 + random() * 45);
    }
  }
  for (let i = 0; i < 5000; i++) {
    ctx.globalAlpha = 0.025 + random() * 0.09;
    ctx.fillStyle = random() > 0.5 ? '#d4c6ae' : '#111a1b';
    const x = random() * 512, y = random() * 256;
    ctx.fillRect(x, y, 0.5 + random() * 1.5, 0.5 + random() * 1.5);
  }
  ctx.globalAlpha = 1;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.4, 1);
  texture.anisotropy = 4;
  return texture;
}

function material(color, roughness = 0.85, metalness = 0.06, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function makeMaterials(s, seed) {
  return {
    hull: material(0xffffff, 0.96, 0.08, {
      map: corrosionTexture(s.hullBase, s.rust, '#35503c', seed)
    }),
    deck: material(s.deck, 0.88),
    cabin: material(s.cabin, 0.82),
    trim: material(s.trim, 0.58, 0.25),
    funnel: material(s.funnel, 0.84),
    dark: material('#172126', 0.96),
    glass: material('#253941', 0.42, 0.12),
    algae: material('#304b39', 1),
    rust: material(s.rust, 0.98)
  };
}

function mesh(parent, geometry, mat, name) {
  const m = new THREE.Mesh(geometry, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function hullGeometry(length, beam, depth) {
  const longitudinal = 64, radial = 40;
  const positions = [], uvs = [], indices = [];
  for (let i = 0; i <= longitudinal; i++) {
    const t = i / longitudinal;
    const z = (t - 0.5) * length;
    const taper = Math.pow(Math.max(0.0001, Math.sin(Math.PI * t)), 0.72);
    const bow = 0.38 + 0.62 * smooth(0.65, 1, t);
    const stern = 0.78 + 0.22 * smooth(0, 0.25, t);
    const w = beam * taper * bow * stern;
    const h = depth * (0.25 + 0.75 * taper);
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * TAU;
      positions.push(Math.cos(a) * w * 0.5, -depth * 0.12 + Math.sin(a) * h * 0.5, z);
      uvs.push(j / radial, t);
      if (i < longitudinal && j < radial) {
        const p = i * (radial + 1) + j;
        const q = p + radial + 1;
        indices.push(p, p + 1, q, p + 1, q + 1, q);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function addDeckhouse(root, mats, level, length, width, y, z, deckHeight) {
  const h = deckHeight * (level === 0 ? 1.05 : 0.82);
  const house = mesh(root, new THREE.BoxGeometry(width, h, length, 2, 2, 8),
    mats.cabin, 'Deckhouse_' + level);
  house.position.set(0, y + h / 2, z);

  const belt = mesh(root, new THREE.BoxGeometry(width + 0.10, 0.075, length + 0.12),
    mats.trim, 'DeckPromenadeBand_' + level);
  belt.position.set(0, y + h * 0.72, z);

  const count = Math.max(8, Math.floor(length / 0.42));
  const windowGeo = new THREE.BoxGeometry(0.13, 0.095, 0.045);
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const wz = z - length * 0.43 + i * length * 0.86 / (count - 1);
      const win = mesh(root, windowGeo, mats.glass, 'RecessedWindow');
      win.position.set(side * (width / 2 + 0.012), y + h * 0.43, wz);
    }
  }
}

function addFunnel(root, mats, x, y, z, height, radius, index) {
  const stack = new THREE.Group();
  stack.name = 'Funnel_' + index;
  stack.position.set(x, y, z);
  const body = mesh(stack, new THREE.CylinderGeometry(radius * 0.76, radius, height, 24, 3),
    mats.funnel, 'FunnelShell');
  body.position.y = height / 2;
  const cap = mesh(stack, new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, 0.13, 20),
    mats.dark, 'SootedFunnelLip');
  cap.position.y = height + 0.025;
  const band = mesh(stack, new THREE.CylinderGeometry(radius * 0.80, radius * 0.80, 0.17, 20),
    mats.trim, 'FunnelBand');
  band.position.y = height * 0.77;
  root.add(stack);
  return stack;
}

function addDeckDetails(root, mats, length, beam, deckY, seed) {
  // Promenade rails with individually spaced stanchions.
  for (const side of [-1, 1]) {
    const x = side * beam * 0.43;
    const rail = mesh(root, new THREE.CylinderGeometry(0.025, 0.025, length * 0.82, 8),
      mats.trim, 'PromenadeRail');
    rail.rotation.x = Math.PI / 2;
    rail.position.set(x, deckY + 0.52, 0);
    for (let i = 0; i < 26; i++) {
      const post = mesh(root, new THREE.CylinderGeometry(0.018, 0.018, 0.5, 6),
        mats.trim, 'RailStanchion');
      post.position.set(x, deckY + 0.26, -length * 0.40 + i * length * 0.80 / 25);
    }
    for (let i = 0; i < 5; i++) {
      const boat = mesh(root, new THREE.CapsuleGeometry(0.13, 0.72, 4, 8),
        mats.deck, 'Lifeboat');
      boat.rotation.set(0, Math.PI / 2, Math.PI / 2);
      boat.position.set(side * beam * 0.47, deckY + 0.32, -length * 0.32 + i * length * 0.16);
    }
  }

  for (const side of [-1, 1]) {
    const anchor = mesh(root, new THREE.TorusGeometry(0.13, 0.035, 7, 16),
      mats.dark, 'AnchorRecess');
    anchor.position.set(side * beam * 0.31, -0.02, length * 0.46);
    anchor.rotation.x = Math.PI / 2;
    const prop = mesh(root, new THREE.TorusGeometry(0.30, 0.045, 8, 20),
      mats.trim, 'PropellerGuard');
    prop.position.set(side * beam * 0.22, -0.62, -length * 0.47);
    prop.rotation.x = Math.PI / 2;
  }
  const rudder = mesh(root, new THREE.BoxGeometry(0.13, 0.8, 0.65), mats.rust, 'Rudder');
  rudder.position.set(0, -0.62, -length * 0.49);

  const random = rng(seed);
  for (let i = 0; i < 34; i++) {
    const patch = mesh(root, new THREE.SphereGeometry(1, 10, 7),
      i % 2 ? mats.algae : mats.rust, 'HullCorrosionPatch');
    patch.scale.set(0.10 + random() * 0.22, 0.035 + random() * 0.08, 0.18 + random() * 0.42);
    const a = random() * TAU;
    patch.position.set(Math.cos(a) * beam * 0.43, -0.30 - random() * 0.36,
      (random() - 0.5) * length * 0.82);
  }
}

function buildShip(s) {
  const root = new THREE.Group();
  root.name = s.name;
  root.userData.depthMeters = s.depth;
  root.userData.wreckType = s.type;
  const mats = makeMaterials(s, s.seed);
  const L = s.length, B = s.beam, H = s.hullHeight;
  mesh(root, hullGeometry(L, B, H), mats.hull, 'ContinuousTaperedHull');

  const deckY = H * 0.28;
  for (let level = 0; level < s.levels; level++) {
    addDeckhouse(root, mats, level, L * (0.78 - level * 0.12),
      B * (0.73 - level * 0.11), deckY + level * s.deckHeight * 0.78,
      -0.04, s.deckHeight);
  }

  const bridge = mesh(root,
    new THREE.BoxGeometry(B * 0.58, s.deckHeight * 0.82, L * 0.12),
    mats.cabin, 'BridgeAndWheelhouse');
  bridge.position.set(0, deckY + s.levels * s.deckHeight * 0.78 + s.deckHeight * 0.40, L * 0.16);

  for (let i = 0; i < s.funnels; i++) {
    const z = L * (0.20 - i * (0.40 / Math.max(1, s.funnels - 1)));
    const f = addFunnel(root, mats, 0,
      deckY + s.levels * s.deckHeight * 0.78, z,
      s.funnelHeight, s.funnelRadius, i);
    f.rotation.z = (i % 2 ? -1 : 1) * (s.funnelLean || 0);
  }

  for (let i = 0; i < s.masts; i++) {
    const mast = mesh(root, new THREE.CylinderGeometry(0.035, 0.06, s.mastHeight, 9),
      mats.trim, 'CorrodedMast');
    mast.position.set(0, deckY + s.levels * s.deckHeight * 0.78 + s.mastHeight / 2,
      L * (0.25 - i * 0.48));
  }

  addDeckDetails(root, mats, L, B, deckY, s.seed);
  root.userData.materials = mats;
  root.position.set(...s.position);
  root.rotation.set(...s.rotation);
  root.userData.basePosition = root.position.clone();
  return root;
}

function buildBrokenLiner(s) {
  const wreck = new THREE.Group();
  wreck.name = s.name;
  wreck.userData.depthMeters = s.depth;
  wreck.userData.wreckType = 'broken';
  const halfLength = s.length * 0.51;
  const common = { ...s, length: halfLength * 1.14, levels: 3, funnels: 2 };
  const bow = buildShip({
    ...common, name: 'BrokenLiner_BowSection', seed: s.seed + 1,
    position: [0, 0, halfLength * 0.42], rotation: [0.03, 0.04, -0.12]
  });
  const stern = buildShip({
    ...common, name: 'BrokenLiner_SternSection', seed: s.seed + 2,
    position: [0, -0.28, -halfLength * 0.48], rotation: [-0.02, -0.08, 0.16]
  });
  // Exposed fracture rims and dark internal voids at the snapped midship ends.
  for (const [part, z] of [[bow, -common.length * 0.49], [stern, common.length * 0.49]]) {
    const rim = mesh(part, new THREE.CylinderGeometry(s.beam * 0.34, s.beam * 0.37, 0.16, 18),
      part.userData.materials.rust, 'JaggedCorrodedBreakRim');
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, -0.08, z);
    const voidMesh = mesh(part, new THREE.CircleGeometry(s.beam * 0.29, 20),
      part.userData.materials.dark, 'OpenFractureInterior');
    voidMesh.position.set(0, -0.08, z + (part === bow ? -0.09 : 0.09));
    if (part === stern) voidMesh.rotation.y = Math.PI;
  }
  wreck.add(bow, stern);
  wreck.userData.halves = [bow, stern];
  wreck.position.set(...s.position);
  wreck.rotation.set(...s.rotation);
  wreck.userData.basePosition = wreck.position.clone();
  return wreck;
}

const SHIP_SPECS = [
  {
    name: 'Wreck_01_Broken_Four_Funnel_Liner', type: 'broken', depth: -2800,
    length: 44, beam: 7.8, hullHeight: 4.3, deckHeight: 1.35,
    hullBase: '#11191d', rust: '#8a4932', deck: '#d8d6ca', cabin: '#e8e5d9',
    trim: '#78684c', funnel: '#c6a45d', funnels: 4, funnelHeight: 3.5,
    funnelRadius: 0.72, levels: 3, masts: 2, mastHeight: 5.2,
    position: [-20, -2800, -12], rotation: [0.02, 0.10, 0.04], seed: 17
  },
  {
    name: 'Wreck_02_Capsized_Crimson_Steamship', type: 'capsized', depth: -1600,
    length: 39, beam: 7.2, hullHeight: 4.0, deckHeight: 1.3,
    hullBase: '#702d2c', rust: '#a65337', deck: '#c5c2b7', cabin: '#e6e2d7',
    trim: '#6c5d52', funnel: '#9a6149', funnels: 2, funnelHeight: 3.1,
    funnelRadius: 0.78, levels: 3, masts: 2, mastHeight: 4.9,
    position: [-58, -1600, 34], rotation: [0.04, -0.18, Math.PI / 2], seed: 29
  },
  {
    name: 'Wreck_03_Upright_Navy_Vintage_Liner', type: 'upright', depth: -2200,
    length: 47, beam: 8.1, hullHeight: 4.5, deckHeight: 1.42,
    hullBase: '#10283b', rust: '#8b5138', deck: '#d5d3c8', cabin: '#e6e2d6',
    trim: '#c5a04f', funnel: '#d0a84f', funnels: 3, funnelHeight: 3.8,
    funnelRadius: 0.76, levels: 4, masts: 2, mastHeight: 5.8,
    position: [28, -2200, -38], rotation: [0.015, 0.35, 0.015], seed: 43
  },
  {
    name: 'Wreck_04_Trench_Plunged_Emerald_Liner', type: 'trench-plunged', depth: -3800,
    length: 41, beam: 7.7, hullHeight: 4.3, deckHeight: 1.35,
    hullBase: '#244c40', rust: '#986047', deck: '#c9c4ad', cabin: '#ded8c4',
    trim: '#8b7858', funnel: '#9c7951', funnels: 3, funnelHeight: 3.45,
    funnelRadius: 0.74, levels: 3, masts: 2, mastHeight: 5.1,
    position: [78, -3800, 18], rotation: [0.12, -0.24, -0.58], seed: 61
  }
];

export function createOceanLiners(options = {}) {
  const specs = options.specs || SHIP_SPECS;
  const groups = specs.map(s => s.type === 'broken' ? buildBrokenLiner(s) : buildShip(s));
  return {
    groups,
    brokenLiner: groups.find(g => g.userData.wreckType === 'broken'),
    capsizedLiner: groups.find(g => g.userData.wreckType === 'capsized'),
    uprightLiner: groups.find(g => g.userData.wreckType === 'upright'),
    trenchLiner: groups.find(g => g.userData.wreckType === 'trench-plunged')
  };
}

// Wrecks are nearly static; this tiny settling drift avoids a perfectly frozen scene.
export function updateOceanLiners(wrecks, time) {
  if (!wrecks || !wrecks.groups) return;
  wrecks.groups.forEach((g, i) => {
    const base = g.userData.basePosition;
    if (base) g.position.y = base.y + Math.sin(time * 0.12 + i * 1.7) * 0.025;
  });
}

// Temporary sonar edge outlines. This is a scan visualization, not material emission.
export function setSonarReveal(wrecks, enabled = true) {
  if (!wrecks || !wrecks.groups) return;
  for (const group of wrecks.groups) {
    if (enabled && !group.userData.sonarOverlay) {
      const overlay = new THREE.Group();
      overlay.name = 'TemporarySonarOverlay';
      group.traverse(obj => {
        if (!obj.isMesh || !obj.geometry) return;
        const lines = new THREE.LineSegments(
          new THREE.EdgesGeometry(obj.geometry, 28),
          new THREE.LineBasicMaterial({
            color: 0x76bfc4, transparent: true, opacity: 0.72, depthWrite: false
          })
        );
        lines.position.copy(obj.position);
        lines.rotation.copy(obj.rotation);
        lines.scale.copy(obj.scale);
        overlay.add(lines);
      });
      group.add(overlay);
      group.userData.sonarOverlay = overlay;
    } else if (!enabled && group.userData.sonarOverlay) {
      const overlay = group.userData.sonarOverlay;
      group.remove(overlay);
      overlay.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
      delete group.userData.sonarOverlay;
    }
  }
}

export default createOceanLiners;
