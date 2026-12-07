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

function startOpenPlayer(p) {
  p.statusStack = ['itgietoan'];
}

function play0(game, action) {
  game.turn = 0;
  return gameLib.playCard(game, 0, action);
}

function deckCountMatchesComposition() {
  const deck = gameLib.createDeck(rng);
  assert.strictEqual(deck.length, 90, 'totale trekstapel');
  const counts = {};
  for (const c of deck) counts[c] = (counts[c] || 0) + 1;
  for (const [card, count] of gameLib.DECK_COMPOSITION) {
    assert.strictEqual(counts[card], count, `${card} count`);
  }
  assert.strictEqual(gameLib.CITY_COPIES.leeuwarden, 5);
  assert.strictEqual(gameLib.CITY_COPIES.dokkum, 4);
  assert.strictEqual(gameLib.CARD_NAMES.scheur, 'Scheur in ijs');
  assert.strictEqual(gameLib.CARD_NAMES.kluun, 'Kluun plek');
}

function distancesSumTo200() {
  const total = gameLib.CITIES.reduce((sum, c) => sum + c.km, 0);
  assert.strictEqual(total, 200, 'de 11 steden samen zijn precies 200 km');
  assert.strictEqual(gameLib.TOTAL_KM, 200);
  assert.strictEqual(gameLib.CITIES.length, 11);
}

function stampingRequiresItGietOan() {
  const game = freshGame();
  const p = game.players[0];
  p.hand.push('leeuwarden');
  const res = gameLib.playCard(game, 0, { kind: 'self', card: 'leeuwarden' });
  assert.strictEqual(res.ok, false, 'stempelen zonder It giet oan! is verboden');
  assert.ok(res.error.includes('It giet oan'));

  p.hand.push('itgietoan');
  assert.strictEqual(gameLib.playCard(game, 0, { kind: 'self', card: 'itgietoan' }).ok, true);
  assert.strictEqual(gameLib.startOpen(p), true);
  game.turn = 0;
  const res2 = gameLib.playCard(game, 0, { kind: 'self', card: 'leeuwarden' });
  assert.strictEqual(res2.ok, true, 'met It giet oan! mag stempelen: ' + res2.error);
  assert.ok(gameLib.hasStamped(p, 'leeuwarden'));
  assert.strictEqual(gameLib.totalKm(p), 10);
}

function citiesMustFollowRouteOrder() {
  const game = freshGame();
  const p = game.players[0];
  startOpenPlayer(p);

  // Eerst Leeuwarden (start van de route), niet Sneek of Dokkum.
  p.hand.push('sneek', 'dokkum', 'leeuwarden');
  const res1 = gameLib.playCard(game, 0, { kind: 'self', card: 'sneek' });
  assert.strictEqual(res1.ok, false, 'Sneek mag niet vóór Leeuwarden');
  assert.ok(res1.error.includes('Leeuwarden'), 'foutmelding noemt de verplichte stad: ' + res1.error);
  assert.strictEqual(gameLib.playCard(game, 0, { kind: 'self', card: 'dokkum' }).ok, false, 'Dokkum mag niet als eerste');

  game.turn = 0;
  assert.strictEqual(gameLib.playCard(game, 0, { kind: 'self', card: 'leeuwarden' }).ok, true);
  assert.strictEqual(gameLib.nextCity(p), 'sneek');

  // Na Leeuwarden volgt Sneek, niet IJlst.
  game.turn = 0;
  p.hand.push('ijlst');
  const res2 = gameLib.playCard(game, 0, { kind: 'self', card: 'ijlst' });
  assert.strictEqual(res2.ok, false, 'IJlst mag niet vóór Sneek');
  game.turn = 0;
  assert.strictEqual(gameLib.playCard(game, 0, { kind: 'self', card: 'sneek' }).ok, true);
  assert.strictEqual(gameLib.nextCity(p), 'ijlst');
  assert.strictEqual(gameLib.totalKm(p), 30);
}

function wrongOrderCityMustBeDiscarded() {
  const game = freshGame();
  const p = game.players[0];
  startOpenPlayer(p);
  p.hand.push('dokkum');
  const res = gameLib.playCard(game, 0, { kind: 'afleggen', card: 'dokkum' });
  assert.strictEqual(res.ok, true, 'een stad die nog niet aan de beurt is, leg je af');
  assert.ok(game.discardPile.includes('dokkum'));
}

