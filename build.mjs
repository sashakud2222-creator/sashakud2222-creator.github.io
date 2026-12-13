// Generates the static HTML pages, sitemap and robots into public/. Run: node build.mjs
// Env: SITE_URL (default https://sashakud2222-creator.github.io), GOATCOUNTER_CODE (optional, enables analytics),
// GSC_VERIFY / BING_VERIFY (optional site-verification meta tag values; public, not secrets).
import { writeFileSync, mkdirSync } from 'node:fs';
import { generate, stats, fullRounds } from './public/js/scheduler.js';

const SITE = (process.env.SITE_URL || 'https://sashakud2222-creator.github.io').replace(/\/$/, '');
const GC = process.env.GOATCOUNTER_CODE || '';
const GSC = process.env.GSC_VERIFY || '', BING = process.env.BING_VERIFY || '';
const NAME = 'FairCourts';
// Sub-path hosting (e.g. https://user.github.io/repo): root-relative href/src get this prefix (PRODUCT_STANDARDS).
const BASE = new URL(SITE).pathname.replace(/\/$/, '');
const based = html => html.replace(/(href|src)="\/(?!\/)/g, `$1="${BASE}/`);

const pages = [];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function layout({ path, title, desc, body, app = false, jsonld }) {
  const url = SITE + path;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; script-src 'self'${GC ? ' https://gc.zgo.at' : ''}; style-src 'self'; connect-src 'self'${GC ? ' https://*.goatcounter.com' : ''}; img-src 'self' data:${GC ? ' https://*.goatcounter.com' : ''}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${NAME}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og.png">
<meta name="theme-color" content="#123a5c">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${path === '/' && GSC ? `<meta name="google-site-verification" content="${esc(GSC)}">` : ''}
${path === '/' && BING ? `<meta name="msvalidate.01" content="${esc(BING)}">` : ''}
<link rel="stylesheet" href="/css/site.css">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>` : ''}
${app ? '<script type="module" src="/js/app.js"></script>' : ''}
<script src="/js/site.js" defer></script>
${GC ? `<script data-goatcounter="https://${GC}.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>` : ''}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap">
  <a class="brand" href="/" aria-label="${NAME} home"><svg aria-hidden="true" width="28" height="28" viewBox="0 0 32 32"><rect x="2" y="5" width="28" height="22" rx="2" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M16 5v22M2 16h28" stroke="currentColor" stroke-width="2"/></svg>${NAME}</a>
  <nav aria-label="Main"><ul>
    <li><a href="/"${path === '/' ? ' aria-current="page"' : ''}>Pickleball</a></li>
    <li><a href="/mixed-doubles-round-robin/"${path.startsWith('/mixed') ? ' aria-current="page"' : ''}>Mixed doubles</a></li>
    <li><a href="/padel-americano/"${path.startsWith('/padel') ? ' aria-current="page"' : ''}>Padel Americano</a></li>
    <li><a href="/charts/"${path.startsWith('/charts') ? ' aria-current="page"' : ''}>Printable charts</a></li>
  </ul></nav>
</div></header>
<main id="main" class="wrap">
${body}
</main>
<footer class="foot no-print"><div class="wrap">
  <p>${NAME} makes fair round-robin rotations for social pickleball, padel, tennis and badminton. Free, no account. Your names and scores stay in your browser.</p>
  <p><a href="/how-it-works/">How the rotation works</a> · <a href="/privacy/">Privacy</a> · <a href="/charts/">All printable charts</a></p>
