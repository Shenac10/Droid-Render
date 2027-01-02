# DroidRender — estado de implementación

## v0.63.1 — combobreak falso en sliders

- Corregido: en mapas v8+ con SV distinto de 1x se generaban ticks que el juego no tiene y cortaban el combo de un FC.
- APK 0.63.1 firmado con la clave de siempre; sin probar en teléfono.

## v0.58.0 — idioma, intro y outro cpol

- Idioma español/inglés en la web, el APK, Colab y Kaggle (`src/i18n.ts`).
- Intro (jugador y mapa) y outro de resultados del estilo cpol (`src/engine/cpolCards.ts`).
- Los notebooks usan `colab/render_opciones.mjs` del repo en vez de generarlo.
- Pendiente: pp, partidas, precisión y mejores jugadas del perfil solo se probaron con datos simulados; sin probar en Colab real, GPU ni teléfono.

## v0.51.0 — APK, diseños cpol y marcador

- Hecho: envoltorio Android (`android/`), APK en `apk/`; color del overlay cpol; tabla por score o dpp.
- Hecho: «Diseño cpol»: **Original** (posiciones e iconos de v0.50.0, predeterminado) y **Barras**.
- Corregido: con replays de dedos el marcador se desplazaba 980 px por fotograma y no salía en el render.
- Pruebas: typecheck, 262 tests, build y exportación en Chromium headless de ambos diseños (marcador simulado).
- Pendiente / limitaciones: sin probar el APK en un teléfono; firmado con una clave de depuración nueva (hay que desinstalar 0.50.9 antes).

> Paso 50: se eliminó el worker de sengo_bot (Supabase). Lo que sigue sobre él es solo historial. Para renderizar con GPU, ver `colab/`.

Versión del paquete: **0.16.0 (paso 17: temporización, approach circle y ventanas de hit desde el código oficial; paso 16: campo, radio y stacks; paso 15: UR y offset medio; paso 14: dpp; paso 13: HP; paso 12: score, combo y precisión; paso 11: sliders según skin.json; pasos 6–10: caché, skin por defecto, contrato Sengo y fidelidad del gameplay)** · base 0.6.0 — integración con sengo_bot completa (pasos 1–5): worker, sesión offline, mezcla de audio, motor de vídeo y prueba extremo a extremo. El motor visual sigue siendo una implementación propia; no se declara equivalencia pixel-perfect.

Este documento separa lo implementado, lo probado y lo que sigue limitado. La versión 0.4.7 mejora la fidelidad temporal y de combo, pero no se presenta como una reproducción pixel-perfect del cliente nativo de osu!droid.

## Integración con sengo_bot (completa)

Referencia: <https://github.com/jeiden83/sengo_bot>. El bot no renderiza: sube el `.odr/.edr` a Supabase Storage (`bot_db/droid_renders/replays/<id>`), inserta una fila en `droid_render_jobs` (`options`: `width`, `height`, `fps`, `skin`, `skin_id`, `bypass_cache`) y consulta `status/stage/progress` cada 2,5 s hasta que aparece `video_path`. Este proyecto aporta el worker que cierra ese circuito.

| Paso | Contenido | Estado |
|---|---|---|
| 1 | `worker/`: cola atómica, progreso, descarga de replay, beatmap por MD5, skin con SHA-256, subida de MP4, errores seguros para Discord | **hecho (probado con dobles de Supabase)** |
| 2 | Sesión de render determinista en el navegador (`offline.html`, reloj por fotograma, sin `requestAnimationFrame`) | **hecho (verificado en Chromium headless)** |
| 3 | Mezcla de audio offline (canción + hitsounds + loops de slider) | **hecho (probado con ffmpeg real)** |
| 4 | Captura headless (Chromium) + ffmpeg → MP4 y conexión a `Renderer` | **hecho (render real verificado)** |
| 5 | Prueba extremo a extremo con el replay de MG_Andy y documentación final | **hecho (job completo simulado + render real)** |
| 6 | Caché de resultados (`job.cached`, `-nocache`) | **hecho (probado con dobles de Supabase)** |
| 7 | Skin por defecto del worker (`DEFAULT_SKIN_PATH`) | **hecho (probado)** |
| 8 | Revisión final contra el repo del bot, documentación y prueba e2e con caché | **hecho** |
| 9 | Fidelidad del gameplay: tamaño del campo, HUD en pantalla, puntuación, medidor de error | **hecho (ver límites)** |

Paso 1 — detalles y supuestos:

- Reclamo atómico (`update … where status='queued'`), etapas `downloading → preparing → rendering → uploading → done` con barra global 0–99 %.
- El worker rellena `title`, `player` y `replay_mods` en cuanto lee el replay, para que el embed del bot los muestre durante el render.
- Beatmap: carpeta local (`BEATMAP_DIR`) → caché en disco → osu! API v2 / catboy por MD5 → espejos de descarga. Todo `.osz` descargado se acepta solo si una dificultad tiene exactamente el MD5 del replay.
- Skin: se busca en `droid_skins` por `skin_id` o `slug` y se descarga de `meta.storage_path`/`meta.path`, o por convención `droid_skins/<slug>.zip` (`.osk`) en el bucket; se verifica `sha256` si existe. **La ruta real de almacenamiento de skins no está en el repositorio del bot; es un supuesto a confirmar.**
- Los espejos y endpoints de búsqueda de beatmaps no se pudieron probar contra la red desde este entorno; las pruebas usan respuestas simuladas.
- Los errores que ve el usuario son mensajes controlados; los detalles internos solo van al log del worker. `npm run worker` usa ya el motor de vídeo real del paso 4 (si falta `dist/` o Chromium, el worker no arranca y lo dice).
- Pendiente de decisión: `preset` (o!rdr) no aplica a droid; el bot no lo envía.

Paso 2 — sesión offline (`offline.html` + `src/offline.ts`, lógica compartida en `src/session.ts`):

- `src/session.ts` concentra lo que antes vivía dentro de `main.ts`: elección de dificultad por MD5, mods, juicios y calendario de hitsounds (`buildSoundSchedule`). El reproductor interactivo y el render offline usan el mismo código, así que no pueden divergir.
- `window.droidOffline`: `init({scale})` (1 = 1280×720, 1,5 = 1920×1080), `load({osz, replay, skin}, fps)` (URLs locales; devuelve `OfflineInfo`: título, jugador, mods, velocidad, nº de fotogramas…), `renderFrame(i, 'jpeg'|'png')` (imagen en base64).
- Fotograma `i` ↔ instante de beatmap `startMs + i·(1000/fps)·velocidad`; no hay ticker ni reloj de pared, así que repetir un fotograma da exactamente la misma imagen (comprobado).
- `vite build` genera ahora dos páginas (`index.html` y `offline.html`).
- Verificado con el replay de MG_Andy + la skin de prueba: carga en ~1,8 s; 5 371 fotogramas a 30 fps (≈ 3 min), mods `CS,HD` con velocidad ×1,05; HUD, combo, UR, cursores táctiles y skin visibles.
- **Rendimiento medido:** en este entorno (WebGL por software, SwiftShader) cada fotograma tarda ≈ 0,3 s a 720p y ≈ 0,65 s a 1080p, sin diferencia apreciable entre JPEG y PNG (el coste está en dibujar, no en codificar). Eso serían ≈ 26 min (720p) y ≈ 58 min (1080p) para este mapa. En una máquina con GPU debería ser mucho menos, pero el bot cancela a los 45 min; el paso 4 debe medirlo en el equipo real y, si hace falta, limitar 1080p/120 fps.
- Sin skin (`skin: null`) el motor dibuja con sus gráficos de respaldo y **no hay hitsounds**: no existe una skin por defecto incluida. Decisión pendiente para el paso 3/4 (`DEFAULT_SKIN_PATH`).

Paso 3 — mezcla de audio offline (`worker/audio/`, `src/audioPlan.ts`):

- `src/audioPlan.ts` decide qué muestra suena para cada evento del calendario (`cuesForEvent`) y el orden de candidatos de archivo (`sampleFileCandidates`). Lo usan **tanto el reproductor interactivo (`main.ts`, `skin.ts`) como el mezclador**, así que no pueden divergir.
- `mixAudio()` (Node, sin navegador): lee el `.osz`, el replay y la skin, reconstruye la escena con el mismo `buildScene`, decodifica con ffmpeg a PCM float estéreo 44,1 kHz y mezcla en la línea temporal del vídeo: instante de beatmap `t` → segundo `(t − startMs) / rate / 1000`.
- Canción: DT/HT con `atempo` (conservan el tono); NC con `asetrate` (sube el tono). Hitsounds y bucles de slider no cambian de tono. (El reproductor interactivo sí cambia el tono de todo con `playbackRate`; criterio de osu!droid pendiente de contrastar con el cliente.)
- Bucle de slider: de `slider.time` a `slider.endTime`, solo si la cabeza se acertó; muestra `sliderwhistle` si el slider lleva whistle, si no `sliderslide`.
- Una muestra de skin vacía o de 0 fotogramas (p. ej. los `*-sliderslide.ogg` de 4 KB de la skin de prueba) cuenta como silencio y **no** cae a otro conjunto.
- Sin skin no hay hitsounds (sigue pendiente `DEFAULT_SKIN_PATH`); si falta la canción o una muestra, la mezcla sigue y lo deja en `stats.notes`.
- Medido con la skin de prueba y el replay de MG_Andy: 2 705 hitsounds + 52 bucles audibles en 2,5 s de CPU. La canción es sintética (no hay `.osz` real en el repo de pruebas). El pico previo al limitador llega a ≈3,2: el limitador final (paso 4) es necesario.
- Pruebas: `tests/audio/*`, `tests/audioPlan.test.ts` (115 pruebas en total, 22 nuevas; las de ffmpeg se saltan si no está instalado).

Paso 4 — motor de vídeo (`worker/video/`):

- `ChromiumRenderer` (implementa `Renderer`): 1) mezcla el audio en Node y lo guarda como PCM; 2) levanta un servidor HTTP local (solo 127.0.0.1) que sirve `dist/` y los archivos del job; 3) abre `offline.html` en Chromium headless (Playwright); 4) pide cada fotograma con `renderFrame(i,'jpeg')` y lo escribe en el stdin de ffmpeg, que codifica H.264 (`veryfast`, CRF 23, `yuv420p`, `+faststart`) y AAC 160 kbps con `alimiter` + `apad` + `-shortest`. El fotograma siguiente se dibuja mientras ffmpeg consume el actual.
- **Tamaño**: se aplica `-maxrate/-bufsize` calculados con la duración para que el MP4 quepa en `MAX_VIDEO_MB` (48 por defecto) con un 10 % de margen; el pipeline sigue rechazando con mensaje claro lo que aun así lo supere.
- **Tiempo**: antes de renderizar se miden ≈10 fotogramas del centro del mapa y se elige la mayor calidad que quepa en `RENDER_BUDGET_MIN` (35 min por defecto): pedido → mismo tamaño a 30 fps → 720p → 720p a 30 fps. Si ni la última cabe, error controlado. Durante el render se vuelve a comprobar con el ritmo real y se aborta si se prevé superar el presupuesto × 1,25.
- **Cancelación**: durante el render el pipeline consulta cada 10 s si el bot cerró el job (`cancelJob` tras 45 min); si es así envía un `AbortSignal`, el renderer mata ffmpeg y Chromium, y **no se reescribe el estado** del job (antes habría acabado en `done` tras haber sido cancelado).
- `worker.ts` usa ahora `ChromiumRenderer`; exige `npm run build` previo (`dist/offline.html`) y Chromium (`npm run setup:browser` o `CHROMIUM_PATH`). Variables nuevas en `.env.example`.
- Medido aquí (2 vCPU, WebGL por software): ≈ 64–70 ms por fotograma a 720p en la zona central del mapa de MG_Andy (la nota del paso 2 daba ≈ 0,3 s; no se ha investigado la diferencia, puede ser la máquina o la zona del mapa medida; el plan de calidad lo mide en cada equipo). 60–90 fotogramas con audio: 720p/30, H.264 + AAC, duración de audio = vídeo.
- Pruebas: `tests/video/*` (plan de calidad, argumentos/tope de bitrate, servidor local con intento de salida de `dist/`), cancelación en `tests/worker/pipeline.test.ts`, y `npm run test:e2e` (render real corto con ffprobe; solo con `RUN_E2E=1`).

Paso 5 — prueba extremo a extremo y puesta en marcha:

- Job completo con `processJob` + `ChromiumRenderer` reales y Supabase simulado (`FakeDb`), con el replay de MG_Andy, la skin de prueba (resuelta por `slug` en `droid_skins` y descargada del bucket) y un `.osz` hecho con el `.osu` del repo y una **canción sintética** (no hay `.osz` real en el repositorio): `queued → processing → done`, `video_path = droid_renders/videos/<id>.mp4`, `title/player/replay_mods/video_size` rellenados. Resultado: **MP4 de 179,03 s, 1280×720 a 30 fps (5 371 fotogramas), H.264 + AAC, 13,2 MB, en 337 s** (≈ 5,6 min, 2 vCPU con WebGL por software).
- 1080p medido en el mismo equipo: ≈ 130–190 ms por fotograma (≈ 12–17 min para este mapa); entra en el presupuesto de 35 min. No se ha renderizado un 1080p/60 ni 120 fps completo; para eso actúa la escalera de calidad.
- Contrato con sengo_bot revisado contra el repo del bot (`db/droid_render_jobs.sql`, `models/DroidRenderModel.js`, `commands/utils/renderDroid.js`, `views/droidRenderEmbeds.js`): etapas, prefijos del bucket, `options` (`width/height/fps/skin_id/bypass_cache`), campos que lee el embed final y el límite de espera del bot (45 min contando la cola) coinciden. El bot entrega una **URL firmada**, no un adjunto de Discord, así que el límite de tamaño es el de Supabase Storage (48 MB por defecto).

