# VUKAN365 — skupljač bet365 e-fudbal GOLOVA

Čita **uživo kvote na ukupno golova (Match Goals — Under/Over)** za **e-fudbal**
sa bet365, zajedno sa rezultatom i minutom meča.

Ne čita sa ekrana. Kači se na pravi Chrome i presreće WebSocket poruke koje
bet365 šalje pregledaču — isti podatak koji vidi njihov sajt, samo pre nego što
ga iscrta.

Izlaz je JSON na `http://localhost:4002/state`, plus prikaz na `http://localhost:4002/`.

---

## 1. Šta tačno vraća

```json
{
  "ts": "21:14:07",
  "total": 9,
  "status": "9 eSoccer meceva",
  "slots": [
    {
      "id": "171234567",
      "fi": "171234567",
      "name": "Tim A (igrac1) v Tim B (igrac2)",
      "teams": ["Tim A (igrac1)", "Tim B (igrac2)"],
      "competition": "Esoccer Battle - 8 mins play",
      "score": "2-1",
      "time": "6'",
      "odds": [1.85, 3.40, 3.75],
      "goalOdds": [
        { "selectionId": "1295407281", "order": 0, "odd": 1.72, "go": "6" },
        { "selectionId": "1295407282", "order": 1, "odd": 9.50, "go": "6" },
        { "selectionId": "1295407283", "order": 2, "odd": 1.95, "go": "6" }
      ],
      "suspend": false
    }
  ]
}
```

| polje | šta je |
|---|---|
| `fi` / `id` | bet365 identifikator meča |
| `score` | rezultat, „domaći-gosti" |
| `time` | minut meča |
| **`goalOdds`** | **sirove kvote marketa ukupno golova — ono zbog čega ovo postoji** |
| `odds` | `[1, X, 2]` konačan ishod, usput |
| `suspend` | market zamrznut |

`goalOdds` je **sirovo**, onako kako bet365 šalje. Kako se iz toga slažu
Under/Over linije — tačka 5.

---

## 2. Šta ti treba

- **Node.js 18+**
- **Google Chrome** (pravi, ne Chromium iz Playwrighta)
- Pristup `bet365.rs` iz tvoje mreže (tačka 8 — VPN)

---

## 3. Instalacija

```powershell
npm install
npx playwright install chromium
```

---

## 4. Pokretanje

```powershell
.\pokreni.ps1
```

Šta se dešava:

1. Ubije stari proces na portu 4002
2. Postavi promenljive okruženja (tačka 9)
3. Pokrene Chrome na `bet365.rs/#/IP/B1` sa CDP na portu **9228**
4. Posle 15 sekundi **sam klikne „Match Goals"** na stranici
5. Server sluša na 4002

**Ostavi Chrome otvorenog.** On je izvor podataka.

### Zašto je taj klik obavezan

bet365 šalje market golova **samo ako je taj tab otvoren na stranici**. Dok je
izabran „Fulltime Result", kroz WebSocket stižu samo kvote 1X2 — `goalOdds`
ostaje prazan koliko god da čekaš.

`klikni-goals.mjs` to rešava: ako je „Match Goals" već aktivan, prvo klikne
„Fulltime Result" pa nazad — da natera bet365 da pošalje **svež** `F|CL` paket
za sve mečeve. Zatim skroluje do dna, da se učitaju i mečevi koji nisu na vrhu.

Možeš ga pustiti i ručno, kad god:

```powershell
node klikni-goals.mjs
```

Traži Chrome na `localhost:9228` — isto što i `CDP_ENDPOINT`. Ako menjaš port,
moraš na oba mesta.

---

## 5. Kako se market golova vadi

### Protokol

bet365 šalje preko WebSocket-a sopstveni format, nije JSON. Kontrolni znaci
prikazani kao `\x01` i `\x08`:

```
OVM164P194657810-1295407281\x01I|PA;OD=11/4;OR=0;GO=6;ID=1295407281;...|
```

Razlaganje (`parseBet365Payload()`, od linije 1624):

