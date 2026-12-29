// sharkModel.js
// Procedural Great White Shark for Three.js (ES modules).
// Coordinate convention: +Z = nose, -Z = tail, +Y = up.
// Usage:
//   import { createShark, updateShark } from './sharkModel.js';
//   const shark = createShark();
//   scene.add(shark);
//   // In your animation loop:
//   updateShark(shark, clock.elapsedTime);

import * as THREE from 'three';

const DEFAULTS = {
  bodyLength: 7.6,
  bodySegments: 88,
  radialSegments: 40,
  animationAmplitude: 0.34,
  animationFrequency: 1.65
};

const mat = (color, roughness = 0.48, metalness = 0) =>
  new THREE.MeshStandardMaterial({
    color, roughness, metalness,
    side: THREE.DoubleSide
  });

const grayMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff, roughness: 0.43, metalness: 0.04,
  vertexColors: true
});

const whiteMaterial = mat(0xf1f2eb, 0.58);
const darkMaterial = mat(0x101b22, 0.27);
const mouthMaterial = mat(0x260f15, 0.52);
const gumMaterial = mat(0x8f5152, 0.55);
const toothMaterial = mat(0xf5ead5, 0.28);
const eyeMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x05090c, roughness: 0.12, metalness: 0.12,
  clearcoat: 1, clearcoatRoughness: 0.06
});
const finGray = mat(0x687983, 0.42, 0.035);
const finEdge = mat(0x35434b, 0.5);

