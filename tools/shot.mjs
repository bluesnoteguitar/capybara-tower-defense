// 無頭截圖工具：node tools/shot.mjs "<query>" out.png [--mobile]
import { chromium } from 'playwright';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const mobile = args.includes('--mobile');
const pos = args.filter(a => a !== '--mobile');

if (pos.length < 2) {
  console.error('用法: node tools/shot.mjs "<query>" out.png [--mobile]');
  process.exit(1);
}

const [rawQuery, outFile] = pos;
const query = rawQuery.replace(/^\?/, '');
const htmlUrl = pathToFileURL(path.resolve('dist/index.html')).href + (query ? `?${query}` : '');

const viewport = mobile ? { width: 405, height: 760 } : { width: 1280, height: 720 };
const deviceScaleFactor = mobile ? 2 : 1;

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});

try {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor,
    hasTouch: mobile,
    isMobile: mobile,
  });
  const page = await context.newPage();
  page.on('pageerror', err => console.error('[pageerror]', err.message));
  await page.goto(htmlUrl, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.resolve(outFile) });
  console.log(`已儲存截圖：${outFile} (${viewport.width}x${viewport.height}, DPR=${deviceScaleFactor})`);
} finally {
  await browser.close();
}
