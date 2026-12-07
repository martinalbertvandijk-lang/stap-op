'use strict';

const { spawn } = require('node:child_process');
const assert = require('node:assert');
const http = require('node:http');

const PORT = 30000 + Math.floor(Math.random() * 20000);
const URL = `http://localhost:${PORT}`;

// Mini-gamestats-service: vangt statistiek-pushes op en dient /health.
const statsCalls = [];
const statsMock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    statsCalls.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null });
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
      return;
    }
    if (req.method === 'POST') {
      res.writeHead(201);
      res.end('{}');
      return;
    }
    res.writeHead(404);
    res.end('{}');
  });
});

let gamestatsPort = null;
let gamestatsServer = null;
let server = null;

let serverLog = '';
function captureServer(child) {
  serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });
}

function httpGet(port, pathName) {
  return new Promise((resolve, reject) => {
    const req = http.get(`http://localhost:${port}${pathName}`, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
  });
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(desc, fn, timeout = 5000) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeout) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (err) { lastErr = err; }
    await wait(100);
  }
  throw new Error(`Timeout na ${timeout}ms: ${desc}${lastErr ? ' — ' + lastErr.message : ''}\n--- serverlog ---\n${serverLog}`);
}

async function main() {
  const health = await waitFor('health endpoint', async () => {
    const res = await httpGet(PORT, '/stapop/health');
    return res.status === 200 ? res : null;
  });
  assert.ok(JSON.parse(health.body).ok, 'health endpoint OK');

  // --- Pagina's ---
  for (const page of ['/elfsteden/', '/elfsteden/tv', '/elfsteden/speler', '/elfsteden/ui.js', '/elfsteden/style.css']) {
    const res = await httpGet(PORT, page);
    assert.strictEqual(res.status, 200, `${page} status`);
  }
  const tvPage = await httpGet(PORT, '/elfsteden/tv');
  assert.ok(tvPage.body.includes('setup'), '/elfsteden/tv serveert het centrale scherm');
  const startPage = await httpGet(PORT, '/elfsteden/');
  assert.ok(startPage.body.includes('homeScreen'), '/elfsteden/ serveert het telefoon-startscherm');
  const spelerPage = await httpGet(PORT, '/elfsteden/speler?code=K7PD');
  assert.ok(spelerPage.body.includes('joinScreen'), '/elfsteden/speler serveert de speler-pagina');
  assert.ok(spelerPage.body.includes('Elfstedenspel'), 'de pagina noemt het Elfstedenspel');
  assert.ok(startPage.body.includes('/elfsteden/socket.io'), 'telefoon praat met het elfsteden-socketpad');

  // Stapop blijft onaangetast naast het nieuwe spel.
  const stapopPage = await httpGet(PORT, '/stapop/');
  assert.strictEqual(stapopPage.status, 200, 'stapop blijft bereikbaar');
  const stapopTv = await httpGet(PORT, '/stapop/tv');
  assert.ok(stapopTv.body.includes('setup'), '/stapop/tv blijft het stapop-centrale scherm');

  // Proxy naar gamestats (mock): /health zonder spelepad komt uit de mock.
  const proxied = await httpGet(PORT, '/health');
  assert.strictEqual(JSON.parse(proxied.body).ok, true, 'proxy naar gamestats werkt nog');

  // --- Socket-flow: kamer, spel, stempelactie ---
  const { io } = require('socket.io-client');
  const opts = { path: '/elfsteden/socket.io' };

  const tv = io(URL, opts);
  let tvState = null;
  let roomCode = null;
  tv.on('state', (s) => { tvState = s; roomCode = s.room; });
  tv.on('connect', () => tv.emit('tv:join', {}));
  await waitFor('TV in setup (geen kamer)', () => tvState && tvState.room === null);

  tv.emit('room:create', { maxPlayers: 2, bots: 1, visibility: 'private' });
  await waitFor('kamer met robot aangemaakt', () => roomCode && tvState.playersJoined.length === 1);
  console.log('elfsteden kamer:', roomCode);

  const speler = io(URL, opts);
  let spelerState = null;
  speler.on('state', (s) => { spelerState = s; });
  speler.emit('player:join', { code: roomCode, name: 'Anouk' });
  await waitFor('speler in de kamer', () => spelerState && spelerState.room === roomCode);
  tv.emit('game:start');
  await waitFor('spel gestart met mens + robot', () => spelerState && spelerState.started && spelerState.state);
  assert.strictEqual(spelerState.state.players.length, 2);
  assert.ok(spelerState.state.players.every((p) => p.handCount >= 5), 'iedereen heeft 5 kaarten');

  // De mens speelt legale zetten tot de robot beslist het potje wint (of heel lang
  // niets gebeurt): elke actie moet gewoon geaccepteerd worden.
  let actions = 0;
  for (let i = 0; i < 60; i++) {
    const s = spelerState.state;
    if (s.phase !== 'playing') break;
    if (!s.players[spelerState.me].isTurn) {
      await wait(150);
      continue;
    }
    const hand = s.players[spelerState.me].hand;
    const res = await new Promise((resolve) => speler.emit('action', { kind: 'afleggen', card: hand[hand.length - 1] }, resolve));
    assert.ok(res.ok, 'afleggen wordt geaccepteerd: ' + (res.error || ''));
    actions += 1;
    await wait(150);
  }
  assert.ok(actions > 0, 'de speler is minstens een keer aan de beurt geweest');
  console.log('elfsteden socket-flow OK —', actions, 'eigen beurten gespeeld');

  // Evaluatie en gamestats onder de spelnaam 'elfsteden'.
  const evRes = await new Promise((resolve) => speler.emit('evaluation:submit', { stars: 5 }, resolve));
  assert.ok(evRes.ok, 'evaluatie geaccepteerd');
  await waitFor('evaluatie zit in de gamestats-pushes', () => statsCalls.some((c) => c.url === '/evaluations' && c.body && c.body.game === 'elfsteden'));
  await waitFor('gamestats heeft /games-registratie', () => statsCalls.some((c) => c.url === '/games' && c.body && c.body.game === 'elfsteden'));

  speler.disconnect();
  tv.disconnect();
  server.kill();
  gamestatsServer.close();
  await wait(300);
  console.log('Elfstedenspel smoke-test OK');
}

(async () => {
  await new Promise((resolve) => {
    gamestatsServer = statsMock.listen(0, () => {
      gamestatsPort = gamestatsServer.address().port;
      resolve();
    });
  });
  server = spawn('node', ['server.js'], {
    env: { ...process.env, PORT: String(PORT), GAMESTATS_URL: `http://127.0.0.1:${gamestatsPort}` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  captureServer(server);
  try {
    await main();
    process.exit(0);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
})();