function pestCardsBlockUntilRepaired() {
  const game = freshGame();
  const p = game.players[0];
  startOpenPlayer(p);
  p.hand.push('leeuwarden', 'veegwagen', 'slijpmachine', 'itgietoan');

  // Scheur in ijs blokkeert het stempelen.
  p.statusStack = ['scheur'];
  assert.strictEqual(play0(game, { kind: 'self', card: 'leeuwarden' }).ok, false);
  assert.strictEqual(play0(game, { kind: 'self', card: 'itgietoan' }).ok, false, 'It giet oan! lost een scheur niet op');
  assert.strictEqual(play0(game, { kind: 'self', card: 'slijpmachine' }).ok, false, 'Slijpmachine lost een scheur niet op');

  // Veegwagen dicht de scheur; daarna weer It giet oan! roepen.
  assert.strictEqual(play0(game, { kind: 'self', card: 'veegwagen' }).ok, true);
  assert.strictEqual(gameLib.statusTop(p), 'veegwagen');
  assert.strictEqual(gameLib.startOpen(p), false);
  assert.strictEqual(play0(game, { kind: 'self', card: 'veegwagen' }).ok, false, 'Veegwagen werkt alleen bij een scheur');
  assert.strictEqual(play0(game, { kind: 'self', card: 'itgietoan' }).ok, true);
  assert.strictEqual(gameLib.startOpen(p), true);
  assert.strictEqual(play0(game, { kind: 'self', card: 'leeuwarden' }).ok, true);

  // Botte schaatsen worden opgelost met de Slijpmachine.
  p.statusStack = ['schaatsen'];
  assert.strictEqual(play0(game, { kind: 'self', card: 'veegwagen' }).ok, false);
  assert.strictEqual(play0(game, { kind: 'self', card: 'slijpmachine' }).ok, true);
  assert.strictEqual(play0(game, { kind: 'self', card: 'itgietoan' }).ok, true);
  assert.strictEqual(gameLib.startOpen(p), true);
}

function kluunIsSolvedWithItGietOan() {
  const game = freshGame();
  const p = game.players[0];
  p.statusStack = ['kluun'];
  p.hand.push('itgietoan');
  assert.strictEqual(play0(game, { kind: 'self', card: 'itgietoan' }).ok, true, 'It giet oan! lost de Kluun plek direct op');
  assert.strictEqual(gameLib.statusTop(p), 'itgietoan');
  assert.strictEqual(gameLib.startOpen(p), true);
}

function pestCardsGoToOpponents() {
  const game = freshGame();
  const p = game.players[0];
  p.hand.push('scheur', 'schaatsen', 'kluun');
  for (const pest of ['scheur', 'schaatsen', 'kluun']) {
    const res = gameLib.playCard(game, 0, { kind: 'self', card: pest });
    assert.strictEqual(res.ok, false, `${pest} is een pestkaart voor een tegenstander`);
  }
  p.hand.push('wak');
  const res2 = gameLib.playCard(game, 0, { kind: 'self', card: 'wak' });
  assert.strictEqual(res2.ok, false);
}

function attacksNeedOpenStart() {
  const game = freshGame();
  const victim = game.players[1];
  game.players[0].hand.push('scheur', 'wak', 'kluun');
  const res = gameLib.playCard(game, 0, { kind: 'attack', card: 'scheur', target: 1 });
  assert.strictEqual(res.ok, false, 'geen pech bij iemand die nog stil ligt');
  startOpenPlayer(victim);
  const res2 = gameLib.playCard(game, 0, { kind: 'attack', card: 'scheur', target: 1 });
  assert.strictEqual(res2.ok, true, res2.error);
  assert.strictEqual(gameLib.statusTop(victim), 'scheur');
  assert.strictEqual(gameLib.startOpen(victim), false);
  assert.strictEqual(gameLib.playCard(game, 0, { kind: 'attack', card: 'kluun', target: 1 }).ok, false, 'geen tweede pech terwijl het doelwit al stil ligt');
}

