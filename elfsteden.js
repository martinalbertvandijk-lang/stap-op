'use strict';

const CITIES = [
  { id: 'leeuwarden', name: 'Leeuwarden', km: 10, copies: 5 },
  { id: 'sneek', name: 'Sneek', km: 20, copies: 5 },
  { id: 'ijlst', name: 'IJlst', km: 10, copies: 5 },
  { id: 'sloten', name: 'Sloten', km: 15, copies: 5 },
  { id: 'stavoren', name: 'Stavoren', km: 20, copies: 4 },
  { id: 'hindeloopen', name: 'Hindeloopen', km: 15, copies: 4 },
  { id: 'workum', name: 'Workum', km: 15, copies: 4 },
  { id: 'bolsward', name: 'Bolsward', km: 20, copies: 4 },
  { id: 'harlingen', name: 'Harlingen', km: 20, copies: 4 },
  { id: 'franeker', name: 'Franeker', km: 25, copies: 4 },
  { id: 'dokkum', name: 'Dokkum', km: 30, copies: 4 },
];

const EXTRA_CARDS = [
  { id: 'itgietoan', name: 'It giet oan!', copies: 14 },
  { id: 'wak', name: 'Wak!', copies: 4 },
  { id: 'scheur', name: 'Scheur in ijs', copies: 3 },
  { id: 'schaatsen', name: 'Botte schaatsen', copies: 3 },
  { id: 'kluun', name: 'Kluun plek', copies: 2 },
  { id: 'veegwagen', name: 'Veegwagen', copies: 8 },
  { id: 'slijpmachine', name: 'Slijpmachine', copies: 8 },
];

const CARD_NAMES = Object.fromEntries(
  [...CITIES, ...EXTRA_CARDS].map((c) => [c.id, c.name])
);

const CITY_IDS = CITIES.map((c) => c.id);
const CITY_KM = Object.fromEntries(CITIES.map((c) => [c.id, c.km]));
const CITY_COPIES = Object.fromEntries(CITIES.map((c) => [c.id, c.copies]));

const DECK_COMPOSITION = [
  ...CITIES.map((c) => [c.id, c.copies]),
  ...EXTRA_CARDS.map((c) => [c.id, c.copies]),
];

const HINDERNISSEN = ['scheur', 'schaatsen', 'kluun'];
const ATTACK_CARDS = ['wak', 'scheur', 'schaatsen', 'kluun'];

const HAND_SIZE = 5;
const TOTAL_KM = 200;
const TOTAL_STAMPS = 11;

function isCity(card) {
  return CITY_KM[card] !== undefined;
}

function cityKm(card) {
  return CITY_KM[card] || 0;
}