Paso 6 — caché de resultados (`worker/resultCache.ts`):

- Motivo: el bot ya ofrece `-nocache` (`options.bypass_cache`) y su embed final lee `job.cached` («Resultado reutilizado de la caché (mismo replay y opciones)»), pero el worker solo usaba el flag para el beatmap.
- Clave = SHA-256 de (versión de caché, SHA-256 del replay, identidad de la skin —`sha256` publicado o `slug`, `none` sin skin—, resolución pedida y fps pedidos). El índice está en `<WORKER_DATA_DIR>/cache/results.json` y apunta al MP4 ya subido; antes de reutilizarlo se comprueba con `storage.exists`. Caduca a los `RESULT_CACHE_DAYS` (14 por defecto; 0 la desactiva).
- Acierto: el job pasa a `done` sin renderizar, con `video_path` del render original, `video_size`, `title/player/replay_mods` y `cached = true`. `bypass_cache` se salta la consulta y sobrescribe la entrada.
- La columna `cached` **no está en `db/droid_render_jobs.sql` del bot**: se aporta `db/add_cached_to_droid_render_jobs.sql`. Si no se ha aplicado, el worker detecta el rechazo y cierra el job igualmente sin la marca (probado).
- El bot nunca borra vídeos (solo replays), por lo que la reutilización es segura mientras nadie limpie el bucket; si lo hacen, `exists` lo detecta y se renderiza de nuevo.
- Limitación: el índice es local a cada worker (varios workers no comparten caché). Cambia `RENDER_CACHE_VERSION` si cambias el motor visual o de audio.
- Pruebas: `tests/worker/resultCache.test.ts` (clave, acierto, `-nocache`, otras opciones, vídeo borrado, columna ausente, caducidad, índice corrupto).

Paso 7 — skin por defecto (`DEFAULT_SKIN_PATH`):

- El bot muestra «Default» cuando el usuario no elige skin (`/render skins set default`, `-skin default`) y no envía `skin`/`skin_id`. Antes eso producía un vídeo sin hitsounds ni arte de skin.
- Ahora, sin skin pedida, el worker usa el `.zip/.osk` indicado en `DEFAULT_SKIN_PATH` (se valida al arrancar). Una skin elegida que ya no está publicada sigue siendo un error: no se sustituye en silencio por la de por defecto.
- La identidad en la clave de caché es el SHA-256 del archivo, así que cambiar la skin por defecto invalida los resultados anteriores.
- **No se incluye ninguna skin por defecto en el proyecto**: hay que aportar la de osu!droid (u otra) cuya licencia permita usarla. Sin `DEFAULT_SKIN_PATH` el comportamiento es el anterior.
- Pruebas: `tests/worker/defaultSkin.test.ts`.

Paso 8 — contrato final con sengo_bot (revisado contra `991cdb9`, v2.12.5.4):

| Qué usa el bot | Dónde | Cómo lo cubre el worker |
|---|---|---|
| `options.width/height/fps/skin/skin_id/bypass_cache` | `commands/utils/renderDroid.js` | `worker/jobOptions.ts` (resolución a 720p/1080p, fps 30/60/120); `bypass_cache` salta la caché de beatmap y la de resultados |
| `droid_skins` (`id,slug,name,author,sha256,size,meta`, `enabled`) | `models/DroidSkinModel.js` | `worker/skins.ts` consulta por `skin_id`/`slug` con `enabled = true` y verifica `sha256` |
| Skin «Default» (sin `skin`/`skin_id`) | embed `skin_default` | `DEFAULT_SKIN_PATH` (paso 7) |
| `job.cached` | `views/droidRenderEmbeds.js` | paso 6 + `db/add_cached_to_droid_render_jobs.sql` |
| `title/player/replay_mods/video_size/video_path` | embeds | rellenados desde que se lee el replay y al terminar |
| Etapas `starting/downloading/preparing/rendering/uploading/done/error` | `render_droid.stage_*` | idénticas |
| Prefijos `droid_renders/replays` y `droid_renders/videos`, bucket `bot_db` | `DroidRenderModel.js` | `worker/config.ts` |
| Espera máxima 45 min + `cancelJob` | `DROID_MAX_WAIT_MS` | presupuesto 35 min y cancelación activa (paso 4) |
| `removeReplay` tras terminar | `DroidRenderModel.js` | el worker no borra replays (lo hace el bot) |

Qué hay que hacer en el bot (nada del código del bot se ha modificado): ejecutar `db/add_cached_to_droid_render_jobs.sql` si se quiere el aviso de caché, y confirmar dónde guarda las skins (ver «Pendiente»).

Paso 9 — fidelidad del gameplay (`src/engine/renderer.ts`, `src/replay/judgments.ts`):

- **Tamaño del campo (corrección de un error):** `droidRadius` (mods.ts) convierte el círculo de droid a osu!pixels dividiendo por `681·0.85/384`, es decir, asume que el campo ocupa el 85 % del alto de pantalla. El renderer usaba 1,5 (80 %), así que todos los objetos salían ≈6 % más pequeños que en el cliente. Ahora `FIELD_SCALE = 720·0.85/384` (≈1,594). **Corregido en el paso 16:** era una deducción errónea; el cliente usa `RES_HEIGHT/480`.
- **HUD en espacio de pantalla:** combo, precisión, UR, medidor y progreso vivían dentro del campo de 512×384 y sus anclas (`BottomRight`, `TopRight`…) se resolvían contra ese rectángulo. Ahora van en una capa propia de 1280×720: las anclas de `skin.json` se aplican a la pantalla (la skin de prueba pone la precisión abajo a la derecha, y así sale). Los desplazamientos `x/y` se interpretan en píxeles de pantalla del vídeo (supuesto: las unidades nativas de droid no están documentadas aquí).
- **Marcador de puntuación** (arriba a la derecha; dígitos `score-N` de la skin con `ScorePrefix/ScoreOverlap`, o texto sin skin): el replay solo guarda el total final. La curva sigue la forma de la puntuación V1 (valor del golpe + bonus por combo; ticks 10, cabeza/repetición/final de slider 30) y se calibra con el multiplicador que hace que **el último evento valga exactamente el score del replay** (14 251 169 en el fixture; hay prueba). Los valores intermedios son una reconstrucción, no los nativos: probé las fórmulas de stable (dificultad 5, mods 1,0727) y daban ≈25 M, así que el multiplicador real de droid es distinto y no está en el repo del bot. Los spinners no aportan bonus propio (la calibración absorbe la diferencia).
- **Medidor de error:** ahora se escala con la ventana del 50 del replay (OD + mods, `fx.windows`) y dibuja las bandas 300/100/50; antes usaba ±100 ms fijos, incorrecto para ODs altos.
- **Sigue sin hacerse (a fecha del paso 9):** barra de salud (resuelta en el paso 13), `pp_counter`, `leaderboard` y la animación de «rodado» del marcador (resuelta en el paso 12).
- Pruebas: `tests/score.test.ts` (final exacto, monotonía, bonus de combo).

Paso 10 — números de hitcircle, exportación y fps (`src/engine/comboNumber.ts`, `src/export/`, `src/audio/`):

- **Números del hitcircle (contrastado con el código de osu!droid, `NumberedCirclePiece`/`GameplayHitCircle`/`GameplaySlider`/`UITextureText`):** cada glifo se dibuja a su tamaño lógico nativo × `comboTextScale` (skin.json → `Utils`, 0,8 en la skin de prueba) × escala de la pieza (`r/64`, porque `OBJECT_RADIUS` es 64); la separación entre glifos es `-HitCircleOverlap` (skin.ini → `Fonts`, 12 en la skin de prueba) en unidades de la pieza, sin escalarla con `comboTextScale`; la fila queda centrada. `limitComboTextLength` (skin.json) muestra `número % 10` (12 → 2, 10 → 0), no el primer dígito. Si falta un glifo del prefijo se usa `default-N`. Antes: altura fija = 80 % del círculo (ignoraba el tamaño del glifo y `comboTextScale`), solape con signo contrario y sin `% 10`.
- **Círculo y overlay** (círculo, cabeza y final de slider) se dibujan ahora a su tamaño lógico nativo × `r/64`, como el cliente (antes se ajustaban al diámetro del objeto: con el `hitcircle` de 150 px de la skin de prueba salía ≈15 % más pequeño que en el cliente). El `approachcircle` no se tocó.
- **HUD, mismo origen de datos:** el combo del HUD ya no recorta con `limitComboTextLength` ni usa `comboTextScale` (en droid solo afectan a los números de los círculos), y el solape de combo/score tiene el signo del cliente (`spacing = -overlap`).
- **Exportación en el navegador (estilo danser):** en `index.html` hay un panel «FPS · Resolución · Exportar vídeo». Dibuja el replay fotograma a fotograma, no en tiempo real, así que el resultado no depende de la potencia del equipo; el fotograma `i` cae en `startMs + i·(1000/fps)·velocidad`, igual que el worker. Vídeo: WebCodecs (H.264 si el navegador lo codifica; si no VP9/AV1) → MP4 con `mediabunny`. Audio: mismo núcleo de mezcla que el worker (`src/audio/mixCore.ts`, canción + hitsounds + bucles de slider) con decodificación Web Audio, AAC (u Opus si no hay AAC) y limitador. Al terminar se descarga el MP4 y queda un enlace «Descargar de nuevo». Se puede cancelar. `?exportSeconds=N` exporta solo los primeros N segundos (vista previa).
- **FPS:** en la interfaz web cualquier valor de 1 a 240 (incluye fraccionarios como 59,94; 30/60/120/144/240 como sugerencias). En el worker `normalizeJobOptions` ya no fuerza 30/60/120: respeta lo pedido y solo recorta a 1–240 con aviso (el bot sigue ofreciendo 30/60/120).
- **Refactor sin cambio de comportamiento:** `worker/audio/{mixer,bank}.ts` pasaron a `src/audio/` (con reexportación en `worker/`) y `mixAudio` ahora delega en `mixScene` con ffmpeg como decodificador. `OfflineSession` acepta fuentes en memoria (`loadSources`) y solo publica `window.droidOffline` en `offline.html`.
- **Verificado (Chromium headless con WebGL por software):** exportaciones reales del replay de MG_Andy con la skin de prueba — 720p/30 (121 fotogramas), 720p/144 (433) y 1080p/60 (361): H.264 + Opus, número de fotogramas y duración exactos según ffprobe (p. ej. 144/1 fps, 433 fotogramas). Se miró un fotograma de 720p y otro de 1080p. `npm test`: 151 pruebas (nuevas: `tests/comboNumber.test.ts`, `tests/audio/dsp.test.ts`, fps libres en `options.test.ts`); `npm run test:e2e` (render real del worker) sigue pasando.
- **Limitaciones / no verificado:** (1) las medidas contra el cliente salen de leer su código fuente (repo `osudroid/osu-droid`), no de una comparación píxel a píxel con una captura. (2) El tamaño del hitcircle en pantalla depende de que `FIELD_SCALE` (paso 9) sea correcto; no se midió contra el cliente. (3) DT/HT en el navegador usan un time-stretch WSOLA propio (`src/audio/dsp.ts`; probado con senos, no comparado de oído con `atempo` de ffmpeg); NC usa remuestreo (sube el tono). (4) El códec depende del navegador: aquí salió H.264 + Opus; Chrome de escritorio suele ofrecer AAC; no se probó en Chrome de Android ni con GPU real. (5) El MP4 se arma en memoria: un render de 1080p/120 de varios minutos puede agotar la RAM de un móvil; para jobs largos sigue siendo mejor el worker. (6) No hay desenfoque de movimiento ni mezcla de fotogramas como en danser. (7) Un primer intento de exportación (prueba inicial, 720p/30) no terminó en 280 s sin mostrar progreso; no se pudo reproducir en las tres exportaciones siguientes y no se investigó la causa.

Paso 11 — sliders según skin.json (`src/engine/sliderBody.ts`, `src/engine/skin.ts`, `src/beatmap/parser.ts`; contrastado con `GameplaySlider`, `SliderBody`, `OsuSkin`, `SkinJsonReader` y `GameScene` de osu!droid):

