# Sincro — Suite rítmica de Movimiento Funcional

> 📄 Detalles técnicos profundos (algoritmos paso a paso, mapeos físicos completos, historial de decisiones, constantes canónicas con extractos, tests): ver [PROJECT-DETAILS.md](./PROJECT-DETAILS.md)

> ⚠️ **`DESIGN.md` NO aplica a Sincro** (Elena, 15-nov-2026). Es el sistema de diseño general de Movimiento Funcional y Odisea (mobile-first a 360 px, cero emojis en la interfaz). Sincro es solo de escritorio, bloquea el móvil a propósito y usa emojis en su interfaz. No se «corrige» Sincro para cumplir `DESIGN.md`; mandan los estilos que ya usa cada página.

Suite de juego rítmico en navegador para alfombra de baile (RedOctane USB Pad VID 1430 / PID 8888 + cualquier mat genérico calibrable) y guitarra Guitar Hero (PS2 vía receptor USB Sony-emulado VID 054C/PID 0268, recalibrable). Marca paraguas: **Sincro**. Compatible con el formato `.ssc/.sm` de StepMania 5 (instalado opcionalmente en `C:\Games\StepMania 5`).

## Archivos

### HTML raíz

- **`index.html`** — Landing pública SEO. Hero + 3 pilares (físico/mental/cognitivo) + FAQ + bloqueo a no-compatibles (viewport < 1024×600 o sin `pointer:fine`). 8 DOI verificados.
- **`app.html`** — Shell SPA con topbar persistente + iframe que envuelve los 12 HTMLs clásicos vía hash routing. Es lo que abre la PWA por defecto.
- **`play.html`** — Dashboard puro con una sección por modo (Bailar, Tocar y Luchar) y otra común. Carga solo `pwa-bootstrap.js` + `core.js`. ~280 líneas.
- **`stepmania-play.html`** — Motor DDR (SPA con songs/diff/play/results/library). Carga `core` → `parser` → `difficulty-tiers` → `library` → `backup` → `song-select` → `game` → `app`.
- **`gh-play.html`** — Simulador Guitar Hero (charts `.chart` Clone Hero). Self-contained, lee `guitarMapping` calibrado en test-pad.
- **`autostepper.html`** — Generador SM standalone (output `.ssc/.sm` en ZIP).
- **`gh-autostepper.html`** — Generador GH standalone (output `.chart` + `song.ini` en ZIP).
- **`test-pad.html`** — Diagnóstico hardware (Gamepad API). Modo Alfombra (9 tabs) y Guitarra (11 tabs). Calibración persistida en `localStorage` (`mat-mapping` / `guitar-mapping`).
- **`luchar.html`** — Luchar, el modo con cámara (MediaPipe en el navegador). Elegir canción, partidas de varias canciones y juego.
- **`luchar-autostepper.html`** — Crear la coreo de Luchar. Guarda en su biblioteca, sin ZIP.
- **`luchar-canciones.html`** — Mis canciones de Luchar y su copia de seguridad.
- **`tutorial.html`** — Página estática con 10 pestañas de tutorial.
- **`calibration.html`** — Redirect HTML a `test-pad.html#alfombra-sync` (consolidación 2026-05-12).

### Módulos JS (`stepmania-web/js/`)

- **`core.js`** — Helpers, AudioContext, `pollGamepad()`, IndexedDB wrappers, `settings`, `navToken`. Cargado por TODOS los HTMLs.
- **`audio-pipeline.js`** — Pipeline de detección (bassEmphasize bass+mid en una pasada → ODF → BPM → offset) + `detectLevelJump` (RMS rolling para detectar saltos bruscos de volumen). Compartido por SM y GH autosteppers.
- **`audio-metadata.js`** — Parser binario ID3v2.3/v2.4/v1 (MP3) + Vorbis Comments (FLAC). Sin deps.
- **`sm-flow.js`** — Motor de flow biomecánico (alternancia L/R, anti-crossover, drills automáticos). Reemplaza al `Math.random()` del SM autostepper.
- **`mat-layout.js`** — Detección automática de diagonales (`'up' | 'down'`) según `mat-mapping`.
- **`difficulty-tiers.js`** — Filtrado por dificultad (NPS objetivo + minGap + priority rítmica).
- **`parser.js`** — Parser `.ssc/.sm`.
- **`gh-db.js`** — IndexedDB store `gh-songs`.
- **`zip.js`** — Codificador y lector ZIP en modo «store», sin compresión. Es el código que usan la copia de seguridad de baile (`backup.js`) y las pruebas, para que ambas cosas usen exactamente el mismo ZIP. Marca los nombres como UTF-8 (bit 11, `0x0800`).
- **`gh-backup.js`** — Copia de seguridad de guitarra (canciones + runs + ZIP). Autocontenido, no comparte código con `backup.js` porque `gh-play.html` no carga `core.js`.
- **`pwa-bootstrap.js`** — Registra SW, expone `window.SincroPWA`, captura `beforeinstallprompt`, oculta topbars internos cuando está en shell y bloquea las páginas del motor en dispositivos no compatibles.
- **`lane-remap.js`** — Reparto de las flechas de una partitura a 4, 6 u 8 carriles (`LaneRemap.remapNotes`).
- **`hold-ticks.js`** — Puntos por mantener una nota larga en baile (`HoldTicks`).
- **`gh-chart.js`** — Lectura de partituras `.chart`: mapa de tempo, desfase, umbral y anotación de HOPO y elección del audio (`GhChart`).
- **`gh-judge.js`** — Margen entre rasgueo y traste (`GhJudge.stepInput`).
- **`gh-colors.js`** — Ranking de guitarra por número de colores (`groupRunsByColors`). Va aparte de `scores.js` para que el HTML nuevo no falle con el JS viejo en caché.
- **`sm-tempo.js`** — Pulsos y `#BPMS` del generador de baile con uno o varios tempos (`SmTempo`).
- **Luchar** (`luchar-*.js`), el modo con cámara:
  - `luchar.js` — el juego, el menú y las partidas de varias canciones.
  - `luchar-autostepper.js`, `luchar-biblioteca.js` — páginas Crear la coreo y Mis canciones.
  - `luchar-musica.js`, `luchar-generador.js` — del audio a la coreografía (pulso, tempo escrito a mano, cantidad de golpes).
  - `luchar-reglas.js`, `luchar-puntuacion.js` — qué cuenta como golpe, precisión, letra y energía.
  - `luchar-sesion.js`, `luchar-selector.js`, `luchar-radar.js` — partida de varias canciones, lista, mejor marca y radar.
  - `luchar-escenario.js`, `luchar-escenarios.js`, `luchar-vista.js` — dibujo, rotación de los seis escenarios y medidas del lienzo.
  - `luchar-luchador.js` — los luchadores que copian los movimientos (piezas, articulaciones y dibujo).
  - `luchar-detector.worker.js`, `luchar-descarga.js`, `luchar-calidad.js`, `luchar-vigia.js` — MediaPipe en un worker, su descarga, la calidad automática y las pausas por gesto o porque no se ve a nadie.
  - `luchar-db.js`, `luchar-backup.js`, `luchar-ajustes.js`, `luchar-avisos.js` — base de datos propia (`SincroLucharDB`), copia de seguridad, ajustes (`localStorage['sincro-luchar']`) y avisos.