</div></footer>
</body>
</html>
`;
}

// The generator form. `fmt` picks the default format, `scoring` the default ranking.
function generator({ fmt = 'rotating', scoring = 'wins', count = 8, courts = 2 } = {}) {
  const radio = (v, label) => `<label class="seg"><input type="radio" name="format" value="${v}"${v === fmt ? ' checked' : ''}><span>${label}</span></label>`;
  return `<form id="rr-form" class="gen no-print" data-format="${fmt}" novalidate>
  <fieldset class="segs"><legend>Format</legend>
    ${radio('rotating', 'Rotating partners')}${radio('mixed', 'Mixed doubles')}${radio('fixed', 'Fixed teams')}${radio('singles', 'Singles')}
  </fieldset>
  <div class="grid">
    <div class="field only-not-mixed"><label for="names" id="names-label">Player names, one per line or comma-separated</label>
      <textarea id="names" name="names" rows="6" autocomplete="off" spellcheck="false" placeholder="Optional. Leave empty to use numbers."></textarea></div>
    <div class="field only-not-mixed narrow"><label for="count" id="count-label">or number of players</label>
      <input id="count" name="count" type="number" inputmode="numeric" min="2" max="64" value="${count}"></div>
    <div class="field only-mixed"><label for="men">Men, one per line or comma-separated</label>
      <textarea id="men" name="men" rows="5" autocomplete="off" spellcheck="false" placeholder="Optional"></textarea>
      <label for="menCount" class="sub">or number of men</label><input id="menCount" name="menCount" type="number" inputmode="numeric" min="0" max="32" value="4"></div>
    <div class="field only-mixed"><label for="women">Women, one per line or comma-separated</label>
      <textarea id="women" name="women" rows="5" autocomplete="off" spellcheck="false" placeholder="Optional"></textarea>
      <label for="womenCount" class="sub">or number of women</label><input id="womenCount" name="womenCount" type="number" inputmode="numeric" min="0" max="32" value="4"></div>
  </div>
  <div class="row">
    <div class="field narrow"><label for="courts">Courts</label><input id="courts" name="courts" type="number" inputmode="numeric" min="1" max="16" value="${courts}"></div>
    <div class="field narrow"><label for="rounds">Rounds</label><input id="rounds" name="rounds" type="number" inputmode="numeric" min="1" max="60" value="7"></div>
    <div class="field narrow"><label for="minutes">Minutes a game</label><input id="minutes" name="minutes" type="number" inputmode="numeric" min="1" max="90" value="12"></div>
    <div class="field"><label for="scoring">Rank by</label><select id="scoring" name="scoring">
      <option value="wins"${scoring === 'wins' ? ' selected' : ''}>Win percentage</option>
      <option value="points"${scoring === 'points' ? ' selected' : ''}>Points per game</option>
      <option value="total">Total points (Americano)</option></select></div>
  </div>
  <p id="rr-hint" class="hint" aria-live="polite"></p>
  <p id="rr-msg" tabindex="-1" class="error" role="alert"></p>
  <button type="submit" class="go" disabled>Make the schedule</button>
  <noscript><p class="error">The generator needs JavaScript. The <a href="/charts/">printable charts</a> work without it.</p></noscript>
