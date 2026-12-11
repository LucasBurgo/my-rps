import * as THREE from "../vendor/three/three.module.js";

const up = new THREE.Vector3(0, 1, 0);
const sphere = new THREE.SphereGeometry(1, 20, 14);

function skinTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#c89579";
  ctx.fillRect(0, 0, 256, 256);
  let seed = 91;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let dot = 0; dot < 6000; dot += 1) {
    ctx.fillStyle = random() > 0.5 ? "rgba(110,58,43,.055)" : "rgba(255,221,196,.07)";
    ctx.fillRect(random() * 256, random() * 256, 0.6 + random() * 1.1, 0.6 + random() * 1.1);
  }
  ctx.strokeStyle = "rgba(117,66,51,.07)";
  ctx.lineWidth = 0.6;
  for (let line = 0; line < 30; line += 1) {
    const y = 12 + random() * 232;
    ctx.beginPath();
    ctx.moveTo(60, y);
    ctx.quadraticCurveTo(125, y + 5, 195, y - 3);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function rounded(parent, name, surface, position, scale) {
  const mesh = new THREE.Mesh(sphere, surface);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}

function digitSkin(length, radius, lengths, thumb) {
  const radial = 16;
  const positions = [];
  const uvs = [];
  const indices = [];
  const skinIndices = [];
  const skinWeights = [];
  const boundaries = [lengths[0], lengths[0] + lengths[1]];
  const flexWidth = length * 0.10;
  const weight = (y) => {
    for (let joint = 0; joint < boundaries.length; joint += 1) {
      if (y < boundaries[joint] + flexWidth) {
        const blend = THREE.MathUtils.smoothstep(y, boundaries[joint] - flexWidth, boundaries[joint] + flexWidth);
        return [[joint, joint + 1, 0, 0], [1 - blend, blend, 0, 0]];
      }
    }
    return [[2, 0, 0, 0], [1, 0, 0, 0]];
  };
  const vertex = (x, y, z, u, v) => {
    positions.push(x, y, z);
    uvs.push(u, v);
    const [bones, weights] = weight(y);
    skinIndices.push(...bones);
    skinWeights.push(...weights);
  };
  const tipY = length + 0.001;
  const capDepth = radius * 0.72;
  const capStart = tipY - capDepth;
  const breadthAt = (y) => {
    const t = THREE.MathUtils.clamp((y + 0.006) / (length + 0.006), 0, 1);
    return radius * (1 - 0.30 * t) * (1 + 0.045 * Math.sin(t * Math.PI * 5)) * (thumb ? 1.04 : 1);
  };
  const rings = [];
  for (let row = 0; row <= 24; row += 1) {
    const y = THREE.MathUtils.lerp(-0.006, capStart, row / 24);
    rings.push([y, breadthAt(y)]);
  }
  // A short ellipsoidal pad closes the fingertip. Its round shoulder and
  // several rings avoid the long pointed cone produced by a taper-to-zero.
  for (let row = 1; row < 8; row += 1) {
    const angle = row / 8 * Math.PI / 2;
    rings.push([capStart + Math.sin(angle) * capDepth, Math.cos(angle) * breadthAt(capStart)]);
  }
  const rows = rings.length - 1;
  for (let row = 0; row < rings.length; row += 1) {
    const [y, breadth] = rings[row];
    const t = (y + 0.006) / (tipY + 0.006);
    // One unbroken surface carries the soft joint folds. Broad knuckle balls
    // and capped cylinders made the old fingers look like separate pieces.
    for (let side = 0; side < radial; side += 1) {
      const angle = side / radial * Math.PI * 2;
      const depth = Math.cos(angle) >= 0 ? 0.79 : 0.91;
      vertex(Math.sin(angle) * breadth, y, Math.cos(angle) * breadth * depth,
        side / radial, t);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let side = 0; side < radial; side += 1) {
      const a = row * radial + side;
      const b = row * radial + (side + 1) % radial;
      indices.push(a, b, a + radial, b, b + radial, a + radial);
    }
  }
  const bottom = positions.length / 3;
  vertex(0, -0.006, 0, 0.5, 0);
  const top = positions.length / 3;
  vertex(0, tipY, 0, 0.5, 1);
  for (let side = 0; side < radial; side += 1) {
    indices.push(bottom, (side + 1) % radial, side);
    indices.push(top, rows * radial + side, rows * radial + (side + 1) % radial);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function palmSkin() {
  const profile = [
    [-0.061, 0.024, 0.012], [-0.048, 0.031, 0.014],
    [-0.027, 0.038, 0.015], [-0.004, 0.041, 0.015],
    [0.018, 0.040, 0.014], [0.034, 0.036, 0.012], [0.046, 0.028, 0.008],
  ];
  const radial = 24;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let row = 0; row < profile.length; row += 1) {
    const [y, width, depth] = profile[row];
    for (let side = 0; side < radial; side += 1) {
      const angle = side / radial * Math.PI * 2;
      const z = Math.cos(angle);
      positions.push(Math.sin(angle) * width, y, z * depth * (z > 0 ? 0.82 : 1));
      uvs.push(side / radial, row / (profile.length - 1));
    }
  }
  for (let row = 0; row < profile.length - 1; row += 1) {
    for (let side = 0; side < radial; side += 1) {
      const a = row * radial + side;
      const b = row * radial + (side + 1) % radial;
      indices.push(a, b, a + radial, b, b + radial, a + radial);
    }
  }
  for (const [row, reverse] of [[0, true], [profile.length - 1, false]]) {
    const center = positions.length / 3;
    positions.push(0, profile[row][0], 0);
    uvs.push(0.5, reverse ? 0 : 1);
    for (let side = 0; side < radial; side += 1) {
      const a = row * radial + side;
      const b = row * radial + (side + 1) % radial;
      indices.push(center, reverse ? b : a, reverse ? a : b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function finger(parent, name, x, y, length, radius, surfaces) {
  const base = new THREE.Group();
  base.name = name;
  base.position.set(x, y, 0);
  parent.add(base);
  const joints = [];
  const thumb = name.endsWith("-thumb");
  let anchor = base;
  const lengths = [length * 0.43, length * 0.33, length * 0.24];
  for (let index = 0; index < lengths.length; index += 1) {
    const joint = new THREE.Bone();
    joint.name = `${name}-joint-${index}`;
    anchor.add(joint);
    const taper = 1 - index * 0.15;
    if (index > 0) {
      const fold = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-radius * taper * 0.62, 0.001, radius * taper * 0.65),
        new THREE.Vector3(0, 0.0003, radius * taper * 0.79),
        new THREE.Vector3(radius * taper * 0.62, 0.001, radius * taper * 0.65),
      ]);
      const crease = new THREE.Mesh(new THREE.TubeGeometry(fold, 8, 0.00022, 4, false), surfaces.crease);
      crease.name = `${name}-crease-${index}`;
      joint.add(crease);
    }
    if (index === 2) {
      rounded(joint, `${name}-nail`, surfaces.nail,
        [0, lengths[index] * 0.50, radius * 0.57],
        [radius * 0.42, lengths[index] * 0.22, 0.00035]);
    }
    joints.push(joint);
    const next = new THREE.Group();
    next.position.y = lengths[index];
    joint.add(next);
    anchor = next;
  }
  anchor.name = `${name}-tip`;
  base.updateWorldMatrix(true, true);
  const skin = new THREE.SkinnedMesh(digitSkin(length, radius, lengths, thumb), surfaces.skin);
  skin.name = `${name}-skin`;
  skin.frustumCulled = false;
  skin.userData.anatomy = thumb ? "metacarpal-and-two-phalanges" : "three-phalanges";
  base.add(skin);
  skin.updateWorldMatrix(true, false);
  skin.bind(new THREE.Skeleton(joints));
  return { base, joints, key: name.split("-").at(-1) };
}

function humanHand(side, surfaces) {
  const group = new THREE.Group();
  group.name = `${side}-hand`;
  const thumbSide = side === "right" ? -1 : 1;
  const mirror = side === "left" ? -1 : 1;
  const palm = new THREE.Mesh(palmSkin(), surfaces.skin);
  palm.name = `${side}-palm`;
  group.add(palm);
  rounded(group, `${side}-palm-pad`, surfaces.palm, [0, -0.009, -0.012], [0.034, 0.036, 0.006]);
  rounded(group, `${side}-thumb-pad`, surfaces.skin, [thumbSide * 0.026, -0.018, -0.006], [0.021, 0.031, 0.015]);
  rounded(group, `${side}-little-pad`, surfaces.palm, [-thumbSide * 0.025, -0.013, -0.009], [0.012, 0.032, 0.009]);
  for (const x of [-0.020, 0.001, 0.022]) {
    rounded(group, `${side}-finger-webbing`, surfaces.skin, [x * mirror, 0.033, 0], [0.011, 0.018, 0.010]);
  }
  for (const x of [-0.025, -0.008, 0.011, 0.027]) {
    rounded(group, `${side}-metacarpal`, surfaces.skin, [x * mirror, 0.002, 0.011], [0.002, 0.026, 0.0011]);
  }
  const fingers = [
    finger(group, `${side}-index`, -0.027 * mirror, 0.036, 0.075, 0.0075, surfaces),
    finger(group, `${side}-middle`, -0.009 * mirror, 0.044, 0.082, 0.0085, surfaces),
    finger(group, `${side}-ring`, 0.012 * mirror, 0.041, 0.075, 0.008, surfaces),
    finger(group, `${side}-little`, 0.029 * mirror, 0.029, 0.060, 0.0068, surfaces),
  ];
  const thumb = finger(group, `${side}-thumb`, thumbSide * 0.035, -0.022, 0.067, 0.010, surfaces);
  thumb.base.rotation.z = -thumbSide * 0.9;
  thumb.base.rotation.y = thumbSide * 0.4;
  fingers.push(thumb);
  const restPositions = fingers.map((digit) => digit.base.position.clone());
  const blendStart = fingers.map(() => ({
    position: new THREE.Vector3(), rotation: new THREE.Quaternion(), angles: [0, 0, 0],
  }));
  const targetRotation = new THREE.Quaternion();
  const applyMode = (mode, amount) => {
    const clip = mode === "clip";
    const sideMagazine = mode === "sten-side";
    const pistolMagazine = mode === "pistol-magazine";
    const magazine = mode === "magazine" || mode === "load" || sideMagazine || pistolMagazine;
    const loading = clip || magazine;
    const pistolSupport = mode === "pistol-support";
    const pistolGrip = mode === "pistol-grip";
    const trigger = side === "right" && !loading;
    fingers.forEach((digit, index) => {
      digit.base.position.copy(restPositions[index]);
      digit.base.quaternion.identity();
    });
    fingers[0].base.position.y = pistolGrip ? 0.025 : trigger ? 0.055 : 0.036;
    fingers[0].base.rotation.set(0, trigger && !pistolGrip ? 0.30 : 0,
      trigger && !pistolGrip ? -Math.PI / 2 : 0);
    fingers.forEach((digit, digitIndex) => {
      digit.joints.forEach((joint, index) => {
        const shape = [0.66, 0.97, 0.61][index];
        const stagger = [0.82, 1, 1.06, 1.12, 0.6][digitIndex];
        let angle = -shape * amount * stagger;
        if (digitIndex === 0 && trigger) angle = -[0.06, 0.13, 0.22][index];
        if (digitIndex === 0 && pistolGrip) angle = -[0.20, 0.48, 0.34][index];
        if (clip && digitIndex < 4) angle = -[0.48, 0.74, 0.45][index] * (digitIndex === 0 ? 0.72 : 1.12);
        if (pistolSupport && digitIndex < 4) angle = -shape * 0.87 * stagger;
        if (digitIndex === 4) angle = -(clip ? [0.35, 0.50, 0.26][index]
          : sideMagazine ? [0.25, 0.50, 0.30][index]
            : pistolMagazine ? [0.30, 0.50, 0.25][index]
              : magazine ? [0.05, 0.15, 0.10][index]
                : pistolGrip || pistolSupport ? [0.18, 0.25, 0.16][index] : shape * amount * 0.56);
        joint.rotation.set(angle, 0, 0);
      });
    });
    thumb.base.position.z = loading ? -0.006 : 0;
    // Oppose the thumb to the curled fingers. Clip insertion uses a compact
    // pinch; magazines use a wrap, rather than five parallel straight digits.
    thumb.base.rotation.set(clip ? 0.12 : 0.05,
      thumbSide * (clip ? 0.48 : magazine ? 0.15 : pistolGrip || pistolSupport ? 0.12 : side === "left" ? 0.95 : 0.55),
      pistolGrip || pistolSupport ? 0.10 : -thumbSide * (clip ? 0.64 : magazine ? 1.05 : 0.9));
    if (pistolMagazine) {
      // The narrow vertical pistol magazine needs an opposing pinch across
      // the palm; the side-magazine wrap otherwise sends the thumb away.
      thumb.base.position.x = thumbSide * 0.022;
      thumb.base.rotation.set(0.05, thumbSide * 0.50, thumbSide * 0.90);
    }
  };
  return {
    group,
    curl(amount, options = {}) {
      const blend = Number.isFinite(options.blend) ? THREE.MathUtils.clamp(options.blend, 0, 1) : 1;
      const blending = typeof options.fromMode === "string" && blend < 1;
      if (blending) {
        applyMode(options.fromMode, amount);
        fingers.forEach((digit, index) => {
          blendStart[index].position.copy(digit.base.position);
          blendStart[index].rotation.copy(digit.base.quaternion);
          digit.joints.forEach((joint, jointIndex) => { blendStart[index].angles[jointIndex] = joint.rotation.x; });
        });
      }
      applyMode(options.mode, amount);
      fingers.forEach((digit, digitIndex) => {
        if (blending) {
          digit.base.position.lerpVectors(blendStart[digitIndex].position, digit.base.position, blend);
          targetRotation.copy(digit.base.quaternion);
          digit.base.quaternion.slerpQuaternions(blendStart[digitIndex].rotation, targetRotation, blend);
        }
        digit.joints.forEach((joint, index) => {
          if (blending) joint.rotation.x = THREE.MathUtils.lerp(blendStart[digitIndex].angles[index], joint.rotation.x, blend);
          const exact = options.fingers?.[digit.key]?.[index];
          if (Number.isFinite(exact)) joint.rotation.x = THREE.MathUtils.clamp(exact, -1.65, 0.30);
        });
      });
    },
  };
}

function arm(side, surfaces) {
  const group = new THREE.Group();
  group.name = `${side}-arm`;
  const hand = humanHand(side, surfaces);
  group.add(hand.group);
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.049, 1, 16), surfaces.skin);
  forearm.scale.set(0.92, 1, 1.08);
  forearm.name = `${side}-bare-forearm`;
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.064, 1, 14), surfaces.sleeve);
  sleeve.name = `${side}-rolled-sleeve`;
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.037, 14), surfaces.cuff);
  cuff.name = `${side}-cloth-cuff`;
  const wrist = rounded(group, `${side}-wrist`, surfaces.skin, [0, 0, 0], [0.028, 0.032, 0.028]);
  group.add(forearm, sleeve, cuff);
  const elbow = new THREE.Vector3();
  const shoulder = new THREE.Vector3(side === "right" ? 0.25 : -0.25, -0.38, 0.10);
  // Continue the shirt toward the off-screen body, hiding the shoulder's cut
  // end rather than showing disconnected sleeve caps during a raised reload.
  const body = new THREE.Vector3(side === "right" ? 0.65 : -0.65, -0.75, 0.60);
  const bodySleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.105, 1, 14), surfaces.sleeve);
  bodySleeve.name = `${side}-body-sleeve`;
  bodySleeve.position.copy(body).lerp(shoulder, 0.5);
  bodySleeve.scale.y = body.distanceTo(shoulder);
  bodySleeve.quaternion.setFromUnitVectors(up, shoulder.clone().sub(body).normalize());
  group.add(bodySleeve);
  const upperSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.082, 1, 14), surfaces.sleeve);
  upperSleeve.name = `${side}-upper-sleeve`;
  group.add(upperSleeve);
  const elbowCover = rounded(group, `${side}-sleeved-elbow`, surfaces.sleeve, [0, 0, 0], [0.065, 0.068, 0.065]);
  const wristPosition = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const sleeveEnd = new THREE.Vector3();
  const upperDirection = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const pole = new THREE.Vector3(0, -1, 0);
  const verticalFallback = new THREE.Vector3(side === "right" ? 1 : -1, 0, 0.15);
  return {
    group,
    hand: hand.group,
    pose(position, quaternion, curl, options = {}) {
      hand.group.position.copy(position);
      hand.group.quaternion.copy(quaternion);
      hand.curl(curl, options);
      wristPosition.set(0, -0.059, 0).applyQuaternion(quaternion).add(position);
      wrist.position.copy(wristPosition);
      wrist.quaternion.copy(quaternion);
      // A simple two-bone solution keeps the forearm human length when a hand
      // rises to the receiver instead of stretching it from a fixed elbow.
      upperDirection.copy(wristPosition).sub(shoulder);
      const distance = Math.max(0.001, upperDirection.length());
      upperDirection.divideScalar(distance);
      const upperLength = 0.34;
      const lowerLength = 0.32;
      const along = Math.min(upperLength, (upperLength ** 2 - lowerLength ** 2 + distance ** 2) / (2 * distance));
      const bendHeight = Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2));
      // Project gravity onto the bend plane. Its Y component is always
      // non-positive, with no sign-switch branch as the wrist moves.
      bend.copy(pole).addScaledVector(upperDirection, -pole.dot(upperDirection));
      if (bend.lengthSq() < 1e-10) {
        bend.copy(verticalFallback).addScaledVector(upperDirection, -verticalFallback.dot(upperDirection));
      }
      bend.normalize();
      elbow.copy(shoulder).addScaledVector(upperDirection, along).addScaledVector(bend, bendHeight);
      elbowCover.position.copy(elbow);
      upperSleeve.position.copy(shoulder).lerp(elbow, 0.5);
      upperSleeve.scale.y = shoulder.distanceTo(elbow);
      upperSleeve.quaternion.setFromUnitVectors(up, elbow.clone().sub(shoulder).normalize());
      direction.copy(wristPosition).sub(elbow);
      const length = direction.length();
      forearm.position.copy(elbow).addScaledVector(direction, 0.5);
      forearm.quaternion.setFromUnitVectors(up, direction.clone().normalize());
      forearm.scale.y = length;
      sleeveEnd.copy(elbow).addScaledVector(direction, 0.38);
      sleeve.position.copy(elbow).lerp(sleeveEnd, 0.5);
      sleeve.quaternion.copy(forearm.quaternion);
      sleeve.scale.y = length * 0.38;
      cuff.position.copy(sleeveEnd);
      cuff.quaternion.copy(forearm.quaternion);
    },
  };
}

export function createSoldierArms() {
  const group = new THREE.Group();
  group.name = "soldier-arms";
  const surfaces = {
    skin: new THREE.MeshStandardMaterial({ map: skinTexture(), roughness: 0.86, metalness: 0 }),
    palm: new THREE.MeshStandardMaterial({ color: "#cfa187", roughness: 0.92, metalness: 0 }),
    nail: new THREE.MeshStandardMaterial({ color: "#cba88f", roughness: 0.58, metalness: 0 }),
    crease: new THREE.MeshStandardMaterial({ color: "#945f4c", roughness: 0.98, transparent: true, opacity: 0.24, depthWrite: false }),
    sleeve: new THREE.MeshStandardMaterial({ color: "#566044", roughness: 0.96, metalness: 0 }),
    cuff: new THREE.MeshStandardMaterial({ color: "#424d36", roughness: 0.98, metalness: 0 }),
  };
  const rightArm = arm("right", surfaces);
  const supportArm = arm("left", surfaces);
  group.add(rightArm.group, supportArm.group);
  return { group, rightArm, supportArm };
}
