/** Colores de las letras de ranking del estilo cpol (mismos valores que DroidCard, `drawCpol`). */
const SILVER = 0xc7d0e0;
export const CPOL_GRADE_COLORS: Record<string, number> = {
  X: 0xf5d547, XH: SILVER, S: 0xf5c94a, SH: SILVER, A: 0x5fe35f, B: 0x4fa8ff, C: 0xcf6bff, D: 0xff4d5e,
};
export const cpolGradeColor = (grade: string): number => CPOL_GRADE_COLORS[grade] ?? 0xffffff;
