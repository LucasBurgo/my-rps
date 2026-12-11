import * as THREE from "../vendor/three/three.module.js";
export { createSoldierArms } from "./hands.js";

function block(parent, size, position, surface, name = "") {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), surface);
  mesh.name = name;
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

function tube(parent, radius, length, position, surface, axis = "z", name = "") {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 16), surface);
  mesh.name = name;
  mesh.position.set(...position);
  if (axis === "z") mesh.rotation.x = Math.PI / 2;
  if (axis === "x") mesh.rotation.z = Math.PI / 2;
  parent.add(mesh);
  return mesh;
}

function ring(parent, radius, thickness, position, surface, name) {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, thickness, 7, 18), surface);
  mesh.name = name;
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

// Beveled side profiles give the stock a continuous wrist and rounded butt.
function stockProfile(parent, points, width, surface, name) {
  const shape = new THREE.Shape();
  points.forEach(([z, y], index) => {
    if (index === 0) shape.moveTo(-z, y);
    else shape.lineTo(-z, y);
  });
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width, bevelEnabled: true, bevelSize: 0.004,
    bevelThickness: 0.004, bevelSegments: 3, steps: 1,
  });
  geometry.translate(0, 0, -width / 2);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.name = name;
  mesh.rotation.y = Math.PI / 2;
  parent.add(mesh);
  return mesh;
}

function walnutTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#68452d";
  ctx.fillRect(0, 0, 256, 128);
  for (let line = 0; line < 70; line += 1) {
    const y = line * 1.91;
    ctx.strokeStyle = line % 3 ? "rgba(30,17,10,.20)" : "rgba(202,151,91,.19)";
    ctx.lineWidth = line % 4 ? 0.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(line) * 5, 165, y - 3, 256, y + 2);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3.6, 1.5);
  return texture;
}

function triggerGuard(parent, points, surface, name) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)), true);
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.0045, 6, true), surface);
  mesh.name = name;
  parent.add(mesh);
}

function clipModel(parent, name, surfaces) {
  const group = new THREE.Group();
  group.name = name;
  group.visible = false;
  group.position.set(0, 0.12, -0.03);
  parent.add(group);
  block(group, [0.051, 0.005, 0.042], [0, -0.029, 0.012], surfaces.steel);
  for (const x of [-0.025, 0.025]) {
    block(group, [0.004, 0.055, 0.042], [x, -0.003, 0.012], surfaces.steel);
  }
  block(group, [0.048, 0.044, 0.003], [0, -0.005, 0.034], surfaces.dark);
  const rounds = [];
  for (let index = 0; index < 8; index += 1) {
    const cartridge = new THREE.Group();
    cartridge.name = `${name}-cartridge-${index + 1}`;
    cartridge.position.set(index % 2 ? 0.012 : -0.012, -0.020 + Math.floor(index / 2) * 0.012, 0);
    group.add(cartridge);
    tube(cartridge, 0.0054, 0.057, [0, 0, 0.005], surfaces.brass);
    const bullet = new THREE.Mesh(new THREE.ConeGeometry(0.0053, 0.019, 10), surfaces.copper);
    bullet.rotation.x = -Math.PI / 2;
    bullet.position.z = -0.033;
    cartridge.add(bullet);
    tube(cartridge, 0.006, 0.002, [0, 0, 0.034], surfaces.brass);
    rounds.push(cartridge);
  }
  return { group, rounds };
}

function gripAnchor(group, name, pose) {
  const anchor = new THREE.Object3D();
  anchor.name = name;
  anchor.position.set(...pose.position);
  anchor.rotation.set(...pose.rotation);
  group.add(anchor);
  return anchor;
}

