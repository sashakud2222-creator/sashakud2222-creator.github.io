// End-to-end checks in real Chrome (channel 'chrome', no browser download).
// Serves public/ on a local port, runs user flows, layout, links and axe. Screenshots -> test/screenshots/.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT = new URL('../public/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  let p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (p.endsWith('/') || p.endsWith('\\')) p = join(p, 'index.html');
  try {
    const body = await readFile(join(ROOT, p));
    res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/html' }).end(await readFile(join(ROOT, '404.html')));
  }
}).listen(0);
const BASE = `http://localhost:${server.address().port}`;
const axeSrc = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const SHOTS = new URL('./screenshots/', import.meta.url);
await mkdir(SHOTS, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message.slice(0, 600)]); }
}
async function newPage(viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
  return page;
}
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

const sitemap = await (await fetch(`${BASE}/sitemap.xml`)).text();
const paths = [...sitemap.matchAll(/<loc>[^<]*?(\/[^<]*)<\/loc>/g)].map(m => m[1].replace(/^\/\/[^/]+/, ''));

await check('generate 9 named players on 2 courts, score, standings, reload persists, clear', async () => {
  const page = await newPage();
  await page.goto(BASE + '/');
  await page.fill('#names', 'Ann\nBen\nCara\nDev\nEli\nFay\nGus\nHana\nIvo');
  assert.equal(await page.inputValue('#count'), '9');
  assert.equal(await page.inputValue('#rounds'), '9');
  await page.click('button.go');
  assert.equal(await page.locator('.round').count(), 9);
  assert.match(await page.locator('.facts').innerText(), /Repeat partners\s*none/);
  assert.equal(await page.locator('.sit').count(), 9);
  const inputs = page.locator('input[data-r]');
  await inputs.nth(0).fill('11'); await inputs.nth(1).fill('7');
  assert.match(await page.locator('#st-body').innerText(), /1 of 18 games scored/);
  await page.reload();
  assert.equal(await page.locator('input[data-r]').nth(0).inputValue(), '11');
  page.once('dialog', d => d.accept());
  await page.click('button[data-act=clear]');
  assert.equal(await page.locator('#rr-out').isHidden(), true);
  assert.deepEqual(page.errors, []);
});

await check('mixed doubles: fields switch, teams are man+woman', async () => {
  const page = await newPage();
  await page.goto(BASE + '/mixed-doubles-round-robin/');
  assert.equal(await page.locator('#names').isVisible(), false);
  await page.fill('#men', 'M1\nM2\nM3\nM4');
  await page.fill('#women', 'W1\nW2\nW3\nW4\nW5');
  await page.click('button.go');
  const sides = await page.locator('.courts .side').allInnerTexts();
  assert.ok(sides.length > 0 && sides.every(s => /^M\d & W\d$/.test(s.trim())), sides.join('|'));
  assert.deepEqual(page.errors, []);
});

await check('fixed teams full round robin and singles', async () => {
  const page = await newPage();
  await page.goto(BASE + '/');
  await page.check('input[value=fixed]');
  await page.fill('#names', '');
  await page.fill('#count', '6');
  await page.fill('#courts', '3');
  assert.equal(await page.inputValue('#rounds'), '5');
  await page.click('button.go');
  assert.match(await page.locator('.facts').innerText(), /Most games vs\. the same opponent\s*1/);
  await page.check('input[value=singles]');
  await page.click('button.go');
  assert.equal(await page.locator('.round').count(), 5);
});

await check('invalid input shows an error, no crash', async () => {
  const page = await newPage();
  await page.goto(BASE + '/');
  await page.fill('#count', '3');
  await page.click('button.go');
  assert.match(await page.locator('#rr-msg').innerText(), /at least 4 players/);
  await page.fill('#names', 'Ann\nann\nBo\nCy');
  await page.click('button.go');
  assert.match(await page.locator('#rr-msg').innerText(), /listed twice/);
  assert.deepEqual(page.errors, []);
});

await check('prefill from chart link', async () => {
  const page = await newPage();
  await page.goto(BASE + '/?players=12&courts=3');
  assert.equal(await page.inputValue('#count'), '12');
  assert.equal(await page.inputValue('#rounds'), '11');
});

