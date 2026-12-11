// Continuing rounds. Coordinates use the same floor and north window as scene.js.
import { WEAPONS } from './combat.js';

export const ENCOUNTER_RULES = Object.freeze({
  health: 150,
  walkSpeed: 0.7,
  emergeSeconds: 2,
  enterSeconds: 2,
  boardSeconds: 1.8,
  attackRange: 1,
  attackSeconds: 1.5,
  hurtSeconds: 1.2,
  recoverySeconds: 3,
  hitsToLose: 2,
  betweenRounds: 5,
  maxActive: 12,
});

const WINDOW_Z = -5.65;
const INSIDE_Z = -3.9;
const EPSILON = 1e-9;
const STEP_SECONDS = 0.05;
const SPAWNS = Object.freeze([
  { x: -1, z: -14, spawnAt: 2, spawnType: 'walk', spawnLocation: 'outdoor' },
  { x: 0.9, z: -16, spawnAt: 4, spawnType: 'walk', spawnLocation: 'outdoor' },
  { x: -3, z: 0, spawnAt: 12, spawnType: 'ground', spawnLocation: 'indoor' },
  { x: 3, z: 0, spawnAt: 16, spawnType: 'ground', spawnLocation: 'indoor' },
  { x: 0, z: -17, spawnAt: 10, spawnType: 'walk', spawnLocation: 'outdoor' },
]);

// This prototype keeps the five-zombie introduction and keeps increasing the
// round total. It deliberately does not apply the 24-per-round early WaW cap.
export function roundConfig(round) {
  if (!Number.isSafeInteger(round) || round < 1) throw new RangeError('Invalid round.');
  const earlyCounts = [5, 9, 14, 19, 24];
  const count = Math.min(Number.MAX_SAFE_INTEGER,
    round <= earlyCounts.length ? earlyCounts[round - 1] : 24 + (round - 5) * 3);
  let health = 150 + (Math.min(round, 9) - 1) * 100;
  // The reference script adds the integer part of ten percent each round from
  // round 10. Repeated integer additions differ from rounding an exponent once.
  for (let current = 10; current <= round && health < Number.MAX_SAFE_INTEGER; current += 1) {
    health = Math.min(Number.MAX_SAFE_INTEGER, health + Math.floor(health * 0.1));
  }
  return { round, count, health };
}

function createRound(round) {
  const { count, health } = roundConfig(round);
  return Array.from({ length: count }, (_, index) => {
    const template = SPAWNS[index % SPAWNS.length];
    const spawn = { ...template, spawnAt: template.spawnAt + Math.floor(index / 5) * 10 };
    return {
      ...spawn,
      id: round === 1 ? `zombie-${index + 1}` : `round-${round}-zombie-${index + 1}`,
      health,
      maxHealth: health,
      phase: 'waiting',
      phaseTime: 0,
      emergeProgress: spawn.spawnType === 'ground' ? 0 : 1,
      enterProgress: 0,
      attackCooldown: 0,
      facing: 0,
      deathAt: null,
    };
  });
}

export function createEncounter() {
  return {
    elapsed: 0,
    round: 1,
    roundElapsed: 0,
    roundRemaining: 0,
    status: 'active',
    hitsTaken: 0,
    hurtCooldown: 0,
    recoveryRemaining: 0,
    lastHitAt: null,
    boardsRemaining: 5,
    boardTimer: 0,
    zombies: createRound(1),
  };
}

export function nearBarricade(position) {
  return Number.isFinite(position?.x) && Number.isFinite(position?.z)
    && Math.hypot(position.x, position.z + 4.75) <= 1.7 + EPSILON;
}

export function repairBarricade(state, nearby) {
  if (state.status === 'lost') return { state, repaired: false, reason: 'game-over' };
  if (!nearby) return { state, repaired: false, reason: 'out-of-range' };
  if (state.boardsRemaining >= 5) return { state, repaired: false, reason: 'full' };
  return {
    state: { ...state, boardsRemaining: state.boardsRemaining + 1, boardTimer: 0 },
    repaired: true,
    reason: null,
  };
}