- Otros: `game.js`, `song-select.js`, `library.js`, `backup.js`, `app.js`, `pad-test.js`, `scores.js`.

### Scripts Python

`test_pad*.py`, `detectar-guitarra.py` — Tests vía WinMM `joyGetPosEx`. Útiles si la Gamepad API del navegador no detecta el dispositivo. Solo `ctypes`, sin pygame. Mapping físico distinto al del navegador (ver PROJECT-DETAILS).

---

## Reglas de negocio que no se pueden romper

### Política 8-lane unificada

Todos los charts del autostepper (SM integrado y standalone) son `dance-double` (8 carriles, master único). El motor decide en runtime cómo jugarlos vía `getActiveLaneConfig` en `game.js`: **default = 4 carriles**, mod Solo = 6, mod Full = 8. Mods Solo y Full mutuamente excluyentes. El reparto a 4, 6 u 8 carriles lo hace `lane-remap.js` (`LaneRemap.remapNotes`). Es fijo para cada canción, conserva el lado del cuerpo y nunca junta un salto en una flecha. Con el modificador "Reparto al azar" cambia en cada partida. Charts antiguos `dance-single` o `dance-solo` siguen funcionando.

### Adaptación automática de diagonales

Cuando el modo Solo está activo, `getActiveLaneConfig` consulta `MatLayout.detectMatDiagonalLayout()` y elige entre `[6]` (diagonales superiores ↖↗ canónicas DDR) y `['6-down']` (diagonales inferiores ↙↘) según qué tenga calibrado el usuario en `mat-mapping`. Caso real: alfombras Amazon 10-25€ con cardinales + 2 diagonales inferiores. Cuando hay las 4 diagonales el layout es `'up'`. Sin setting de UI — automático y silencioso.

### Sistema de speed mods (3 modos)

Réplica de SM5 oficial. Usuario elige uno en el modal de ajustes:
- **xMod** (`scrollSpeed`, 0.5–3.0): multiplicador clásico sobre base 600 px/s.
- **CMod** (`cmodBPM`, 100–700, default 300): velocidad CONSTANTE en BPM equivalente, independiente del BPM real.
- **MMod** (`mmodBPM`, 100–700, default 450): xMod con techo. `min(scrollSpeed × 600, mmodBPM × 3)`.

**Equivalencia**: `xMod 1.0 ≡ CMod 200` (alineado con `CMOD_DEFAULT` del repo oficial). Constante: `SCROLL_PPS_PER_BPM = 600/200 = 3` en `core.js`. Cálculo central: `computePixelsPerSec(songBPM, chartSpeedMul)`. Nuestro xMod NO escala con songBPM (decisión heredada — motor "tiempo absoluto"). UI vía `refreshSpeedModeUi()`.

### Filtrado por dificultad

La densidad NO se controla por stride relativo a los onsets, sino por: NPS objetivo absoluto + `minGapSec` absoluto + priority rítmica (5=downbeat, 4=mid-measure, 3=beat, 2=corchea offbeat, 1=semicorchea, 0=otro) + cap por ventana deslizante de 3s.

Tabla calibrada (tier → minGap / NPS max / minRhythmPriority):

