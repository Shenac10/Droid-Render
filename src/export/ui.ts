/** Controles de exportación de la interfaz web: fps, resolución, progreso, cancelar y descarga del MP4. */
import type { SceneSources } from '../offline';
import { downloadBlob, exportVideo, FPS_PRESETS, MAX_FPS, MIN_FPS, parseFps, RESOLUTIONS } from './videoExport';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Falta #${id}`);
  return el as T;
};

export function setupExportUi(opts: { getSources: () => SceneSources | null; status: HTMLElement; beforeStart: () => void; afterEnd?: () => void }): void {
  const fpsInput = $<HTMLInputElement>('exportFps');
  const resSelect = $<HTMLSelectElement>('exportRes');
  const blurSelect = $<HTMLSelectElement>('exportBlur');
  const button = $<HTMLButtonElement>('export');
  const cancel = $<HTMLButtonElement>('exportCancel');
  const progress = $<HTMLProgressElement>('exportProgress');
  const link = $<HTMLAnchorElement>('exportLink');
  const presets = $<HTMLDataListElement>('fpsPresets');

  fpsInput.min = String(MIN_FPS); fpsInput.max = String(MAX_FPS);
  for (const f of FPS_PRESETS) { const o = document.createElement('option'); o.value = String(f); presets.appendChild(o); }
  RESOLUTIONS.forEach((r, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = r.label; resSelect.appendChild(o); });

  let controller: AbortController | null = null;
  let lastUrl: string | null = null;
  const setBusy = (busy: boolean): void => {
    button.disabled = busy; fpsInput.disabled = busy; resSelect.disabled = busy; blurSelect.disabled = busy;
    cancel.hidden = !busy; progress.hidden = !busy;
  };

  button.addEventListener('click', async () => {
    const sources = opts.getSources();
    if (!sources) { opts.status.textContent = 'Carga un beatmap (.osz/.osu) y, si quieres, un replay y una skin antes de exportar.'; return; }
    const { fps, error } = parseFps(fpsInput.value);
    if (error) { opts.status.textContent = error; fpsInput.focus(); return; }
    const resolution = RESOLUTIONS[Number(resSelect.value)] ?? RESOLUTIONS[0]!;
    // ?exportSeconds=N limita la exportación a los primeros N segundos (depuración / vista previa).
    const seconds = Number(new URLSearchParams(location.search).get('exportSeconds'));
    opts.beforeStart();
    controller = new AbortController();
    setBusy(true); progress.value = 0;
    if (lastUrl) { URL.revokeObjectURL(lastUrl); lastUrl = null; link.hidden = true; }
    try {
      const res = await exportVideo({
        sources, fps, resolution, blurSamples: Number(blurSelect.value), signal: controller.signal, maxSeconds: Number.isFinite(seconds) && seconds > 0 ? seconds : undefined,
        onProgress: (p) => { progress.value = p.overall; opts.status.textContent = `Exportando · ${p.message} · ${Math.round(p.overall * 100)} %`; },
      });
      lastUrl = downloadBlob(res.blob, res.filename);
      link.href = lastUrl; link.download = res.filename; link.hidden = false;
      link.textContent = `Descargar de nuevo (${(res.blob.size / 1048576).toFixed(1)} MB)`;
      const notes = res.audio.notes.length ? ` · ${res.audio.notes.join(' · ')}` : '';
      opts.status.textContent = `Listo: ${res.filename} · ${res.info.frameCount} fotogramas a ${fps} fps · ${res.videoCodec}${res.audioCodec ? `+${res.audioCodec}` : ' sin audio'} · ${res.seconds.toFixed(0)} s${notes}`;
    } catch (e) {
      opts.status.textContent = e instanceof DOMException && e.name === 'AbortError'
        ? 'Exportación cancelada.'
        : `No se pudo exportar: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      controller = null; setBusy(false); opts.afterEnd?.();
    }
  });
  cancel.addEventListener('click', () => controller?.abort());
}
