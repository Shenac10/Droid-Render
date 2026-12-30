/** Iconos de mods del estilo cpol (del proyecto DroidCard). */
import { Texture } from 'pixi.js';

const files = import.meta.glob('../assets/mods/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const textures = new Map<string, Texture>();

export async function loadModIcons(): Promise<void> {
  await Promise.all(Object.entries(files).map(async ([path, url]) => {
    const acronym = path.slice(path.lastIndexOf('/') + 1, -4);
    try {
      textures.set(acronym, Texture.from(await createImageBitmap(await (await fetch(url)).blob())));
    } catch { /* sin icono: se escribe el acrónimo */ }
  }));
}

export const modIcon = (acronym: string): Texture | undefined => textures.get(acronym);
/** Ancho / alto de los iconos. */
export const MOD_ASPECT = 201 / 142;