function wakRemovesHighestKmStamp() {
  const game = freshGame();
  const victim = game.players[1];
  startOpenPlayer(victim);
  victim.stamped.push(...gameLib.CITY_IDS.slice(0, 10));
  assert.strictEqual(gameLib.wakLossCity(victim), 'franeker', 'Franeker (25 km) is de zwaarste behaalde stad');
  game.players[0].hand.push('wak');
  const res = gameLib.playCard(game, 0, { kind: 'attack', card: 'wak', target: 1 });
  assert.strictEqual(res.ok, true, res.error);
  assert.ok(!gameLib.hasStamped(victim, 'franeker'));
  assert.ok(gameLib.hasStamped(victim, 'leeuwarden') && gameLib.hasStamped(victim, 'harlingen'));
  assert.strictEqual(game.discardPile.includes('franeker'), true, 'de ingeleverde kaart gaat naar de aflegstapel');
  assert.strictEqual(gameLib.nextCity(victim), 'franeker', 'na het Wak moet Franeker opnieuw gestempeld worden');
}

function wakTieBreakIsDeterministic() {
  const p = gameLib.createPlayer(0, 'T');
  p.stamped.push('bolsward', 'harlingen', 'stavoren');
  assert.strictEqual(gameLib.wakLossCity(p), 'harlingen', 'bij gelijke km wint de laatste stad op de route');
}

function winningRequiresRouteInOrder() {
  const game = freshGame();
  const p = game.players[0];
  for (const city of gameLib.CITY_IDS.slice(0, 10)) p.stamped.push(city);
  assert.strictEqual(gameLib.hasWon(p), false, '10 steden is nog niet gewonnen');

  game.turn = 0;
  const last = gameLib.CITY_IDS[10];
  p.hand.push(last);
  const res = gameLib.playCard(game, 0, { kind: 'afleggen', card: last });
  assert.strictEqual(res.ok, true);
  assert.strictEqual(game.phase, 'playing', 'afleggen van de laatste stad maakt geen winnaar');

  startOpenPlayer(p);
  p.hand.push(last);
  const res2 = play0(game, { kind: 'self', card: last });
  assert.strictEqual(res2.ok, true, res2.error);
  assert.strictEqual(gameLib.totalKm(p), 200);
  assert.strictEqual(game.phase, 'finished', '11 steden in volgorde = gewonnen');
  assert.strictEqual(game.players[game.winner].name, 'Anouk');
}

function publicStateHidesHands() {
  const game = freshGame();
  const tvState = gameLib.publicState(game, null);
  assert.ok(tvState.players.every((p) => p.hand === undefined), 'TV ziet geen handen');
  assert.ok(tvState.players.every((p) => Array.isArray(p.stamped)), 'stempelkaarten zijn openbaar');
  assert.strictEqual(tvState.players[0].nextCity, 'leeuwarden', 'de eerste stad op de route is Leeuwarden');
  const meState = gameLib.publicState(game, 0);
  assert.ok(Array.isArray(meState.players[0].hand), 'speler ziet de eigen hand');
}

function recycleDeckKeepsGameRunning() {
  const game = freshGame();
  for (const p of game.players) {
    p.hand = ['leeuwarden'];
    p.statusStack = ['itgietoan', 'veegwagen'];
  }
  game.drawPile = [];
  game.discardPile = ['wak', 'leeuwarden', 'sneek', 'itgietoan', 'franeker', 'dokkum'];
  gameLib.recycleDeck(game);
  assert.strictEqual(game.drawPile.length, 9, '6 afgelegde kaarten + 3 oude statuskaarten');
  assert.strictEqual(game.discardPile.length, 0);
  for (const p of game.players) {
    assert.strictEqual(p.hand.length, 1, 'elke speler houdt één kaart over');
    assert.deepStrictEqual(p.statusStack, ['veegwagen'], 'alleen de bovenste statuskaart blijft liggen');
  }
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
    assert.deepStrictEqual(winner.stamped, gameLib.CITY_IDS.slice(), 'in de juiste Elfsteden-volgorde');
  }
}

const tests = [
  deckCountMatchesComposition,
  distancesSumTo200,
  stampingRequiresItGietOan,
  citiesMustFollowRouteOrder,
  wrongOrderCityMustBeDiscarded,
  pestCardsBlockUntilRepaired,
  kluunIsSolvedWithItGietOan,
  pestCardsGoToOpponents,
  attacksNeedOpenStart,
  wakRemovesHighestKmStamp,
  wakTieBreakIsDeterministic,
  winningRequiresRouteInOrder,
  publicStateHidesHands,
  recycleDeckKeepsGameRunning,
  botPlaysLegalGames,
];

for (const test of tests) {
  test();
  console.log('✓', test.name);
}
console.log(`Elfstedenspel-engine: ${tests.length} tests OK`);