1. Poruka se cepa po `\n` i `\x08`
2. Ispred `\x01` je prefiks — odatle ID meča i ID selekcije
3. Iza `\x01` je tip poruke (`I`, `F`, `U`), pa `|`, pa polja po `;`
4. Polje je `KLJUČ=vrednost`

### Prepoznavanje marketa golova

Ključ je prefiks `IT` polja:

| prefiks | market |
|---|---|
| **`OVM...`** | **Match Goals — ukupno golova** (ali ne `OVML`) |
| `OVES...` | Fulltime Result (1X2) |

U `F|CL` paketima market se prepoznaje i po `MA` polju: `MA=1777` je konačan
ishod, sve ostalo nije.

### Polja koja se koriste

| polje | značenje |
|---|---|
| **`OD`** | **kvota** — decimalna ili razlomak („11/4") |
| **`GO`** | **granica linije** kad je cela (npr. `GO=6`), prazno za `.5` linije |
| **`OR`** | redosled unutar linije — vidi dole |
| `ID` | identifikator selekcije |
| `SS` | rezultat (golovi) |
| `TM` / `TU` | minut |
| `SU` | suspendovan |
| `FI` / `OI` | meč / market |

### Gde se kvote hvataju — tri mesta

1. **`F|CL`, pod-zapis `PA`** sa `IT` koji počinje na `OVM` — početne kvote
2. **`I|PA`** sa `OVM` prefiksom — pune izmene
3. **`U|OD`** — brze izmene samo kvote, bez imena marketa; zato postoji
   `ovmSelectionMap`, koja pamti koji `selectionId` pripada kom meču i kojoj
   liniji, pa se izmena pogodi i kad poruka ne kaže ništa drugo

### Dve zamke koje su već rešene

**Zamena cele liste, ne dopuna.** Kvote iz jednog WS frejma se skupe u
privremenu mapu (`ovmFrame`) i na kraju frejma **zamene** celu listu za taj meč.
Da se dopunjuje, stare linije bi ostajale zauvek pored novih.

**Trka F|CL i I|PA.** Ako `OVM I|PA` stigne pre `F|CL`, kvote se zapišu pod `OI`
(identifikator marketa) umesto pod `FI` (identifikator meča). Kad `F|CL` stigne,
kod ih **retroaktivno preseli** pod pravi meč. Bez toga meč ima rezultat, a
kvote mu „nestanu".

---

## 6. Kako se slažu Under/Over linije

Ovo radi **server** (`buildLines()` u `server.js`), ne skupljač. Skupljač daje
sirovo, server slaže čitljivo. bet365 šalje dva formata:

### Format A — cele linije, `GO` postavljeno

```
GO=6, OR=0  ->  Under 5.5
GO=6, OR=1  ->  tačno 6 golova (push)   <- preskače se
GO=6, OR=2  ->  Over 5.5
```

Linija se računa kao `GO − 0.5`. Pouzdano, jer `GO` stiže sa bet365.

### Format B — `.5` linije, `GO` prazno

Tu bet365 **ne šalje koja je linija**. Stižu samo parovi kvota, `OR` alternira
0/1, sortirano po `selectionId`:

```
par 1:  OR=0 Under, OR=1 Over
par 2:  OR=0 Under, OR=1 Over
...
```

Server linije **rekonstruiše iz rezultata**:

```
prva linija = max(3.5, ukupno_golova + 0.5)
svaki sledeći par = +1
```

**Ovo je pretpostavka, ne podatak.** Logika je da bet365 ne nudi liniju ispod
već postignutog broja golova, i da je najniža aktivna 3.5. Radi u praksi, ali
ako bet365 promeni ponudu, labele će biti pomerene — kvote su i dalje tačne,
samo im broj uz njih može biti pogrešan.

**Ako ti treba sigurno:** uzmi `goalOdds` iz `/state` i slaži po svom.
Tu je sve sirovo, `go` i `order` uključeni.

---

## 7. Ostale zaštite u kodu

**Mrtvi mečevi se brišu.** Bez ijedne izmene 15 minuta — meč ispada iz memorije
(`STALE_FIXTURE_MS`). Server dodatno ne prikazuje meč koji 10 minuta nije pipnut.

**Kvote 1X2 vezane za rezultat.** Kad se rezultat promeni, keširane 1X2 kvote se
bacaju. (Odnosi se na `odds`, ne na `goalOdds`.)

**Tri iste kvote = đubre.** `[1.91, 1.91, 1.91]` se odbacuje — to nije pravi 1X2.

**Bela lista za 1X2.** Kvota konačnog ishoda se prihvata samo ako je ID selekcije
potvrđen preko `OVES` ili `MA=1777`.

**Crna lista ostalih marketa.** Sve što nije ni `OVM` ni `MA=1777` (7. gol,
poluvreme) ide na crnu listu i ignoriše se.

---

## 8. VPN — pročitaj ako ne radi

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

Poslednja tri su serveri sa kojih stiže WebSocket. Bez njih nema podataka
čak i kad se sajt lepo otvori.

---

## 9. Promenljive okruženja

`pokreni.ps1` postavlja ovo — to su vrednosti sa kojima radi:

| promenljiva | vrednost | čemu |
|---|---|---|
| `PORT` | `4002` | port servera |
| `TARGET_URL` | `https://www.bet365.rs/#/IP/B1` | **B1 = fudbal**, e-fudbal je tu |
| `ATTACH_CDP` | `true` | kači se na pravi Chrome |
| `CDP_ENDPOINT` | `http://localhost:9228` | mora isto kao u `klikni-goals.mjs` |
| `AUTO_LAUNCH_CHROME` | `true` | sam pokreće Chrome |
| `CHROME_USER_DATA_DIR` | `.\chrome-golovi` | zaseban profil |
| `NAVIGATE_ON_ATTACH` | `true` | otvori `TARGET_URL` po kačenju |
| `ENABLE_NETWORK_CAPTURE` | `true` | **bez ovoga ne stiže ništa** |
| `WEBSOCKET_ONLY` | `true` | samo WS, preskače XHR |
| `FORCE_NETWORK_ONLY` | `true` | ne pada nazad na čitanje ekrana |
| `EXCLUDE_ESOCCER` | `true` | vidi tačku 10 |
| `POLL_INTERVAL_MS` | `3000` | nebitno u ovom režimu |

Korisno ako nešto menjaš:

| promenljiva | podrazumevano | čemu |
|---|---|---|
| `STALE_FIXTURE_MS` | `900000` | kad brisati mrtav meč |
| `ESOCCER_KEYWORDS` | `esoccer,e-soccer,e soccer` | po čemu prepoznaje e-fudbal |
| `CHROME_PATH` | auto | putanja do `chrome.exe` |
| `CHROME_ARGS` | — | dodatni argumenti |
| `HEADLESS` | `true` | nebitno uz `ATTACH_CDP` |
| `LOG_NETWORK_TO_FILE` | `false` | snimaj sve poruke u `debug\` |
| `NETWORK_MAX_BODY` | `200000` | najveća poruka koja se obrađuje |

Ostalo postoji samo za čitanje sa ekrana i ovde se ne koristi:
`MATCH_SELECTOR`, `TEAMS_SELECTOR`, `TIME_SELECTOR`, `SCORE_SELECTOR`,
`ODDS_SELECTOR`, `DOM_CAPTURE`, `DOM_MATCH_CAPTURE`, `DOM_MATCH_LIMIT`,
`DOM_CAPTURE_INTERVAL_MS`, `ALLOW_DOM_SEED`, `USE_NETWORK_SNAPSHOT`,
`NETWORK_SNAPSHOT_TTL_MS`, `MIN_BODY_TEXT_LENGTH`, `RELOAD_EACH_POLL`,
`PERSISTENT_CONTEXT`, `BROWSER_USER_AGENT`, `CATALOG_SAVE_DIR`.

---

## 10. Hvata samo e-fudbal

U `parseBet365Payload()`, linija **1934**:

```js
if (!isEsoccerMatch({ competition: event.competition, teams, name: event.name, tag: event.tag })) {
  continue;
}
```

Zadržava **samo e-fudbal**, odbacuje sve ostalo. Prepoznaje ga po rečima iz
`ESOCCER_KEYWORDS` u imenu takmičenja, timova i tagu.

**Pazi:** `EXCLUDE_ESOCCER=false` **neće** ti dati običan fudbal — tada
`isEsoccerMatch` uvek vraća `false`, pa se preskoči **svaki** meč i dobiješ nulu.
Ime promenljive vara, jer ista funkcija služi i putanji za čitanje sa ekrana,
gde zaista isključuje.

**Za običan fudbal** obriši taj `if`. Ali računaj da je `OVM` market viđen na
e-fudbalu — za običan fudbal treba proveriti da li bet365 koristi isti prefiks.

---

## 11. Kad ne radi

| simptom | šta je |
|---|---|
| mečevi ima, `goalOdds` prazan | nije kliknut „Match Goals" — pusti `node klikni-goals.mjs` ručno |
| „Market suspendovan" na svemu | isto gore, ili je bet365 stvarno zamrzao |
| „Mečeva 0" | nema e-fudbala u tom trenutku, ili te je filter iz tačke 10 odsekao |
| nijedna poruka u logu | `ENABLE_NETWORK_CAPTURE` nije `true` |
| stranica se otvori pa stane | cookie zid — vidi dole |
| sve stalo posle paljenja VPN-a | tačka 8 |
| `klikni-goals.mjs` javlja „Match Goals tab nije pronadjen" | stranica nije na `#/IP/B1`, ili se još učitava — probaj ponovo za 10s |
| Chrome se ne kači | port 9228 zauzet, ili `CHROME_PATH` pokazuje pogrešno |

### Cookie zid — poznata slabost

`handleConsent()` kuca kroz prozor za kolačiće, ali u **ovoj** verziji proba
samo „Prihvati" i srodne, jednim prolazom.

Novija verzija skupljača za 1X2 ima jači redosled — prvo **„Prihvati sve"**,
pa tek onda „Prihvati", i to u dva prolaza. Razlog je zapisan u njenom kodu:
ako se klikne samo „Prihvati", zid ume da ostane i **nema live WS podataka**.

Ako ti se to desi, klikni „Prihvati sve" ručno u Chrome-u jednom — profil
`chrome-golovi` to zapamti, pa sledeći put više ne pita.

### Jedan zaostali ispis

U `scraper.js` je ostao probni ispis iz razvoja — `U|OD-PROBE ...`, ispiše se
jednom na početku. Ne smeta, ali ako ti smeta u logu, obriši blok oko
`globalThis._uodLogged`.

---

## 12. Mapa fajlova

```
scraper.js         kačenje na Chrome, presretanje, razlaganje protokola, OVM market
server.js          HTTP server, /state, slaganje O/U linija, prikaz
klikni-goals.mjs   klikne "Match Goals" — OBAVEZNO, inače nema kvota
pokreni.ps1        postavlja promenljive, pušta klik, startuje server
```

Glavno u `scraper.js`:

| linija | šta |
|---|---|
| 192 | `startScraper()` — ulaz, kači se na Chrome |
| 1117 | `setupNetworkCapture()` — dva sluhača, Playwright i CDP |
| 1322 | `goalOddsByFi` — gde žive kvote na golove |
| 1333 | `ovmSelectionMap` — veza selekcija → meč, za brze `U\|OD` izmene |
| 1411 | `extractSelectionId()` — hvata oba formata ID-a |
| **1624** | **`parseBet365Payload()` — razlaganje protokola** |
| 1742 | `OVM` u `F\|CL` — početne kvote |
| 1825 | `OVM` u `I\|PA` — pune izmene |
| 1872 | `OVM` u `U\|OD` — brze izmene |
| 1910 | primena `ovmFrame` — zamena cele liste |
| 1962 | gradnja `goalOdds` za izlaz |
| 1934 | filter na e-fudbal |

U `server.js`:

| linija | šta |
|---|---|
| **52** | **`buildLines()` — slaganje O/U linija iz sirovog `goalOdds`** |
| 141 | `/state` — JSON |
| 183 | pokretanje skupljača |
