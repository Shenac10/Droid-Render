/** Comodidades de la interfaz: nombres de archivo, arrastrar y soltar, menús, buscador de opciones y teclado. */
const INPUT_BY_EXTENSION: Record<string, string> = { osz: 'beatmap', osu: 'beatmap', edr: 'replay', odr: 'replay', osk: 'skin', zip: 'skin' };

export function setupUi(): void {
  const app = document.getElementById('app')!;

  for (const input of app.querySelectorAll<HTMLInputElement>('.file input')) {
    const label = input.previousElementSibling as HTMLElement;
    input.addEventListener('change', () => {
      const name = input.files?.[0]?.name;
      label.textContent = name ?? label.dataset.empty!;
      input.parentElement!.classList.toggle('ready', !!name);
    });
  }

  app.addEventListener('dragover', (e) => { e.preventDefault(); app.classList.add('dragging'); });
  app.addEventListener('dragleave', (e) => { if (!app.contains(e.relatedTarget as Node | null)) app.classList.remove('dragging'); });
  app.addEventListener('drop', (e) => {
    e.preventDefault();
    app.classList.remove('dragging');
    for (const file of e.dataTransfer?.files ?? []) {
      const id = INPUT_BY_EXTENSION[file.name.split('.').pop()!.toLowerCase()];
      if (!id) continue;
      const input = document.getElementById(id) as HTMLInputElement;
      const data = new DataTransfer();
      data.items.add(file);
      input.files = data.files;
      input.dispatchEvent(new Event('change'));
    }
  });

  // Un solo menú abierto; Escape lo cierra.
  const menus = [...app.querySelectorAll<HTMLDetailsElement>('details.menu')];
  for (const menu of menus) {
    menu.addEventListener('toggle', () => { if (menu.open) for (const other of menus) if (other !== menu) other.open = false; });
  }
  document.addEventListener('pointerdown', (e) => {
    for (const menu of menus) if (!menu.contains(e.target as Node)) menu.open = false;
  });

  const search = document.getElementById('optionSearch') as HTMLInputElement;
  const plain = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const groups = [...app.querySelectorAll<HTMLDetailsElement>('#options .group')];
  search.addEventListener('input', () => {
    const query = plain(search.value.trim());
    groups.forEach((group, index) => {
      let matches = 0;
      for (const label of group.querySelectorAll('label')) {
        label.hidden = !!query && !plain(label.textContent ?? '').includes(query);
        if (!label.hidden) matches++;
      }
      group.hidden = matches === 0;
      group.open = query ? matches > 0 : index === 0;
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') for (const menu of menus) menu.open = false;
    if (e.code !== 'Space' || (e.target as HTMLElement).closest('input, select, textarea, button, summary')) return;
    e.preventDefault();
    document.getElementById('play')!.click();
  });
}
