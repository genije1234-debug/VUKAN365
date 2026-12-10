# VUKAN365 — skupljač golova sa bet365

Čita **uživo rezultate (golove), minut meča i kvote 1X2** sa bet365, direktno iz
njihovog WebSocket saobraćaja. Ne čita sa ekrana — kači se na pravi Chrome i
presreće poruke koje bet365 šalje pregledaču.

Izlaz je JSON na `http://localhost:4001/state`, plus prost web prikaz na
`http://localhost:4001/`.

---

## 1. Šta tačno vraća

`GET /state` vraća:

```json
{
  "ts": "23:14:07",
  "total": 12,
  "status": "12 eSoccer meceva",
  "slots": [
    {
      "id": "171234567",
      "name": "Tim A v Tim B",
      "teams": ["Tim A", "Tim B"],
      "competition": "Esoccer Battle - 8 mins play",
      "score": "2-1",
      "time": "6'",
      "odds": [1.85, 3.40, 3.75],
      "suspend": false
    }
  ]
}
```

| polje | šta je |
|---|---|
| `id` | bet365 identifikator meča (FI) |
| `score` | **gol — rezultat, "domaći-gosti"** |
| `time` | minut meča (ili prazno ako ga bet365 ne šalje) |
| `odds` | `[1, X, 2]` — konačan ishod; **prazan niz ako kvote nisu pouzdane** |
| `suspend` | meč je trenutno suspendovan (kvote zamrznute) |

Osvežava se čim stigne poruka sa bet365 — nema petlje na tajmer.
Web prikaz povlači `/state` svake sekunde.

---

## 2. Šta ti treba

- **Node.js 18+**
- **Google Chrome** (pravi Chrome, ne Chromium iz Playwrighta)
- Pristup `bet365.rs` iz tvoje mreže (vidi tačku 7 — VPN)

---

## 3. Instalacija

```powershell
npm install
npx playwright install chromium
```

Drugi red je obavezan i kad koristiš pravi Chrome — Playwright bez njega neće da krene.

---

## 4. Pokretanje

```powershell
.\pokreni.ps1
```

Skripta postavlja promenljive koje **moraju** biti postavljene i startuje `server.js`.

Ako pokrećeš ručno, moraš postaviti ovo — sa podrazumevanim vrednostima
**ne stiže nijedan podatak**:

```powershell
$env:ENABLE_NETWORK_CAPTURE = "true"
$env:WEBSOCKET_ONLY         = "true"
$env:HEADLESS               = "false"
$env:ATTACH_CDP             = "true"
$env:AUTO_LAUNCH_CHROME     = "true"
$env:NAVIGATE_ON_ATTACH     = "true"
node server.js
```

Zašto: `server.js` radi u režimu `realtimeOnly` — ne čita ekran, samo čeka mrežne
poruke. Ako `ENABLE_NETWORK_CAPTURE` nije `true`, presretanje se nikad ne uključi
i server stoji prazan dok ne odustaneš.

Otvoriće se vidljiv prozor Chrome-a na bet365. **Ostavi ga otvorenog** — on je izvor.

---

## 5. Kako se golovi stvarno vade

bet365 šalje preko WebSocket-a poruke u sopstvenom formatu — nije JSON.
Izgledaju otprilike ovako (kontrolni znaci prikazani kao `\x01`, `\x08`):

```
OV171234567-1_\x01I|EV;NA=Tim A v Tim B;CT=Esoccer Battle;SS=2-1;TM=6;SU=0;...|
```

Razlaganje je u `parseBet365Payload()` (oko linije 1617 u `scraper.js`):

1. Poruka se cepa po `\n` i `\x08` na zapise
2. Ispred `\x01` je prefiks (`OV<broj>-<broj>_`) — odatle se vadi ID meča
3. Iza `\x01` je tip poruke (`I`, `F`, `U`), pa `|`, pa polja razdvojena sa `;`
4. Svako polje je `KLJUČ=vrednost`

Polja koja se koriste:

