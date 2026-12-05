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
behalve de bovenste terug de stapel in. Bij **3 of meer spelers** gaan bij
eleke herschikking ook de dubbel gereden afstandskaarten mee terug in de pot:
per etappe houdt elke speler één kaart liggen (3× 6 km gereden → 2 kaarten in
de pot, 1 blijft liggen), terwijl de gereden kilometers en etappetellers
volledig blijven meetellen. Bij **2 spelers** blijven de afstandsstapels staan;
alleen als er echt te weinig kaarten in omloop zijn, gaan de afstandsstapels
(behalve de bovenste kaart) mee de stapel in.

## Spelen

1. `npm install && npm start`
2. Telefoons openen `http://<ip-van-de-server>:3000/stapop/` — het
   startscherm met de publieke kamerlijst en **Nieuwe kamer maken**.
3. Het centrale scherm (TV/laptop) opent `http://<ip>:3000/stapop/tv` (gebruik
   het netwerk-IP dat de server toont, niet localhost — anders kunnen telefoons
   de QR-code niet volgen). Maak daar een kamer óf koppel via de kamercode aan
   een kamer die op een telefoon is gemaakt.
4. Privé: spelers scannen de QR of openen `http://<ip>:3000/stapop/speler` en
   voeren de kamercode in. Publiek: spelers kiezen de kamer in de lijst op
   hun telefoon — als de kamer vol is, start het spel automatisch.
5. Of druk zelf op **Start het spel** (minimaal 2 spelers, waarvan minimaal 1
   mens).

**Spelregels onderweg:**
- Elke beurt: automatisch een kaart trekken, daarna één kaart spelen — bij
  jezelf, bij een tegenstander of afleggen (afleggen mag altijd).
- Per beurt is maximaal **20 seconden** bedenktijd; rechtsboven op je telefoon
  loopt een teller mee die onder de 3 seconden rood knippert. Is de tijd om,
  dan wordt de laatst getrokken kaart automatisch afgelegd, zodat het spel
  nooit vastloopt.
- Bij een hindernis-kaart staat er alleen een tegenstander-knop als die ergens
  gelegd mag worden; met precies één geldig doelwit speelt de kaart direct uit,
  zonder extra keuze.
- Verliest je telefoon even de verbinding (scherm uit, app-wissel,
  wifi-wissel)? Dan komt hij vanzelf terug in het lopende potje op je oude
  plek — gewoon doorspelen waar je was.
- Legt iemand een hindernis of Tegenwind bij jou neer, dan verschijnt er een
  groot waarschuwingsscherm met wie het deed en wat je moet doen.
- Als het potje klaar is krijgt elke speler een eindscherm met drie opties:
  **opnieuw spelen met dezelfde spelers**, **naar het hoofdscherm**, of een
  **evaluatie** (sterren + opmerking) die via de gamestats-API wordt opgeslagen.
- Gaat een speler midden in een potje weg, dan neemt een robot zijn kaarten
  over zodat het spel gewoon doorgaat.

Elke beurt: automatisch een kaart trekken, daarna één kaart spelen — bij
jezelf, bij een tegenstander of afleggen.

## Kamers: privé of publiek

- **Privé (🔒)** — alleen spelers met de kamercode (of QR) kunnen mee; het
  spel start handmatig.
- **Publiek (🌍)** — de kamer staat in de openbare kamerlijst op de
  speler-pagina. Zodra de laatste plek bezet is start het spel automatisch en
  verdwijnt de kamer uit de lijst; nieuwe spelers kunnen niet meer aansluiten.

### Kamer maken vanaf een telefoon

De speler-pagina start met de lijst open publieke kamers en een knop
**➕ Nieuwe kamer maken** — daar staan dezelfde instellingen (spelers, robots,
privé/publiek) als op het centrale scherm. De maker speelt zelf mee en kan
vanuit de telefoon-lobby robots toevoegen/verwijderen en het spel starten.

Open daarna `/stapop/` op de laptop/TV en voer de kamercode in bij
**“Koppel dit scherm aan een bestaande kamer”** — het spelbord verschijnt dan
groot op het scherm. Kamers zonder spelers en zonder spelbord worden
automatisch opgeruimd en verschijnen niet langer als “spookkamer” in de
publieke lijst.

## Statistieken (gamestats)

Het spel is gebouwd om in de **gamestats-container** te draaien (map `stapop`
naast de FastAPI-service, zie de README van de `database`-repo):

- alle pagina's staan onder `/stapop/`; alle overige verzoeken worden
  doorgemiddeld (proxy) naar de gamestats-service;
- statistieken worden via de gamestats-API gepusht (standaard
  `http://127.0.0.1:8000`, instelbaar met `GAMESTATS_URL`):
  registratie (`POST /games`), spelstart (`POST /events/start`), spelstop
  (`POST /events/stop`) en per menselijke speler de gefietste kilometers als
  score (`POST /events/score`);
- is de gamestats-service niet bereikbaar, dan blijft het spel gewoon spelen en
  verschijnt alleen een waarschuwing in de log.

## Structuur

| Bestand | Inhoud |
| ------- | ------ |
| `game.js` | Spelengine: deck, stapels, regelcontrole, winst (zonder I/O) |
| `bot.js` | Robotspeler: kiest een geldige, redelijk slimme zet |
| `server.js` | Express + Socket.IO: kamers (privé/publiek), matchmaking, robotbeurten, gamestats-push |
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
