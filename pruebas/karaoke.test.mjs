// Pruebas del Karaoke con puntaje (karaoke.html) y del detector de tono del celular (mando.html).
// Ejecutar desde la raíz del proyecto:  node --test pruebas/karaoke.test.mjs
// Se prueba la lógica pura que está entre «// <logica>» y «// </logica>» (karaoke.html)
// y entre «// <tono>» y «// </tono>» (mando.html).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../karaoke.html", import.meta.url), "utf8");
const bloque = html.match(/\/\/ <logica>\n([\s\S]*?)\/\/ <\/logica>/);
if (!bloque) throw new Error("No se encontró el bloque // <logica> … // </logica> en karaoke.html");
const catalogo = readFileSync(new URL("../assets/canciones.js", import.meta.url), "utf8");
const K = new Function(`${catalogo}\n${bloque[1]}
return { GENEROS, CANCIONES, CATALOGO, JUGADORES, NIVELES_VOZ, urlBusqueda, normalizar, claveCancion, claveKaraoke,
  cancionesDe, alAzar, moverEnCuadricula, segmentosDe, segmentoEn, siguienteSegmento, palabrasCantadas, cromaDe, cromaCerca,
  muestraDeVoz, umbralDe, coincidencia, puntuarLinea, puntajeFinal, estrellas, fraseFinal, mensajeLinea,
  agregarAlRanking, tablaRanking, sugerirTurno, AN, AN_HOP, fftPlan, analizarTramo, actividadVocal, melodiaLimpia,
  notasDe, desfaseLetra, silabas, tiemposPalabras, distanciaTono, calidadTono, puntuarLineaMelodia, doradaLograda, bonos,
  vistaLetra, MAX_JUG, MAX_VOCES, slotValido, colaTurnos, listaNombres, armarCantantes, marcadorMenu, ordenResultado };`)();
// Los 12 puestos compartidos (assets/jugadores.js), para comparar con la tabla de respaldo del karaoke
const jugadoresJs = readFileSync(new URL("../assets/jugadores.js", import.meta.url), "utf8");
const CMJ = new Function("window", `${jugadoresJs}\nreturn window.CMJugadores;`)({});

const mando = readFileSync(new URL("../mando.html", import.meta.url), "utf8");
const bloqueTono = mando.match(/\/\/ <tono>[^\n]*\n([\s\S]*?)\/\/ <\/tono>/);
if (!bloqueTono) throw new Error("No se encontró el bloque // <tono> … // </tono> en mando.html");
const { detectarTono } = new Function(`${bloqueTono[1]}\nreturn { detectarTono };`)();

// ------------------------------------------------------------------------------------------------
// Catálogo
// ------------------------------------------------------------------------------------------------
test("el catálogo tiene al menos 150 canciones en los 14 géneros, sin repetir", () => {
  assert.ok(K.CATALOGO.length >= 150, `solo hay ${K.CATALOGO.length} canciones`);
  assert.equal(K.GENEROS.length, 14);
  for (const g of K.GENEROS) assert.ok(K.cancionesDe(g.id).length >= 15, `${g.nombre} tiene pocas canciones`);
  const claves = K.CATALOGO.map(K.claveCancion);
  assert.equal(new Set(claves).size, claves.length, "hay canciones repetidas");
});