| Tier         | minGap | NPS max | minPriority |
|--------------|--------|---------|-------------|
| SM Beginner  | 1.00s  | 1.0     | 4           |
| SM Easy      | 0.50s  | 2.0     | 3           |
| SM Medium    | 0.45s  | 2.2     | 3           |
| SM Hard      | 0.28s  | 3.5     | 2           |
| SM Challenge | 0.12s  | 7.0     | 0           |
| GH Easy      | 0.70s  | 1.4     | 4           |
| GH Medium    | 0.55s  | 1.9     | 3           |
| GH Hard      | 0.30s  | 3.5     | 2           |
| GH Expert    | 0.17s  | 6.0     | 0           |

**Presets globales** (multiplicadores): 🌿 Suave ×0.7 · ⚡ Normal ×1.0 · 🔥 Intenso ×1.3.

API: `window.DifficultyTiers.{filterByDifficulty, filterPositions48, filterTicks}`.

### Sesión multijugador

Al marcar ≥1 canción y "🎮 Crear partida", se pide el nombre con el cuadro propio `.session-name-modal` (no con `prompt()`): el nombre se escribe en un input y se confirma con el botón. Se guarda en `playSession.playerName` y `endGame()`/`finishGame()` auto-persisten cada run a IndexedDB. Banner entre canciones muestra chip "Próxima jugada: **X** [✎ cambiar]" — al pulsar Cambiar, input editable + pausa countdown. Resumen final con desglose por jugador (`playerCounts` Map). Implementado simétrico en SM (`song-select.js` + `game.js`) y GH (`gh-play.html`).

**Razón**: caso real de uso en casa (madre + peque alternando turnos). Antes solo se guardaba si la usuaria pulsaba Guardar en < 5s, así que las canciones intermedias se perdían.

### Menú de pausa canónico SM5/ITG arcade

`ESC` durante partida abre overlay con 3 botones: **▶ Reanudar** (default, focus forzado) · **↻ Reiniciar canción** · **✕ Salir al menú**. Implementado en SM (`game.js`) y GH (`gh-play.html`). Variables `isPaused` + `pausedAtCtxTime` + `LEAD_IN_SEC`. `togglePause()` recrea `AudioBufferSourceNode` (one-shot) al reanudar. Guards `if (isPaused) return` en handlers de input; en `gameLoop`/`tick` guard que sigue pidiendo frames pero no renderiza.

### HOPO threshold canónico CH

**65 ticks** a resolución 192 (≈ 1/3 de un beat, tresillo de corcheas). Default del cuadro «Umbral HOPO» de `gh-play.html`. El umbral es inclusivo (`<=`): una nota con un gap igual al umbral ya es HOPO. Se adapta a la `Resolution` de la partitura con `floor(baseTicks/192·resolution)`, donde `baseTicks` es el valor del cuadro «Umbral HOPO» (65 por defecto), y `hopo_frequency` y `eighthnote_hopo` se leen de `song.ini` en `gh-chart.js`. Validado contra `natural-hopo.ts` de `scan-chart` de Geomitron.

### Sincro NO soporta móvil/táctil

Landing (`index.html`) bloquea con modal `#req-modal` enlaces al motor si viewport < 1024×600 o `pointer:fine` ausente. Shell (`app.html`) bloquea entrada directa con clase `shell-blocked` + flag `window.__sincroShellBlocked`. **Sin bypass** — el coste de frustración (1 hora con cables OTG que no van) supera al de prohibir entrar. El overlay táctil existió hasta 2026-05-15 y se eliminó porque la heurística (`maxTouchPoints > 0`) daba falso positivo en monitores Windows con pantalla táctil.

### Cuenta atrás solapada con audio (2026-05-15)

`src.start()` ANTES de `await runCountdown`, así la música suena durante todo el countdown. `LEAD_IN_SEC = 5.0` (= duración countdown). Pasos numéricos `5 → 4 → 3 → 2 → 1` (sin palabras). Aplicado simétrico en SM (`game.js`) y GH (`gh-play.html`).

**Reloj de juego = posición del audio (14-nov-2026, C-01).** El reloj de juego ES la posición del audio: en baile `gameState.startTime = audioStartAt` (en guitarra `game.audioStartTime = audioRealStartAt`), de modo que `audioTime` vale 0 en el primer sample del WAV. La cuenta atrás se pinta mientras `audioTime < LEAD_IN_SEC`, es decir durante los primeros 5 s de música, y las notas con `time < LEAD_IN_SEC` se descartan al construir la partida (no son jugables y no cuentan en resultados). Antes el cero del reloj se fijaba `LEAD_IN_SEC` segundos DESPUÉS del arranque del audio, con lo que una nota del segundo `t` se juzgaba cuando la música iba por `t+5` y las notas de los últimos 5 s no se juzgaban nunca.

### Aviso de salto de volumen en la biblioteca (2026-05-15)

`audio-pipeline.js → detectLevelJump(audioBuffer, opts?)` calcula RMS en ventanas de 1s con paso 0.5s, devuelve el mayor salto absoluto entre ventanas consecutivas si supera el umbral (default **10 dB**, configurable). Ignora ventanas con RMS < -40 dB (evita el falso positivo del "silencio → música" en intros). Devuelve `{ hasLevelJump, tSec, deltaDb }` — `deltaDb` con signo (positivo = sube, negativo = baja).

Se ejecuta automáticamente al decodificar el audio en ambos autosteppers (`autostepper.html` SM, `gh-autostepper.html` GH) — coste ~10 ms, reaprovecha el buffer ya decodificado. El resultado se persiste como `audioFlags` en el entry de IndexedDB (`songs` para SM, `gh-songs` para GH) y se muestra como badge `⚠️` junto al título en:

