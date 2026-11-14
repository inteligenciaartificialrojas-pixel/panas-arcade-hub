// Pruebas de la «Batalla de sopa de letras» (sopa.html).
// Ejecutar desde la raíz del proyecto:  node --test pruebas/sopa.test.mjs
// Extrae la lógica pura entre «// <logica>» y «// </logica>» y la ejecuta en un vm sin DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = fs.readFileSync(path.join(RAIZ, "sopa.html"), "utf8");

function cargarLogica() {
  const a = HTML.indexOf("// <logica>");
  const b = HTML.indexOf("// </logica>");
  assert.ok(a >= 0 && b > a, "faltan las marcas // <logica> y // </logica>");
  // Contexto vacío: si la lógica tocara document/window/localStorage, fallaría aquí
  return vm.runInNewContext(HTML.slice(a, b) + "\n;LOGICA", {}, { filename: "sopa-logica.js" });
}
const L = cargarLogica();
const plano = x => JSON.parse(JSON.stringify(x));
const igual = (a, b, msg) => assert.deepEqual(plano(a), plano(b), msg);
const TEMAS = L.TEMAS.slice(1);
const GENEROS = [{ id: "", nombre: "Sin música", emoji: "🔇" }, ...["boleros", "vallenatos", "baladas", "rancheras", "salsa", "cumbias", "pop"]
  .map(id => ({ id, nombre: id, emoji: "🎵" }))];
const leer = (t, p) => L.celdasDe(p).map(([r, c]) => t.letras[r * t.n + c]).join("");
const finDe = p => L.finDe(p);

/** Partida de prueba con reloj manual, ya en la fase «jugando». */
function partida({ tema = "frutas", nivel = "medio", modo = "batalla", tableros = 1, reloj = 0, pistas = true, slots = [1, 2], semilla = 7 } = {}) {
  const e = L.crearEstado();
  Object.assign(e, { tema, nivel, modo, tableros, reloj, pistas });
  L.fijarConectados(e, slots);
  const ctx = { azar: L.crearAzar(semilla), recientes: [] };
  let t = 1000;
  assert.equal(L.manejarBoton(e, 1, "empezar", t, ctx), "empezar");
  assert.equal(e.fase, "listos");
  t += L.DURACION.listos;
  assert.equal(L.avanzar(e, t, ctx), "jugando");
  return { e, ctx, get t() { return t; }, pasar(ms) { t += ms; return t; } };
}
/** El celular marca una palabra completa (de la primera a la última letra, o al revés). */
const marcar = (P, slot, i, alReves = false) => {
  const p = P.e.tablero.palabras[i];
  const a = [p.r, p.c], b = finDe(p);
  return alReves ? L.seleccionar(P.e, slot, b, a, P.t) : L.seleccionar(P.e, slot, a, b, P.t);
};

// ---------------------------------------------------------------- Banco de palabras
test("el banco tiene 12 temas, cada uno con 30 palabras o más, y pasa la validación", () => {
  igual(L.validarTemas(), []);
  assert.ok(TEMAS.length >= 12, `solo hay ${TEMAS.length} temas`);
  for (const t of TEMAS) assert.ok(t.palabras.length >= 30, `${t.id}: ${t.palabras.length}`);
  assert.equal(L.TEMAS[0].id, "azar");
  assert.equal(new Set(L.TEMAS.map(t => t.id)).size, L.TEMAS.length, "ids de tema repetidos");
});

test("formaSopa: mayúsculas sin tildes ni espacios, conserva la Ñ", () => {
  assert.equal(L.formaSopa("Guanábana"), "GUANABANA");
  assert.equal(L.formaSopa("Buñuelo"), "BUÑUELO");
  assert.equal(L.formaSopa("Chigüiro"), "CHIGUIRO");
  assert.equal(L.formaSopa("Villa de Leyva"), "VILLADELEYVA");
  assert.equal(L.formaSopa("Árbol"), "ARBOL");
  assert.equal(L.formaSopa("piña"), "PIÑA");
});

test("las palabras del banco solo usan letras que también salen de relleno (ninguna letra delata una palabra)", () => {
  const relleno = new Set(L.RELLENO);
  for (const t of TEMAS) for (const p of t.palabras) for (const ch of p.w) assert.ok(relleno.has(ch), `${p.w}: la «${ch}» no sale de relleno`);
});

