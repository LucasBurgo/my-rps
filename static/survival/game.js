import { advancePosition, lookDirection, START_POSITION } from './movement.js';
import { WEAPONS, WALL_BUYS, createCombat, currentWeapon, nearWallBuy,
  fireWeapon, beginReload, advanceCombat, switchWeapon, wallOffer, interactWallWeapon } from './combat.js';
import { playShot } from './audio.js';
import { createEncounter, advanceEncounter, hitZombie, nearBarricade, repairBarricade } from './zombies.js';
import { renderRound, renderInventory } from './hud.js';
import { createRunReporter } from './results.js';

const canvas = document.querySelector('#game-canvas');
const overlay = document.querySelector('#entry-overlay');
const enterButton = document.querySelector('#enter-room');
const resetButton = document.querySelector('#reset-position');
const loadingStatus = document.querySelector('#loading-status');
const lookHelp = document.querySelector('#control-status');
const patrolStatus = document.querySelector('#patrol-status');
const keys = new Set();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let world;
let ready = false;
let paused = true;
let started = false;
let hadCapture = false;
let dragging = false;
let dragPointerId;
let didDrag = false;
let lastPointer;
let dragStartPointer;
let yaw = 0;
let pitch = 0;
let previousTime;
let needsRender = true;
let lastRender = -Infinity;
let wasMoving = false;
let wasAnimating = false;
let reportFailure;
let combat = createCombat();
let gameTime = 0;
let fireHeld = false;
let spaceHeld = false;
let messageUntil = 0;
let encounter = createEncounter();
let hurtUntil = 0;
let hitUntil = 0;
let killingHit = false;
let pointUntil = 0;
let totalKills = 0;
const runReporter = createRunReporter();

const ui = Object.fromEntries([
  'points', 'weapon-name', 'ammo-loaded', 'ammo-reserve', 'reload-status',
  'inventory-count', 'reload-meter', 'reload-progress', 'wall-buy-prompt',
  'wall-buy-label', 'action-message', 'health-status', 'point-gain',
  'crosshair', 'round-number', 'round-banner', 'repair-prompt', 'repair-label', 'health-recovery',
].map((id) => [id, document.getElementById(id)]));

function setText(element, text) {
  if (element.textContent !== String(text)) element.textContent = text;
}

function nearbyWallWeapon(position) {
  let closest = null;
  let distance = Infinity;
  for (const wallBuy of WALL_BUYS) {
    if (!nearWallBuy(position, wallBuy)) continue;
    const candidate = Math.hypot(position.x - wallBuy.x, position.z - wallBuy.z);
    if (candidate < distance) {
      closest = wallBuy;
      distance = candidate;
    }
  }
  return closest;
}