- SM: pantalla "Tocar" (`song-select.js`) y "Mis canciones" (`library.js`).
- GH: pantalla "Tocar" y "Mis canciones" (ambas en `gh-play.html`).

Helper `audioFlagBadge(audioFlags)` en `core.js` — tooltip indica timestamp + magnitud. Las canciones anteriores a este deploy no se reanalizan (campo `audioFlags` ausente = sin badge).

### Fade-out por fin de chart en runtime (2026-05-19)

Cuando el WAV se alarga más allá de la última nota de la dificultad activa (típico Easy/Medium con outros instrumentales: el filtrado por dificultad elimina onsets de baja prioridad rítmica y la última nota puede quedar 15-25 s antes que el último onset detectado, que es lo que mira el auto-trim del autostepper), el motor arranca un fade-out de **1.2 s** sobre un GainNode insertado en la cadena `src → gain → analyser → destination` y cierra la partida.

Constantes (SM `game.js` `gameLoop`, GH `gh-play.html` `tick`):
- `GRACE_AFTER_LAST_NOTE_SEC = 5` — margen aceptable de "música sin flechas". Compromiso entre dejar respirar la última nota y no aburrir.
- `FADE_SEC = 1.2` — duración del `linearRampToValueAtTime` sobre `audioGain.gain`.
- Guard: solo se activa si `audioDuration - lastNoteSec > GRACE + FADE`. Si el audio ya estaba bien recortado (auto-trim del autostepper hizo su trabajo en Challenge), el flujo normal (`audioTime > duration + 1` o `src.onended`) cierra la partida.

`lastNoteSec` se calcula al construir gameState:
- SM: `max(notes, n => n.endTime ?? n.time)` (incluye sustain de holds/rolls).
- GH: `max(notes, n => n.sustainEnd)` (ya incluye sustain por construcción).

`togglePause()` ignora pausa si `fadingOut === true` (la partida se cierra en pocos segundos y reanudar re-arrancaría audio con gain a 0). Tras pausa, `togglePause` reasigna `audioGain` desde la nueva instrumentación.

Importante: este fix funciona sobre canciones ya en biblioteca (no requiere regenerar) porque actúa en runtime sobre el chart filtrado de la dificultad activa, no sobre el WAV exportado. Complementa el `auto-trim outro` del autostepper (que sigue siendo útil para reducir tamaño de archivo cuando los onsets crudos del fin son escasos).

### Anti-parpadeo: el resize no debe limpiar el canvas (2026-05-29, v92)

Síntoma reportado: "a mitad de partida, flash rápido de la pista y vuelve a la normalidad" (a veces acompañado de "salen líneas, no flechas"). Causa raíz: en `resizeCanvas` (`game.js`), reasignar `canvas.width`/`canvas.height` **borra el canvas a transparente aunque el valor no cambie**, y lo deja en blanco hasta el siguiente frame de `rAF` (~16 ms). Cualquier evento `resize` del navegador a mitad de partida (muchos llegan con las MISMAS dimensiones: foco, scrollbar, repaint del compositor) producía ese flash; además `recomputePlayfieldSize → buildArrowSprites` limpia el caché de sprites, de ahí el glimpse de líneas sin flechas (Síntoma A y B eran el MISMO evento).

Fix (sin regenerar nada, actúa en runtime): `resizeCanvas` ahora (1) hace early-return si `newW===canvasW && newH===canvasH` (resize no-op → no toca canvas ni sprites) y (2) cuando las dimensiones SÍ cambian, repinta el último frame conocido (`gameState.lastAudioTime`, memorizado en `gameLoop`) en la misma tarea síncrona, para que el navegador nunca componga el canvas en blanco. NO confundir con el guard anti-parpadeo del SW (v91), que arreglaba un reload espurio distinto en el primer arranque.

### Endurecimiento de la auditoría QA (2026-11-15, bloques A, B y C)

Correcciones de la auditoría de calidad y UX del 13 de noviembre de 2026. Se documentan aquí porque cambian contratos que tocan más de un archivo y porque los helpers nuevos son API pública de los módulos.

**Bloque A (críticos).** El reloj de juego pasa a ser la posición del audio en los dos motores, la sesión de baile avanza tras cada canción (`endGame()` leía `gameState` después de `stopGame()`), las sesiones de guitarra guardan su `libraryId`, la copia de seguridad de baile vuelve a exportarse (`zip.js`) y las partituras nuevas de guitarra llevan el desfase inicial en los ticks.

**Bloque B (importantes).**

