/** Aviso de versión nueva en la app de Android (la web siempre está al día). */
const LATEST = 'https://api.github.com/repos/Shenac10/Droid-Render/releases/latest';

/** true si `tag` (p. ej. `v0.62.0`) es posterior a `current`. */
export function isNewer(tag: string, current: string): boolean {
  const parts = (v: string): number[] => v.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const a = parts(tag), b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

export async function checkForUpdate(current: string): Promise<void> {
  if (!('AndroidSaver' in window)) return;
  try {
    const response = await fetch(LATEST, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return;
    const release = (await response.json()) as { tag_name: string; html_url: string; assets: { name: string; browser_download_url: string }[] };
    if (!isNewer(release.tag_name, current)) return;
    const dialog = document.getElementById('update') as HTMLDialogElement;
    document.getElementById('updateVersion')!.textContent = release.tag_name;
    (document.getElementById('updateLink') as HTMLAnchorElement).href =
      release.assets.find((a) => a.name.endsWith('.apk'))?.browser_download_url ?? release.html_url;
    for (const id of ['updateLink', 'updateLater']) document.getElementById(id)!.addEventListener('click', () => dialog.close());
    dialog.showModal();
  } catch { /* sin conexión: no se avisa */ }
}
