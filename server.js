'use strict';

const path = require('path');
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;

// gamestats-service: proxy voor alle niet-spelepaden + statistieken pushen.
const GAMESTATS_URL = (process.env.GAMESTATS_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

// Elke beurt maximaal zoveel seconden bedenktijd (instelbaar voor tests).
const TURN_SECONDS = Math.max(2, Number(process.env.TURN_SECONDS) || 20);

// ---------------------------------------------------------------------------
// Spelregistratie: elk spel krijgt zijn eigen paden, kamers en socket-naamruimte.
// ---------------------------------------------------------------------------

const GAMES = {
  stapop: {
    name: 'stapop',
    basePath: '/stapop',
    lib: require('./game'),
    bot: require('./bot'),
    staticDir: path.join(__dirname, 'public'),
  },
  elfsteden: {
    name: 'elfsteden',
    basePath: '/elfsteden',
    lib: require('./elfsteden'),
    bot: require('./elfstedenbot'),
    staticDir: path.join(__dirname, 'public', 'elfsteden'),
  },
};

// ---------------------------------------------------------------------------
// Statistieken: push naar de gamestats-service (faalt nooit spel-berichtend).
// ---------------------------------------------------------------------------

function statsPost(game, pathName, body, retriesLeft = 5) {
  const payload = JSON.stringify(body);
  const request = http.request(
    `${GAMESTATS_URL}${pathName}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
      timeout: 4000,
    },
    (res) => {
      res.resume();
    }
  );
  request.on('timeout', () => request.destroy(new Error('timeout')));
  request.on('error', (err) => {
    if (retriesLeft > 0) {
      // De gamestats-service kan nog aan het opstarten zijn: later opnieuw.
      setTimeout(() => statsPost(game, pathName, body, retriesLeft - 1), 2000);
      return;
    }
    console.warn(`gamestats push naar ${pathName} mislukt: ${err.message}`);
  });
  request.end(payload);
}

// ---------------------------------------------------------------------------
// Een compleet spel (kamers, matchmaking, beurten, robots, gamestats) instellen.
// ---------------------------------------------------------------------------

function setupGame(cfg) {
  const gameLib = cfg.lib;
  const bot = cfg.bot;
  const io = new Server(server, { path: `${cfg.basePath}/socket.io` });

  const rooms = new Map();
  const socketRooms = new Map();

  function randomCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    do {
      code = '';
      for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
    } while (rooms.has(code));
    return code;
  }

  // Elke speler krijgt een onzichtbaar sessietoken. Bij een korte
  // verbindingsonderbreking (scherm uit, app-wissel, wifi-wissel) kan de telefoon
  // daarmee opnieuw aansluiten zonder zijn plek in het spel te verliezen.
  function newToken() {
    return crypto.randomBytes(12).toString('hex');
  }

  function createRoom(settings) {
    const maxPlayers = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.floor(settings.maxPlayers) || MAX_PLAYERS));
    const bots = Math.max(0, Math.min(maxPlayers - 1, Math.floor(settings.bots) || 0));
    if (settings.visibility !== 'public' && settings.visibility !== 'private') {
      settings.visibility = 'private';
    }
    const room = {
      code: randomCode(),
      game: null,
      started: false,
      players: [],
      tvSocketId: null,
      botTimer: null,
      turnTimer: null,
      turnDeadline: null,
      statsPushed: false,
      settings: { maxPlayers, bots, visibility: settings.visibility },
    };
    rooms.set(room.code, room);
    for (let i = 0; i < bots; i++) addBot(room, null);
    broadcastPublicRooms();
    return room;
  }

  function addBot(room, errorSocket) {
    if (room.started || room.players.length >= room.settings.maxPlayers) {
      if (errorSocket) emitError(errorSocket, 'De kamer zit vol.');
      return false;
    }
    let n = room.players.filter((p) => p.isBot).length + 1;
    let name = `Robot ${n}`;
    while (room.players.some((p) => p.name === name)) {
      n += 1;
      name = `Robot ${n}`;
    }
    room.players.push({ name, isBot: true, playerId: room.players.length });
    return true;
  }

  function publicRoomsList() {
    const list = [];
    for (const room of rooms.values()) {
      if (room.settings.visibility !== 'public' || room.started) continue;
      if (room.players.length >= room.settings.maxPlayers) continue;
      list.push({
        code: room.code,
        playersJoined: room.players.map((p) => p.name),
        humansJoined: room.players.filter((p) => !p.isBot).length,
        maxPlayers: room.settings.maxPlayers,
        freeSlots: room.settings.maxPlayers - room.players.length,
      });
    }
    return list;
  }

  function broadcastPublicRooms() {
    io.emit('publicRooms', publicRoomsList());
  }

  function emitState(room) {
    const humansJoined = room.players.filter((p) => !p.isBot).length;
    const turnLeft = (room.started && room.game && room.game.phase === 'playing' && room.turnDeadline)
      ? Math.max(0, Math.ceil((room.turnDeadline - Date.now()) / 1000))
      : null;
    const meta = {
      room: room.code,
      started: room.started,
      playersJoined: room.players.map((x) => x.name),
      humansJoined,
      settings: room.settings,
      turnSecondsTotal: TURN_SECONDS,
      turnSecondsLeft: turnLeft,
      state: room.started ? gameLib.publicState(room.game, null) : null,
    };
    for (const p of room.players) {
      if (!p.socketId) continue;
      io.to(p.socketId).emit('state', {
        role: 'player',
        me: p.playerId,
        myToken: p.token || null,
        ...meta,
        state: room.started ? gameLib.publicState(room.game, p.playerId) : null,
      });
    }
    if (room.tvSocketId) {
      io.to(room.tvSocketId).emit('state', { role: 'tv', ...meta });
    }
  }

  function emitError(socket, message) {
    socket.emit('error', { message });
  }

  function clearBotTimer(room) {
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
  }

  function clearTurnTimer(room) {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    room.turnDeadline = null;
  }

  // Mensen krijgen maximaal TURN_SECONDS bedenktijd; daarna wordt de laatst
  // getrokken kaart automatisch afgelegd zodat het spel nooit vastloopt.
  function scheduleTurnTimer(room) {
    clearTurnTimer(room);
    if (!room.started || !room.game || room.game.phase !== 'playing') return;
    const current = room.players[room.game.turn];
    if (!current || current.isBot) return; // robots hebben hun eigen timer
    // Ook een speler die even de verbinding kwijt is krijgt de automaat:
    // het spel loopt gewoon door tot die terugkomt.
    room.turnDeadline = Date.now() + TURN_SECONDS * 1000;
    room.turnTimer = setTimeout(() => {
      if (!room.started || !room.game || room.game.phase !== 'playing') return;
      const idx = room.game.turn;
      const player = room.players[idx];
      if (!player || player.isBot) return;
      const hand = room.game.players[idx].hand;
      const card = hand[hand.length - 1];
      if (!card) return;
      gameLib.addLog(room.game, `\u23f1 ${player.name} wachtte te lang (${TURN_SECONDS} s) \u2014 de laatst getrokken kaart wordt afgelegd.`);
      const result = gameLib.playCard(room.game, idx, { kind: 'afleggen', card });
      if (!result.ok) return;
      scheduleBotTurn(room);
      scheduleTurnTimer(room);
      emitState(room);
      maybePushStats(room);
    }, TURN_SECONDS * 1000);
  }

  function scheduleBotTurn(room) {
    if (!room.started || !room.game || room.game.phase !== 'playing') return;
    const current = room.players[room.game.turn];
    if (!current || !current.isBot) return;
    clearBotTimer(room);
    room.botTimer = setTimeout(() => {
      if (!room.started || !room.game || room.game.phase !== 'playing') return;
      const idx = room.game.turn;
      const player = room.players[idx];
      if (!player || !player.isBot) return;
      const action = bot.chooseAction(room.game, idx);
      const result = gameLib.playCard(room.game, idx, action);
      if (!result.ok) {
        addSystemLog(room, `Robot ${player.name} kon geen geldige zet doen.`);
      }
      scheduleBotTurn(room);
      scheduleTurnTimer(room);
      emitState(room);
      maybePushStats(room);
    }, 1200 + Math.floor(Math.random() * 800));
  }

  function findPlayerBySocket(room, socketId) {
    return room.players.find((p) => p.socketId === socketId);
  }

  function handleLeave(socket, explicit = false) {
    const entry = socketRooms.get(socket.id);
    if (!entry) return;
    const room = rooms.get(entry.code);
    socketRooms.delete(socket.id);
    if (!room) return;

    if (entry.role === 'tv') {
      room.tvSocketId = null;
      addSystemLog(room, 'Het centrale scherm heeft de kamer verlaten.');
    } else {
      const player = findPlayerBySocket(room, socket.id);
      if (player) {
        if (room.started && room.game && room.game.phase !== 'finished' && !explicit) {
          // Tijdens het spel zijn telefoons regelmatig even weg (scherm uit,
          // app-wissel, wissel wifi/mobiel). De plek blijft bewaard: met het
          // sessietoken komt de speler vanzelf weer terug (player:rejoin).
          player.socketId = null;
          addSystemLog(room, `${player.name} verloor de verbinding \u2014 kan opnieuw meekomen.`);
        } else if (room.started && room.game && room.game.phase !== 'finished' && explicit) {
          // Iemand kiest zelf voor 'Naar hoofdscherm' tijdens het potje: de
          // robot speelt zijn kaarten bij, zodat het spel gewoon doorloopt.
          player.socketId = null;
          player.isBot = true;
          addSystemLog(room, `${player.name} is weggegaan \u2014 een robot neemt het over.`);
        } else {
          addSystemLog(room, `${player.name} is weggegaan.`);
          room.players = room.players.filter((p) => p !== player);
          // Opnieuw nummeren zodat `me` in de state klopt (het spel zelf is hier
          // klaar of nog niet begonnen, dus de engine-indexen spelen niet).
          room.players.forEach((p, i) => { p.playerId = i; });
        }
      }
    }
    // Kamer zonder spelers en zonder centraal scherm mag niet blijven rondslingeren
    // (anders blijft hij voor altijd in de publieke kamerslijst staan). Tijdens een
    // lopend spel geven we nog even kans om terug te komen en ruimen later op.
    if (!room.players.some((p) => p.socketId) && !room.tvSocketId) {
      if (room.started && room.game) {
        scheduleEmptyRoomGc(room);
      } else {
        clearBotTimer(room);
        clearTurnTimer(room);
        rooms.delete(room.code);
      }
    }
    emitState(room);
    broadcastPublicRooms();
  }

  // Lopend spel waar even niemand meer verbonden is: na 5 minuten alsnog opruimen.
  function scheduleEmptyRoomGc(room) {
    if (room.gcTimer) return;
    room.gcTimer = setTimeout(() => {
      room.gcTimer = null;
      if (!rooms.has(room.code)) return;
      if (!room.players.some((p) => p.socketId) && !room.tvSocketId) {
        clearBotTimer(room);
        clearTurnTimer(room);
        rooms.delete(room.code);
      }
    }, 5 * 60 * 1000);
  }

  function addSystemLog(room, text) {
    if (room.game) {
      gameLib.addLog(room.game, text);
    }
  }

  function pushStatsStart(room) {
    statsPost(cfg.name, '/events/start', { game: cfg.name, room: room.code, timestamp: new Date().toISOString() });
  }

  function pushStatsEnd(room) {
    if (room.statsPushed || !room.game) return;
    room.statsPushed = true;
    statsPost(cfg.name, '/events/stop', { game: cfg.name, room: room.code, timestamp: new Date().toISOString() });
    for (const p of room.game.players) {
      const roomPlayer = room.players[p.id];
      if (!roomPlayer || roomPlayer.isBot) continue;
      statsPost(cfg.name, '/events/score', {
        game: cfg.name,
        player: p.name,
        score: gameLib.totalKm(p),
        room: room.code,
        timestamp: new Date().toISOString(),
      });
    }
  }

  function maybePushStats(room) {
    if (room.started && room.game && room.game.phase === 'finished') {
      pushStatsEnd(room);
    }
  }

  function startGame(room) {
    room.started = true;
    room.statsPushed = false;
    room.game = gameLib.createGame(room.players.map((p) => p.name));
    gameLib.addLog(room.game, `Het spel begint! ${room.game.players[0].name} mag beginnen.`);
    scheduleBotTurn(room);
    scheduleTurnTimer(room);
    emitState(room);
    broadcastPublicRooms();
    pushStatsStart(room);
  }

  io.on('connection', (socket) => {
    socket.on('tv:join', () => {
      socket.emit('state', { role: 'tv', room: null, started: false, playersJoined: [], humansJoined: 0, settings: null, state: null });
    });

    // Een kamer kan vanaf het centrale scherm (role 'tv', standaard) of vanaf
    // een telefoon (role 'player' + naam; de maker speelt zelf mee) gemaakt worden.
    socket.on('room:create', ({ name, role, ...settings } = {}) => {
      const entry = socketRooms.get(socket.id);
      if (entry) {
        const old = rooms.get(entry.code);
        if (old) {
          if (old.tvSocketId === socket.id) old.tvSocketId = null;
          if (!old.players.some((p) => p.socketId) && old.players.filter((p) => p.isBot).length === old.players.length) {
            clearBotTimer(old);
            rooms.delete(old.code);
          }
        }
      }
      if (role === 'player') {
        const cleanName = String(name || '').trim().slice(0, 16);
        if (!cleanName) {
          emitError(socket, 'Vul een naam in.');
          return;
        }
        const room = createRoom(settings);
        room.players.push({ socketId: socket.id, name: cleanName, playerId: room.players.length, token: newToken() });
        socketRooms.set(socket.id, { code: room.code, role: 'player' });
        socket.join(room.code);
        emitState(room);
        return;
      }
      const room = createRoom(settings);
      room.tvSocketId = socket.id;
      socketRooms.set(socket.id, { code: room.code, role: 'tv' });
      socket.join(room.code);
      emitState(room);
    });

    // Centraal scherm koppelen aan een kamer die (bijv. op een telefoon) is gemaakt.
    socket.on('tv:attach', ({ code } = {}) => {
      const roomCode = String(code || '').toUpperCase().trim();
      const room = rooms.get(roomCode);
      if (!room) {
        emitError(socket, 'Onbekende kamercode.');
        return;
      }
      const oldEntry = socketRooms.get(socket.id);
      if (oldEntry && oldEntry.role === 'tv') {
        const old = rooms.get(oldEntry.code);
        if (old && old.tvSocketId === socket.id) old.tvSocketId = null;
      }
      room.tvSocketId = socket.id;
      socketRooms.set(socket.id, { code: roomCode, role: 'tv' });
      socket.join(roomCode);
      emitState(room);
    });

    socket.on('rooms:list', () => {
      socket.emit('publicRooms', publicRoomsList());
    });

    socket.on('player:join', ({ code, name } = {}) => {
      const roomCode = String(code || '').toUpperCase().trim();
      const room = rooms.get(roomCode);
      if (!room) {
        emitError(socket, 'Onbekende kamercode.');
        return;
      }
      const cleanName = String(name || '').trim().slice(0, 16);
      if (!cleanName) {
        emitError(socket, 'Vul een naam in.');
        return;
      }
      if (room.started) {
        emitError(socket, 'Het spel is al gestart.');
        return;
      }
      if (room.players.length >= room.settings.maxPlayers) {
        emitError(socket, 'Deze kamer zit vol.');
        return;
      }
      if (room.players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
        emitError(socket, 'Die naam is al in gebruik.');
        return;
      }
      const playerId = room.players.length;
      room.players.push({ socketId: socket.id, name: cleanName, playerId, token: newToken() });
      socketRooms.set(socket.id, { code: roomCode, role: 'player' });
      socket.join(roomCode);
      emitState(room);
      broadcastPublicRooms();
      // Publieke kamer vol? Dan start het spel automatisch.
      if (
        room.settings.visibility === 'public'
        && room.players.length >= room.settings.maxPlayers
        && room.players.some((p) => !p.isBot)
      ) {
        startGame(room);
      }
    });

    // Opnieuw aansluiten na een onderbreking (of paginaherlaad) midden in een spel.
    // De telefoon bewaart zijn sessietoken; hiermee krijgt hij zijn oude plek terug.
    socket.on('player:rejoin', ({ code, token } = {}) => {
      const roomCode = String(code || '').toUpperCase().trim();
      const room = rooms.get(roomCode);
      const player = room && room.players.find((p) => p.token === token);
      if (!player) {
        socket.emit('rejoin:failed', { message: 'Sessie verlopen \u2014 log opnieuw in.' });
        return;
      }
      player.socketId = socket.id;
      socketRooms.set(socket.id, { code: roomCode, role: 'player' });
      socket.join(roomCode);
      addSystemLog(room, `${player.name} is weer verbonden.`);
      emitState(room);
      broadcastPublicRooms();
    });

    socket.on('bot:add', () => {
      const entry = socketRooms.get(socket.id);
      if (!entry || (entry.role !== 'tv' && entry.role !== 'player')) return;
      const room = rooms.get(entry.code);
      if (!room || room.started) return;
      if (addBot(room, socket)) {
        emitState(room);
        broadcastPublicRooms();
      }
    });

    socket.on('bot:remove', ({ name } = {}) => {
      const entry = socketRooms.get(socket.id);
      if (!entry || (entry.role !== 'tv' && entry.role !== 'player')) return;
      const room = rooms.get(entry.code);
      if (!room || room.started) return;
      const before = room.players.length;
      room.players = room.players.filter((p) => !(p.isBot && p.name === name));
      if (room.players.length !== before) {
        room.players.forEach((p, i) => { p.playerId = i; });
        emitState(room);
        broadcastPublicRooms();
      }
    });

    socket.on('game:start', () => {
      const entry = socketRooms.get(socket.id);
      if (!entry || (entry.role !== 'tv' && entry.role !== 'player')) return;
      const room = rooms.get(entry.code);
      if (!room || room.started) return;
      if (room.players.length < MIN_PLAYERS) {
        emitError(socket, `Minimaal ${MIN_PLAYERS} spelers nodig.`);
        return;
      }
      if (!room.players.some((p) => !p.isBot)) {
        emitError(socket, 'Minimaal \u00e9\u00e9n echte speler nodig \u2014 voeg jezelf toe via je telefoon.');
        return;
      }
      startGame(room);
    });

    socket.on('game:restart', () => {
      const entry = socketRooms.get(socket.id);
      if (!entry || (entry.role !== 'tv' && entry.role !== 'player')) return;
      const room = rooms.get(entry.code);
      if (!room) return;
      room.started = false;
      room.game = null;
      room.statsPushed = false;
      clearBotTimer(room);
      clearTurnTimer(room);
      emitState(room);
      broadcastPublicRooms();
    });

    // Direct opnieuw spelen met dezelfde spelers (bots + mensen blijven zitten).
    // De knop staat alleen bij het eindscherm, maar de server accepteert hem ook
    // tussendoor (een potje voortijd opnieuw beginnen).
    socket.on('game:replay', () => {
      const entry = socketRooms.get(socket.id);
      if (!entry || (entry.role !== 'tv' && entry.role !== 'player')) return;
      const room = rooms.get(entry.code);
      if (!room || !room.started || !room.game) return;
      if (room.players.length < MIN_PLAYERS) return;
      clearBotTimer(room);
      clearTurnTimer(room);
      startGame(room);
    });

    // Speler verlaat vrijwillig de kamer (bijv. via 'Naar hoofdscherm').
    socket.on('player:leave', () => {
      handleLeave(socket, true);
    });

    // Evaluatie van een speler opslaan via de gamestats-API.
    socket.on('evaluation:submit', ({ stars, comment } = {}, ack) => {
      const reply = (res) => { if (typeof ack === 'function') ack(res); };
      const entry = socketRooms.get(socket.id);
      if (!entry || (entry.role !== 'tv' && entry.role !== 'player')) {
        return reply({ ok: false, error: 'Je bent geen speler in deze kamer.' });
      }
      const nStars = Math.round(Number(stars));
      if (!(nStars >= 1 && nStars <= 5)) {
        return reply({ ok: false, error: 'Kies eerst een aantal sterren (1 t/m 5).' });
      }
      let cleanComment = typeof comment === 'string' ? comment.trim().slice(0, 500) : '';
      statsPost(cfg.name, '/evaluations', {
        game: cfg.name,
        stars: nStars,
        ...(cleanComment ? { comment: cleanComment } : {}),
        timestamp: new Date().toISOString(),
      });
      reply({ ok: true });
    });

    socket.on('action', ({ kind, card, target } = {}, ack) => {
      const reply = (res) => { if (typeof ack === 'function') ack(res); };
      const entry = socketRooms.get(socket.id);
      if (!entry || entry.role !== 'player') return reply({ ok: false, error: 'Je bent geen speler in deze kamer.' });
      const room = rooms.get(entry.code);
      if (!room || !room.started || !room.game) return reply({ ok: false, error: 'Er is geen spel bezig.' });
      const player = findPlayerBySocket(room, socket.id);
      if (!player) return reply({ ok: false, error: 'Je bent geen speler in deze kamer.' });
      if (typeof card !== 'string' || !gameLib.CARD_NAMES[card]) {
        emitError(socket, 'Onbekende kaart.');
        return reply({ ok: false, error: 'Onbekende kaart.' });
      }
      const result = gameLib.playCard(room.game, player.playerId, { kind, card, target });
      if (!result.ok) {
        emitError(socket, result.error);
        return reply({ ok: false, error: result.error });
      }
      scheduleBotTurn(room);
      scheduleTurnTimer(room);
      emitState(room);
      maybePushStats(room);
      reply({ ok: true });
    });

    socket.on('disconnect', () => handleLeave(socket));
  });

  // HTTP: spel onder zijn eigen basispad, met dezelfde paginanamen als stapop.
  app.use(
    cfg.basePath,
    express.static(cfg.staticDir, {
      // HTML altijd versie leveren: anders blijft een telefoon na een deploy de
      // oude pagina uit de cache tonen ("ik zie geen startscherm").
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    })
  );
  // Telefoon-startscherm (oude QR's en bladwijzers blijven werken).
  app.get(`${cfg.basePath}/speler`, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(cfg.staticDir, 'index.html'));
  });

  // Centraal scherm (TV/laptop).
  app.get(`${cfg.basePath}/tv`, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(cfg.staticDir, 'tv.html'));
  });

  app.get(`${cfg.basePath}/health`, (_req, res) => {
    res.json({ ok: true, game: cfg.name, rooms: rooms.size, publicRooms: publicRoomsList().length });
  });

  return { name: cfg.name, io, rooms };
}

const instances = Object.fromEntries(
  Object.values(GAMES).map((cfg) => [cfg.name, setupGame(cfg)])
);

// Alles wat geen spelepad is, proxyt naar de gamestats-service.
const GAME_PATHS = Object.values(GAMES).map((g) => g.basePath);

function proxyToGamestats(req, res) {
  const target = new URL(GAMESTATS_URL + req.url);
  const proxyReq = http.request(
    target,
    { method: req.method, headers: { ...req.headers, host: target.host } },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );
  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
    }
    res.end(JSON.stringify({ error: 'gamestats-service niet bereikbaar' }));
  });
  req.pipe(proxyReq);
}

app.use((req, res, next) => {
  if (GAME_PATHS.some((base) => req.path === base || req.path.startsWith(`${base}/`))) {
    next();
    return;
  }
  proxyToGamestats(req, res);
});

function lanUrls(port) {
  const urls = [];
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const net of nets || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

server.listen(PORT, () => {
  for (const cfg of Object.values(GAMES)) {
    statsPost(cfg.name, '/games', { game: cfg.name });
    console.log(`${cfg.name} draait op http://localhost:${PORT}${cfg.basePath}`);
    console.log(`  Telefoons (startscherm): http://localhost:${PORT}${cfg.basePath}/`);
    console.log(`  Centraal scherm (TV):    http://localhost:${PORT}${cfg.basePath}/tv`);
  }
  console.log(`gamestats-API: ${GAMESTATS_URL} (zet GAMESTATS_URL om dit te wijzigen)`);
  for (const url of lanUrls(PORT)) {
    console.log(`Op je eigen netwerk: ${url}${GAME_PATHS.join(' en ')}`);
  }
});

module.exports = { app, server, games: instances };
