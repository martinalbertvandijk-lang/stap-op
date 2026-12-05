'use strict';

const assert = require('node:assert');
const gameLib = require('../game');

let rngState = 42;
function rng() {
  rngState = (rngState * 1103515245 + 12345) % 2147483648;
  return rngState / 2147483648;
}

function freshGame() {
  return gameLib.createGame(['Anouk', 'Bram', 'Chantal'], rng);
}

function deckCountMatchesComposition() {
  const deck = gameLib.createDeck(rng);
  assert.strictEqual(deck.length, 99);
  const counts = {};
  for (const c of deck) counts[c] = (counts[c] || 0) + 1;
  for (const [card, count] of gameLib.DECK_COMPOSITION) {
    assert.strictEqual(counts[card], count, `${card} count`);
  }
}

function handSizeAndTurnFlow() {
  const game = freshGame();
  assert.strictEqual(game.players.length, 3);
  for (const p of game.players) {
    assert.strictEqual(gameLib.stapopOpen(p), false);
    assert.strictEqual(gameLib.windTop(p), null);
    assert.strictEqual(gameLib.totalKm(p), 0);
  }
  assert.strictEqual(game.turn, 0);
  assert.strictEqual(game.players[0].hand.length, gameLib.HAND_SIZE + 1, 'startspeler trekt aan het begin van de beurt');
  assert.strictEqual(game.players[1].hand.length, gameLib.HAND_SIZE);
  assert.strictEqual(game.drawPile.length, 99 - 3 * gameLib.HAND_SIZE - 1);
}

function distanceRequiresStapop() {
  const game = freshGame();
  game.players.forEach((pl) => pl.hand.push('km5'));
  const res = gameLib.playCard(game, 0, { kind: 'self', card: 'km5' });
  assert.strictEqual(res.ok, false);
  assert.match(res.error, /Stap op/);
}

function distanceRulesAndDistribution() {
  const game = freshGame();
  const p = game.players[0];
  p.statusStack.push('stapop');
  p.hand.push('km8');
  let res = gameLib.playCard(game, 0, { kind: 'self', card: 'km8' });
  assert.strictEqual(res.ok, false);
  assert.match(res.error, /Wind mee/);

  p.windStack.push('meewind');
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'km8' });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(p.distances.km8, 1);
  assert.strictEqual(game.turn, 1, 'beurt gaat door naar volgende speler');

  game.turn = 0;
  p.distances.km8 = 2;
  p.hand.push('km8');
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'km8' });
  assert.strictEqual(res.ok, false);
  assert.match(res.error, /voltooid/);
}

function hazardAndRemedyCycle() {
  const game = freshGame();
  const victim = game.players[0];
  victim.statusStack.push('stapop');

  game.turn = 1;
  game.players[1].hand.push('lekkeband');
  let res = gameLib.playCard(game, 1, { kind: 'attack', card: 'lekkeband', target: 0 });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(gameLib.activeHazard(victim), 'lekkeband');
  assert.strictEqual(gameLib.stapopOpen(victim), false, 'hindernis bedekt de Stap op-kaart');

  victim.hand.push('km5');
  game.turn = 0;
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'km5' });
  assert.strictEqual(res.ok, false, 'rijden met lekke band is verboden');

  res = gameLib.playCard(game, 0, { kind: 'self', card: 'stapop' });
  assert.strictEqual(res.ok, false, 'stap op werkt niet bij een lekke band');

  victim.hand.push('rijwielhersteller');
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'rijwielhersteller' });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(gameLib.activeHazard(victim), null);

  victim.hand.push('km5');
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'km5' });
  assert.strictEqual(res.ok, false, 'na herstel eerst opnieuw Stap op');

  victim.hand.push('stapop');
  game.turn = 0;
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'stapop' });
  assert.strictEqual(res.ok, true);
  victim.hand.push('km5');
  game.turn = 0;
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'km5' });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(victim.distances.km5, 1);
}

function tegenwindRules() {
  const game = freshGame();
  const victim = game.players[0];
  victim.statusStack.push('stapop');
  victim.windStack.push('meewind');

  game.turn = 1;
  game.players[1].hand.push('tegenwind');
  let res = gameLib.playCard(game, 1, { kind: 'attack', card: 'tegenwind', target: 0 });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(gameLib.windTop(victim), 'tegenwind');

  victim.hand.push('km10');
  game.turn = 0;
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'km10' });
  assert.strictEqual(res.ok, false, 'tegenwind blokkeert 10 km');

  victim.hand.push('meewind');
  game.turn = 1;
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'meewind' });
  assert.strictEqual(res.ok, false, 'niet jouw beurt');
  game.turn = 0;
  res = gameLib.playCard(game, 0, { kind: 'self', card: 'meewind' });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(gameLib.windTop(victim), 'meewind', 'wind mee heft tegenwind op');

  res = gameLib.playCard(game, 0, { kind: 'self', card: 'tegenwind' });
  assert.strictEqual(res.ok, false, 'tegenwind is geen zelfkaart');

  game.turn = 1;
  game.players[1].hand.push('tegenwind');
  res = gameLib.playCard(game, 1, { kind: 'attack', card: 'tegenwind', target: 0 });
  assert.strictEqual(res.ok, true, 'tegenwind op nieuwe meewind is toegestaan');

  game.turn = 1;
  game.players[1].hand.push('tegenwind');
  res = gameLib.playCard(game, 1, { kind: 'attack', card: 'tegenwind', target: 0 });
  assert.strictEqual(res.ok, false, 'dubbele tegenwind is zinloos en verboden');
}