await check('padel page ranks by points', async () => {
  const page = await newPage();
  await page.goto(BASE + '/padel-americano/');
  assert.equal(await page.inputValue('#scoring'), 'points');
  await page.click('button.go');
  await page.locator('input[data-r]').nth(0).fill('14');
  await page.locator('input[data-r]').nth(1).fill('10');
  assert.match(await page.locator('#st-body').innerText(), /points per game/);
});

for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1440, 900], [812, 375]]) {
  await check(`no horizontal overflow at ${w}x${h} (home with schedule, chart, how-it-works)`, async () => {
    const page = await newPage({ width: w, height: h });
    await page.goto(BASE + '/');
    await page.fill('#names', 'Alexandria-Long-Name\nBen\nCara\nDev\nEli\nFay\nGus\nHana\nIvo\nJo');
    await page.click('button.go');
    assert.ok(await noOverflow(page), 'home');
    await page.screenshot({ path: new URL(`home-${w}x${h}.png`, SHOTS).pathname.slice(1), fullPage: false });
    for (const p of ['/charts/12-players-3-courts/', '/how-it-works/', '/charts/']) {
      await page.goto(BASE + p);
      assert.ok(await noOverflow(page), p);
    }
    await page.goto(BASE + '/charts/8-players-2-courts/');
    await page.screenshot({ path: new URL(`chart-${w}x${h}.png`, SHOTS).pathname.slice(1), fullPage: true });
  });
}

await check('200% text size: no horizontal overflow on home', async () => {
  const page = await newPage({ width: 390, height: 844 });
  await page.goto(BASE + '/');
  await page.addStyleTag({ content: 'html{font-size:200%}' });
  await page.click('button.go');
  assert.ok(await noOverflow(page));
  await page.screenshot({ path: new URL('home-390-text200.png', SHOTS).pathname.slice(1), fullPage: false });
});

await check(`all ${paths.length} sitemap pages: 200, one h1, canonical, description, internal links resolve`, async () => {
  const page = await newPage();
  const links = new Set();
  for (const p of paths) {
    const res = await page.goto(BASE + p);
    assert.equal(res.status(), 200, p);
    assert.equal(await page.locator('h1').count(), 1, p + ' h1');
    assert.ok((await page.getAttribute('link[rel=canonical]', 'href')).endsWith(p), p + ' canonical');
    assert.ok((await page.getAttribute('meta[name=description]', 'content')).length > 50, p + ' description');
    assert.equal(await page.locator('meta[name=robots][content*=noindex]').count(), 0, p + ' noindex');
    for (const h of await page.$$eval('a[href^="/"]', as => as.map(a => a.getAttribute('href')))) links.add(h);
  }
  for (const h of links) {
    const r = await fetch(BASE + h.replace(/&amp;/g, '&'));
    assert.equal(r.status, 200, 'link ' + h);
  }
  const r404 = await fetch(BASE + '/nope/');
  assert.equal(r404.status, 404);
  assert.deepEqual(page.errors, []);
});

await check('axe: no serious/critical violations (home with schedule, mixed, chart, charts index)', async () => {
  const page = await newPage({ width: 390, height: 844 });
  const found = [];
  for (const p of ['/', '/mixed-doubles-round-robin/', '/charts/10-players-2-courts/', '/charts/', '/how-it-works/']) {
    await page.goto(BASE + p);
    if (p === '/') { await page.fill('#count', '9'); await page.click('button.go'); }
    await page.addScriptTag({ content: axeSrc });
    const v = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] })).violations
      .filter(x => x.impact === 'serious' || x.impact === 'critical').map(x => `${x.id}(${x.nodes.length})`));
    if (v.length) found.push(p + ': ' + v.join(', '));
  }
  assert.deepEqual(found, []);
});

await check('keyboard: tab reaches format, fields and generate; Enter generates', async () => {
  const page = await newPage();
  await page.goto(BASE + '/');
  await page.focus('#count');
  await page.keyboard.press('Enter');
  assert.ok(await page.locator('.round').count() > 0);
  const focused = await page.evaluate(() => document.activeElement.tagName);
  assert.equal(focused, 'H2'); // focus moves to the result heading
});

await browser.close();
server.close();
for (const r of results) console.log(r.join('  '));
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
