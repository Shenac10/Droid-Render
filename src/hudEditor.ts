/** Modo «Mover elementos»: arrastrar el HUD sobre la vista previa. Se guarda en la opción `hudPositions`. */
import { formatMoves, HUD_ELEMENTS, parseMoves, type HudElement, type HudMoves } from './engine/hudPositions';
import type { PlayfieldRenderer } from './engine/renderer';

export function setupHudEditor(renderer: PlayfieldRenderer, ui: { toggle: HTMLElement; tools: HTMLElement; store: HTMLTextAreaElement }): void {
  const canvas = renderer.app.canvas as HTMLCanvasElement;
  const name = ui.tools.querySelector<HTMLElement>('[data-hud="name"]')!;
  let moves: HudMoves = {};
  let selected: HudElement | null = null;
  let drag: { id: number; x: number; y: number } | null = null;

  const picker = ui.tools.querySelector<HTMLSelectElement>('[data-hud="pick"]')!;
  for (const [id, label] of Object.entries(HUD_ELEMENTS)) picker.add(new Option(label, id));

  const save = (): void => {
    ui.store.value = formatMoves(moves);
    ui.store.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const select = (id: HudElement | null): void => {
    selected = id;
    renderer.selectHud(id);
    name.textContent = id ? HUD_ELEMENTS[id] : 'Toca un elemento y arrástralo';
    picker.value = id ?? '';
  };
  /** El canvas usa `object-fit: contain`: hay que descontar las bandas. */
  const point = (e: PointerEvent): { x: number; y: number } => {
    const r = canvas.getBoundingClientRect();
    const k = Math.min(r.width / 1280, r.height / 720) || 1;
    return { x: (e.clientX - r.left - (r.width - 1280 * k) / 2) / k, y: (e.clientY - r.top - (r.height - 720 * k) / 2) / k };
  };

  ui.toggle.addEventListener('click', () => {
    const on = !!ui.tools.hidden;
    ui.tools.hidden = !on;
    canvas.style.touchAction = on ? 'none' : '';
    drag = null;
    select(null);
    renderer.setHudEditing(on);
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (ui.tools.hidden) return;
    const p = point(e);
    const id = renderer.hudAt(p.x, p.y);
    select(id);
    if (!id) return;
    moves = parseMoves(ui.store.value);
    moves[id] ??= { x: 0, y: 0, scale: 1 };
    drag = { id: e.pointerId, ...p };
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || !selected) return;
    const p = point(e);
    moves[selected]!.x += p.x - drag.x;
    moves[selected]!.y += p.y - drag.y;
    drag = { id: e.pointerId, ...p };
    renderer.setHudMoves(moves);
  });
  const end = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    save();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  picker.addEventListener('change', () => select((picker.value || null) as HudElement | null));

  for (const button of ui.tools.querySelectorAll<HTMLButtonElement>('button[data-hud]')) {
    button.addEventListener('click', () => {
      moves = parseMoves(ui.store.value);
      const action = button.dataset.hud;
      if (action === 'reset') moves = {};
      else if (selected) {
        const m = (moves[selected] ??= { x: 0, y: 0, scale: 1 });
        if (action === 'hide') m.alpha = m.alpha === 0 ? 1 : 0;
        else if (action === 'fade') m.alpha = (m.alpha ?? 1) > 0.3 ? (m.alpha ?? 1) - 0.25 : 1;
        else m.scale = Math.min(4, Math.max(0.25, m.scale + (action === 'bigger' ? 0.1 : -0.1)));
      }
      save();
    });
  }
}
