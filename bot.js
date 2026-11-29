'use strict';

const gameLib = require('./game');

const KM_ORDER = ['km10', 'km8', 'km6', 'km5'];
const ATTACK_CARDS = ['lekkeband', 'overweg', 'jeugdherberg', 'tegenwind'];

function remedyFor(hazard) {
  if (hazard === 'lekkeband') return 'rijwielhersteller';
  if (hazard === 'overweg') return 'bomen';
  return null;
}

function leaders(game, selfIdx) {
  return game.players
    .map((p, i) => ({ i, total: gameLib.totalKm(p) }))
    .filter((p) => p.i !== selfIdx)
    .sort((a, b) => b.total - a.total);
}

function attackAction(game, playerIdx) {
  for (const target of leaders(game, playerIdx)) {
    for (const card of ATTACK_CARDS) {
      if (!game.players[playerIdx].hand.includes(card)) continue;
      if (gameLib.canAttack(game, playerIdx, target.i, card).ok) {
        return { kind: 'attack', card, target: target.i };
      }
    }
  }
  return null;
}

function discardCard(game, playerIdx) {
  const p = game.players[playerIdx];
  const top = gameLib.statusTop(p);

  const maxedKm = KM_ORDER.find((c) => p.hand.includes(c) && p.distances[c] >= gameLib.DISTANCE_MAX[c]);
  if (maxedKm) return maxedKm;
  if (p.hand.includes('stapop') && top === 'stapop') return 'stapop';
  const unneededRemedy = p.hand.find((c) => {
    if (c === 'rijwielhersteller') return top !== 'lekkeband';
    if (c === 'bomen') return top !== 'overweg';
    return false;
  });
  if (unneededRemedy) return unneededRemedy;
  if (p.hand.includes('meewind') && gameLib.windTop(p) === 'meewind') return 'meewind';
  const hindernis = p.hand.find((c) => ATTACK_CARDS.includes(c) && c !== 'tegenwind');
  if (hindernis) return hindernis;
  const spareKm = KM_ORDER.find((c) => p.hand.includes(c));
  if (spareKm) return spareKm;
  return p.hand[0];
}

function chooseAction(game, playerIdx) {
  const p = game.players[playerIdx];
  const top = gameLib.statusTop(p);

  const remedy = remedyFor(top);
  if (remedy && p.hand.includes(remedy)) return { kind: 'self', card: remedy };

  if (top !== 'stapop' && p.hand.includes('stapop') && gameLib.canPlaySelf(p, 'stapop').ok) {
    return { kind: 'self', card: 'stapop' };
  }

  for (const card of KM_ORDER) {
    if (p.hand.includes(card) && gameLib.canPlaySelf(p, card).ok) {
      return { kind: 'self', card };
    }
  }

  if (p.hand.includes('meewind') && gameLib.canPlaySelf(p, 'meewind').ok) {
    const wantsWind = p.hand.some((c) => c === 'km8' || c === 'km10') || gameLib.totalKm(p) >= 60;
    if (wantsWind) return { kind: 'self', card: 'meewind' };
  }

  const attack = attackAction(game, playerIdx);
  if (attack) return attack;

  return { kind: 'afleggen', card: discardCard(game, playerIdx) };
}

module.exports = { chooseAction };