test("plan B: la búsqueda de YouTube pide la versión karaoke y no deja apóstrofos", () => {
  const u = K.urlBusqueda({ titulo: "Can't Help Falling in Love", artista: "Elvis Presley" });
  assert.ok(u.startsWith("https://www.youtube.com/results?search_query="));
  assert.match(decodeURIComponent(u), /karaoke Can't Help Falling in Love Elvis Presley con letra/);
  assert.ok(!u.includes("'"));
});

test("claveKaraoke es igual a karaoke_key() del servidor (archivo de la canción guardada)", () => {
  assert.equal(K.claveKaraoke("Carlos Vives", "La Gota Fría"), "carlos-vives-la-gota-fria");
  assert.equal(K.claveKaraoke("Céline Dion", "My Heart Will Go On"), "celine-dion-my-heart-will-go-on");
  assert.equal(K.claveKaraoke("Rubén Blades", "Pedro Navaja"), "ruben-blades-pedro-navaja");
  assert.equal(K.claveKaraoke("A".repeat(60), "B".repeat(60)).length, 90);
  assert.equal(K.claveKaraoke("", "¿?"), "cancion");
});

test("moverEnCuadricula: arriba desde la primera fila sale a los géneros", () => {
  assert.deepEqual(K.moverEnCuadricula(1, "arriba", 10, 3), { fuera: "arriba" });
  assert.deepEqual(K.moverEnCuadricula(4, "arriba", 10, 3), { i: 1 });
  assert.deepEqual(K.moverEnCuadricula(7, "abajo", 10, 3), { i: 9 });
  assert.deepEqual(K.moverEnCuadricula(0, "izq", 10, 3), { i: 0 });
});

test("alAzar evita repetir la última canción si hay otras", () => {
  const lista = K.cancionesDe("boleros");
  const ultima = lista[0];
  for (let k = 0; k < 20; k++) assert.notEqual(K.alAzar(lista, () => 0, ultima), ultima);
  assert.equal(K.alAzar([], Math.random), null);
});

// ------------------------------------------------------------------------------------------------
// Letra sincronizada
// ------------------------------------------------------------------------------------------------
const LRC = [
  { t: 12, text: "Primera línea de la canción" },
  { t: 15.5, text: "Segunda" },
  { t: 19, text: "" },                       // pausa instrumental
  { t: 40, text: "Tercera después del solo" },
  { t: 44, text: "Última" },
];

test("segmentosDe: cada línea dura hasta la siguiente; la línea vacía marca la pausa", () => {
  const s = K.segmentosDe(LRC, 52);
  assert.deepEqual(s.map(x => x.text), ["Primera línea de la canción", "Segunda", "Tercera después del solo", "Última"]);
  assert.deepEqual(s.map(x => [x.t0, x.t1]), [[12, 15.5], [15.5, 19], [40, 44], [44, 50]]);
  // Sin línea vacía después, una línea no dura más de 10 s
  const largo = K.segmentosDe([{ t: 0, text: "a" }, { t: 30, text: "b" }], 40);
  assert.equal(largo[0].t1, 10);
  // Desordenadas o con basura
  assert.deepEqual(K.segmentosDe([{ t: 5, text: "b" }, null, { t: 1, text: "a" }, { t: NaN, text: "x" }], 9).map(x => x.text), ["a", "b"]);
});

test("segmentoEn y siguienteSegmento encuentran la línea que suena y la que viene", () => {
  const s = K.segmentosDe(LRC, 52);
  assert.equal(K.segmentoEn(s, 5), -1);
  assert.equal(K.segmentoEn(s, 12), 0);
  assert.equal(K.segmentoEn(s, 18.9), 1);
  assert.equal(K.segmentoEn(s, 25), -1);           // solo de guitarra
  assert.equal(K.siguienteSegmento(s, 25), 2);
  assert.equal(K.segmentoEn(s, 49), 3);
  assert.equal(K.siguienteSegmento(s, 49), -1);
});

test("palabrasCantadas pinta las palabras a medida que avanza la línea", () => {
  const seg = { t0: 10, t1: 14, text: "uno dos tres cuatro" };
  assert.equal(K.palabrasCantadas(seg.text, 10, seg), 0);
  assert.equal(K.palabrasCantadas(seg.text, 13.4, seg), 4);
  const mitad = K.palabrasCantadas(seg.text, 11.7, seg);
  assert.ok(mitad >= 1 && mitad <= 3, `a la mitad van ${mitad}`);
});

// ------------------------------------------------------------------------------------------------
// Puntaje
// ------------------------------------------------------------------------------------------------
function espectro(picos, sr = 48000, fft = 8192) {
  const dbs = new Float32Array(fft / 2).fill(-120);
  for (const [hz, db] of picos) dbs[Math.round(hz / (sr / fft))] = db;
  return dbs;
}

test("cromaDe: un La (440 Hz) y un Do (261,6 Hz) caen en su nota", () => {
  const c = K.cromaDe(espectro([[440, -10]]), 48000, 8192);
  assert.equal(c[9], 1);
  assert.ok(c.filter((v, k) => k !== 9).every(v => v < 0.01));
  const c2 = K.cromaDe(espectro([[261.63, -10], [329.63, -16]]), 48000, 8192);
  assert.equal(c2[0], 1);
  assert.ok(c2[4] > 0.4 && c2[4] < 0.6, "el Mi suena más bajito");
  assert.deepEqual(K.cromaDe(new Float32Array(4096).fill(-Infinity), 48000, 8192), new Array(12).fill(0));
});

test("cromaCerca promedia lo que sonaba justo antes", () => {
  const cuadros = [{ t: 1, c: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, { t: 1.2, c: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0] }];
  assert.deepEqual(K.cromaCerca(cuadros, 1.25).map(v => +v.toFixed(2)), [0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0]);
  assert.equal(K.cromaCerca(cuadros, 5), null);
});

test("muestraDeVoz: voz clara y fuerte cuenta; susurro, ruido o grito fuera de rango no", () => {
  const la = K.muestraDeVoz({ f0: 440, cl: 0.9, db: -20 }, -40);
  assert.equal(la.voz, true); assert.equal(la.pc, 9); assert.equal(Math.round(la.midi), 69);
  assert.equal(K.muestraDeVoz({ f0: 440, cl: 0.9, db: -50 }, -40).voz, false);
  assert.equal(K.muestraDeVoz({ f0: 440, cl: 0.3, db: -20 }, -40).voz, false);
  assert.equal(K.muestraDeVoz({ f0: 2000, cl: 0.9, db: -20 }, -40).voz, false);
  assert.equal(K.muestraDeVoz({}, -40).voz, false);
});

test("umbralDe: un poco más fuerte que la música que le llega al celular", () => {
  assert.equal(K.umbralDe([]), -48);
  assert.equal(K.umbralDe(new Array(50).fill(-40)), -32);
  assert.equal(K.umbralDe(new Array(50).fill(-90)), -52);
  assert.equal(K.umbralDe(new Array(50).fill(-5)), -22);
});

test("coincidencia: la nota exacta vale más que la vecina", () => {
  const croma = [0.2, 0, 0, 0, 0, 0, 0, 0, 0.5, 1, 0.1, 0];
  assert.equal(K.coincidencia(9, croma), 1);
  assert.equal(K.coincidencia(10, croma), 0.7);
  assert.equal(K.coincidencia(-1, croma), 0);
  assert.equal(K.coincidencia(3, null), 0);
});

const canta = (n, midi, match, ruido = 0) => Array.from({ length: n }, (_, k) => ({ voz: true, midi: midi + (k % 2 ? ruido : 0), match }));
const calla = n => Array.from({ length: n }, () => ({ voz: false, midi: null, match: 0 }));

test("puntuarLinea: cantar a tiempo, afinado y firme da casi 100; callar da 0", () => {
  const bien = K.puntuarLinea(canta(30, 64, 1));
  assert.ok(bien.total >= 95, `bien = ${bien.total}`);
  assert.equal(K.puntuarLinea(calla(30)).total, 0);
  assert.equal(K.puntuarLinea(canta(2, 64, 1)), null, "con menos de 3 medidas no se califica");
  const desafinado = K.puntuarLinea(canta(30, 64, 0.3, 3));
  assert.ok(desafinado.total < bien.total - 30, `desafinado = ${desafinado.total}`);
  const medio = K.puntuarLinea([...canta(10, 64, 1), ...calla(20)]);
  assert.ok(medio.presencia > 0.6 && medio.presencia < 0.7, "cantó un tercio de la línea");
});

test("puntajeFinal: curva amable, detalle por categoría y sin puntaje si casi no hubo micrófono", () => {
  const l = t => ({ total: t, presencia: t / 100, tono: t / 100, firmeza: t / 100 });
  const f = K.puntajeFinal([l(50), l(50), l(50), null]);
  assert.equal(f.puntos, 57);
  assert.equal(f.tiempo, 50);
  assert.equal(K.puntajeFinal([l(90), l(90)]), null);
  assert.equal(K.puntajeFinal([l(100), l(100), l(100)]).puntos, 100);
  assert.equal(K.puntajeFinal([l(0), l(0), l(0), l(0)]), null, "si no se oyó la voz: sin puntaje, no un 0");
});

test("calibración: una sola nota saca menos que seguir la melodía (datos de «La camisa negra»)", () => {
  // Coincidencias promedio medidas con la canción real (ver karaoke.html: AFINA_BASE)
  const linea = match => K.puntuarLinea(Array.from({ length: 40 }, (_, k) => ({ voz: true, midi: 60 + (k % 8 < 4 ? 0 : 2), match }))).total;
  const monotono = linea(0.51), melodia = linea(0.66), conErrores = linea(0.63);
  assert.ok(monotono <= 60, `una sola nota: ${monotono}`);
  assert.ok(melodia >= 85, `melodía: ${melodia}`);
  assert.ok(conErrores > monotono + 15 && conErrores < melodia, `con errores: ${conErrores}`);
});

test("estrellas, frases y mensajes por línea", () => {
  assert.deepEqual([95, 80, 65, 45, 10].map(K.estrellas), [5, 4, 3, 2, 1]);
  assert.match(K.fraseFinal(95), /estrella/);
  assert.match(K.fraseFinal(null), /Gracias/);
  assert.match(K.mensajeLinea({ total: 90, presencia: 1 }), /Perfecto/);
  assert.match(K.mensajeLinea({ total: 30, presencia: 0.2 }), /fuerte/);
  assert.match(K.mensajeLinea({ total: 40, presencia: 0.9 }), /melodía/);
  assert.equal(K.mensajeLinea(null), "");
});

// ------------------------------------------------------------------------------------------------
// Ranking de la noche y turnos
// ------------------------------------------------------------------------------------------------
test("ranking: mejor puntaje por jugador; se reinicia tras 8 horas", () => {
  const h = 3600e3;
  let r = null;
  r = K.agregarAlRanking(r, { slot: 1, titulo: "A", puntos: 70 }, 1000);
  r = K.agregarAlRanking(r, { slot: 2, titulo: "B", puntos: 85 }, 2000);
  r = K.agregarAlRanking(r, { slot: 1, titulo: "C", puntos: 90 }, 3000);
  r = K.agregarAlRanking(r, { slot: 3, titulo: "D", puntos: null }, 4000);   // cantó sin micrófono
  const t = K.tablaRanking(r, 5000);
  assert.deepEqual(t.map(x => [x.slot, x.mejor, x.canciones, x.cancion]), [[1, 90, 2, "C"], [2, 85, 1, "B"]]);
  assert.deepEqual(K.tablaRanking(r, 4000 + 8 * h), []);
  const nuevo = K.agregarAlRanking(r, { slot: 4, titulo: "E", puntos: 60 }, 4000 + 9 * h);
  assert.equal(nuevo.items.length, 1);
});

test("sugerirTurno: le toca al que menos ha cantado (y hace más tiempo)", () => {
  const r = { ts: 0, items: [{ slot: 1 }, { slot: 2 }, { slot: 1 }] };
  assert.equal(K.sugerirTurno(new Set([1, 2, 3]), r), 3);
  assert.equal(K.sugerirTurno(new Set([1, 2]), r), 2);
  assert.equal(K.sugerirTurno(new Set([2, 4]), { items: [{ slot: 4 }, { slot: 2 }] }), 4);
  assert.equal(K.sugerirTurno(new Set(), r), null);
});

// ------------------------------------------------------------------------------------------------
// Canciones obligatorias (las pidió el usuario: el Mac las deja bajadas y probadas)
// ------------------------------------------------------------------------------------------------
const OBLIGATORIOS = ["popular", "actual", "celedon", "alcolirykoz", "montaner", "rapmedallo"];
test("géneros obligatorios: Despecho, Hits de hoy, Celedón, AlcolirykoZ, Montaner y Rap de Medellín van primero, con las canciones pedidas", () => {
  const obl = K.GENEROS.filter(g => g.obligatorio).map(g => g.id);
  assert.deepEqual(obl, OBLIGATORIOS);
  assert.deepEqual(K.GENEROS.slice(0, OBLIGATORIOS.length).map(g => g.id), obl);
  assert.ok(K.cancionesDe("celedon").length >= 12 && K.cancionesDe("celedon").every(c => c.artista === "Jorge Celedón"));
  assert.ok(K.cancionesDe("alcolirykoz").length >= 12 && K.cancionesDe("alcolirykoz").every(c => c.artista === "AlcolirykoZ"));
  assert.ok(K.cancionesDe("montaner").length >= 16 && K.cancionesDe("montaner").every(c => c.artista === "Ricardo Montaner"));
  const rap = K.cancionesDe("rapmedallo");
  assert.ok(rap.length >= 12, "pocas de rap de Medellín");
  assert.ok(rap.every(c => ["Crew Peligrosos", "Granuja", "El Arkeologo", "Mc Kno"].includes(c.artista)), "artista que no es de la lista de Medellín");
  assert.ok(!rap.some(c => c.artista === "AlcolirykoZ"), "AlcolirykoZ tiene su propio género");
  const tiene = (g, art, tit) => K.cancionesDe(g).some(c => c.artista === art && K.normalizar(c.titulo) === K.normalizar(tit));
  assert.ok(tiene("popular", "Vicky", "Y nunca comprendí"));
  assert.ok(tiene("popular", "Juan Gabriel", "Así fue"));
  assert.ok(tiene("popular", "El Trío América", "El camino de la vida"));
  assert.ok(tiene("popular", "Los Diablitos", "Y no estás aquí"));
  for (const art of ["Fonseca", "Manuel Medrano", "Andrés Cepeda", "Bad Bunny"]) {
    assert.ok(K.cancionesDe("actual").filter(c => c.artista === art).length >= 3, `pocas de ${art}`);
  }
  for (const g of ["popular", "actual"]) assert.ok(K.cancionesDe(g).length >= 20, `${g} tiene pocas canciones`);
});

test("el servidor encuentra las obligatorias igual que el catálogo (mismo formato que lee karaoke_obligatorias)", () => {
  // server.py lee assets/canciones.js con una expresión regular: cada canción en su propia línea ["Título", "Artista"],
  const js = readFileSync(new URL("../assets/canciones.js", import.meta.url), "utf8");
  for (const g of OBLIGATORIOS) {
    const m = js.match(new RegExp(`^\\s*${g}:\\s*\\[([\\s\\S]*?)^\\s*\\],`, "m"));
    assert.ok(m, `no encontré el bloque ${g}`);
    const filas = [...m[1].matchAll(/^\s*\[\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*\]/gm)];
    assert.equal(filas.length, K.cancionesDe(g).length);
  }
});

// ------------------------------------------------------------------------------------------------
// Hasta 12 jugadores
// ------------------------------------------------------------------------------------------------
test("12 jugadores: la tabla del karaoke es igual a assets/jugadores.js", () => {
  assert.equal(K.MAX_JUG, 12);
  assert.equal(Object.keys(K.JUGADORES).length, 12);
  for (const j of CMJ.lista) {
    assert.equal(K.JUGADORES[j.slot].nombre, j.nombre);
    assert.equal(K.JUGADORES[j.slot].emo, j.emo);
    assert.equal(K.JUGADORES[j.slot].color, j.color);
  }
  assert.ok(K.slotValido(12) && K.slotValido(1));
  assert.ok(!K.slotValido(0) && !K.slotValido(13) && !K.slotValido("3"));
});

test("colaTurnos con 12: primero los que no han cantado, en orden; los que ya cantaron al final", () => {
  const sala = new Set(Array.from({ length: 12 }, (_, k) => k + 1));
  const r = { ts: 0, items: [{ slot: 1 }, { slot: 5 }, { slot: 1 }, { slot: 12 }] };
  const cola = K.colaTurnos(sala, r);
  assert.equal(cola.length, 12);
  assert.deepEqual(cola.slice(0, 9), [2, 3, 4, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(cola.slice(9), [5, 12, 1]);   // una vez (el 5 cantó antes que el 12) y luego el que cantó dos
  assert.equal(K.sugerirTurno(sala, r), 2);
  assert.deepEqual(K.colaTurnos(new Set([3, 13, 0, 9]), null), [3, 9]);   // puestos raros fuera
});

test("listaNombres: «el Oso, la Ardilla y el Gato»", () => {
  assert.equal(K.listaNombres([1]), "Oso");
  assert.equal(K.listaNombres([1, 2]), "Oso y Ardilla");
  assert.equal(K.listaNombres([1, 2, 5], true), "el Oso, la Ardilla y el Gato");
  assert.equal(K.listaNombres([]), "");
});

test("armarCantantes: sin repetir, puestos 1-12 y como mucho 6 voces (el que eligió, primero)", () => {
  assert.deepEqual(K.armarCantantes([7, 7, 2]), [7, 2]);
  assert.deepEqual(K.armarCantantes([12, 1, 2, 3, 4, 5, 6, 8]), [12, 1, 2, 3, 4, 5]);
  assert.equal(K.MAX_VOCES, 6);
  assert.deepEqual(K.armarCantantes([0, 13, 9]), [9]);
});

test("marcadorMenu: podio de 3 y el resto (hasta 12) en la lista compacta", () => {
  const tabla = Array.from({ length: 12 }, (_, k) => ({ slot: k + 1, mejor: 99 - k, canciones: 1 }));
  const m = K.marcadorMenu(tabla);
  assert.equal(m.podio.length, 3);
  assert.equal(m.resto.length, 9);
  assert.ok(m.compacto);
  assert.ok(!K.marcadorMenu(tabla.slice(0, 4)).compacto);
  assert.deepEqual(K.marcadorMenu([]), { podio: [], resto: [], compacto: false });
});

test("ordenResultado: de mayor a menor, sin puntaje al final y corona solo si hay un mejor claro", () => {
  const f = p => ({ final: { puntos: p } });
  const { orden, corona } = K.ordenResultado([{ slot: 3, ...f(70) }, { slot: 8, final: null }, { slot: 11, ...f(91) }, { slot: 1, ...f(80) }]);
  assert.deepEqual(orden.map(r => r.slot), [11, 1, 3, 8]);
  assert.equal(corona, 11);
  assert.equal(K.ordenResultado([{ slot: 1, ...f(80) }, { slot: 2, ...f(80) }]).corona, null);   // empate: sin corona
  assert.equal(K.ordenResultado([{ slot: 1, ...f(80) }]).corona, null);                          // solo: sin corona
});

// ------------------------------------------------------------------------------------------------
// Detector de tono del celular (YIN)
// ------------------------------------------------------------------------------------------------
function onda(hz, sr = 48000, n = 2048, armonicos = [1], amp = 0.3) {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) armonicos.forEach((a, h) => { x[i] += amp * a * Math.sin(2 * Math.PI * hz * (h + 1) * i / sr); });
  return x;
}

test("detectarTono: encuentra la nota de una voz (con armónicos) en hombres y mujeres", () => {
  for (const hz of [110, 196, 261.63, 440, 660]) {
    const r = detectarTono(onda(hz, 48000, 2048, [1, 0.5, 0.3]), 48000);
    assert.ok(Math.abs(r.f0 - hz) / hz < 0.01, `${hz} Hz -> ${r.f0}`);
    assert.ok(r.cl > 0.8, `claridad ${r.cl}`);
  }
  const r44 = detectarTono(onda(220, 44100, 2048), 44100);
  assert.ok(Math.abs(r44.f0 - 220) < 2.2, `a 44,1 kHz: ${r44.f0}`);
});

test("detectarTono: silencio y ruido no tienen nota", () => {
  const s = detectarTono(new Float32Array(2048), 48000);
  assert.equal(s.f0, 0);
  assert.ok(s.db < -100);
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const ruido = Float32Array.from({ length: 2048 }, () => 0.3 * azar());
  const r = detectarTono(ruido, 48000);
  assert.ok(r.f0 === 0 || r.cl < 0.6, `ruido -> ${r.f0} Hz, claridad ${r.cl}`);
  assert.ok(r.db > -20, "el ruido sí tiene volumen");
});

// ------------------------------------------------------------------------------------------------
// Análisis de la canción: dónde canta el original, qué nota, desfase de la letra y ritmo de las palabras
// ------------------------------------------------------------------------------------------------
// Canción sintética de 40 s: voz en el centro (con armónicos) en 8 frases; música distinta en cada lado
function cancionSintetica(retrasoVoz = 0) {
  const sr = K.AN.sr, n = 40 * sr, L = new Float32Array(n), R = new Float32Array(n);
  let s = 1;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5);
  const frases = [];
  const notas = [57, 60, 64, 62, 59, 57, 65, 64];
  for (let k = 0; k < 8; k++) frases.push({ a: 2 + k * 4.6 + retrasoVoz, z: 4.8 + k * 4.6 + retrasoVoz, midi: notas[k] });
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    for (const f of frases) if (t >= f.a && t < f.z) { const hz = 440 * Math.pow(2, (f.midi - 69) / 12); for (let h = 1; h <= 5; h++) v += 0.12 / h * Math.sin(2 * Math.PI * hz * h * t); }
    L[i] = v + 0.08 * Math.sin(2 * Math.PI * 98 * t) + 0.05 * rnd();
    R[i] = v + 0.08 * Math.sin(2 * Math.PI * 147 * t + 1) + 0.05 * rnd();
  }
  // La letra dice que cada línea empieza en 2 + k·4,6 (sin el retraso) y dura 2,8 s; luego una pausa
  const lineas = [];
  for (let k = 0; k < 8; k++) { lineas.push({ t: 2 + k * 4.6, text: "la la la canta conmigo" }); lineas.push({ t: 4.8 + k * 4.6, text: "" }); }
  return { L, R, frases, lineas };
}
function analizar(L, R) {
  const nf = Math.floor((L.length - K.AN.n) / K.AN.hop);
  const an = { ve: new Float64Array(nf), mel: new Float32Array(nf), pico: new Float32Array(nf) };
  K.analizarTramo(L, R, 0, nf, K.fftPlan(K.AN.n), an);
  return an;
}