function smoothstep(a, b, x) {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function makeBodyGeometry(options) {
  // Cross sections run from caudal peduncle (-Z) to rounded snout (+Z).
  const stations = [
    [-3.95, 0.15, 0.17, -0.02],
    [-3.55, 0.22, 0.23, -0.01],
    [-3.05, 0.31, 0.31,  0.00],
    [-2.50, 0.43, 0.40,  0.00],
    [-1.85, 0.61, 0.53,  0.00],
    [-1.10, 0.78, 0.66,  0.00],
    [-0.35, 0.91, 0.75,  0.00],
    [ 0.35, 0.98, 0.78,  0.015],
    [ 0.95, 0.91, 0.70,  0.025],
    [ 1.50, 0.75, 0.57,  0.02],
    [ 1.98, 0.56, 0.43,  0.00],
    [ 2.38, 0.37, 0.30, -0.025],
    [ 2.72, 0.21, 0.19, -0.055],
    [ 2.98, 0.085,0.095,-0.075],
    [ 3.10, 0.012,0.018,-0.08]
  ];
  const curve = new THREE.CatmullRomCurve3(
    stations.map(s => new THREE.Vector3(s[0], s[1], s[2])),
    false, 'centripetal'
  );
  // Interpolate each measured dimension independently to avoid polygonal shoulders.
  const curves = [1, 2, 3].map(index =>
    new THREE.CatmullRomCurve3(
      stations.map((s, i) => new THREE.Vector3(i, s[index], 0)),
      false, 'centripetal'
    )
  );

  const longitudinal = options.bodySegments;
  const radial = options.radialSegments;
  const positions = [];
  const colors = [];
  const indices = [];
  const gray = new THREE.Color(0x687984);
  const darkGray = new THREE.Color(0x46545d);
  const white = new THREE.Color(0xf1f2ec);

  for (let i = 0; i <= longitudinal; i++) {
    const t = i / longitudinal;
    const sample = curve.getPoint(t);
    const stationIndex = t * (stations.length - 1);
    const rx = Math.max(0.006, curves[0].getPoint(t).y);
    const ry = Math.max(0.008, curves[1].getPoint(t).y);
    const cy = curves[2].getPoint(t).y;

    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const side = Math.cos(a);
      const vertical = Math.sin(a);
      const x = rx * side;
      const y = cy + ry * vertical;

      positions.push(x, y, sample.x);

      // A slightly irregular but clean countershade boundary, lower on the flank.
      const bellyBoundary = -0.28 + 0.055 * Math.sin(sample.x * 2.2)
        + 0.025 * Math.sin(sample.x * 5.4);
      const belly = smoothstep(bellyBoundary - 0.055, bellyBoundary + 0.055, vertical);
      const shoulderShade = 1 - 0.22 * smoothstep(0.15, 0.95, vertical);
      const c = white.clone().lerp(gray, belly).multiplyScalar(shoulderShade);
      if (vertical > 0.72) c.lerp(darkGray, 0.13);
      colors.push(c.r, c.g, c.b);

      if (i < longitudinal && j < radial) {
        const a0 = i * (radial + 1) + j;
        const b0 = a0 + radial + 1;
        indices.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createFinGeometry(rootLeading, rootTrailing, tip, bulge = 0.08, thickness = 0.075, steps = 18) {
  // A lofted, cambered fin: full chord at root, narrowing continuously to a rounded tip.
  const le = new THREE.Vector3(...rootLeading);
  const te = new THREE.Vector3(...rootTrailing);
  const tp = new THREE.Vector3(...tip);
  const chord = te.clone().sub(le);
  const center = le.clone().add(te).multiplyScalar(0.5);
  const positions = [];
  const indices = [];
  const rows = steps + 1;
  const cols = 12;

  for (let side = 0; side < 2; side++) {
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const spanPoint = center.clone().lerp(tp, u);
      const chordScale = Math.pow(1 - u, 0.78) * (1 - 0.035 * u);
      const sweepCenter = spanPoint;
      for (let j = 0; j <= cols; j++) {
        const v = j / cols;
        const chordOffset = (v - 0.5) * chordScale;
        const p = sweepCenter.clone().addScaledVector(chord, chordOffset);
        const camber = Math.sin(Math.PI * v) * Math.sin(Math.PI * u) * bulge;
        p.y += camber + (side === 0 ? 1 : -1) * Math.sin(Math.PI * v) * thickness * (1 - u * 0.45);
        positions.push(p.x, p.y, p.z);
      }
    }
  }

  const layerSize = rows * (cols + 1);
  for (let side = 0; side < 2; side++) {
    const offset = side * layerSize;
    for (let i = 0; i < steps; i++) {
      for (let j = 0; j < cols; j++) {
        const a = offset + i * (cols + 1) + j;
        const b = a + cols + 1;
        if (side === 0) indices.push(a, a + 1, b, a + 1, b + 1, b);
        else indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  // Close the perimeter with thin triangles around the edge.
  const perimeter = [];
  for (let i = 0; i <= steps; i++) perimeter.push(i * (cols + 1), i * (cols + 1) + cols);
  for (let j = 0; j <= cols; j++) perimeter.push(j);
  for (let k = 0; k < perimeter.length; k++) {
    const a = perimeter[k];
    const b = perimeter[(k + 1) % perimeter.length];
    indices.push(a, b, b + layerSize, a, b + layerSize, a + layerSize);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function addFin(group, leading, trailing, tip, options = {}) {
  const mesh = new THREE.Mesh(
    createFinGeometry(leading, trailing, tip, options.bulge, options.thickness, options.steps),
    options.material || finGray
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function addTube(group, points, radius, material, tubularSegments = 20) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const geometry = new THREE.TubeGeometry(curve, tubularSegments, radius, 7, false);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

function addSphere(group, position, scale, material, widthSegments = 20, heightSegments = 14) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, widthSegments, heightSegments),
    material
  );
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function buildMouth(group) {
  // Recessed dark crescent under the rostrum, with a gum ridge and small conical teeth.
  const mouthShape = new THREE.Shape();
  mouthShape.moveTo(-0.62, 0.02);
  mouthShape.quadraticCurveTo(0, -0.34, 0.62, 0.02);
  mouthShape.quadraticCurveTo(0, -0.12, -0.62, 0.02);
  const mouthGeo = new THREE.ShapeGeometry(mouthShape, 24);
  const mouth = new THREE.Mesh(mouthGeo, mouthMaterial);
  mouth.position.set(0, -0.39, 2.66);
  mouth.rotation.x = -0.18;
  group.add(mouth);

  addTube(group, [
    [-0.64, -0.37, 2.64], [-0.34, -0.49, 2.72],
    [0, -0.53, 2.75], [0.34, -0.49, 2.72], [0.64, -0.37, 2.64]
  ], 0.045, gumMaterial, 28);

  const toothGeo = new THREE.ConeGeometry(0.045, 0.13, 7);
  for (let i = 0; i < 11; i++) {
    const x = -0.51 + i * 0.102;
    const tooth = new THREE.Mesh(toothGeo, toothMaterial);
    tooth.position.set(x, -0.455 - 0.07 * (1 - Math.abs(x) / 0.55), 2.715);
    tooth.rotation.z = Math.PI;
    group.add(tooth);
  }
}

function addGillSlits(group, side) {
  const x = side * 0.79;
  for (let i = 0; i < 5; i++) {
    const z = 0.68 - i * 0.19;
    const y = -0.02 - i * 0.012;
    addTube(group, [
      [x * 0.98, y + 0.25, z + 0.035],
      [x * 1.035, y + 0.12, z],
      [x * 1.04, y - 0.08, z - 0.045],
      [x * 0.99, y - 0.23, z - 0.07]
    ], 0.022, finEdge, 12);
  }
}

function addEyes(group, side) {
  const eye = addSphere(group, [side * 0.61, 0.245, 2.04], [0.105, 0.105, 0.105], eyeMaterial);
  eye.rotation.z = side * -0.15;
  addSphere(group, [side * 0.685, 0.255, 2.045], [0.025, 0.034, 0.034], mat(0xb4c0bd, 0.18, 0.2));
}

function addSpiracle(group, side) {
  addSphere(group, [side * 0.79, 0.16, 1.45], [0.055, 0.028, 0.09], darkMaterial, 12, 8);
}

function registerDeformation(group) {
  group.userData.deformMeshes = [];
  group.traverse(object => {
    if (!object.isMesh || !object.geometry?.attributes?.position) return;
    const geometry = object.geometry;
    const position = geometry.attributes.position;
    geometry.userData.basePositions = position.array.slice();
    group.userData.deformMeshes.push({ geometry, base: geometry.userData.basePositions });
  });
}

export function createShark(options = {}) {
  const config = { ...DEFAULTS, ...options };
  const shark = new THREE.Group();
  shark.name = 'GreatWhiteShark';
  shark.userData.animationAmplitude = config.animationAmplitude;
  shark.userData.animationFrequency = config.animationFrequency;

  const body = new THREE.Mesh(makeBodyGeometry(config), grayMaterial);
  body.name = 'CountershadedOrganicBody';
  body.castShadow = true;
  body.receiveShadow = true;
  shark.add(body);

  // Main dorsal fin and smaller second dorsal fin.
  addFin(shark,
    [-0.02, 0.66, -0.18], [-0.02, 0.68, -1.42], [0, 1.78, -0.88],
    { bulge: 0.12, thickness: 0.10, steps: 24 });
  addFin(shark,
    [-0.01, 0.34, -2.25], [-0.01, 0.36, -2.82], [0, 0.76, -2.63],
    { bulge: 0.035, thickness: 0.045, steps: 14 });

  // Broad swept pectoral fins, mirrored across the centerline.
  for (const side of [-1, 1]) {
    addFin(shark,
      [side * 0.62, -0.28, 0.66],
      [side * 0.72, -0.36, -0.45],
      [side * 2.62, -0.60, -1.18],
      { bulge: 0.16, thickness: 0.12, steps: 25 });
  }

  // Pelvic fins and small anal fin near the caudal peduncle.
  for (const side of [-1, 1]) {
    addFin(shark,
      [side * 0.36, -0.38, -1.72],
      [side * 0.39, -0.40, -2.55],
      [side * 1.02, -0.49, -2.48],
      { bulge: 0.045, thickness: 0.055, steps: 16 });
  }
  addFin(shark,
    [0, -0.37, -2.55], [0, -0.38, -3.18], [0, -0.82, -2.95],
    { bulge: 0.025, thickness: 0.035, steps: 14 });

  // Crescent caudal fin: larger upper lobe and shorter lower lobe.
  addFin(shark,
    [0, 0.10, -3.58], [0, -0.08, -4.08], [0, 1.55, -4.30],
    { bulge: 0.10, thickness: 0.095, steps: 26 });
  addFin(shark,
    [0, 0.04, -3.62], [0, -0.10, -4.08], [0, -1.12, -4.22],
    { bulge: 0.08, thickness: 0.085, steps: 22 });

  // Fin leading-edge accents, subtle and narrow.
  addTube(shark, [[0, 1.73, -0.88], [0, 1.25, -0.60], [0, 0.72, -0.18]], 0.018, finEdge, 16);

  for (const side of [-1, 1]) {
    addEyes(shark, side);
    addGillSlits(shark, side);
    addSpiracle(shark, side);
    // Subtle nostril pair close to the rostrum.
    addSphere(shark, [side * 0.24, -0.055, 2.82], [0.055, 0.025, 0.085], darkMaterial, 12, 8);
  }

  buildMouth(shark);

  // Small lateral mouth-corner creases.
  for (const side of [-1, 1]) {
    addTube(shark, [
      [side * 0.58, -0.31, 2.62],
      [side * 0.70, -0.25, 2.52],
      [side * 0.72, -0.14, 2.40]
    ], 0.018, finEdge, 12);
  }

  shark.userData.forwardAxis = '+Z';
  registerDeformation(shark);
  return shark;
}

export function updateShark(shark, time, options = {}) {
  if (!shark?.userData?.deformMeshes) return;
  const amplitude = options.amplitude ?? shark.userData.animationAmplitude ?? DEFAULTS.animationAmplitude;
  const frequency = options.frequency ?? shark.userData.animationFrequency ?? DEFAULTS.animationFrequency;
  const meshes = shark.userData.deformMeshes;

  for (const entry of meshes) {
    const position = entry.geometry.attributes.position;
    const base = entry.base;
    for (let i = 0; i < position.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      const z = base[i * 3 + 2];
      // Swimming wave grows toward the tail; a second harmonic gives a soft traveling flex.
      const tailWeight = smoothstep(-0.45, -4.25, z);
      const phase = time * frequency + z * 0.92;
      const bend = amplitude * tailWeight *
        (Math.sin(phase) + 0.18 * Math.sin(phase * 2.0 + 0.6));
      position.setXYZ(i, x + bend, y, z);
    }
    position.needsUpdate = true;
    entry.geometry.computeVertexNormals();
    entry.geometry.computeBoundingSphere();
  }
}