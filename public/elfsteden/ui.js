'use strict';

// De 11 steden van de Elfstedentocht, met afstand, aantal in de trekstapel
// en het herkenbare silhouet/waapen-detail op de kaart.
const CITIES = [
  { id: 'leeuwarden', name: 'Leeuwarden', km: 10, copies: 5, emoji: '\ud83d\udfcc', sub: 'De Oldehove \u2014 scheve toren', start: true },
  { id: 'sneek', name: 'Sneek', km: 20, copies: 5, emoji: '\ud83c\udfef', sub: 'De Waterpoort' },
  { id: 'ijlst', name: 'IJlst', km: 10, copies: 5, emoji: '\ud83d\udef6', sub: 'Molen De Rat aan het water' },
  { id: 'sloten', name: 'Sloten', km: 15, copies: 5, emoji: '\ud83c\udfde\ufe0f', sub: 'De molen en stadswal' },
  { id: 'stavoren', name: 'Stavoren', km: 20, copies: 4, emoji: '\ud83d\udc69', sub: 'Het Vrouwtje van Stavoren' },
  { id: 'hindeloopen', name: 'Hindeloopen', km: 15, copies: 4, emoji: '\ud83c\udf09', sub: 'De houten bruggetjes' },
  { id: 'workum', name: 'Workum', km: 15, copies: 4, emoji: '\u26f5', sub: 'Haven en zeilboten' },
  { id: 'bolsward', name: 'Bolsward', km: 20, copies: 4, emoji: '\u26ea', sub: 'Broerekerk en stadhuis' },
  { id: 'harlingen', name: 'Harlingen', km: 20, copies: 4, emoji: '\u2693', sub: 'Vuurtoren en Waddenzee' },
  { id: 'franeker', name: 'Franeker', km: 25, copies: 4, emoji: '\ud83d\udd2d', sub: 'Planetarium \u2014 sterrenhemel' },
  { id: 'dokkum', name: 'Dokkum', km: 30, copies: 4, emoji: '\ud83d\udd04', sub: 'Molens op de bolwerken \u2014 het keerpunt' },
];

const CITY_INFO = Object.fromEntries(CITIES.map((c) => [c.id, c]));

const CARD_NAMES = {
  itgietoan: 'It giet oan!',
  wak: 'Wak!',
  scheur: 'Scheur in ijs',
  schaatsen: 'Botte schaatsen',
  kluun: 'Kluun plek',
  veegwagen: 'Veegwagen',
  slijpmachine: 'Slijpmachine',
  ...Object.fromEntries(CITIES.map((c) => [c.id, c.name])),
};

const CARD_SUBS = {
  itgietoan: 'start je tocht \u2014 stempelen mag',
  wak: 'tegenstander levert een stempel in',
  scheur: 'pech \u2014 los op met de Veegwagen',
  schaatsen: 'pech \u2014 los op met de Slijpmachine',
  kluun: 'pech \u2014 oplossen met It giet oan!',
  veegwagen: 'herstelt een scheur in ijs',
  slijpmachine: 'herstelt botte schaatsen',
  ...Object.fromEntries(CITIES.map((c) => [c.id, `${c.km} km \u00b7 ${c.sub}`])),
};

const PEST_CARDS = ['wak', 'scheur', 'schaatsen', 'kluun'];

// Welke kaart lost welke pech op: nodig voor de uitleg bij de statusbadges
// en in het actieblad van de herstelkaarten.
const REMEDY_FOR = {
  scheur: 'veegwagen',
  schaatsen: 'slijpmachine',
  kluun: 'itgietoan',
};

const TOTAL_KM = 200;
const TOTAL_STAMPS = 11;

function isCity(card) {
  return Boolean(CITY_INFO[card]);
}

function cardClass(card) {
  if (isCity(card)) return 'card-stad';
  if (PEST_CARDS.includes(card)) return 'card-hindernis';
  if (card === 'veegwagen' || card === 'slijpmachine') return 'card-herstel';
  return 'card-start';
}