test("análisis: encuentra cuándo canta la voz del centro y qué nota (sin confundirla con la música de los lados)", () => {
  const { L, R, frases, lineas } = cancionSintetica();
  const an = analizar(L, R);
  const segs = K.segmentosDe(lineas, 40);
  const { act, separacion } = K.actividadVocal(an, segs);
  assert.ok(separacion > 0.5, `separación ${separacion}`);
  const en = t => act[Math.round(t / K.AN_HOP)];
  for (const f of frases) {
    assert.equal(en((f.a + f.z) / 2), 1, `canta en ${f.a}`);
    assert.equal(en(f.z + 0.8), 0, `calla después de ${f.z}`);
  }
  const mel = K.melodiaLimpia(an, act);
  for (const f of frases) assert.equal(Math.round(mel[Math.round((f.a + f.z) / 2 / K.AN_HOP)]), f.midi);
  const notas = K.notasDe(mel);
  assert.equal(notas.length, 8);
  assert.ok(notas.every(n => n.dorada), "notas de casi 3 s = doradas");
});

test("desfase: si la voz entra 0,6 s después de lo que dice la letra, se corrige solo", () => {
  const { L, R, lineas } = cancionSintetica(0.6);
  const an = analizar(L, R);
  const segs = K.segmentosDe(lineas, 40);
  const { act } = K.actividadVocal(an, segs);
  const d = K.desfaseLetra(segs, act);
  assert.ok(Math.abs(d - 0.6) <= 0.1, `desfase ${d}`);
  const sinDesfase = cancionSintetica(0);
  const an2 = analizar(sinDesfase.L, sinDesfase.R);
  assert.equal(K.desfaseLetra(segs, K.actividadVocal(an2, segs).act), 0);
});

