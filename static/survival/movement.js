// Shared by the real input loop and checks: metres, seconds and radians.
export const WALK_SPEED = 4.5;
export const ROOM_LIMITS = Object.freeze({ x: 5.7, z: 4.7 });
export const START_POSITION = Object.freeze({ x: 0, z: 3 });

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function advancePosition(position, input, yaw, seconds) {
  const forward = Number(Boolean(input.forward)) - Number(Boolean(input.backward));
  const right = Number(Boolean(input.right)) - Number(Boolean(input.left));
  const length = Math.hypot(forward, right);
  if (!length) return { x: position.x, z: position.z };
  const distance = WALK_SPEED * Math.max(0, seconds) / length;
  const dx = (right * Math.cos(yaw) - forward * Math.sin(yaw)) * distance;
  const dz = (-forward * Math.cos(yaw) - right * Math.sin(yaw)) * distance;
  // The soldier stays inside the room, even after zombies breach the window.
  return {
    x: clamp(position.x + dx, -ROOM_LIMITS.x, ROOM_LIMITS.x),
    z: clamp(position.z + dz, -ROOM_LIMITS.z, ROOM_LIMITS.z),
  };
}

export function lookDirection(yaw, pitch, dx, dy) {
  return {
    yaw: yaw - dx * 0.002,
    pitch: clamp(pitch - dy * 0.002, -1.45, 1.45),
  };
}
