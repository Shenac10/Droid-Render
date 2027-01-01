# DroidRender

Convierte tus replays de osu!droid en video, con estilo danser, osu!droid o cpol. Funciona en el navegador, en Android, en Google Colab y en Kaggle.

[![Abrir en Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/Shenac10/Droid-Render/blob/main/colab/DroidRender_T4.ipynb)

- **Web:** https://shenac10.github.io/Droid-Render/
- **Android:** [DroidRender 0.61.0 (APK)](https://github.com/Shenac10/Droid-Render/releases/download/v0.61.0/DroidRender-0.61.0.apk) · [todas las versiones](https://github.com/Shenac10/Droid-Render/releases)

## Qué puedes personalizar

- **Preajustes:** Mi skin, Skin de danser, osu!droid y Estilo cpol.
- **Estilo:** animaciones, sliders (incluido *std pc*), colores, spinner y tamaño de círculos.
- **Cursor:** danser, tu skin u osu!droid, con tamaño, estela, brillo y color.
- **HUD:** cada elemento se activa o desactiva; con **Mover elementos** se cambia su posición, tamaño y transparencia.
- **Overlay cpol:** diseño Original o Barras, y varios colores.
- **Marcador lateral:** Tarjetas cpol, Clásico o Danser, ordenado por score o dpp, a la izquierda o a la derecha.
- **Extras:** flechas de aviso, gráfica de strain, aim error, storyboard, video de fondo y pantalla de resultados.
- **Video:** de 1 a 240 FPS, desenfoque de movimiento y volumen de música y hitsounds.

## Idioma

Español o inglés. En la web y en Android se cambia en **Opciones → Idioma**; en Colab y Kaggle, con `IDIOMA` en el paso 1.

## Web

1. Carga el replay (`.edr` / `.odr`).
2. Opcional: carga el mapa (`.osz` / `.osu`). Sin él se intenta descargar el `.osu` por el MD5 del replay; para música y fondo necesitas el `.osz`.
3. Opcional: carga una skin (`.osk` / `.zip`).
4. Ajusta las **Opciones** y toca **Exportar**.

La exportación se hace en tu equipo, así que la velocidad depende de él y del navegador.

## Android

Requiere Android 10 o superior. Los videos se guardan en `Descargas/DroidRender`.

Descarga la [última versión en Releases](https://github.com/Shenac10/Droid-Render/releases/latest). Si tienes la 0.60.0 u otra anterior, desinstálala antes: la 0.61.0 está firmada con otra clave.

## Google Colab

1. Abre el notebook con el botón de arriba.
2. Ve a **Entorno de ejecución → Cambiar tipo de entorno → GPU T4**.
3. Toca ▶ en cada paso, en orden:
   1. Preparar (tarda unos minutos)
   2. Subir el mapa (`.osz` / `.osu`), obligatorio
   3. Subir el replay (`.edr` / `.odr`)
   4. Subir una skin (`.osk` / `.zip`), opcional
   5. Elegir las opciones
   6. Ver la vista previa
   7. Crear y descargar el video

La primera vez, deja la duración en 10 segundos para probar. Pon 0 para el replay completo.

`COMO_DANSER` (paso 7) codifica desde fotogramas sin comprimir: más calidad, pero más lento.

## Kaggle

Usa [`colab/DroidRender_Kaggle.ipynb`](colab/DroidRender_Kaggle.ipynb). Activa **GPU T4 x2** e **Internet**, añade el mapa, el replay y la skin con **Add Input**, y ejecuta las celdas en orden.

## Notas

- La disponibilidad de la GPU depende de los límites de Colab y Kaggle.
- La GPU se usa para dibujar; la codificación del video puede hacerse en CPU.
- La vista previa puede diferir un poco del video final.

## Desarrollo local

    npm ci
    npm run dev      # servidor local
    npm test         # pruebas
    npm run build    # compila en dist/

Render sin interfaz (necesita Chrome y haber compilado antes):

    node colab/render.mjs --beatmap mapa.osz --replay r.edr --skin skin.osk --fps 60 --lang es

El APK se genera con `android/build.sh` después de compilar. El historial de cambios está en [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

## Créditos

- [osu!droid](https://github.com/osudroid/osu-droid)
- [danser](https://github.com/Wieku/danser-go), inspiración visual
- [sengo_bot](https://github.com/jeiden83/sengo_bot), referencia

Proyecto no oficial, sin afiliación con osu! ni osu!droid.