| polje | značenje | gde se sprema |
|---|---|---|
| **`SS`** | **rezultat — GOLOVI** | `networkState.scoresByFi` |
| `TM` / `TU` | minut meča | `networkState.timeByFi` |
| `NA` | ime meča („Tim A v Tim B") | `networkState.eventsByFi` |
| `CT` | takmičenje | isto |
| `CL` | ID sporta | isto |
| `FI` / `OI` | identifikator meča / marketa | ključ svih mapa |
| `OD` | kvota (decimalna ili razlomak „5/2") | `networkState.oddsByFi` |
| `OR` | redosled kvote (0=1, 1=X, 2=2) | isto |
| `SU` | suspendovan (1/0) | `networkState.suspendByFi` |
| `ID` / `IT` | identifikator selekcije | povezivanje kvote sa mečom |

Tipovi poruka:

- **`I|EV`** — pun opis meča. Odavde dolaze imena, takmičenje, i prvi rezultat.
- **`F|CL`** — veliki paket sa ugnežđenim pod-zapisima (`CT`, `EV`, `MA`, `PA`).
  Ovde se hvata koji market je koji: **`MA=1777` je konačan ishod (1X2)**.
- **`I|PA`** — pojedinačna selekcija sa kvotom.
- **`U|...`** — izmena postojeće kvote, samo `OD` i ID selekcije.

**Golovi se hvataju na tri mesta** (linije 1668, 1724, 1769 u `scraper.js`) —
u `I|EV`, u ugnežđenom `EV` unutar `F|CL`, i kao samostalno `SS` polje u bilo
kojoj poruci.

---

## 6. Zaštite koje su već ugrađene

Ovo nije sirovo čitanje — ima nekoliko filtera koji su dodavani jer je bez njih
izlazio đubre:

**Kvote su vezane za rezultat.** Kad se rezultat promeni, keširane kvote se bacaju.
Bez ovoga bi posle gola prikazivao staru kvotu kao da još važi.
(`lastValidOddsByFi`, linija ~1890)

**Tri iste kvote = đubre.** Ako su sva tri broja identična (npr. `[1.91, 1.91, 1.91]`),
odbacuju se. To nije pravi 1X2, nego popuna. (`isValidOdds`, linija ~1888)

**Samo konačan ishod.** Marketi koji nisu `MA=1777` (7. gol, poluvreme, itd.)
idu na crnu listu i njihove izmene se ignorišu. Bez ovoga se kvota za „7. gol"
pojavljuje kao kvota za meč. (`nonFtSelections`, linija ~1734)

**Bela lista selekcija.** Kvota se prihvata samo ako je njen ID već potvrđen
kao konačan ishod — preko `OVES` prefiksa ili preko `MA=1777`. Nema potvrde,
nema kvote. (`ftSelectionsByOi`, linija ~1819)

**Izbacivanje mrtvih mečeva.** Meč bez ijedne izmene 15 minuta se briše iz
memorije (`STALE_FIXTURE_MS`). Server dodatno ne prikazuje meč koji 10 minuta
nije pipnut.

---

## 7. VPN — pročitaj ovo ako ne radi

Ako koristiš Surfshark ili sličan VPN, bet365 **mora da ostane van VPN-a**,
inače prestane da radi (izlazni IP padne na M247 koji je blokiran).

Surfshark: Settings → VPN settings → **Bypasser** → uključi „Bypass VPN za
Websites / IP addresses" → dodaj:

```
www.bet365.rs
bet365.rs
www.bet365.com
bet365.com
365lpodds.com
premws-pt4.365lpodds.com
pshudws.365lpodds.com
```

Poslednja tri su serveri sa kojih stiže WebSocket — bez njih nema podataka
čak i ako se sajt otvori.

---

## 8. Sve promenljive okruženja

**Obavezne** (bez njih ne radi):

| promenljiva | vrednost | čemu |
|---|---|---|
| `ENABLE_NETWORK_CAPTURE` | `true` | uključuje presretanje — **bez ovoga ništa** |
| `WEBSOCKET_ONLY` | `true` | samo WS, preskače XHR |
| `ATTACH_CDP` | `true` | kači se na pravi Chrome |
| `AUTO_LAUNCH_CHROME` | `true` | sam pokreće Chrome ako ne radi |
| `HEADLESS` | `false` | vidljiv prozor |

**Korisne:**

| promenljiva | podrazumevano | čemu |
|---|---|---|
| `PORT` | `4001` | port servera |
| `TARGET_URL` | `https://www.bet365.rs/#/IP/` | stranica „Uživo" |
| `CDP_ENDPOINT` | `http://localhost:9222` | gde sluša Chrome |
| `CHROME_PATH` | auto | putanja do `chrome.exe` |
| `CHROME_USER_DATA_DIR` | `./profile-cdp` | Chrome profil |
| `CHROME_ARGS` | — | dodatni argumenti (`--start-maximized`) |
| `NAVIGATE_ON_ATTACH` | `true` | otvori `TARGET_URL` po kačenju |
| `STALE_FIXTURE_MS` | `900000` | kad brisati mrtav meč (15 min) |
| `ESOCCER_KEYWORDS` | `esoccer,e-soccer,e soccer` | po čemu prepoznaje e-fudbal |
| `EXCLUDE_ESOCCER` | `true` | vidi tačku 9 — **ime vara** |
| `LOG_NETWORK_TO_FILE` | `false` | snimaj sve poruke u `debug/` |
| `NETWORK_MAX_BODY` | `200000` | najveća poruka koja se obrađuje |

**Ostalo** (za čitanje sa ekrana umesto iz mreže — ne treba ti u ovom režimu):
`POLL_INTERVAL_MS`, `RELOAD_EACH_POLL`, `MIN_BODY_TEXT_LENGTH`, `PERSISTENT_CONTEXT`,
`USE_NETWORK_SNAPSHOT`, `FORCE_NETWORK_ONLY`, `ALLOW_DOM_SEED`, `DOM_CAPTURE`,
`DOM_CAPTURE_INTERVAL_MS`, `DOM_MATCH_CAPTURE`, `DOM_MATCH_LIMIT`,
`NETWORK_SNAPSHOT_TTL_MS`, `MATCH_SELECTOR`, `TEAMS_SELECTOR`, `TIME_SELECTOR`,
`SCORE_SELECTOR`, `ODDS_SELECTOR`, `BROWSER_USER_AGENT`, `CATALOG_SAVE_DIR`.

---

## 9. Važno: ovo trenutno hvata SAMO e-fudbal

U `parseBet365Payload()`, linija **1880**:

```js
if (!isEsoccerMatch({ competition: event.competition, teams, name: event.name, tag: event.tag })) {
  continue;
}
```

To **zadržava samo e-fudbal** i odbacuje sve ostalo.

**Pazi:** `EXCLUDE_ESOCCER=false` neće ti dati običan fudbal — tada
`isEsoccerMatch` uvek vraća `false`, pa se preskoči **svaki** meč i dobiješ nulu.
Ime promenljive vara, zato što ista funkcija služi i putanji za čitanje sa ekrana,
gde zaista isključuje.

**Da uzmeš običan fudbal**, obriši taj `if` (ili ga okreni). Onda prolazi sve
što stigne sa stranice na koju si usmeren preko `TARGET_URL`.

---

## 10. Dijagnostički logovi — ugašeni nisu

Dva loga se pišu sama od sebe, u folder iz kog si pokrenuo:

- **`fcl-debug.log`** — prvih 5 `F|CL` poruka, razložene po poljima (linija ~1696)
- **`trace-all.log`** — **svaka** `I|PA` poruka prvih 5 minuta rada (linija ~1799)

Bili su za razvoj. `fcl-debug.log` ume da naraste na desetine megabajta.
Ako ti ne trebaju, obriši ta dva bloka — označeni su komentarom `// Diagnostic:`.

---

## 11. Kad ne radi

| simptom | šta je |
|---|---|
| „Mečeva 0", server radi | nema e-fudbala na bet365 u tom trenutku, ili te je filter iz tačke 9 odsekao |
| nijedna poruka u logu | `ENABLE_NETWORK_CAPTURE` nije `true` |
| stranica se otvori, pa stane | cookie zid — `handleConsent()` kuca „Prihvati sve", proveri da li je kliknuo |
| sve stalo posle paljenja VPN-a | tačka 7 |
| rezultat ide, kvote prazne | normalno dok ne stigne `MA=1777` ili `OVES` — bela lista još nema potvrdu |
| Chrome se ne kači | neko drugi drži port 9222, ili `CHROME_PATH` pokazuje pogrešno |

---

## 12. Mapa fajlova

```
scraper.js    sve — kačenje na Chrome, presretanje, razlaganje protokola
server.js     HTTP server, /state, web prikaz
pokreni.ps1   postavlja promenljive i startuje
```

Glavne funkcije u `scraper.js`:

| linija | funkcija | šta radi |
|---|---|---|
| 192 | `startScraper()` | ulaz; kači se na Chrome, pušta presretanje |
| 1117 | `setupNetworkCapture()` | dva sluhača — Playwright i CDP |
| **1617** | **`parseBet365Payload()`** | **razlaganje protokola — srce stvari** |
| 1387 | `parseBet365Odds()` | kvota, decimalna ili razlomak |
| 1454 | `buildOdds()` | slaže `[1, X, 2]` po redosledu |
| 2057 | `handleConsent()` | kuca kroz cookie zid |
| 2092 | `ensureInPlay()` | tera stranicu na „Uživo" |