function hindernisRequiresOpenStapop() {
  const game = freshGame();
  game.turn = 1;
  game.players[1].hand.push('jeugdherberg');
  const res = gameLib.playCard(game, 1, { kind: 'attack', card: 'jeugdherberg', target: 0 });
  assert.strictEqual(res.ok, false, 'hindernis mag alleen op open Stap op');
}

function discardAndRecycle() {
  // Met 3+ spelers gaan dubbel gereden afstandskaarten bij elke herschikking
  // mee terug in de pot; de km-status/etappetellers blijven onaangetast.
  const game = freshGame();
  game.drawPile = [];
  game.discardPile = ['km5', 'km6'];
  game.players[0].distances = { km5: 3, km6: 2, km8: 1, km10: 0 };
  game.players[1].statusStack.push('stapop', 'lekkeband');
  game.players[1].windStack.push('tegenwind');

  game.players[0].hand.push('stapop');
  const res = gameLib.playCard(game, 0, { kind: 'afleggen', card: 'stapop' });
  assert.strictEqual(res.ok, true);

  assert.strictEqual(game.discardPile.length, 0, 'aflegstapel is meegenomen in de nieuwe trekstapel');
  assert.ok(game.drawPile.length > 0);
  assert.strictEqual(game.players[0].distances.km5, 3, 'km-status blijft behouden bij 3+ spelers');
  assert.strictEqual(game.players[0].distances.km6, 2, 'etappetellers blijven staan');
  const km5InPile = game.drawPile.filter((c) => c === 'km5').length;
  const km6InPile = game.drawPile.filter((c) => c === 'km6').length;
  assert.strictEqual(km5InPile, 3, '5 km in de pot: 1 afgelegd + 2 dubbel gereden');
  assert.strictEqual(km6InPile, 2, '6 km in de pot: 1 afgelegd + 1 dubbel gereden');
  assert.deepStrictEqual(game.players[1].statusStack, ['lekkeband'], 'bovenste statuskaart blijft liggen');
  assert.deepStrictEqual(game.players[1].windStack, ['tegenwind'], 'windstapel bovenop blijft liggen');
  assert.ok(game.log.some((l) => l.includes('Dubbel gereden afstandskaarten')), 'log meldt de afstandsrecycling');

  // Met 2 spelers blijft het oude vangnet: afstandsstapels inkorten tot 1 per soort.
  const twee = gameLib.createGame(['Anouk', 'Bram'], rng);
  twee.drawPile = [];
  twee.discardPile = ['km5'];
  twee.players[0].distances = { km5: 3, km6: 0, km8: 0, km10: 0 };
  twee.players[0].hand.push('stapop');
  const res2 = gameLib.playCard(twee, 0, { kind: 'afleggen', card: 'stapop' });
  assert.strictEqual(res2.ok, true);
  assert.strictEqual(twee.players[0].distances.km5, 1, 'bij 2 spelers kort het vangnet de afstandsstapels nog in');
}

function winConditionExact() {
  const game = freshGame();
  const p = game.players[0];
  p.distances = { km5: 8, km6: 4, km8: 2, km10: 1 };
  p.statusStack.push('stapop');
  p.windStack.push('meewind');
  p.hand.push('km10');
  game.turn = 0;
  const res = gameLib.playCard(game, 0, { kind: 'self', card: 'km10' });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(game.phase, 'finished');
  assert.strictEqual(game.winner, 0);

  const second = freshGame();
  second.players[0].distances = { km5: 8, km6: 4, km8: 2, km10: 2 };
  assert.strictEqual(gameLib.hasWon(second.players[0]), true);
}

function outOfTurnRejected() {
  const game = freshGame();
  const p = game.players[0];
  p.statusStack.push('stapop');
  p.hand.push('km5');
  game.turn = 1;
  const res = gameLib.playCard(game, 0, { kind: 'self', card: 'km5' });
  assert.strictEqual(res.ok, false);
  assert.match(res.error, /beurt/);
}

const tests = [
  deckCountMatchesComposition,
  handSizeAndTurnFlow,
  distanceRequiresStapop,
  distanceRulesAndDistribution,
  hazardAndRemedyCycle,
  tegenwindRules,
  hindernisRequiresOpenStapop,
  discardAndRecycle,
  winConditionExact,
  outOfTurnRejected,
];

for (const test of tests) {
  test();
  console.log(`✓ ${test.name}`);
}
console.log(`\nAlle ${tests.length} engine-tests geslaagd.`);