- **Bloqueo de páginas del motor en dispositivos no compatibles (M-35).** La comprobación común vive en `pwa-bootstrap.js`, que cargan todas las páginas. Si la página es del motor (`play`, `stepmania-play`, `gh-play`, `autostepper`, `gh-autostepper`, `test-pad`, `rankings`, `calibration`), no está dentro del shell y el dispositivo no es compatible (viewport < 1024×600 o sin `pointer:fine`), redirige a `app.html`, que ya muestra el cuadro de bloqueo. `index.html`, `app.html` y `tutorial.html` quedan fuera porque la portada enlaza al tutorial y debe verse en móvil.
- **Buscadores sin acentos (M-37).** `normalizeSearchText(s)` en `scores.js` descompone con `NFD`, quita las marcas de acento, pasa a minúsculas y recorta. La usan los cuatro buscadores (baile en `song-select.js` y `library.js`, guitarra en `gh-play.html`), de modo que escribir «auditoria» encuentra «Auditoría».
- **Foco atrapado en los cuadros (M-39).** `trapTabKey(e, container)` en `core.js` reúne los elementos enfocables visibles del contenedor y, con Tab o Mayús+Tab en el borde, lleva el foco al primero o al último en vez de dejarlo salir. La usa el cuadro de Ajustes (`#settingsModal`, en `stepmania-play.html` y `play.html`) y el menú de pausa de baile (`game.js`). `gh-play.html` no carga `core.js`, así que lleva una copia idéntica de la función dentro de su `<script>` para el menú de pausa de guitarra.
- **Teclado en panel, canciones, modificadores e importación (M-38).** Las seis tarjetas de `play.html` son enlaces (`<a class="menu-card">`), las filas de canción llevan `role="button"` y `tabindex="0"`, los nueve modificadores de `stepmania-play.html` son botones accesibles con `aria-pressed`, y el input de importar puntuaciones de `rankings.html` se alcanza con el teclado.
- **Generadores.** El BPM forzado solo se aplica entre 40 y 240, y los generadores avisan de los archivos ignorados y del motivo del error de cada fila.

**Bloque C (menores).** Textos y plurales en español (`displayArtist(a)` en `scores.js` traduce la marca `Unknown` a «Artista desconocido» sin tocar el valor guardado), un solo nombre para la sección de equipo («Comprobar el equipo»), textos sin jerga en `test-pad.html` con botón para cancelar la calibración, y **borrar una canción borra sus puntuaciones sin tocar las del otro juego** (`dbRunsClearForSongByGame(songId, gameType)` en `scores.js`).

- **Topes de los lectores de ZIP.** Los tres lectores del proyecto (`zip.js → readZip`, `gh-backup.js → ghReadZip`, `gh-play.html → parseZipStore`) rechazan lo mismo: como mucho 20.000 entradas (`ZIP_MAX_ENTRIES`), el directorio central declarado tiene que caber en el archivo, los datos declarados de cada entrada tienen que caber, y el CRC tiene que coincidir con los bytes leídos. La verificación del CRC tiene un presupuesto (`ZIP_MAX_HASH_RATIO = 8`, con un suelo de `ZIP_MIN_HASH_BUDGET = 4 MB`) para que un ZIP manipulado no pueda multiplicar el trabajo sin límite. Si se tocan esos valores, se tocan los tres.

### Luchar, el modo con cámara (2026-12-28)

Se juega de pie delante de la cámara, sin alfombra ni guitarra. Decisiones de Elena que no se cambian sin preguntarle:

- **Cualquier mano vale** en cada guante. Las botas sí piden la pierna de su lado. Hay patada de frente (carriles 4 y 5) y lateral (6 y 7), y una de cada tres es lateral. La lateral cuenta con abrir la pierna unos 25 grados con el pie en el aire (`crearDetectorLateral`). `crearArbitroPatadas` evita que una misma patada cuente dos veces.
- **Más golpes y patadas, menos trampas y esquivas** (Elena, 31-dic-2026). Las cifras están en `NIVELES` y en los ciclos de `crearCoreografia`. Al cambiar el reparto se sube `VERSION_COREO`, y las canciones guardadas con el anterior se ponen al día al elegirlas en la lista o al jugarlas (las de más de diez minutos o sin tempo, solo al jugarlas).
- **Los círculos de patada miden lo mismo que los de puño** (`RADIO`) y van fuera del cuerpo.
- **Esquivar, saltar y agacharse cuentan para la nota.** Precisión = (Perfecto + 0,7·Bien + 0,4·Vale + obstáculos superados) / (notas + obstáculos + trampas tocadas + 0,25·golpes al aire). Letras S ≥ 95, A ≥ 85, B ≥ 70, C ≥ 50 y D.
- **La figura tiene que caber entera.** No se empieza si no se ven los tobillos.
- **Rosa como color del modo** (Bailar turquesa, Tocar dorado). Las tres páginas usan el molde de Bailar y Tocar. Sus colores cuelgan de `body.luchar` en `luchar.css`, nunca de `styles.css`.
- **Aire de recreativa de los 90 con arte propio.** Seis escenarios que rotan sin repetirse hasta haber salido todos.
- **Quién sale en pantalla.** Se elige antes de jugar entre luchador (por defecto), luchadora y tu imagen (`figura` en `luchar-ajustes.js`). Los luchadores son dibujos propios (`img/luchar-luchador.webp` y `img/luchar-luchadora.webp`) cortados en piezas. Solo cambian lo que se ve, porque los golpes se miden siempre con los puntos de quien juega. Los luchadores salen más pequeños y estrechos que «Mi imagen» (`FIGURA.altoLuchador` y `porte`), para que no tapen los círculos. Con ellos no se pide la máscara al detector, y la calidad automática que se mide así no se guarda para «Mi imagen».
- **La imagen de la cámara no sale del equipo ni se guarda.** La CSP de `luchar.html` no permite conexiones externas y no se relaja.
- **Sin destellos.** Ningún cambio brusco de brillo en más de un cuarto de la pantalla. Con `prefers-reduced-motion` no hay sacudida, empujón ni balanceo.