// Original game meshes informed by museum photographs and period diagrams.
// Mechanical parts are separate so the first-person animator can move them.
export function createWeaponModel(id) {
  const group = new THREE.Group();
  group.name = `weapon-${id}`;
  const surfaces = {
    steel: new THREE.MeshStandardMaterial({ color: "#48504e", metalness: 0.65, roughness: 0.48 }),
    dark: new THREE.MeshStandardMaterial({ color: "#1d2424", metalness: 0.45, roughness: 0.66 }),
    edge: new THREE.MeshStandardMaterial({ color: "#646c66", metalness: 0.7, roughness: 0.40 }),
    brass: new THREE.MeshStandardMaterial({ color: "#baa163", metalness: 0.65, roughness: 0.35 }),
    copper: new THREE.MeshStandardMaterial({ color: "#a76d43", metalness: 0.6, roughness: 0.42 }),
  };
  const { steel, dark, edge } = surfaces;
  let magazine = null;
  let replacementMagazine = null;
  let clip = null;
  let ejectedClip = null;
  let clipRounds = [];
  let ejectedClipRounds = [];
  let muzzle;
  const bolt = new THREE.Group();
  bolt.name = `${id}-bolt`;
  group.add(bolt);
  const boltTravel = id === "m1911" ? 0.055 : 0.085;
  const magazineContact = id === "m1911"
    ? new THREE.Vector3(-0.022, -0.032, 0.018)
    : new THREE.Vector3(-0.1275, 0.038, 0.035);
  let magazineRest;
  let magazineRemoval;
  const grips = {
    right: { position: [0.06, -0.10, id === "sten" ? 0.085 : 0.13], rotation: [0, Math.PI / 2, 0] },
    left: id === "sten"
      ? { position: [-0.2125, 0.078, -0.045], rotation: [-Math.PI / 2, 0, 0] }
      : { position: [-0.045, -0.062, -0.31], rotation: [Math.PI / 2, 0, -Math.PI / 2] },
  };

  if (id === "m1911") {
    grips.right = { position: [0.023, -0.063, 0.043], rotation: [-Math.PI / 2, Math.PI / 2, 0] };
    grips.left = { position: [-0.024, -0.066, 0.012], rotation: [-Math.PI / 2, -Math.PI / 2, 0] };
  }

  if (id === "m1911") {
    // Original WWII M1911A1 profile: short flat slide, exposed hammer, narrow
    // sights and brown grip panels. The barrel and reciprocating slide are separate.
    const gripPanel = new THREE.MeshStandardMaterial({ color: "#694733", map: walnutTexture(), roughness: 0.86 });
    stockProfile(group, [[-0.105, 0.018], [-0.105, -0.005], [-0.012, -0.008],
      [0.048, -0.113], [0.022, -0.125], [-0.022, -0.018], [0.027, 0.019]],
    0.027, steel, "m1911-frame");
    for (const side of [-1, 1]) {
      const panel = stockProfile(group, [[0.004, -0.031], [0.035, -0.103],
        [0.021, -0.113], [-0.009, -0.039]], 0.0045, gripPanel, `m1911-grip-panel-${side}`);
      panel.position.x = side * 0.017;
      for (const [y, z] of [[-0.045, 0.002], [-0.096, 0.024]]) {
        tube(group, 0.003, 0.003, [side * 0.021, y, z], dark, "x", "m1911-grip-screw");
      }
      // Fine checkering reads as a textured panel rather than oversized ridges.
      for (let line = 0; line < 9; line += 1) {
        block(group, [0.001, 0.0015, 0.021], [side * 0.020, -0.046 - line * 0.006, 0.003 + line * 0.0025], dark);
      }
    }
    const slide = stockProfile(bolt, [[-0.194, 0.034], [-0.194, 0.067], [-0.174, 0.075],
      [0.020, 0.075], [0.026, 0.049], [0.020, 0.027], [-0.186, 0.027]], 0.033, steel, "m1911-slide");
    slide.userData.operatingPart = "slide";
    for (const side of [-1, 1]) {
      for (let notch = 0; notch < 7; notch += 1) {
        block(bolt, [0.0018, 0.029, 0.0018], [side * 0.020, 0.051, -0.012 + notch * 0.004], dark, "m1911-rear-serration");
      }
    }
    block(bolt, [0.0018, 0.017, 0.038], [0.020, 0.058, -0.061], dark, "m1911-ejection-port");
    block(group, [0.0022, 0.009, 0.029], [0.021, 0.058, -0.061], edge, "m1911-chamber-hood");
    tube(group, 0.0061, 0.198, [0, 0.048, -0.104], dark, "z", "m1911-barrel");
    ring(bolt, 0.0095, 0.0034, [0, 0.048, -0.199], edge, "m1911-barrel-bushing");
    tube(group, 0.0045, 0.007, [0, 0.048, -0.205], dark, "z", "m1911-muzzle");
    tube(bolt, 0.0055, 0.045, [0, 0.026, -0.172], steel, "z", "m1911-recoil-plug");
    block(bolt, [0.003, 0.010, 0.008], [0, 0.081, -0.177], dark, "m1911-front-sight");
    for (const side of [-1, 1]) block(bolt, [0.005, 0.009, 0.006], [side * 0.006, 0.080, 0.011], dark, "m1911-rear-sight");
    block(group, [0.013, 0.013, 0.028], [0, 0.060, 0.039], dark, "m1911-hammer").rotation.x = -0.5;
    block(group, [0.025, 0.009, 0.026], [0, 0.005, 0.041], steel, "m1911-grip-safety");
    block(group, [0.006, 0.008, 0.024], [-0.019, 0.019, 0.012], dark, "m1911-thumb-safety");
    block(group, [0.005, 0.006, 0.034], [-0.020, 0.013, -0.041], edge, "m1911-slide-stop");
    triggerGuard(group, [[0, -0.006, -0.022], [0, -0.014, -0.059],
      [0, -0.047, -0.058], [0, -0.057, -0.022], [0, -0.036, -0.007]], steel, "m1911-trigger-guard");
    block(group, [0.008, 0.020, 0.009], [0, -0.026, -0.032], dark, "m1911-trigger").rotation.x = -0.12;
    tube(group, 0.0037, 0.003, [-0.020, -0.020, 0.003], dark, "x", "m1911-magazine-release");
    magazine = new THREE.Group();
    magazine.name = "m1911-magazine";
    magazine.position.set(0, -0.066, 0.017);
    magazine.rotation.x = -0.27;
    block(magazine, [0.016, 0.105, 0.026], [0, -0.004, 0], edge, "m1911-magazine-body");
    block(magazine, [0.023, 0.005, 0.032], [0, -0.059, 0], dark, "m1911-magazine-floorplate");
    for (let hole = 0; hole < 6; hole += 1) {
      tube(magazine, 0.0015, 0.0006, [-0.0083, 0.028 - hole * 0.012, 0], dark, "x", "m1911-witness-hole");
    }
    group.add(magazine);
    magazineRemoval = new THREE.Vector3(0, -0.145, 0.040);
    muzzle = new THREE.Vector3(0, 0.048, -0.211);
  } else if (id === "sten") {
    // Mk II: compact tubular receiver, left magazine, barrel-nut support grip.
    tube(group, 0.042, 0.08, [0, 0.04, -0.14], steel, "z", "sten-receiver-front");
    tube(group, 0.042, 0.21, [0, 0.04, 0.085], steel, "z", "sten-receiver-rear");
    const portSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.08, 18, 1,
      true, Math.PI / 2 + 0.5, Math.PI * 2 - 1), steel);
    portSleeve.name = "sten-open-ejection-port";
    portSleeve.rotation.x = Math.PI / 2;
    portSleeve.position.set(0, 0.04, -0.06);
    group.add(portSleeve);
    tube(group, 0.045, 0.087, [0, 0.04, -0.226], dark, "z", "sten-barrel-nut");
    for (let ridge = 0; ridge < 6; ridge += 1) {
      tube(group, 0.046, 0.003, [0, 0.04, -0.190 - ridge * 0.014], edge);
    }
    tube(group, 0.034, 0.09, [0, 0.04, -0.316], steel, "z", "sten-barrel-sleeve");
    tube(group, 0.017, 0.11, [0, 0.04, -0.413], dark);
    tube(group, 0.023, 0.025, [0, 0.04, -0.473], steel, "z", "sten-muzzle");
    for (const z of [-0.29, -0.32, -0.345]) {
      for (const side of [-1, 1]) {
        block(group, [0.003, 0.014, 0.017], [side * 0.032, 0.054, z], dark);
      }
    }
    block(group, [0.004, 0.010, 0.125], [0.043, 0.03, -0.006], dark, "sten-bolt-slot");
    block(group, [0.085, 0.065, 0.09], [-0.055, 0.04, -0.08], dark, "sten-magazine-housing");
    magazine = new THREE.Group();
    magazine.name = "sten-magazine";
    magazine.position.set(-0.085, 0.04, -0.08);
    block(magazine, [0.255, 0.046, 0.069], [-0.1275, 0, 0], steel, "sten-magazine-body");
    block(magazine, [0.012, 0.055, 0.076], [-0.257, 0, 0], dark);
    for (const z of [-0.025, 0.025]) {
      block(magazine, [0.21, 0.003, 0.005], [-0.13, 0.024, z], edge);
    }
    group.add(magazine);
    gripAnchor(magazine, "magazine-grip-anchor", { position: magazineContact.toArray(), rotation: [0, 0, 0] });
    stockProfile(group, [[0.12, 0.01], [0.16, -0.02], [0.15, -0.16], [0.10, -0.17], [0.085, -0.02]], 0.036, dark, "sten-trigger-cover");
    triggerGuard(group, [[0, -0.025, 0.095], [0, -0.080, 0.11], [0, -0.10, 0.045], [0, -0.06, -0.005], [0, -0.025, 0.005]], steel, "sten-trigger-guard");
    block(group, [0.008, 0.036, 0.010], [0, -0.047, 0.031], dark, "sten-trigger").rotation.x = -0.3;
    for (const x of [-0.026, 0.026]) tube(group, 0.010, 0.18, [x, 0.004, 0.24], steel);
    tube(group, 0.011, 0.13, [0, -0.035, 0.335], steel, "y", "sten-buttplate");
    block(group, [0.064, 0.13, 0.012], [0, -0.035, 0.337], dark);
    block(group, [0.018, 0.037, 0.022], [0, 0.089, -0.345], dark);
    ring(group, 0.012, 0.0035, [0, 0.104, 0.145], dark, "sten-rear-sight");
    bolt.position.set(0, 0.04, -0.065);
    tube(bolt, 0.036, 0.09, [0, 0, 0], edge);
    tube(bolt, 0.008, 0.050, [0.049, -0.012, 0.014], steel, "x", "sten-cocking-handle");
    tube(bolt, 0.011, 0.016, [0.074, -0.012, 0.014], dark, "x");
    muzzle = new THREE.Vector3(0, 0.04, -0.488);
    magazineRemoval = new THREE.Vector3(-0.27, 0, 0);
  } else {
    const walnut = new THREE.MeshStandardMaterial({ color: "#b9956d", map: walnutTexture(), roughness: 0.82, metalness: 0 });
    stockProfile(group, [[0.12, 0.012], [0.20, 0.001], [0.25, -0.020], [0.38, -0.018], [0.41, -0.05], [0.41, -0.155], [0.35, -0.173], [0.24, -0.105], [0.17, -0.125], [0.12, -0.073]], 0.084, walnut, "garand-walnut-stock");
    stockProfile(group, [[-0.16, 0.006], [-0.18, -0.050], [-0.52, -0.048], [-0.55, -0.015], [-0.54, 0.030]], 0.077, walnut, "garand-lower-handguard");
    stockProfile(group, [[-0.21, 0.035], [-0.22, 0.063], [-0.47, 0.062], [-0.52, 0.035]], 0.065, walnut, "garand-upper-handguard");
    block(group, [0.087, 0.130, 0.012], [0, -0.094, 0.416], dark, "garand-buttplate").rotation.x = -0.04;
    for (const x of [-0.046, 0.046]) block(group, [0.012, 0.072, 0.28], [x, 0.024, -0.022], steel, "garand-receiver-rail");
    block(group, [0.088, 0.012, 0.28], [0, -0.018, -0.022], dark);
    block(group, [0.087, 0.036, 0.025], [0, 0.035, -0.174], steel);
    block(group, [0.10, 0.050, 0.036], [0, 0.044, 0.126], steel);
    tube(group, 0.017, 0.30, [0, 0.045, -0.665], steel, "z", "garand-barrel");
    tube(group, 0.016, 0.25, [0, -0.005, -0.65], dark, "z", "garand-gas-cylinder");
    tube(group, 0.024, 0.024, [0, 0.045, -0.804], dark, "z", "garand-muzzle");
    for (const z of [-0.22, -0.50]) block(group, [0.088, 0.072, 0.016], [0, 0.010, z], steel);
    block(group, [0.016, 0.035, 0.02], [0, 0.085, -0.754], dark);
    for (const x of [-0.017, 0.017]) block(group, [0.006, 0.04, 0.025], [x, 0.081, -0.754], steel);
    ring(group, 0.014, 0.0035, [0, 0.112, 0.138], dark, "garand-rear-aperture");
    for (const x of [-0.039, 0.039]) tube(group, 0.022, 0.013, [x, 0.089, 0.125], steel, "x");
    triggerGuard(group, [[0, -0.031, 0.136], [0, -0.081, 0.148], [0, -0.102, 0.087], [0, -0.077, 0.020], [0, -0.030, 0.033]], steel, "garand-trigger-guard");
    block(group, [0.008, 0.038, 0.009], [0, -0.049, 0.080], dark, "garand-trigger").rotation.x = -0.3;
    const incoming = clipModel(group, "garand-clip", surfaces);
    clip = incoming.group;
    clipRounds = incoming.rounds;
    const outgoing = clipModel(group, "garand-ejected-clip", surfaces);
    ejectedClip = outgoing.group;
    ejectedClipRounds = outgoing.rounds;
    for (const round of ejectedClipRounds) round.visible = false;
    bolt.position.set(0, 0.064, -0.025);
    block(bolt, [0.064, 0.025, 0.105], [0, 0, 0], dark, "garand-bolt-body");
    tube(bolt, 0.009, 0.043, [0.061, -0.006, 0.034], steel, "x", "garand-operating-handle");
    block(bolt, [0.022, 0.013, 0.027], [0.082, -0.005, 0.035], edge);
    muzzle = new THREE.Vector3(0, 0.045, -0.820);
  }

  if (magazine) {
    magazineRest = magazine.position.clone();
    replacementMagazine = magazine.clone(true);
    replacementMagazine.name = `${id}-replacement-magazine`;
    replacementMagazine.visible = false;
    replacementMagazine.userData.replacement = true;
    group.add(replacementMagazine);
    gripAnchor(magazine, "magazine-contact", { position: magazineContact.toArray(), rotation: [0, 0, 0] });
    gripAnchor(replacementMagazine, "replacement-magazine-contact", { position: magazineContact.toArray(), rotation: [0, 0, 0] });
  }

  const boltRest = bolt.position.clone();
  if (id === "sten") bolt.position.z += boltTravel;
  const anchors = {
    right: gripAnchor(group, "grip-anchor-right", grips.right),
    left: gripAnchor(group, "grip-anchor-left", grips.left),
  };
  gripAnchor(group, "trigger-contact", { position: id === "m1911" ? [0.008, -0.026, -0.032]
    : [0.008, -0.054, id === "sten" ? 0.031 : 0.080], rotation: [0, 0, 0] });
  return { group, muzzle, magazine, replacementMagazine, magazineRest, magazineRemoval,
    clip, clipRounds, ejectedClip, ejectedClipRounds, bolt, boltRest, boltTravel, grips, anchors, magazineContact };
}