- **Anchos:** `sliderBodyWidth` (61), `sliderBorderWidth` (5.2) y `sliderHintWidth` (3) son **semianchos en unidades de pieza** (radio del objeto = 64): el cliente los multiplica por `screenSpaceGameplayScale` y `DrawLinePath` los usa como distancia del eje al borde. El trazo completo mide `2·valor·r/64`. Antes se trataban como anchos completos en píxeles del campo, el borde se sumaba por fuera del cuerpo y, si el skin.json no los definía, se derivaban de `r·1,76`.
- **Capas (de abajo arriba):** borde opaco de ancho completo → cuerpo de `(semiancho − semiborde)` con `sliderBodyBaseAlpha` → *hint* (color `sliderHintColor`, blanco si falta, con `sliderHintAlpha`, ancho recortado al del cuerpo) solo si `sliderHintEnable` y la longitud de una pasada es **mayor** que `sliderHintShowMinLength` (antes `>=` sobre la longitud del trazado).
- **Valores originales de droid:** `sliderFollowComboColor` es `true` (antes `false`), anchos 61/5.2, alfa 0,7, hint 3/0,3/300/blanco. El Paso 22 cambia el alfa predeterminado del renderer a 1 para el acabado solicitado de osu! PC; los overrides de `skin.json` se conservan. Con `sliderFollowComboColor: false` el cuerpo usa `sliderBodyColor` y, si falta, el color de combo.
- **Color del borde:** `SliderBorder` del `[Colours]` del .osu (nuevo en el parser) → si skin.json define `sliderBorderColor`, lo sustituye → blanco. **skin.ini ya no aporta `SliderBorder`/`SliderTrackOverride`:** el cliente no los lee (solo skin.json).
- **Sin doble mezcla:** el cliente evita que los cruces del propio slider se mezclen dos veces (búfer de profundidad); en PixiJS un trazo con alfa < 1 oscurecía los bucles. Como el borde es opaco y cubre todo el ancho, cada capa se dibuja ahora opaca con el color ya mezclado (`mixColor`), que da el mismo resultado visible.
- **Herramienta:** `npm run build && CHROMIUM_PATH=… npm run frame -- <dir> <tMs>…` guarda fotogramas sueltos del replay de pruebas (útil para revisar el aspecto sin renderizar un vídeo).
- **Verificado:** `npm test` (159 pruebas; nuevas en `tests/sliderBody.test.ts` y `tests/skin.test.ts`) y fotogramas reales (Chromium headless, skin de MG_Shenac10): borde `#64C8C8`, cuerpo negro al 60 %, hint `#333367`.
- **No verificado / límites:** (1) no hay captura del cliente con la que comparar píxel a píxel; el orden «cuerpo translúcido sobre el borde» sale de leer el código, y con el hint activo el cliente usa pruebas de profundidad (`ClearInfo`/`DepthInfo`) cuyo resultado exacto no pude confirmar sin ejecutarlo. (2) Durante el fundido de entrada la mezcla por capas del cliente difiere ligeramente de la de aquí (solo unos fotogramas). (3) El indicador de progreso del HUD sigue usando `sliderBorderColor` como color; no es un dato de droid.

### Puesta en marcha del worker

```bash
npm ci
npm run setup:browser        # descarga Chromium (o define CHROMIUM_PATH); necesita ffmpeg en el PATH (o FFMPEG_PATH)
npm run build                # genera dist/offline.html
cp .env.example .env         # SUPABASE_URL, SUPABASE_SERVICE_KEY, OSU_CLIENT_ID/SECRET, BEATMAP_DIR, DEFAULT_SKIN_PATH…
npm run worker               # bucle continuo (npm run worker:once = un solo job)
```

Antes: ejecutar una vez `db/droid_render_jobs.sql` del repo del bot en Supabase (y, opcionalmente, `db/add_cached_to_droid_render_jobs.sql` de este proyecto). Pruebas: `npm test`; render real corto con `npm run test:e2e`; job completo simulado con `npm run build && npm run e2e:job`.

### Pendiente / no verificado (no se afirma lo contrario)

- **Ruta de las skins en Storage**: supuesto (`meta.storage_path`/`meta.path` o `droid_skins/<slug>.zip`); no está en el repo del bot. Si la tabla `droid_skins` usa otra ruta, hay que ajustar `worker/skins.ts` o rellenar `meta.storage_path`.
- **Descarga de beatmaps** (osu! API v2, catboy, nerinyan, osu.direct): no se pudo probar contra la red real desde este entorno; solo con respuestas simuladas. `BEATMAP_DIR` evita depender de ella.
- **Sin skin y sin `DEFAULT_SKIN_PATH` = sin hitsounds** (no se incluye skin por defecto); el audio de las pruebas es sintético, no se ha comparado con una canción real.
- Hitsounds sin cambio de tono con DT/HT/NC y canción con `atempo`/`asetrate`: decisión propia, sin contrastar con el cliente de osu!droid.
- Sin GPU real: no se ha probado `CHROMIUM_ARGS` con GPU. El tiempo por fotograma en otro equipo puede ser muy distinto; el plan de calidad lo mide en cada job.
- Los límites del motor visual (HUD sin salud/score nativos, sin equivalencia pixel-perfect) siguen siendo los descritos más abajo.

## Paso 12 — Estadísticas nativas (score, combo, precisión) — v0.11.0

Fuente: repo `osudroid/osu-droid` (`StatisticV2`, `GameScene.applyCircleResult/applySliderResult/applySpinnerResult`, `HUDScoreCounter`, `HUDAccuracyCounter`, `HUDComboCounter`, `ScoreMultiplierCalculator`, `SpriteFont`).

- `src/replay/statistic.ts`: port de `StatisticV2` (puntuación V1: `amount + amount·combo·diffModifier/25`, HP, combo, precisión `(6·300+2·100+50)/(6·n)`), con aritmética `float` de 32 bits donde el cliente la usa. `difficultyScoreMultiplier` usa la dificultad ORIGINAL del mapa (OD, HP, CS), como `GameScene`.
- `src/replay/scoreMultiplier.ts`: port de `ScoreMultiplierCalculator` (EZ, NF, RE, HR, PR, HD, TC, FL, DA, mods de velocidad, RX/AP…). ScoreV2 no se soporta.
- `src/replay/gameplayStats.ts`: `buildStatTimeline` reproduce el modelo del cliente (k/g de fin de combo, `comboWas100/Missed`, cabeza de slider solo si cae en la ventana, ticks/repeticiones, cola con `incrementCombo` según el `tickset`, giros de spinner a 100/1000 puntos) y guarda una instantánea tras cada operación.
- **Verificado contra el replay real:** la puntuación base final sale **exacta** (14 251 169), el combo máximo (1098), los contadores 300/100/50/miss, 100k, cabezas/repeticiones/finales de slider y la precisión coinciden. Dos detalles que el modelo anterior tenía mal y ahora siguen al cliente: un tick/repetición fallado SÍ rompe el combo (`registerHit(0, true, …)`), y el combo termina también tras un spinner (`BeatmapProcessor`).
- HUD: puntuación de 8 dígitos con ceros, celdas de ancho fijo y contador rodante (OutQuad, 1 s) mostrando `totalScoreWithMultiplier` (aquí 15 453 683 = 14 251 169 × 1,0844); precisión `0.00%` con glifos de la skin (`.`→`score-comma`, `%`→`score-percent`) y rodante; posiciones/escala por defecto de `HUDSkinData.Default` cuando la skin no las define.
- `RollingSeries` (`src/engine/rolling.ts`) calcula los contadores rodantes como función pura del tiempo (determinista en el render offline).
- **Límites:** `h300k` (geki) sale 205 frente a 204 guardado (un golpe; causa no identificada, no afecta a nada visible). Los instantes de cada operación son los del juego en directo (cabeza en `time+offset`, ticks en su tiempo, cola en `endTime`, giros del spinner repartidos uniformemente), no medidos fotograma a fotograma contra el cliente.

## Paso 13 — Barra de vida (health bar) — v0.12.0

Fuente: `HUDHealthBar.kt`, `HUDSkinData.Default`, `GameScene` (`hud.onNoteHit`, `onBreakStateChange`) y `StatisticV2` del repo `osudroid/osu-droid`.

- **Datos:** el HP sale de `buildStatTimeline` (`hpKeys`/`hpAt`: cambios por golpe de `StatisticV2.registerHit` + drenaje continuo de `GameScene.update`). Nuevo: `StatTimeline.noteHits` = instantes de `hud.onNoteHit` (resultado de círculo, cola o fallo de slider, fin de spinner) con el HP justo después; los ticks y repeticiones de slider no disparan `onNoteHit` en el cliente y tampoco aquí.
- **`src/engine/healthBar.ts` (puro, determinista):** `healthBarState(tl, t, rate, breaks)` devuelve visibilidad, HP, relleno suavizado, escala del marcador, destello y tinte. El relleno persigue `(1−hp)` con `OutQuint` sobre 0,2 s en cada tick; como el cliente lo hace por fotograma, aquí se simula la misma recurrencia a 60 Hz sobre los últimos 0,5 s, de modo que el resultado solo depende de `t` y no de los fps del vídeo. Bulge del marcador 1,4 → 1 en 0,2 s (al subir el HP o golpear una nota); destello `explode` 1 → 2 (épico, HP ≥ 0,5) o 1,6, en 0,12 s con alfa 1 → 0; tinte negro→rojo (<0,2) / blanco→negro (0,2–0,5) / blanco (≥0,5). Tiempos en segundos reales (`Δt de beatmap / rate`).
- **Renderer:** el fondo ya no se estira al ancho de pantalla (antes `VIEW_W / ancho`): va a tamaño lógico nativo con la colocación `health_bar` de `skin.json` o, por defecto, `TopLeft/TopLeft` escala 1 (`HUDSkinData.Default`). Relleno (`scorebar-colour`, también animado `scorebar-colour-N`) con máscara de ancho `hp·ancho_del_fotograma_0` desde (12; 12,48) en estilo nuevo (hay `scorebar-bg` y `scorebar-marker`) o (4,8; 16) en el clásico (`scorebar-ki/kidanger/kidanger2` según HP < 0,5 / < 0,2). Marcador centrado en el borde del relleno (en vertical a media altura solo en el estilo nuevo), mezcla aditiva (en el nuevo, normal con HP < 0,5). Durante un descanso del beatmap se oculta todo.
- **Sin textura:** si la skin no trae `scorebar-bg`/`scorebar-colour`/marcador se dibuja un marco, un relleno y un marcador genéricos (el cliente tiene los recursos por defecto empaquetados; este proyecto no).
- **Verificado:** `npm test` (suite completa + `tests/healthBar.test.ts`), `tsc` y fotogramas reales con la skin de prueba (Chromium headless): barra casi llena a 30 s, relleno recortado tras una caída de HP y barra oculta dentro del descanso 72 418–76 923 ms.
- **Límites / no verificado:** (1) no hay captura del cliente para comparar; el HP intermedio es el del modelo, no medido. (2) El HP mínimo de este replay es ≈0,86 (jugador casi perfecto), así que el aspecto con HP bajo (tinte rojo, máscara a la mitad) solo está cubierto por pruebas unitarias, no por un fotograma real. (3) La skin de prueba no tiene `scorebar-marker` (estilo clásico) y sus `scorebar-ki*` son totalmente transparentes, así que el marcador no se ve; la rama del estilo nuevo (marcador con tinte, destello aditivo) no se ha visto renderizada. (4) `Easing.Out` se toma como OutQuad (convención de osu-framework; la enumeración vive en una librería que no está en el repo). (5) Un revive de EZ pone el HP a 1 sin disparar el bulge (el cliente sí lo haría por `hp > lastHP`); (6) el descanso se oculta de `start` a `end` del beatmap sin la animación posterior del `BreakAnimator`.

## Base del proyecto

- Vite + TypeScript estricto + PixiJS 8 y `fflate`.
- Lectura de beatmaps `.osu` y contenedores `.osz`.
- Lectura de replays `.edr` / `.odr` (versión de replay validada en los fixtures existentes).
- Reloj de reproducción, pausa, seek, velocidad, audio y cursores táctiles del replay.
- Importación de skins `.osk` y `.zip` desde la interfaz.

## Compatibilidad de skins

### Archivos y recursos

- `skin.ini`, `skin.json`, texturas, fuentes y sonidos pueden estar en la raíz o en subcarpetas del ZIP.
- Las rutas y nombres se comparan sin distinguir mayúsculas/minúsculas.
- Las variantes `@2x` se reducen a su resolución lógica. Se prefiere `@2x` solo cuando sus dimensiones corresponden realmente al doble de la textura estándar; algunas skins antiguas reutilizan ese sufijo para arte distinto o recortado.
- Se reconocen recursos de hitcircles, overlays, approach circles, slider caps, slider balls, follow circles, reverse arrows, cursor, cursor trail, scorebar, resultados de hit y spinner.
- Las secuencias animadas comunes se cargan solo si empiezan en el fotograma 0 y no contienen huecos. Una secuencia inválida no desplaza el orden de fotogramas.
- Se ignoran imágenes transparentes de 1–2 px para que no tapen los fallbacks gráficos.

### `skin.ini`

- Se leen `General`, `Colours` (y alias `Colors`) y `Fonts`.
- Se aplican las opciones de cursor, `LayeredHitSounds`, `SliderBallFlip`, `AllowSliderBallTint` y `HitCircleOverlayAboveNumber` (incluido el nombre histórico `HitCircleOverlayAboveNumer`). `SliderStyle`, `SliderBallFrames` y `ComboBurstRandom` se parsean, pero aún no tienen un efecto visual implementado.
- Se leen los colores de combo, slider, spinner y approach circle. Los demás colores de `[Colours]`, incluidos `MenuGlow` y los colores de song select, se conservan para futuras pantallas de menú.
- Se leen `HitCirclePrefix` / `Overlap`, `ComboPrefix` / `Overlap` y `ScorePrefix` / `Overlap`; se cargan los glifos disponibles y la `x` cuando existe.

### `skin.json`

- `ComboColor.forceOverride` y `ComboColor.colors`.
- Las propiedades de `Slider`: color y ancho del cuerpo/borde, alpha, hint y `sliderFollowComboColor`.
- `Utils`: `limitComboTextLength`, `comboTextScale`, `disableKiai` y `animationFramerate` se parsean. `limitComboTextLength`, `comboTextScale` y `animationFramerate` afectan al renderer; `disableKiai` queda conservado, pero todavía no hay una capa Kiai que controlar.
- `Layout`, `Color` y las ocho entradas de `HUD` se parsean y validan. `Color` y `Layout` se conservan aunque algunas propiedades pertenezcan a pantallas de menú que este renderizador aún no implementa.

## Renderer

