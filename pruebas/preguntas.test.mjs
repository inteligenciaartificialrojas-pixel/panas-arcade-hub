// Pruebas del «Concurso de preguntas» (preguntas.html).
// Ejecutar desde la raíz del proyecto:  node --test pruebas/preguntas.test.mjs
// Extrae la lógica pura entre «// <logica>» y «// </logica>» y la ejecuta en un vm sin DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = fs.readFileSync(path.join(RAIZ, "preguntas.html"), "utf8");

function cargarLogica() {
  const a = HTML.indexOf("// <logica>");
  const b = HTML.indexOf("// </logica>");
  assert.ok(a >= 0 && b > a, "faltan las marcas // <logica> y // </logica>");
  // Contexto vacío: si la lógica tocara document/window/localStorage, fallaría aquí
  return vm.runInNewContext(HTML.slice(a, b) + "\n;LOGICA", {}, { filename: "preguntas-logica.js" });
}
const L = cargarLogica();
// Los objetos del vm vienen de otro «realm»: se comparan como JSON
const plano = x => JSON.parse(JSON.stringify(x));
const igual = (a, b, msg) => assert.deepEqual(plano(a), plano(b), msg);
const CATS = L.CATEGORIAS.filter(c => c.id !== "mezcla").map(c => c.id);

// Partida de prueba con reloj manual
function partida({ cat = "mezcla", cantidad = 10, slots = [1, 2], semilla = 7 } = {}) {
  const e = L.crearEstado();
  e.cat = cat; e.cantidad = cantidad;
  L.fijarConectados(e, slots);
  const ctx = { azar: L.crearAzar(semilla), recientes: [] };
  let t = 1000;
  assert.equal(L.manejarBoton(e, 1, "empezar", t, ctx), "empezar");
  assert.equal(e.fase, "listos");
  t += L.DURACION.listos;
  assert.equal(L.avanzar(e, t), "pregunta");
  return { e, ctx, get t() { return t; }, pasar(ms) { t += ms; return t; } };
}

// ---------------------------------------------------------------- Banco
test("el banco tiene al menos 220 preguntas y pasa la validación", () => {
  assert.ok(L.BANCO.length >= 220, `solo hay ${L.BANCO.length}`);
  igual(L.validarBanco(L.BANCO), []);
});

test("todas las categorías pedidas tienen al menos 25 preguntas", () => {
  const n = L.contarPorCategoria(L.BANCO);
  igual(Object.keys(n).sort(), CATS.slice().sort());
  for (const c of CATS) assert.ok(n[c] >= 25, `${c}: ${n[c]}`);
});

test("cada pregunta tiene 4 opciones distintas y cortas, y un dato curioso", () => {
  for (const q of L.BANCO) {
    assert.equal(q.opciones.length, 4, q.texto);
    assert.equal(new Set(q.opciones.map(L.normalizar)).size, 4, q.texto);
    for (const o of q.opciones) assert.ok(o.length <= 32, `opción larga: ${o}`);
    assert.ok(q.texto.length <= 120, q.texto);
    assert.ok(q.dato.length >= 10 && q.dato.length <= 150, q.texto);
    assert.equal(q.correcta, 0);
  }
});

test("ids estables y sin preguntas repetidas", () => {
  assert.equal(new Set(L.BANCO.map(q => q.id)).size, L.BANCO.length);
  assert.equal(new Set(L.BANCO.map(q => L.normalizar(q.texto))).size, L.BANCO.length);
  igual(L.expandirBanco(L.BANCO_CRUDO).map(q => q.id), L.BANCO.map(q => q.id));
});

test("los refranes se muestran como «…» para completar", () => {
  for (const q of L.BANCO.filter(x => x.cat === "ref")) assert.match(q.texto, /^«.+…»$/);
});

test("sin temas de política, violencia ni tristeza", () => {
  // Límites de palabra con letras acentuadas («\b» de JS solo entiende ASCII); «Iglesias» (Julio) no cuenta
  const prohibidas = /(?<!\p{L})(muert\p{L}*|muri[oó]|mat[oó]|guerra\p{L}*|asesin\p{L}*|masacre\p{L}*|violen\p{L}*|narco\p{L}*|secuestr\p{L}*|presidente\p{L}*|pol[ií]tic\p{L}*|elecci[oó]n\p{L}*|partido liberal|partido conservador|religi\p{L}*|iglesia|suicid\p{L}*|c[aá]ncer|funeral\p{L}*|tragedia\p{L}*|accidente\p{L}*|enfermedad\p{L}*|llorar|triste\p{L}*)(?!\p{L})/iu;
  assert.match("y entonces murió", prohibidas, "la expresión detecta palabras con tilde");
  for (const f of L.BANCO_CRUDO) {
    const txt = f.slice(1).join(" | ");
    assert.doesNotMatch(txt, prohibidas, txt);
  }
});

