# DroidRender

Convierte tus replays de osu!droid en video, con un estilo inspirado en danser.

[![Abrir en Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/Shenac10/Droid-Render/blob/main/colab/DroidRender_T4.ipynb)

## Cómo usarlo

1. Abre el notebook con el botón de arriba.
2. Ve a **Entorno de ejecución → Cambiar tipo de entorno → GPU T4**.
3. Toca ▶ en cada paso, en orden:
   - Preparar (tarda unos minutos)
   - Subir el replay (`.edr` / `.odr`)
   - Opcional: subir el mapa (`.osz` / `.osu`). Si no lo subes, DroidRender intenta recuperar el archivo `.osu` por el MD5 del replay. Para música, fondo, storyboard y vídeo del mapa, sí necesitas el `.osz`.
   - Subir una skin (`.osk` / `.zip`), opcional
   - Elegir las opciones
   - Ver una vista previa
   - Crear y descargar el video

La primera vez, deja la duración en 10 segundos para probar. Pon 0 para el replay completo.

## Notas

- La disponibilidad de la T4 depende de los límites de Colab.
- La GPU se usa para dibujar; la codificación del video puede hacerse en CPU.
- La vista previa puede diferir un poco del video final.

## Desarrollo local

    npm ci
    npm run dev

## Créditos

- [osu!droid](https://github.com/osudroid/osu-droid)
- [danser](https://github.com/Wieku/danser-go), inspiración visual
- [sengo_bot](https://github.com/jeiden83/sengo_bot), referencia

Proyecto no oficial, sin afiliación con osu! ni osu!droid.
