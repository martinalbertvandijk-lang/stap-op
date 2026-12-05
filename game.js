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

const DISTANCES = [5, 6, 8, 10];
const DISTANCE_MAX = { km5: 8, km6: 4, km8: 2, km10: 2 };
const DISTANCE_CARD = { 5: 'km5', 6: 'km6', 8: 'km8', 10: 'km10' };

const HINDERNISSEN = ['lekkeband', 'overweg', 'jeugdherberg'];

const DECK_COMPOSITION = [
  ['km5', 24], ['km6', 12], ['km8', 8], ['km10', 8],
  ['lekkeband', 3], ['overweg', 3], ['jeugdherberg', 2], ['tegenwind', 4],
  ['rijwielhersteller', 8], ['bomen', 8], ['meewind', 5], ['stapop', 14],
];

const HAND_SIZE = 5;
const TOTAL_KM = 100;

function cardName(card) {
  return CARD_NAMES[card];
}

function isDistance(card) {
  return card.startsWith('km');
}

function distanceValue(card) {
  return parseInt(card.slice(2), 10);
}

function createDeck(rng) {
  const deck = [];
  for (const [card, count] of DECK_COMPOSITION) {
    for (let i = 0; i < count; i++) deck.push(card);
  }
  return shuffle(deck, rng);
}