test("el detector de opciones repetidas funciona", () => {
  const malo = L.expandirBanco([["col", "¿Pregunta de prueba?", "Bogotá", "bogota", "Cali", "Pasto", "Un dato de prueba."]]);
  assert.ok(L.validarBanco(malo).some(x => /repetidas/.test(x)));
  const largo = L.expandirBanco([["zzz", "¿Pregunta de prueba?", "A".repeat(40), "B", "C", "D", "corto"]]);
  const errs = L.validarBanco(largo);
  assert.ok(errs.some(x => /categoría/.test(x)) && errs.some(x => /32/.test(x)) && errs.some(x => /dato/.test(x)));
});

// ---------------------------------------------------------------- Estilo compartido con el celular
test("colores y símbolos de las opciones iguales a los del mando (mando.html)", () => {
  const mando = fs.readFileSync(path.join(RAIZ, "mando.html"), "utf8");
  const m = mando.match(/const QUIZ_STYLE = (\[[^\]]+\]);/);
  assert.ok(m, "no se encontró QUIZ_STYLE en mando.html");
  const estilo = vm.runInNewContext(m[1]);
  igual(L.ESTILO_OPCIONES.map(o => [o.color, o.simbolo]), estilo.map(o => [o.c, o.s]));
  igual(L.ESTILO_OPCIONES.map(o => o.simbolo), ["▲", "◆", "●", "■"]);
});

test("jugadores con los nombres, avatares y colores del protocolo", () => {
  igual(Object.keys(L.JUGADORES).map(Number), [1, 2, 3, 4]);
  igual([1, 2, 3, 4].map(s => [L.JUGADORES[s].nombre, L.JUGADORES[s].color]),
    [["Oso", "#3b82f6"], ["Ardilla", "#ef4444"], ["Ratón", "#22c55e"], ["Burro", "#eab308"]]);
});

// ---------------------------------------------------------------- Selección
test("elige preguntas de la categoría pedida, sin repetir, con la correcta conservada", () => {
  for (const cat of CATS) {
    const qs = L.elegirPreguntas(L.BANCO, cat, 15, L.crearAzar(3), []);
    assert.equal(qs.length, 15);
    assert.equal(new Set(qs.map(q => q.id)).size, 15);
    for (const q of qs) {
      assert.equal(q.cat, cat);
      const orig = L.BANCO.find(x => x.id === q.id);
      assert.equal(q.opciones[q.correcta], orig.opciones[orig.correcta]);
      igual(q.opciones.slice().sort(), orig.opciones.slice().sort());
    }
  }
});

test("la mezcla reparte temas y no repite tema seguido", () => {
  for (let semilla = 1; semilla <= 40; semilla++) {
    const qs = L.elegirPreguntas(L.BANCO, "mezcla", 15, L.crearAzar(semilla), []);
    assert.equal(qs.length, 15);
    assert.equal(new Set(qs.map(q => q.cat)).size, CATS.length);
    for (let i = 1; i < qs.length; i++) assert.notEqual(qs[i].cat, qs[i - 1].cat, `semilla ${semilla}, posición ${i}`);
  }
});

test("la posición de la respuesta correcta queda repartida", () => {
  const cuenta = [0, 0, 0, 0];
  for (let s = 1; s <= 200; s++) for (const q of L.elegirPreguntas(L.BANCO, "mezcla", 10, L.crearAzar(s), [])) cuenta[q.correcta]++;
  for (const c of cuenta) assert.ok(c > 400 && c < 600, `reparto ${cuenta}`);
});