test("palabras: se reparten por sílabas sobre el tiempo en que de verdad suena la voz", () => {
  const { L, R, lineas } = cancionSintetica();
  const an = analizar(L, R);
  const segs = K.segmentosDe(lineas, 40);
  const { act } = K.actividadVocal(an, segs);
  const p = K.tiemposPalabras(segs[0], act);
  assert.deepEqual(p.palabras, ["la", "la", "la", "canta", "conmigo"]);
  assert.ok(p.t.every((x, k) => k === 0 || x >= p.t[k - 1]), "en orden");
  assert.ok(Math.abs(p.t[0] - 2) < 0.15, `primera palabra ${p.t[0]}`);
  assert.ok(p.fin > 4.5 && p.fin < 5.2, `fin ${p.fin}`);
  // Sin análisis: ritmo por sílabas (no se estira hasta la línea siguiente)
  const sin = K.tiemposPalabras({ t0: 10, t1: 20, text: "uno dos tres" }, null);
  assert.ok(sin.fin < 12, `sin análisis termina en ${sin.fin}`);
  assert.equal(K.silabas("conmigo"), 3);
  assert.equal(K.silabas("Juanes"), 2);
});

test("vistaLetra: la línea aparece antes de cantarla y las entradas largas avisan con cuenta regresiva", () => {
  const segs = [{ t0: 10, t1: 14, fin: 13, text: "a" }, { t0: 14, t1: 18, fin: 16, text: "b" }, { t0: 30, t1: 34, fin: 33, text: "c" }];
  assert.equal(K.vistaLetra(segs, 9.6).i, 0, "0,4 s antes ya se ve");
  assert.equal(K.vistaLetra(segs, 9.6).modo, "canta");
  assert.equal(K.vistaLetra(segs, 13.6).i, 1, "la siguiente aparece antes de que empiece");
  assert.equal(K.vistaLetra(segs, 20).modo, "pausa");
  assert.equal(K.vistaLetra(segs, 20).sig, 2);
  const e = K.vistaLetra(segs, 27.5);
  assert.equal(e.modo, "espera"); assert.equal(e.i, 2); assert.ok(e.falta > 2 && e.falta < 3);
  assert.equal(K.vistaLetra(segs, 40).modo, "fin");
  assert.equal(K.vistaLetra(segs, 5).modo, "pausa");
});