function shuffle(cards, rng) {
  const rand = rng || Math.random;
  const out = cards.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function createPlayer(id, name) {
  return {
    id,
    name,
    hand: [],
    statusStack: [],
    windStack: [],
    distances: { km5: 0, km6: 0, km8: 0, km10: 0 },
  };
}

function createGame(playerNames, rng) {
  const deck = createDeck(rng);
  const game = {
    players: playerNames.map((name, i) => createPlayer(i, name)),
    drawPile: [],
    discardPile: [],
    turn: 0,
    phase: 'playing',
    winner: null,
    log: [],
    rng,
  };
  for (const p of game.players) {
    for (let i = 0; i < HAND_SIZE; i++) p.hand.push(deck.pop());
  }
  game.drawPile = deck;
  game.players[0].hand.push(deck.pop());
  return game;
}

function statusTop(player) {
  return player.statusStack.length ? player.statusStack[player.statusStack.length - 1] : null;
}

function windTop(player) {
  return player.windStack.length ? player.windStack[player.windStack.length - 1] : null;
}

function stapopOpen(player) {
  return statusTop(player) === 'stapop';
}

function activeHazard(player) {
  const top = statusTop(player);
  return HINDERNISSEN.includes(top) ? top : null;
}

function totalKm(player) {
  return DISTANCES.reduce((sum, km) => sum + km * player.distances[DISTANCE_CARD[km]], 0);
}

function canPlayDistance(player, card) {
  if (!stapopOpen(player)) return { ok: false, reason: 'Je hebt geen Stap op!-kaart open liggen.' };
  const hazard = activeHazard(player);
  if (hazard) return { ok: false, reason: `Je moet eerst de ${cardName(hazard)} oplossen.` };
  if (distanceValue(card) >= 8 && windTop(player) !== 'meewind') {
    return { ok: false, reason: 'Je hebt Wind mee nodig voor 8 en 10 km.' };
  }
  const done = player.distances[card];
  const max = DISTANCE_MAX[card];
  if (done >= max) {
    return { ok: false, reason: `Je hebt de ${cardName(card)}-etappes al voltooid (${done}/${max}).` };
  }
  return { ok: true };
}

function canPlaySelf(player, card) {
  const top = statusTop(player);
  if (isDistance(card)) return canPlayDistance(player, card);
  switch (card) {
    case 'stapop':
      if (top === 'stapop') return { ok: false, reason: 'Je hebt al Stap op! open liggen.' };
      if (top === 'lekkeband' || top === 'overweg') {
        return { ok: false, reason: 'Los eerst je hindernis op met de bijbehorende herstelkaart.' };
      }
      return { ok: true };
    case 'rijwielhersteller':
      if (top !== 'lekkeband') return { ok: false, reason: 'Rijwielhersteller werkt alleen bij een lekke band.' };
      return { ok: true };
    case 'bomen':
      if (top !== 'overweg') return { ok: false, reason: 'Bomen gaan open werkt alleen bij een gesloten overweg.' };
      return { ok: true };
    case 'meewind':
      if (windTop(player) === 'meewind') return { ok: false, reason: 'Je hebt al Wind mee.' };
      return { ok: true };
    case 'tegenwind':
      return { ok: false, reason: 'Tegenwind leg je bij een tegenstander.' };
    case 'lekkeband':
    case 'overweg':
    case 'jeugdherberg':
      return { ok: false, reason: 'Hindernissen leg je bij een tegenstander.' };
    default:
      return { ok: false, reason: 'Onbekende kaart.' };
  }
}

function canAttack(game, attackerIdx, targetIdx, card) {
  const target = game.players[targetIdx];
  if (targetIdx === attackerIdx) return { ok: false, reason: 'Je kunt jezelf niet aanvallen.' };
  switch (card) {
    case 'tegenwind':
      if (windTop(target) === 'tegenwind') return { ok: false, reason: `${target.name} heeft al Tegenwind.` };
      return { ok: true };
    case 'lekkeband':
    case 'overweg':
    case 'jeugdherberg':
      if (!stapopOpen(target)) return { ok: false, reason: `${target.name} heeft geen Stap op! open liggen.` };
      return { ok: true };
    default:
      return { ok: false, reason: 'Deze kaart kun je niet bij een tegenstander leggen.' };
  }
}

function isCardPlayableOnSelf(game, playerIdx, card) {
  return canPlaySelf(game.players[playerIdx], card).ok;
}

function isCardPlayableOnOpponent(game, playerIdx, card) {
  return game.players.some(
    (_, t) => t !== playerIdx && canAttack(game, playerIdx, t, card).ok
  );
}

function addLog(game, text) {
  game.log.push(text);
  if (game.log.length > 60) game.log.shift();
}

function recycleDeck(game) {
  let recycled = game.discardPile.slice();
  game.discardPile = [];
  for (const p of game.players) {
    while (p.statusStack.length > 1) recycled.push(p.statusStack.shift());
    while (p.windStack.length > 1) recycled.push(p.windStack.shift());
  }
  // Vanaf 3 spelers gaan bij elke herschikking de dubbel gereden afstandskaarten
  // mee terug in de pot: per etappe houdt elke speler één kaart "liggen" (bijv.
  // 3× 6 km gereden → 2 kaarten in de pot, 1 blijft liggen). De gereden
  // kilometers en etappetellers blijven volledig meetellen — de motor weigert
  // sowieso kaarten boven het etappemaximum, dus de score kan niet verlopen.
  if (game.players.length >= 3) {
    let terug = 0;
    for (const p of game.players) {
      for (const card of DISTANCES.map((km) => DISTANCE_CARD[km])) {
        for (let i = 0; i < (p.distances[card] || 0) - 1; i++) {
          recycled.push(card);
          terug++;
        }
      }
    }
    if (terug > 0) {
      addLog(game, 'Dubbel gereden afstandskaarten gaan terug in de trekstapel \u2014 de kilometers blijven gewoon tellen.');
    }
  }
  // Bij 2 spelers blijft het oude vangnet: alleen als er écht te weinig
  // kaarten in omloop zijn, worden de afstandsstapels ingekort tot 1 per soort.
  const minCirculation = game.players.length * (HAND_SIZE + 1);
  if (game.players.length < 3 && recycled.length < minCirculation) {
    for (const p of game.players) {
      for (const card of DISTANCES.map((km) => DISTANCE_CARD[km])) {
        const count = p.distances[card];
        if (count > 1) {
          for (let i = 0; i < count - 1; i++) recycled.push(card);
          p.distances[card] = 1;
        }
      }
    }
    addLog(game, 'Er zijn te weinig kaarten in omloop: de afstandsstapels gaan (behalve de bovenste kaart) ook terug in de trekstapel.');
  }
  game.drawPile = shuffle(recycled, game.rng);
  addLog(game, 'De trekstapel was op: alle statuskaarten behalve de bovenste gaan terug in de stapel.');
}

function drawCard(game) {
  if (game.drawPile.length === 0) recycleDeck(game);
  const card = game.drawPile.pop();
  if (!card) return null;
  return card;
}

function playCard(game, playerIdx, action) {
  const player = game.players[playerIdx];
  const { card, kind, target } = action;
  const handIdx = player.hand.indexOf(card);
  if (handIdx === -1) return { ok: false, error: 'Die kaart zit niet in je hand.' };
  if (game.turn !== playerIdx) return { ok: false, error: 'Het is niet jouw beurt.' };
  if (game.phase !== 'playing') return { ok: false, error: 'Het spel is afgelopen.' };

  let logText;
  if (kind === 'self') {
    const check = canPlaySelf(player, card);
    if (!check.ok) return { ok: false, error: check.reason };
    player.hand.splice(handIdx, 1);
    if (isDistance(card)) {
      player.distances[card] += 1;
      logText = `${player.name} fietst ${cardName(card)}.`;
    } else if (card === 'stapop') {
      player.statusStack.push('stapop');
      logText = `${player.name} roept Stap op!`;
    } else if (card === 'rijwielhersteller') {
      player.statusStack.push('rijwielhersteller');
      logText = `${player.name} pakt de lekke band aan (Rijwielhersteller).`;
    } else if (card === 'bomen') {
      player.statusStack.push('bomen');
      logText = `${player.name} opent de overweg (Bomen gaan open).`;
    } else if (card === 'meewind') {
      player.windStack.push('meewind');
      logText = `${player.name} heeft Wind mee.`;
    }
  } else if (kind === 'attack') {
    if (target === undefined || target === null) return { ok: false, error: 'Kies een tegenstander.' };
    const check = canAttack(game, playerIdx, target, card);
    if (!check.ok) return { ok: false, error: check.reason };
    player.hand.splice(handIdx, 1);
    const victim = game.players[target];
    if (card === 'tegenwind') {
      victim.windStack.push('tegenwind');
      logText = `${player.name} blaast Tegenwind over ${victim.name}.`;
    } else {
      victim.statusStack.push(card);
      logText = `${player.name} legt ${cardName(card)} voor ${victim.name}.`;
    }
  } else if (kind === 'afleggen') {
    player.hand.splice(handIdx, 1);
    game.discardPile.push(card);
    logText = `${player.name} legt ${cardName(card)} weg.`;
  } else {
    return { ok: false, error: 'Onbekende actie.' };
  }

  addLog(game, logText);

  if (hasWon(player)) {
    game.phase = 'finished';
    game.winner = playerIdx;
    addLog(game, `${player.name} heeft precies 100 km gefietst en wint!`);
    return { ok: true };
  }

  game.turn = (game.turn + 1) % game.players.length;
  const nextPlayer = game.players[game.turn];
  const drawn = drawCard(game);
  if (drawn) nextPlayer.hand.push(drawn);
  return { ok: true };
}

function hasWon(player) {
  return DISTANCES.every((km) => {
    const card = DISTANCE_CARD[km];
    return player.distances[card] >= DISTANCE_MAX[card];
  });
}

function publicState(game, forPlayerId) {
  return {
    players: game.players.map((p, i) => ({
      id: p.id,
      name: p.name,
      stapopOpen: stapopOpen(p),
      statusTop: statusTop(p),
      windTop: windTop(p),
      hazard: activeHazard(p),
      distances: { ...p.distances },
      total: totalKm(p),
      handCount: p.hand.length,
      isTurn: game.turn === i && game.phase === 'playing',
      hand: p.id === forPlayerId ? p.hand : undefined,
    })),
    drawPileCount: game.drawPile.length,
    discardTop: game.discardPile.length ? game.discardPile[game.discardPile.length - 1] : null,
    turn: game.turn,
    phase: game.phase,
    winner: game.winner === null ? null : game.players[game.winner].name,
    log: game.log.slice(-12),
  };
}

module.exports = {
  CARD_NAMES,
  DISTANCES,
  DISTANCE_MAX,
  DISTANCE_CARD,
  HINDERNISSEN,
  DECK_COMPOSITION,
  HAND_SIZE,
  TOTAL_KM,
  cardName,
  isDistance,
  distanceValue,
  createDeck,
  createPlayer,
  createGame,
  statusTop,
  windTop,
  stapopOpen,
  activeHazard,
  totalKm,
  canPlaySelf,
  canAttack,
  isCardPlayableOnSelf,
  isCardPlayableOnOpponent,
  playCard,
  hasWon,
  publicState,
  addLog,
  recycleDeck,
};