test("misma semilla, mismas preguntas (determinista)", () => {
  const a = L.elegirPreguntas(L.BANCO, "mezcla", 10, L.crearAzar(99), []);
  const b = L.elegirPreguntas(L.BANCO, "mezcla", 10, L.crearAzar(99), []);
  igual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test("prefiere preguntas que no han salido hace poco", () => {
  const primera = L.elegirPreguntas(L.BANCO, "coc", 15, L.crearAzar(5), []);
  const rec = L.registrarRecientes([], primera);
  const segunda = L.elegirPreguntas(L.BANCO, "coc", 15, L.crearAzar(6), rec);
  const ids1 = new Set(primera.map(q => q.id));
  assert.ok(segunda.every(q => !ids1.has(q.id)), "la segunda partida repitió preguntas habiendo nuevas");
  // Con todo visto, vuelve primero a las más viejas
  const todas = L.BANCO.filter(q => q.cat === "coc").map(q => q.id);
  const tercera = L.elegirPreguntas(L.BANCO, "coc", 5, L.crearAzar(1), todas);
  igual(tercera.map(q => q.id).sort(), todas.slice(0, 5).sort());
});

test("registrarRecientes no duplica y respeta el máximo", () => {
  const qs = L.BANCO.slice(0, 10);
  let r = L.registrarRecientes([], qs);
  r = L.registrarRecientes(r, qs.slice(0, 3));
  assert.equal(r.length, 10);
  igual(r.slice(-3), qs.slice(0, 3).map(q => q.id));
  assert.equal(L.registrarRecientes([], L.BANCO, 50).length, 50);
});

// ---------------------------------------------------------------- Puntos
test("puntos: 100 por acierto + bono de rapidez de hasta 50", () => {
  assert.equal(L.calcularPuntos(false, 1000), 0);
  assert.equal(L.calcularPuntos(true, 0), 150);
  assert.equal(L.calcularPuntos(true, L.TIEMPO_PREGUNTA), 100);
  assert.equal(L.calcularPuntos(true, L.TIEMPO_PREGUNTA / 2), 125);
  assert.equal(L.calcularPuntos(true, 99999), 100);
  for (let ms = 0; ms <= L.TIEMPO_PREGUNTA; ms += 137) {
    const p = L.calcularPuntos(true, ms);
    assert.ok(p >= 100 && p <= 150 && p % 5 === 0, `${ms} ms → ${p}`);
  }
  assert.equal(L.TIEMPO_PREGUNTA, 25000);
});

// ---------------------------------------------------------------- Partida completa
test("partida: respuestas, cierre anticipado, revelación, marcador y final", () => {
  const p = partida({ cantidad: 10, slots: [1, 2, 3] });
  const { e } = p;
  assert.equal(e.preguntas.length, 10);
  let q = L.preguntaActual(e);
  const mal = (q.correcta + 1) % 4;

  p.pasar(2500);
  assert.equal(L.responder(e, 1, q.correcta, p.t), true);
  assert.equal(L.responder(e, 1, mal, p.t), false, "solo cuenta la primera respuesta");
  assert.equal(L.responder(e, 2, 7, p.t), false, "opción inválida");
  assert.equal(L.responder(e, 2, "1", p.t), false, "choice debe ser número");
  p.pasar(10000);
  assert.equal(L.responder(e, 2, mal, p.t), true);
  assert.equal(L.avanzar(e, p.t), null, "falta el Ratón");
  p.pasar(100);
  assert.equal(L.responder(e, 3, q.correcta, p.t), true);
  assert.equal(L.todosRespondieron(e), true);
  assert.equal(L.avanzar(e, p.pasar(500)), null, "espera un momento tras la última respuesta");
  assert.equal(L.avanzar(e, p.pasar(L.DURACION.cierreTodos)), "revelar");

  const r = e.resultados;
  assert.equal(r[1].acierto, true);
  assert.equal(r[1].puntos, L.calcularPuntos(true, 2500));
  assert.equal(r[2].acierto, false);
  assert.equal(r[2].puntos, 0);
  assert.equal(r[3].puntos, L.calcularPuntos(true, 12600));
  assert.equal(e.jugadores[1].aciertos, 1);
  assert.match(L.titularRevelar(e), /Acertaron 2 de 3/);

  // Celulares en la revelación
  const u1 = L.uiParaSlot(e, 1, p.t), u2 = L.uiParaSlot(e, 2, p.t);
  assert.equal(u1.ui, "quiz"); assert.equal(u1.result, "correct"); assert.equal(u1.points, r[1].puntos); assert.equal(u1.locked, true);
  assert.equal(u1.score, r[1].puntos);
  assert.equal(u2.result, "wrong"); assert.equal(u2.points, 0); assert.equal(u2.chosen, mal);
  assert.match(u2.toast, /^Era: /);

  assert.equal(L.avanzar(e, p.pasar(L.DURACION.revelar - 1)), null);
  assert.equal(L.avanzar(e, p.pasar(1)), "marcador");
  const m = L.uiParaSlot(e, 1, p.t);
  assert.equal(m.ui, "buttons");
  assert.ok(m.buttons.some(b => b.id === "siguiente") && m.buttons.some(b => b.id === "pausa"));
  assert.equal(L.avanzar(e, p.pasar(L.DURACION.marcador)), "pregunta");
  assert.equal(e.idx, 1);
  igual(Object.keys(e.respuestas), []);

  // Resto de preguntas sin responder: se cierran solas a los 25 s
  for (let i = 1; i < 10; i++) {
    assert.equal(L.avanzar(e, p.pasar(L.TIEMPO_PREGUNTA - 1)), null);
    assert.equal(L.avanzar(e, p.pasar(1)), "revelar");
    assert.ok(Object.values(e.resultados).every(x => x.puntos === 0 && !x.respondio));
    const sig = L.avanzar(e, p.pasar(L.DURACION.revelar));
    assert.equal(sig, i === 9 ? "final" : "marcador", "tras la última pregunta va directo al final");
    if (sig === "marcador") assert.equal(L.avanzar(e, p.pasar(L.DURACION.marcador)), "pregunta");
  }
  assert.equal(e.fase, "final");
  const cl = L.clasificacion(e);
  igual(cl.map(x => x.slot), [1, 3, 2]);
  igual(cl.map(x => x.puesto), [1, 2, 3]);
  assert.match(L.tituloFinal(cl), /Ganó Oso/);
  const fin = L.uiParaSlot(e, 3, p.t);
  assert.match(fin.title, /segundo/);
  igual(fin.buttons.map(b => b.id), ["otra", "menu"]);
});

test("empates comparten puesto y el título lo dice", () => {
  const e = L.crearEstado();
  e.jugadores = { 1: { puntos: 300, aciertos: 2, ultimo: 0 }, 2: { puntos: 300, aciertos: 3, ultimo: 0 }, 4: { puntos: 100, aciertos: 1, ultimo: 0 } };
  const cl = L.clasificacion(e);
  igual(cl.map(x => [x.slot, x.puesto]), [[2, 1], [1, 1], [4, 3]]);
  assert.match(L.tituloFinal(cl), /Empate entre Ardilla y Oso/);
});

test("la pausa congela el reloj y no deja responder", () => {
  const p = partida({ slots: [1] });
  const { e } = p;
  p.pasar(5000);
  assert.equal(L.accionPausa(e, p.t), "pausa");
  assert.equal(e.pausado, true);
  const congelado = L.tiempoRestante(e, p.t);
  p.pasar(60000);
  assert.equal(L.tiempoRestante(e, p.t), congelado);
  assert.equal(L.avanzar(e, p.t), null);
  assert.equal(L.responder(e, 1, 0, p.t), false);
  const u = L.uiParaSlot(e, 1, p.t);
  assert.equal(u.ui, "buttons");
  igual(u.buttons.map(b => b.id), ["seguir", "terminar"]);
  assert.equal(L.accionPausa(e, p.t), "seguir");
  assert.equal(L.tiempoRestante(e, p.t), congelado);
  assert.equal(L.responder(e, 1, L.preguntaActual(e).correcta, p.pasar(1000)), true);
  assert.equal(e.respuestas[1].ms, 6000, "el tiempo de la pausa no cuenta");
});

test("PAUSA solo funciona durante la partida y «Terminar» lleva al podio", () => {
  const e = L.crearEstado();
  assert.equal(L.accionPausa(e, 0), null, "en el inicio no hay pausa");
  const p = partida({ slots: [1, 2] });
  assert.equal(L.manejarBoton(p.e, 2, "terminar", p.t, p.ctx), null, "terminar solo desde la pausa");
  assert.equal(L.manejarBoton(p.e, 2, "pausa", p.t, p.ctx), "pausa");
  assert.equal(L.manejarBoton(p.e, 2, "terminar", p.t, p.ctx), "fase");
  assert.equal(p.e.fase, "final");
  assert.equal(p.e.pausado, false);
  assert.equal(p.e.jugadas, 0, "no se cerró ninguna pregunta");
});

test("«jugadas» cuenta solo las preguntas cerradas", () => {
  const p = partida({ slots: [1] });
  L.avanzar(p.e, p.pasar(L.TIEMPO_PREGUNTA));
  L.avanzar(p.e, p.pasar(L.DURACION.revelar));
  L.avanzar(p.e, p.pasar(L.DURACION.marcador));
  assert.equal(p.e.fase, "pregunta");
  assert.equal(p.e.jugadas, 1);
  L.pausar(p.e, p.t);
  L.terminarPartida(p.e, p.t);
  assert.equal(p.e.jugadas, 1);
  L.empezarPartida(p.e, p.t, L.crearAzar(4), []);
  assert.equal(p.e.jugadas, 0);
});

test("START: empieza, sigue tras la pausa, salta el marcador y vuelve a jugar", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1]);
  const ctx = { azar: L.crearAzar(1), recientes: [] };
  let t = 0;
  assert.equal(L.accionStart(e, t, ctx), "empezar");
  assert.equal(L.accionStart(e, t, ctx), null, "durante «prepárense» START no hace nada");
  L.avanzar(e, t += L.DURACION.listos);
  L.accionPausa(e, t);
  assert.equal(L.accionStart(e, t += 500, ctx), "seguir");
  L.avanzar(e, t += L.TIEMPO_PREGUNTA);
  L.avanzar(e, t += L.DURACION.revelar);
  assert.equal(e.fase, "marcador");
  assert.equal(L.accionStart(e, t, ctx), "fase");
  assert.equal(e.fase, "pregunta");
  assert.equal(e.idx, 1);
  L.terminarPartida(e, t);
  const antes = e.partida;
  assert.equal(L.accionStart(e, t, ctx), "empezar", "en el final START = jugar otra vez");
  assert.equal(e.partida, antes + 1);
  assert.equal(e.jugadores[1].puntos, 0);
});

