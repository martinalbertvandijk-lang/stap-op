'use strict';

const assert = require('node:assert');
const gameLib = require('../game');
const bot = require('../bot');

let rngState = 99;
function rng() {
  rngState = (rngState * 1103515245 + 12345) % 2147483648;
  return rngState / 2147483648;
}

for (let run = 0; run < 15; run++) {
  const count = 2 + Math.floor(rng() * 3);
  const game = gameLib.createGame(
    Array.from({ length: count }, (_, i) => `Robot ${i + 1}`),
    rng
  );
  let moves = 0;
  while (game.phase === 'playing') {
    assert.ok(moves < 8000, 'bot-spel loopt niet oneindig door');
    moves += 1;
    const idx = game.turn;
    const action = bot.chooseAction(game, idx);
    const res = gameLib.playCard(game, idx, action);
    assert.strictEqual(res.ok, true, `illegale robotzet: ${res.error} (${JSON.stringify(action)})`);
  }
  const winner = game.players[game.winner];
  for (const [card, max] of Object.entries(gameLib.DISTANCE_MAX)) {
    assert.ok(winner.distances[card] >= max, `robot-winnaar heeft ${card} voltooid`);
  }
  console.log(`✓ potje ${run + 1}: ${winner.name} won in ${moves} zetten`);
}

const game = gameLib.createGame(['Robot', 'Mens'], rng);
game.players[0].statusStack.push('stapop');
game.players[1].statusStack.push('stapop');
game.players[1].hand = ['lekkeband'];
const action = bot.chooseAction(game, 1);
assert.strictEqual(action.kind, 'attack', 'bot valt aan als hij zelf niets kan rijden');
assert.strictEqual(action.card, 'lekkeband');

game.players[1].hand = ['km10', 'rijwielhersteller'];
game.players[1].statusStack.push('lekkeband');
const remedy = bot.chooseAction(game, 1);
assert.deepStrictEqual(remedy, { kind: 'self', card: 'rijwielhersteller' }, 'bot lost eerst zijn lekke band op');

console.log('\nAlle bot-tests geslaagd.');
