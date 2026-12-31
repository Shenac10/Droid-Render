// Render de un replay con la interfaz web ya compilada (dist/) en Chrome headless.
// Lo usan los notebooks de Colab y Kaggle.
// Uso: node colab/render_opciones.mjs --beatmap mapa.osz --replay r.edr [--skin s.osk] [--fps 60] [--res 0] [--blur 1] [--seconds 10] [--out videos]
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { spawn, spawnSync } from 'node:child_process';
import { WebSocketServer } from 'ws';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const { values: a } = parseArgs({ options: {
  beatmap: { type: 'string' }, replay: { type: 'string' }, skin: { type: 'string' },
  fps: { type: 'string', default: '60' }, res: { type: 'string', default: '0' }, // 0 = 1080p, 1 = 720p
  blur: { type: 'string', default: '1' }, options: { type: 'string' }, preview: { type: 'string' }, at: { type: 'string', default: '30' }, list: { type: 'string' }, danser: { type: 'boolean' }, seconds: { type: 'string' }, lang: { type: 'string', default: 'es' }, out: { type: 'string', default: 'videos' },
} });
if (!a.list && !a.beatmap) throw new Error('Falta --beatmap');

// Exportación como danser: fotogramas crudos a ffmpeg; NVENC si la GPU lo permite, si no x264 (ajustes de danser).
const nvenc = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=256x256:d=0.1', '-c:v', 'h264_nvenc', '-f', 'null', '-']).status === 0;
let ffmpeg, finished, ffmpegLog = '';
const tmpAudio = '/tmp/droid-audio.f32', tmpVideo = '/tmp/droid-video.mp4';
const sink = new WebSocketServer({ host: '127.0.0.1', port: 4174, maxPayload: 64e6 });
sink.on('connection', (socket) => {
  let command = null;
  socket.on('message', async (data, isBinary) => {
    if (command === null) { command = data.toString(); return; }
    const req = { url: '/' + command }, body = Buffer.from(data);
    command = null;
  try {
    if (req.url === '/audio') writeFileSync(tmpAudio, body);
    if (req.url === '/start') {
      const m = JSON.parse(body.toString());
      const pix = { RGBA: 'rgba', RGBX: 'rgb0', BGRA: 'bgra', BGRX: 'bgr0' }[m.format];
      if (!pix) throw new Error(`formato de fotograma no admitido: ${m.format}`);
      const video = nvenc ? ['-c:v', 'h264_nvenc', '-preset', 'p7', '-rc', 'vbr', '-cq', '22', '-b:v', '0', '-profile:v', 'high']
        : ['-c:v', 'libx264', '-preset', 'faster', '-crf', '14', '-profile:v', 'high'];
      console.log('Codificador:', nvenc ? 'h264_nvenc (GPU)' : 'libx264 (CPU)');
      ffmpeg = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', pix, '-s', `${m.width}x${m.height}`, '-r', String(m.fps), '-i', '-',
        '-f', 'f32le', '-ar', String(m.sampleRate), '-ac', String(m.channels), '-i', tmpAudio,
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', ...video,
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
        '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', tmpVideo], { stdio: ['pipe', 'ignore', 'pipe'] });
      ffmpeg.stderr.on('data', (d) => { ffmpegLog += d; });
      ffmpeg.stdin.on('error', () => {});
      finished = new Promise((ok) => ffmpeg.on('close', ok));
    }
    if (req.url === '/frame') {
      if (ffmpeg.exitCode !== null) throw new Error(ffmpegLog);
      if (!ffmpeg.stdin.write(body)) await Promise.race([new Promise((ok) => ffmpeg.stdin.once('drain', ok)), finished]);
    }
    if (req.url === '/end') {
      ffmpeg.stdin.end();
      if (await finished) throw new Error(ffmpegLog);
    }
    socket.send('ok');
  } catch (e) {
    socket.send(String(e.message));
  }
  });
});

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
  if (a.danser) await page.addInitScript(() => { globalThis.__droidSink = 'ws://127.0.0.1:4174'; });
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
  if (a.list) {
    const controls = await page.$$eval('[data-option]', (els) => els.map((e) => ({
      key: e.dataset.option,
      label: [...e.closest('label').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').trim(),
      type: e.type, value: e.type === 'checkbox' ? e.checked : e.value, min: e.min, max: e.max, step: e.step,
      choices: e.options ? [...e.options].map((o) => [o.textContent, o.value]) : null,
    })));
    writeFileSync(a.list, JSON.stringify(controls));
    await browser.close();
    process.exit(0);
  }
  if (a.options) {
    await page.evaluate((chosen) => {
      for (const [key, value] of Object.entries(chosen)) {
        const e = document.querySelector(`[data-option="${key}"]`);
        if (!e) continue;
        if (e.type === 'checkbox') e.checked = value; else e.value = String(value);
        e.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }, JSON.parse(readFileSync(a.options, 'utf8')));
    const chosen = JSON.parse(readFileSync(a.options, 'utf8'));
    const saved = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-option]')]
      .map((e) => [e.dataset.option, e.type === 'checkbox' ? e.checked : e.value])));
    const bad = Object.keys(chosen).filter((k) => k in saved && String(saved[k]) !== String(chosen[k]) && Number(saved[k]) !== Number(chosen[k]));
    console.log(bad.length ? `AVISO: la página ajustó estas opciones: ${bad.join(', ')}` : `Opciones aplicadas: ${Object.keys(chosen).length}`);
  }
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

  if (a.preview) {
    await page.$eval('#seek', (e, p) => { e.value = String(Number(p) * 10); e.dispatchEvent(new Event('input', { bubbles: true })); }, a.at);
    await page.waitForTimeout(1500);
    await page.locator('#stage canvas').first().screenshot({ path: a.preview, timeout: 90_000 });
    await browser.close();
    process.exit(0);
  }

  await page.$eval('#exportMenu', (e) => { e.open = true; });
  await page.fill('#exportFps', a.fps);
  await page.selectOption('#exportRes', a.res);
  await page.selectOption('#exportBlur', a.blur);

  const download = page.waitForEvent('download', { timeout: 0 });
  const failed = status.filter({ hasText: /No se pudo exportar|Exportación cancelada|Could not export|Export cancelled/ }).waitFor({ timeout: 0 })
    .then(async () => { throw new Error(await status.textContent()); });
  const timer = setInterval(async () => console.log(await status.textContent().catch(() => '')), 1_000);
  await page.click('#export');
  const file = await Promise.race([download, failed]);
  clearInterval(timer);
  mkdirSync(a.out, { recursive: true });
  const target = join(a.out, file.suggestedFilename());
  if (a.danser) copyFileSync(tmpVideo, target); else await file.saveAs(target);
  console.log(await status.textContent());
  console.log('Vídeo guardado en', target);
} finally {
  await browser.close();
  sink.close();
  await new Promise((r) => server.httpServer.close(r));
}
process.exit(0);