function syncHud() {
  const weapon = currentWeapon(combat);
  setText(ui.points, combat.points);
  ui['point-gain'].hidden = paused || gameTime >= pointUntil;
  setText(ui['health-status'], `${2 - encounter.hitsTaken} / 2 HITS LEFT`);
  ui['health-recovery'].hidden = encounter.hitsTaken !== 1 || encounter.status === 'lost';
  setText(ui['health-recovery'], `Recovering · ${Math.ceil(encounter.recoveryRemaining)}s`);
  renderRound(ui['round-number'], encounter.round);
  if (!paused) setText(patrolStatus, encounter.status === 'intermission' ? 'NEXT ROUND' : `ROUND ${encounter.round}`);
  ui['round-banner'].hidden = paused || encounter.status !== 'intermission' && encounter.roundElapsed >= 3;
  setText(ui['round-banner'], encounter.status === 'intermission'
    ? `Round ${encounter.round} complete · Next round in ${Math.ceil(encounter.roundRemaining)}`
    : `Round ${encounter.round}`);
  document.body.classList.toggle('hurt', encounter.status !== 'lost' && gameTime < hurtUntil);
  document.body.classList.toggle('wounded', encounter.hitsTaken === 1 && encounter.status !== 'lost');
  document.body.style.setProperty('--wound-strength', String(Math.min(1, encounter.recoveryRemaining / 3)));
  ui.crosshair.classList.toggle('hit', gameTime < hitUntil);
  ui.crosshair.classList.toggle('kill', killingHit && gameTime < hitUntil);
  setText(ui['weapon-name'], WEAPONS[weapon.id].name);
  setText(ui['ammo-loaded'], weapon.loaded);
  setText(ui['ammo-reserve'], weapon.reserve);
  renderInventory(ui['inventory-count'], combat.weapons, combat.active);
  setText(ui['reload-status'], combat.reload ? 'RELOADING…'
    : weapon.loaded === 0 ? 'OUT OF AMMO' : 'READY');
  ui['reload-meter'].hidden = !combat.reload;
  if (combat.reload) {
    ui['reload-progress'].style.width = `${100 * (1 - combat.reload.remaining / combat.reload.duration)}%`;
  }
  const wallBuy = world ? nearbyWallWeapon(world.camera.position) : null;
  ui['wall-buy-prompt'].hidden = paused || !wallBuy;
  if (wallBuy) {
    const offer = wallOffer(combat, wallBuy.weaponId, wallBuy.price);
    const name = WEAPONS[wallBuy.weaponId].name;
    setText(ui['wall-buy-label'], offer.full ? `${name} · Ammo full`
      : `${offer.kind === 'ammo' ? `Refill ${name}` : name} · ${offer.price}${combat.points < offer.price ? ' · Not enough points' : ''}`);
  }
  ui['repair-prompt'].hidden = paused || !world || !nearBarricade(world.camera.position)
    || encounter.boardsRemaining === 5;
  setText(ui['repair-label'], 'Repair board');
  if (gameTime >= messageUntil) ui['action-message'].hidden = true;
}

function showMessage(text) {
  setText(ui['action-message'], text);
  ui['action-message'].hidden = false;
  messageUntil = gameTime + 1.7;
}

function stopFire() {
  fireHeld = false;
  spaceHeld = false;
}

function tryFire() {
  if (paused || !ready) return;
  const result = fireWeapon(combat);
  combat = result.state;
  if (result.fired) {
    world.syncEncounter(encounter, gameTime);
    const firedWeapon = currentWeapon(combat);
    const shot = { empty: firedWeapon.loaded === 0, loaded: firedWeapon.loaded, reserve: firedWeapon.reserve };
    const target = world.fire(gameTime, shot);
    if (target) {
      const impact = hitZombie(encounter, target.zombieId, currentWeapon(combat).id, target.zone);
      encounter = impact.state;
      if (impact.hit) {
        if (impact.killed) totalKills += 1;
        combat = { ...combat, points: combat.points + impact.points };
        setText(ui['point-gain'], `+${impact.points}`);
        pointUntil = gameTime + 1.1;
        hitUntil = gameTime + 0.18;
        killingHit = impact.killed;
        showMessage(`+${impact.points}${impact.killed ? target.zone === 'head' ? ' · Headshot' : ' · Kill' : ' · Hit'}`);
        world.syncEncounter(encounter, gameTime);
      }
    }
    playShot(firedWeapon.id, shot);
    needsRender = true;
  } else if (result.reason === 'empty') {
    showMessage('Out of ammunition');
  }
  syncHud();
}

function reloadHeldWeapon() {
  const result = beginReload(combat);
  combat = result.state;
  if (result.started) {
    stopFire();
    needsRender = true;
  } else if (result.reason === 'no-reserve') showMessage('No reserve ammunition');
  else if (result.reason === 'full') showMessage('Weapon already full');
  syncHud();
}

function cycleWeapon() {
  const result = switchWeapon(combat);
  combat = result.state;
  stopFire();
  if (result.switched) {
    world.setWeapon(currentWeapon(combat).id);
    showMessage(WEAPONS[currentWeapon(combat).id].name);
    needsRender = true;
  }
  syncHud();
}