- Hitcircles y cabezas de slider respetan el orden de `hitcircleoverlay` respecto al número, además de las texturas y los dígitos de la skin.
- Se aplican colores de approach circle y configuraciones de cuerpo, borde y hint de slider.
- Se cargan las imágenes de juicio `hit300`, `hit100`, `hit50` y `hit0` cuando existen.
- Barra de vida (`HUDHealthBar`, paso 13): `scorebar-bg` a tamaño lógico nativo, relleno `scorebar-colour` recortado según el HP, marcador y destello.
- El HUD configurado puede posicionar `combo_counter`, `accuracy_counter`, `hit_error_meter`, `ur_counter` y `linear_song_progress` mediante `anchor`, `origin`, `x`, `y` y `scale`.
- `leaderboard` y `back_button` se parsean, pero no se dibujan (`pp_counter` sí, paso 14): faltan datos de leaderboard y una acción de navegación dentro del modelo actual.
- Spinner clásico y moderno: se selecciona el estilo por los recursos disponibles, se cargan sus capas y los recursos legacy. `spinner-background` y `spinner-metre` usan el espacio de pantalla; RPM se aproxima a partir del movimiento angular del cursor/dedo en una ventana de 40 ms.

## Hitsounds y sliders

- Se leen `General.SampleSet`, sample set/index/volumen de timing points, `HitSample`, nombres de archivos personalizados y volumen por objeto.
- Se respetan `LayeredHitSounds`, whistle/finish/clap, `edgeSounds`, `edgeSets`, ticks, reversas y final de slider.
- Los sonidos personalizados se resuelven desde el `.osz`; los loops de slider se detienen al finalizar, pausar, hacer seek, cambiar velocidad o cambiar de mapa.
- Se reproducen `spinnerspin` al empezar un spinner y `spinnerbonus` solo cuando el replay contiene un resultado exitoso verificable.
- Los juicios principales de círculos/cabezas de slider se ubican con `accuracyMs`; el spinner conserva el resultado al final de su duración.
- Para cada slider se reconstruyen los eventos anidados (ticks interiores, reversas y final) a partir del `tickset` del replay y los tiempos del beatmap. Se ordenan cronológicamente; los eventos internos actualizan combo, pero no precisión ni popup de juicio.
- Un fallo en la cabeza/objeto rompe el combo; un evento interno fallido de slider no suma combo, pero tampoco reinicia el combo. Los hitsounds de tick/reversa/final solo suenan cuando el bit correspondiente del replay indica acierto. En autoplay se generan los eventos completos.
- Los ticks de las spans impares (slider en sentido inverso) se temporizan desde el final de esa span, y luego se ordenan cronológicamente.

## Prueba con la skin adjunta

Se inspeccionó y se añadió al paquete de entrega como recurso de prueba:

`MG_Shenac10 HDDT version (Kozeki Ui Edition).zip`

- 287 archivos en el ZIP, incluidos 61 archivos de audio.
- `skin.ini`: nombre `Rafis HDDT (vaxei ver.)`, autor `DDK RPK`, versión `2.2`.
- `skin.json`: 8 entradas HUD, 4 entradas Layout, colores de menú, un color de combo forzado y opciones de slider.
- Los dígitos `default-0..9` y `score-0..9` se incluyen en la skin.
- `spinner-spin.png` y `spinner-approachcircle.png` son imágenes transparentes de 1×1 px; el loader las ignora en vez de usarlas como si fueran arte visible.
- `4K.ini` es configuración de Mania. No se aplica al playfield estándar de osu!droid.

## Paso 14 — Contador de dpp (`pp_counter`) — v0.13.0

Fuente: `HUDPPCounter.kt`, `GameScene.updatePPValue/getDroidPPAt`, `DroidPerformanceCalculationParameters/PerformanceCalculationParameters.populate` y `BeatmapDifficultyCalculator` del repo `osudroid/osu-droid`; librería `@rian8337/osu-difficulty-calculator` 4.0.0-beta.106 (la misma que usa `utils/droidDifficultyEngine.js` de sengo_bot).
- `src/replay/ppTimeline.ts`: tras el resultado de cada objeto (círculo, cola/fallo de slider, fin de spinner) toma `DroidDifficultyCalculator.calculateTimed(...)[objectId]` y calcula `DroidPerformanceCalculator` con las estadísticas de ese instante: combo máximo, 300/100/50/miss, `sliderEndsDropped = sliderCount − sliderEndHits`, `sliderTicksMissed = sliderCount+ticks+repeticiones − (cabezas+ticks+repeticiones acertados)` y `totalScore` con multiplicador. Sin penalizaciones de tap ni slider-cheese (el HUD en vivo no las aplica).
- `gameplayStats.ts` expone `ppSamples` (instante, índice de objeto e instantánea). `session.ts` añade `scene.pp`; `renderer.setPp` lo muestra con `RollingSeries` (1 s, OutQuad) como «NNNdpp» con los glifos `score-N`, `score-d`, `score-p` de la skin (texto de respaldo si faltan).
- **Solo se dibuja si `skin.json` lista `pp_counter`**: igual que el cliente, que ni calcula el PP si el HUD no lo incluye; no hay posición por defecto (`HUDSkinData.Default` no lo trae).
- Mods con ajustes (p. ej. `CS rateMultiplier 1.05`) se pasan tal cual a `ModUtil.deserializeMods`.
- Medido en el replay de prueba: 880 muestras, ≈0,7 s de cálculo; dpp final 251,60. **Limitación:** el `.edr` no guarda el PP, así que no hay valor nativo contra el que comparar; la comprobación es que el resultado coincide con calcular el replay completo con la librería oficial. Si el `.osu` no se puede procesar, el contador queda en 0 y se avisa en `scene.notes`.
- Pruebas: `tests/ppTimeline.test.ts` (5). Verificado visualmente en Chromium con una skin sintética.

## Paso 15 — UR y offset medio nativos (`ur_counter`, `avg_offset_counter`) — v0.14.0

Fuente: `StatisticV2.addHitOffset/getUnstableRate/getAverageHitOffset`, `GameScene.reconstructHitOffset`, `HUDUnstableRateCounter`, `HUDAverageOffsetCounter`, `HUDSkinData.Default` (osu!droid).
- `Statistic.addHitOffset(ms)`: suma por signo y actualiza el UR de forma incremental con la misma fórmula del cliente (σ poblacional ×10; 0 con menos de 2 golpes). Se alimenta como `reconstructHitOffset` en el replay: círculos acertados y cabezas de slider acertadas con |desfase| ≤ ventana del 50; fallos y spinners no cuentan.
- El HUD muestra `UR: 0.00` y `Avg offset: Nms` desde el inicio (antes: «UR N» entero y solo tras 2 golpes, calculado en el renderer solo con círculos). `avg_offset_counter` es nuevo (por defecto abajo a la derecha, y −59).
- Como en el cliente, ambos solo existen si el `HUD` de la skin los lista; si la skin no define `HUD` rige el HUD por defecto, que los incluye.
- Comprobación: en el replay de prueba UR 263,7 y offset −7,6 ms (solo con círculos daba 268,8 / −8,0; la diferencia son las 346 cabezas de slider). Tests nuevos en `tests/gameplayStats.test.ts`.
- Pendiente: el cliente usa la fuente bitmap `smallFont`; aquí se usa texto del sistema.

## Paso 16 — Campo, radio y stacks como osu!droid (librería oficial) — v0.15.0

Fuente: `Constants.MAP_ACTUAL_HEIGHT`, `Utils.trackToRealCoords`, `HitObject.gameplayScale/screenSpaceGameplayScale/gameplayStackOffset`, `CircleSizeCalculator`, `ModHardRock/ModEasy/ModReallyEasy/ModSmallCircle` (osu!droid) y `@rian8337/osu-base` 4.0.0-beta.106 (`createDroidPlayableBeatmap`, la misma librería que usa `utils/droidDifficultyEngine.js` de sengo_bot).

- **Escala del campo (corrige el paso 9):** el cliente dibuja el campo con alto `RES_HEIGHT · 0,8` centrado, es decir `RES_HEIGHT / 480` por osu!pixel; el renderer usaba `0,85·alto/384` (≈6 % de más). Ahora `FIELD_SCALE = VIEW_H / 480` (1,5 a 720p). El supuesto «85 %» del paso 9 era erróneo.
- **Radio de los objetos:** el proyecto usaba la fórmula de replays de versión ≤6 (alto «asumido» 681, ±0,125 por EZ/HR). Para versión ≥7 el cliente usa `OBJECT_RADIUS · droidCSToDroidScale(CS)` con CS ajustado por mods (HR ×1,3 con tope 10, EZ y RE ×0,5, SC +4). Con CS 4,5 sin mods el radio pasa de 56,7 a 64,98 osu!pixels (≈97,5 px de radio a 720p; antes ≈90). `scene.fx.radius` viene de la librería oficial (`officialLayout`); `droidRadius` es el respaldo con la misma fórmula y una prueba comprueba que coinciden en NM, HR, EZ, DT, HD+HR y SC.
- **Stacks (faltaban):** objetos con el mismo sitio y tiempos cercanos se apilan en el cliente con desplazamiento `stackHeight · escala · −4`. `officialLayout` obtiene el desplazamiento de cada objeto de la librería y `applyStacking` lo suma a la posición y a los puntos del trazado de los sliders. En el mapa de prueba no hay stacks salvo con EZ (11 objetos); el caso está cubierto con una prueba que compara con la posición apilada oficial.
- Pruebas nuevas: `tests/officialLayout.test.ts` (8). Verificado en un fotograma real con la skin de prueba (cabeza de slider con radio ≈97 px).
- **No verificado:** (1) solo hay replays de versión .odr 9 (≥7); para ≤6 el cliente usa `ModReplayV6` con la fórmula antigua y no está implementado aquí. (2) La comparación con el cliente real sigue siendo por código, no por capturas. (3) Los tamaños de HUD, texturas de skin y fuentes siguen en píxeles de un render de 1280×720, no escalados como en un dispositivo concreto (`Config.getRES_HEIGHT()`).

## Paso 17 — Temporización, approach circle y ventanas nativas — v0.16.0