// ---------------------------------------------------------------- Armado del tablero
test("cada nivel arma tableros completos: todas las palabras se leen donde dicen y en las direcciones del nivel", () => {
  for (const nv of L.NIVELES) {
    const dirs = new Set(nv.dirs.map(d => d.join(",")));
    for (const tema of TEMAS) {
      for (let s = 1; s <= 12; s++) {
        const az = L.crearAzar(s * 31 + tema.id.length);
        const t = L.generarTablero(L.candidatas(tema, nv, az), nv, az);
        assert.equal(t.n, nv.n);
        assert.equal(t.letras.length, nv.n * nv.n, `${tema.id}/${nv.id}: tamaño`);
        assert.match(t.letras, /^[A-ZÑ]+$/, "solo letras");
        assert.equal(t.palabras.length, nv.palabras, `${tema.id}/${nv.id}/${s}: faltan palabras`);
        for (const p of t.palabras) {
          assert.equal(leer(t, p), p.w, `${p.w} mal puesta`);
          assert.ok(dirs.has([p.dr, p.dc].join(",")), `${p.w} en dirección ${p.dr},${p.dc} no permitida en ${nv.id}`);
          assert.ok(p.w.length <= nv.largoMax);
        }
        // ninguna palabra está dentro de otra (ni al revés)
        for (let i = 0; i < t.palabras.length; i++) for (let j = i + 1; j < t.palabras.length; j++) {
          assert.ok(!L.chocan(t.palabras[i].w, t.palabras[j].w), `${t.palabras[i].w} / ${t.palabras[j].w}`);
        }
        const ordenadas = t.palabras.map(p => p.w).slice().sort((a, b) => a.localeCompare(b));
        igual(t.palabras.map(p => p.w), ordenadas, "lista en orden alfabético");
        if (t.dorada >= 0) assert.ok(t.palabras[t.dorada].w.length >= 5, "la dorada es de 5 letras o más");
      }
    }
  }
});

test("dos palabras nunca se montan en la misma línea (solo se cruzan)", () => {
  const nv = L.NIVELES[2];
  for (let s = 1; s <= 60; s++) {
    const az = L.crearAzar(s);
    const t = L.generarTablero(L.candidatas(TEMAS[s % TEMAS.length], nv, az), nv, az);
    const uso = new Map();
    for (const p of t.palabras) {
      for (const [r, c] of L.celdasDe(p)) {
        const k = r * t.n + c, linea = Math.abs(p.dr) + "," + (p.dr === 0 ? Math.abs(p.dc) : p.dc * Math.sign(p.dr));
        const antes = uso.get(k) || [];
        assert.ok(!antes.includes(linea), `${p.w} se monta sobre otra palabra en ${r},${c}`);
        uso.set(k, antes.concat(linea));
      }
    }
  }
});

test("el mismo azar arma el mismo tablero (para repetir con ?semilla=)", () => {
  const nv = L.NIVELES[1], tema = L.temaInfo("animales");
  const t1 = L.generarTablero(L.candidatas(tema, nv, L.crearAzar(42)), nv, L.crearAzar(42));
  const t2 = L.generarTablero(L.candidatas(tema, nv, L.crearAzar(42)), nv, L.crearAzar(42));
  igual(t1, t2);
});

test("las letras de relleno no forman groserías", () => {
  const nv = L.NIVELES[2];
  for (let s = 1; s <= 300; s++) {
    const az = L.crearAzar(s * 7);
    const t = L.generarTablero(L.candidatas(TEMAS[s % TEMAS.length], nv, az), nv, az);
    const fijas = new Array(t.n * t.n).fill(false);
    t.palabras.forEach(p => L.celdasDe(p).forEach(([r, c]) => { fijas[r * t.n + c] = true; }));
    assert.equal(L.groseriaEn(Array.from(t.letras), t.n, fijas), null, `semilla ${s}`);
  }
  // y la búsqueda sí las detecta
  const n = 4, celdas = Array.from("PUTAXXXXXXXXXXXX");
  assert.equal(L.groseriaEn(celdas, n, new Array(16).fill(false)), "PUTA");
  assert.equal(L.groseriaEn(celdas, n, new Array(16).fill(true)), null, "si es parte de una palabra puesta no cuenta");
});