function enterPhase(zombie, phase) {
  zombie.phase = phase;
  zombie.phaseTime = 0;
}

function approach(zombie, seconds) {
  zombie.z = Math.min(WINDOW_Z, zombie.z + ENCOUNTER_RULES.walkSpeed * seconds);
  if (zombie.z >= WINDOW_Z - EPSILON) enterPhase(zombie, 'barricade');
}

function chase(zombie, seconds, player, encounter) {
  const dx = player.x - zombie.x;
  const dz = player.z - zombie.z;
  const distance = Math.hypot(dx, dz);
  if (distance > EPSILON) zombie.facing = Math.atan2(dx, dz);
  if (distance > ENCOUNTER_RULES.attackRange + EPSILON) {
    if (zombie.phase !== 'chasing') enterPhase(zombie, 'chasing');
    // Stop at reach instead of overshooting or walking through the player.
    const travel = Math.min(ENCOUNTER_RULES.walkSpeed * seconds,
      distance - ENCOUNTER_RULES.attackRange);
    zombie.x += dx / distance * travel;
    zombie.z += dz / distance * travel;
    return;
  }
  if (zombie.phase !== 'attacking') enterPhase(zombie, 'attacking');
  if (zombie.attackCooldown > EPSILON) return;
  zombie.attackCooldown = ENCOUNTER_RULES.attackSeconds;
  zombie.phaseTime = 0;
  // The whole crowd shares this grace period, so one crowd touch is one strike.
  if (encounter.hurtCooldown > EPSILON) return;
  encounter.hitsTaken += 1;
  encounter.hurtCooldown = ENCOUNTER_RULES.hurtSeconds;
  encounter.recoveryRemaining = ENCOUNTER_RULES.recoverySeconds;
  encounter.lastHitAt = encounter.elapsed;
  if (encounter.hitsTaken >= ENCOUNTER_RULES.hitsToLose) encounter.status = 'lost';
}

function stepEncounter(state, seconds, player) {
  const next = {
    ...state,
    elapsed: state.elapsed + seconds,
    roundElapsed: state.roundElapsed + seconds,
    hurtCooldown: Math.max(0, state.hurtCooldown - seconds),
    recoveryRemaining: Math.max(0, state.recoveryRemaining - seconds),
    zombies: state.zombies.map((zombie) => ({ ...zombie })),
  };
  if (next.hitsTaken === 1 && next.recoveryRemaining <= EPSILON) {
    next.hitsTaken = 0;
    next.recoveryRemaining = 0;
  }
  if (next.status === 'intermission') {
    next.roundRemaining = Math.max(0, next.roundRemaining - seconds);
    if (next.roundRemaining <= EPSILON) {
      next.round += 1;
      next.status = 'active';
      next.roundElapsed = 0;
      next.roundRemaining = 0;
      next.zombies = createRound(next.round);
    }
    return next;
  }
  let active = next.zombies.filter((zombie) => zombie.health > 0 && zombie.phase !== 'waiting').length;
  for (const zombie of next.zombies) {
    zombie.phaseTime += seconds;
    zombie.attackCooldown = Math.max(0, zombie.attackCooldown - seconds);
    if (zombie.phase === 'dead') continue;
    if (zombie.phase === 'waiting') {
      if (next.roundElapsed + EPSILON < zombie.spawnAt || active >= ENCOUNTER_RULES.maxActive) continue;
      if (zombie.spawnLocation === 'indoor' && Math.hypot(zombie.x - player.x, zombie.z - player.z) < 2) {
        const spots = [{ x: -3, z: 0 }, { x: 3, z: 0 }, { x: -3, z: -2 }, { x: 3, z: -2 }];
        const spot = spots.reduce((best, candidate) => Math.hypot(candidate.x - player.x, candidate.z - player.z)
          > Math.hypot(best.x - player.x, best.z - player.z) ? candidate : best);
        zombie.x = spot.x;
        zombie.z = spot.z;
      }
      enterPhase(zombie, zombie.spawnType === 'ground' ? 'emerging' : 'approaching');
      active += 1;
      continue;
    }
    if (zombie.phase === 'emerging') {
      zombie.emergeProgress = Math.min(1, zombie.phaseTime / ENCOUNTER_RULES.emergeSeconds);
      if (zombie.emergeProgress >= 1 - EPSILON) {
        zombie.emergeProgress = 1;
        enterPhase(zombie, zombie.spawnLocation === 'indoor' ? 'chasing' : 'approaching');
      }
      continue;
    }
    if (zombie.phase === 'approaching') {
      approach(zombie, seconds);
      continue;
    }
    if (zombie.phase === 'barricade') {
      if (next.boardsRemaining === 0) enterPhase(zombie, 'entering');
      continue;
    }
    if (zombie.phase === 'entering') {
      zombie.enterProgress = Math.min(1, zombie.phaseTime / ENCOUNTER_RULES.enterSeconds);
      zombie.z = WINDOW_Z + (INSIDE_Z - WINDOW_Z) * zombie.enterProgress;
      if (zombie.enterProgress >= 1 - EPSILON) {
        zombie.enterProgress = 1;
        enterPhase(zombie, 'chasing');
      }
      continue;
    }
    if (zombie.phase === 'chasing' || zombie.phase === 'attacking') {
      chase(zombie, seconds, player, next);
      if (next.status === 'lost') break;
    }
  }
  // A shared timer makes the planks come off one at a time even with five attackers.
  const tearing = next.zombies.some((zombie) => zombie.phase === 'barricade');
  if (next.boardsRemaining > 0 && tearing) {
    next.boardTimer += seconds;
    if (next.boardTimer + EPSILON >= ENCOUNTER_RULES.boardSeconds) {
      next.boardsRemaining -= 1;
      next.boardTimer = Math.max(0, next.boardTimer - ENCOUNTER_RULES.boardSeconds);
    }
  } else if (!tearing) next.boardTimer = 0;
  return next;
}