test("entrar a mitad de partida y salir no traban el juego", () => {
  const p = partida({ slots: [1, 2] });
  const { e } = p;
  const q = L.preguntaActual(e);
  p.pasar(1000);
  assert.equal(L.responder(e, 1, q.correcta, p.t), true);
  L.salirJugador(e, 2);   // el Ardilla se va: ya respondieron todos los que quedan
  assert.equal(L.avanzar(e, p.pasar(L.DURACION.cierreTodos)), "revelar");
  assert.ok(e.resultados[2], "el que salió sigue en el marcador");
  L.avanzar(e, p.pasar(L.DURACION.revelar));
  L.avanzar(e, p.pasar(L.DURACION.marcador));
  assert.equal(e.fase, "pregunta");
  // Llega el Burro a mitad de partida y puede responder
  L.unirJugador(e, 4);
  assert.equal(L.uiParaSlot(e, 4, p.t).ui, "quiz");
  assert.equal(L.responder(e, 4, L.preguntaActual(e).correcta, p.pasar(2000)), true);
  assert.equal(e.jugadores[4].puntos, 0);
  igual(L.slotsVisibles(e), [1, 2, 4]);
});

test("respuestas antes de la gracia (de la pregunta anterior) se ignoran", () => {
  const p = partida({ slots: [1] });
  assert.equal(L.responder(p.e, 1, 0, p.pasar(L.GRACIA_MS - 1)), false);
  assert.equal(L.responder(p.e, 1, 0, p.pasar(1)), true);
  assert.equal(L.responder(p.e, 9, 0, p.t), false, "slot inválido");
});