Referencias de implementación:
- Cliente oficial: [`GameplayHitCircle.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/osu/game/GameplayHitCircle.java), [`GameplaySlider.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/osu/game/GameplaySlider.java), [`GameScene.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/osu/game/GameScene.java) y [`HitObject.kt`](https://github.com/osudroid/osu-droid/blob/master/src/com/osudroid/beatmaps/hitobjects/HitObject.kt).
- Librería que emplea el cliente y que usa `sengo_bot`: [`osu-droid-module` / `HitObject.ts`](https://github.com/Rian8337/osu-droid-module/blob/master/packages/osu-base/src/beatmap/hitobjects/HitObject.ts), [`DroidPlayableBeatmap.ts`](https://github.com/Rian8337/osu-droid-module/blob/master/packages/osu-base/src/beatmap/DroidPlayableBeatmap.ts) y [`sengo_bot/package.json`](https://github.com/jeiden83/sengo_bot/blob/main/package.json). Ambos proyectos declaran `@rian8337/osu-base` y `@rian8337/osu-difficulty-calculator` `4.0.0-beta.106` como línea de dependencia.

- **Preempt / aparición:** `officialLayout()` obtiene `timePreempt` y `timeFadeIn` del primer objeto del `DroidPlayableBeatmap` ya procesado con sus mods. Así se utiliza el AR que realmente queda después del procesamiento de mods y el truncado nativo de `difficultyRangeInt()`; el fade-in usa `400 × min(1, timePreempt / 450)` como `HitObject.applyDefaults()`.
- **Approach circle:** el cliente calcula `originalTimePreempt` con `difficultyRange()` sin truncar y arranca el círculo a `escala × 3 × (timePreempt / originalTimePreempt)`, interpolándolo hasta la escala normal durante el preempt. `CircleView` y la cabeza de `SliderView` ahora usan esa relación; se retira el valor fijo de 4× que había antes.
- **Ventanas de juicio:** `officialLayout()` consulta `playable.hitWindow`, que crea `DroidHitWindow` o `PreciseDroidHitWindow` según `PR`, y exporta `greatWindow`, `okWindow` y `mehWindow`. `buildScene()` reemplaza con esos valores las ventanas duplicadas de respaldo cuando la librería oficial está disponible.
- **Respaldo:** si falla el decoder oficial, `computeModEffects()` conserva los cálculos locales. Se ajusta HR para limitar AR a 10, como `ModHardRock`; el cálculo no recorta globalmente AR a [0, 10], porque el módulo extiende el rango para ajustes superiores a AR10. Hay pruebas para AR10+, AR fraccionario y los cambios en `PR`.
- **Pruebas añadidas/extendidas:** `tests/officialLayout.test.ts` contrasta radio, stacks, preempt, fade-in, relación de escala y ventanas con `osu-base` para NM, HR, EZ, DT, HD+HR, SC y PR. `tests/mods.test.ts` añade una regresión para AR fraccionario, preempt truncado y escala inicial.
- **Límite explícito:** este paso corrige la temporización de círculos y cabezas de slider. La presentación de spinners sigue siendo una aproximación propia: el cliente tiene caminos distintos para spinner legacy y moderno, con capas y secuencias de fade específicas. También sigue pendiente comparar fotogramas con el cliente nativo.
- **Estado de validación de este ZIP:** no se pudo completar `npm ci` en el entorno de trabajo (agotó el límite de ejecución en dos intentos y dejó `node_modules` incompleto). Por eso no se afirma que Vitest, `tsc --noEmit` o `vite build` hayan pasado en esta entrega. La comprobación de sintaxis TypeScript que se ejecutó es solo una transpilación estática y no equivale a typecheck ni a ejecutar las pruebas.

## Límites conocidos

- **HUD no completamente nativo:** puntuación, combo, precisión y HP se reconstruyen con el modelo de `StatisticV2` (pasos 12 y 13); el replay no guarda el HP, así que la curva de vida es una reconstrucción (golpes exactos del modelo + drenaje), no un dato leído. `pp_counter` resuelto en el paso 14.
- El cálculo de RPM usa velocidad angular en una ventana de 40 ms; no está validado como equivalente al algoritmo nativo de osu!droid. La detección de bonus se limita al grade final que contiene el replay.
- El UR y el hit error meter usan solo offsets de círculos. No se interpretan como offsets de hits los resultados agregados de slider o spinner. Los resultados de los eventos anidados de slider ya se aplican al combo; el replay de prueba disponible valida 65 aciertos de reversa y 342 aciertos de final, pero no contiene ticks interiores (0), por lo que ese caso no tiene aún una validación empírica con un replay que sí los incluya.
- `leaderboard` y `back_button` todavía no tienen datos/acciones implementados (`pp_counter` ya existe, paso 14). Los ajustes de menú se parsean, pero el proyecto no tiene pantallas de menú.
- Las animaciones, tamaños y posiciones no se han comparado fotograma a fotograma con osu!droid. No se certifica equivalencia pixel-perfect.

## Verificación realizada en este entorno

- El replay de prueba reconstruye el `maxCombo` exacto almacenado en el `.odr` (1098), además de coincidir con las estadísticas de precisión y los contadores de reversas/finales del `entry.json`.
- En ese replay hay 346 sliders, 65 aciertos de reversa, 342 aciertos de final y 0 aciertos de tick interior. La ausencia de bits en el `tickset` se interpreta como fallo, coherente con la serialización de `java.util.BitSet` (los bytes finales de ceros se omiten).
- Se añadió una regresión para comprobar que los ticks de la span inversa se reflejen temporalmente desde el final de la span.

- Parser ejecutado contra el `skin.ini` y `skin.json` originales de la skin: se recuperaron el nombre, autor, versión, colores, escala de combo, opciones de slider y las 8 entradas HUD.
- Se comprobará la sintaxis TypeScript de los módulos modificados mediante `transpileModule`; esto no sustituye una compilación estricta ni los tests de Vitest.
- Se añadieron tests unitarios de la configuración de skin.
- **No se pudo ejecutar Vitest ni `vite build`:** la instalación (`npm ci`) de dependencias externas no pudo completarse en este entorno. Por tanto, no se afirma que el build completo haya pasado.

## Verificación histórica de versiones anteriores

- En la versión 0.8.0 se registró `npm run typecheck` sin errores, `npm run build` correcto y 141 pruebas Vitest. Es un resultado histórico de esa versión; no valida el código añadido en 0.16.0.
- Prueba manual en Chromium headless (WebGL por software): fotogramas 0, 120, 600, 1800, 3000 y último distintos entre sí; repetición determinista; 1,5× produce 1920×1080.

## Comandos al instalar dependencias

```bash
npm ci
npm test
npm run typecheck
npm run build
```

## Fidelity pass (2026-12-21)

- Improved Bézier slider sampling density to reduce visible faceting at high output resolutions (bounded at 1,200 subdivisions per Bézier segment).
- Replaced fixed-density Catmull sampling with distance-based subdivision (bounded at 240 subdivisions per segment).
- Corrected `CursorRotate`: the cursor now orients to its movement vector and retains its last angle while stationary. Previously it rotated continuously based on wall-clock time, including while stationary. Applied to both single-cursor replays and multi-finger tracks.
- Validation: `npm run typecheck` passes. Vitest could not start in this environment because the installed optional Rolldown native binding (`@rolldown/binding-wasm32-wasi`) is missing; no test assertions were executed.

These changes improve renderer behavior but do not establish pixel-perfect parity with osu!droid/Sengo. That still requires reference frames from the native client or a verified renderer specification.

## Fidelity pass 3 (2026-12-21)

- Slider track width and border width now derive from the active hit-circle radius when the skin does not explicitly override them. This keeps the track proportional as Circle Size changes instead of leaving the default track at a fixed 61/5.2 osu-pixel width.
- Explicit `Slider.sliderBodyWidth` and `Slider.sliderBorderWidth` values in `skin.json` remain authoritative; the parser now distinguishes omitted values from actual overrides.
- Added a skin-parser regression covering derived defaults and explicit JSON overrides.
- Validation: `npm run typecheck` passes. The focused Vitest run still cannot start because `@rolldown/binding-wasm32-wasi` is missing from the installed dependencies; test assertions were not executed.

This is a sizing correction, not a claim of pixel-perfect parity. Native comparison frames are still needed to calibrate exact slider dimensions and layering.

## Fidelity pass 4 (2026-12-21)

- Hardened cursor-trail rendering for both single-cursor and multi-finger replays: segments with negligible movement are omitted, and segments longer than 42 osu!pixels per 9 ms sample are skipped to avoid stretched streaks across sparse frames or discontinuities.
- The generated fallback trail now fades with both age and local movement, reducing stationary glow blobs while preserving the existing ~315 ms trail window.
- Skin-provided `cursortrail` sprites retain their authored thickness and rotation behavior; only implausible/discontinuous segments are filtered.
- Validation: `npm run typecheck` passes. No visual parity claim is made; exact trail length/opacity still needs comparison against a native osu!droid reference replay and skin.

## Paso 18 — Ticks interiores y recursos visuales de sliders — v0.17.0

Referencias oficiales consultadas:
- [`GameplaySlider.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/osu/game/GameplaySlider.java): creación del `SliderBody`, cabeza, cola, flechas, bola, follow circle y tick container; configuración de fades y orden de capas.
- [`SliderTicks.kt`](https://github.com/osudroid/osu-droid/blob/master/src/com/osudroid/ui/v2/game/SliderTicks.kt): uso de `sliderscorepoint`, posición local respecto al slider, aparición desde 0.5× con `OutElastic`, fade de 150 ms y comportamiento de ticks con Hidden.
- [`Slider.kt`](https://github.com/osudroid/osu-droid/blob/master/src/com/osudroid/beatmaps/hitobjects/Slider.kt): modelo de spans y objetos anidados.
- [`DrawLinePath.java`](https://github.com/osudroid/osu-droid/blob/master/src/com/edlplan/osu/support/slider/DrawLinePath.java): construcción del cuerpo mediante quads y caps triangulares.

- **Ticks de skin:** se añadieron `sliderpoint10`, `sliderpoint30` y `sliderscorepoint` al catálogo de recursos de skin. El renderer usa `sliderscorepoint` para los ticks de gameplay, igual que `SliderTickSprite` oficial; los otros dos recursos quedan cargados para futuras funciones que se confirmen en el cliente.
- **Posición por pasada:** nuevo `sliderTickPosition()` traduce cada instante absoluto de `tickTimes` a progreso espacial. En pasadas pares avanza desde 0→1 y en pasadas impares invierte 1→0, manteniendo el tick en la posición que recorre la bola.
- **Animación:** cada tick entra desde escala 0.5×, alcanza 1× y desaparece en 150 ms al llegar a su instante. Con HD, se desvanece antes del instante siguiendo la duración limitada que usa el cliente.
- **Orden de dibujo:** los ticks se dibujan sobre el cuerpo del slider, como el `SliderTickContainer` del cliente oficial.
- **Pruebas:** `tests/sliderTicks.test.ts` cubre posición en primera, segunda y tercera pasada, además de entradas inválidas. Se ejecutaron seis aserciones equivalentes directamente sobre el módulo TypeScript compilado y pasaron.
- **Límite de validación:** `npm ci` agotó el tiempo de ejecución y dejó una instalación incompleta. No se pudieron ejecutar Vitest, el typecheck completo ni el build de Vite. El test aislado de la función de posición sí pasó; no equivale a validar el renderer entero.
- **Pendiente:** no hay replay de prueba con ticks interiores acertados (el replay disponible tiene cero), así que la animación aún no se ha contrastado con un replay real ni con capturas del cliente. Tampoco se afirma equivalencia pixel-perfect de la malla del cuerpo; la geometría triangular oficial sigue siendo una referencia para un paso posterior.

## Paso 19 — Geometría triangular y compatibilidad skin.ini/skin.json — v0.18.0

Referencias oficiales consultadas:
- [`SliderBody.java`](https://github.com/osudroid/osu-droid/blob/master/src/com/edlplan/osu/support/slider/SliderBody.java): mallas separadas para pista, borde e hint; construcción de vértices a partir de la ruta y actualización de la geometría.
- [`DrawLinePath.java`](https://github.com/osudroid/osu-droid/blob/master/src/com/edlplan/osu/support/slider/DrawLinePath.java): quads por segmento, caps y uniones redondeadas; eliminación de puntos demasiado cercanos en la ruta.
- [`SkinConversion.kt`](https://github.com/osudroid/osu-droid/blob/master/src/com/osudroid/ui/skinning/SkinConversion.kt): conversión de `SliderTrackOverride` y `SliderBorder` desde `skin.ini` a ajustes de `skin.json`.
- [`SkinJsonReader.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/skins/SkinJsonReader.java) y [`OsuSkin.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/skins/OsuSkin.java): nombres de propiedades y valores predeterminados del bloque `Slider` y `Utils`.

- **Geometría del cuerpo:** se reemplazó el `Graphics.stroke()` genérico por geometría compuesta de quads para cada segmento y discos en cada ancla. Los discos crean caps y uniones redondeadas, y los puntos consecutivos a menos de `0.01` se fusionan como en `SliderBody`/`DrawLinePath`. Las capas siguen siendo opacas tras componer la transparencia de `sliderBodyBaseAlpha` y `sliderHintAlpha`, evitando que los cruces se oscurezcan.
- **Anchos:** cada capa usa el ancho completo derivado del semiancho oficial (61 por defecto, borde 5.2 y hint 3, escalados por el radio del objeto / 64).
- **Conversión legacy de `skin.ini`:** cuando no hay `skin.json`, `[Colours] SliderTrackOverride` establece el color del cuerpo, desactiva el seguimiento del combo, pone alpha 1 y activa el hint con color aclarado +15 por canal, alpha 1, ancho 25 y longitud mínima 1. `[Colours] SliderBorder` se convierte en `sliderBorderColor`.
- **Precedencia:** si el archivo contiene `skin.json`, su bloque `Slider` es autoritativo y no se aplica la conversión de `SliderTrackOverride`/`SliderBorder` del INI. `Utils.sliderBallFlip` también se lee desde JSON, con el default oficial `true`; si solo hay INI se conserva `General.SliderBallFlip`.
- **Parser:** los comentarios `//` inline se recortan como en el lector oficial de `skin.ini`.
- **Pruebas:** se añadieron casos para conversión legacy, precedencia de JSON, `SliderBallFlip`, geometría de segmentos, caps/uniones y fusión de puntos.
- **Validación ejecutada:** transpilación/sintaxis TypeScript de los cuatro archivos modificados sin diagnósticos; comprobaciones runtime aisladas del parser y de la geometría pasaron. `npm ci` agotó el tiempo de ejecución; el typecheck completo, Vitest y Vite build no pudieron ejecutarse, por lo que no se afirma que el proyecto completo compile.
- **Límite:** la geometría reproduce los componentes principales de la malla oficial, pero aún falta comparación visual fotograma a fotograma con osu!droid para calibrar curvas, solapamientos y el hint en rutas complejas.


## Paso 20 — Cursor y cursortrail de osu!droid — v0.19.0

Referencias oficiales consultadas:
- [`CursorSprite.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/osu/game/cursor/main/CursorSprite.java): tamaño base, rotación cíclica de 360° cada 14 s y escala de interacción 1.25×.
- [`CursorEntity.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/osu/game/cursor/main/CursorEntity.java): visibilidad del cursor y emisión de partículas desde la posición actual.
- [`CursorTrail.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/osu/game/cursor/trail/CursorTrail.java): textura de partícula, escala basada en el tamaño del cursor, expiración aproximada de 100 ms, fade y rotación sincronizada con el cursor.
- [`SkinConversion.kt`](https://github.com/osudroid/osu-droid/blob/master/src/com/osudroid/ui/skinning/SkinConversion.kt) y [`SkinJsonReader.java`](https://github.com/osudroid/osu-droid/blob/master/src/ru/nsu/ccfit/zuev/skins/SkinJsonReader.java): claves `Cursor.rotateCursor` y `Cursor.rotateCursorTrail` y conversión desde `skin.ini`.

- **Cursor:** el sprite del skin conserva sus dimensiones originales y su centro/ancla configurada. La rotación sigue el ciclo oficial de 14 segundos (no la dirección de movimiento). Los frames `cursor-0.png`, `cursor-1.png`, etc. siguen animándose con `AnimationFramerate`. Al pulsar, el cursor se amplía hasta 1.25× y conserva una reducción progresiva de hasta 250 ms al soltar; `CursorExpand` y `CursorCentre` se leen desde INI cuando no existe JSON.
- **Cursortrail:** se sustituyó la cinta estirada por partículas individuales con la textura `cursortrail`, muestreadas a intervalos de ~8.3 ms y con una vida/fade de 100 ms. Cada partícula conserva su grosor y sigue la rotación del cursor si `Cursor.rotateCursorTrail` está activado. Se mantiene el filtro contra saltos/discontinuidades del replay.
- **Multi-touch:** la estela y el cursor se procesan independientemente por dedo; las partículas no atraviesan eventos de levantar el dedo.
- **Precedencia de skin:** con `skin.json`, `Cursor.rotateCursor` y `Cursor.rotateCursorTrail` mandan sobre los valores del INI; si faltan, usan `true`, como en `OsuSkin`. Sin JSON se respetan `CursorRotate`, `CursorTrailRotate`, `CursorExpand` y `CursorCentre` del INI.
- **Pruebas:** se añadió regresión del bloque `Cursor` para INI, JSON y defaults. Se ejecutó una comprobación runtime aislada del parser y pasó; la transpilación/sintaxis TypeScript de `skin.ts`, `renderer.ts` y `tests/skin.test.ts` pasó sin diagnósticos.
- **Límite de validación:** `npm ci --ignore-scripts --no-audit --no-fund` volvió a agotar el tiempo de ejecución. No se pudieron ejecutar Vitest, el typecheck completo ni el build de Vite. No se afirma equivalencia pixel-perfect; falta comparar una grabación del renderer con la misma skin y replay en osu!droid.


## Paso 21 — Hitsounds propios del beatmap — v0.20.0

- El banco de audio del worker ahora descubre muestras estándar dentro del `.osz` (`normal/soft/drum-hitnormal`, `hitwhistle`, `hitfinish`, `hitclap`, `sliderslide`, `sliderwhistle`, `slidertick`, con índices y extensiones WAV/OGG/MP3) y las prioriza frente a la skin.
- La misma prioridad se aplica al reproductor web: las muestras del mapa se precargan junto con los nombres explícitos de `HitSample` y se consultan antes que las muestras de la skin, incluidos los bucles de slider y los sonidos universales de spinner.
- Los nombres explícitos de `HitSample` sustituyen la capa base `hitnormal`; las adiciones `whistle`, `finish` y `clap` siguen siendo aditivas. `LayeredHitSounds` puede forzar la capa base.
- La lectura offline de `LayeredHitSounds` ahora respeta `Utils.layeredHitSounds` de `skin.json` y usa `skin.ini` como fallback.
- Se añadieron pruebas de prioridad mapa/skin, fallback, nombres personalizados, capas y configuración JSON/INI.
- Limitación: la resolución se basa en los nombres y los datos de muestra del formato `.osu`; no se ha validado todavía con un conjunto amplio de beatmaps reales ni con la ejecución completa del render.


## Paso 22 — Relleno estilo osu! PC y solapamiento de sliders — v0.20.1

Referencias oficiales contrastadas:
- [`DrawLinePath.java`](https://github.com/osudroid/osu-droid/blob/master/src/com/edlplan/osu/support/slider/DrawLinePath.java): malla del trazo (cuatro triángulos por segmento, abanicos triangulares de hasta 24 divisiones para caps y uniones).
- [`SliderBody.java`](https://github.com/osudroid/osu-droid/blob/master/src/com/edlplan/osu/support/slider/SliderBody.java): mallas separadas de borde, cuerpo y hint; filtrado de puntos casi duplicados y uso del búfer de profundidad para que los triángulos de una capa no se mezclen repetidamente.

- **Relleno PC:** el alfa predeterminado del cuerpo pasa a 1, por lo que el interior usa el color de combo sin mezclarlo con el borde. El valor explícito `Slider.sliderBodyBaseAlpha` de `skin.json` sigue respetándose; el hint mantiene su mezcla propia.
- **Geometría oficial:** `sliderBodyGeometry()` ahora reproduce el esquema de `DrawLinePath`: cuatro triángulos por segmento y abanicos de 24 divisiones para los extremos y las uniones. Se conserva la tolerancia de 0.01 para puntos casi repetidos.
- **Sin acumulación en cruces:** las capas borde → cuerpo → hint se rasterizan una vez en una `RenderTexture` por slider. El fade se aplica a ese único Sprite y no a todos los triángulos por separado; se libera la textura cuando el slider sale de escena.
- **Pruebas:** se actualizaron los casos de geometría para contar triángulos de segmentos rectos, giros de 90°, caps y rutas de un punto; se añadió regresión para alfa predeterminado opaco y overrides de skin.
- **Límite:** la implementación sigue contrastada con el código fuente oficial, no con comparación de capturas píxel a píxel de osu! PC/droid. Tampoco se pudo ejecutar todavía el build/test completo en este entorno sin dependencias instaladas.


## Paso 23 — dimensiones de las piezas del slider según osu!droid — v0.20.3

- Se unificó la escala de las texturas de `sliderb`, `sliderfollowcircle` y `reversearrow` con la escala lógica de las piezas del cliente: `pieceScale(r) = r / OBJECT_RADIUS` (`OBJECT_RADIUS = 64`). Se conserva el tamaño nativo y la proporción de cada textura de skin, en lugar de forzarla a un diámetro artificial basado en el radio actual.
- `sliderscorepoint` también usa la escala de pieza y, cuando no existe textura, el punto de respaldo se dibuja en unidades lógicas y se escala con CS. Antes se reducía siempre a 0,5, independientemente del tamaño del objeto.
- El radio de seguimiento/colisión visual continúa siendo `2.4 × r`; no se cambió al tamaño de la textura. La cabeza, el final y el cuerpo conservan las dimensiones y conversiones existentes.
- Se mantiene `sliderBodyWidth`/`sliderBorderWidth` como semianchos: el código oficial `SliderBody.addLineQuad()` multiplica la normal por `width` y desplaza ambos lados del eje, mientras `getPlayableWidth()` resta el borde del ancho exterior. Por tanto, el ancho total visible es `2 × width`, y la conversión `r / 64` ya era correcta.
- Referencias contrastadas: `osu-droid/src/com/edlplan/osu/support/slider/SliderBody.java` (construcción de ancho y geometría), y la wiki oficial de `skin.json` (valores por defecto `sliderBodyWidth=61`, `sliderBorderWidth=5.2`, `sliderHintWidth=3`).
- Validación: revisión estática de los cambios y del uso de `pieceScale`; no se ejecutó `npm run build` ni Vitest porque este entorno no tiene `node_modules` y no pudo descargar dependencias.


## Paso 24 — Ajustes de gameplay = defaults oficiales de osu!droid — v0.21.0

**Contexto.** sengo_bot no define ajustes de gameplay para los renders de droid: `droid_render_jobs.options` solo lleva `width`, `height`, `fps`, `skin`, `skin_id` y `bypass_cache` (resolución 1280x720 y 30 fps por defecto). Por decisión del proyecto, todo lo demás sale de los valores por defecto del cliente oficial: `Config.java` (`loadConfig`), `res/xml/settings_gameplay.xml` y `res/xml/settings_graphics.xml`.

Fuente: `Config.java`, `GameScene.applyBackground`, `BreakAnimator.java`, `GameplayHitCircle.java`, `GameplaySlider.applyDim`, `CursorEntity.java`, `CursorSprite.java`, `GameScene` (bucle de cursores del replay).

- **`src/engine/gameplayConfig.ts` (nuevo):** `OFFICIAL_GAMEPLAY_DEFAULTS` (congelado) con cada ajuste, su clave de preferencia y su valor oficial (`bgbrightness 25`, `particles false`, `cursorSize 50`, `dimHitObjects true`, snaking dentro/fuera `true`, `hitlighting false`, `bursts true`, `comboburst false`, storyboard y vídeo `false`, `playfieldSize 100`…), `gameplayConfig(overrides)` y funciones puras de tiempo de beatmap. `PlayfieldRenderer.gameplay` lo usa y se puede sobrescribir.
- **Reloj:** el cliente ejecuta la escena con `setClock(gameplayClock)`, así que modificadores y animaciones avanzan en tiempo de beatmap. Por eso las funciones nuevas dependen solo de `t` (ms de beatmap) y no del reloj real ni de los fps.
- **Fondo (antes: alfa 0,22, «cover», sin descansos):** ahora `backgroundLayout` escala por el ancho de pantalla (por el alto con `keepBackgroundAspectRatio`) y centra, sin recortar (una imagen más ancha que 16:9 deja bandas, una más alta se recorta, como en el cliente); el brillo es 0,25 aplicado como `tint`, equivalente al rectángulo negro de alfa `1 − 0,25`. `backgroundBrightnessAt` reproduce `BreakAnimator`: en descansos de más de 1 s el fondo se aclara en 0,5 s, se mantiene y se oscurece en los últimos 0,5 s (se desactiva con `noChangeDimInBreaks`).
- **`dimHitObjects`:** círculos (pieza completa, no el approach circle) y, en sliders, cabeza, cola, flecha final y cuerpo (no bola, follow circle ni ticks) se dibujan a 195/255 de brillo hasta 400 ms antes del hit (`HitWindow.MISS_WINDOW`) y pasan a 1 de forma lineal en 100 ms.
- **Cursor:** (1) la estela solo se dibuja con `useParticles`, que el cliente trae **desactivado**; antes se dibujaba siempre. (2) La ampliación al tocar ya no se mantiene mientras el dedo está apoyado: en un replay `handleClick()` solo se dispara en el fotograma del `DOWN` y da un pulso 1 → 1,25 → 1 (0,25 s + 0,25 s). `CursorExpand` es de osu!stable y droid no lo lee, así que ya no influye. `CursorTrack.lastPressAt` y `FingerTrack.lastPressAt` dan ese instante.
- **Pruebas:** `tests/gameplayConfig.test.ts` (14): valores por defecto, dim (límites y desactivado), disposición del fondo (16:9, 4:3, 21:9, `keepBackgroundAspectRatio`), brillo en descansos, pulso del cursor y `lastPressAt`.
- **Verificación:** `npm run typecheck` sin errores; `npx vitest run` 227 pruebas pasan (1 omitida); `npm run build` correcto; fotograma real en Chromium headless (t = 30 000 ms): sin estela, círculo atenuado. El fixture de pruebas no trae imagen de fondo, así que el fondo con dim se comprobó solo con pruebas unitarias.
- **Pendiente / no implementado (se declara, no se supone):** `bursts` (true por defecto: sprites de golpe `hit300/100/50`), `shakeIntensity` (sacudida de círculos y sliders al fallar), `animateComboText`, `showFirstApproachCircle` (false: sin efecto salvo con HD/TC) y snaking dentro/fuera (el renderer solo hace snake-in, con progreso lineal sobre todo el preempt sin contrastar con `GameplaySlider`, y no hace snake-out) tienen valor oficial en la configuración pero **no** están todos aplicados en el renderer. Storyboard y vídeo de fondo siguen sin soporte (desactivados por defecto en el cliente). El fondo por defecto cuando el mapa no trae imagen no se ha replicado.
- **Correcciones a la documentación anterior:** el paso 20 decía que la estela «sigue la rotación del cursor»: en el cliente `ParticleSystem.onManagedDraw` no aplica la transformación de la entidad, así que `rotateCursorTrail` no tiene efecto visible; el renderer lo mantiene tal cual hasta contrastarlo con capturas.


## Paso 25 — skin.ini + skin.json y capas de slider como osu!droid — v0.22.0

- **skin.ini + skin.json** (`ResourceManager`, `SkinConversion.kt`): skin.json manda y skin.ini rellena las claves que falten (`mergeMissing`). Antes skin.ini se ignoraba para sliders, cursor, fuentes, etc. si había skin.json.
- **Capas del slider** (`SliderBody.java`): hint, cuerpo y borde no se mezclan entre sí (búfer de profundidad). Antes el cuerpo translúcido se mezclaba con el color del borde.
- `sliderBodyBaseAlpha` por defecto 0,7 (sustituye el 1 del paso 22).
- Colores de combo de la skin solo con `ComboColor.forceOverride`.
- Se quitan ajustes de skin.ini que droid no lee: tinte del approach circle y de la bola. El overlay queda siempre debajo del número (`CirclePiece.kt`).
- Verificado: pruebas (226, 1 omitida), build y fotogramas en Chromium.
- Pendiente del paso 24, sin cambios: bursts, snake-out, shake, animación del texto de combo.


## Paso 26 — Bursts y juicios como osu!droid — v0.23.0

La pieza se retira al juzgarse; burst 1→1,4 en 240 ms (no con HD); animación de hit300/100/50/miss de createHitEffect (en sliders, al terminar). Fuera de alcance: lighting (desactivado por defecto), sliderpoint10/30 y variantes k/g.


## Paso 27 — Snaking dentro y fuera — v0.24.0

Snake-in en el primer tercio del preempt (antes, todo el preempt); la cola y la flecha acompañan. Snake-out en el último recorrido si se golpeó la cabeza. La sacudida queda fuera a propósito: GameplayHitCircle/Slider solo la disparan sin replayObjectData, nunca en replays.


## Paso 28 — Contador de combo — v0.25.0

La animación ya existía; se corrige que el número fijo mostraba el valor anterior durante 300 ms (HUDComboCounter.setCombo lo actualiza al instante).


## Paso 29 — sliderpoint10/30 y variantes 300g/300k/100k — v0.26.0

createHitEffect para cabeza, repeticiones y ticks; variantes de fin de combo según registerHit; frames -0 de hit100k/300k/300g; un juicio de 1×1 se respeta como invisible.


## Paso 30 — Estilo de animación danser-go — v0.27.0

animationStyle 'danser' (por defecto; 'droid' conserva el anterior): círculo/approach/HD/golpe/miss, follow circle, flecha de reversa, juicios y follow points portados de Wieku/danser-go (GPL-3.0: revisar la licencia antes de distribuir). Pendiente: estela y expansión del cursor, ticks, spinner, HUD.


## Paso 31 — Cursor y estela de danser — v0.28.0

cursorStyle 'danser' (por defecto): cursor y estela propios (arcoíris, brillo, 1 punto/px, decaimiento de 360 ms), texturas generadas, no copiadas. 'skin': osucursor.go con la skin. 'droid': el anterior. Sin fx de ripples ni smoke.


## Paso 32 — Panel de opciones y aspecto de danser — v0.29.0

Panel con presets (danser, Mi skin, osu!droid), guardado en el navegador y aplicado a vista previa y exportación. Sliders de danser (sombra, borde blanco, degradado) y colores arcoíris por defecto. El worker del servidor usa los valores predeterminados. Pendiente: HUD, spinner, ticks y bola de danser.


## Paso 33 — Skin intacta y exportación como danser — v0.30.0

Por defecto sliders y colores de la skin (danser queda como preset opcional). Exportación: 1080p60 por defecto, bitrate del navegador duplicado; worker x264 CRF 14, preset faster, perfil high (con el mismo tope de tamaño).


## Paso 34 — Cursor curvo, motion blur de danser y exportación más fluida — v0.31.0

- **Cursor:** interpolación Hermite monótona entre fotogramas del replay (`cursorSmoothing`, activado por defecto; no afecta a los juicios). Pasa por los puntos grabados. Es una mejora propia: no sale de danser ni del cliente. La estela de danser se muestrea a 240 Hz (antes 60 Hz). No se aplica al `cursorStyle: 'droid'`.
- **Motion blur (exportación web):** `src/export/motionBlur.ts`, portado de `app/ffmpeg/weights.go`/`blend.fsh` (GaussSymmetric 1,5). Obturador de 1 fotograma (danser: 24/16 = 1,5). Desactivado por defecto; ×4/×8/×16.
- **Exportación:** H.264 por hardware si el navegador lo admite, cede el hilo cada 50 ms, Wake Lock de pantalla, `lastPressAt` con búsqueda binaria.
- **Verificación:** build y 244 pruebas (1 omitida); exportación real 720p en Chromium headless con SwiftShader (sin GPU): 3 s de vídeo en 31 s (60 fps), 102 s (240 fps), 113 s (60 fps, ×4). La versión 0.30.0 tardó 35 s y 109 s.
- **Pendiente:** el worker del servidor no aplica motion blur; no probado en móvil ni con codificador por hardware.


## Paso 35 — Línea de tiempo y fondo de danser — v0.32.0

- Objetivo del usuario: que el render sea igual que danser, para osu!droid. Se porta por etapas. `ordr-client` no dibuja: solo descarga el job, ejecuta danser y sube el vídeo.
- `src/engine/danserTimeline.ts`: LeadInTime 5 s + hold 2 s, FadeOutTime 5 s, atenuado intro 0 / juego 0,95 / descansos 0,5 (OutQuad), parallax 0,1, fundidos de HUD, cursor y música. `sceneStyle` 'danser' (por defecto) | 'droid'.
- Verificado: build, 248 pruebas (1 omitida), 3 fotogramas (intro, juego, final) y exportación corta en Chromium headless.

### Pendiente para igualar danser (por etapas)
1. Pantalla de resultados (`overlays/play/ranking.go`), que además cambia el final: +1 s, fundido de 0,25 s y 5 s de panel.
2. HUD: contador de golpes, key overlay (adaptado a dedos), gráfica de strain, mods, nota (grade), barra de progreso tipo pastel, aim error.
3. HUD existente: posiciones y animaciones de `scoreoverlay.go`, `hiterror.go`, `combocounter.go`, `hpbar.go`, `ppdisplay.go`.
4. Flechas de aviso en descansos, bordes del playfield, aviso de epilepsia, logo y blur de fondo.
5. Spinner, ticks y bola de slider de danser.
6. Marcador lateral (requiere datos de una tabla de puntuaciones), storyboard y vídeo.
7. Servidor: motion blur y cola de trabajos al estilo ordr.

## Paso 36 — Pantalla de resultados — v0.33.0

- **Referencias:** danser-go `7cd9032` (`overlays/play/ranking.go`, `scoreoverlay.go`, `states/player.go`), osu-droid `2a26160` (`ScoringScene.java`, `ScoreNumber.java`, `StatisticV2.getMark/isPerfect`), sengo_bot `b63d0b6`.
- **Tiempos (danser):** el juego sigue 1 s tras el último objeto, se funde en 0,25 s, el panel entra en 0,5 s, se mantiene 5 s y sale en 0,5 s (en tiempo real, también con DT/HT). La música sigue durante el panel y baja en sus últimos 5,5 s.
- **Diseño (osu!droid):** posiciones de `ScoringScene`, con las texturas `ranking-*` y `selection-mod-*` de la skin. De danser: cuadro de sliders, error y UR, gráfica de vida y fondo al 75 %. Se omiten los botones.
- **Datos:** contadores y combo guardados en el replay; puntuación con multiplicador, dpp y estadísticas del modelo nativo. La nota del fixture coincide con la del `.edr`.
- **Opción:** `resultsTime` (5 s; 0 = sin panel) en el panel web. Solo con `sceneStyle: 'danser'` y un replay que coincida con el mapa. `RENDER_CACHE_VERSION` pasa a 2 para no reutilizar vídeos anteriores.
- **Verificado:** `npm test` (257 pruebas, 1 omitida), build, fotogramas reales con la skin de prueba. `npm run test:e2e` pasa con el presupuesto ampliado; con sus 10 min falla en este entorno sin GPU **también en la 0.32.0**.
- **Limitaciones:** textos con fuente del sistema (no las de danser ni osu!droid); mods sin textura en la skin se dibujan como etiqueta; `ranking-panel@2x` no se usa si no es un 2x real; no comparado píxel a píxel con el cliente.

### Siguiente
1. **Contrato nuevo de sengo_bot:** ahora envía `options.preset`, `preset_name` y `studio_skin_id` (`vendor/studio/options.js`, con `hud.results` y `results_duration`); el worker los ignora. Hay que decidir si se aplican (hasta ahora: valores oficiales del cliente).
2. HUD de danser: contador de golpes, key overlay por dedos, mods, nota, barra de progreso, aim error, gráfica de strain.
3. Spinner, ticks y bola de slider de danser.


## Paso 37 — Replays de versiones anteriores — v0.34.0

- `.odr` 0–9 según `Replay.load` del cliente (`2a26160`): orden de campos, coordenadas (short antes de la 5; lienzo 1024×600 en 1–2), mods `EnumSet` + texto extra con `ModReplayV6` antes de la 7, cabeza de slider según versión.
- Puntuación anterior a la 8: el marcador se escala para terminar en el total guardado (los valores intermedios son aproximados).
- **Corrección:** con HR el cursor salía en espejo (el replay guarda coordenadas sin voltear).
- **Límites:** probado con archivos generados por `ObjectOutputStream` de Java (`tests/fixtures/legacy`), no con replays antiguos reales. La versión 0 no guarda resultados: se ve el cursor y el mapa, sin HUD de golpes. NightCore de versiones ≤3 se reproduce a 1,5×.


## Paso 38 — Resultados opcionales y desenfoque de estela — v0.35.0

- `showResults` (activado) quita la pantalla de resultados sin perder la duración elegida.
- `cursorTrailBlur` (activado): tres ecos ligeros solo en estelas cortas (skin sin `cursormiddle`, estilos `skin` y `droid`). La estela de danser y las largas no cambian.


## Paso 39 — Más opciones, al estilo o!rdr — v0.36.0

- Referencia de nombres: `RenderOptions` de `rosu-render` (cliente de la API de o!rdr).
- Audio: volumen general, música, hitsounds y hitsounds de la skin (solo vídeo exportado, no la vista previa).
- Pantalla: puntuación/precisión, combo, HP, PP, error, UR, progreso, contador 100/50/miss, dedos, mods, borde, números de combo.
- Cursor: tamaño, estela (y estela del cursor osu!droid). Escena danser: atenuado de intro y descansos, parallax, saltar intro.
- Worker: acepta `droid_render_jobs.options.settings` con las mismas claves (valores recortados a su rango) y la caché los distingue (`RENDER_CACHE_VERSION` 3). sengo_bot no envía todavía ese campo.
- Sin portar: marcador lateral, storyboard/vídeo, gráfica de strain, aim error, slider merge, latido al ritmo, ripples, aviso de epilepsia y logo.
- Verificado: build, 277 pruebas (1 omitida), fotogramas reales en Chromium con opciones activadas y desactivadas. `test:e2e` no se ejecutó.


## Paso 40 — Section-pass / Section-fail y puntuación de `.edr` antiguos — v0.37.0

- Según `BreakAnimator` (`2a26160`): descansos de más de 3 s, pass si la vida al empezar es > 50 %, aparece en `(duración − 1 s) / 2` con parpadeo, imagen y sonido de la skin. Sin imagen en la skin se dibuja una marca propia; sin sonido, silencio.
- `showSectionResult` (activado), disponible también en `options.settings` del worker.
- `.edr` anteriores a la versión 8: se usa la puntuación de `entry.json` (la que muestra el juego).
- Probado con un replay real v7 (`replay-24376651.edr`): lectura completa (2740×300, 71×100). No se renderizó porque falta su beatmap. No se incluye como fixture.
- Verificado: build, 280 pruebas (1 omitida) y fotograma real en un descanso.


## Paso 41 — Extras opcionales — v0.38.0

Marcador lateral (rivales escritos a mano), gráfica de strain aproximada, aim error, ripples, latido, logo de texto y aviso de epilepsia; todo desactivado por defecto. Pendiente: storyboard/vídeo y slider merge.


## Paso 42 — Hit error fijo, vídeo de fondo y slider merge — v0.39.0

Barra de hit error visible desde el inicio (con replay). Vídeo del .osz opcional (vista previa y exportación del navegador; no en el worker). Slider merge opcional. Storyboard no implementado. Sin verificación visual.


## Paso 43 — Storyboard, cursor en descansos, sin worker — v0.40.0

Storyboard opcional (sin triggers ni sonidos; capa Fail omitida). Cursor visible en descansos (danser/skin). Eliminados worker/, sus pruebas y los scripts que lo usaban: ya no hay renderizado en servidor. Sin verificación visual.


## Paso 44 — Triggers, sonidos y capa Fail; cursor en descansos con todos los estilos — v0.41.0

Triggers HitSound*/Passing/Failing (simplificados: sin grupos; el set de sonido es el del objeto), muestras Sample y capas Fail/Pass. Sin verificación visual ni auditiva.


## Paso 45 — Intro de danser: logo y aviso de epilepsia — v0.42.0

- Referencia: danser-go `7cd9032` (`states/player.go`, `components/common/coin.go`, `beatsynced.go`, `settings/playfield.go`).
- Secuencia: negro (`LeadInTime`, 5 s) → aviso (5 s, fundidos de 0,5 s) → fondo y logo (`LeadInHold`, 2 s, más la introducción de la canción) → el logo se va en 1 s al empezar el juego y el fondo se atenúa.
- **Corrección del aviso:** estaba dentro de la capa del HUD (opacidad 0 durante la intro) y se contaba desde el primer objeto. Ahora es una capa propia antes de la intro y alarga el vídeo. En la escena osu!droid va antes de su arranque.
- Imagen del aviso: `warning.png` de danser (GPL-3.0). Logo: el de DroidRender, recortado en círculo.
- `logo` y `epilepsyWarning` activados por defecto, como danser. Nuevas opciones `leadInTime` y `leadInHold`. Con linterna (FL), la oscuridad entra al empezar el juego.
- **Límites:** el latido usa solo los timing points (sin el volumen de la música); sin analizador de espectro (danser lo trae desactivado).
- Verificado: build, 226 pruebas y fotogramas reales en Chromium (skin por defecto, fondo sintético). No se exportó un MP4 completo ni se probó `test:e2e`.


## Paso 46 — Cursor de skin como danser — v0.43.0

- Referencia: danser-go `7cd9032` (`graphics/osucursor.go`, `graphics/cursor.go`, `dance/rcontroller.go`).
- `cursorStyle` `skin` y `droid` usan la misma ruta: el cursor de skin de danser. Se elimina el cursor propio de osu!droid (pulso 1,25 y partículas; `useParticles` deja de tener efecto).
- Posición lineal entre fotogramas (sin curvas; `cursorSmoothing` queda solo para el cursor `danser`), `CursorExpand` 1→1,3 con vuelta al soltar, la estela crece con el cursor, `CursorCentre`, cursor por encima del HUD y visible en descansos.
- `cursorTrailBlur` pasa a desactivado (danser no lo tiene).
- **Diferencia que queda:** con replays táctiles el cursor desaparece al levantar el dedo (danser no tiene esa situación).
- Verificado: build, 227 pruebas y MP4 de ejemplo a 720p60 con el `.osz` real y la skin de prueba (sin `cursormiddle`: estela corta). La estela larga no se revisó visualmente.


## Paso 47 — Estela continua, motion blur, intro limpia — v0.44.0

- `cursorLongTrail` (activado): la estela larga de danser (`ForceLongTrail`) aunque la skin no tenga `cursormiddle`.
- El exportador usa por defecto desenfoque ×8 (pesos de danser; más lento). La vista previa no lo aplica.
- Sin negro inicial: `leadInTime` 0 por defecto (danser usa 5 s; se puede recuperar en opciones).
- Con `logo` activado, HUD, cursor y follow points no salen hasta el inicio del juego (fundido de 1 s). Es una diferencia deliberada con danser.
- Verificado: build, 227 pruebas y MP4 de ejemplo 720p60 con ×8 (renderizado con ffmpeg, no con el botón del navegador).


## Paso 48 — Cursor osu!droid con difuminado — v0.45.0

- `cursorStyle: 'droid'` tiene cursor propio: núcleo brillante, difuminado de 40 ms tras la cabeza y puntos cada 1/60 s que duran 240 ms. Medidas estimadas a ojo de una grabación de referencia.
- No usa las texturas de cursor de la skin. Comparte las opciones del cursor `danser`: tamaño, largo de estela, brillo, arcoíris, tono, suavizado, crecer al tocar, además de `cursorScale` y `cursorTrail`; `cursorLongTrail` y `cursorTrailBlur` no le afectan.
- `danser` y `skin` sin cambios.
- Verificado: build, pruebas y clip de Bang Bang [Class of '09] con replay real en Chrome (no el mapa completo).
- Ajuste posterior: cabeza y puntos más grandes (tamaño cercano al cursor de skin anterior), puntos de 280 ms en el color principal. Por defecto `cursorRainbow` desactivado y `cursorHue` 60 (amarillo), también para `danser`.
- Corrección: `droid` usa las imágenes de cursor de la skin (`cursor`, `cursormiddle`, `cursortrail`) con la animación de marcas y difuminado. El tamaño es el del cursor de skin; color, arcoíris y brillo solo aplican si la skin no trae cursor. Sustituye lo dicho arriba sobre texturas y opciones compartidas.


## Paso 51 — Sliders, marcador y dpp como el video — v0.46.0

- `sliderStyle: 'video'`: solo sliders (cuerpo, cabeza, bola, flecha; sin follow circle ni snaking de salida). Los círculos no cambian.
- Marcador lateral nuevo (8 filas, orden por pp, deslizamiento al adelantar, avatar, grado, mods). Ya no exige que nombre y puntuación del replay figuren en el marcador.
- `showDpp`: cuadro «dpp / máximo alcanzable». El máximo es una estimación propia.
- Dígitos rodantes (~150 ms) en la fila propia y en el dpp.
- No probado contra las API reales: los campos se tomaron de sengo_bot.
- Basado en tosu (LGPL-3.0): regla de grados y dpp alcanzable. Rodado de dígitos con la duración y curva de Odometer (overlays de tosuapp/counters). La disposición del marcador sale del video; tosu no dibuja uno.

## Paso 52 — Animaciones de skin, barra de error y posiciones libres — v0.47.0

Hecho:
- Animaciones: con `AnimationFramerate` -1 se ven todos los fotogramas en 1 s (antes 60 fps). Los golpes se reproducen una vez. Nuevas: `followpoint-N`, `sliderstartcircle(overlay)-N`, `sliderendcircle(overlay)-N`. Un hueco corta la secuencia (antes la descartaba); las carpetas extra no pisan la raíz.
- Barra de error como la de danser-go (`app/states/components/overlays/play/hiterror.go`), con su UR. El `ur_counter` aparte solo sale si la skin lo define.
- Botón «Mover elementos»: arrastrar, agrandar y restablecer. Se guarda en la opción `hudPositions`, que usan la vista previa y la exportación.

Pruebas: typecheck, 249 pruebas, build y revisión visual en Chrome headless (barra y arrastre, mapa demo).

Pendiente / límites:
- No probado con una skin animada real ni en pantalla táctil.
- En Colab, lo movido en la vista previa hay que copiarlo a «Posiciones de elementos» del paso 5.
- La pantalla de resultados y el section pass/fail no se mueven.

Siguiente: probar con la skin del usuario. Retomar: `npm ci && npm test && npm run build`.

## Paso 53 — Animaciones del video de referencia — v0.48.0

Hecho (opción `videoOverlay`, activada por «Como el video»; `src/engine/videoOverlay.ts`):
- Ficha del mapa que baja en la intro; barra superior con brazos de vida curvos, avatar, estrellas en vivo, BPM, puntuación rodante, precisión y grado.
- Combo y pp abajo, UR y conteos sobre la barra de error (escalada para caber), gráfica de densidad, carriles de toques y barra CS/AR/OD/HP al final.

No copiado: gráfica de playcount, favs/plays, bandera y ranking global (sin datos), rastro punteado del cursor (es estilo de skin). El marcador queda a la derecha (se puede mover).

Pruebas: typecheck, 250 pruebas, build y capturas en Chrome headless con datos sintéticos.

Pendiente: probar con un replay real. Retomar: `npm ci && npm test && npm run build`.

## Paso 54 — Estilo cpol, std pc, HUD personalizable y rankings

- «Como el video» pasa a llamarse «Estilo cpol»; el slider, «Estilo std pc» y solo cambia el cuerpo.
- Quitada la ficha del mapa de la intro (se mantiene la franja final).
- HUD: cada pieza del overlay se mueve, agranda, transparenta u oculta; en Colab la vista previa envía los cambios a las opciones.
- UR y conteos con dígitos rodantes. Iconos de mods de DroidCard. Fotos redondas (inicial si no hay). Ranking nacional y global del jugador.
- Probado con APIs simuladas: falta comprobar fotos y rankings en Colab real.

## Paso 55 — Gráfica, animaciones danser, slider std pc e interfaz

Hecho:
- La «Gráfica» (cpol) usa las mismas curvas speed/aim/reading que «Strain» (`skillCurves`, aproximadas), con el mismo ancho y diseño. El strain real (`replay/strain.ts`) ya no se calcula al cargar.
- Animaciones danser: sin doble fundido en la cabeza del slider, número fuera en 60 ms, flecha de reversa con expansión, follow circle al perder/recuperar, ticks como `initSnake` (y con su escala de pieza), bola girando según el camino, autoplay sin cabezas pegadas.
- «Estilo std pc»: cuerpo con el color de combo o `sliderBodyColor`, borde `sliderBorderColor` si existe, `sliderBodyBaseAlpha` (reglas de SliderBody de osu!droid).
- Interfaz: archivos como botones, arrastrar y soltar, opciones por grupos con buscador, menú de exportar, barra de reproducción abajo, Espacio = play/pausa.

Pruebas: typecheck, build y capturas en Chrome headless (escritorio y móvil). 1 prueba ya fallaba antes (`hud.test.ts`, barra de error).

Pendiente: probar con una skin real y exportar un MP4 completo.

## Paso 56 — Spinner y círculos danser

Hecho:
- Spinner (clásico, moderno y sin skin): giro acumulado e interpolado, fundidos y aro de aproximación según danser u osu!droid, sin aro con HD, velocidades de capas de cada cliente, RPM estable, `spinner-spin` y `spinner-clear` con sus curvas; autoplay marca «clear».
- Círculos (danser): approach circles por encima de todos los objetos, número sin crecer al golpear (skins ≥ 2.0) y golpe a 1,8 en skins < 2.0; los golpes tardíos ya no se cortan.

Pruebas: typecheck, build y capturas en Chrome headless con un spinner y skins sintéticos. Falta probar con una skin real.

## Paso 57 — Rendimiento en ajustes exigentes — v0.49.0

Hecho:
- Motion blur mezclado en la GPU (`renderBlended`): ya no se copia cada subfotograma a un canvas 2D.
- El snaking de sliders se redibuja cada ~2 osu!px y no en cada subfotograma.
- Gráfica (cpol) y Strain: las curvas se dibujan una vez; después solo cambia el avance.
- La barra de error prepara la lista de golpes una vez, y el recorrido del cursor reutiliza la pista.

Medido en Chrome headless con SwiftShader (sin GPU real), vídeo cpol con blur 8/16:
- Con el coste dominado por la CPU (canvas pequeño): ~22,5 → ~19,5 ms por fotograma (~13 %).
- A 1080p (dominado por el relleno de píxeles por software): sin diferencia apreciable.
- Capturas antes/después iguales salvo diferencias leves de redondeo en bordes con blur.

Pendiente: medir en una T4 real. Se probó dibujar el HUD una sola vez por fotograma y se descartó (más lento).

## Paso 58 (v0.50.0)
- Overlay cpol: letras de ranking con los colores de DroidCard.
- Basta con cargar el replay: el .osz se busca por MD5 y se descarga (la carga manual sigue y tiene prioridad). No probado contra los espejos reales.
- Cursor danser: usa el cursor de la skin y tiñe la estela con el color de su `cursortrail` (salvo con «Cursor arcoíris»).

## Paso 59 — Marcador estilo danser y flechas de aviso — v0.52.0

- `leaderboardStyle: 'danser'` (opción «Estilo del marcador»; el estilo «danser» lo activa). Portado de `scoreboard.go` y `scoreboardentry.go`: 6 filas con el 1.º fijo, `menu-button-background`, `scoreentry-*`, fotos, movimiento de 600 ms y `scoreboard-explosion-*` al adelantar. Sin esas imágenes usa tarjetas y texto propios. «Tarjetas» sigue igual y es el predeterminado.
- `warningArrows` (activado; el estilo cpol lo apaga): flechas de `initArrows` al final de descansos e intros largas.

Pruebas: typecheck, 267 pruebas, build y capturas del marcador y las flechas como componentes sueltos en Chrome headless, con datos sintéticos.

Pendiente: probar con replay y skin reales (el destello no se ha visto con una skin). `colab/render_opciones.mjs` no está en el repo y los notebooks lo llaman. APK sin recompilar.

## Paso 60 — Marcador en tarjetas cpol — v0.53.0

- `leaderboardStyle: 'panels'` (predeterminado): tarjetas inclinadas como los paneles «Barras» de la vida cpol, con su color y Nunito. Mismos datos que antes. Quedan «Clásico» y «Danser».
- Las flechas de aviso se meten hacia dentro cuando hay marcador, para no encimarse.

Pruebas: typecheck, pruebas, build y captura en Chrome headless con datos sintéticos. Falta probar con un replay real.

## Paso 61 — Lado y animaciones del marcador — v0.54.0

- `leaderboardSide`: auto, izquierda o derecha (los tres estilos).
- Tarjetas y clásico: entrada escalonada al empezar el juego y pulso de la tarjeta propia al adelantar. Danser mantiene sus animaciones.

Pruebas: typecheck, pruebas, build y capturas en Chrome headless con datos sintéticos.

## Paso 62 — Mods alternados y saltos grandes — v0.55.0

- Tarjetas con más de 2 mods: se alternan por parejas cada 2,5 s, con rebote y destello (rivales y fila propia).
- Salto de más de 10 puestos: la lista se recorre puesto por puesto (1,1 s) y sale «▲ +N». Antes quedaba vacía un instante.
- Solo en «Tarjetas cpol» y «Clásico»; «Danser» no cambia.

Pruebas: typecheck, pruebas, build y video en Chrome headless con datos sintéticos.

## Paso 63 — Recorrido en todos los adelantamientos — v0.56.0

- Fuera del top 8, cualquier adelantamiento (también de 1 puesto) recorre la lista y muestra «▲ +N»; varios seguidos se encadenan.
- Dentro del top 8, la animación anterior: la tarjeta sube con un pulso.

Pruebas: typecheck, pruebas, build y video en Chrome headless con datos sintéticos.

## Paso 64 — Recorrido más suave y APK — v0.57.0

- Recorrido de 1,8 s (antes 0,9) con curva de seno; subida en el top 8 de 0,5 s (antes 0,17).
- APK 0.57.0 (`versionCode` 64), firmado con una clave nueva: la anterior no está en el repo, así que hay que desinstalar la app antes de instalarlo.

## Vista previa sin cambio de tono — v0.61.0

- Hecho: en la vista previa, DT, HT, CS y el selector de velocidad conservan el tono de la canción (WSOLA en un worker, `src/engine/stretch.worker.ts`); solo Nightcore lo cambia. Los hitsounds y bucles de slider suenan siempre a velocidad 1, como en el video exportado.
- APK 0.61.0 (`versionCode` 68), firmado con la misma clave que 0.58.0–0.60.0: se instala encima. La clave no está en el repo; para compilar, copiarla a `android/droidrender.keystore`.
- Pruebas: typecheck, build y 273 tests; comprobado en Chromium que un tono de 440 Hz se mantiene a 1,5x y 0,75x. Sin probar en un teléfono.
- Limitación: al cambiar de velocidad, la canción tarda un momento en volver a sonar mientras se prepara.

## Aviso de actualización y combobreak — v0.62.0

- Hecho: la app de Android consulta la última Release al abrir y muestra un pop-up si es más nueva (`src/updateCheck.ts`). Requiere publicar la Release con tag `vX.Y.Z` y el APK adjunto.
- Hecho: combobreak propio sintetizado cuando ni la skin ni el mapa traen uno (vista previa y video); suena al perder un combo de más de 30, como osu!droid.
- Sin probar en un teléfono.

## Skin predeterminada y spinner estilo osu! — v0.63.0

- Hecho: sin skin se usa la de osu!droid (`public/default-skin.osk`: `assets/gfx` y `assets/sfx` de osudroid/osu-droid, con su licencia Apache-2.0).
- Hecho: spinner antiguo y nuevo como `LegacyOldStyleSpinner` / `LegacyNewStyleSpinner` de ppy/osu; el giro cuenta el ángulo real (máx. 477 RPM), la barra sigue el veredicto del replay, bonus de 1000 por vuelta extra y `spinnerspin` en bucle.
- Pruebas: 276 tests; ambos estilos vistos en Chromium con autoplay. Sin probar con un replay real ni en teléfono.

## BPM como osu!droid y PNG de 1x1 — v0.64.1

- Hecho: el contador BPM y el panel cpol usan la fórmula de `HUDBPMCounter` (punto de timing vigente × velocidad, rueda en 0,375 s).
- Corregido: los PNG de 1x1 de la skin ocultan el elemento; si hay animación, mandan sus fotogramas.
- APK 0.64.1 firmado con la clave de siempre; sin probar en teléfono.