**Cantidad de golpes.** Se elige al crear la canción (`densidad`: `suave`, `normal`, `intenso`) y es distinta del nivel, que se elige al jugar. Con `normal` la coreografía es la de siempre. Los huecos por mano y por pierna (`HUECO_MANO`, `HUECO_PATADA`) no se tocan nunca. El tempo escrito a mano va de 40 a 240 y es de cada canción.

**Partida de varias canciones.** El nombre se pide una vez, se puede cambiar entre canciones y cada puntuación se guarda sola. La cámara y el detector siguen encendidos entre canciones. Una canción que no se abre se salta y no se registra.

**Detector.** MediaPipe (unos 20 MB en `stepmania-web/js/luchar-lib/`) se guarda en la caché `sincro-detector-v1`, que no depende de `CACHE_VERSION` para no bajarlo en cada versión. Si cambian esos archivos se sube ese número en `luchar-descarga.js` y en `sw.js`.

**Probar sin cámara.** `luchar.html?demo` juega solo, y `&escenario=<id>` fija el escenario (`puerto`, `dojo`, `gimnasio`, `mercado`, `feria`, `volcan`). Necesita una canción en la biblioteca y no guarda la partida.

---

## Constantes canónicas (resumen)

Toda decisión de timing/densidad está validada contra código fuente abierto:

