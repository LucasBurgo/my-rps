// Weapon rules return updated state without mutating the current ammo or points.
export const WEAPONS = Object.freeze({
  m1911: Object.freeze({
    name: 'M1911',
    bodyDamage: 35,
    headshotDamage: 160,
    capacity: 8,
    startingReserve: 32,
    automatic: false,
    fireInterval: 0.18,
    reloadSeconds: 2.0,
  }),
  garand: Object.freeze({
    name: 'M1 Garand',
    bodyDamage: 75,
    headshotDamage: 225,
    capacity: 8,
    startingReserve: 40,
    automatic: false,
    fireInterval: 0.22,
    reloadSeconds: 2.2,
  }),
  sten: Object.freeze({
    name: 'Sten',
    bodyDamage: 40,
    headshotDamage: 160,
    capacity: 32,
    startingReserve: 128,
    automatic: true,
    fireInterval: 0.11,
    reloadSeconds: 2.6,
  }),
});

export const WALL_BUYS = Object.freeze([
  Object.freeze({ weaponId: 'sten', price: 500, x: -3.5, z: -4.75, range: 1.7 }),
  Object.freeze({ weaponId: 'garand', price: 500, x: 3.5, z: -4.75, range: 1.7 }),
]);
// Keep the original Sten metadata available to existing callers.
export const WALL_BUY = WALL_BUYS[0];

const EPSILON = 1e-9;
const validWeaponId = (id) => typeof id === 'string' && Object.hasOwn(WEAPONS, id);

export function createWeapon(id) {
  if (!validWeaponId(id)) throw new RangeError('Unknown weapon.');
  return {
    id,
    loaded: WEAPONS[id].capacity,
    reserve: WEAPONS[id].startingReserve,
  };
}

export function createCombat() {
  return {
    points: 500,
    weapons: [createWeapon('m1911')],
    active: 0,
    reload: null,
    fireCooldown: 0,
    totalShots: 0,
  };
}

export function currentWeapon(state) {
  return state.weapons[state.active];
}

export function nearWallBuy({ x, z }, wallBuy = WALL_BUY) {
  return Number.isFinite(x) && Number.isFinite(z)
    && Math.hypot(x - wallBuy.x, z - wallBuy.z) <= wallBuy.range + EPSILON;
}

export function fireWeapon(state) {
  if (state.reload) return { state, fired: false, reason: 'reloading' };
  const weapon = currentWeapon(state);
  if (weapon.loaded <= 0) {
    const next = autoReload(state);
    return { state: next, fired: false, reason: next.reload ? 'reloading' : 'empty' };
  }
  if (state.fireCooldown > 0) return { state, fired: false, reason: 'cooldown' };
  const weapons = state.weapons.map((existing, index) => index === state.active
    ? { ...existing, loaded: existing.loaded - 1 } : existing);
  return {
    state: autoReload({
      ...state,
      weapons,
      fireCooldown: WEAPONS[weapon.id].fireInterval,
      totalShots: state.totalShots + 1,
    }),
    fired: true,
    reason: null,
  };
}

export function beginReload(state) {
  if (state.reload) return { state, started: false, reason: 'reloading' };
  const weapon = currentWeapon(state);
  const definition = WEAPONS[weapon.id];
  if (weapon.loaded >= definition.capacity) {
    return { state, started: false, reason: 'full' };
  }
  if (weapon.reserve <= 0) return { state, started: false, reason: 'no-reserve' };
  return {
    state: {
      ...state,
      reload: {
        slot: state.active,
        remaining: definition.reloadSeconds,
        duration: definition.reloadSeconds,
      },
    },
    started: true,
    reason: null,
  };
}

export function autoReload(state) {
  if (state.reload) return state;
  const weapon = currentWeapon(state);
  if (weapon.loaded > 0 || weapon.reserve <= 0) return state;
  return beginReload(state).state;
}

