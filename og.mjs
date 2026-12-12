// Renders public/og.png (1200x630) from inline HTML with local Chrome. Run: node og.mjs
import { chromium } from 'playwright';
const html = `<body style="margin:0;width:1200px;height:630px;background:#123a5c;color:#fff;font-family:Segoe UI,system-ui,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 90px;box-sizing:border-box;border-bottom:14px solid #d7f25c">
<div style="font-size:34px;font-weight:700;letter-spacing:-.5px;opacity:.9">FairCourts</div>
<div style="font-size:84px;font-weight:800;line-height:1.02;letter-spacing:-2.5px;margin:18px 0 28px">Fair round robin<br>for social pickleball</div>
<div style="font-size:32px;color:#c9d7e3">Rotating partners · even sit-outs · printable · free</div></body>`;
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html);
await p.screenshot({ path: 'public/og.png' });
await b.close();
