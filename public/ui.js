'use strict';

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

function showToast(message) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}
