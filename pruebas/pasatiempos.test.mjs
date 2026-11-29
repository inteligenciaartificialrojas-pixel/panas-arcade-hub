// Pruebas de la «Batalla de pasatiempos» (pasatiempos.html): Sudoku, Crucigrama, Palabra secreta, ¡Stop! y Letras revueltas.
// Ejecutar desde la raíz del proyecto:  node --test pruebas/pasatiempos.test.mjs
// Extrae la lógica pura entre «// <logica>» y «// </logica>» y la ejecuta en un vm sin DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = fs.readFileSync(path.join(RAIZ, "pasatiempos.html"), "utf8");
function cargarLogica() {
  const a = HTML.indexOf("// <logica>"), b = HTML.indexOf("// </logica>");
  assert.ok(a >= 0 && b > a, "faltan las marcas // <logica> y // </logica>");
  return vm.runInNewContext(HTML.slice(a, b) + "\n;LOGICA", {}, { filename: "pasatiempos-logica.js" });
}
const L = cargarLogica();
const plano = x => JSON.parse(JSON.stringify(x));

/** Partida ya en «jugando», con reloj manual. */
function partida({ juego = "sudoku", nivel = "facil", modo = "batalla", slots = [1, 2], semilla = 7, largo } = {}) {
  const e = L.crearEstado();
  Object.assign(e, { juego, nivel, modo });
  if (largo != null) e.largos[juego] = largo;
  L.fijarConectados(e, slots);
  const ctx = { azar: L.crearAzar(semilla), recientes: [] };
  let t = 1000;
  assert.equal(L.manejarBoton(e, 1, "empezar", t, ctx), "empezar");
  assert.equal(e.fase, "listos");
  t += L.DURACION.listos;
  assert.equal(L.avanzar(e, t, ctx), "fase");
  assert.equal(e.fase, "jugando");
  return { e, ctx, get t() { return t; }, pasar(ms) { t += ms; return L.avanzar(e, t, ctx); } };
}

// ---------------- Bancos de palabras ----------------
test("normalizar: mayúsculas sin tildes, con Ñ, sin espacios", () => {
  assert.equal(L.normalizar("Piña colada"), "PIÑACOLADA");
  assert.equal(L.normalizar("  limón "), "LIMON");
  assert.equal(L.normalizar("Chigüiro"), "CHIGUIRO");
  assert.equal(L.normalizar("año"), "AÑO");
});
test("banco del crucigrama: sin repetidas, palabras de 3 letras o más y todas con pista", () => {
  const ws = L.ENTRADAS.map(e => e.w);
  assert.equal(new Set(ws).size, ws.length, "palabras repetidas");
  assert.ok(L.ENTRADAS.length >= 150);
  L.ENTRADAS.forEach(e => { assert.ok(e.w.length >= 3, e.txt); assert.ok(e.pista.length > 8, e.txt); assert.match(e.w, /^[A-ZÑ]+$/); });
});
test("palabras secretas: cada lista tiene el largo que dice y no se repite", () => {
  for (const [n, l] of Object.entries(L.SECRETAS)) {
    l.forEach(w => assert.equal(Array.from(L.normalizar(w)).length, Number(n), w));
    assert.equal(new Set(l.map(L.normalizar)).size, l.length, "repetidas en " + n);
    assert.ok(l.length >= 30);
  }
});

