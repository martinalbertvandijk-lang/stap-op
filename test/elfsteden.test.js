'use strict';

const assert = require('node:assert');
const gameLib = require('../elfsteden');
const bot = require('../elfstedenbot');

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
  assert.strictEqual(deck.length, 64, 'totale trekstapel');
  const counts = {};
  for (const c of deck) counts[c] = (counts[c] || 0) + 1;
  for (const [card, count] of gameLib.DECK_COMPOSITION) {
    assert.strictEqual(counts[card], count, `${card} count`);
  }
  assert.strictEqual(gameLib.CITY_COPIES.leeuwarden, 5);
  assert.strictEqual(gameLib.CITY_COPIES.dokkum, 4);
}

function distancesSumTo200() {
  const total = gameLib.CITIES.reduce((sum, c) => sum + c.km, 0);
  assert.strictEqual(total, 200, 'de 11 steden samen zijn precies 200 km');
  assert.strictEqual(gameLib.TOTAL_KM, 200);
  assert.strictEqual(gameLib.CITIES.length, 11);
}

function handSizeAndTurnFlow() {
  const game = freshGame();
  assert.strictEqual(game.players.length, 3);
  for (const p of game.players) {
    assert.strictEqual(gameLib.hasStamped(p, 'leeuwarden'), false);
    assert.strictEqual(p.startOpen, false);
  }
  assert.strictEqual(game.turn, 0);
  assert.strictEqual(game.phase, 'playing');
}

function stampingRequiresItGietOan() {
  const game = freshGame();
  const p = game.players[0];
  if (!p.hand.includes('leeuwarden')) p.hand.push('leeuwarden');
  const res = gameLib.playCard(game, 0, { kind: 'self', card: 'leeuwarden' });
  assert.strictEqual(res.ok, false, 'stempelen zonder It giet oan! is verboden');
  assert.ok(res.error.includes('It giet oan'));

  p.hand.push('itgietoan');
  assert.strictEqual(gameLib.playCard(game, 0, { kind: 'self', card: 'itgietoan' }).ok, true);
  assert.strictEqual(p.startOpen, true);
  game.turn = 0;
  p.hand.push('leeuwarden');
  const res2 = gameLib.playCard(game, 0, { kind: 'self', card: 'leeuwarden' });
  assert.strictEqual(res2.ok, true, 'met It giet oan! mag stempelen: ' + res2.error);
  assert.ok(gameLib.hasStamped(p, 'leeuwarden'));
  assert.strictEqual(gameLib.totalKm(p), 10);
}

function duplicateCityMustBeDiscarded() {
  const game = freshGame();
  const p = game.players[0];
  p.startOpen = true;
  p.stamped.push('sneek');
  p.hand.push('sneek');
  const res = gameLib.playCard(game, 0, { kind: 'self', card: 'sneek' });
  assert.strictEqual(res.ok, false, 'dubbele stad kan niet zelf gespeeld worden');
  assert.ok(res.error.includes('afleggen'));
  const res2 = gameLib.playCard(game, 0, { kind: 'afleggen', card: 'sneek' });
  assert.strictEqual(res2.ok, true);
  assert.strictEqual(game.discardPile.includes('sneek'), true);
}

function wakRemovesHighestKmStamp() {
  const game = freshGame();
  const victim = game.players[1];
  victim.startOpen = true;
  victim.stamped.push('sneek', 'dokkum', 'franeker');
  assert.strictEqual(gameLib.wakLossCity(victim), 'dokkum', 'Dokkum (30 km) is het zwaarste eind');
  game.players[0].hand.push('wak');
  const res = gameLib.playCard(game, 0, { kind: 'attack', card: 'wak', target: 1 });
  assert.strictEqual(res.ok, true, res.error);
  assert.ok(!gameLib.hasStamped(victim, 'dokkum'));
  assert.ok(gameLib.hasStamped(victim, 'sneek') && gameLib.hasStamped(victim, 'franeker'));
  assert.strictEqual(game.discardPile.includes('dokkum'), true, 'de ingeleverde kaart gaat naar de aflegstapel');
}

