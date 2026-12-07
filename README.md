# Stap op! — digitaal kaartspel 🚲

Digitale versie van het klassieke Nederlandse fietskaartspel **Stap op** (SIO, ±1940).
Speel met 2 tot 4 spelers: iedereen houdt zijn kaarten op de eigen telefoon, het
centrale scherm (laptop, tablet of TV) is de speeltafel.

> **Ook in deze repo: het ⛸️ Elfstedenspel** — zelfde interface, andere slag.
> Telefoons openen `http://<ip>:3000/elfsteden/`, het centrale scherm
> `http://<ip>:3000/elfsteden/tv`. Zie [Elfstedenspel](#elfstedenspel-) hieronder.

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
| `game.js` | Spelengine Stap op: deck, stapels, regelcontrole, winst (zonder I/O) |
| `bot.js` | Robotspeler Stap op: kiest een geldige, redelijk slimme zet |
| `elfsteden.js` | Spelengine Elfstedenspel: 11 steden, stempelkaart, Wak-regel |
| `elfstedenbot.js` | Robotspeler Elfstedenspel |
| `server.js` | Express + Socket.IO: kamers (privé/publiek), matchmaking, robotbeurten, gamestats-push — voor **beide** spellen |
| `public/index.html` | Stap op, centraal scherm: kamercode, km-standen, status, log |
| `public/speler.html` | Stap op, telefoon: kaarthand, acties, tegenstanders |
| `public/elfsteden/` | Elfstedenspel: telefoonpagina (stempelkaart + animatie) en centraal scherm (Friesland-kaart) |
| `public/qrcode.js` | QR-generator (MIT, Kazuhiko Arase) voor de inscancode |
| `public/ui.js`, `public/style.css` | Gedeelde kaartweergave en stijl |
| `test/engine.test.js` | Regeltests Stap op (deck, beurten, hinder/herstel, wind, winst) |
| `test/bot.test.js` | 15 robot-tegen-robot potjes + gerichte strategiechecks |
| `test/sim.test.js` | 25 volledige simulaties zonder blokkades |
| `test/smoke.test.js` | Server-start, pagina's en socket-flow |
| `test/elfsteden.test.js` | Regeltests Elfstedenspel (deck 64, Wak, winst, robots) |
| `test/elfsteden.smoke.test.js` | Server-flow Elfstedenspel (pagina's, kamer, stempelen, gamestats) |

## Elfstedenspel ⛸️

Verzamel als eerste **alle 11 steden** op je stempelkaart — de afstanden tellen
samen precies op tot **200 km**. Elke beurt trek je automatisch een kaart en
speel je er één: een stad stempelen, **It giet oan!** roepen, een **Wak!** bij
een tegenstander leggen of afleggen.

| Nr. | Stad | Afstand | In de trekstapel (64 kaarten totaal) |
| --- | ---- | ------- | ------------------------------------ |
| 1 | Leeuwarden (start, de Oldehove) | 10 km | 5× |
| 2 | Sneek (Waterpoort) | 20 km | 5× |
| 3 | IJlst (Molen De Rat) | 10 km | 5× |
| 4 | Sloten (molen en stadswal) | 15 km | 5× |
| 5 | Stavoren (Vrouwtje van Stavoren) | 20 km | 4× |
| 6 | Hindeloopen (houten bruggetjes) | 15 km | 4× |
| 7 | Workum (haven) | 15 km | 4× |
| 8 | Bolsward (Broerekerk) | 20 km | 4× |
| 9 | Harlingen (vuurtoren, Waddenzee) | 20 km | 4× |
| 10 | Franeker (Planetarium) | 25 km | 4× |
| 11 | Dokkum (molens op de bolwerken) | 30 km | 4× |

Daarnaast (totaal 90 kaarten):

| Kaart | Aantal | Werking |
| ----- | ------ | ------- |
| **It giet oan!** | 14× | start je tocht — pas dan mag je stempelen |
| **Wak!** | 4× | tegenstander levert zijn zwaarste stempel in |
| **Scheur in ijs** | 3× | pech — los op met de Veegwagen |
| **Botte schaatsen** | 3× | pech — los op met de Slijpmachine |
| **Kluun plek** | 2× | pech — los op met (opnieuw) It giet oan! |
| **Veegwagen** | 8× | herstelt een scheur in ijs |
| **Slijpmachine** | 8× | herstelt botte schaatsen |

**Regels in het kort:**

- Stempelen mag pas met een open **It giet oan!**-kaart. De steden mag je in
  **willekeurige volgorde** stempelen (dus Sneek eerst en Dokkum als laatste
  mag ook). Heb je een stad al op je stempelkaart? Dan is de dubbele kaart
  nutteloos en leg je hem af (of bewaar hem om niemand te blokkeren — dubbelen
  kun je niet spelen).
- **Pestkaarten** leg je bij een tegenstander die It giet oan! open heeft:
  *Scheur in ijs* en *Botte schaatsen* blokkeren het stempelen tot de
  bijbehorende herstelkaart is gespeeld (en daarna moet weer It giet oan!
  worden geroepen), *Kluun plek* verdwijnt zodra de speler opnieuw It giet
  oan! roept. De statusbadge op je scherm noemt altijd welke kaart je nodig
  hebt (bijv. "⛔ Scheur in ijs → Veegwagen"), en het actieblad van de
  Veegwagen/Slijpmachine legt uit wanneer ze werken met een **Herstellen**-knop.
- **Wak!** leg je bij een tegenstander die It giet oan! open heeft én minstens
  één stempel: die speler levert de stad met de hoogste kilometerwaarde (meestal
  zijn laatste stad) weer in op de aflegstapel.
- Heb je 10 van de 11 steden? Dan pulseert de laatste ontbrekende stad met een
  gouden gloed: de Bonkevaart-finish in Leeuwarden nadert.

**Visueel:** op de telefoon krijg je een echte kartonnen stempelkaart met 11
vakjes (stadswapens als watermerk); bij elke stempel valt er een virtuele
stempel op het scherm met een screen-shake en een droog **"KLAK!"**-geluid, en
telt de kilometerteller direct op. Tegenstanders zien je compacte
mini-stempelkaart (11 stipjes), zodat je weet wie je nog een Wak moet geven. Op
het centrale scherm ligt een gestileerde kaart van Friesland: de 11 steden
verbonden door bevroren vaarten, die ijsblauw oplichten bij de speler aan de
beurt.

Spelen: telefoons op `http://<ip>:3000/elfsteden/`, centraal scherm op
`http://<ip>:3000/elfsteden/tv` — kamers, robots, QR-code, beurttimer en
gamestats werken precies zoals bij Stap op.


## Tests

```bash
npm test        # alle tests (beide spellen)
node test/elfsteden.test.js
node test/elfsteden.smoke.test.js
```