test("candidatas: deja de últimas las palabras que salieron hace poco y evita las ya usadas en la partida", () => {
  const tema = L.temaInfo("frutas"), nv = L.NIVELES[1];
  const recientes = new Set(tema.palabras.slice(0, 20).map(p => p.w));
  const c = L.candidatas(tema, nv, L.crearAzar(3), new Set(), recientes);
  const primeras = c.slice(0, c.length - 20);
  assert.ok(primeras.every(p => !recientes.has(p.w)), "las recientes van al final");
  const usadas = new Set(["MANGO", "GUAYABA"]);
  assert.ok(L.candidatas(tema, nv, L.crearAzar(3), usadas).every(p => !usadas.has(p.w)));
});

// ---------------------------------------------------------------- Lo que marca el dedo
test("leerLinea: horizontal, vertical y diagonal; nada en zigzag ni fuera de la sopa", () => {
  const t = { n: 3, letras: "ABCDEFGHI" };
  assert.equal(L.leerLinea(t, [0, 0], [0, 2]).s, "ABC");
  assert.equal(L.leerLinea(t, [0, 2], [0, 0]).s, "CBA");
  assert.equal(L.leerLinea(t, [0, 1], [2, 1]).s, "BEH");
  assert.equal(L.leerLinea(t, [0, 0], [2, 2]).s, "AEI");
  assert.equal(L.leerLinea(t, [2, 0], [0, 2]).s, "GEC");
  assert.equal(L.leerLinea(t, [0, 0], [1, 2]), null);
  assert.equal(L.leerLinea(t, [0, 0], [0, 3]), null);
  assert.equal(L.leerLinea(t, [0, -1], [0, 1]), null);
  assert.equal(L.leerLinea(t, [0, 0.5], [0, 1]), null);
  assert.equal(L.leerLinea(t, "0,0", [0, 1]), null);
});

test("buscarEnSeleccion: exacta, al revés y con una letra de más en cada punta (el dedo se resbala)", () => {
  // MANGO en la fila 1, de la columna 1 a la 5
  const t = { n: 7, letras: "XXXXXXX" + "XMANGOX" + "XXXXXXX".repeat(5), palabras: [{ txt: "Mango", w: "MANGO", r: 1, c: 1, dr: 0, dc: 1 }] };
  const exacta = L.buscarEnSeleccion(t, [1, 1], [1, 5]);
  assert.equal(exacta.length, 1);
  igual([exacta[0].a, exacta[0].b, exacta[0].exacta], [[1, 1], [1, 5], true]);
  const reves = L.buscarEnSeleccion(t, [1, 5], [1, 1]);
  igual([reves[0].a, reves[0].b], [[1, 1], [1, 5]], "al revés también cuenta, y la línea queda sobre la palabra");
  const larga = L.buscarEnSeleccion(t, [1, 0], [1, 6]);
  igual([larga[0].a, larga[0].b, larga[0].exacta], [[1, 1], [1, 5], false], "una de más en cada punta");
  igual(L.buscarEnSeleccion(t, [1, 1], [1, 4]), [], "MANG no es MANGO");
  igual(L.buscarEnSeleccion(t, [1, 2], [1, 6]), [], "ANGOX no es MANGO");
  assert.equal(L.buscarEnSeleccion(t, [1, 1], [1, 1]), null, "una sola letra no es selección");
  assert.equal(L.buscarEnSeleccion(t, [1, 1], [2, 3]), null, "zigzag");
});

// ---------------------------------------------------------------- Partida
test("encontrar una palabra: 10 puntos por letra, la dorada el doble, y queda del primero que la marca", () => {
  const P = partida({ semilla: 11 });
  const tab = P.e.tablero;
  const normal = tab.palabras.findIndex((p, i) => i !== tab.dorada);
  const r1 = marcar(P, 1, normal);
  assert.ok(r1.ok);
  assert.equal(r1.puntos, tab.palabras[normal].w.length * 10);
  assert.equal(P.e.jugadores[1].puntos, r1.puntos);
  // La Ardilla llega tarde a la misma palabra (y además al revés)
  const r2 = marcar(P, 2, normal, true);
  igual([r2.ok, r2.motivo, r2.por], [false, "ya", 1]);
  const r3 = marcar(P, 1, normal);
  igual([r3.ok, r3.motivo, r3.por], [false, "ya", 1]);
  if (tab.dorada >= 0) {
    const rd = marcar(P, 2, tab.dorada, true);
    assert.ok(rd.ok && rd.dorada);
    assert.equal(rd.puntos, tab.palabras[tab.dorada].w.length * 20);
    assert.equal(P.e.jugadores[2].doradas, 1);
  }
  igual(L.seleccionar(P.e, 1, [0, 0], [1, 2], P.t), { ok: false, motivo: "recta" });
});