function buyWallWeapon(wallBuy) {
  const offer = wallOffer(combat, wallBuy.weaponId, wallBuy.price);
  const result = interactWallWeapon(combat, wallBuy.weaponId, wallBuy.price,
    nearWallBuy(world.camera.position, wallBuy));
  combat = result.state;
  if (result.purchased) {
    stopFire();
    world.setWeapon(currentWeapon(combat).id);
    showMessage(`${WEAPONS[wallBuy.weaponId].name} acquired · Press 2 to switch`);
    needsRender = true;
  } else if (result.refilled) {
    stopFire();
    showMessage(`Ammo refilled · ${offer.price} points`);
    needsRender = true;
  } else if (result.reason === 'full') showMessage('Ammo already full');
  else if (result.reason === 'insufficient-points') showMessage(`You need ${offer.price} points`);
  else if (result.reason === 'out-of-range') showMessage('Move closer to the wall weapon');
  syncHud();
}

function interact() {
  const wallBuy = nearbyWallWeapon(world.camera.position);
  if (wallBuy) {
    buyWallWeapon(wallBuy);
  } else if (nearBarricade(world.camera.position)) {
    const result = repairBarricade(encounter, true);
    encounter = result.state;
    if (result.repaired) {
      world.syncEncounter(encounter, gameTime);
      showMessage('Board repaired');
      needsRender = true;
    } else if (result.reason === 'full') showMessage('Window fully repaired');
    syncHud();
  } else showMessage('Move closer to the wall weapon or window');
}

Object.defineProperty(window, '__survival', {
  value: Object.freeze({
    get state() {
      return Object.freeze({
        x: world?.camera.position.x ?? START_POSITION.x,
        z: world?.camera.position.z ?? START_POSITION.z,
        yaw, pitch, paused, ready,
        points: combat.points,
        weaponId: currentWeapon(combat).id,
        loaded: currentWeapon(combat).loaded,
        reserve: currentWeapon(combat).reserve,
        weapons: Object.freeze(combat.weapons.map((weapon) => Object.freeze({ ...weapon }))),
        active: combat.active,
        reloading: combat.reload !== null,
        reloadRemaining: combat.reload?.remaining ?? 0,
        totalShots: combat.totalShots,
        totalKills,
        encounterStatus: encounter.status,
        encounterTime: encounter.elapsed,
        round: encounter.round,
        roundElapsed: encounter.roundElapsed,
        roundRemaining: encounter.roundRemaining,
        hitsTaken: encounter.hitsTaken,
        recoveryRemaining: encounter.recoveryRemaining,
        lastHitAt: encounter.lastHitAt,
        hurtCooldown: encounter.hurtCooldown,
        boardsRemaining: encounter.boardsRemaining,
        zombies: Object.freeze(encounter.zombies.map((zombie) => Object.freeze({ ...zombie }))),
      });
    },
  }),
});

function pause() {
  paused = true;
  hadCapture = false;
  keys.clear();
  stopFire();
  dragging = false;
  if (dragPointerId !== undefined && canvas.hasPointerCapture(dragPointerId)) {
    canvas.releasePointerCapture(dragPointerId);
  }
  dragPointerId = undefined;
  lastPointer = undefined;
  dragStartPointer = undefined;
  previousTime = undefined;
  needsRender = true;
  document.body.classList.remove('playing');
  overlay.hidden = false;
  if (started && ready) {
    const ended = encounter.status === 'lost';
    runReporter.showMenu(ended, {
      round: encounter.round, points: combat.points, kills: totalKills,
      duration_seconds: Math.floor(encounter.elapsed),
    });
    enterButton.hidden = false;
    document.querySelector('#game-title').textContent = ended ? 'Game Over' : 'Paused';
    document.querySelector('#enter-label').textContent = ended ? 'Play again' : 'Resume patrol';
    document.querySelector('#entry-eyebrow').textContent = ended ? 'ENCOUNTER COMPLETE' : 'PATROL PAUSED';
    document.querySelector('#entry-description').textContent = ended
      ? `Two hits. The outpost has fallen on round ${encounter.round}. Final points: ${combat.points}.`
      : 'Your encounter is paused. Resume when you are ready.';
    loadingStatus.textContent = ended ? 'Play again to start a fresh encounter.' : 'Ready · Keyboard + mouse';
    resetButton.hidden = ended;
    patrolStatus.textContent = ended ? 'GAME OVER' : 'PAUSED';
  }
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  if (started && ready) enterButton.focus({ preventScroll: true });
}

