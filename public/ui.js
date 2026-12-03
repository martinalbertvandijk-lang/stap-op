'use strict';

const DISTANCE_MAX = { km5: 8, km6: 4, km8: 2, km10: 2 };

const CARD_NAMES = {
  km5: '5 km',
  km6: '6 km',
  km8: '8 km',
  km10: '10 km',
  lekkeband: 'Lekke band',
  overweg: 'Gesloten overweg',
  jeugdherberg: 'Jeugdherberg',
  tegenwind: 'Tegenwind',
  rijwielhersteller: 'Rijwielhersteller',
  bomen: 'Bomen gaan open',
  meewind: 'Wind mee',
  stapop: 'Stap op!',
};

const CARD_SUBS = {
  km5: 'etappe',
  km6: 'etappe',
  km8: 'etappe — wind mee nodig',
  km10: 'etappe — wind mee nodig',
  lekkeband: 'hindernis',
  overweg: 'hindernis',
  jeugdherberg: 'hindernis',
  tegenwind: 'hindernis',
  rijwielhersteller: 'herstelt lekke band',
  bomen: 'opent overweg',
  meewind: 'maakt 8 en 10 km mogelijk',
  stapop: 'start je fietstocht',
};

function cardClass(card) {
  if (card.startsWith('km')) return 'card-afstand';
  if (['lekkeband', 'overweg', 'jeugdherberg', 'tegenwind'].includes(card)) return 'card-hindernis';
  if (['rijwielhersteller', 'bomen', 'meewind'].includes(card)) return 'card-herstel';
  return 'card-start';
}

function cardChip(card) {
  const el = document.createElement('div');
  el.className = `card-chip ${cardClass(card)}`;
  const name = document.createElement('span');
  name.textContent = CARD_NAMES[card] || card;
  el.appendChild(name);
  const sub = document.createElement('span');
  sub.className = 'sub';
  sub.textContent = CARD_SUBS[card] || '';
  el.appendChild(sub);
  return el;
}

// Compact overzicht 'x/max' per etappesoort: handig om te zien of een
// tegenstander nog een etappe kan rijden (en of Tegenwind dus nog zin heeft).
function etappeChips(distances) {
  const wrap = document.createElement('span');
  wrap.className = 'etappes';
  for (const card of ['km5', 'km6', 'km8', 'km10']) {
    const n = (distances && distances[card]) || 0;
    const max = DISTANCE_MAX[card];
    const chip = document.createElement('span');
    chip.className = 'badge kmchip' + (n >= max ? ' done' : '');
    chip.textContent = `${card.slice(2)} km ${n}/${max}`;
    wrap.appendChild(chip);
  }
  return wrap;
}

function showToast(message) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}