function cardEmoji(card) {
  if (isCity(card) || card === 'itgietoan') return null;
  return ({ wak: '\ud83d\udd73\ufe0f', scheur: '\ud83e\uddca', schaatsen: '\ud83d\ude34', kluun: '\ud83d\udeb6', veegwagen: '\ud83d\ude9b', slijpmachine: '\u2699\ufe0f' })[card] || null;
}

function cardChip(card) {
  const el = document.createElement('div');
  el.className = `card-chip ${cardClass(card)}`;
  const city = CITY_INFO[card];
  const emojiText = city ? city.emoji : (card === 'itgietoan' ? '\u26f8' : cardEmoji(card));
  if (emojiText) {
    const emoji = document.createElement('span');
    emoji.className = 'city-emoji';
    emoji.textContent = emojiText;
    el.appendChild(emoji);
  }
  const name = document.createElement('span');
  name.textContent = CARD_NAMES[card] || card;
  el.appendChild(name);
  const sub = document.createElement('span');
  sub.className = 'sub';
  sub.textContent = CARD_SUBS[card] || '';
  el.appendChild(sub);
  return el;
}

// E\u00e9n vakje van de stempelkaart, zoals op de echte Elfstedentocht-kaart:
// stadsnaam bovenaan, een ronde stempelplaats in het midden en de afstand
// onderaan. Behaalde steden krijgen een blauwe inktstempel met het stadswapen
// (licht gekanteld, zoals een echte stempel); de laatste ontbrekende stad pulse
// goud bij 10 van de 11.
function stampCell(label, km, emoji, stamped, gold, rot, finish) {
  const cell = document.createElement('div');
  cell.className = 'stamp-cell' + (finish ? ' finish' : '');
  if (stamped) cell.classList.add('stamped');
  if (gold) cell.classList.add('gold');
  const nm = document.createElement('span');
  nm.className = 'stamp-name';
  nm.textContent = label;
  cell.appendChild(nm);
  const ring = document.createElement('span');
  ring.className = 'ring';
  ring.textContent = emoji;
  ring.style.transform = `rotate(${rot}deg)`;
  cell.appendChild(ring);
  const kmEl = document.createElement('span');
  kmEl.className = 'stamp-km';
  kmEl.textContent = km;
  cell.appendChild(kmEl);
  return cell;
}

// De volledige stempelkaart: 11 stadsvakjes plus het finishvakje van de
// Bonkevaart in Leeuwarden (12 vakjes in een 3\u00d74-raster, zoals het echt).
function stempelkaart(stamped, goldMissing) {
  const wrap = document.createElement('div');
  wrap.className = 'stempelkaart';
  const stampedSet = new Set(stamped || []);
  CITIES.forEach((city, i) => {
    wrap.appendChild(stampCell(
      city.name,
      `${city.km} km`,
      city.emoji,
      stampedSet.has(city.id),
      goldMissing === city.id,
      -9 + ((i * 7) % 19),
      false
    ));
  });
  const klaar = stampedSet.size >= TOTAL_STAMPS;
  wrap.appendChild(stampCell(
    'Finish',
    'Bonkevaart',
    '\ud83c\udfc1',
    klaar,
    !klaar && stampedSet.size >= TOTAL_STAMPS - 1,
    6,
    true
  ));
  return wrap;
}

// Compacte mini-stempelkaart voor tegenstanders: 11 stippen.
function miniStempelkaart(stamped, goldMissing) {
  const wrap = document.createElement('span');
  wrap.className = 'mini-stamps';
  const stampedSet = new Set(stamped || []);
  for (const city of CITIES) {
    const dot = document.createElement('span');
    dot.className = 'mini-dot';
    dot.title = city.name;
    if (stampedSet.has(city.id)) dot.classList.add('stamped');
    else if (goldMissing === city.id) dot.classList.add('gold');
    dot.textContent = city.emoji;
    wrap.appendChild(dot);
  }
  return wrap;
}

