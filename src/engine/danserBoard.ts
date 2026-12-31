/**
 * Marcador del mapa al estilo danser / osu! estable: paneles pegados al borde izquierdo, el primero siempre visible,
 * y al adelantar a alguien la fila propia sube, sobresale y destella. Todo sale del tiempo, así que vista previa y
 * video coinciden.
 */
import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { BoardRow } from '../replay/onlineLeaderboard';
import { transition } from './rollingDigits';
import { fitText, Placeholder, type Live } from './videoHud';

const SLOTS = 6;
const PITCH = 51;
const HEIGHT = 48;
const WIDTH = 232;
const SWAP_MS = 260;
const FLASH_MS = 700;

const text = (size: number, fill = 0xffffff): Text =>
  new Text({ text: '', style: { fontFamily: 'Nunito, sans-serif', fontSize: size, fontWeight: '700', fill }, resolution: 2 });

/** Posiciones visibles con el jugador en `mine` (0 = primero): el líder fijo y, debajo, los inmediatos por encima. */
export function danserSlot(position: number, mine: number, total: number): number | null {
  if (total <= SLOTS || mine < SLOTS) return position < SLOTS ? position : null;
  if (position === 0) return 0;
  const slot = position - (mine - (SLOTS - 1));
  return slot >= 1 && slot < SLOTS ? slot : null;
}

class Entry extends Container {
  private readonly bg = new Graphics();
  private readonly avatar = new Sprite(Texture.EMPTY);
  private readonly placeholder = new Placeholder(40);
  private readonly rank = text(30);
  private readonly playerName = text(14);
  private readonly points = text(13);
  private readonly combo = text(13, 0x8fe9ff);
  private readonly flash = new Graphics();

  constructor() {
    super();
    this.avatar.position.set(5, 4);
    this.placeholder.position.set(5, 4);
    this.rank.anchor.set(1, 0.5);
    this.rank.position.set(WIDTH - 8, HEIGHT / 2);
    this.rank.alpha = 0.28;
    this.playerName.position.set(52, 4);
    this.points.position.set(52, 26);
    this.combo.anchor.x = 1;
    this.combo.position.set(WIDTH - 8, 26);
    this.flash.blendMode = 'add';
    this.addChild(this.bg, this.rank, this.placeholder, this.avatar, this.playerName, this.points, this.combo, this.flash);
  }

  draw(data: { rank: number; name: string; points: string; combo: string; texture: Texture | null; me: boolean; flash: number }): void {
    this.bg.clear().rect(0, 0, WIDTH, HEIGHT).fill(data.me ? { color: 0x8fb8d8, alpha: 0.5 } : { color: 0x1f5c8c, alpha: 0.42 });
    this.bg.rect(0, 0, 3, HEIGHT).fill({ color: data.me ? 0xffffff : 0x6fb7e8, alpha: 0.9 });
    this.placeholder.visible = !data.texture;
    this.placeholder.set(data.name);
    this.avatar.visible = !!data.texture;
    if (data.texture) {
      this.avatar.texture = data.texture;
      this.avatar.setSize(40, 40);
    }
    this.rank.text = String(data.rank);
    fitText(this.playerName, data.name, WIDTH - 52 - 40);
    this.points.text = data.points;
    this.combo.text = data.combo;
    this.flash.clear();
    if (data.flash > 0) this.flash.rect(0, 0, WIDTH + data.flash * 36, HEIGHT).fill({ color: 0xffffff, alpha: data.flash * 0.55 });
  }
}

export class DanserBoard extends Container {
  private readonly entries: Entry[] = [];

  update(t: number, live: Live, rivals: readonly BoardRow[], me: { name: string; avatar?: string | undefined }, metric: 'score' | 'dpp', texture: (url: string | undefined) => Texture | null): void {
    const byPp = metric === 'dpp' && !!live.pp && rivals.length > 0 && rivals.every((r) => r.pp !== undefined);
    const key = (r: BoardRow): number => (byPp ? r.pp! : r.score);
    const sorted = [...rivals].sort((a, b) => key(b) - key(a));
    const rankAt = (time: number): number => {
      const mine = Math.round(byPp ? live.pp!(time) : live.score(time));
      let i = 0;
      while (i < sorted.length && Math.round(key(sorted[i]!)) >= mine) i++;
      return i;
    };
    const move = transition(rankAt, t, SWAP_MS);
    const climb = transition(rankAt, t, FLASH_MS);
    const flash = climb.value < climb.prev ? (1 - climb.p) ** 2 : 0;
    const ease = 1 - (1 - move.p) ** 3;
    const total = sorted.length + 1;
    const value = (score: number, pp: number | undefined): string =>
      byPp ? `${Math.round(pp ?? 0)}pp` : Math.round(score).toLocaleString('en-US');
    let used = 0;
    for (const i of [...sorted.keys(), null]) {
      const at = (mine: number): number | null => danserSlot(i === null ? mine : i < mine ? i : i + 1, mine, total);
      const now = at(move.value), before = at(move.prev);
      if (now === null && (before === null || move.p >= 1)) continue;
      let entry = this.entries[used];
      if (!entry) { entry = new Entry(); this.entries.push(entry); this.addChild(entry); }
      used++;
      const from = before ?? now!, to = now ?? before!;
      entry.visible = true;
      // La que entra o sale de la lista se funde; la propia sobresale al adelantar.
      entry.alpha = now === null ? 1 - ease : before === null ? ease : 1;
      entry.position.set(i === null ? flash * 18 : 0, (from + (to - from) * ease) * PITCH);
      entry.zIndex = i === null ? 1 : 0;
      const rival = i === null ? null : sorted[i]!;
      const combo = rival ? rival.combo : live.combo(t);
      entry.draw({
        rank: (i === null ? move.value : i < move.value ? i : i + 1) + 1,
        name: rival?.name ?? me.name,
        points: rival ? value(rival.score, rival.pp) : value(live.score(t), live.pp?.(t)),
        combo: combo === undefined ? '' : `${combo}x`,
        texture: texture(rival ? rival.avatar : me.avatar),
        me: i === null,
        flash: i === null ? flash : 0,
      });
    }
    for (let k = used; k < this.entries.length; k++) this.entries[k]!.visible = false;
    this.sortableChildren = true;
  }
}
