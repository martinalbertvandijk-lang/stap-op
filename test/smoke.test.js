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

let server = spawn('node', ['server.js'], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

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
  while (Date.now() - start < timeout) {
    try {
      if (fn()) return;
    } catch (_e) { /* tussenstaat: opnieuw proberen */ }
    await wait(50);
  }
  throw new Error(`Timeout na ${timeout}ms: ${desc}`);
}

async function waitForHttp(desc, pathName, timeout = 5000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      return await httpGet(PORT, pathName);
    } catch (_e) { /* server nog niet bereikbaar */ }
    await wait(50);
  }
  throw new Error(`Timeout na ${timeout}ms: ${desc}`);
}

async function main() {
  // gamestats-mock op een eigen poort; daarna de spelserver herstarten met GAMESTATS_URL.
  await new Promise((resolve) => {
    gamestatsServer = statsMock.listen(0, () => {
      gamestatsPort = gamestatsServer.address().port;
      resolve();
    });
  });
  server.kill();
  await wait(300);
  server = spawn('node', ['server.js'], {
    env: { ...process.env, PORT: String(PORT), GAMESTATS_URL: `http://127.0.0.1:${gamestatsPort}`, TURN_SECONDS: '3' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });

  const health = await waitForHttp('health endpoint', '/stapop/health');
  assert.strictEqual(health.status, 200);
  assert.strictEqual(JSON.parse(health.body).ok, true);

  for (const page of ['/stapop/', '/stapop/tv', '/stapop/speler', '/stapop/ui.js', '/stapop/style.css', '/stapop/qrcode.js']) {
    const res = await httpGet(PORT, page);
    assert.strictEqual(res.status, 200, page);
  }
  const tvPage = await httpGet(PORT, '/stapop/tv');
  assert.ok(tvPage.body.includes('setup'), '/stapop/tv serveert het centrale scherm');
  const startPage = await httpGet(PORT, '/stapop/');
  assert.ok(startPage.body.includes('homeScreen'), '/stapop/ serveert het telefoon-startscherm');
  const spelerAlias = await httpGet(PORT, '/stapop/speler');
  assert.ok(spelerAlias.body.includes('homeScreen'), '/stapop/speler blijft het telefoon-startscherm');

  const spelerPage = await httpGet(PORT, '/stapop/speler?code=K7PD');
  assert.ok(spelerPage.body.includes('joinScreen'), '/stapop/speler serveert de speler-pagina');

  // Proxy naar gamestats (mock): /health zonder /stapop komt uit de mock.
  const proxied = await httpGet(PORT, '/health');
  assert.strictEqual(proxied.status, 200, 'proxy naar gamestats');
  assert.strictEqual(JSON.parse(proxied.body).ok, true, 'proxy antwoord komt van gamestats');

  const qrLib = require('../public/qrcode.js');
  const qr = qrLib(0, 'M');
  qr.addData(`http://192.168.1.10:3000/stapop/speler?code=K7PD`);
  qr.make();
  assert.ok(qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }).includes('<svg'), 'QR SVG wordt gegenereerd');

  const { io } = require('socket.io-client');
  const opts = { path: '/stapop/socket.io' };

  // --- Privékamer ---
  const tv = io(URL, opts);
  let tvState = null;
  let roomCode = null;
  tv.on('state', (s) => { tvState = s; roomCode = s.room; });
  tv.on('connect', () => tv.emit('tv:join', {}));
  await waitFor('TV in setup (geen kamer)', () => tvState && tvState.room === null);

  tv.emit('room:create', { maxPlayers: 3, bots: 0, visibility: 'private' });
  await waitFor('privékamer aangemaakt', () => Boolean(roomCode) && tvState.settings && tvState.settings.visibility === 'private');
  console.log('privékamer:', roomCode);

  const byName = {};
  tv.emit('bot:add');
  await waitFor('robot in de kamer', () => tvState.playersJoined.some((n) => n.startsWith('Robot')));
  tv.emit('bot:remove', { name: tvState.playersJoined.find((n) => n.startsWith('Robot')) });
  await waitFor('robot verwijderd', () => !tvState.playersJoined.some((n) => n.startsWith('Robot')));
  tv.emit('bot:add');
  await waitFor('robot opnieuw toegevoegd', () => tvState.playersJoined.some((n) => n.startsWith('Robot')));

  tv.emit('bot:add');
  await waitFor('tweede robot in de kamer', () => tvState.playersJoined.length === 2);
  let startError = null;
  tv.on('error', (e) => { startError = e.message; });
  tv.emit('game:start');
  await waitFor('start geweigerd zonder echte speler', () => startError !== null && startError.includes('echte speler'));
  assert.ok(tvState.started === false, 'spel is niet gestart zonder mens');
  tv.emit('bot:remove', { name: tvState.playersJoined.find((n) => n === 'Robot 2') || tvState.playersJoined[1] });
  await waitFor('tweede robot verwijderd', () => tvState.playersJoined.length === 1);

  byName.Anouk = io(URL, opts);
  byName.Anouk.on('state', (s) => { byName['Anouk:state'] = s; });
  byName.Anouk.emit('player:join', { code: roomCode, name: 'Anouk' });
  await waitFor('speler en robot in de kamer', () => tvState.playersJoined.length === 2);
  assert.strictEqual(tvState.humansJoined, 1, 'één mens in de kamer');

  tv.emit('game:start');
  await waitFor('spel gestart', () => tvState.started && tvState.state !== null);
  assert.strictEqual(tvState.state.players.length, 2, 'mens + robot spelen mee');
  assert.ok(tvState.state.players.every((p) => p.handCount >= 5));
  console.log('privé-spel gestart, trekstapel:', tvState.state.drawPileCount);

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
  console.log('privé-flow OK — laatste logregels:', after.log.slice(-2));

  // --- Publieke kamer met auto-start ---
  const tv2 = io(URL, opts);
  let tv2State = null;
  tv2.on('state', (s) => { tv2State = s; });
  tv2.on('connect', () => tv2.emit('tv:join', {}));
  await waitFor('TV2 in setup', () => tv2State && tv2State.room === null);
  tv2.emit('room:create', { maxPlayers: 2, bots: 1, visibility: 'public' });
  await waitFor('publieke kamer aangemaakt met robot', () => tv2State.room && tv2State.settings.visibility === 'public' && tv2State.playersJoined.length === 1);
  const publicCode = tv2State.room;
  console.log('publieke kamer:', publicCode);

  const browser = io(URL, opts);
  let seenList = null;
  browser.on('publicRooms', (rooms) => { seenList = rooms; });
  browser.emit('rooms:list');
  await waitFor('publieke kamer in de lijst', () => seenList && seenList.some((r) => r.code === publicCode));

  byName.Bram = io(URL, opts);
  byName.Bram.on('state', (s) => { byName['Bram:state'] = s; });
  byName.Bram.emit('player:join', { code: publicCode, name: 'Bram' });
  await waitFor('publieke kamer gestart automatisch', () => tv2State.started && tv2State.state !== null);
  console.log('publieke kamer vol → spel start automatisch');

  browser.emit('rooms:list');
  await waitFor('volle kamer verdwenen uit de lijst', () => seenList !== null && !seenList.some((r) => r.code === publicCode));

  // Volle kamer: nieuwe speler geweigerd
  let joinError = null;
  const late = io(URL, opts);
  late.on('error', (e) => { joinError = e.message; });
  late.emit('player:join', { code: publicCode, name: 'Kees' });
  await waitFor('volle kamer geweigerd', () => joinError !== null && (joinError.includes('vol') || joinError.includes('gestart')));
  late.disconnect();
  browser.disconnect();

  // --- Kamer gemaakt op een telefoon, centraal scherm koppelt zich eraan ---
  const host = io(URL, opts);
  let hostState = null;
  host.on('state', (msg) => { hostState = msg; });
  host.emit('room:create', { maxPlayers: 2, bots: 0, visibility: 'private', role: 'player', name: 'Diana' });
  await waitFor('telefoon-kamer aangemaakt', () => hostState && hostState.room && hostState.role === 'player' && hostState.me === 0);
  const phoneRoom = hostState.room;
  console.log('telefoon-kamer:', phoneRoom);
  assert.ok(hostState.playersJoined.includes('Diana'), 'maker staat als speler in de kamer');

  const tv3 = io(URL, opts);
  let tv3State = null;
  tv3.on('state', (msg) => { tv3State = msg; });
  tv3.on('connect', () => tv3.emit('tv:join', {}));
  await waitFor('TV3 in setup', () => tv3State && tv3State.room === null);
  tv3.emit('tv:attach', { code: phoneRoom });
  await waitFor('TV3 gekoppeld aan telefoon-kamer', () => tv3State && tv3State.room === phoneRoom);

  host.emit('bot:add');
  await waitFor('robot via telefoon-lobby toegevoegd', () => hostState.playersJoined.length === 2);
  host.emit('game:start');
  await waitFor('spel gestart vanaf de telefoon', () => hostState.started && hostState.state !== null);
  assert.strictEqual(hostState.state.players.length, 2);
  console.log('telefoon-kamer-flow OK (maken, koppelen, starten vanaf telefoon)');

  host.disconnect();
  tv3.disconnect();

  // --- Beurttimer: te lang wachten = laatste kaart automatisch afleggen ---
  const timerHost = io(URL, opts);
  let timerState = null;
  timerHost.on('state', (msg) => { timerState = msg; });
  timerHost.emit('room:create', { maxPlayers: 2, bots: 1, visibility: 'private', role: 'player', name: 'Els' });
  await waitFor('timer-kamer aangemaakt', () => timerState && timerState.room && timerState.playersJoined.includes('Els'));
  timerHost.emit('game:start');
  await waitFor('timer-spel gestart', () => timerState && timerState.started && timerState.state);
  await waitFor('teller in de state', () => typeof timerState.turnSecondsLeft === 'number' && timerState.turnSecondsLeft > 0 && timerState.turnSecondsLeft <= 3);
  assert.ok(timerState.turnSecondsTotal === 3, 'TURN_SECONDS is doorgegeven aan de client');
  console.log('beurtteller OK — turnSecondsLeft:', timerState.turnSecondsLeft, '/', timerState.turnSecondsTotal);
  const elsIdx = timerState.me;
  await waitFor('automatisch afgelegd na te lang wachten', () => {
    const st = timerState.state;
    return st.log.some((l) => l.includes('wachtte te lang'));
  }, 10000);
  console.log('beurttimer OK — log:', timerState.state.log.filter((l) => l.includes('wachtte te lang')).slice(-1));
  assert.ok(timerState.state.phase === 'playing', 'spel loopt gewoon door na de timer');
  timerHost.disconnect();

  // --- Herverbinden: plek bewaard, afleggen werkt na terugkomst weer ---
  const rj = io(URL, opts);
  let rjState = null;
  rj.on('state', (m) => { rjState = m; });
  rj.emit('room:create', { maxPlayers: 2, bots: 1, visibility: 'private', role: 'player', name: 'Rik' });
  await waitFor('rejoin-kamer aangemaakt', () => rjState && rjState.room && rjState.playersJoined.includes('Rik'));
  const rjCode = rjState.room;
  const rjToken = rjState.myToken;
  const rjMe = rjState.me;
  assert.ok(rjToken, 'speler krijgt een sessietoken');
  rj.emit('game:start');
  await waitFor('rejoin-spel gestart', () => rjState && rjState.started && rjState.state);
  rj.disconnect();
  await wait(200);

  const rj2 = io(URL, opts);
  let rj2State = null;
  rj2.on('state', (m) => { rj2State = m; });
  rj2.on('connect', () => {
    rj2.emit('player:rejoin', { code: rjCode, token: rjToken });
  });
  await waitFor('opnieuw verbonden met oude plek', () => rj2State && rj2State.started && rj2State.state);
  assert.strictEqual(rj2State.me, rjMe, 'Rik heeft weer zijn oude plek');
  await waitFor('Rik is aan de beurt', () => rj2State.state.players[rj2State.me] && rj2State.state.players[rj2State.me].isTurn, 15000);
  const rjHand = rj2State.state.players[rj2State.me].hand;
  const rjCard = rjHand[rjHand.length - 1];
  const rjRes = await new Promise((resolve) => rj2.emit('action', { kind: 'afleggen', card: rjCard }, resolve));
  assert.ok(rjRes.ok, 'afleggen na herverbinding lukt: ' + (rjRes && rjRes.error));
  console.log('herverbinden OK — plek bewaard en afleggen werkt weer');

  // --- Evaluatie: sterren + opmerking naar gamestats ---
  const evRes = await new Promise((resolve) => rj2.emit('evaluation:submit', { stars: 4, comment: 'Leuk potje!' }, resolve));
  assert.ok(evRes.ok, 'evaluatie geaccepteerd: ' + (evRes.error || ''));
  const badEval = await new Promise((resolve) => rj2.emit('evaluation:submit', { stars: 9 }, resolve));
  assert.ok(!badEval.ok, 'ongeldige sterren worden geweigerd');
  await waitFor('evaluatie zit in de gamestats-pushes', () => statsCalls.some((c) => c.url === '/evaluations' && c.body && c.body.game === 'stapop' && c.body.stars === 4 && c.body.comment === 'Leuk potje!'));
  console.log('evaluatie OK — doorgestuurd naar gamestats');

  // --- Opnieuw spelen met dezelfde spelers (game:replay) ---
  await waitFor('Rik weer aan de beurt voor de replay', () => rj2State.state && rj2State.state.players[rj2State.me] && rj2State.state.players[rj2State.me].isTurn, 15000);
  const rjCard2 = (() => { const h = rj2State.state.players[rj2State.me].hand; return h[h.length - 1]; })();
  await new Promise((resolve) => rj2.emit('action', { kind: 'afleggen', card: rjCard2 }, resolve));
  rj2.emit('game:replay');
  await waitFor('herstart met dezelfde spelers', () => rj2State.started && rj2State.state && rj2State.state.phase === 'playing' && rj2State.state.log.some((l) => l.includes('Het spel begint!')));
  assert.ok(rj2State.state.players.length === 2, 'zelfde spelers in het nieuwe potje');
  console.log('opnieuw spelen OK — zelfde kamer, nieuw potje');

  // --- Naar hoofdscherm: speler verlaat de kamer, robot neemt over ---
  const tvObs = io(URL, opts);
  let leaveState = null;
  tvObs.on('state', (m) => { leaveState = m; });
  tvObs.emit('tv:attach', { code: rjCode });
  await waitFor('tv kijkt mee', () => leaveState && leaveState.room === rjCode);
  rj2.emit('player:leave');
  await waitFor('robot heeft het overgenomen van Rik', () => leaveState && leaveState.started && leaveState.humansJoined === 0, 10000);
  await wait(200);
  rj2.disconnect();
  tvObs.disconnect();
  console.log('hoofdscherm-vertrek OK — robot neemt de plek over');

  // --- Statistieken ---
  await waitFor('gamestats heeft /games-registratie', () => statsCalls.some((c) => c.url === '/games' && c.body && c.body.game === 'stapop'));
  const starts = statsCalls.filter((c) => c.url === '/events/start' && c.body && c.body.game === 'stapop');
  assert.ok(starts.length >= 2, 'elke spelstart is gepusht naar gamestats');
  console.log('gamestats-pushes:', [...new Set(statsCalls.map((c) => c.url))].join(', '));

  byName.Anouk.disconnect();
  byName.Bram.disconnect();
  tv.disconnect();
  tv2.disconnect();
  server.kill();
  gamestatsServer.close();
  await wait(300);
  console.log('gebruikte poort:', PORT, '| gamestats-mock poort:', gamestatsPort);
  console.log('\nSmoke-test geslaagd.');
}

main().catch((err) => {
  console.error('SMOKE-TEST FAALT:', err.stack);
  console.error(serverLog);
  process.exit(1);
});