test("marcar letras que no son de la lista no da puntos", () => {
  const P = partida({ semilla: 5 });
  const tab = P.e.tablero;
  // busca dos celdas vecinas que no formen palabra de la lista
  let hecho = false;
  for (let r = 0; r < tab.n && !hecho; r++) {
    const res = L.seleccionar(P.e, 1, [r, 0], [r, 1], P.t);
    if (!res.ok) { igual(res, { ok: false, motivo: "no" }); hecho = true; }
  }
  assert.ok(hecho);
  assert.equal(P.e.jugadores[1].puntos, 0);
});

test("al encontrar todas, el tablero se cierra; luego viene el siguiente y al final el resultado", () => {
  const P = partida({ tableros: 3, tema: "azar", semilla: 9 });
  assert.equal(P.e.plan.length, 3);
  assert.equal(new Set(P.e.plan).size, 3, "al azar: cada tablero de un tema distinto");
  for (let tablero = 0; tablero < 3; tablero++) {
    P.e.tablero.palabras.forEach((_, i) => assert.ok(marcar(P, 1 + (i % 2), i).ok));
    assert.equal(L.avanzar(P.e, P.pasar(10), P.ctx), "resumen");
    assert.equal(P.e.motivo, "completo");
    assert.equal(L.avanzar(P.e, P.pasar(L.DURACION.resumen - 100), P.ctx), null);
    const sig = L.avanzar(P.e, P.pasar(200), P.ctx);
    if (tablero < 2) {
      assert.equal(sig, "listos");
      assert.equal(L.avanzar(P.e, P.pasar(L.DURACION.listos), P.ctx), "jugando");
    } else assert.equal(sig, "final");
  }
  assert.equal(P.e.historial.length, 3);
  assert.ok(P.e.historial.every(h => h.motivo === "completo" && h.halladas === h.total));
  assert.match(L.tituloFinal(P.e), /Ganó|Empate/);
});

test("un tema fijo no repite palabras entre tableros de la misma partida", () => {
  const P = partida({ tableros: 3, tema: "colores", nivel: "facil", semilla: 4 });
  const vistas = new Set();
  for (let k = 0; k < 3; k++) {
    for (const p of P.e.tablero.palabras) { assert.ok(!vistas.has(p.w), `${p.w} repetida`); vistas.add(p.w); }
    L.manejarBoton(P.e, 1, "pausa", P.t, P.ctx);
    L.manejarBoton(P.e, 1, "rendirse", P.t, P.ctx);
    assert.equal(P.e.fase, "resumen");
    L.manejarBoton(P.e, 1, "siguiente", P.t, P.ctx);
    if (k < 2) { assert.equal(P.e.fase, "listos"); L.avanzar(P.e, P.pasar(L.DURACION.listos), P.ctx); }
  }
  assert.equal(P.e.fase, "final");
});

test("con reloj, el tablero se cierra al acabarse el tiempo y las que faltaron se muestran en gris", () => {
  const P = partida({ reloj: 180000, semilla: 3 });
  assert.ok(marcar(P, 1, 0).ok);
  assert.equal(L.tiempoRestante(P.e, P.t), 180000);
  assert.equal(L.avanzar(P.e, P.pasar(179000), P.ctx), null);
  assert.equal(L.avanzar(P.e, P.pasar(1000), P.ctx), "resumen");
  assert.equal(P.e.motivo, "tiempo");
  const ui = L.uiParaSlot(P.e, 2, P.t, {});
  assert.equal(ui.ui, "sopa");
  const grises = ui.lineas.filter(x => x[4] === 0);
  assert.equal(grises.length, P.e.tablero.palabras.length - 1);
  assert.match(ui.bloqueo, /tiempo/);
  igual(L.seleccionar(P.e, 1, [0, 0], [0, 1], P.t), { ok: false, motivo: "espera" }, "ya no se puede marcar");
});

