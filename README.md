# Stap op! — digitaal kaartspel 🚲

Digitale versie van het klassieke Nederlandse fietskaartspel **Stap op** (SIO, ±1940).
Speel met 2 tot 4 spelers: iedereen houdt zijn kaarten op de eigen telefoon, het
centrale scherm (laptop, tablet of TV) is de speeltafel.

## Spelidee

Speel tegen mensen **en/of tegen een robot**: op het centrale scherm voeg je in de
lobby een robotspeler toe met **🤖 Robot toevoegen**; de robot speelt vanzelf zijn
beurten (redelijke strategie: eerst herstellen, dan Stap op, dan rijden, en hij
pest de koploper als hij zelf niets kan).

Iedereen fietst naar precies **100 km** in een vaste verdeling:

| Etappe | Aantal |
| ------ | ------ |
| 5 km   | 8×     |
| 6 km   | 4×     |
| 8 km   | 2×     |
| 10 km  | 2×     |

Je mag alleen rijden met een open **Stap op!**-kaart en de lange etappes (8 en
10 km) alleen met **Wind mee**. Tegenstanders stoppen je met **Lekke band**,
**Gesloten overweg**, **Jeugdherberg** en **Tegenwind**; je herstelt met
**Rijwielhersteller**, **Bomen gaan open**, **Wind mee** en opnieuw **Stap op!**.
Wie als eerste zijn 16 etappes precies voltooid heeft, wint.

Het deck telt 99 kaarten (24×5, 12×6, 8×8, 8×10 km, 3×Lekke band, 3×Gesloten
overweg, 2×Jeugdherberg, 4×Tegenwind, 8×Rijwielhersteller, 8×Bomen gaan open,
5×Wind mee, 14×Stap op). Is de trekstapel op, dan gaan alle statuskaarten
behalve de bovenste terug de stapel in; zijn er te weinig kaarten in omloop,
dan gaan ook de afstandsstapels (behalve de bovenste kaart) mee.

## Spelen

1. `npm install && npm start`
2. Open `http://<ip-van-de-server>:3000/` op het centrale scherm (gebruik het
   netwerk-IP dat de server toont, niet localhost — anders kunnen telefoons de
   QR-code niet volgen). Het scherm toont een QR-code die rechtstreeks naar de
   speler-pagina met de juiste kamercode leidt.
3. Spelers scannen de QR (of openen `http://<ip>:3000/speler`) en voeren alleen
   nog hun naam in; de kamercode staat er al in.
4. Druk op het centrale scherm op **Start het spel**.

Elke beurt: automatisch een kaart trekken, daarna één kaart spelen — bij
jezelf, bij een tegenstander of afleggen.

## Structuur

| Bestand | Inhoud |
| ------- | ------ |
| `game.js` | Spelengine: deck, stapels, regelcontrole, winst (zonder I/O) |
| `bot.js` | Robotspeler: kiest een geldige, redelijk slimme zet |
| `server.js` | Express + Socket.IO: kamers, TV- en spelersclients, acties, robotbeurten |
| `public/index.html` | Centraal scherm: kamercode, km-standen, status, log |
| `public/speler.html` | Telefoon: kaarthand, acties, tegenstanders |
| `public/qrcode.js` | QR-generator (MIT, Kazuhiko Arase) voor de inscancode |
| `public/ui.js`, `public/style.css` | Gedeelde kaartweergave en stijl |
| `test/engine.test.js` | Regeltests (deck, beurten, hinder/herstel, wind, winst) |
| `test/bot.test.js` | 15 robot-tegen-robot potjes + gerichte strategiechecks |
| `test/sim.test.js` | 25 volledige simulaties zonder blokkades |
| `test/smoke.test.js` | Server-start, pagina's en socket-flow |

## Tests

```bash
npm test        # engine-tests
node test/sim.test.js
node test/smoke.test.js
```
