/**
 * Port de `ru.nsu.ccfit.zuev.osu.scoring.StatisticV2` (osu!droid, puntuación V1): HP, combo, precisión y puntuación.
 * Las operaciones y sus constantes son las del cliente; solo se omiten ScoreV2 y las firmas anti-trampa (scoreHash).
 * El HP del cliente es un `float` de 32 bits, así que se redondea con `Math.fround` tras cada cambio.
 */
const f32 = Math.fround;

export interface StatisticOptions {
  /** `diffModifier` de osu!droid (ver `difficultyScoreMultiplier`). */
  diffModifier: number;
  /** Multiplicador de mods (`ScoreMultiplierCalculator`). */
  modScoreMultiplier: number;
  /** HP de la dificultad con mods aplicados (`GameHelper.getHealthDrain()`). */
  healthDrain: number;
  canFail: boolean;
}

export interface StatSnapshot {
  hp: number;
  combo: number;
  maxCombo: number;
  accuracy: number;
  /** `getTotalScoreWithMultiplier()`. */
  score: number;
  /** Puntuación base sin multiplicador de mods. */
  rawScore: number;
  n300: number;
  n100: number;
  n50: number;
  misses: number;
  n300k: number;
  n100k: number;
  sliderHeadHits: number;
  sliderTickHits: number;
  sliderRepeatHits: number;
  sliderEndHits: number;
  /** `getUnstableRate()` (ms·10, 0 con menos de 2 golpes). */
  unstableRate: number;
  /** `getAverageHitOffset()` (ms, 0 sin golpes). */
  averageHitOffset: number;
  /** Media (ms) de los golpes adelantados (≤ 0) y de los atrasados (≥ 0), como el cuadro de danser. */
  earlyError: number;
  lateError: number;
}

export class Statistic {
  hp = 1;
  combo = 0;
  scoreMaxCombo = 0;
  totalScore = 0;
  n300 = 0;
  n100 = 0;
  n50 = 0;
  n300k = 0;
  n100k = 0;
  misses = 0;
  sliderHeadHits = 0;
  sliderTickHits = 0;
  sliderRepeatHits = 0;
  sliderEndHits = 0;
  private positiveOffsetSum = 0;
  private negativeOffsetSum = 0;
  private offsetCount = 0;
  unstableRate = 0;
  private lateCount = 0;
  private life = 1;
  isAlive = true;

  constructor(readonly opts: StatisticOptions) {}

  changeHp(amount: number): void {
    this.hp = f32(this.hp + f32(amount));
    if (this.hp < 0) {
      this.hp = 0;
      this.life = Math.max(0, this.life - 1);
      if (this.opts.canFail && this.life === 0) this.isAlive = false;
    }
    if (this.hp > 1) {
      this.hp = 1;
      this.isAlive = true;
    }
  }

  get notesHit(): number {
    return this.n300 + this.n100 + this.n50 + this.misses;
  }

  get accuracy(): number {
    const n = this.notesHit;
    if (n === 0) return 1;
    return (this.n300 * 6 + this.n100 * 2 + this.n50) / (6 * n);
  }

  get maxCombo(): number {
    return Math.max(this.scoreMaxCombo, this.combo);
  }

  get scoreWithMultiplier(): number {
    return Math.round(this.totalScore * this.opts.modScoreMultiplier);
  }

  private addScore(amount: number, combo: boolean): void {
    const bonusFloat = f32(f32(f32(amount * this.combo) * f32(this.opts.diffModifier)) / 25);
    if (amount + bonusFloat > 0) {
      this.totalScore += amount;
      if (combo) this.totalScore += Math.trunc(bonusFloat);
    }
  }

  /**
   * `StatisticV2.addHitOffset(accuracy)` (con `accuracy` ya en ms): suma el desfase y actualiza el UR de forma incremental
   * (desviación estándar poblacional ×10, sin conservar la lista de golpes).
   */
  addHitOffset(ms: number): void {
    if (ms >= 0) { this.positiveOffsetSum += ms; this.lateCount++; } else this.negativeOffsetSum += ms;
    this.offsetCount++;
    const n = this.offsetCount;
    const sum = this.positiveOffsetSum + this.negativeOffsetSum;
    if (n > 1) {
      this.unstableRate = 10 * Math.sqrt(((n - 1) * (this.unstableRate / 10) ** 2 + (ms - sum / n) * (ms - (sum - ms) / (n - 1))) / n);
    }
  }

  get averageHitOffset(): number {
    return this.offsetCount > 0 ? (this.positiveOffsetSum + this.negativeOffsetSum) / this.offsetCount : 0;
  }

  registerSpinnerHit(): void {
    this.addScore(100, false);
  }

  /** `StatisticV2.registerHit(score, k, g, incrementCombo)`. */
  registerHit(score: number, k: boolean, g: boolean, incrementCombo = true): void {
    if (score === 1000) {
      this.addScore(score, false);
      return;
    }
    if (score < 50 && score > 0) {
      this.changeHp(0.05);
      this.addScore(score, false);
      this.combo++;
      return;
    }
    if (score === 0 && k) {
      this.changeHp(-(5 + this.opts.healthDrain) / 100);
      this.scoreMaxCombo = Math.max(this.scoreMaxCombo, this.combo);
      this.combo = 0;
      return;
    }
    switch (score) {
      case 300:
        this.changeHp(k ? 0.1 : 0.05);
        if (g) this.n300k++;
        this.n300++;
        this.addScore(300, true);
        if (incrementCombo) this.combo++;
        break;
      case 100:
        this.changeHp(k ? 0.15 : 0.05);
        if (k) this.n100k++;
        this.n100++;
        this.addScore(100, true);
        if (incrementCombo) this.combo++;
        break;
      case 50:
        this.changeHp(0.05);
        this.n50++;
        this.addScore(50, true);
        if (incrementCombo) this.combo++;
        break;
      default:
        this.changeHp(-(5 + this.opts.healthDrain) / 100);
        this.misses++;
        this.scoreMaxCombo = Math.max(this.scoreMaxCombo, this.combo);
        this.combo = 0;
        this.addScore(0, false);
        break;
    }
  }

  snapshot(): StatSnapshot {
    return {
      hp: this.hp,
      combo: this.combo,
      maxCombo: this.maxCombo,
      accuracy: this.accuracy,
      score: this.scoreWithMultiplier,
      rawScore: this.totalScore,
      n300: this.n300,
      n100: this.n100,
      n50: this.n50,
      misses: this.misses,
      n300k: this.n300k,
      n100k: this.n100k,
      sliderHeadHits: this.sliderHeadHits,
      sliderTickHits: this.sliderTickHits,
      sliderRepeatHits: this.sliderRepeatHits,
      sliderEndHits: this.sliderEndHits,
      unstableRate: this.unstableRate,
      averageHitOffset: this.averageHitOffset,
      earlyError: this.offsetCount > this.lateCount ? this.negativeOffsetSum / (this.offsetCount - this.lateCount) : 0,
      lateError: this.lateCount > 0 ? this.positiveOffsetSum / this.lateCount : 0,
    };
  }
}

/** `difficultyScoreMultiplier` de GameScene, con la dificultad ORIGINAL del beatmap (sin mods). */
export function difficultyScoreMultiplier(od: number, hp: number, cs: number): number {
  let m = f32(1 + f32(Math.min(od, 10) / 10) + f32(Math.min(hp, 10) / 10));
  m = f32(m + f32((Math.min(cs, 17.62) - 3) / 4));
  return m;
}