test("con voz activa la revelación espera a que termine de hablar (con tope)", () => {
  const p = partida({ slots: [1] });
  const { e } = p;
  L.avanzar(e, p.pasar(L.TIEMPO_PREGUNTA));
  e.esperaVoz = true;
  assert.equal(L.avanzar(e, p.pasar(L.DURACION.revelar)), null);
  assert.equal(L.avanzar(e, p.pasar(L.DURACION.revelarMax - L.DURACION.revelar)), "marcador");
});

// ---------------------------------------------------------------- Menú del celular
test("menú del celular: temas en dos páginas, cantidad 10/15 y empezar", () => {
  const e = L.crearEstado();
  L.unirJugador(e, 2);
  const ctx = { azar: L.crearAzar(2), recientes: [] };
  let u = L.uiParaSlot(e, 2, 0, { vozDisponible: true });
  assert.equal(u.ui, "buttons");
  igual(u.buttons.map(b => b.id), ["empezar", "temas", "cantidad", "voz"]);
  assert.equal(L.uiParaSlot(e, 2, 0, { vozDisponible: false }).buttons.length, 3, "sin voz no se ofrece el botón");

  assert.equal(L.manejarBoton(e, 2, "temas", 0, ctx), "pagina");
  const pag1 = L.uiParaSlot(e, 2, 0);
  assert.equal(L.manejarBoton(e, 2, "mas", 0, ctx), "pagina");
  const pag2 = L.uiParaSlot(e, 2, 0);
  for (const pg of [pag1, pag2]) assert.ok(pg.buttons.length <= 6, "máximo 6 botones");
  const temas = [...pag1.buttons, ...pag2.buttons].filter(b => b.id.startsWith("cat:")).map(b => b.id.slice(4));
  igual(temas, L.CATEGORIAS.map(c => c.id), "están todos los temas y la mezcla");
  assert.equal(L.uiParaSlot(e, 1, 0).buttons[0].id, "empezar", "cada celular tiene su propia página");

  assert.equal(L.manejarBoton(e, 2, "cat:tv", 0, ctx), "ajustes");
  assert.equal(e.cat, "tv");
  assert.equal(L.uiParaSlot(e, 2, 0).buttons[1].label, "Tema: Cine, radio y TV");
  assert.equal(L.manejarBoton(e, 2, "cat:nada", 0, ctx), null);
  assert.equal(L.manejarBoton(e, 2, "cantidad", 0, ctx), "ajustes");
  assert.equal(e.cantidad, 15);
  assert.equal(L.manejarBoton(e, 2, "cantidad", 0, ctx), "ajustes");
  assert.equal(e.cantidad, 10);
  assert.equal(L.manejarBoton(e, 2, "voz", 0, ctx), "ajustes");
  assert.equal(e.voz, true);
  assert.equal(L.manejarBoton(e, 2, "botón raro", 0, ctx), null);

  e.cantidad = 15;
  assert.equal(L.manejarBoton(e, 2, "empezar", 0, ctx), "empezar");
  assert.equal(e.preguntas.length, 15);
  assert.ok(e.preguntas.every(q => q.cat === "tv"));
  assert.equal(L.manejarBoton(e, 2, "cat:col", 0, ctx), null, "no se cambia el tema a mitad de partida");
  const msg = L.uiParaSlot(e, 2, 0);
  assert.equal(msg.ui, "message");
});