// ---------------- Sudoku ----------------
test("sudoku: en los 3 niveles y varias semillas, solución válida y única", () => {
  for (const nivel of ["facil", "medio", "dificil"]) {
    for (let s = 1; s <= 5; s++) {
      const d = L.generarSudoku(nivel, L.crearAzar(s * 31));
      const cfg = L.SUDOKU[nivel];
      assert.equal(d.n, cfg.n);
      L.unidadesSudoku(d.n, d.br, d.bc).forEach(u => assert.equal(new Set(u.map(i => d.sol[i])).size, d.n));
      d.celdas.forEach((v, i) => { if (v) assert.equal(v, d.sol[i]); });
      assert.equal(L.contarSoluciones(d.celdas, d.n, d.br, d.bc, 2), 1, `${nivel} semilla ${s} sin solución única`);
      assert.ok(d.celdas.filter(Boolean).length <= cfg.dadas + 3, `${nivel}: demasiadas dadas`);
    }
  }
});
test("sudoku: acierto, error con castigo, casilla llena, espera y bono por fila", () => {
  const p = partida({ juego: "sudoku", nivel: "facil" });
  const d = p.e.d, vacia = d.celdas.findIndex(v => !v), mal = (d.sol[vacia] % d.n) + 1;
  let r = L.jugarSudoku(p.e, 1, vacia, mal, p.t);
  assert.equal(r.motivo, "mal");
  assert.equal(p.e.jugadores[1].errores, 1);
  assert.equal(L.jugarSudoku(p.e, 1, vacia, d.sol[vacia], p.t).motivo, "espera", "castigado 3 s");
  p.pasar(L.BLOQUEO.batalla + 1);
  r = L.jugarSudoku(p.e, 1, vacia, d.sol[vacia], p.t);
  assert.ok(r.ok);
  assert.ok(r.puntos >= L.PUNTOS.celda);
  assert.equal(d.dueno[vacia], 1);
  assert.equal(L.jugarSudoku(p.e, 2, vacia, d.sol[vacia], p.t).motivo, "llena");
  // Llenar todo: termina el tablero y suma bonos por líneas completas
  d.celdas.forEach((v, i) => { if (!v) L.jugarSudoku(p.e, 2, i, d.sol[i], p.t); });
  assert.equal(p.e.fase, "resumen");
  assert.ok(p.e.jugadores[2].puntos > p.e.jugadores[2].aciertos * L.PUNTOS.celda, "bonos por filas/columnas/cuadros");
});
test("sudoku en equipo: equivocarse no resta y la espera es corta", () => {
  const p = partida({ juego: "sudoku", nivel: "medio", modo: "equipo" });
  const d = p.e.d, i = d.celdas.findIndex(v => !v);
  L.jugarSudoku(p.e, 1, i, d.sol[i], p.t);
  const antes = p.e.jugadores[1].puntos, j = d.celdas.findIndex(v => !v);
  assert.equal(L.jugarSudoku(p.e, 1, j, (d.sol[j] % d.n) + 1, p.t).motivo, "mal");
  assert.equal(p.e.jugadores[1].puntos, antes);
  p.pasar(L.BLOQUEO.equipo + 1);
  assert.ok(L.jugarSudoku(p.e, 1, j, d.sol[j], p.t).ok);
});
test("sudoku: la ayudita destapa una casilla tras 60 s sin aciertos", () => {
  const p = partida({ juego: "sudoku", nivel: "medio" });
  const vacias = p.e.d.celdas.filter(v => !v).length;
  p.pasar(L.ESPERA_AYUDA.sudoku - 10);
  assert.equal(L.revisarAyuda(p.e, p.t, Math.random), null);
  p.pasar(20);
  const a = L.revisarAyuda(p.e, p.t, Math.random);
  assert.equal(a.tipo, "sudoku");
  assert.equal(p.e.d.dueno[a.i], -1);
  assert.equal(p.e.d.celdas.filter(v => !v).length, vacias - 1);
  p.e.ayudas = false;
  p.pasar(L.ESPERA_AYUDA.sudoku * 2);
  assert.equal(L.revisarAyuda(p.e, p.t, Math.random), null);
});

