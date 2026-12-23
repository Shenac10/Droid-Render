/**
 * Desenfoque de movimiento ligero para estelas cortas: cada marca deja tres ecos un poco anteriores en el recorrido.
 * Las estelas largas (skin con `cursormiddle` y la de danser) ya son continuas y no lo usan.
 */
export const TRAIL_BLUR_TAPS: readonly (readonly [delayMs: number, alpha: number])[] = [[0, 0.7], [3, 0.3], [6, 0.18], [9, 0.09]];
const NO_BLUR: typeof TRAIL_BLUR_TAPS = [[0, 1]];

export const trailTaps = (blur: boolean): typeof TRAIL_BLUR_TAPS => (blur ? TRAIL_BLUR_TAPS : NO_BLUR);
