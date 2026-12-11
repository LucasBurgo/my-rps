// Only the round text and two compact carried-weapon silhouettes belong here.
export function renderRound(element, round) {
  const value = Math.max(1, Math.trunc(round));
  if (element.dataset.round === String(value)) return;
  element.dataset.round = String(value);
  element.dataset.format = 'text';
  element.removeAttribute('role');
  element.setAttribute('aria-label', `Round ${value}`);
  element.textContent = `Round ${value}`;
}

export function renderInventory(element, weapons, active) {
  const signature = `${weapons.map((weapon) => weapon.id).join(',')}:${active}`;
  if (element.dataset.inventory === signature) return;
  element.dataset.inventory = signature;
  element.replaceChildren();
  for (let slot = 0; slot < 2; slot += 1) {
    const weapon = weapons[slot];
    const indicator = document.createElement('span');
    indicator.className = `weapon-slot${slot === active ? ' active' : ''}${weapon ? '' : ' empty'}`;
    indicator.dataset.slot = String(slot);
    indicator.dataset.weapon = weapon?.id ?? '';
    indicator.setAttribute('aria-label', `Slot ${slot + 1}: ${weapon?.id ?? 'empty'}${slot === active ? ', equipped' : ''}`);
    if (weapon) {
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 80 24');
      icon.setAttribute('aria-hidden', 'true');
      const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      shape.setAttribute('d', weapon.id === 'm1911'
        ? 'M14 5h42l7 4v6H41l-5 8H23l5-11H14z M44 5V3h5v2z M58 9h12v4H58z'
        : weapon.id === 'sten'
        ? 'M5 8h19v-2h27v3h22v3H51v3H39v7h-5v-9H24v2H5v-2h16v-3H5z M45 13h5v9h-5z'
        : 'M4 14l17-5h26V7h3v2h27v3H47v3H30l-5 6h-7l3-6-17 6z');
      icon.append(shape);
      indicator.append(icon);
    }
    element.append(indicator);
  }
}