test("la pausa congela el reloj, tapa la sopa (no se puede marcar) y «Ver las que faltan» cierra el tablero", () => {
  const P = partida({ reloj: 180000, semilla: 8 });
  P.pasar(10000);
  assert.equal(L.accionPausa(P.e, P.t), "pausa");
  P.pasar(600000);
  assert.equal(L.avanzar(P.e, P.t, P.ctx), null, "en pausa no pasa nada");
  assert.equal(marcar(P, 1, 0).motivo, "espera");
  const ui = L.uiParaSlot(P.e, 1, P.t, {});
  assert.equal(ui.ui, "buttons");
  assert.ok(ui.buttons.some(b => b.id === "rendirse"));
  assert.equal(L.accionPausa(P.e, P.t), "seguir");
  assert.equal(L.tiempoRestante(P.e, P.t), 170000, "la pausa no gastó tiempo");
});

test("rendirse desde la pausa: el tablero se cierra como «rendido»", () => {
  const P = partida({ semilla: 8 });
  L.accionPausa(P.e, P.t);
  assert.equal(L.manejarBoton(P.e, 1, "rendirse", P.t, P.ctx), "fase");
  assert.equal(P.e.fase, "resumen");
  assert.equal(P.e.motivo, "rendido");
  assert.equal(P.e.pausado, false);
});

test("ayuditas: tras un rato sin hallazgos brilla la primera letra de una palabra (nunca la dorada) y luego más", () => {
  const P = partida({ semilla: 21 });
  assert.equal(L.revisarPista(P.e, P.pasar(L.PISTA_ESPERA - 1000), Math.random), false);
  assert.equal(L.revisarPista(P.e, P.pasar(1000), () => 0.5), true);
  const pista = P.e.pista;
  assert.ok(pista && pista.k === 1);
  assert.notEqual(pista.idx, P.e.tablero.dorada);
  const p = P.e.tablero.palabras[pista.idx];
  igual(L.celdasPista(P.e), [[p.r, p.c]]);
  assert.equal(L.revisarPista(P.e, P.pasar(L.PISTA_SUBE), Math.random), true);
  assert.equal(P.e.pista.k, 2);
  igual(L.celdasPista(P.e), L.celdasDe(p).slice(0, 2));
  // la encuentran: la ayudita se apaga y el conteo vuelve a empezar
  assert.ok(marcar(P, 2, pista.idx).ok);
  assert.equal(P.e.pista, null);
  assert.equal(L.revisarPista(P.e, P.pasar(L.PISTA_ESPERA - 1), Math.random), false);
  assert.equal(L.revisarPista(P.e, P.pasar(1), Math.random), true);
});

test("sin ayuditas no brilla nada", () => {
  const P = partida({ pistas: false, semilla: 21 });
  assert.equal(L.revisarPista(P.e, P.pasar(10 * L.PISTA_ESPERA), Math.random), false);
  assert.equal(P.e.pista, null);
});

test("todos juntos: resultado del equipo con el tiempo total", () => {
  const P = partida({ modo: "equipo", tableros: 1, semilla: 13 });
  P.pasar(65000);
  P.e.tablero.palabras.forEach((_, i) => marcar(P, (i % 2) + 1, i));
  assert.equal(L.avanzar(P.e, P.t, P.ctx), "resumen");
  const r = L.resultadoEquipo(P.e);
  igual([r.completo, r.halladas, r.total, r.ms], [true, P.e.tablero.palabras.length, P.e.tablero.palabras.length, 65000]);
  assert.match(L.tituloFinal(P.e), /Lo lograron.*1:05/);
  const ui = L.uiParaSlot(P.e, 1, P.t, {});
  assert.equal(ui.equipo, true);
  assert.match(ui.bloqueo, /todas/);
});

test("clasificación con empates y título final de la batalla", () => {
  const e = L.crearEstado();
  e.jugadores = { 1: { puntos: 90, palabras: 2, doradas: 0 }, 2: { puntos: 90, palabras: 1, doradas: 1 }, 3: { puntos: 40, palabras: 1, doradas: 0 } };
  const cl = L.clasificacion(e);
  igual(cl.map(x => [x.slot, x.puesto]), [[1, 1], [2, 1], [3, 3]]);
  assert.match(L.tituloFinal(e), /Empate entre Oso y Ardilla/);
  e.jugadores[2].puntos = 50;
  assert.match(L.tituloFinal(e), /Ganó Oso/);
});