function cardName(card) {
  return CARD_NAMES[card] || card;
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
    stamped: [],
    statusStack: [],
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

function startOpen(player) {
  return statusTop(player) === 'itgietoan';
}

function totalKm(player) {
  return player.stamped.reduce((sum, card) => sum + cityKm(card), 0);
}

function hasStamped(player, card) {
  return player.stamped.includes(card);
}

// De steden moeten in de Elfsteden-volgorde: de volgende verplichte stad is
// altijd degene die direct na de laatste gestempelde stad op de route ligt.
function nextCity(player) {
  return CITY_IDS[player.stamped.length] || null;
}

// Welke stad verliest een speler als hij in een Wak valt? De stad met de
// hoogste kilometerwaarde; bij gelijkspel de laatste stad op de route.
function wakLossCity(player) {
  let worst = null;
  for (const card of player.stamped) {
    if (
      !worst
      || cityKm(card) > cityKm(worst)
      || (cityKm(card) === cityKm(worst) && CITY_IDS.indexOf(card) > CITY_IDS.indexOf(worst))
    ) {
      worst = card;
    }
  }
  return worst;
}

function canPlaySelf(player, card) {
  const top = statusTop(player);
  if (isCity(card)) {
    if (top !== 'itgietoan') {
      return { ok: false, reason: 'Je hebt geen It giet oan!-kaart open liggen.' };
    }
    if (hasStamped(player, card)) {
      return { ok: false, reason: `${cardName(card)} staat al op je stempelkaart — deze dubbele moet je afleggen.` };
    }
    const next = nextCity(player);
    if (card !== next) {
      return { ok: false, reason: `De steden moeten in de Elfsteden-volgorde: stempel eerst ${cardName(next)}.` };
    }
    return { ok: true };
  }
  switch (card) {
    case 'itgietoan':
      if (top === 'itgietoan') return { ok: false, reason: 'Je hebt al It giet oan! open liggen.' };
      if (top === 'scheur' || top === 'schaatsen') {
        return { ok: false, reason: 'Los eerst je pech op met de bijbehorende herstelkaart.' };
      }
      return { ok: true };
    case 'veegwagen':
      if (top !== 'scheur') return { ok: false, reason: 'De Veegwagen werkt alleen bij een scheur in het ijs.' };
      return { ok: true };
    case 'slijpmachine':
      if (top !== 'schaatsen') return { ok: false, reason: 'De Slijpmachine werkt alleen bij botte schaatsen.' };
      return { ok: true };
    case 'wak':
      return { ok: false, reason: 'Een Wak leg je bij een tegenstander.' };
    case 'scheur':
    case 'schaatsen':
    case 'kluun':
      return { ok: false, reason: 'Pechkaarten leg je bij een tegenstander.' };
    default:
      return { ok: false, reason: 'Onbekende kaart.' };
  }
}

function canAttack(game, attackerIdx, targetIdx, card) {
  const target = game.players[targetIdx];
  if (targetIdx === attackerIdx) return { ok: false, reason: 'Je kunt jezelf niet peste.' };
  if (!ATTACK_CARDS.includes(card)) return { ok: false, reason: 'Deze kaart kun je niet bij een tegenstander leggen.' };
  if (!startOpen(target)) return { ok: false, reason: `${target.name} ligt nog stil — er is geen It giet oan! open.` };
  if (card === 'wak' && target.stamped.length === 0) {
    return { ok: false, reason: `${target.name} heeft nog geen stempels om in te leveren.` };
  }
  return { ok: true };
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
  }
  const minCirculation = game.players.length * (HAND_SIZE + 1);
  if (recycled.length < minCirculation) {
    for (const p of game.players) {
      while (p.hand.length > 1) recycled.push(p.hand.shift());
    }
    addLog(game, 'Er zijn te weinig kaarten in omloop: alle handkaarten behalve de laatste gaan terug in de trekstapel.');
  }
  game.drawPile = shuffle(recycled, game.rng);
  addLog(game, 'De trekstapel was op: alle statuskaarten behalve de bovenste gaan terug in de trekstapel.');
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
    if (isCity(card)) {
      player.stamped.push(card);
      logText = `${player.name} stempelt ${cardName(card)} (${cityKm(card)} km).`;
    } else if (card === 'itgietoan') {
      player.statusStack.push('itgietoan');
      logText = `${player.name} roept It giet oan! — de tocht begint.`;
    } else if (card === 'veegwagen') {
      player.statusStack.push('veegwagen');
      logText = `${player.name} dicht de scheur met de Veegwagen.`;
    } else if (card === 'slijpmachine') {
      player.statusStack.push('slijpmachine');
      logText = `${player.name} slijpt de schaatsen met de Slijpmachine.`;
    }
  } else if (kind === 'attack') {
    if (target === undefined || target === null) return { ok: false, error: 'Kies een tegenstander.' };
    const check = canAttack(game, playerIdx, target, card);
    if (!check.ok) return { ok: false, error: check.reason };
    player.hand.splice(handIdx, 1);
    const victim = game.players[target];
    if (card === 'wak') {
      const lost = wakLossCity(victim);
      victim.stamped = victim.stamped.filter((c) => c !== lost);
      game.discardPile.push(lost);
      logText = `${player.name} laat ${victim.name} in een Wak vallen — de stempel ${cardName(lost)} (${cityKm(lost)} km) gaat eraan af.`;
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
    addLog(game, `${player.name} heeft alle 11 steden in de juiste volgorde — precies 200 km — en wint!`);
    return { ok: true };
  }

  game.turn = (game.turn + 1) % game.players.length;
  const nextPlayer = game.players[game.turn];
  const drawn = drawCard(game);
  if (drawn) nextPlayer.hand.push(drawn);
  return { ok: true };
}

function hasWon(player) {
  return player.stamped.length >= TOTAL_STAMPS;
}

function publicState(game, forPlayerId) {
  return {
    players: game.players.map((p, i) => ({
      id: p.id,
      name: p.name,
      startOpen: startOpen(p),
      statusTop: statusTop(p),
      hazard: HINDERNISSEN.includes(statusTop(p)) ? statusTop(p) : null,
      stamped: p.stamped.slice(),
      nextCity: nextCity(p),
      total: totalKm(p),
      missing: TOTAL_STAMPS - p.stamped.length,
      handCount: p.hand.length,
      isTurn: game.turn === i && game.phase === 'playing',
      hand: p.id === forPlayerId ? p.hand.slice() : undefined,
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
  CITIES,
  EXTRA_CARDS,
  CARD_NAMES,
  CITY_IDS,
  CITY_KM,
  CITY_COPIES,
  DECK_COMPOSITION,
  HINDERNISSEN,
  ATTACK_CARDS,
  HAND_SIZE,
  TOTAL_KM,
  TOTAL_STAMPS,
  isCity,
  cityKm,
  cardName,
  createDeck,
  createPlayer,
  createGame,
  statusTop,
  startOpen,
  totalKm,
  hasStamped,
  nextCity,
  wakLossCity,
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