// Gestileerde kaart van Friesland: 11 steden verbonden door bevroren vaarten.
// newMap() geeft een container terug; update(el, stamped, goldMissing, lit)
// kleurt de steden en vaarten van de speler.
const MAP_POINTS = {
  leeuwarden: { x: 218, y: 62 },
  sneek: { x: 276, y: 156 },
  ijlst: { x: 246, y: 196 },
  sloten: { x: 252, y: 252 },
  stavoren: { x: 186, y: 256 },
  hindeloopen: { x: 150, y: 226 },
  workum: { x: 130, y: 186 },
  bolsward: { x: 140, y: 132 },
  harlingen: { x: 60, y: 70 },
  franeker: { x: 110, y: 78 },
  dokkum: { x: 300, y: 40 },
};

const MAP_ROUTE = ['leeuwarden', 'sneek', 'ijlst', 'sloten', 'stavoren', 'hindeloopen', 'workum', 'bolsward', 'harlingen', 'franeker', 'dokkum', 'leeuwarden'];

function newMap() {
  const el = document.createElement('div');
  el.className = 'friesland';
  const svgns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgns, 'svg');
  svg.setAttribute('viewBox', '0 0 360 310');
  el.appendChild(svg);
  el.update = (stamped, goldMissing, lit) => {
    const stampedSet = new Set(stamped || []);
    svg.innerHTML = '';
    const land = document.createElementNS(svgns, 'path');
    land.setAttribute('d', 'M30,90 C45,55 90,45 120,50 C160,25 210,20 250,30 C300,18 340,40 335,70 C320,95 330,130 310,160 C300,200 275,240 250,265 C215,295 170,290 140,270 C100,250 70,215 60,180 C40,150 20,120 30,90 Z');
    land.setAttribute('class', 'land');
    svg.appendChild(land);
    for (let i = 0; i < MAP_ROUTE.length - 1; i++) {
      const a = MAP_POINTS[MAP_ROUTE[i]];
      const b = MAP_POINTS[MAP_ROUTE[i + 1]];
      const line = document.createElementNS(svgns, 'line');
      line.setAttribute('x1', a.x); line.setAttribute('y1', a.y);
      line.setAttribute('x2', b.x); line.setAttribute('y2', b.y);
      line.setAttribute('class', 'vaart');
      if (lit !== false && stampedSet.has(MAP_ROUTE[i]) && stampedSet.has(MAP_ROUTE[i + 1])) {
        line.classList.add('lit');
      }
      svg.appendChild(line);
    }
    for (const city of CITIES) {
      const pt = MAP_POINTS[city.id];
      const g = document.createElementNS(svgns, 'g');
      g.setAttribute('class', 'stad-node');
      if (stampedSet.has(city.id)) g.classList.add('stamped');
      if (goldMissing === city.id) g.classList.add('gold');
      const c = document.createElementNS(svgns, 'circle');
      c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y);
      c.setAttribute('r', 13);
      g.appendChild(c);
      const t = document.createElementNS(svgns, 'text');
      t.setAttribute('x', pt.x); t.setAttribute('y', pt.y + 4);
      t.setAttribute('text-anchor', 'middle');
      t.textContent = city.emoji;
      g.appendChild(t);
      const lbl = document.createElementNS(svgns, 'text');
      lbl.setAttribute('x', pt.x); lbl.setAttribute('y', pt.y + 28);
      lbl.setAttribute('text-anchor', 'middle');
      lbl.setAttribute('class', 'stad-label');
      lbl.textContent = city.name;
      g.appendChild(lbl);
      svg.appendChild(g);
    }
  };
  el.update([], null);
  return el;
}

function showToast(message) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

// Droog stempelgeluid ("KLAK!"): korte, diepe klap via WebAudio.
let klakCtx = null;
function playKlak() {
  try {
    klakCtx = klakCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (klakCtx.state === 'suspended') klakCtx.resume();
    const t = klakCtx.currentTime;
    const o = klakCtx.createOscillator();
    const g = klakCtx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.09);
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g);
    g.connect(klakCtx.destination);
    o.start(t);
    o.stop(t + 0.18);
  } catch (err) { /* geen geluid: geen probleem */ }
}

// Korte screen-shake bij het stempelen.
function shakeScreen() {
  document.body.classList.remove('shake');
  void document.body.offsetWidth;
  document.body.classList.add('shake');
  setTimeout(() => document.body.classList.remove('shake'), 500);
}