// ---------------------------------------------------------------- Celular
test("menú del celular: botones ≤ 6 por página y se llega a todos los temas", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1]);
  const main = L.uiParaSlot(e, 1, 0, { generos: GENEROS });
  igual(main.buttons.map(b => b.id), ["empezar", "temas", "nivel", "modo", "opciones"]);
  const vistos = new Set();
  assert.equal(L.manejarBoton(e, 1, "temas", 0, {}), "pagina");
  for (let pag = 0; pag < 5; pag++) {
    const ui = L.uiParaSlot(e, 1, 0, {});
    assert.ok(ui.buttons.length <= 6);
    ui.buttons.filter(b => b.id.startsWith("tema:")).forEach(b => vistos.add(b.id.slice(5)));
    if (!ui.buttons.some(b => b.id === "mas")) break;
    L.manejarBoton(e, 1, "mas", 0, {});
  }
  igual([...vistos].sort(), L.TEMAS.map(t => t.id).sort());
  assert.equal(L.manejarBoton(e, 1, "tema:musica", 0, {}), "ajustes");
  assert.equal(e.tema, "musica");
  assert.equal(e.paginas[1], "main");
  assert.equal(L.manejarBoton(e, 1, "tema:nada", 0, {}), null);
  for (const pag of ["nivel", "modo", "opciones"]) {
    L.manejarBoton(e, 1, pag, 0, {});
    const ui = L.uiParaSlot(e, 1, 0, { generos: GENEROS });
    assert.ok(ui.buttons.length <= 6, pag);
    assert.ok(ui.buttons.some(b => b.id === "volver"), pag);
    L.manejarBoton(e, 1, "volver", 0, {});
  }
});

test("opciones: tableros, reloj, ayuditas, voz y música cambian con un toque", () => {
  const e = L.crearEstado();
  assert.equal(e.tableros, 3);
  L.manejarBoton(e, 1, "tableros", 0, {}); assert.equal(e.tableros, 5);
  L.manejarBoton(e, 1, "tableros", 0, {}); assert.equal(e.tableros, 1);
  L.manejarBoton(e, 0, "tableros:3", 0, {}); assert.equal(e.tableros, 3);
  L.manejarBoton(e, 1, "reloj", 0, {}); assert.equal(e.reloj, 180000);
  L.manejarBoton(e, 0, "reloj:0", 0, {}); assert.equal(e.reloj, 0);
  L.manejarBoton(e, 1, "pistas", 0, {}); assert.equal(e.pistas, false);
  L.manejarBoton(e, 1, "voz", 0, {}); assert.equal(e.voz, false);
  L.manejarBoton(e, 1, "nivel:dificil", 0, {}); assert.equal(e.nivel, "dificil");
  L.manejarBoton(e, 1, "modo:equipo", 0, {}); assert.equal(e.modo, "equipo");
  L.manejarBoton(e, 1, "opciones", 0, {});
  L.manejarBoton(e, 1, "musica", 0, {});
  assert.equal(e.paginas[1], "musica1");
  assert.equal(L.manejarBoton(e, 1, "musica:salsa", 0, { generos: GENEROS }), "musica");
  assert.equal(e.musica, "salsa");
  assert.equal(e.paginas[1], "opciones", "después de elegir música vuelve a las opciones");
  assert.equal(L.manejarBoton(e, 1, "musica:no", 0, { generos: GENEROS }), "musica");
  assert.equal(e.musica, "");
});

test("la sopa del celular: letras, lista, líneas encontradas, ayudita y puntos propios", () => {
  const P = partida({ semilla: 17, slots: [1, 2, 3] });
  const tab = P.e.tablero;
  let ui = L.uiParaSlot(P.e, 3, P.t, {});
  assert.equal(ui.ui, "sopa");
  assert.equal(ui.n, tab.n);
  assert.equal(ui.letras, tab.letras);
  igual(ui.palabras, tab.palabras.map(p => p.w));
  igual(ui.hallado, tab.palabras.map(() => 0));
  igual(ui.lineas, []);
  assert.equal(ui.dorada, tab.dorada);
  assert.ok(JSON.stringify(ui).length < 2500, "mensaje liviano");
  const r = marcar(P, 2, 0, true);
  assert.ok(r.ok);
  ui = L.uiParaSlot(P.e, 3, P.t, {});
  const p = tab.palabras[0], f = finDe(p);
  igual(ui.lineas, [[p.r, p.c, f[0], f[1], 2]], "la línea va de la primera a la última letra aunque se marque al revés");
  assert.equal(ui.hallado[0], 2);
  assert.equal(ui.puntos, 0);
  assert.equal(L.uiParaSlot(P.e, 2, P.t, {}).puntos, r.puntos);
  assert.equal(ui.bloqueo, undefined);
});

