/** Skin predeterminada de osu!droid (assets del cliente, Apache-2.0): se usa cuando no se carga ninguna. */
export async function defaultSkinBytes(): Promise<Uint8Array | null> {
  try {
    const response = await fetch(new URL('default-skin.osk', location.href));
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
  } catch { return null; }
}