function wakNeedsOpenStartAndStamps() {
  const game = freshGame();
  game.players[0].hand.push('wak');
  const still = game.players[1];
  const res = gameLib.playCard(game, 0, { kind: 'attack', card: 'wak', target: 1 });
  assert.strictEqual(res.ok, false, 'geen Wak bij iemand die nog stil ligt');
  still.startOpen = true;
  const res2 = gameLib.playCard(game, 0, { kind: 'attack', card: 'wak', target: 1 });
  assert.strictEqual(res2.ok, false, 'geen Wak zonder stempels op de kaart');
  still.stamped.push('ijlst');
  const res3 = gameLib.playCard(game, 0, { kind: 'attack', card: 'wak', target: 1 });
  assert.strictEqual(res3.ok, true, res3.error);
  assert.strictEqual(still.stamped.length, 0);
}

function wakTieBreakIsDeterministic() {
  const p = gameLib.createPlayer(0, 'T');
  p.stamped.push('bolsward', 'harlingen', 'stavoren');
  assert.strictEqual(gameLib.wakLossCity(p), 'harlingen', 'bij gelijke km wint de laatste stad op de route');
}

function winningRequiresAllElevenCities() {
  const game = freshGame();
  const p = game.players[0];
  p.startOpen = true;
  for (const city of gameLib.CITY_IDS.slice(0, 10)) p.stamped.push(city);
  assert.strictEqual(gameLib.hasWon(p), false, '10 steden is nog niet gewonnen');

  game.turn = 0;
  const last = gameLib.CITY_IDS[10];
  p.hand.push(last);
  const res = gameLib.playCard(game, 0, { kind: 'afleggen', card: last });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(game.phase, 'playing', 'afleggen van de laatste stad maakt geen winnaar');

  game.turn = 0;
  p.hand.push(last);
  const res2 = gameLib.playCard(game, 0, { kind: 'self', card: last });
  assert.strictEqual(res2.ok, true, res2.error);
  assert.strictEqual(gameLib.totalKm(p), 200);
  assert.strictEqual(game.phase, 'finished', '11 steden = gewonnen');
  assert.strictEqual(game.players[game.winner].name, 'Anouk');
}

function publicStateHidesHands() {
  const game = freshGame();
  const tvState = gameLib.publicState(game, null);
  assert.ok(tvState.players.every((p) => p.hand === undefined), 'TV ziet geen handen');
  assert.strictEqual(tvState.players[0].handCount >= 5, true);
  const meState = gameLib.publicState(game, 0);
  assert.ok(Array.isArray(meState.players[0].hand), 'speler ziet de eigen hand');
  assert.ok(Array.isArray(meState.players[1].stamped), 'stempelkaarten zijn openbaar');
}

function recycleDeckKeepsGameRunning() {
  const game = freshGame();
  for (const p of game.players) p.hand = ['leeuwarden'];
  game.drawPile = [];
  game.discardPile = ['wak', 'leeuwarden', 'sneek', 'itgietoan', 'franeker', 'dokkum'];
  gameLib.recycleDeck(game);
  assert.strictEqual(game.drawPile.length, 6);
  assert.strictEqual(game.discardPile.length, 0);
  for (const p of game.players) assert.strictEqual(p.hand.length, 1, 'elke speler houdt één kaart over');
}

function botPlaysLegalGames() {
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
    assert.strictEqual(winner.stamped.length, 11, 'robot-winnaar heeft alle 11 steden');
    assert.strictEqual(gameLib.totalKm(winner), 200, 'robot-winnaar heeft precies 200 km');
  }
}

const tests = [
  deckCountMatchesComposition,
  distancesSumTo200,
  handSizeAndTurnFlow,
  stampingRequiresItGietOan,
  duplicateCityMustBeDiscarded,
  wakRemovesHighestKmStamp,
  wakNeedsOpenStartAndStamps,
  wakTieBreakIsDeterministic,
  winningRequiresAllElevenCities,
  publicStateHidesHands,
  recycleDeckKeepsGameRunning,
  botPlaysLegalGames,
];

for (const test of tests) {
  test();
  console.log('✓', test.name);
}
console.log(`Elfstedenspel-engine: ${tests.length} tests OK`);
