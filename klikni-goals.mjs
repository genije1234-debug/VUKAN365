// Klikni Match Goals (FTR -> Match Goals switch da dobijemo svjez FCL) + scroll do dna
import { chromium } from 'playwright';

const browser = await chromium.connectOverCDP('http://localhost:9228');
const context = browser.contexts()[0];
const page = context.pages()[0] || await context.newPage();

console.log('URL:', page.url());

// Cekaj da se market switcher pojavi (max 15s)
console.log('Cekam market switcher...');
const mgItem = page.locator('.ovm-ClassificationMarketSwitcherMenu_Item').filter({ hasText: 'Match Goals' }).first();
try {
  await mgItem.waitFor({ state: 'visible', timeout: 15000 });
} catch(e) {
  console.log('Market switcher nije pronadjen u 15s, pokusavam svejedno...');
}

if (await mgItem.count() === 0) {
  console.log('UPOZORENJE: Match Goals tab nije pronadjen!');
  await browser.close();
  process.exit(0);
}

// Ako je Match Goals vec aktivan, klikni FTR pa nazad na Match Goals
// da nateramo Bet365 da posalje svjez FCL za Match Goals za sve aktivne meceve
const cls = await mgItem.getAttribute('class');
if (cls?.includes('active')) {
  console.log('Match Goals aktivan — switch FTR -> Match Goals za svjez FCL...');
  const ftrItem = page.locator('.ovm-ClassificationMarketSwitcherMenu_Item').filter({ hasText: 'Fulltime Result' }).first();
  if (await ftrItem.count() > 0) {
    await ftrItem.click();
    console.log('Kliknuto Full Time Result');
    await page.waitForTimeout(1200);
  }
} else {
  console.log('Match Goals nije aktivan...');
}

// Klikni Match Goals
await mgItem.click();
console.log('Kliknuto Match Goals');
await page.waitForTimeout(3000); // Cekaj da Bet365 posalje FCL za Match Goals

// Skrolaj polako do dna da sve mece ucita Bet365
console.log('Scrollanje do dna...');
try {
  let lastHeight = 0;
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => window.scrollBy(0, 600));
    await page.waitForTimeout(400);
    const h = await page.evaluate(() => document.body.scrollHeight);
    if (h === lastHeight) break;
    lastHeight = h;
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(1000);
} catch(e) {
  console.log('Scroll greska (ignorisano):', e.message?.slice(0, 60));
}

// Provjeri koliko kompetitiva je vidljivo
const comps = await page.evaluate(() =>
  [...document.querySelectorAll('.ovm-CompetitionHeader_NameText')].map(e => e.innerText?.trim()).filter(Boolean)
);
console.log('Vidljive kompeticije:', comps);

await browser.close();
console.log('Done.');