</form>
<section id="rr-out" class="out" hidden></section>`;
}

function add(path, page) {
  pages.push(path);
  const dir = 'public' + path;
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + 'index.html', based(layout({ path, ...page })));
}

const chartSizes = [];
for (let n = 4; n <= 16; n++) {
  const max = Math.floor(n / 4);
  for (const c of new Set([max, max - 1])) if (c >= 1) chartSizes.push([n, c]);
}
const chartPath = (n, c) => `/charts/${n}-players-${c}-court${c > 1 ? 's' : ''}/`;
const chartLinks = sizes => `<ul class="chips">${sizes.map(([n, c]) => `<li><a href="${chartPath(n, c)}">${n} players, ${c} court${c > 1 ? 's' : ''}</a></li>`).join('')}</ul>`;

const faqLd = qa => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = qa => `<section class="prose faq no-print"><h2>Questions organisers ask</h2>${qa.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</section>`;
const appLd = (path, name) => ({ '@context': 'https://schema.org', '@type': 'WebApplication', name, url: SITE + path, applicationCategory: 'SportsApplication', operatingSystem: 'Any (web browser)', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } });

// ---- Home: pickleball round robin generator
const homeQa = [
  ['How many rounds should a pickleball round robin have?', 'Enough for everyone to partner everyone once is the classic target: 7 rounds for 8 players on 2 courts, 11 rounds for 12 players on 3 courts. Most club nights stop at 6 to 9 rounds of 10 to 15 minutes each. The generator shows the full number and an estimated time as you type.'],
  ['What happens with an odd number of players?', 'Players take turns sitting out. The generator gives everyone the same number of sit-outs (at most one apart) and avoids anyone sitting out two rounds in a row whenever the numbers allow it.'],
  ['Do I need an account or an app?', 'No. The schedule is made in your browser. Names and scores are saved in this browser only, so you can refresh or come back later on the same device. Nothing is uploaded.'],
  ['How are players ranked in a rotating-partner round robin?', 'Each player gets credit for every game their side wins. The table ranks by win percentage, then point difference per game, so a player who sat out once is not penalised for playing one game fewer.'],
  ['Can I print it?', 'Yes. Print gives a clean sheet with every round, court and empty score boxes. For common sizes there are ready-made printable charts that need no setup.'],
];
add('/', {
  title: 'Free Pickleball Round Robin Generator | FairCourts',
  desc: 'Make a printable pickleball round robin for up to 64 players. Rotate partners, share sit-outs and track scores for doubles, fixed teams or singles.',
  app: true,
  jsonld: [appLd('/', 'Pickleball Round Robin Generator'), faqLd(homeQa)],
  body: `<div class="lead"><h1>Pickleball round robin generator</h1>
<p>Type your players and courts. You get a rotation where people play with as many different partners as possible, sit-outs are shared evenly, and you can see exactly how fair it is before the first serve.</p></div>
${generator()}
<section class="prose no-print"><h2>Ready-made printable charts</h2><p>No time to type names? Print a numbered chart, hand out numbers, play.</p>${chartLinks(chartSizes.filter(([n, c]) => c === Math.floor(n / 4)))}<p><a href="/charts/">All charts, including fewer courts →</a></p></section>
<section class="prose no-print"><h2>How to run the session</h2>
<ol><li>Give each player a number or type their names. Set how many courts you have.</li>
<li>Keep the suggested number of rounds or lower it to fit your court time. The estimate updates as you type.</li>
<li>Print the schedule or keep it open on your phone. Call out each round; players go to the court shown.</li>
<li>Enter scores as games finish. The standings update straight away.</li></ol>
<p>Four formats are covered: <strong>rotating partners</strong> (the usual social mixer), <strong>mixed doubles</strong> (every team has one man and one woman), <strong>fixed teams</strong> (pairs stay together and meet every other pair) and <strong>singles</strong>. The same page works for tennis, badminton, table tennis and padel.</p></section>
${faqHtml(homeQa)}`,
});

// ---- Mixed doubles
const mixedQa = [
  ['How does a mixed doubles round robin rotate?', 'Each round, every court has two teams of one man and one woman. Partners change every round so each man plays with as many different women as possible, and the other way round.'],
  ['What if there are more men than women?', 'The extra players share the sit-outs evenly within their group. With 6 men and 4 women on 2 courts, all 4 women play every round and the men take turns sitting out.'],
];
add('/mixed-doubles-round-robin/', {
  title: 'Mixed Doubles Round Robin Generator – rotating partners',
  desc: 'Print a mixed doubles rotation for pickleball, tennis or badminton. Pair one man with one woman and share sit-outs within each group.',
  app: true,
  jsonld: [appLd('/mixed-doubles-round-robin/', 'Mixed Doubles Round Robin Generator'), faqLd(mixedQa)],
  body: `<div class="lead"><h1>Mixed doubles round robin generator</h1>
<p>List the men and the women (or just enter how many). Every team is mixed, partners rotate each round, and the sit-outs are shared fairly inside each group.</p></div>
${generator({ fmt: 'mixed', count: 8, courts: 2 })}
${faqHtml(mixedQa)}`,
});

// ---- Padel Americano
const padelQa = [
  ['What is a padel Americano?', 'A social format where partners change every round and each player collects the points their team wins. Matches are usually a fixed number of points (often 16, 24 or 32) or a fixed time. The player with the most points at the end wins.'],
  ['How is Americano scored here?', 'Enter each team’s points. The default compares points per game to account for sit-outs. Choose “Total points (Americano)” to add up all points instead. Playing more games can then give a player an advantage.'],
  ['What about Mexicano?', 'Mexicano pairs players each round based on the current standings, so it needs scores before the next round is drawn. It is not supported yet; this page makes a fixed Americano schedule in advance.'],
];
add('/padel-americano/', {
  title: 'Padel Americano Generator – fair rotation and points table',
  desc: 'Print a padel Americano rotation, share sit-outs and track standings by points per game or total points. Free, no account needed.',
  app: true,
  jsonld: [appLd('/padel-americano/', 'Padel Americano Generator'), faqLd(padelQa)],
  body: `<div class="lead"><h1>Padel Americano generator</h1>
<p>Rotating partners, every player against as many different opponents as possible, and a points table that is fair to whoever sat out.</p></div>
${generator({ scoring: 'points', count: 8, courts: 2 })}
${faqHtml(padelQa)}`,
});

// ---- Chart pages (pre-computed, readable without JavaScript)
function chartTable(n, c) {
  const R = Math.min(fullRounds({ n, courts: c, format: 'rotating' }), 15);
  const s = generate({ n, courts: c, rounds: R, seed: 20261213, attempts: 200, work: Infinity }); // build time: no phone, no cap
  const st = stats(s, n);
  const p = i => `<b>${i + 1}</b>`;
  let rows = '';
  s.rounds.forEach((rd, r) => {
    rows += `<tr><th scope="row">${r + 1}</th>${rd.courts.map((ct, i) => `<td data-label="Court ${i + 1}">${p(ct[0])} &amp; ${p(ct[1])} <span class="vs">vs</span> ${p(ct[2])} &amp; ${p(ct[3])}<span class="box" aria-hidden="true"></span><span class="box" aria-hidden="true"></span></td>`).join('')}${n > c * 4 ? `<td class="sitcol" data-label="Sit out">${rd.sit.map(i => i + 1).join(', ')}</td>` : ''}</tr>`;
  });
  return { R, st, html: `<div class="table-wrap" tabindex="0" role="region" aria-label="Round robin schedule"><table class="chart"><caption>${n} players, ${c} court${c > 1 ? 's' : ''}, ${R} rounds. Numbers are players.</caption>
  <thead><tr><th scope="col">Round</th>${Array.from({ length: c }, (_, i) => `<th scope="col">Court ${i + 1}</th>`).join('')}${n > c * 4 ? '<th scope="col">Sit out</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>` };
}
const chartIndex = [];
for (const [n, c] of chartSizes) {
  const { R, st, html } = chartTable(n, c);
  const sit = n - c * 4;
  const full = fullRounds({ n, courts: c, format: 'rotating' });
  chartIndex.push({ n, c, R, st, sit });
  const pairs = n * (n - 1) / 2;
  const fact = st.maxPartner <= 1
    ? `No one partners the same person twice: each player has ${Math.min(...st.distinctPartners)}${Math.min(...st.distinctPartners) !== Math.max(...st.distinctPartners) ? `–${Math.max(...st.distinctPartners)}` : ''} different partners.`
    : `${st.repeatPartners} repeat partnership${st.repeatPartners > 1 ? 's' : ''} in total. ${R * c * 2 < pairs ? 'Some repeats are the price of keeping sit-outs from falling back-to-back with this few courts.' : `There are ${pairs} possible pairs but ${R * c * 2} partner slots, so some repeats cannot be avoided.`}`;
  const others = chartSizes.filter(([m, d]) => (m === n && d !== c) || (d === c && Math.abs(m - n) === 1));
  add(chartPath(n, c), {
    title: `${n}-Player Pickleball Round Robin, ${c} Court${c > 1 ? 's' : ''} (Printable)`,
    desc: `Printable ${n}-player, ${c}-court round robin with rotating partners: ${R} rounds, ${st.gamesMin === st.gamesMax ? st.gamesMin : `${st.gamesMin}-${st.gamesMax}`} games each${sit ? `, ${sit} sitting out per round, shared evenly` : ', nobody sits out'}. Free, no sign-up.`,
    body: `<div class="lead"><h1>${n} players, ${c} court${c > 1 ? 's' : ''}: round robin chart</h1>
<p>Give each player a number from 1 to ${n}. Each round, go to the court shown. ${sit ? `${sit} player${sit > 1 ? 's sit' : ' sits'} out each round; sit-outs are shared evenly.` : 'Everyone plays every round.'}</p></div>
<dl class="facts"><div><dt>Rounds</dt><dd>${R}</dd></div><div><dt>Games each</dt><dd>${st.gamesMin === st.gamesMax ? st.gamesMin : `${st.gamesMin}–${st.gamesMax}`}</dd></div><div><dt>Repeat partners</dt><dd>${st.repeatPartners || 'none'}</dd></div><div><dt>Most games vs. one opponent</dt><dd>${st.maxOpp}</dd></div>${sit ? `<div><dt>Back-to-back sit-outs</dt><dd>${st.maxSitRun > 1 ? 'some' : 'none'}</dd></div>` : ''}<div><dt>Time at 12 min a game</dt><dd>≈ ${Math.round(R * 12 / 5) * 5} min</dd></div></dl>
${html}
<p class="actions no-print"><button type="button" data-print>Print this chart</button> <a class="button" href="/?players=${n}&amp;courts=${c}">Use names and scores instead</a></p>
<section class="prose no-print"><h2>About this rotation</h2><p>${fact} ${full > R ? `A complete rotation would take ${full} rounds; this chart stops at ${R}, which is longer than most sessions. Stop whenever court time runs out.` : `${R} rounds is the full rotation. Stop early if court time runs out; the first rounds are already well mixed.`}</p>
<p>Scores: write the points in the boxes after each match. To get standings automatically, use the <a href="/?players=${n}&amp;courts=${c}">generator</a> with the same numbers.</p>
${others.length ? `<h2>Nearby sizes</h2>${chartLinks(others)}` : ''}</section>`,
  });
}

add('/charts/', {
  title: 'Printable Pickleball Round Robin Charts – 4 to 16 players',
  desc: 'Print pickleball round robin charts for 4 to 16 players on 1 to 4 courts. See each round, partner rotation and sit-outs before printing.',
  body: `<div class="lead"><h1>Printable round robin charts</h1><p>Numbered rotations for rotating-partner doubles. Pick your player count and courts, print, hand out numbers.</p></div>
<div class="table-wrap" tabindex="0" role="region" aria-label="Round robin schedule"><table class="st"><thead><tr><th scope="col">Chart</th><th scope="col">Rounds</th><th scope="col">Games each</th><th scope="col">Sit out per round</th><th scope="col">Repeat partners</th></tr></thead><tbody>
${chartIndex.map(x => `<tr><th scope="row"><a href="${chartPath(x.n, x.c)}">${x.n} players, ${x.c} court${x.c > 1 ? 's' : ''}</a></th><td>${x.R}</td><td>${x.st.gamesMin === x.st.gamesMax ? x.st.gamesMin : `${x.st.gamesMin}–${x.st.gamesMax}`}</td><td>${x.sit}</td><td>${x.st.repeatPartners || 'none'}</td></tr>`).join('')}
</tbody></table></div>
<section class="prose no-print"><p>Need more than 16 players, mixed doubles, fixed teams or real names? Use the <a href="/">generator</a>; it handles up to 64 entries.</p></section>`,
});

add('/how-it-works/', {
  title: 'How FairCourts builds a fair round robin rotation',
  desc: 'See how FairCourts shares sit-outs and reduces repeat partners and opponents. Learn how to read the fairness numbers on your schedule.',
  body: `<article class="prose"><h1>How the rotation is built</h1>
<p>A social round robin has three fairness goals that pull against each other: everyone should sit out about as often, partners should change, and you should not face the same opponents every round. ${NAME} handles them in this order.</p>
<h2>1. Sit-outs first</h2><p>Each round, the players who have sat out the fewest times sit out next. Among them, anyone who sat out the previous round is skipped if possible, then the choice is random. Sit-out counts differ by at most one within a group. Mixed doubles balances men and women separately, so players in the larger group may sit out more often.</p>
<h2>2. Partners and opponents</h2><p>Every pairing has a cost. Partnering someone again costs ten times more than facing someone again, and each extra repeat costs more than the last one (the cost grows with the square of the count). Starting from a random line-up, the program swaps two players inside a round whenever that lowers the total cost, until no swap helps or the search reaches its work limit. It keeps the best result it found.</p>
<h2>3. Show the result</h2><p>Every schedule lists its own numbers: repeat partners, the most times two people face each other, games per player and sit-outs. On the <a href="/charts/8-players-2-courts/">8-player chart</a>, everyone partners everyone exactly once in 7 rounds on 2 courts. Other draws may have repeats.</p>
<h2>Limits</h2><ul><li>The search is fast and very good, not a proof of the best possible schedule. Opponent balance in particular can sometimes be improved by one.</li><li>Skill levels are not used. For a balanced competitive event, seed players into fixed teams.</li><li>Mexicano (pairing by live standings) is not supported yet.</li></ul>
<p>The scheduling code runs in your browser and is a single small JavaScript file: <a href="/js/scheduler.js">scheduler.js</a>.</p></article>`,
});

add('/privacy/', {
  title: 'Privacy – FairCourts',
  desc: 'FairCourts keeps names and scores in your browser. No accounts, no cookies, no uploads.',
  body: `<article class="prose"><h1>Privacy</h1>
<p>Updated 13 December 2026.</p>
<ul><li>Names, settings and scores you type stay in your browser (localStorage). They are never sent to us or anyone else. Use <em>Clear</em> on each generator page to delete its saved schedule. If storage is blocked, print or copy before leaving.</li>
<li>No accounts, no cookies, no advertising trackers.</li>
${GC ? '<li>We count page views and button use (for example "schedule made") with GoatCounter, which does not use cookies and does not record what you type.</li>' : '<li>No analytics are active at the moment.</li>'}
<li>The site is served by GitHub Pages, which processes standard request data (such as IP address) to deliver pages.</li></ul></article>`,
});

// ---- 404, sitemap, robots
// Orchestrator: add a product only once it is live (mount = deploy/stage.py SITES value).
const LIVE = [['stickplan', 'StickPlan', 'cut list optimizer for lumber'], ['foldslip', 'Foldslip', 'Secret Santa name draw'], ['stitchsum', 'Stitchsum', 'knitting and crochet calculators'], ['golf-pairings', 'Tee Ledger', 'golf trip pairings'], ['fabtemplates', 'FabTemplates', 'tube coping templates'], ['board-and-batten', 'BattenPlan', 'board and batten layout'], ['cribbage-board', 'CribJig', 'cribbage board drilling template'], ['gallery-wall', 'Nailmark', 'gallery wall nail positions'], ['shift-calendar', 'ShiftWall', 'rotating shift calendar']];
const LIVE_MOUNTS = LIVE.map(([m]) => m);
// GitHub Pages serves this root 404 for every missing path on the host, so it lists every product.
const others = BASE ? '' : `<h2>Other free tools on this site</h2><ul>${LIVE.map(([m, n, d]) => `<li><a href="/${m}/">${n}</a> – ${d}</li>`).join('')}</ul>`;
writeFileSync('public/404.html', based(layout({ path: '/404', title: 'Page not found – FairCourts', desc: 'This page does not exist.', body: `<div class="lead"><h1>Page not found</h1><p>Try the <a href="/">round robin generator</a> or the <a href="/charts/">printable charts</a>.</p>${others}</div>` }).replace(/<link rel="canonical"[^>]*>\n/, '<meta name="robots" content="noindex">\n')));
writeFileSync('public/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(p => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
// Crawlers read robots.txt only at the host root, so it also points at a sitemap index of every live product.
const sitemaps = [`${SITE}/sitemap.xml`, ...(BASE ? [] : LIVE_MOUNTS.map(m => `${SITE}/${m}/sitemap.xml`))];
writeFileSync('public/sitemap-index.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemaps.map(u => `  <sitemap><loc>${u}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`);
writeFileSync('public/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\nSitemap: ${SITE}/sitemap-index.xml\n`);
console.log(`Built ${pages.length} pages for ${SITE}${GC ? ' with GoatCounter' : ''}`);
