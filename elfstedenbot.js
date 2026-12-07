'use strict';

const gameLib = require('./elfsteden');

// Stempelen mag pas met een open It giet oan!; daarna speelt de robot de
// ontbrekende steden (zwaarste eerst, zodat de voorsprong op de kaart staat),
// pikt koplopers met een Wak en legt alleen echt nutteloze kaarten af.
function chooseAction(game, playerIdx) {
  const p = game.players[playerIdx];

  if (!p.startOpen && p.hand.includes('itgietoan')) {
    return { kind: 'self', card: 'itgietoan' };
  }

  if (p.startOpen) {
    const missing = p.hand
      .filter((c) => gameLib.isCity(c) && !gameLib.hasStamped(p, c))
      .sort((a, b) => gameLib.cityKm(b) - gameLib.cityKm(a));
    if (missing.length) return { kind: 'self', card: missing[0] };
  }

  const leaders = game.players
    .map((q, i) => ({ i, total: gameLib.totalKm(q) }))
    .filter((q) => q.i !== playerIdx && q.total > 0)
    .sort((a, b) => b.total - a.total);
  for (const leader of leaders) {
    if (p.hand.includes('wak') && gameLib.canAttack(game, playerIdx, leader.i, 'wak').ok) {
      return { kind: 'attack', card: 'wak', target: leader.i };
    }
  }

  return { kind: 'afleggen', card: discardCard(game, playerIdx) };
}

function discardCard(game, playerIdx) {
  const p = game.players[playerIdx];

  const dupelicate = p.hand.find((c) => gameLib.isCity(c) && gameLib.hasStamped(p, c));
  if (dupelicate) return dupelicate;

  if (p.hand.includes('itgietoan') && p.startOpen) return 'itgietoan';

  const spareCity = p.hand.find((c) => gameLib.isCity(c));
  if (spareCity) return spareCity;

  return p.hand[0];
}

module.exports = { chooseAction };