test("tono sin importar la octava: un hombre puede cantar una octava abajo", () => {
  assert.equal(K.distanciaTono(57, 69), 0);
  assert.equal(K.distanciaTono(60, 61), 1);
  assert.equal(K.distanciaTono(60, 66), 6);
  assert.equal(K.distanciaTono(71, 60), 1);
  assert.deepEqual([0.3, 1, 2, 4].map(K.calidadTono), [1, 0.6, 0.25, 0]);
});

const muestras = (n, f) => Array.from({ length: n }, (_, k) => f(k));
test("puntaje con la melodía real: seguirla > una sola nota > callar", () => {
  const mel = k => 57 + (k % 20 < 10 ? 0 : 3);           // la melodía cambia de nota
  const sigue = K.puntuarLineaMelodia(muestras(40, k => ({ voz: true, midi: mel(k) - 12, mel: mel(k), match: 0.7 })));
  const unaNota = K.puntuarLineaMelodia(muestras(40, k => ({ voz: true, midi: 55, mel: mel(k), match: 0.5 })));
  const calla = K.puntuarLineaMelodia(muestras(40, k => ({ voz: false, midi: null, mel: mel(k), match: 0 })));
  assert.ok(sigue.total >= 90, `sigue ${sigue.total}`);
  assert.ok(unaNota.total <= 45, `una nota ${unaNota.total}`);
  assert.ok(calla.total === 0, `calla ${calla.total}`);
  // Sin melodía clara (instrumental o mal análisis): usa la croma
  const sinMel = K.puntuarLineaMelodia(muestras(20, () => ({ voz: true, midi: 60, mel: NaN, match: 0.66 })));
  assert.ok(sinMel && sinMel.total > 50);
});

test("notas doradas y bonos por racha (máximo 16 puntos extra)", () => {
  assert.equal(K.doradaLograda(muestras(10, () => ({ voz: true, midi: 60, mel: 72 }))), true);
  assert.equal(K.doradaLograda(muestras(10, k => ({ voz: k < 4, midi: 60, mel: 60 }))), false);
  const l = t => ({ total: t });
  assert.deepEqual(K.bonos([l(80), l(90), l(75), l(72), l(50), l(95)], 2), { maxRacha: 4, doradas: 2, extra: 6 });
  assert.equal(K.bonos([l(90), l(90), l(90), l(90), l(90), l(90), l(90), l(90), l(90), l(90)], 9).extra, 16);
  assert.equal(K.bonos([], 0).extra, 0);
});