test("durante la pregunta el celular recibe quiz con 4 opciones y se bloquea al responder", () => {
  const p = partida({ slots: [1] });
  const u = L.uiParaSlot(p.e, 1, p.t);
  assert.equal(u.ui, "quiz");
  assert.equal(u.options.length, 4);
  assert.equal(u.locked, false);
  assert.equal(u.question, L.preguntaActual(p.e).texto);
  L.responder(p.e, 1, 2, p.pasar(3000));
  const v = L.uiParaSlot(p.e, 1, p.t);
  assert.equal(v.locked, true);
  assert.equal(v.chosen, 2);
  assert.equal("result" in v, false, "no se revela nada antes de tiempo");
  const s = L.sinAvisos({ ui: "quiz", buzz: 1, toast: "x", options: [] });
  igual(s, { ui: "quiz", options: [] });
});

test("«Cambiar tema» desde el final vuelve al inicio con puntos en cero", () => {
  const p = partida({ slots: [1, 3] });
  L.terminarPartida(p.e, p.t);
  assert.equal(L.manejarBoton(p.e, 3, "menu", p.t, p.ctx), "fase");
  assert.equal(p.e.fase, "inicio");
  igual(Object.keys(p.e.jugadores).map(Number), [1, 3]);
  assert.equal(p.e.jugadores[1].puntos, 0);
});

test("texto para leer en voz alta", () => {
  const ref = L.prepararPregunta(L.BANCO.find(q => q.cat === "ref"), L.crearAzar(1));
  assert.match(L.textoParaVoz(ref), /^Completa el refrán: /);
  assert.doesNotMatch(L.textoParaVoz(ref), /[«»]/);
  const q = L.prepararPregunta(L.BANCO[0], L.crearAzar(1));
  assert.match(L.textoParaVoz(q), /Opciones: .+; o .+\.$/);
});

// ---------------------------------------------------------------- Archivo
test("archivo autocontenido: sin recursos de internet y conexión al juego correcta", () => {
  assert.doesNotMatch(HTML, /(src|href)=["']https?:/i);
  assert.doesNotMatch(HTML, /@import|fonts\.googleapis|cdn\./i);
  assert.match(HTML, /\/assets\/fonts\/outfit-latin-wght\.woff2/);
  assert.match(HTML, /\/ws\?role=game&app=preguntas/);
  assert.ok(!HTML.includes("\r"), "debe usar finales de línea LF");
});