// ---------------- Crucigrama ----------------
function revisarCruci(c, lado) {
  assert.ok(c.w <= lado && c.h <= lado, `cabe en ${lado}×${lado}`);
  const usadas = new Map();
  c.palabras.forEach(p => {
    const paso = p.dir === "h" ? 1 : c.w;
    p.celdas.forEach((idx, k) => {
      assert.equal(idx, p.celdas[0] + k * paso);
      assert.equal(c.mapa[idx], p.w[k], `letra de ${p.w}`);
      usadas.set(idx, (usadas.get(idx) || 0) + 1);
    });
    // no se pega a otra palabra por las puntas
    const antes = p.dir === "h" ? (p.celdas[0] % c.w ? p.celdas[0] - 1 : -1) : p.celdas[0] - c.w;
    const ult = p.celdas[p.celdas.length - 1];
    const despues = p.dir === "h" ? ((ult + 1) % c.w ? ult + 1 : -1) : ult + c.w;
    if (antes >= 0) assert.equal(c.mapa[antes], "#", `${p.w}: casilla antes`);
    if (despues >= 0 && despues < c.mapa.length) assert.equal(c.mapa[despues], "#", `${p.w}: casilla después`);
  });
  c.mapa.forEach((ch, i) => assert.equal(ch !== "#", usadas.has(i), "cada letra es de una palabra"));
  // todo lo que forma una tira de 2+ letras es una palabra del crucigrama
  const tiras = [];
  for (let r = 0; r < c.h; r++) for (let x = 0; x < c.w; x++) {
    const i = r * c.w + x;
    if (c.mapa[i] !== "#" && (x === 0 || c.mapa[i - 1] === "#") && x + 1 < c.w && c.mapa[i + 1] !== "#") { let s = ""; for (let k = x; k < c.w && c.mapa[r * c.w + k] !== "#"; k++) s += c.mapa[r * c.w + k]; tiras.push(s); }
    if (c.mapa[i] !== "#" && (r === 0 || c.mapa[i - c.w] === "#") && r + 1 < c.h && c.mapa[i + c.w] !== "#") { let s = ""; for (let k = r; k < c.h && c.mapa[k * c.w + x] !== "#"; k++) s += c.mapa[k * c.w + x]; tiras.push(s); }
  }
  assert.deepEqual(tiras.sort(), plano(c.palabras.map(p => p.w)).sort(), "no se forman palabras de más");
  // numeración creciente de arriba abajo y de izquierda a derecha
  const inicios = [...new Set(c.palabras.map(p => p.celdas[0]))].sort((a, b) => a - b);
  inicios.forEach((idx, k) => c.palabras.filter(p => p.celdas[0] === idx).forEach(p => assert.equal(p.num, k + 1)));
}
test("crucigrama: tableros bien armados en los 3 niveles (20 semillas)", () => {
  for (const nivel of ["facil", "medio", "dificil"]) {
    const cfg = L.CRUCI[nivel];
    for (let s = 1; s <= 20; s++) {
      const c = L.generarCruci(nivel, L.crearAzar(s * 7 + 1), []);
      assert.ok(c.palabras.length >= cfg.palabras - 1, `${nivel} semilla ${s}: solo ${c.palabras.length} palabras`);
      c.palabras.forEach(p => assert.ok(p.w.length <= cfg.largoMax));
      revisarCruci(c, cfg.lado);
    }
  }
});
test("crucigrama: elegir pista, respuesta buena (con tildes y minúsculas), mala, repetida y cruces resueltos solos", () => {
  const p = partida({ juego: "cruci", nivel: "medio" });
  const d = p.e.d, a = d.palabras[0];
  assert.ok(L.elegirPalabraCruci(p.e, 1, 0));
  assert.equal(L.responderCruci(p.e, 1, "zzz", p.t).motivo, "mal");
  assert.equal(L.responderCruci(p.e, 1, a.w, p.t).motivo, "espera");
  p.pasar(L.BLOQUEO.palabra + 1);
  const r = L.responderCruci(p.e, 1, a.txt.toLowerCase(), p.t);
  assert.ok(r.ok);
  assert.equal(a.dueno, 1);
  assert.equal(r.puntos, L.PUNTOS.letra * a.w.length);
  a.celdas.forEach(i => assert.ok(d.visible[i]));
  assert.equal(L.responderCruci(p.e, 2, a.w, p.t).motivo, "ya");
  // Otra palabra sin elegirla: también vale
  const b = d.palabras.find(x => !x.dueno);
  assert.ok(L.responderCruci(p.e, 2, b.w, p.t).ok);
  // Todas: termina
  d.palabras.forEach(x => { if (!x.dueno) L.responderCruci(p.e, 2, x.w, p.t); });
  assert.equal(p.e.fase, "resumen");
  assert.ok(d.palabras.every(x => x.dueno));
});
test("crucigrama: el celular no recibe las letras que faltan", () => {
  const p = partida({ juego: "cruci", nivel: "facil" });
  const ui = L.uiParaSlot(p.e, 1, p.t, {});
  assert.equal(ui.ui, "cruci");
  assert.equal(ui.mapa.length, ui.w * ui.h);
  assert.match(ui.mapa, /^[#·]+$/, "al principio solo se ven casillas vacías");
  assert.ok(!JSON.stringify(ui.palabras).includes(p.e.d.palabras[0].w), "las palabras no viajan al celular");
  const a = p.e.d.palabras[0];
  L.responderCruci(p.e, 1, a.w, p.t);
  const ui2 = L.uiParaSlot(p.e, 2, p.t, {});
  a.celdas.forEach((i, k) => assert.equal(ui2.mapa[i], a.w[k]));
});
test("crucigrama: la ayudita destapa una letra y completa palabras", () => {
  const p = partida({ juego: "cruci", nivel: "facil" });
  const d = p.e.d;
  let n = 0;
  for (let k = 0; k < 200 && p.e.fase === "jugando"; k++) { p.pasar(L.ESPERA_AYUDA.cruci + 1); if (L.revisarAyuda(p.e, p.t, Math.random)) n++; }
  assert.equal(p.e.fase, "resumen", "con solo ayudas también se termina");
  assert.ok(d.palabras.every(x => x.dueno === -1));
  assert.equal(n, d.visible.filter(Boolean).length);
});

// ---------------- Palabra secreta ----------------
test("palabra secreta: colores con letras repetidas", () => {
  assert.equal(L.marcarIntento("ARROZ", "ARROZ"), "VVVVV");
  assert.equal(L.marcarIntento("PAPAS", "PERRO"), "VGGGG");
  assert.equal(L.marcarIntento("OSOOS", "MONTE"), "AGGGG", "la O solo se marca una vez (la primera)");
  assert.equal(L.marcarIntento("LLAMA", "SALSA"), "AGAGV", "la segunda L ya no está; la primera A sí");
  assert.equal(L.marcarIntento("AAAAB", "BAAAA"), "AVVVA");
});
test("palabra secreta: puntos por intentos, el primero gana más y termina cuando todos acaban", () => {
  const p = partida({ juego: "secreta", nivel: "medio", slots: [1, 2, 3] });
  const d = p.e.d;
  assert.equal(d.largo, 5);
  assert.equal(L.adivinarSecreta(p.e, 1, "sol", p.t).motivo, "largo");
  const otra = L.SECRETAS[5].map(L.normalizar).find(w => w !== d.w);
  assert.ok(L.adivinarSecreta(p.e, 1, otra, p.t).ok);
  let r = L.adivinarSecreta(p.e, 1, d.txt, p.t);
  assert.ok(r.acerto && r.primero);
  assert.equal(r.puntos, L.PUNTOS.letra * (d.intentos - 1) + L.PUNTOS.primero);
  assert.equal(L.adivinarSecreta(p.e, 1, d.w, p.t).motivo, "termino");
  r = L.adivinarSecreta(p.e, 2, d.w, p.t);
  assert.ok(r.acerto && !r.primero);
  assert.equal(r.puntos, L.PUNTOS.letra * d.intentos);
  for (let k = 0; k < d.intentos; k++) L.adivinarSecreta(p.e, 3, otra, p.t);
  assert.equal(p.e.fase, "resumen");
  const ui = L.uiParaSlot(p.e, 3, p.t, {});
  assert.equal(ui.ui, "message");
});
test("palabra secreta: a los 4 minutos se acaba sola y en el celular se ven las letras propias", () => {
  const p = partida({ juego: "secreta", nivel: "facil", slots: [1] });
  L.adivinarSecreta(p.e, 1, "CASA" === p.e.d.w ? "MESA" : "CASA", p.t);
  const ui = L.uiParaSlot(p.e, 1, p.t, {});
  assert.equal(ui.ui, "text");
  assert.equal(ui.lines.length, 1);
  assert.match(ui.lines[0], /🟩|🟨|⬜/);
  assert.equal(p.pasar(L.DURACION.secreta), "fase");
  assert.equal(p.e.fase, "resumen");
});

// ---------------- ¡Stop! ----------------
test("¡Stop!: puntos (sola 20, distinta 10, repetida 5, mal 0)", () => {
  const d = { letra: "M", cats: [{}, {}, {}], resp: { 1: ["Mango", "Mono", "Mesa"], 2: ["mangó", "Mula", ""], 3: ["Pera", "Murciélago", "x"] } };
  const pts = L.calcularStop(d, [1, 2, 3]);
  assert.deepEqual(plano(pts), { 1: [5, 10, 20], 2: [5, 10, 0], 3: [0, 10, 0] });
});
test("¡Stop!: escribir, pasar de categoría, letra equivocada, STOP solo con todo lleno y 10 s de gracia", () => {
  const p = partida({ juego: "stop", nivel: "facil", slots: [1, 2] });
  const d = p.e.d, letra = d.letra;
  assert.equal(d.cats.length, 4);
  assert.equal(L.escribirStop(p.e, 1, "Zzzz" + letra, p.t).motivo === "letra" || letra === "Z", true);
  assert.equal(L.gritarStop(p.e, 1, p.t).motivo, "faltan");
  for (let k = 0; k < d.cats.length; k++) assert.ok(L.escribirStop(p.e, 1, letra + "abc" + k, p.t).ok);
  assert.ok(L.stopCompleto(d, 1));
  assert.ok(L.gritarStop(p.e, 1, p.t).ok);
  assert.equal(L.gritarStop(p.e, 2, p.t).motivo, "fuera", "solo un STOP por ronda");
  assert.ok(L.escribirStop(p.e, 2, letra + "abc0", p.t).ok, "los demás pueden seguir escribiendo");
  assert.equal(p.pasar(L.DURACION.stopCuenta - 100), null);
  assert.equal(p.pasar(200), "fase");
  assert.equal(p.e.fase, "resumen");
  assert.equal(p.e.jugadores[1].puntos, 5 + 3 * 20);
  assert.equal(p.e.jugadores[2].puntos, 5);
});
test("¡Stop!: no repite letra en la partida", () => {
  const p = partida({ juego: "stop", nivel: "facil", slots: [1], largo: 2 });
  const letras = [];
  for (let r = 0; r < 7; r++) {
    if (p.e.fase !== "jugando") break;
    letras.push(p.e.d.letra);
    L.cerrarRonda(p.e, p.t, "tiempo");
    p.pasar(L.DURACION.resumen);
    if (p.e.fase === "listos") p.pasar(L.DURACION.listos);
  }
  assert.equal(new Set(letras).size, letras.length);
  assert.equal(p.e.fase, "final");
  assert.equal(letras.length, 7);
});

// ---------------- Letras revueltas ----------------
test("letras revueltas: pistas con el tiempo, el primero gana, sin nadie se muestra y al final termina", () => {
  const p = partida({ juego: "revueltas", nivel: "medio", slots: [1, 2], largo: 0 });
  const d = p.e.d;
  assert.equal(d.lista.length, 6);
  assert.equal(d.idx, 0);
  assert.notEqual(d.revuelta, d.lista[0].w);
  assert.deepEqual([...d.revuelta].sort(), [...d.lista[0].w].sort());
  assert.equal(L.pistaRevuelta(p.e, p.t), 0);
  p.pasar(L.PISTAS_REVUELTA[0]);
  assert.equal(L.pistaRevuelta(p.e, p.t), 1);
  assert.equal(L.responderRevuelta(p.e, 2, "nada", p.t).motivo, "mal");
  const r = L.responderRevuelta(p.e, 1, d.lista[0].txt, p.t);
  assert.ok(r.ok);
  assert.equal(d.ganador, 1);
  assert.equal(L.responderRevuelta(p.e, 2, d.lista[0].w, p.t).motivo, "fuera");
  assert.equal(p.pasar(L.DURACION.vista), "actualizar");
  assert.equal(d.idx, 1);
  assert.equal(p.pasar(L.DURACION.revuelta), "actualizar", "a los 60 s se destapa");
  assert.ok(d.vista && !d.ganador);
  for (let k = 0; k < 20 && p.e.fase === "jugando"; k++) p.pasar(L.DURACION.revuelta);
  assert.equal(p.e.fase, "resumen");
  p.pasar(L.DURACION.resumen);
  assert.equal(p.e.fase, "final");
});
test("letras revueltas en fácil: la pista sale desde el principio", () => {
  const p = partida({ juego: "revueltas", nivel: "facil", slots: [1] });
  assert.equal(L.pistaRevuelta(p.e, p.t), 1);
  const ui = L.uiParaSlot(p.e, 1, p.t, {});
  assert.equal(ui.ui, "text");
  assert.ok(ui.lines.some(l => l.startsWith("💡")));
});

// ---------------- Menú, pausa, final y 12 jugadores ----------------
test("menú: elegir juego, nivel, largo; la sopa se abre aparte; el modo solo en sudoku y crucigrama", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1]);
  const c = { azar: L.crearAzar(1), recientes: [] };
  assert.equal(L.manejarBoton(e, 1, "juegos", 0, c), "pagina");
  assert.equal(L.uiParaSlot(e, 1, 0, {}).buttons.length, L.JUEGOS.length);
  assert.equal(L.manejarBoton(e, 1, "juego:sopa", 0, c), "abrir-sopa");
  assert.equal(e.juego, "sudoku");
  assert.equal(L.manejarBoton(e, 1, "juego:stop", 0, c), "ajustes");
  assert.equal(e.juego, "stop");
  assert.equal(L.manejarBoton(e, 1, "modo", 0, c), null);
  assert.ok(!L.uiParaSlot(e, 1, 0, {}).buttons.some(b => b.id === "modo"));
  assert.equal(L.largoDe(e), 5);
  L.manejarBoton(e, 1, "largo", 0, c);
  assert.equal(L.largoDe(e), 7);
  L.manejarBoton(e, 1, "juego:cruci", 0, c);
  assert.ok(L.uiParaSlot(e, 1, 0, {}).buttons.some(b => b.id === "modo"));
});
test("pausa: congela el reloj, «Ver la respuesta» cierra la ronda y «Terminar» va al final", () => {
  const p = partida({ juego: "secreta", nivel: "facil", slots: [1] });
  assert.equal(L.accionPausa(p.e, p.t), "pausa");
  p.pasar(L.DURACION.secreta * 2);
  assert.equal(p.e.fase, "jugando", "en pausa no corre el tiempo");
  const ui = L.uiParaSlot(p.e, 1, p.t, {});
  assert.ok(ui.buttons.some(b => b.id === "rendirse"));
  assert.equal(L.manejarBoton(p.e, 1, "rendirse", p.t, p.ctx), "fase");
  assert.equal(p.e.fase, "resumen");
  L.accionPausa(p.e, p.t);
  assert.equal(L.manejarBoton(p.e, 1, "terminar", p.t, p.ctx), "fase");
  assert.equal(p.e.fase, "final");
});
test("12 jugadores: todos entran, puntos y clasificación con empates", () => {
  const slots = Array.from({ length: 12 }, (_, i) => i + 1);
  const p = partida({ juego: "sudoku", nivel: "dificil", slots });
  assert.equal(Object.keys(p.e.jugadores).length, 12);
  const d = p.e.d;
  const vacias = d.celdas.map((v, i) => (v ? -1 : i)).filter(i => i >= 0);
  slots.forEach((s, k) => L.jugarSudoku(p.e, s, vacias[k], d.sol[vacias[k]], p.t));
  const cl = L.clasificacion(p.e);
  assert.equal(cl.length, 12);
  assert.ok(cl.every(x => x.puntos >= L.PUNTOS.celda));
  assert.equal(cl[0].puesto, 1);
  L.accionPausa(p.e, p.t);
  L.manejarBoton(p.e, 1, "terminar", p.t, p.ctx);
  const ui = L.uiParaSlot(p.e, 12, p.t, {});
  assert.equal(ui.ui, "buttons");
  assert.match(L.tituloFinal(p.e), /Gan|Empate/);
});
test("listos → jugando → resumen → siguiente tablero → final, con START", () => {
  const p = partida({ juego: "sudoku", nivel: "facil", largo: 1 });
  assert.equal(p.e.total, 2);
  const d = p.e.d;
  d.celdas.forEach((v, i) => { if (!v) L.jugarSudoku(p.e, 1, i, d.sol[i], p.t); });
  assert.equal(p.e.fase, "resumen");
  assert.equal(L.accionStart(p.e, p.t, p.ctx), "fase");
  assert.equal(p.e.fase, "listos");
  assert.notEqual(p.e.d, d);
  p.pasar(L.DURACION.listos);
  L.cerrarRonda(p.e, p.t, "rendirse");
  p.pasar(L.DURACION.resumen);
  assert.equal(p.e.fase, "final");
  assert.equal(L.accionStart(p.e, p.t, p.ctx), "empezar");
  assert.equal(p.e.fase, "listos");
  assert.equal(p.e.jugadores[1].puntos, 0, "otra partida empieza en cero");
});
test("ningún texto para el celular pasa de lo que el mando muestra (6 botones)", () => {
  for (const juego of ["sudoku", "cruci", "secreta", "stop", "revueltas"]) {
    const e = L.crearEstado();
    e.juego = juego;
    L.fijarConectados(e, [1]);
    for (const pag of ["main", "juegos", "nivel", "modo", "opciones"]) {
      e.paginas[1] = pag;
      const ui = L.uiParaSlot(e, 1, 0, { generos: [{ id: "", nombre: "Sin música", emoji: "🔇" }, { id: "boleros", nombre: "Boleros", emoji: "🎻" }] });
      assert.ok(ui.buttons.length <= 6, `${juego}/${pag}: ${ui.buttons.length} botones`);
    }
  }
});
