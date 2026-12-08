'use strict';

const gameLib = require('./elfsteden');

// Stempelen mag pas met een open It giet oan!; de steden mogen in willekeurige
// volgorde. Pech wordt eerst opgelost, koplopers worden gepest met Wak en
// pechkaarten, en alleen echt nutteloze kaarten worden afgelegd.
function remedyFor(hazard) {
  if (hazard === 'scheur') return 'veegwagen';
  if (hazard === 'schaatsen') return 'slijpmachine';
  return null;
}

function chooseAction(game, playerIdx) {
  const p = game.players[playerIdx];
  const top = gameLib.statusTop(p);

  const remedy = remedyFor(top);
  if (remedy && p.hand.includes(remedy)) return { kind: 'self', card: remedy };

  if (top !== 'itgietoan' && p.hand.includes('itgietoan') && gameLib.canPlaySelf(p, 'itgietoan').ok) {
    return { kind: 'self', card: 'itgietoan' };
  }

  if (top === 'itgietoan') {
    const city = p.hand.find((c) => gameLib.isCity(c) && !gameLib.hasStamped(p, c));
    if (city) return { kind: 'self', card: city };
  }

  const attack = attackAction(game, playerIdx);
  if (attack) return attack;

  return { kind: 'afleggen', card: discardCard(game, playerIdx) };
}

function leaders(game, selfIdx) {
  return game.players
    .map((q, i) => ({ i, total: gameLib.totalKm(q) }))
    .filter((q) => q.i !== selfIdx)
    .sort((a, b) => b.total - a.total);
}

function attackAction(game, playerIdx) {
  for (const target of leaders(game, playerIdx)) {
    for (const card of ['wak', 'scheur', 'schaatsen', 'kluun']) {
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

  const duplicate = p.hand.find((c) => gameLib.isCity(c) && gameLib.hasStamped(p, c));
  if (duplicate) return duplicate;

  if (p.hand.includes('itgietoan') && top === 'itgietoan') return 'itgietoan';

  const unneededRemedy = p.hand.find((c) => {
    if (c === 'veegwagen') return top !== 'scheur';
    if (c === 'slijpmachine') return top !== 'schaatsen';
    return false;
  });
  if (unneededRemedy) return unneededRemedy;

  const pech = p.hand.find((c) => gameLib.ATTACK_CARDS.includes(c));
  if (pech) return pech;

  return p.hand[0];
}

module.exports = { chooseAction };
