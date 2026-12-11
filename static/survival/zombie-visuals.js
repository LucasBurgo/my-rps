import * as THREE from '../vendor/three/three.module.js';

// Original, low-poly infantry silhouettes. Every visible body part also carries
// its hit region, so a helmet or an outstretched hand cannot hide a valid hit.
export function createZombieVisual(index = 0) {
  const group = new THREE.Group();
  const meshes = [];
  const surface = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const skin = surface(index % 2 ? '#929783' : '#a3a18a');
  const shadowSkin = surface('#5c6557');
  const jacket = surface(index % 2 ? '#526052' : '#646457');
  const cloth = surface('#454f48');
  const leather = surface('#302c26');
  const metal = surface('#394b45');
  const eye = surface('#d6b271', { emissive: '#c48427', emissiveIntensity: 0.8 });
  const add = (geometry, material, position, parent = group, zone = 'body') => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.userData.hitZone = zone;
    parent.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  const ellipsoid = (radius, scale, position, material, parent = group, zone = 'body') => {
    const mesh = add(new THREE.SphereGeometry(radius, 10, 8), material, position, parent, zone);
    mesh.scale.set(...scale);
    return mesh;
  };
  const box = (size, position, material, parent = group, zone = 'body') =>
    add(new THREE.BoxGeometry(...size), material, position, parent, zone);
  const capsule = (radius, length, position, material, parent = group) =>
    add(new THREE.CapsuleGeometry(radius, length, 3, 7), material, position, parent);

  const torso = new THREE.Group();
  torso.position.y = 1.16;
  group.add(torso);
  const tunic = capsule(0.245, 0.17, [0, 0, 0], jacket, torso);
  tunic.scale.z = 0.64;
  box([0.46, 0.075, 0.25], [0, -0.27, 0], leather, torso);
  box([0.06, 0.065, 0.025], [0, -0.27, 0.14], metal, torso);
  for (const side of [-1, 1]) {
    box([0.13, 0.12, 0.018], [side * 0.115, 0.03, 0.16], cloth, torso);
    box([0.13, 0.025, 0.025], [side * 0.115, 0.09, 0.17], jacket, torso);
  }
  for (const y of [-0.13, -0.01, 0.12]) {
    ellipsoid(0.014, [1, 1, 0.5], [0, y, 0.168], metal, torso);
  }
  capsule(0.07, 0.06, [0, 1.47, 0.025], skin);

  const head = new THREE.Group();
  head.name = 'zombie-head';
  head.position.set(0, 1.66, 0.035);
  group.add(head);
  ellipsoid(0.176, [0.88, 1.08, 0.9], [0, 0, 0], skin, head, 'head');
  ellipsoid(0.10, [1.18, 0.64, 0.93], [0, -0.115, 0.03], shadowSkin, head, 'head');
  ellipsoid(0.042, [0.6, 1.05, 0.85], [0, -0.007, 0.145], skin, head, 'head');
  for (const side of [-1, 1]) {
    ellipsoid(0.04, [0.5, 1, 0.65], [side * 0.16, -0.015, 0], skin, head, 'head');
    ellipsoid(0.036, [1, 0.65, 0.4], [side * 0.067, 0.035, 0.145], shadowSkin, head, 'head');
    ellipsoid(0.017, [1, 0.7, 0.65], [side * 0.067, 0.035, 0.157], eye, head, 'head');
    box([0.077, 0.019, 0.032], [side * 0.067, 0.075, 0.14], skin, head, 'head');
  }
  box([0.095, 0.019, 0.02], [0, -0.10, 0.127], leather, head, 'head');
  if (index % 2 === 0) {
    const helmet = add(new THREE.SphereGeometry(0.195, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.57), metal, [0, 0.12, -0.01], head, 'head');
    helmet.scale.set(1, 0.68, 1.07);
    const brim = add(new THREE.CylinderGeometry(0.217, 0.217, 0.025, 12), metal, [0, 0.09, -0.005], head, 'head');
    brim.scale.z = 1.08;
    helmet.rotation.z = 0.08;
  }

  const arms = [];
  const legs = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.265, 1.39, 0);
    group.add(arm);
    capsule(0.083, 0.23, [0, -0.16, 0], jacket, arm);
    const forearm = new THREE.Group();
    forearm.position.set(0, -0.32, 0);
    arm.add(forearm);
    forearm.rotation.x = -0.28;
    capsule(0.061, 0.19, [0, -0.14, 0], skin, forearm);
    box([0.13, 0.06, 0.14], [0, -0.025, 0], cloth, forearm);
    ellipsoid(0.066, [0.85, 1.2, 0.57], [0, -0.31, 0], skin, forearm);
    for (let finger = 0; finger < 4; finger += 1) {
      capsule(0.012, 0.055, [-0.038 + finger * 0.025, -0.38, 0.012], skin, forearm);
    }
    arms.push({ arm, forearm, side });
    const leg = new THREE.Group();
    leg.position.set(side * 0.13, 0.84, 0);
    group.add(leg);
    capsule(0.105, 0.24, [0, -0.20, 0], cloth, leg);
    capsule(0.082, 0.22, [0, -0.53, 0.015], cloth, leg);
    box([0.17, 0.19, 0.29], [0, -0.72, 0.06], leather, leg);
    legs.push({ leg, side });
  }

  const pose = (record, time = 0) => {
    group.visible = record.phase !== 'waiting';
    if (!group.visible) return;
    const emerging = record.phase === 'emerging';
    const entering = record.phase === 'entering';
    const dead = record.phase === 'dead';
    const progress = emerging ? THREE.MathUtils.clamp(record.emergeProgress ?? 0, 0, 1) : 1;
    const entry = record.enterProgress ?? 0;
    const climb = entering ? 1.05 * Math.min(THREE.MathUtils.smoothstep(entry, 0, 0.25),
      1 - THREE.MathUtils.smoothstep(entry, 0.65, 1)) : 0;
    const walking = ['approaching', 'chasing', 'entering'].includes(record.phase);
    const gait = walking ? Math.sin(time * 4.5 + index * 1.7) : 0;
    const reaching = ['barricade', 'attacking', 'entering'].includes(record.phase);
    const swing = reaching ? Math.sin((record.phaseTime ?? time) * 4.2) : 0;
    const fall = dead ? THREE.MathUtils.clamp((time - (record.deathAt ?? time - 1)) / 0.55, 0, 1) : 0;
    group.position.set(record.x, -1.9 * (1 - progress) + climb + fall * 0.18, record.z);
    group.rotation.set(-fall * Math.PI / 2, record.facing ?? 0, 0);
    torso.rotation.set(0.08 + gait * 0.025, 0, 0.035 + gait * 0.035);
    head.rotation.set(-0.07, Math.sin(time * 1.2 + index) * 0.06, 0.07);
    for (const { arm, forearm, side } of arms) {
      arm.rotation.set(reaching ? -1.08 + swing * 0.22 * side : -0.38 + gait * 0.18 * side, 0, side * 0.13);
      forearm.rotation.x = reaching ? -0.20 - swing * 0.18 * side : -0.3;
    }
    for (const { leg, side } of legs) leg.rotation.x = gait * 0.24 * side;
    if (emerging) {
      torso.rotation.x = -0.15 * (1 - progress);
      for (const { arm } of arms) arm.rotation.x = -1.7 + progress * 1.3;
    }
  };
  return { group, meshes, pose };
}

export function createGroundDisturbance() {
  const group = new THREE.Group();
  group.name = 'disturbed-ground';
  const dirt = new THREE.MeshLambertMaterial({ color: '#4f493c' });
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.57, 10, 5), dirt);
  mound.scale.set(1, 0.17, 0.75);
  mound.position.y = -0.025;
  group.add(mound);
  for (let i = 0; i < 8; i += 1) {
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.075 + (i % 3) * 0.018), dirt);
    const angle = i * Math.PI / 4;
    stone.position.set(Math.sin(angle) * 0.39, 0.035, Math.cos(angle) * 0.3);
    stone.rotation.set(i * 0.3, i * 0.7, i * 0.13);
    group.add(stone);
  }
  return group;
}