- **StepMania 5.1** (`stepmania-5_1-new/`): `Stream = NPS/7` (`NoteDataUtil.cpp:1142`), `voltage_window = 8 beats` (`NoteDataUtil.cpp:1023`), PredictMeter formula (`Steps.cpp:235`). Validación de nuestros caps: Beginner ≈ meter 2, Challenge ≈ 13-14.
- **`scan-chart` de Geomitron** (https://github.com/Geomitron/scan-chart): HOPO threshold `.chart` = `floor((65/192)·resolution)` = 65 ticks a res 192. Reglas de natural HOPO en `natural-hopo.ts`.
- **YARG.Core** (https://github.com/YARC-Official/YARG.Core): `HopoLeniency=80ms`, `StrumLeniency=50ms`, `MaxWindow=140ms` (±70ms hitbox). Nuestras windows (45/90/135 ms) son más estrictas pero entran dentro del 140ms.

**Importante**: ni CH ni YARG auto-generan charts por dificultad — todas las dificultades son creadas a mano. Nuestra calibración GH se basa en análisis estadístico de GH 1/2/3 + guías comunitarias `diff_guitar` 0-6 + validación cruzada con SM5 PredictMeter.

---

## Cómo usar

Doble click sobre los `.html` los abre en el navegador. Dos modos de entrada:

- **Web pública / SEO**: `index.html` (landing) → CTAs al shell SPA (`app.html#/stepmania-play`, etc.). Sirve `play.movimientofuncional.app/`.
- **App instalada (PWA)**: manifest abre `app.html#/play` (dashboard). Shell envuelve los 12 HTMLs vía iframe + hash routing.

Puntos de entrada sin shell (debug, link directo):
- `play.html` → dashboard.
- `stepmania-play.html` / `gh-play.html` (con hash `#library` para abrir biblioteca).
- `autostepper.html` / `gh-autostepper.html` → generadores.
- `test-pad.html` → diagnóstico.
- `tutorial.html`, `calibration.html`.

Para los Python: `python test_pad.py` desde PowerShell (Python 3.x estándar, sin paquetes).

Para tests: `pnpm install` → `pnpm test` (~7 s, 585 tests). Ver sección Tests.

---

## Estado de StepMania 5 local

- **Instalado en**: `C:\Games\StepMania 5`
- **Config**: `C:\Users\HP\AppData\Roaming\StepMania 5\Save\`
  - `Keymaps.ini`: alfombra mapeada a Joy1 (Up=B1, Down=B2, Left=B3, Right=B4).
  - `Preferences.ini`: `LastSeenInputDevices=...|RedOctane USB Pad|...`, `AutoMapOnJoyChange=1`.
- **Canciones**: `C:\Games\StepMania 5\Songs\` (los ZIPs del autostepper se descomprimen aquí).

---

## Despliegue

- **Dominio**: `play.movimientofuncional.app` (subdominio MF). El antiguo `stepmania.movimientofuncional.app` se retiró tras el rebrand.
- **Credenciales FTP**: en `.env.local` (raíz). **Nunca commitear** — ignorado por `.gitignore`.
- **Script**: `bash scripts/deploy.sh` (curl, cero deps). Lee `.env.local` y sube **todos los archivos versionados en git** excepto los que matchean `EXCLUDE_REGEX` (**todos los `.md`** en cualquier carpeta, incluidos `README.md`, `CLAUDE.md`, `PROJECT-DETAILS.md`, `DESIGN.md`, `PLAN-*.md` y `docs/`, desde el 15-nov-2026; `LICENSE`, `package.json` / `pnpm-lock.yaml` / `vitest.config.mjs`, scripts `*.py`, fuentes `*.png`, y dirs no-prod: `scripts/`, `tests/`, `design-system/`, `stepmania-5_1-new/`, `.claude/`, `.husky/`, `node_modules/`).
- **Conexión FTPS verificada (2026-10-29)**: el script usa FTP explícito sobre TLS (`--ssl-reqd`) y valida el certificado del servidor. Hostinger presenta su comodín `*.hstgr.io` y no un certificado de nuestro dominio, así que la URL usa `FTP_TLS_NAME` (opcional en `.env.local`, por defecto `hstgr.io`) y `--connect-to` dirige la conexión a `FTP_HOST`. Las credenciales llegan a curl por la entrada estándar (`-K -`) y nunca como argumento. **Prohibido volver a añadir `-k`**. Antes tapaba un error de nombre de certificado (no de OCSP, como decía el comentario) mientras la contraseña viajaba en claro.
- **`bash scripts/deploy.sh --check`**: prueba la conexión (TLS, certificado, login y listado remoto) sin subir nada. El deploy normal hace la misma prueba antes de empezar y se para si falla, indicando si el problema es de certificado, de credenciales o de red.
- **Ventaja**: añadir un asset nuevo solo requiere `git add` + commit — el deploy lo recoge automáticamente.
- **Anti-leak**: si añades un archivo cuyo path matchea un prefijo excluido (p.ej. `notas.md` en raíz, `.py` en raíz), NO se sube.
- **CRÍTICO**: bumpear `CACHE_VERSION` en `sw.js` en cada deploy que cambie archivos del precache. Sin bump, los clientes con SW antiguo siguen sirviendo desde caché y los fixes nunca llegan. Versión al 2026-12-31: `'sincro-v103'` (patadas laterales de Luchar).
- **Versión en las direcciones (2026-12-24)**: los HTML piden el JS y el CSS de `stepmania-web/` con `?v=N`, el mismo número que `CACHE_VERSION`. El HTML llega de la red y el JS de la caché, así que sin esa versión quien tuviera el SW anterior recibía HTML nuevo con JS viejo hasta pulsar «Actualizar ahora». Al bumpear hay que cambiar también el `?v=` de todos los HTML. `tests/asset-version.test.mjs` falla si alguno se queda atrás o si falta en el precache.
- **Orden de subida**: `deploy.sh` sube primero los recursos, luego los HTML y `sw.js` el último. Si falla algún archivo, se para antes de la tanda siguiente, termina con código 1 y avisa de que hay que repetirlo enseguida, porque la web queda con archivos nuevos y anteriores mezclados.

---

## Tests

Suite con **Vitest**. Filosofía: testeamos lo matemáticamente verificable sin navegador; lo demás (render, Web Audio, Gamepad, IndexedDB) se valida jugando. **Total: 585 tests en 42 archivos, ~7 s.**

- `tests/parser.test.mjs` — 23 tests del parser `.ssc/.sm`.
- `tests/difficulty-tiers.test.mjs` — 23 tests del filtrado por dificultad.
- `tests/audio-metadata.test.mjs` — 27 tests del parser ID3/FLAC.
- `tests/mat-layout.test.mjs` — 11 tests de detección de diagonales.
- `tests/sm-flow.test.mjs` — 24 tests del flow biomecánico.
- `tests/scores.test.mjs` — 49 tests del sistema de scores (helpers puros, más `dbRunsClearForSongByGame` con un IndexedDB mínimo en memoria).
- `tests/radar.test.mjs` — 28 tests del Groove Radar.
- `tests/audio-pipeline.test.mjs` — 14 tests: respuesta en frecuencia de `bassEmphasize` (8) + detector de saltos de volumen `detectLevelJump` (6).
- `tests/zip.test.mjs` — 11 tests del ZIP: ida y vuelta con tilde y ñ, marca UTF-8, lista vacía y rechazo de datos que no son ZIP.
- `tests/backup.test.mjs` — 10 tests de la importación de la copia de seguridad de baile (`normalizeImportedCharts`, `validateBackupMeta`).
- `tests/gh-backup.test.mjs` — 19 tests de la copia de seguridad de guitarra, incluidos los topes del lector de ZIP.
- `tests/pwa-bootstrap.test.mjs` — 10 tests del bloqueo de páginas del motor en dispositivos no compatibles.
- `tests/lane-remap.test.mjs` — 12 tests del reparto de las flechas a 4, 6 u 8 carriles.
- `tests/hold-ticks.test.mjs` — 5 tests de los puntos por mantener una nota larga.
- `tests/gh-chart.test.mjs` — 20 tests de la lectura de partituras `.chart` (tempos, desfase, HOPO y audio).
- `tests/gh-judge.test.mjs` — 11 tests del margen entre rasgueo y traste.
- `tests/gh-star-power.test.mjs` — 4 tests de Star Power por frase completa.
- `tests/gh-run-colors.test.mjs` — 3 tests del ranking por número de colores.
- `tests/gh-generated-hopos.test.mjs` — 3 tests de las notas HOPO generadas en Experto.
- `tests/sm-tempo.test.mjs` — 4 tests de los pulsos y `#BPMS` con varios tempos.
- `tests/asset-version.test.mjs` — 4 tests de la versión en las direcciones de JS y CSS y del precache.
- `tests/luchar-*.test.mjs` — 259 tests en 21 archivos: reglas y puntuación, coreografías y cantidad de golpes, base de datos y copia de seguridad, partida de varias canciones, mejor marca, detector, calidad, vigía, vista y escenarios. `luchar-autostepper` y `luchar-biblioteca` cargan la página real sobre un DOM mínimo.

**Doble export CJS** en archivos source para que Vitest pueda `import`: `if (typeof module !== 'undefined' && module.exports) module.exports = api;` al final del módulo (ver `parser.js:275-289`, `difficulty-tiers.js:259-274`).

**NO se testea** (decisión consciente): render del canvas, Service Worker, wrappers IndexedDB, gamepad polling, Web Audio playback.

---

## PWA

- **`manifest.webmanifest`**: `start_url: /app.html#/play`, `display: standalone`, `theme_color: #00bec8`, 4 shortcuts.
- **`sw.js`** (raíz, scope `/`):
  - `install`: precache del shell estático (lista en `PRECACHE_URLS`). **NO** llama a `self.skipWaiting()` adrede — el SW nuevo queda en `waiting` hasta que el usuario lo confirme.
  - HTML navigation: network-first con fallback inteligente por ruta (shell SPA → `/app.html`, otras → `/index.html`).
  - CSS/JS/iconos same-origin: cache-first.
  - Range requests: passthrough (no romper audio segmentado).
  - `message: SKIP_WAITING`: handler para que el cliente fuerce la activación cuando el usuario pulse "Actualizar ahora".
  - `CACHE_VERSION` debe bumpearse en cada deploy con cambios en precache.
- **Headers HTTP**: `sw.js` y `*.html` con `Cache-Control: no-cache`; `manifest.webmanifest` con `Content-Type: application/manifest+json`.

Cada HTML inyecta en `<head>` link al manifest, theme-color, icon SVG, apple-touch-icon, y `pwa-bootstrap.js`.

### Flujo de update manual (toast persistente, 2026-05-18)

Hasta v87 el SW se auto-activaba en segundo plano (`skipWaiting` + `clients.claim`). Daba sensación de "refresh fantasma" durante partidas (favicon parpadeando + precache re-fetcheándose). Ahora el flujo es:

1. `pwa-bootstrap.js` detecta `updatefound` o un `reg.waiting` existente al cargar y dispara `sincro-pwa-update-available`.
2. Muestra un toast bottom-right persistente "✨ Nueva versión disponible · [Actualizar ahora]". **No se puede descartar** — adrede, evita que el usuario quede en versión antigua sin enterarse.
3. Al pulsar: `swRegistration.waiting.postMessage({type:'SKIP_WAITING'})` → SW activa → dispara `controllerchange` → `location.reload()` controlado.
4. Si la página corre dentro del shell SPA (iframe, `inShell=true`), suprime su propio toast y su propio listener de `controllerchange`. El que gestiona el reload es el contexto **top-level** (app.html, o cualquier HTML abierto directo, `inShell=false`) vía su **propia instancia** de `pwa-bootstrap.js` — **no hay handler separado en app.html**. Así solo queda un único listener activo y no hay doble reload.
5. **Guard anti-parpadeo (2026-05-29, v91)**: el listener de `controllerchange` solo recarga si ya había controlador al cargar (`hadController`) o si el usuario pulsó "Actualizar ahora" (`userTriggeredUpdate`, marcado en `applyUpdate` ANTES del `SKIP_WAITING`). `sw.js` mantiene `self.clients.claim()` en `activate`; en la PRIMERA instalación eso dispara un `controllerchange` espontáneo que, sin este guard, provocaba un `location.reload()` involuntario al abrir la PWA por primera vez (el "parpadeo"). v88 quitó `skipWaiting` pero NO `clients.claim`, dejando vivo ese reload.

API pública: `window.SincroPWA.applyUpdate()` por si algún HTML quiere ofrecer un botón propio.

---

## Pendiente / ideas futuras

- Pitch-aware fret assignment en `gh-autostepper.html` (FFT + low→Verde, high→Naranja).
- Generación de banner/background art automática (bloqueado por CORS — requiere proxy o backend).
- Update mode: re-generar charts conservando BPM/offset que el usuario afinó a mano.
- Modo couple/double y edit mode (no replicados desde StepMania nativo).
- Tap notes (fret 6) y open notes (fret 7) explícitos en `gh-autostepper.html`.
- Considerar simplificar timing windows GH a hitbox único ±70 ms (más fiel a CH/YARG).

---

## Índice de PROJECT-DETAILS.md

Para detalles profundos consulta [PROJECT-DETAILS.md](./PROJECT-DETAILS.md):

- **Detalles por archivo HTML** — lifecycle async, guards de pausa, navToken, decisiones de UI por archivo.
- **Detalles por módulo JS** — `core.js`, `audio-metadata.js` (synchsafe ints, UTF-16 NUL post-decode), `sm-flow.js`, `gh-db.js`.
- **Hardware: mapeos físicos** — alfombra/guitarra defaults, discriminación strum vs whammy, selección de gamepad en 3 capas (regex blacklist).
- **Algoritmos** — audio pipeline paso a paso, filtrado por dificultad pseudocódigo.
- **IndexedDB schema y helpers** — store `runs`, helpers puros (`chartIdOf`, `sanitizePlayerName`, `rankRuns`, `bestRunPerPlayer`).
- **Constantes canónicas (extractos)** — fórmulas SM5 PredictMeter, reglas natural HOPO, valores YARG.Core preset.
- **Historial de decisiones y reverts** — multi-banda revertida (2026-05-15), recalibración tiers (2026-05-12 dos pasadas), eliminación overlay táctil, fix UTF-16 v25.
- **Shell SPA y PWA detallado** — rutas, bloqueo no-compatibles, estrategia SW completa.
- **Tests por archivo** — qué cubre cada `.test.mjs`, doble export CJS, qué NO se testea.