function explainDragLook() {
  if (document.pointerLockElement === canvas) return;
  lookHelp.textContent = 'Hold left mouse and drag to look · Space fires · R reloads · E interacts · 2 switches';
}

function enterGameplay() {
  if (encounter.status === 'lost') {
    window.location.reload();
    return;
  }
  paused = false;
  started = true;
  keys.clear();
  stopFire();
  dragging = false;
  previousTime = undefined;
  overlay.hidden = true;
  runReporter.hideMenu();
  document.body.classList.add('playing', 'started');
  patrolStatus.textContent = 'EXPLORING';
  lookHelp.textContent = 'Left mouse fires · R reloads · E interacts · 2 switches · Esc pauses';
  canvas.focus({ preventScroll: true });
  needsRender = true;
}

function requestCapture() {
  if (paused || !ready || document.pointerLockElement === canvas) return;
  try {
    if (!canvas.requestPointerLock) {
      explainDragLook();
      return;
    }
    const result = canvas.requestPointerLock();
    if (result?.catch) result.catch(explainDragLook);
  } catch {
    explainDragLook();
  }
}

enterButton.addEventListener('click', () => {
  if (!ready) return;
  enterGameplay();
  requestCapture();
});

canvas.addEventListener('click', () => {
  if (!didDrag) requestCapture();
});

document.addEventListener('pointerlockerror', explainDragLook);
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) {
    if (paused) {
      document.exitPointerLock();
      return;
    }
    hadCapture = true;
    dragging = false;
    lookHelp.textContent = 'Left mouse fires · R reloads · E interacts · 2 switches · Esc pauses';
  } else if (hadCapture) {
    hadCapture = false;
    pause();
    enterButton.focus({ preventScroll: true });
  }
});

document.addEventListener('keydown', (event) => {
  if (event.code === 'Escape') {
    pause();
    return;
  }
  if (!paused && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(event.code)) {
    event.preventDefault();
    keys.add(event.code);
  }
  if (paused || !ready) return;
  if (['Space', 'KeyR', 'KeyE', 'Digit2'].includes(event.code)) event.preventDefault();
  if (event.code === 'Space') {
    if (!event.repeat) {
      spaceHeld = true;
      tryFire();
    }
  } else if (!event.repeat && event.code === 'KeyR') reloadHeldWeapon();
  else if (!event.repeat && event.code === 'KeyE') interact();
  else if (!event.repeat && event.code === 'Digit2') cycleWeapon();
});
document.addEventListener('keyup', (event) => {
  keys.delete(event.code);
  if (event.code === 'Space') spaceHeld = false;
});
window.addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});

function look(dx, dy) {
  ({ yaw, pitch } = lookDirection(yaw, pitch, dx, dy));
  world.camera.rotation.set(pitch, yaw, 0, 'YXZ');
  needsRender = true;
}

document.addEventListener('mousemove', (event) => {
  if (!paused && document.pointerLockElement === canvas) {
    look(event.movementX, event.movementY);
  }
});

canvas.addEventListener('pointerdown', (event) => {
  if (paused || event.button !== 0) return;
  if (document.pointerLockElement === canvas) {
    fireHeld = true;
    tryFire();
    event.preventDefault();
    return;
  }
  dragging = true;
  didDrag = false;
  dragPointerId = event.pointerId;
  lastPointer = { x: event.clientX, y: event.clientY };
  dragStartPointer = { ...lastPointer };
  canvas.setPointerCapture(event.pointerId);
  canvas.focus({ preventScroll: true });
  event.preventDefault();
});
canvas.addEventListener('pointermove', (event) => {
  if (paused || !dragging || document.pointerLockElement === canvas) return;
  if (Math.hypot(event.clientX - dragStartPointer.x, event.clientY - dragStartPointer.y) > 1) {
    didDrag = true;
  }
  look(event.clientX - lastPointer.x, event.clientY - lastPointer.y);
  lastPointer = { x: event.clientX, y: event.clientY };
});
for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(eventName, () => {
    fireHeld = false;
    dragging = false;
    dragPointerId = undefined;
    lastPointer = undefined;
    dragStartPointer = undefined;
  });
}

