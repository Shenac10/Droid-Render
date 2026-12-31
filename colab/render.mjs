// Render de un replay con la interfaz web ya compilada (dist/) en Chrome headless.
// Uso: node colab/render.mjs --beatmap mapa.osz --replay r.edr [--skin s.osk] [--fps 60] [--res 0] [--blur 1] [--seconds 10] [--out videos] [--lang es|en]
import { mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const { values: a } = parseArgs({ options: {
  beatmap: { type: 'string' }, replay: { type: 'string' }, skin: { type: 'string' },
  fps: { type: 'string', default: '60' }, res: { type: 'string', default: '0' }, // 0 = 1080p, 1 = 720p
  blur: { type: 'string', default: '1' }, seconds: { type: 'string' }, lang: { type: 'string', default: 'es' }, out: { type: 'string', default: 'videos' },
} });
if (!a.beatmap) throw new Error('Falta --beatmap');

const server = await preview({ preview: { port: 4173, host: '127.0.0.1' } });
const url = `${server.resolvedUrls.local[0]}?lang=${a.lang}` + (a.seconds ? `&exportSeconds=${a.seconds}` : '');
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: process.env.BROWSER_CHANNEL ?? 'chrome' }),
  headless: true,
  args: ['--no-sandbox', '--use-angle=vulkan', '--enable-features=Vulkan', '--disable-vulkan-surface', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ acceptDownloads: true });
  page.on('pageerror', (e) => console.error('Error de página:', e.message));
  // El navegador puede bloquear la API por CORS: la petición se hace desde Node.
  await page.route(/^https:\/\/(odp\.mysterken\.com|(new\.)?osudroid\.moe|flagcdn\.com)\//, async (route) => {
    try {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
    } catch { await route.abort(); }
  });
  await page.goto(url);

  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'desconocido';
  });
  console.log('GPU de WebGL:', gpu);
  if (!/nvidia|tesla/i.test(gpu)) console.warn('AVISO: no se está usando la GPU NVIDIA.');

  const status = page.locator('#status');
  await status.filter({ hasText: /Mapa demo|Demo map/ }).waitFor({ timeout: 60_000 });
  const load = async (id, file) => {
    const before = await status.textContent();
    await page.setInputFiles(id, resolve(file));
    await page.waitForFunction((b) => document.querySelector('#status').textContent !== b, before, { timeout: 180_000 });
    const text = await status.textContent();
    console.log(text);
    if (/^(No se pudo|Could not)/.test(text)) throw new Error(text);
  };
  if (a.skin) await load('#skin', a.skin);
  await load('#beatmap', a.beatmap);
  if (a.replay) await load('#replay', a.replay);

  await page.$eval('#exportMenu', (e) => { e.open = true; }); // cerrado, sus campos no se pueden rellenar
  await page.fill('#exportFps', a.fps);
  await page.selectOption('#exportRes', a.res);
  await page.selectOption('#exportBlur', a.blur);

  const download = page.waitForEvent('download', { timeout: 0 });
  const failed = status.filter({ hasText: /No se pudo exportar|Exportación cancelada|Could not export|Export cancelled/ }).waitFor({ timeout: 0 })
    .then(async () => { throw new Error(await status.textContent()); });
  const timer = setInterval(async () => console.log(await status.textContent().catch(() => '')), 10_000);
  await page.click('#export');
  const file = await Promise.race([download, failed]);
  clearInterval(timer);
  mkdirSync(a.out, { recursive: true });
  const target = join(a.out, file.suggestedFilename());
  await file.saveAs(target);
  console.log(await status.textContent());
  console.log('Vídeo guardado en', target);
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
process.exit(0);
