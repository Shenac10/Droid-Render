/**
 * Motion blur de danser-go (app/ffmpeg/weights.go y blend.fsh): cada fotograma es la media ponderada de varios
 * subfotogramas. Pesos gaussianos simétricos (GaussWeightsMult 1,5). El obturador abarca un fotograma (danser usa 1,5).
 */
export interface BlurSample {
  /** Desplazamiento en fotogramas respecto al fotograma de salida, dentro de (-0,5, 0,5). */
  offset: number;
  /** Alfa con la que se pinta encima de los anteriores para que el resultado sea la media ponderada. */
  alpha: number;
}

/**
 * Muestras realmente necesarias según lo que se mueve el cursor durante el fotograma (en píxeles de salida):
 * una cada 2 px, sin pasar de las pedidas. Con el cursor casi quieto no hace falta repetir el dibujo.
 */
export function adaptiveSamples(requested: number, movementPx: number): number {
  return Math.max(1, Math.min(Math.floor(requested), Math.ceil(movementPx / 2)));
}

export function blurSamples(count: number): BlurSample[] {
  const n = Math.max(1, Math.floor(count));
  let total = 0;
  return Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n;
    const weight = Math.exp(-((1.5 * (2 * u - 1)) ** 2));
    total += weight;
    return { offset: (u - 0.5) * 0.5, alpha: weight / total };
  });
}
