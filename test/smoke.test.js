'use strict';

const { spawn } = require('node:child_process');
const assert = require('node:assert');

const PORT = 30000 + Math.floor(Math.random() * 20000);
const URL = `http://localhost:${PORT}`;

const server = spawn('node', ['server.js'], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

function httpGet(path) {
  return new Promise((resolve, reject) => {
    const req = require('node:http').get(`${URL}${path}`, (res) => {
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
  while (Date.now() - start < timeout) {
    try {
      if (fn()) return;
    } catch (_e) { /* tussenstaat: opnieuw proberen */ }
    await wait(50);
  }
  throw new Error(`Timeout na ${timeout}ms: ${desc}`);
}

async function waitForHttp(desc, path, timeout = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      return await httpGet(path);
    } catch (_e) { /* server nog niet bereikbaar */ }
    await wait(50);
  }
  throw new Error(`Timeout na ${timeout}ms: ${desc}`);
}

async function main() {
  const health = await waitForHttp('health endpoint', '/health');
  assert.strictEqual(health.status, 200);
  assert.strictEqual(JSON.parse(health.body).ok, true);

  for (const page of ['/', '/speler.html', '/ui.js', '/style.css', '/qrcode.js']) {
    const res = await httpGet(page);
    assert.strictEqual(res.status, 200, page);
  }

  const qrLib = require('../public/qrcode.js');
  const qr = qrLib(0, 'M');
  qr.addData(`http://192.168.1.10:3000/speler?code=K7PD`);
  qr.make();
  assert.ok(qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }).includes('<svg'), 'QR SVG wordt gegenereerd');

  const { io } = require('socket.io-client');
  const tv = io(URL);
  let roomCode = null;
  let tvState = null;
  tv.on('state', (s) => { tvState = s; roomCode = s.room; });
  tv.emit('tv:join', {});
  await waitFor('TV ontvangt kamercode', () => Boolean(roomCode));
  console.log('kamercode:', roomCode);

  const byName = {};
  tv.emit('bot:add');
  await waitFor('robot in de kamer', () => tvState.playersJoined.some((n) => n.startsWith('Robot')));
  tv.emit('bot:remove', { name: tvState.playersJoined.find((n) => n.startsWith('Robot')) });
  await waitFor('robot verwijderd', () => !tvState.playersJoined.some((n) => n.startsWith('Robot')));
  tv.emit('bot:add');
  await waitFor('robot opnieuw toegevoegd', () => tvState.playersJoined.some((n) => n.startsWith('Robot')));

  for (const name of ['Anouk']) {
    const c = io(URL);
    byName[name] = c;
    c.on('state', (s) => { byName[`${name}:state`] = s; });
    c.emit('player:join', { code: roomCode, name });
  }
  await waitFor('speler en robot in de kamer', () => tvState.playersJoined.length === 2);

  tv.emit('game:start');
  await waitFor('spel gestart', () => tvState.started && tvState.state !== null);
  assert.strictEqual(tvState.state.players.length, 2, 'mens + robot spelen mee');
  assert.ok(tvState.state.players.every((p) => p.handCount >= 5));
  console.log('spel gestart, trekstapel:', tvState.state.drawPileCount);

  await waitFor('Anouk ziet eigen hand', () => {
    const msg = byName['Anouk:state'];
    const s = msg && msg.state;
    return s && s.players[msg.me].hand && s.players[msg.me].hand.length >= 5;
  });
  assert.ok(!tvState.state.players[0].hand, 'TV ziet geen handen');

  const card = byName['Anouk:state'].state.players[byName['Anouk:state'].me].hand[0];
  byName.Anouk.emit('action', { kind: 'afleggen', card });
  await waitFor('robot speelt zijn beurt automatisch', () => {
    const s = byName['Anouk:state'].state;
    return s && s.log.some((l) => l.includes('Robot') && !l.startsWith('Het spel'));
  });

  const after = byName['Anouk:state'].state;
  assert.strictEqual(after.turn, byName['Anouk:state'].me, 'na de robot is de mens weer aan de beurt');
  console.log('socket-smoke OK — laatste logregels:', after.log.slice(-2));

  byName.Anouk.disconnect();
  tv.disconnect();
  server.kill();
  await wait(300);
  console.log('gebruikte poort:', PORT);
  console.log('\nSmoke-test geslaagd.');
}

main().catch((err) => {
  console.error('SMOKE-TEST FAALT:', err.stack);
  console.error(serverLog);
  server.kill();
  process.exit(1);
});
