# Protocolo de los juegos propios del hub

Cómo se conecta un juego hecho para el Centro Multimedia (Bingo, Preguntas, Esquiva, Lanza, Karaoke, Bombas, Carreras, Fiesta, Sopa de letras, Tertulia, Trío Elemental, Impostor, Pasatiempos) con los celulares.

## Dónde vive y cómo se abre
- Un archivo por juego en la raíz del proyecto: `<id>.html` (junto a `index.html`), autocontenido (HTML + CSS + JS en el mismo archivo, sin recursos de internet).
- Ids permitidos por el servidor: `bingo`, `preguntas`, `esquiva`, `lanza`, `bombas`, `carreras`, `fiesta`, `karaoke`, `sopa`, `tertulia`, `trio`, `impostor`, `pasatiempos` (`CUSTOM_GAMES` en `server.py`).
- El hub lo abre con `/api/launch {"id":"<id>"}` como ventana de Brave `--app=http://127.0.0.1:19870/<id>.html`, a **pantalla completa 1366×768** (Intel HD 6000, 4 GB RAM). Para juegos locales el hub muestra antes su «sala de jugadores».
- Recursos compartidos que sí se pueden usar: `/assets/fonts/outfit-latin-wght.woff2` (fuente Outfit, `font-weight: 100 900`). Todo lo demás (imágenes, sonidos) se dibuja o sintetiza en el propio archivo (Canvas, SVG, emoji, WebAudio).
- Desplegar: `.\deploy.ps1 -Files <id>.html` (no hace falta reiniciar el servicio).

## WebSocket del juego
```js
const ws = new WebSocket(`ws://${location.host}/ws?role=game&app=<id>`);  // reconectar cada 1 s si se cierra
```
Solo se acepta desde el propio Mac (127.0.0.1).

### Lo que recibe el juego (JSON)
| `t` | Campos | Significado |
|---|---|---|
| `hello` | `slots: [1,3,…]` | Celulares conectados al abrir el juego |
| `join` / `leave` | `slot` | Un celular entra o sale (también al reconectar) |
| `stick` | `slot, lx, ly, rx, ry` | Cruceta/joystick o **inclinación del celular**; valores -1…1, `ly < 0` = arriba |
| `act` | `slot, act, down` | Botones: `fire`, `jump`, `weapon`, `zoom`, `start` (START), `select` (PAUSA)… |
| `custom` | `slot, data` | Respuesta de la interfaz que el juego puso en el celular (ver abajo) |

### Lo que envía el juego
```js
ws.send(JSON.stringify({ t: "to_pad", slot: 2, data: { ui: "message", text: "¡Tu turno!" } }));  // slot 0 = todos
```
`data` puede llevar además: `buzz` (vibración: ms o patrón `[80,40,80]`), `toast` (aviso corto), `patch` (objeto que se mezcla con la interfaz actual sin redibujar desde cero, p. ej. `{patch:{last:42, lastLabel:"N-42"}}`).

### Interfaces del celular (`data.ui`)
| `ui` | Campos que manda el juego | Lo que responde el celular (`custom.data`) |
|---|---|---|
| `message` | `emoji, text, sub` | — |
| `quiz` | `question?, options: [2-4 textos], locked?, result?: "correct"\|"wrong", points?, score?` | `{kind:"answer", choice: i}` (una vez; el celular se bloquea solo) |
| `bingo` | `card: [25 números por filas, columnas B I N G O, índice 12 = casilla libre], marked?: [índices], last?, lastLabel?` | `{kind:"mark", idx, on}` y `{kind:"bingo"}` |
| `tilt` | `title, hint, button?` (texto del botón de acción) | Movimiento como `stick` (`lx`, `ly`) por inclinación — o cruceta si el celular no tiene modo seguro — y `act fire` si hay botón |
| `swipe` | `emoji, hint, turn?: bool, waitText?` | `{kind:"throw", dx, dy, speed, curva}` — `dx, dy` normalizados por la altura del área (`dy < 0` = hacia arriba), `speed` en px/ms (0…3), `curva` = cuánto giró el dedo de principio a fin en radianes (+ = terminó girando a la derecha; 0 si fue recto o muy corto) |
| `buttons` | `title?, sub?, buttons: [{id, label, emoji, color}]` (máx. 6) | `{kind:"button", id}` al primer toque |
| `pad` | `title?, buttons: [{act, label, emoji}]` (máx. 3; `act` = `fire` \| `jump` \| `weapon` \| `zoom`) | Mando de acción: cruceta o joystick (el jugador elige) → `stick` (`lx, ly`); cada botón → `act` con `down: true/false` (se puede mantener apretado). Mismo `pad` repetido = no se redibuja |
| `mic` | `title?, sub?` | Botón «🎤 Activar micrófono» (pasa al modo seguro si hace falta) → `{kind:"mic", ok, error?}`; si el micrófono ya estaba activo responde `ok:true` al instante |
| `sing` | `title, role: "singer"\|"listen", line, next, fb?, score?` | Letra grande (línea actual y siguiente). Con `role:"singer"` y micrófono activo manda `{kind:"voz", f0, cl, db}` cada 80 ms: tono en Hz (0 = sin nota), claridad 0-1 y volumen en dB. **El audio no sale del celular** |
| `text` | `title, button?, placeholder?, sub?, buttons?` (respuestas rápidas, máx. 6), `sent?` (lo que ya mandó), `lines?` (hasta 12 renglones: lo ya escrito o las pistas) | Botón que abre el teclado del celular (con su micrófono se puede dictar) → `{kind:"text", text}` (máx. 120 caracteres); cada botón rápido → `{kind:"button", id}` |
| `tarjeta` | `text` (grande), `title?, emoji?, lines?` (máx. 5, p. ej. palabras prohibidas), `sub?, color?, buttons` (máx. 6, al lado) | `{kind:"button", id}` al primer toque. Para mostrar en grande una pregunta o una palabra secreta |
| `tvotos` | `title?, sub?, buttons` (hasta 14, en rejilla de 4 columnas), `chosen?` (id del botón elegido, se marca) | `{kind:"button", id}`. Para votar entre muchas personas (Tertulia con 7 o más) |
| `sopa` | `id` (cambia = otro tablero), `n`, `letras` (n×n, por filas), `palabras`, `hallado: [0\|jugador…]`, `lineas: [[f1,c1,f2,c2,jugador]]` (0 = gris), `dorada` (índice), `pista: [[f,c]]`, `titulo`, `equipo`, `puntos`, `bloqueo?` (texto que tapa la sopa) | Mientras arrastra: `{kind:"drag", a:[f,c], b:[f,c]}` (~8 por segundo; sin `a`/`b` = soltó). Al soltar: `{kind:"sel", a, b}`. El dedo se ajusta solo a la recta más cercana (horizontal, vertical o diagonal). Mismo `id`/`letras` = no se redibuja (no corta el arrastre) |
| `sudoku` | `id` (cambia = otro tablero), `n` (4, 6 o 9), `br`, `bc` (filas y columnas de cada cuadro), `celdas` (0 = vacía), `dueno` (0 = dada, -1 = ayuda, jugador), `titulo, puntos, equipo, faltan`, `frio?` (castigado: teclado apagado), `bloqueo?` (texto que tapa el tablero) | Se toca una casilla vacía y luego un número: `{kind:"num", i, v}` |
| `cruci` | `id, w, h`, `mapa` (w×h: `#` = negra, `·` = sin destapar, o la letra; **las letras que faltan no viajan al celular**), `nums: [[idx, num]]`, `palabras: [{num, dir: "h"\|"v", pista, len, celdas, dueno}]`, `sel` (la elegida), `titulo, puntos, equipo, frio?, bloqueo?` | Tocar una pista o una casilla: `{kind:"pick", p}`; «Escribir la palabra» abre el teclado: `{kind:"text", text}` |

