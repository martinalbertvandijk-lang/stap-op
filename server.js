'use strict';

const path = require('path');
const http = require('http');
const os = require('os');
const express = require('express');
const { Server } = require('socket.io');

const gameLib = require('./game');
const bot = require('./bot');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;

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

function createRoom() {
  const code = randomCode();
  const room = {
    code,
    game: null,
    started: false,
    players: [],
    tvSocketId: null,
  };
  rooms.set(code, room);
  return room;
}

function emitState(room) {
  for (const p of room.players) {
    if (!p.socketId) continue;
    io.to(p.socketId).emit('state', {
      role: 'player',
      me: p.playerId,
      room: room.code,
      started: room.started,
      playersJoined: room.players.map((x) => x.name),
      state: room.started ? gameLib.publicState(room.game, p.playerId) : null,
    });
  }
  if (room.tvSocketId) {
    io.to(room.tvSocketId).emit('state', {
      role: 'tv',
      room: room.code,
      started: room.started,
      playersJoined: room.players.map((x) => x.name),
      state: room.started ? gameLib.publicState(room.game, null) : null,
    });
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
    emitState(room);
    scheduleBotTurn(room);
  }, 1200 + Math.floor(Math.random() * 800));
}

function findPlayerBySocket(room, socketId) {
  return room.players.find((p) => p.socketId === socketId);
}

function handleLeave(socket) {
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
      addSystemLog(room, `${player.name} is weggegaan.`);
      room.players = room.players.filter((p) => p !== player);
      if (room.started && room.players.length >= MIN_PLAYERS) {
        room.players.forEach((p, i) => { p.playerId = i; });
      }
      if (room.started && room.players.length < MIN_PLAYERS) {
        room.started = false;
        room.game = null;
        clearBotTimer(room);
        addSystemLog(room, 'Te weinig spelers over: het spel is gestopt.');
      }
    }
  }
  emitState(room);
}

function addSystemLog(room, text) {
  if (room.game) {
    gameLib.addLog(room.game, text);
  }
}

io.on('connection', (socket) => {
  socket.on('tv:join', ({ code } = {}) => {
    if (code && rooms.has(String(code).toUpperCase())) {
      const room = rooms.get(String(code).toUpperCase());
      if (room.tvSocketId) {
        emitError(socket, 'Er is al een centraal scherm verbonden met deze kamer.');
        return;
      }
      room.tvSocketId = socket.id;
      socketRooms.set(socket.id, { code: room.code, role: 'tv' });
      socket.join(room.code);
    } else {
      const room = createRoom();
      room.tvSocketId = socket.id;
      socketRooms.set(socket.id, { code: room.code, role: 'tv' });
      socket.join(room.code);
    }
    emitState(rooms.get(socketRooms.get(socket.id).code));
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
    if (room.players.length >= MAX_PLAYERS) {
      emitError(socket, 'De kamer zit vol (maximaal 4 spelers).');
      return;
    }
    if (room.players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
      emitError(socket, 'Die naam is al in gebruik.');
      return;
    }
    const playerId = room.players.length;
    room.players.push({ socketId: socket.id, name: cleanName, playerId });
    socketRooms.set(socket.id, { code: roomCode, role: 'player' });
    socket.join(roomCode);
    emitState(room);
  });

  socket.on('bot:add', () => {
    const entry = socketRooms.get(socket.id);
    if (!entry || entry.role !== 'tv') return;
    const room = rooms.get(entry.code);
    if (!room || room.started) return;
    if (room.players.length >= MAX_PLAYERS) {
      emitError(socket, `De kamer zit vol (maximaal ${MAX_PLAYERS} spelers).`);
      return;
    }
    let n = room.players.filter((p) => p.isBot).length + 1;
    let name = `Robot ${n}`;
    while (room.players.some((p) => p.name === name)) {
      n += 1;
      name = `Robot ${n}`;
    }
    room.players.push({ name, isBot: true, playerId: room.players.length });
    emitState(room);
  });

  socket.on('bot:remove', ({ name } = {}) => {
    const entry = socketRooms.get(socket.id);
    if (!entry || entry.role !== 'tv') return;
    const room = rooms.get(entry.code);
    if (!room || room.started) return;
    const before = room.players.length;
    room.players = room.players.filter((p) => !(p.isBot && p.name === name));
    if (room.players.length !== before) {
      room.players.forEach((p, i) => { p.playerId = i; });
      emitState(room);
    }
  });

  socket.on('game:start', () => {
    const entry = socketRooms.get(socket.id);
    if (!entry || entry.role !== 'tv') return;
    const room = rooms.get(entry.code);
    if (!room || room.started) return;
    if (room.players.length < MIN_PLAYERS) {
      emitError(socket, `Minimaal ${MIN_PLAYERS} spelers nodig.`);
      return;
    }
    room.started = true;
    room.game = gameLib.createGame(room.players.map((p) => p.name));
    gameLib.addLog(room.game, `Het spel begint! ${room.game.players[0].name} mag beginnen.`);
    emitState(room);
    scheduleBotTurn(room);
  });

  socket.on('game:restart', () => {
    const entry = socketRooms.get(socket.id);
    if (!entry || entry.role !== 'tv') return;
    const room = rooms.get(entry.code);
    if (!room) return;
    room.started = false;
    room.game = null;
    clearBotTimer(room);
    emitState(room);
  });

  socket.on('action', ({ kind, card, target } = {}) => {
    const entry = socketRooms.get(socket.id);
    if (!entry || entry.role !== 'player') return;
    const room = rooms.get(entry.code);
    if (!room || !room.started || !room.game) return;
    const player = findPlayerBySocket(room, socket.id);
    if (!player) return;
    if (typeof card !== 'string' || !gameLib.CARD_NAMES[card]) {
      emitError(socket, 'Onbekende kaart.');
      return;
    }
    const result = gameLib.playCard(room.game, player.playerId, { kind, card, target });
    if (!result.ok) {
      emitError(socket, result.error);
      return;
    }
    emitState(room);
    scheduleBotTurn(room);
  });

  socket.on('disconnect', () => handleLeave(socket));
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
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
  console.log(`Stap op server draait op http://localhost:${PORT}`);
  console.log(`Centraal scherm:    http://localhost:${PORT}/`);
  console.log(`Telefoon (speler): http://localhost:${PORT}/speler`);
  for (const url of lanUrls(PORT)) {
    console.log(`Op je eigen netwerk: ${url}/  (hoofdscherm) en ${url}/speler (telefoons)`);
  }
});

module.exports = { app, server, rooms };
