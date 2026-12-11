import * as THREE from "../vendor/three/three.module.js";
import { createSoldierArms, createWeaponModel } from "./weapon-visuals.js";
import { createZombieVisual, createGroundDisturbance } from "./zombie-visuals.js";
import { WALL_BUYS, WEAPONS } from "./combat.js";

// Everything in the room is made here: no models, image downloads, or game assets.
export function createRoomScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.10;
  // Diffuse lighting and texture detail keep this room inexpensive to render.
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#1b272d");
  scene.fog = new THREE.Fog("#1b272d", 14, 42);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.045, 65);
  camera.position.set(0, 1.65, 3);
  camera.rotation.order = "YXZ";
  scene.add(camera);

  let seed = 714;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const makeTexture = (size, paint, repeatX = 1, repeatY = 1) => {
    const image = document.createElement("canvas");
    image.width = size;
    image.height = size;
    const ctx = image.getContext("2d");
    paint(ctx, size);
    const texture = new THREE.CanvasTexture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
    return texture;
  };
  const grain = (ctx, size, count, alpha = 0.1) => {
    for (let i = 0; i < count; i += 1) {
      ctx.fillStyle = random() > 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(230,224,205,${alpha})`;
      ctx.fillRect(random() * size, random() * size, 1 + random() * 3, 1 + random() * 3);
    }
  };
  const brickTexture = makeTexture(512, (ctx, size) => {
    ctx.fillStyle = "#393a33";
    ctx.fillRect(0, 0, size, size);
    for (let row = 0; row < 8; row += 1) {
      for (let col = -1; col < 5; col += 1) {
        const shade = Math.floor(58 + random() * 26);
        ctx.fillStyle = `rgb(${shade + 20},${shade + 5},${shade - 6})`;
        ctx.fillRect(col * 128 + (row % 2) * 64 + 3, row * 64 + 3, 122, 58);
        ctx.fillStyle = "rgba(201,190,157,.10)";
        ctx.fillRect(col * 128 + (row % 2) * 64 + 3, row * 64 + 3, 122, 3);
      }
    }
    grain(ctx, size, 13000, 0.06);
  }, 3, 1);
  const concreteTexture = makeTexture(512, (ctx, size) => {
    ctx.fillStyle = "#86867a";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 70; i += 1) {
      const x = random() * size;
      const y = random() * size;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, 12 + random() * 90);
      gradient.addColorStop(0, "rgba(31,38,32,.08)");
      gradient.addColorStop(1, "rgba(31,38,32,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
    }
    grain(ctx, size, 18000, 0.045);
    ctx.strokeStyle = "rgba(31,34,31,.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 350);
    ctx.lineTo(92, 331);
    ctx.lineTo(120, 345);
    ctx.lineTo(180, 309);
    ctx.stroke();
  }, 3, 2);
  const floorTexture = makeTexture(1024, (ctx, size) => {
    ctx.fillStyle = "#696d64";
    ctx.fillRect(0, 0, size, size);
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const shade = Math.floor(88 + random() * 25);
        ctx.fillStyle = `rgb(${shade},${shade + 3},${shade - 5})`;
        ctx.fillRect(col * 256 + 2, row * 256 + 2, 252, 252);
      }
    }
    grain(ctx, size, 30000, 0.04);
    for (let i = 0; i < 30; i += 1) {
      const x = random() * size;
      const y = random() * size;
      const patch = ctx.createRadialGradient(x, y, 0, x, y, 30 + random() * 90);
      patch.addColorStop(0, "rgba(17,25,23,.17)");
      patch.addColorStop(1, "rgba(17,25,23,0)");
      ctx.fillStyle = patch;
      ctx.fillRect(0, 0, size, size);
    }
  }, 2, 2);
  const woodTexture = makeTexture(512, (ctx, size) => {
    ctx.fillStyle = "#755337";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 150; i += 1) {
      const y = random() * size;
      ctx.strokeStyle = random() > 0.5 ? "rgba(31,22,14,.35)" : "rgba(193,159,102,.3)";
      ctx.lineWidth = 0.5 + random() * 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(150, y - 8, 260, y + 10, size, y + random() * 4);
      ctx.stroke();
    }
    grain(ctx, size, 4000, 0.09);
  });

  const material = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const concrete = material("#adb9b9", { map: concreteTexture });
  const brick = material("#a7a9a3", { map: brickTexture });
  const floor = material("#a8b3ad", { map: floorTexture });
  const wood = material("#d2bd9d", { map: woodTexture });
  const iron = material("#303d3a");
  const darkIron = material("#1c2424");
  const rust = material("#665344");
  const trim = material("#4d5750");
  const box = (w, h, d, mat, x, y, z, parent = scene) => {
    const object = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  };
  const cylinder = (top, bottom, height, mat, x, y, z, parent = scene, segments = 12) => {
    const object = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments), mat);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  };
  const sign = (text, subtext, width, height, x, y, z, rotation = 0, color = "#c5c4ac") => {
    const texture = makeTexture(512, (ctx, size) => {
      ctx.fillStyle = "#28362f";
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = "#727e69";
      ctx.lineWidth = 6;
      ctx.strokeRect(14, 14, size - 28, size - 28);
      ctx.fillStyle = color;
      ctx.font = "bold 58px monospace";
      ctx.textAlign = "center";
      ctx.fillText(text, 256, 232);
      ctx.font = "26px monospace";
      ctx.fillText(subtext, 256, 294);
      grain(ctx, size, 2200, 0.12);
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material("#ffffff", { map: texture }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotation;
    scene.add(mesh);
    return mesh;
  };

  box(12.4, 0.25, 10.4, floor, 0, -0.125, 0);
  box(12.4, 0.2, 10.4, concrete, 0, 4.1, 0);
  // The north wall has a real gap, filled only by the timber barricade.
  box(4.4, 4, 0.35, concrete, -3.8, 2, -5);
  box(4.4, 4, 0.35, concrete, 3.8, 2, -5);
  box(3.2, 0.95, 0.35, brick, 0, 0.475, -5);
  box(3.2, 0.95, 0.35, concrete, 0, 3.525, -5);
  box(12.3, 4, 0.35, concrete, 0, 2, 5);
  box(0.35, 4, 10, concrete, -6, 2, 0);
  box(0.35, 4, 10, concrete, 6, 2, 0);
  // Exposed masonry and a narrow painted border wrap the lower room.
  box(4.4, 1.4, 0.025, brick, -3.8, 0.7, -4.81);
  box(4.4, 1.4, 0.025, brick, 3.8, 0.7, -4.81);
  box(11.65, 1.4, 0.025, brick, 0, 0.7, 4.81);
  const leftBrick = box(10, 1.4, 0.025, brick, -5.81, 0.7, 0);
  leftBrick.rotation.y = Math.PI / 2;
  const rightBrick = box(10, 1.4, 0.025, brick, 5.81, 0.7, 0);
  rightBrick.rotation.y = -Math.PI / 2;
  for (const z of [-4.78, 4.78]) box(11.6, 0.055, 0.055, trim, 0, 1.43, z);
  for (const x of [-5.78, 5.78]) box(0.055, 0.055, 9.6, trim, x, 1.43, 0);
  for (const x of [-4, 0, 4]) {
    box(0.2, 0.27, 9.8, iron, x, 3.88, 0);
    for (const z of [-4.77, 4.77]) box(0.22, 0.45, 0.13, iron, x, 3.64, z);
  }
  for (const x of [-5.76, 5.76]) box(0.13, 0.15, 9.8, rust, x, 3.48, 0);

  // Thick frame, sill, and mismatched planks with dark nail heads.
  for (const x of [-1.65, 1.65]) box(0.19, 2.28, 0.3, wood, x, 2, -4.95);
  box(3.52, 0.16, 0.5, wood, 0, 3.1, -4.92);
  box(3.6, 0.17, 0.57, concrete, 0, 0.98, -4.85);
  const boards = [
    [-0.03, 1.29, -0.055, 3.36, 0.25],
    [0.04, 1.83, 0.065, 3.45, 0.29],
    [-0.04, 2.42, -0.1, 3.32, 0.3],
    [0, 2.86, 0.03, 3.42, 0.22],
    [-0.03, 2.08, 0.53, 3.65, 0.2],
  ];
  const planks = [];
  for (const [x, y, angle, width, height] of boards) {
    const plank = box(width, height, 0.12, wood, x, y, -4.94);
    plank.name = `barricade-board-${planks.length + 1}`;
    plank.rotation.z = angle;
    planks.push({ mesh: plank, origin: plank.position.clone(), angle, removedAt: null });
    for (const end of [-1, 1]) {
      const nail = new THREE.Mesh(new THREE.SphereGeometry(0.018, 7, 5), darkIron);
      nail.position.set(end * (width / 2 - 0.15), 0.015, 0.066);
      nail.scale.z = 0.3;
      plank.add(nail);
    }
  }
  sign("KEEP CLEAR", "OBSERVATION POST", 1.15, 0.58, 3.5, 3.05, -4.8);
  sign("SECTOR 07", "FIELD OPERATIONS", 1.25, 0.65, -3.5, 3.05, -4.8);

  // Outdoor silhouettes are original geometry, visible between the boards.
  box(40, 0.2, 28, material("#19272a"), 0, -0.1, -19);
  const outside = material("#152522");
  for (let i = 0; i < 18; i += 1) {
    const x = -15 + random() * 30;
    const z = -9 - random() * 20;
    const height = 5 + random() * 8;
    cylinder(0.12, 0.2, height, outside, x, height / 2, z);
    for (let layer = 0; layer < 3; layer += 1) {
      const tree = new THREE.Mesh(new THREE.ConeGeometry(1.3 - layer * 0.25, height * 0.55, 7), outside);
      tree.position.set(x, height * (0.48 + layer * 0.15), z);
      scene.add(tree);
    }
  }
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.65, 24, 16), new THREE.MeshBasicMaterial({ color: "#b8d2d0" }));
  moon.position.set(4, 9, -28);
  scene.add(moon);

  // Shallow perimeter fittings leave the whole playable floor unobstructed.
  for (const x of [-5.81, 5.81]) {
    for (const z of [-3.8, 1.6, 4.4]) {
      const conduit = cylinder(0.045, 0.045, 3.5, rust, x, 1.78, z);
      conduit.castShadow = false;
      for (const y of [0.5, 1.7, 3.1]) box(0.1, 0.08, 0.12, iron, x, y, z);
    }
  }
  for (let i = 0; i < 11; i += 1) {
    cylinder(0.045, 0.045, 0.63, trim, 5.72, 0.53, -2.2 + i * 0.12);
  }
  const radiatorTop = cylinder(0.045, 0.045, 1.35, trim, 5.72, 0.85, -1.6);
  radiatorTop.rotation.x = Math.PI / 2;
  const radiatorBottom = cylinder(0.045, 0.045, 1.35, trim, 5.72, 0.2, -1.6);
  radiatorBottom.rotation.x = Math.PI / 2;
  const electrical = box(0.16, 0.62, 0.5, iron, -5.72, 2.75, 0.2);
  box(0.025, 0.15, 0.08, darkIron, -5.62, 2.75, 0.35);
  electrical.castShadow = false;
  sign("POWER", "AUXILIARY", 0.6, 0.3, -5.76, 2.15, 0.2, Math.PI / 2);
  // A closed service door belongs to the room shell, not a new interaction.
  box(1.65, 2.7, 0.025, iron, 1.4, 1.35, 4.81);
  for (const x of [0.52, 2.28]) box(0.08, 2.82, 0.05, darkIron, x, 1.41, 4.81);
  box(1.84, 0.1, 0.05, darkIron, 1.4, 2.8, 4.81);
  box(0.18, 0.055, 0.05, rust, 0.79, 1.28, 4.79);
  sign("SEALED", "MAINTENANCE", 0.65, 0.35, 1.4, 2, 4.79, Math.PI);
  // Old shelves are recessed into the wall clearance, not loose floor obstacles.
  for (const y of [0.6, 1.05]) {
    box(0.22, 0.045, 2, wood, -5.72, y, 3.1);
    for (const z of [2.5, 3.4]) {
      box(0.18, 0.28, 0.55, material("#58604a"), -5.72, y + 0.16, z);
      box(0.19, 0.025, 0.56, iron, -5.72, y + 0.3, z);
    }
  }

  scene.add(new THREE.HemisphereLight("#b2c5cb", "#3e484a", 1.05));
  const windowLight = new THREE.PointLight("#a7d4f0", 38, 15, 2);
  windowLight.position.set(0, 2.3, -5.4);
  scene.add(windowLight);
  const fillLight = new THREE.PointLight("#b9c8ce", 9, 13, 2);
  fillLight.position.set(0, 2.8, 1);
  scene.add(fillLight);
  for (const [x, z] of [[-2.4, -0.8], [2.6, 2.3]]) {
    cylinder(0.018, 0.018, 0.5, darkIron, x, 3.65, z);
    const shade = cylinder(0.13, 0.34, 0.14, iron, x, 3.35, z);
    shade.castShadow = false;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshBasicMaterial({ color: "#ffe1a1" }));
    bulb.position.set(x, 3.25, z);
    scene.add(bulb);
    const lamp = new THREE.PointLight("#ffdfb7", 30, 13, 2);
    lamp.position.set(x, 3.15, z);
    scene.add(lamp);
  }

  // The plaque stays behind the playable camera boundary; the raised display
  // model is above eye height so it does not intersect a soldier beside it.
  for (const wall of WALL_BUYS) {
    box(2.2, 1.45, 0.045, darkIron, wall.x, 1.65, wall.z - 0.09);
    const wallLabel = makeTexture(512, (ctx, size) => {
    ctx.fillStyle = "#26352d";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "#b5d0a2";
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.textAlign = "center";
    ctx.fillStyle = "#d8e8bf";
    ctx.font = "bold 54px monospace";
    ctx.fillText(WEAPONS[wall.weaponId].name.toUpperCase(), 256, 365);
    ctx.font = "bold 40px monospace";
    ctx.fillText(`${wall.price} POINTS`, 256, 442);
  });
  const plaqueFace = new THREE.Mesh(
    new THREE.PlaneGeometry(2.12, 1.39),
    new THREE.MeshBasicMaterial({ map: wallLabel, color: "#ffffff" }),
  );
  plaqueFace.position.set(wall.x, 1.65, wall.z - 0.061);
  scene.add(plaqueFace);
  const wallWeapon = createWeaponModel(wall.weaponId).group;
  wallWeapon.name = `${wall.weaponId}-wall-display`;
  wallWeapon.position.set(wall.x, 2.15, wall.z - 0.03);
  wallWeapon.rotation.y = Math.PI / 2;
  wallWeapon.scale.setScalar(1.15);
  const wallGunSurface = new THREE.MeshLambertMaterial({ color: "#d2debd", emissive: "#34432e" });
  const displayMaterials = new Set();
  wallWeapon.traverse((object) => {
    if (object.isMesh) {
      displayMaterials.add(object.material);
      object.material = wallGunSurface;
    }
  });
  const displayTextures = new Set();
  for (const surface of displayMaterials) {
    for (const value of Object.values(surface)) if (value?.isTexture) displayTextures.add(value);
    surface.dispose();
  }
  for (const texture of displayTextures) texture.dispose();
  scene.add(wallWeapon);
  }

  // Soft contact shading adds depth without per-frame shadow maps.
  const contactTexture = makeTexture(128, (ctx, size) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, size);
    gradient.addColorStop(0, "rgba(0,0,0,.75)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
  const contactMaterial = new THREE.MeshBasicMaterial({ map: contactTexture, transparent: true, opacity: 0.28, depthWrite: false });
  for (const [x, z, width, rotation] of [[0, -4.72, 11.6, 0], [0, 4.72, 11.6, Math.PI], [-5.72, 0, 9.4, Math.PI / 2], [5.72, 0, 9.4, -Math.PI / 2]]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.65), contactMaterial);
    strip.position.set(x, 0.006, z);
    strip.rotation.set(-Math.PI / 2, 0, rotation);
    strip.userData.blocksShots = false;
    scene.add(strip);
  }
  const dustPositions = new Float32Array(72 * 3);
  for (let point = 0; point < 72; point += 1) {
    dustPositions[point * 3] = (random() - 0.5) * 3.1;
    dustPositions[point * 3 + 1] = 0.3 + random() * 2.8;
    dustPositions[point * 3 + 2] = -4.5 + random() * 3.3;
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ color: "#c7c6ac", size: 0.018, transparent: true, opacity: 0.23, depthWrite: false, sizeAttenuation: true }));
  scene.add(dust);

  // Static surfaces and live enemies share the same closest-hit query. Marks
  // and the first-person overlay are deliberately absent from the target list.
  const roomSolids = [];
  scene.traverse((object) => {
    if (object.isMesh && object.visible && object.userData.blocksShots !== false) roomSolids.push(object);
  });
  const undead = new Map();
  const removeVisual = (visual) => {
    const geometries = new Set();
    const materials = new Set();
    for (const root of [visual.group, visual.mound]) {
      scene.remove(root);
      root.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) materials.add(object.material);
      });
    }
    for (const geometry of geometries) geometry.dispose();
    for (const mat of materials) mat.dispose();
  };
  let worldAnimationUntil = -Infinity;
  const syncEncounter = (encounter, time = 0) => {
    const currentIds = new Set(encounter.zombies.map((record) => record.id));
    for (const [id, visual] of undead) {
      if (!currentIds.has(id)) {
        removeVisual(visual);
        undead.delete(id);
      }
    }
    const removed = 5 - encounter.boardsRemaining;
    for (let index = 0; index < planks.length; index += 1) {
      const plank = planks[index];
      const falling = index < removed;
      plank.mesh.userData.removedBoard = falling;
      if (!falling) {
        plank.removedAt = null;
        plank.mesh.position.copy(plank.origin);
        plank.mesh.rotation.set(0, 0, plank.angle);
        continue;
      }
      if (plank.removedAt === null) {
        plank.removedAt = time;
        worldAnimationUntil = time + 0.85;
      }
      const drop = THREE.MathUtils.clamp((time - plank.removedAt) / 0.75, 0, 1);
      plank.mesh.position.set(plank.origin.x + index * 0.035,
        THREE.MathUtils.lerp(plank.origin.y, 0.075 + index * 0.025, drop * drop),
        THREE.MathUtils.lerp(plank.origin.z, -4.1 + index * 0.11, drop));
      plank.mesh.rotation.set(drop * Math.PI / 2, 0, plank.angle + drop * 0.15);
    }
    for (const [index, record] of encounter.zombies.entries()) {
      let visual = undead.get(record.id);
      if (record.phase === 'dead' && time - record.deathAt > 3) {
        if (visual) {
          removeVisual(visual);
          undead.delete(record.id);
        }
        continue;
      }
      if (!visual) {
        if (record.phase === 'waiting') continue;
        visual = createZombieVisual(index);
        visual.group.name = record.id;
        visual.group.userData.zombieId = record.id;
        for (const mesh of visual.meshes) mesh.userData.zombieId = record.id;
        visual.mound = createGroundDisturbance();
        visual.mound.position.set(record.x, 0, record.z);
        visual.mound.visible = false;
        scene.add(visual.group, visual.mound);
        undead.set(record.id, visual);
      }
      const following = ['chasing', 'attacking'].includes(record.phase);
      const facing = following ? Math.atan2(camera.position.x - record.x, camera.position.z - record.z) : 0;
      // Game Over freezes encounter time. Settle terminal corpses
      // immediately so the last kill cannot remain standing behind the overlay.
      const poseTime = encounter.status === 'lost' && record.phase === 'dead'
        ? Math.max(time, (record.deathAt ?? time) + 0.6) : time;
      visual.pose({ ...record, facing }, poseTime);
      visual.alive = record.health > 0 && record.phase !== 'waiting';
      visual.mound.visible = record.spawnType === 'ground' && record.phase !== 'waiting';
      if (record.phase === 'waiting') visual.mound.position.set(record.x, 0, record.z);
      if (record.phase === 'dead' && visual.previousPhase !== 'dead') {
        worldAnimationUntil = Math.max(worldAnimationUntil, time + 0.6);
      }
      visual.previousPhase = record.phase;
    }
  };
  const blocksShot = (mesh) => {
    for (let ancestor = mesh; ancestor; ancestor = ancestor.parent) {
      if (!ancestor.visible || ancestor.userData.removedBoard) return false;
    }
    return true;
  };
  const raycaster = new THREE.Raycaster();
  raycaster.far = 60;
  const crosshair = new THREE.Vector2(0, 0);
  const impactMarks = [];
  const impactCenter = new THREE.MeshBasicMaterial({ color: "#1c201b", depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const impactRim = new THREE.MeshBasicMaterial({ color: "#9b9b83", transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const addImpact = () => {
    scene.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    raycaster.setFromCamera(crosshair, camera);
    const targets = roomSolids.filter(blocksShot);
    for (const visual of undead.values()) {
      if (visual.alive) targets.push(...visual.meshes.filter(blocksShot));
    }
    const hit = raycaster.intersectObjects(targets, false)[0];
    if (!hit || !hit.face) return null;
    if (hit.object.userData.zombieId) {
      return { zombieId: hit.object.userData.zombieId, zone: hit.object.userData.hitZone };
    }
    const normal = hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
    const mark = new THREE.Group();
    mark.name = "bullet-impact";
    mark.position.copy(hit.point).addScaledVector(normal, 0.004);
    mark.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    mark.add(new THREE.Mesh(new THREE.CircleGeometry(0.014, 7), impactCenter));
    mark.add(new THREE.Mesh(new THREE.RingGeometry(0.014, 0.029, 7), impactRim));
    scene.add(mark);
    impactMarks.push(mark);
    if (impactMarks.length > 24) {
      const oldest = impactMarks.shift();
      scene.remove(oldest);
      oldest.traverse((object) => object.geometry?.dispose());
    }
    return null;
  };

  // A generic soldier's arms remain separate from the animated weapon pivot.
  // A separate pass keeps the first-person model from going through the walls.
  const viewScene = new THREE.Scene();
  const viewCamera = new THREE.PerspectiveCamera(72, 1, 0.045, 10);
  viewScene.add(new THREE.HemisphereLight("#d8e5e7", "#777568", 1.9));
  const viewLight = new THREE.DirectionalLight("#f0e6d8", 1.8);
  viewLight.position.set(-2, 4, 1);
  viewScene.add(viewLight);
  const rimLight = new THREE.DirectionalLight("#bed2dc", 0.55);
  rimLight.position.set(2, 1, -1);
  viewScene.add(rimLight);
  const cameraFill = new THREE.DirectionalLight("#d5e0e5", 0.8);
  cameraFill.position.set(0, -0.1, 2);
  viewScene.add(cameraFill);
  const viewModel = new THREE.Group();
  viewModel.position.set(0.28, -0.32, -0.93);
  viewScene.add(viewModel);
  const arms = createSoldierArms();
  const weaponPivot = new THREE.Group();
  weaponPivot.name = "weapon-animation-pivot";
  viewModel.add(arms.group, weaponPivot);
  const weapons = {
    m1911: createWeaponModel("m1911"),
    garand: createWeaponModel("garand"),
    sten: createWeaponModel("sten"),
  };
  for (const weapon of Object.values(weapons)) weaponPivot.add(weapon.group);
  const stenCockingHandle = weapons.sten.bolt.getObjectByName("sten-cocking-handle");
  // Measure the curled index fingertip in hand space once. Subtracting this
  // offset later places the fingertip on the shaft, rather than the palm origin.
  arms.supportArm.pose(new THREE.Vector3(), new THREE.Quaternion(), 0.76, { mode: "sten-side" });
  const cockingFingerOffset = new THREE.Vector3();
  arms.supportArm.hand.getObjectByName("left-index-tip").getWorldPosition(cockingFingerOffset);
  arms.supportArm.hand.worldToLocal(cockingFingerOffset);
  arms.rightArm.pose(new THREE.Vector3(), new THREE.Quaternion(), 0.54, { mode: "clip" });
  const clipThumbOffset = new THREE.Vector3();
  arms.rightArm.hand.getObjectByName("right-thumb-tip").getWorldPosition(clipThumbOffset);
  arms.rightArm.hand.worldToLocal(clipThumbOffset);
  let weaponId = "m1911";
  let shotTime = -Infinity;
  let shotCount = 0;
  let shotEmpty = false;
  const flashShape = new THREE.Shape();
  for (let vertex = 0; vertex < 12; vertex += 1) {
    const radius = vertex % 2 === 0 ? 1 : 0.32;
    const angle = vertex * Math.PI / 6;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (vertex === 0) flashShape.moveTo(x, y);
    else flashShape.lineTo(x, y);
  }
  flashShape.closePath();
  const muzzleFlash = new THREE.Group();
  muzzleFlash.name = "muzzle-flash";
  const flash = new THREE.Mesh(new THREE.ShapeGeometry(flashShape), new THREE.MeshBasicMaterial({ color: "#ffba56", side: THREE.DoubleSide, depthWrite: false }));
  const flashCore = new THREE.Mesh(new THREE.CircleGeometry(0.3, 7), new THREE.MeshBasicMaterial({ color: "#fff3c4", side: THREE.DoubleSide, depthWrite: false }));
  flashCore.position.z = 0.001;
  muzzleFlash.add(flash, flashCore);
  muzzleFlash.scale.setScalar(0.1);
  muzzleFlash.visible = false;
  weaponPivot.add(muzzleFlash);
  const setWeapon = (id) => {
    if (!weapons[id]) return;
    weaponId = id;
    for (const [key, weapon] of Object.entries(weapons)) weapon.group.visible = key === id;
    muzzleFlash.position.copy(weapons[id].muzzle);
    muzzleFlash.visible = false;
    shotTime = -Infinity;
    shotEmpty = false;
    for (const weapon of Object.values(weapons)) {
      if (weapon.clip) weapon.clip.visible = false;
      if (weapon.ejectedClip) weapon.ejectedClip.visible = false;
      if (weapon.magazine) weapon.magazine.visible = true;
      if (weapon.replacementMagazine) weapon.replacementMagazine.visible = false;
    }
  };
  setWeapon("m1911");
  const neutralView = viewModel.position.clone();
  const rightHandPosition = new THREE.Vector3();
  const leftHandPosition = new THREE.Vector3();
  const rightHandRotation = new THREE.Quaternion();
  const leftHandRotation = new THREE.Quaternion();
  const wristEuler = new THREE.Euler();
  const ease = (value, start, end) => THREE.MathUtils.smoothstep(value, start, end);
  const poseHands = (progress, options, time) => {
    const current = weapons[weaponId];
    const rightGrip = new THREE.Vector3(...current.grips.right.position);
    const supportGrip = new THREE.Vector3(...current.grips.left.position);
    const rightRest = new THREE.Quaternion().setFromEuler(wristEuler.set(...current.grips.right.rotation));
    const leftRest = new THREE.Quaternion().setFromEuler(wristEuler.set(...current.grips.left.rotation));
    const reloading = progress !== null && progress < 1;
    const loaded = options.loaded ?? (shotEmpty ? 0 : weaponId === "sten" ? 32 : 8);
    const reloadLoaded = options.reloadLoaded ?? loaded;
    const incoming = Math.min(8, reloadLoaded + (options.reloadReserve ?? options.reserve ?? 40));
    const age = time - shotTime;
    let rightCurl = 0.94;
    let leftCurl = weaponId === "m1911" ? 0.72 : 0.92;
    let rightMode = weaponId === "m1911" ? "pistol-grip" : "grip";
    let leftMode = weaponId === "m1911" ? "pistol-support" : weaponId === "sten" ? "sten-side" : "grip";
    let rightFromMode = rightMode;
    let leftFromMode = leftMode;
    let rightPoseBlend = 1;
    let leftPoseBlend = 1;
    let boltOpen = weaponId === "sten" ? loaded > 0 ? 1 : 0 : loaded === 0 ? 1 : 0;
    rightHandPosition.copy(rightGrip);
    leftHandPosition.copy(supportGrip);
    rightHandRotation.copy(rightRest);
    leftHandRotation.copy(leftRest);

    // The firing hand sits on the wrist/trigger grip; the support palm faces up
    // beneath the fore-end. Loading changes only the hand that handles that gun.
    if (current.magazine) {
      const seated = current.magazineRest.clone();
      const extracted = seated.clone().add(current.magazineRemoval);
      // The entire magazine and loading hand pass below the camera. This is
      // the reload's essential action, so reduced motion preserves this route.
      const pouch = seated.clone().add(new THREE.Vector3(-0.10, -0.92, 0.28));
      const originalPosition = seated.clone();
      const replacementPosition = pouch.clone();
      if (reloading) {
        if (progress < 0.28) originalPosition.lerp(extracted, ease(progress, 0.18, 0.28));
        else originalPosition.copy(extracted).lerp(pouch, ease(progress, 0.28, 0.40));
        if (progress >= 0.51 && progress < 0.64) replacementPosition.lerp(extracted, ease(progress, 0.51, 0.64));
        else if (progress >= 0.64) replacementPosition.copy(extracted).lerp(seated, ease(progress, 0.64, 0.76));
      }
      current.magazine.position.copy(originalPosition);
      current.replacementMagazine.position.copy(replacementPosition);
      current.magazine.rotation.set(weaponId === "m1911" ? -0.27 : 0, 0, 0);
      current.replacementMagazine.rotation.copy(current.magazine.rotation);
      current.magazine.visible = !reloading || progress < 0.51;
      current.replacementMagazine.visible = reloading && progress >= 0.51;
      if (reloading) {
        const handled = progress < 0.51 ? current.magazine : current.replacementMagazine;
        const contact = current.magazineContact.clone()
          .applyQuaternion(handled.quaternion).add(handled.position);
        const holdMagazine = new THREE.Quaternion().setFromEuler(weaponId === "m1911"
          ? wristEuler.set(0, -Math.PI / 2, 0) : wristEuler.set(-Math.PI / 2, 0, 0));
        const reach = ease(progress, 0.02, 0.18);
        leftHandPosition.lerp(contact, reach);
        leftHandRotation.slerp(holdMagazine, reach);
        leftFromMode = leftMode;
        leftMode = weaponId === "sten" ? "sten-side" : "pistol-magazine";
        leftPoseBlend = reach;
        leftCurl = 0.76;
        if (progress > 0.76) {
          if (weaponId === "m1911") {
            // A last-shot locked slide releases only after the fresh magazine
            // seats. A partial reload leaves the closed slide alone.
            boltOpen = reloadLoaded === 0 ? 1 - ease(progress, 0.84, 0.89) : 0;
            // The palm follows the seated magazine to its base, then opens
            // and clears before returning to the support grip.
            const press = ease(progress, 0.76, 0.82);
            const base = seated.clone().add(new THREE.Vector3(-0.008, -0.080, 0.018));
            const palmUp = new THREE.Quaternion().setFromEuler(wristEuler.set(Math.PI / 2, 0, -Math.PI / 2));
            leftHandPosition.lerp(base, press);
            leftHandRotation.slerp(palmUp, press);
            leftCurl = 0.76 - press * 0.50;
            const recover = ease(progress, 0.82, 0.98);
            leftHandPosition.lerp(supportGrip, recover);
            leftHandRotation.slerp(leftRest, recover);
            leftFromMode = "pistol-magazine";
            leftMode = "pistol-support";
            leftPoseBlend = recover;
            leftCurl += recover * (0.72 - leftCurl);
          } else if (reloadLoaded === 0) {
            // The side magazine is seated before the support hand cocks the
            // right-side handle. The firing hand continues supporting the gun.
            boltOpen = ease(progress, 0.82, 0.90);
            // The shaft's outer endpoint is expressed in its mesh space. The
            // bolt rest and travel put it in weapon space without stale matrices.
            const handle = new THREE.Vector3(0, -stenCockingHandle.geometry.parameters.height / 2, 0)
              .applyQuaternion(stenCockingHandle.quaternion).add(stenCockingHandle.position)
              .add(current.boltRest);
            handle.z += current.boltTravel * boltOpen;
            handle.sub(cockingFingerOffset.clone().applyQuaternion(rightRest));
            const reachHandle = ease(progress, 0.76, 0.82);
            leftHandPosition.copy(contact).lerp(handle, reachHandle);
            leftHandRotation.slerp(rightRest, reachHandle);
            const recover = ease(progress, 0.90, 1);
            leftHandPosition.lerp(supportGrip, recover);
            leftHandRotation.slerp(leftRest, recover);
          } else {
            const recover = ease(progress, 0.76, 1);
            leftHandPosition.lerp(supportGrip, recover);
            leftHandRotation.slerp(leftRest, recover);
          }
        } else if (reloadLoaded === 0) boltOpen = weaponId === "m1911" ? 1 : 0;
      }
    }
    if (current.clip) {
      current.clip.visible = reloading && progress >= 0.30 && progress < 0.68;
      current.ejectedClip.visible = false;
      current.clipRounds.forEach((round, index) => { round.visible = index < incoming; });
      current.ejectedClipRounds.forEach((round) => { round.visible = false; });
      current.clip.rotation.set(0, 0, 0);
      if (reloading) {
        const pouch = new THREE.Vector3(0.19, -0.84, 0.17);
        const aboveReceiver = new THREE.Vector3(0.008, 0.23, -0.05);
        const seated = new THREE.Vector3(0.008, 0.105, -0.05);
        const clearBolt = new THREE.Vector3(0.17, 0.16, 0.005);
        const loadRotation = new THREE.Quaternion().setFromEuler(wristEuler.set(0, Math.PI / 2, Math.PI));
        const loadTurn = ease(progress, 0.20, 0.42) * (1 - ease(progress, 0.74, 0.96));
        rightHandRotation.slerp(loadRotation, loadTurn);
        rightFromMode = "grip";
        rightMode = "clip";
        rightPoseBlend = loadTurn;
        rightCurl = 0.94 - loadTurn * 0.40;
        if (progress < 0.18) {
          const handle = reloadLoaded > 0 ? new THREE.Vector3(0.09, 0.04, 0.06) : pouch;
          rightHandPosition.lerp(handle, ease(progress, 0, 0.18));
        } else if (progress < 0.36) {
          rightHandPosition.copy(reloadLoaded > 0 ? new THREE.Vector3(0.09, 0.04, 0.06) : pouch)
            .lerp(pouch, ease(progress, 0.18, 0.30));
        } else {
          const clipPosition = progress < 0.50
            ? pouch.clone().lerp(aboveReceiver, ease(progress, 0.36, 0.50))
            : aboveReceiver.clone().lerp(seated, ease(progress, 0.50, 0.67));
          current.clip.position.copy(clipPosition);
          // Keep the fleshy thumb on the top of the clip while pressing it in.
          rightHandPosition.copy(clipPosition).add(new THREE.Vector3(-0.012, 0.026, 0.008))
            .sub(clipThumbOffset.clone().applyQuaternion(rightHandRotation));
          if (progress >= 0.67) {
            rightHandPosition.lerp(clearBolt, ease(progress, 0.67, 0.80));
            if (progress >= 0.80) rightHandPosition.copy(clearBolt).lerp(rightGrip, ease(progress, 0.80, 1));
          }
        }
        if (progress < 0.36) current.clip.position.copy(pouch);
        boltOpen = (reloadLoaded === 0 ? 1 : ease(progress, 0.01, 0.17))
          * (1 - ease(progress, 0.72, 0.82));
        if (reloadLoaded > 0 && progress >= 0.14 && progress < 0.30) {
          const travel = ease(progress, 0.14, 0.30);
          current.ejectedClip.visible = true;
          current.ejectedClip.position.set(0.025 + travel * 0.16, 0.12 - travel * 0.25, -0.03 + travel * 0.16);
          current.ejectedClip.rotation.set(travel * 0.4, travel * 0.6, -travel * 0.3);
          current.ejectedClipRounds.forEach((round, index) => { round.visible = index < reloadLoaded; });
        }
      } else current.clip.position.set(0, 0.12, -0.03);
      if (shotEmpty && age >= 0 && age < 0.65) {
        current.ejectedClip.visible = true;
        current.ejectedClip.position.set(0.025 + age * 1.2, 0.12 + age * 1.6 - age * age * 4.5, -0.03 + age * 0.18);
        current.ejectedClip.rotation.set(age * 8, age * 4, -age * 7);
      }
    }
    if (!reloading && age >= 0 && age < 0.13) {
      if (weaponId === "sten") boltOpen = shotEmpty ? 0 : ease(age, 0.015, 0.085);
      else boltOpen = shotEmpty ? 1 : Math.sin(Math.PI * age / 0.13);
    }
    current.bolt.position.copy(current.boltRest);
    current.bolt.position.z += current.boltTravel * boltOpen;
    // All hand targets use the weapon's transform, including the hand loading a
    // clip or following a moving magazine, so camera sway cannot separate them.
    weaponPivot.updateMatrix();
    rightHandPosition.applyMatrix4(weaponPivot.matrix);
    leftHandPosition.applyMatrix4(weaponPivot.matrix);
    rightHandRotation.premultiply(weaponPivot.quaternion);
    leftHandRotation.premultiply(weaponPivot.quaternion);
    arms.rightArm.pose(rightHandPosition, rightHandRotation, rightCurl,
      { mode: rightMode, fromMode: rightFromMode, blend: rightPoseBlend });
    arms.supportArm.pose(leftHandPosition, leftHandRotation, leftCurl,
      { mode: leftMode, fromMode: leftFromMode, blend: leftPoseBlend });
  };
  const resize = () => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    viewCamera.aspect = width / height;
    viewCamera.updateProjectionMatrix();
  };
  resize();
  return {
    scene,
    camera,
    renderer,
    viewModel,
    resize,
    setWeapon,
    syncEncounter,
    fire(time = 0, options = {}) {
      shotTime = time;
      shotEmpty = Boolean(options.empty);
      shotCount += 1;
      muzzleFlash.rotation.z = (shotCount % 4) * 0.7;
      return addImpact();
    },
    isAnimating(time = 0) {
      const age = time - shotTime;
      return (age >= 0 && age < (shotEmpty && weaponId === "garand" ? 0.65 : 0.16)) || time < worldAnimationUntil;
    },
    render(time = 0, moving = false, options = {}) {
      const { reducedMotion = false, paused = false } = options;
      const progress = typeof options.reloadProgress === "number" ? THREE.MathUtils.clamp(options.reloadProgress, 0, 1) : null;
      const reload = progress === null ? 0
        : ease(progress, 0.01, 0.17) * (1 - ease(progress, 0.80, 1));
      const age = time - shotTime;
      const recoil = age >= 0 && age < 0.16 ? (1 - age / 0.16) ** 2 : 0;
      const sway = moving && !reducedMotion && !paused ? Math.sin(time * 10) * 0.006 : 0;
      const pistolView = weaponId === "m1911";
      const stenView = weaponId === "sten";
      const motion = reducedMotion ? 0.28 : 1;
      // The three references use different presentations: pistol raised/canted,
      // Sten rolled for its side magazine, Garand exposing its top receiver.
      const tilt = pistolView ? [0.20, 0.23, 0.20]
        : stenView ? [0.27, 0.25, 0.32] : [0.30, 0.18, -0.12];
      viewModel.position.set((pistolView ? 0.14 : stenView ? 0.31 : neutralView.x) + sway * 0.5,
        (pistolView ? -0.23 : stenView ? -0.33 : neutralView.y) + Math.abs(sway),
        pistolView ? -0.59 : stenView ? -0.88 : neutralView.z);
      weaponPivot.position.set(-reload * 0.035 * motion, reload * 0.045 * motion,
        recoil * (reducedMotion ? 0.004 : 0.045));
      weaponPivot.rotation.set(recoil * (reducedMotion ? 0.004 : pistolView ? 0.09 : 0.065) + reload * tilt[0] * motion,
        0.04 + reload * tilt[1] * motion, -0.06 + reload * tilt[2] * motion);
      poseHands(progress, options, time);
      muzzleFlash.visible = !paused && age >= 0 && age < 0.055;
      muzzleFlash.scale.setScalar(reducedMotion ? 0.065 : 0.1);
      renderer.render(scene, camera);
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(viewScene, viewCamera);
      renderer.autoClear = true;
    },
    dispose() {
      const geometries = new Set();
      const materials = new Set([impactCenter, impactRim]);
      const textures = new Set();
      const skeletons = new Set();
      for (const root of [scene, viewScene]) {
        root.traverse((object) => {
          if (object.geometry) geometries.add(object.geometry);
          if (object.isSkinnedMesh && object.skeleton) skeletons.add(object.skeleton);
          if (object.material) {
            const surfaces = Array.isArray(object.material) ? object.material : [object.material];
            for (const surface of surfaces) materials.add(surface);
          }
        });
      }
      for (const surface of materials) {
        for (const value of Object.values(surface)) if (value?.isTexture) textures.add(value);
      }
      for (const geometry of geometries) geometry.dispose();
      for (const skeleton of skeletons) skeleton.dispose();
      for (const texture of textures) texture.dispose();
      for (const surface of materials) surface.dispose();
      renderer.dispose();
    },
  };
}