Reenviar la interfaz que corresponde a un celular cuando llega su `join` (puede ser una reconexión) y al recibir `hello`; conviene repetirla ~1 s y ~3 s después, porque el celular borra la interfaz al cambiar de app (p. ej. de la sala de jugadores al juego).

En todos los juegos propios la barra del celular muestra **▶ START** y **⏸ PAUSA** (llegan como `act` `start` / `select`), y el botón 🏠 cierra el juego.

## Jugadores
| Slot | Nombre | Avatar | Color |
|---|---|---|---|
| 1 | Oso | 🐻 | `#3b82f6` |
| 2 | Ardilla | 🐿️ | `#ef4444` |
| 3 | Ratón | 🐭 | `#22c55e` |
| 4 | Burro | 🫏 (si no se ve: 🐴) | `#eab308` |

Usar los nombres, no «J1-J4». Permitir entrar a mitad de partida. El botón 🏠 del celular cierra el juego desde el servidor: el juego no necesita botón de salir.

## Estilo
- Tema oscuro como el hub, fuente Outfit, textos grandes (se ve a 2-3 m en una pantalla de 13"): lo importante ≥ 28 px.
- Español neutro/colombiano, frases cortas y amables. Sin violencia gráfica.
- Sonidos con WebAudio. **Voz:** `/assets/voz.js` (`CMVoz.decir(texto, {rapidez})`, `CMVoz.precargar([...])`, `CMVoz.callar()`, `CMVoz.ctx()`): voz natural de Piper generada en el Mac y guardada (sin internet); si falla usa `speechSynthesis`.
- **Música de fondo:** `/assets/musica-fondo.js` (`CMMusica.GENEROS`, `poner(id)`, `apagar()`, `estado()`, `alCambiar`): canciones del catálogo del Karaoke (`/assets/canciones.js`) bajadas de YouTube la primera vez; se baja sola mientras habla `CMVoz`. Cargar `/assets/canciones.js`, `/assets/voz.js` y `/assets/musica-fondo.js` en ese orden antes del script del juego.
- 60 fps en la HD 6000: Canvas 2D o DOM sencillo, sin filtros pesados ni imágenes grandes.