function reduceTimer(remaining, seconds) {
  const next = remaining - seconds;
  // Decimal frame durations must not leave timer dust for one extra frame.
  return next > EPSILON ? next : 0;
}

export function advanceCombat(state, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  const fireCooldown = reduceTimer(state.fireCooldown, seconds);
  if (!state.reload) {
    return autoReload(fireCooldown === state.fireCooldown ? state : { ...state, fireCooldown });
  }
  const remaining = reduceTimer(state.reload.remaining, seconds);
  if (remaining > 0) {
    return { ...state, fireCooldown, reload: { ...state.reload, remaining } };
  }
  const slot = state.reload.slot;
  const weapon = state.weapons[slot];
  const transferred = Math.min(WEAPONS[weapon.id].capacity - weapon.loaded, weapon.reserve);
  const weapons = state.weapons.map((existing, index) => index === slot
    ? {
      ...existing,
      loaded: existing.loaded + transferred,
      reserve: existing.reserve - transferred,
    } : existing);
  return { ...state, weapons, reload: null, fireCooldown };
}

export function switchWeapon(state) {
  if (state.weapons.length < 2) return { state, switched: false };
  return {
    state: autoReload({ ...state, active: (state.active + 1) % state.weapons.length, reload: null }),
    switched: true,
  };
}

export function purchaseWeapon(state, id, price, nearby) {
  if (!validWeaponId(id)) return { state, purchased: false, reason: 'invalid-weapon' };
  if (!Number.isFinite(price) || price <= 0) {
    return { state, purchased: false, reason: 'invalid-price' };
  }
  if (!nearby) return { state, purchased: false, reason: 'out-of-range' };
  if (state.points < price) {
    return { state, purchased: false, reason: 'insufficient-points' };
  }
  const active = state.weapons.length < 2 ? state.weapons.length : state.active;
  const purchased = createWeapon(id);
  const weapons = state.weapons.length < 2 ? [...state.weapons, purchased]
    : state.weapons.map((weapon, index) => index === active ? purchased : weapon);
  return {
    state: { ...state, points: state.points - price, weapons, active, reload: null },
    purchased: true,
    reason: null,
  };
}

// Wall mounts sell ammunition once that model is carried in either slot.
// Future odd-priced wall weapons round their half-price refill up to a point.
export function wallOffer(state, id, originalPrice) {
  if (!validWeaponId(id) || !Number.isFinite(originalPrice) || originalPrice <= 0) return null;
  const activeMatch = currentWeapon(state).id === id ? state.active : -1;
  const slot = activeMatch >= 0 ? activeMatch : state.weapons.findIndex((weapon) => weapon.id === id);
  if (slot < 0) return { kind: 'weapon', price: originalPrice, slot: null, full: false };
  const weapon = state.weapons[slot];
  const definition = WEAPONS[id];
  return {
    kind: 'ammo',
    price: Math.ceil(originalPrice / 2),
    slot,
    full: weapon.loaded >= definition.capacity && weapon.reserve >= definition.startingReserve,
  };
}

export function interactWallWeapon(state, id, originalPrice, nearby) {
  const rejected = (reason) => ({ state, purchased: false, refilled: false, reason });
  if (!validWeaponId(id)) return rejected('invalid-weapon');
  const offer = wallOffer(state, id, originalPrice);
  if (!offer) return rejected('invalid-price');
  if (!nearby) return rejected('out-of-range');
  if (offer.kind === 'weapon') {
    return { ...purchaseWeapon(state, id, originalPrice, nearby), refilled: false };
  }
  if (offer.full) return rejected('full');
  if (state.points < offer.price) return rejected('insufficient-points');
  const weapons = state.weapons.map((weapon, index) => index === offer.slot
    ? createWeapon(id) : weapon);
  return {
    state: {
      ...state,
      weapons,
      points: state.points - offer.price,
      reload: state.reload?.slot === offer.slot ? null : state.reload,
    },
    purchased: false,
    refilled: true,
    reason: null,
  };
}