// Call only with active gameplay time; pausing the controller freezes all timers.
// Small internal steps keep long rendered frames from skipping the wall or grace period.
export function advanceEncounter(state, seconds, player) {
  if (state.status === 'lost' || !Number.isFinite(seconds) || seconds <= 0
      || !Number.isFinite(player?.x) || !Number.isFinite(player?.z)) return state;
  let next = state;
  let remaining = seconds;
  while (remaining > EPSILON && next.status !== 'lost') {
    const step = Math.min(STEP_SECONDS, remaining);
    next = stepEncounter(next, step, player);
    remaining -= step;
  }
  return next;
}

// The scene decides which collider was hit; this function owns damage and awards.
export function hitZombie(state, id, weaponId, zone = 'body') {
  const unchanged = { state, points: 0, hit: false, killed: false };
  if (state.status !== 'active' || !['body', 'head'].includes(zone)
      || typeof weaponId !== 'string' || !Object.hasOwn(WEAPONS, weaponId)) return unchanged;
  const index = state.zombies.findIndex((zombie) => zombie.id === id);
  const zombie = state.zombies[index];
  if (!zombie || zombie.health <= 0 || ['waiting', 'dead'].includes(zombie.phase)) return unchanged;
  const weapon = WEAPONS[weaponId];
  const damage = zone === 'head' ? weapon.headshotDamage : weapon.bodyDamage;
  const target = { ...zombie, health: Math.max(0, zombie.health - damage) };
  const killed = target.health === 0;
  if (killed) {
    enterPhase(target, 'dead');
    target.deathAt = state.elapsed;
    target.attackCooldown = 0;
  }
  const zombies = [...state.zombies];
  zombies[index] = target;
  const status = zombies.every((actor) => actor.health === 0) ? 'intermission' : state.status;
  return {
    state: { ...state, zombies, status,
      boardTimer: status === 'intermission' ? 0 : state.boardTimer,
      roundRemaining: status === 'intermission' ? ENCOUNTER_RULES.betweenRounds : state.roundRemaining },
    points: killed ? 150 : 10,
    hit: true,
    killed,
  };
}
