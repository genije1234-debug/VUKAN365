import http from "http";
import { startScraper } from "./scraper.js";

const PORT = Number(process.env.PORT || 4001);
const TARGET_URL = process.env.TARGET_URL || "https://www.bet365.rs/#/IP/";
const POLL_INTERVAL_MS = Number(process.env.POLL_INTERVAL_MS || 3000);

let latestSnapshot = [];

const HTML = `<!DOCTYPE html>
<html lang="sr">
<head>
<meta charset="UTF-8">
<title>Match Goals — port ${PORT}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #0f1923; color: #cfd8e3; font-family: 'Segoe UI', sans-serif; font-size: 13px; padding: 12px 16px; }
  h1 { color: #4dd0e1; font-size: 15px; margin-bottom: 3px; }
  #ts { color: #778899; font-size: 11px; margin-bottom: 10px; }
  .match { background: #1a2634; border: 1px solid #2a3038; border-radius: 6px; padding: 8px 10px; margin-bottom: 7px; }
  .match-header { display: flex; align-items: center; gap: 8px; }
  .teams-col { flex: 1; min-width: 0; }
  .team { font-weight: 600; font-size: 13px; color: #e0e8f0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.4; }
  .comp { font-size: 10px; color: #556677; margin-top: 1px; }
  .score-col { text-align: center; flex-shrink: 0; }
  .score { font-size: 16px; font-weight: 700; color: #fff; letter-spacing: 1px; }
  .time { font-size: 10px; color: #4dd0e1; }
  .goal-lines { margin-top: 6px; display: flex; flex-direction: column; gap: 3px; }
  .goal-line { display: flex; align-items: center; gap: 6px; }
  .line-label { font-size: 11px; color: #778899; width: 60px; flex-shrink: 0; }
  .ou { display: flex; gap: 4px; }
  .ou-btn { background: #0f1419; border: 1px solid #2a3038; border-radius: 4px; padding: 3px 10px; font-size: 13px; min-width: 52px; text-align: center; }
  .ou-btn span { color: #778899; font-size: 10px; margin-right: 3px; }
  .ou-btn b { color: #4caf50; }
  .no-odds { color: #445566; font-size: 11px; margin-top: 5px; }
  .susp { color: #e74c3c; font-size: 11px; margin-top: 4px; }
  .empty { color: #778899; padding: 30px; text-align: center; }
</style>
</head>
<body>
<h1>Match Goals — port ${PORT}</h1>
<div id="ts">Ucitavam...</div>
<div id="root"></div>
<script>
// Gradi O/U linije.
// Bet365 šalje dva formata:
//   A) Integer linija (GO polje postavljeno, npr GO=6):
//      OR=0=Under, OR=1=Exact(push), OR=2=Over
//   B) .5 linija (GO=""): OR=0=Under, OR=1=Over u uzastopnim parovima
//      Labela se izračunava iz skora (total gola + 0.5 + pozicija)
function buildLines(goalOdds, score) {
  if (!goalOdds || !goalOdds.length) return [];
  const lineMap = new Map(); // linija (broj) → { label, under, over }

  // Format A: integer linije sa GO poljem (OR=0 Under, OR=2 Over, OR=1 push = preskoci)
  for (const g of goalOdds.filter(g => g.go && g.odd)) {
    const go = Number(g.go);
    if (!go) continue;
    if (!lineMap.has(go)) lineMap.set(go, { label: 'O/U ' + (go - 0.5), under: null, over: null });
    if (g.order === 0) lineMap.get(go).under = g.odd;
    else if (g.order === 2) lineMap.get(go).over = g.odd;
  }

  // Format B: .5 linije bez GO (OR alternira 0/1 po paru, sortirani po selectionId)
  // Prva linija = max(3.5, totalGoals + 0.5) — minimalna aktivna granica je 3.5
  const noGo = goalOdds
    .filter(g => !g.go && g.odd)
    .sort((a, b) => Number(a.selectionId) - Number(b.selectionId));
  const totalGoals = score
    ? score.split('-').reduce((s, x) => s + (Number(x) || 0), 0)
    : 0;
  const firstLine = Math.max(3.5, totalGoals + 0.5);
  for (let i = 0, idx = 0; i + 1 < noGo.length; i += 2, idx++) {
    const a = noGo[i], b = noGo[i + 1];
    const under = a.order === 0 ? a : b;
    const over  = a.order === 0 ? b : a;
    if (!under.odd || !over.odd) continue;
    const lineVal = firstLine + idx;
    lineMap.set(lineVal, { label: 'O/U ' + lineVal, under: under.odd, over: over.odd });
  }

  return [...lineMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, d]) => d)
    .filter(d => d.under !== null && d.over !== null);
}

async function upd() {
  const d = await fetch('/state?t='+Date.now(),{cache:'no-store'}).then(r=>r.json()).catch(()=>null);
  if (!d) return;
  document.getElementById('ts').textContent = 'Azurirano: ' + d.ts + ' | Mečeva: ' + d.total;
  const root = document.getElementById('root');
  if (!d.slots || !d.slots.length) {
    root.innerHTML = '<div class="empty">Cekam eSoccer meceve...</div>';
    return;
  }
  root.innerHTML = d.slots.map(s => {
    const t0 = s.teams && s.teams[0] ? s.teams[0] : (s.name || '');
    const t1 = s.teams && s.teams[1] ? s.teams[1] : '';
    const lines = buildLines(s.goalOdds, s.score);
    let goalsHtml = '';
    if (lines.length) {
      goalsHtml = '<div class="goal-lines">'
        + lines.map(ln => {
            return '<div class="goal-line">'
              + '<div class="line-label">'+ln.label+'</div>'
              + '<div class="ou">'
              + '<div class="ou-btn"><span>U</span><b>'+(ln.under!=null?ln.under.toFixed(2):'?')+'</b></div>'
              + '<div class="ou-btn"><span>O</span><b>'+(ln.over!=null?ln.over.toFixed(2):'?')+'</b></div>'
              + '</div></div>';
          }).join('')
        + '</div>';
    } else {
      goalsHtml = '<div class="no-odds">Market suspendovan</div>';
    }
    const susp = s.suspend ? '<div class="susp">SUSPENDED</div>' : '';
    return '<div class="match">'
      + '<div class="match-header">'
      +   '<div class="teams-col">'
      +     '<div class="team">'+t0+'</div>'
      +     '<div class="team">'+t1+'</div>'
      +     '<div class="comp">'+(s.competition||'')+'</div>'
      +   '</div>'
      +   '<div class="score-col">'
      +     '<div class="score">'+(s.score||'--')+'</div>'
      +     (s.time?'<div class="time">'+s.time+'</div>':'')
      +   '</div>'
      + '</div>'
      + goalsHtml + susp
      + '</div>';
  }).join('');
}
upd();
setInterval(upd, 1000);
</script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  if (req.url === "/state" || req.url.startsWith("/state?")) {
    const now = Date.now();
    const ACTIVE_MS = 10 * 60 * 1000; // 10 minuta bez updatea = završen meč
    const slots = latestSnapshot
      .filter(s => (s.score || s.time) && (now - (s.lastUpdate || 0)) < ACTIVE_MS)
      .map(s => ({
        id:          s.fixtureId || s.id,
        fi:          s.fi || s.fixtureId || s.id,
        name:        s.teams ? s.teams.join(" v ") : "",
        teams:       s.teams || [],
        competition: s.competition || "",
        score:       s.score || "--",
        time:        s.time || null,
        odds:        s.odds || [],
        goalOdds:    s.goalOdds || [],
        suspend:     s.suspend || false
      }));
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store"
    });
    res.end(JSON.stringify({
      ts:     new Date().toLocaleTimeString("sr"),
      total:  slots.length,
      slots,
      status: slots.length > 0
        ? `${slots.length} eSoccer meceva`
        : "Cekam eSoccer..."
    }));
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(HTML);
});

server.on("error", e => {
  if (e.code === "EADDRINUSE") console.log(`Port ${PORT} zauzet.`);
  else console.error(e.message);
  process.exit(1);
});

startScraper({
  url:          TARGET_URL,
  intervalMs:   POLL_INTERVAL_MS,
  realtimeOnly: true,
  onSnapshot:   (snapshot) => { latestSnapshot = snapshot || []; },
  onChanges:    () => {},
  onLog:        (e) => console.log(`[${new Date().toLocaleTimeString("sr")}] [${e.level}] ${e.message}`),
  onLag:        () => {},
  onRawWs:      null,
  onRawXhr:     null,
  onDomRaw:     null,
  onDomMatches: null,
  onFixtureMap: null,
  onWsTeams:    null,
  onWsUpdates:  null
});

server.listen(PORT, () => {
  console.log(`eSoccer skupljac: http://localhost:${PORT}`);
});
