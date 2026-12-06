// Full-page screenshots of an exported prototype at desktop (1440) and mobile (430).
// Usage: node shots.cjs prototypes/<name>.html <outDir>
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [file, outDir = '.'] = process.argv.slice(2);
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
  const b = await chromium.launch(proxy ? { proxy } : {});
  const stem = path.basename(file, '.html');
  for (const [w, tag] of [[1440, 'desktop'], [430, 'mobile']]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 1000 }, deviceScaleFactor: 2 })).newPage();
    await p.goto('file://' + path.resolve(file), { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {});
    await p.waitForTimeout(2500);
    const out = path.join(outDir, `${stem}-${tag}.png`);
    await p.screenshot({ path: out, fullPage: true });
    console.log(out, await p.evaluate(() => document.body.scrollHeight) + 'px');
  }
  await b.close();
})();
