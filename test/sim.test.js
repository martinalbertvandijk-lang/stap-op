'use strict';

const assert = require('node:assert');
const gameLib = require('../game');

let rngState = 7;
function rng() {
  rngState = (rngState * 1103515245 + 12345) % 2147483648;
  return rngState / 2147483648;
}

function pick(arr) {
  return arr[Math.floor(rng() * arr.length)];
}

for (let run = 0; run < 25; run++) {
  const game = gameLib.createGame(['A', 'B', 'C', 'D'].slice(0, 2 + Math.floor(rng() * 3)), rng);
  let moves = 0;
  while (game.phase === 'playing') {
    assert.ok(moves < 5000, 'spel loopt niet oneindig door');
    moves += 1;
    const p = game.players[game.turn];
    const opponents = game.players
      .map((_, i) => i)
      .filter((i) => i !== game.turn);

    const selfOptions = [];
    const attackOptions = [];
    const discardOptions = [];
    for (const card of p.hand) {
      if (gameLib.isCardPlayableOnSelf(game, game.turn, card)) {
        selfOptions.push({ kind: 'self', card });
      }
      for (const t of opponents) {
        if (gameLib.canAttack(game, game.turn, t, card).ok) {
          attackOptions.push({ kind: 'attack', card, target: t });
        }
      }
      discardOptions.push({ kind: 'afleggen', card });
    }
    const options = selfOptions.length
      ? selfOptions.concat(attackOptions.slice(0, 1), discardOptions.slice(0, 1))
      : attackOptions.length
        ? attackOptions.concat(discardOptions.slice(0, 1))
        : discardOptions;
    assert.ok(options.length > 0);
    const res = gameLib.playCard(game, game.turn, pick(options));
    assert.strictEqual(res.ok, true, res.error);
  }
  assert.strictEqual(game.phase, 'finished');
  assert.ok(game.winner !== null);
  const w = game.players[game.winner];
  for (const [card, max] of Object.entries(gameLib.DISTANCE_MAX)) {
    assert.ok(w.distances[card] >= max, `winnaar heeft ${card} voltooid`);
  }
  console.log(`✓ potje ${run + 1}: ${w.name} won in ${moves} zetten`);
}

console.log('\nAlle 25 simulaties voltooid zonder blokkades.');