test("antes del tablero el celular dice «prepárense»; al final, el puesto de cada uno", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1, 2]);
  e.tableros = 1;
  const ctx = { azar: L.crearAzar(1) };
  L.manejarBoton(e, 2, "empezar", 0, ctx);
  const ui = L.uiParaSlot(e, 2, 0, {});
  assert.equal(ui.ui, "message");
  assert.match(ui.text, /Prepárense, Ardilla/);
  L.avanzar(e, L.DURACION.listos, ctx);
  const P = { e, t: L.DURACION.listos + 10 };
  e.tablero.palabras.forEach((_, i) => L.seleccionar(e, i === 0 ? 2 : 1, [e.tablero.palabras[i].r, e.tablero.palabras[i].c], finDe(e.tablero.palabras[i]), P.t));
  L.avanzar(e, P.t, ctx);
  L.manejarBoton(e, 1, "siguiente", P.t, ctx);
  assert.equal(e.fase, "final");
  assert.match(L.uiParaSlot(e, 1, P.t, {}).title, /Ganaste/);
  assert.match(L.uiParaSlot(e, 2, P.t, {}).title, /segundo/);
  assert.equal(L.manejarBoton(e, 1, "otra", P.t, ctx), "empezar");
  assert.equal(e.fase, "listos");
  assert.equal(e.jugadores[1].puntos, 0, "la revancha empieza en cero");
});

test("un celular que entra a mitad del tablero recibe la sopa y puede jugar", () => {
  const P = partida({ slots: [1], semilla: 2 });
  L.unirJugador(P.e, 4);
  assert.equal(L.uiParaSlot(P.e, 4, P.t, {}).ui, "sopa");
  assert.ok(marcar(P, 4, 1).ok);
  assert.ok(L.slotsVisibles(P.e).includes(4));
});

test("START: empieza, pasa al siguiente tablero, da la revancha y quita la pausa", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1]);
  e.tableros = 1;
  const ctx = { azar: L.crearAzar(6) };
  assert.equal(L.accionStart(e, 0, ctx), "empezar");
  assert.equal(L.accionStart(e, 10, ctx), null, "durante la cuenta regresiva no hace nada");
  L.accionPausa(e, 20);
  assert.equal(L.accionStart(e, 30, ctx), "seguir");
  L.avanzar(e, L.DURACION.listos + 100, ctx);
  assert.equal(e.fase, "jugando");
  L.accionPausa(e, 5000);
  L.manejarBoton(e, 1, "rendirse", 5000, ctx);
  assert.equal(L.accionStart(e, 5100, ctx), "fase");
  assert.equal(e.fase, "final");
  assert.equal(L.accionStart(e, 5200, ctx), "empezar");
});

test("la voz tiene listo todo lo del tablero (palabras con tilde, ayuditas y cierre)", () => {
  const P = partida({ tema: "frutas", semilla: 30 });
  // [{ texto, region }]: las palabras siempre con la voz neutra; lo demás con el narrador
  const lista = L.textosTablero(P.e), textos = lista.map(x => x.texto);
  for (const [i, p] of P.e.tablero.palabras.entries()) assert.ok(textos.includes(L.vozPalabra(p, i === P.e.tablero.dorada)));
  L.VOZ_PISTA.forEach(x => assert.ok(textos.includes(x)));
  assert.ok(lista.every(x => x.region === ""), "sin narrador todo va con la voz neutra");
  const costeno = L.textosTablero(P.e, "costeno");
  assert.equal(costeno.length, lista.length);
  for (const [i, p] of P.e.tablero.palabras.entries()) {
    assert.ok(costeno.some(x => x.texto === L.vozPalabra(p, i === P.e.tablero.dorada) && x.region === ""), "palabras con voz neutra");
  }
  assert.ok(costeno.some(x => x.texto === "¡Ajá, a buscar!" || x.texto.endsWith("¡Ajá, a buscar!")), "el tablero lo anuncia el costeño");
  assert.ok(costeno.filter(x => x.region === "costeno").length >= 7);
  assert.ok(lista.length <= 200, "cabe en CMVoz.precargar");
  assert.equal(L.vozPalabra({ txt: "Guanábana" }, false), "¡Guanábana!");
  assert.match(L.vozPalabra({ txt: "Guanábana" }, true), /dorada/);
  assert.equal(L.vozTablero(P.e), "Frutas. ¡A buscar!");
});