resetButton.addEventListener('click', () => {
  keys.clear();
  yaw = 0;
  pitch = 0;
  world.camera.position.set(START_POSITION.x, 1.65, START_POSITION.z);
  world.camera.rotation.set(0, 0, 0, 'YXZ');
  needsRender = true;
  enterButton.focus();
});
document.addEventListener('pointerup', () => { fireHeld = false; });

window.addEventListener('resize', () => {
  world?.resize();
  needsRender = true;
});

function frame(time) {
  try {
    const elapsed = previousTime === undefined ? 0 : Math.max((time - previousTime) / 1000, 0);
    previousTime = time;
    let moving = false;
    if (!paused) {
      const wasReloading = combat.reload !== null;
      gameTime += elapsed;
      combat = advanceCombat(combat, elapsed);
      if (wasReloading && !combat.reload) needsRender = true;
      const current = world.camera.position;
      const next = advancePosition(current, {
        forward: keys.has('KeyW'), backward: keys.has('KeyS'),
        left: keys.has('KeyA'), right: keys.has('KeyD'),
      }, yaw, elapsed);
      moving = Math.hypot(next.x - current.x, next.z - current.z) > 0.0001;
      world.camera.position.x = next.x;
      world.camera.position.z = next.z;
      const previousHits = encounter.hitsTaken;
      const previousHitAt = encounter.lastHitAt;
      encounter = advanceEncounter(encounter, elapsed, world.camera.position);
      world.syncEncounter(encounter, gameTime);
      if (encounter.lastHitAt !== previousHitAt) {
        hurtUntil = gameTime + 0.45;
        if (encounter.hitsTaken === 1) showMessage('You were hit · Get clear to recover');
      } else if (previousHits > 0 && encounter.hitsTaken === 0) showMessage('Health restored');
      if (encounter.status === 'lost') pause();
      if ((fireHeld || spaceHeld) && WEAPONS[currentWeapon(combat).id].automatic) tryFire();
      needsRender = true;
    }
    const animating = !paused && Boolean(combat.reload || world.isAnimating(gameTime));
    if (moving || wasMoving || animating || wasAnimating) needsRender = true;
    wasMoving = moving;
    wasAnimating = animating;
    syncHud();
    if (needsRender && time - lastRender >= 1000 / 30) {
      world.render(gameTime, moving && !reducedMotion.matches, {
        reloadProgress: combat.reload ? 1 - combat.reload.remaining / combat.reload.duration : null,
        reducedMotion: reducedMotion.matches,
        paused,
        loaded: currentWeapon(combat).loaded,
        reserve: currentWeapon(combat).reserve,
        reloadLoaded: combat.reload ? combat.weapons[combat.reload.slot].loaded : null,
        reloadReserve: combat.reload ? combat.weapons[combat.reload.slot].reserve : null,
      });
      needsRender = false;
      lastRender = time;
    }
    window.requestAnimationFrame(frame);
  } catch (error) {
    ready = false;
    pause();
    reportFailure(error);
  }
}

export async function initialize(onFailure) {
  reportFailure = onFailure;
  const { createRoomScene } = await import('./scene.js');
  world = createRoomScene(canvas);
  world.resize();
  world.setWeapon(currentWeapon(combat).id);
  world.syncEncounter(encounter, 0);
  // The native Start form already navigated here; enter as soon as rendering works.
  world.render(0, false);
  ready = true;
  enterButton.disabled = false;
  loadingStatus.textContent = 'Ready · Keyboard + mouse';
  enterGameplay();
  lookHelp.textContent = 'Click to capture mouse · Or drag to look and Space to fire · R reload · E interact · 2 switch';
  syncHud();
  window.requestAnimationFrame(frame);
}
