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
const NIVELES_FIJOS = ["facil", "medio", "dificil"];
const nivelN = id => L.NIVELES.find(x => x.id === id).n;
// Géneros de música como los de CMMusica.GENEROS (el primero es «Sin música»)
const GENEROS = [{ id: "", nombre: "Sin música", emoji: "🔇" }, ...["boleros", "vallenatos", "baladas", "rancheras", "salsa", "cumbias", "pop", "ingles"]
  .map(id => ({ id, nombre: id[0].toUpperCase() + id.slice(1), emoji: "🎵" }))];

// Partida de prueba con reloj manual
function partida({ cat = "mezcla", cantidad = 10, slots = [1, 2], semilla = 7, nivel = "mezclado" } = {}) {
  const e = L.crearEstado();
  e.cat = cat; e.cantidad = cantidad; e.nivel = nivel;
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
test("el banco tiene al menos 400 preguntas y pasa la validación", () => {
  assert.ok(L.BANCO.length >= 400, `solo hay ${L.BANCO.length}`);
  igual(L.validarBanco(L.BANCO), []);
});

test("todas las categorías pedidas tienen al menos 25 preguntas", () => {
  const n = L.contarPorCategoria(L.BANCO);
  igual(Object.keys(n).sort(), CATS.slice().sort());
  for (const c of CATS) assert.ok(n[c] >= 25, `${c}: ${n[c]}`);
});

test("cada pregunta tiene 4 opciones distintas y cortas, una respuesta válida, un dato curioso y un nivel", () => {
  for (const q of L.BANCO) {
    assert.equal(q.opciones.length, 4, q.texto);
    assert.equal(new Set(q.opciones.map(L.normalizar)).size, 4, q.texto);
    for (const o of q.opciones) assert.ok(typeof o === "string" && o.trim() && o.length <= 32, `opción vacía o larga: ${o}`);
    assert.ok(q.texto.length >= 8 && q.texto.length <= 120, q.texto);
    assert.ok(q.dato.length >= 10 && q.dato.length <= 150, q.texto);
    assert.equal(q.correcta, 0);
    assert.ok(Number.isInteger(q.correcta) && q.opciones[q.correcta], q.texto);
    assert.ok([1, 2, 3].includes(q.nivel), `sin nivel: ${q.texto}`);
  }
  for (const f of L.BANCO_CRUDO) assert.equal(f.length, 8, `fila con ${f.length} campos: ${f[1]}`);
});

test("«Colombia de antes» tiene al menos 70 preguntas, de los tres niveles, y sale en la mezcla", () => {
  const antes = L.BANCO.filter(q => q.cat === "antes");
  assert.ok(antes.length >= 70, `solo hay ${antes.length}`);
  const n = L.contarPorNivel(L.BANCO).antes;
  for (let i = 0; i < 3; i++) assert.ok(n[i] >= 15, `nivel ${i + 1}: ${n[i]}`);
  const c = L.catInfo("antes");
  assert.equal(c.nombre, "Colombia de antes");
  assert.ok(c.emoji && c.color);
  let sale = 0;
  for (let s = 1; s <= 20; s++) if (L.elegirPreguntas(L.BANCO, "mezcla", 10, L.crearAzar(s), []).some(q => q.cat === "antes")) sale++;
  assert.ok(sale >= 15, `«antes» salió en ${sale} de 20 mezclas`);
});

test("cada tema tiene al menos 4 preguntas de cada nivel (para la mezcla por niveles)", () => {
  const n = L.contarPorNivel(L.BANCO);
  for (const c of CATS) for (let i = 0; i < 3; i++) assert.ok(n[c][i] >= 4, `${c} nivel ${i + 1}: ${n[c][i]}`);
});

test("el validador detecta niveles inválidos", () => {
  const malo = L.expandirBanco([["col", "¿Pregunta de prueba?", "Bogotá", "Lima", "Quito", "Caracas", "Un dato de prueba.", 4],
    ["col", "¿Otra pregunta de prueba?", "Bogotá", "Lima", "Quito", "Caracas", "Un dato de prueba."]]);
  assert.equal(L.validarBanco(malo).filter(x => /nivel/.test(x)).length, 2);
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

test("la mezcla reparte temas y no repite tema seguido (en todos los niveles)", () => {
  for (const nivel of [...NIVELES_FIJOS, "mezclado"]) {
    for (let semilla = 1; semilla <= 40; semilla++) {
      const qs = L.elegirPreguntas(L.BANCO, "mezcla", 15, L.crearAzar(semilla), [], nivel);
      assert.equal(qs.length, 15);
      assert.equal(new Set(qs.map(q => q.cat)).size, CATS.length, `${nivel}, semilla ${semilla}`);
      for (let i = 1; i < qs.length; i++) assert.notEqual(qs[i].cat, qs[i - 1].cat, `${nivel}, semilla ${semilla}, posición ${i}`);
    }
  }
});

// ---------------------------------------------------------------- Niveles de dificultad
test("plan de niveles: fijo, o «mezclado» por tercios que suben", () => {
  igual(L.planNiveles("facil", 4), [1, 1, 1, 1]);
  igual(L.planNiveles("dificil", 3), [3, 3, 3]);
  igual(L.planNiveles("mezclado", 10), [1, 1, 1, 1, 2, 2, 2, 3, 3, 3]);
  igual(L.planNiveles("mezclado", 15), [1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
  igual(L.planNiveles(undefined, 3), [1, 2, 3], "sin nivel = mezclado");
});

test("un nivel fijo solo saca preguntas de ese nivel cuando alcanzan", () => {
  const n = L.contarPorNivel(L.BANCO);
  for (const cat of [...CATS, "mezcla"]) {
    for (const nivel of NIVELES_FIJOS) {
      const k = nivelN(nivel);
      for (const cant of [10, 15]) {
        const qs = L.elegirPreguntas(L.BANCO, cat, cant, L.crearAzar(11), [], nivel);
        assert.equal(qs.length, cant);
        const hay = cat === "mezcla" ? Infinity : n[cat][k - 1];
        const exactas = qs.filter(q => q.nivel === k).length;
        assert.equal(exactas, Math.min(cant, hay), `${cat} ${nivel} ${cant}: ${exactas} del nivel (hay ${hay})`);
        // Si faltan, se completa con el nivel más cercano
        for (const q of qs) assert.ok(Math.abs(q.nivel - k) <= (hay >= cant ? 0 : 2), `${cat} ${nivel}`);
        if (k !== 2 && hay < cant) assert.ok(qs.filter(q => q.nivel !== k).every(q => q.nivel === 2), `${cat} ${nivel}: el relleno debe ser de nivel medio`);
      }
    }
  }
  // «Colombia de antes» alcanza para jugar 15 de cada nivel sin relleno
  for (const nivel of NIVELES_FIJOS) {
    assert.ok(L.elegirPreguntas(L.BANCO, "antes", 15, L.crearAzar(2), [], nivel).every(q => q.nivel === nivelN(nivel)), nivel);
  }
});

test("«mezclado» empieza fácil y sube de nivel ronda a ronda", () => {
  for (const cat of [...CATS, "mezcla"]) {
    for (const cant of [10, 15]) {
      for (let s = 1; s <= 8; s++) {
        const qs = L.elegirPreguntas(L.BANCO, cat, cant, L.crearAzar(s), [], "mezclado");
        const nv = qs.map(q => q.nivel);
        for (let i = 1; i < nv.length; i++) assert.ok(nv[i] >= nv[i - 1], `${cat} ${cant} semilla ${s}: ${nv.join("")}`);
        igual(nv, L.planNiveles("mezclado", cant), `${cat} ${cant} semilla ${s}: sin repetir, sigue el plan exacto`);
      }
    }
  }
  // Aunque ya se hayan jugado preguntas, sigue subiendo (ordena de fácil a difícil)
  const rec = L.BANCO.filter(q => q.cat === "antes" && q.nivel === 1).map(q => q.id);
  const nv = L.elegirPreguntas(L.BANCO, "antes", 15, L.crearAzar(4), rec, "mezclado").map(q => q.nivel);
  for (let i = 1; i < nv.length; i++) assert.ok(nv[i] >= nv[i - 1], nv.join(""));
});

test("ninguna partida repite preguntas, en ningún tema ni nivel", () => {
  for (const cat of [...CATS, "mezcla"]) {
    for (const nivel of [...NIVELES_FIJOS, "mezclado"]) {
      for (let s = 1; s <= 5; s++) {
        const qs = L.elegirPreguntas(L.BANCO, cat, 15, L.crearAzar(s * 7), [], nivel);
        assert.equal(new Set(qs.map(q => q.id)).size, qs.length, `${cat} ${nivel} semilla ${s}`);
        assert.equal(new Set(qs.map(q => L.normalizar(q.texto))).size, qs.length);
      }
    }
  }
  // Partida completa: empezarPartida usa el tema y el nivel elegidos
  const e = L.crearEstado();
  e.cat = "antes"; e.nivel = "dificil"; e.cantidad = 15;
  L.empezarPartida(e, 0, L.crearAzar(9), []);
  assert.equal(e.preguntas.length, 15);
  assert.ok(e.preguntas.every(q => q.cat === "antes" && q.nivel === 3));
  assert.equal(new Set(e.preguntas.map(q => q.id)).size, 15);
});

test("en «mezclado», una pregunta nueva de otro nivel gana a una ya vista; con nivel fijo manda el nivel", () => {
  const nuevas = L.elegirPreguntas(L.BANCO, "dep", 15, L.crearAzar(1), [], "mezclado");
  const rec = L.registrarRecientes([], nuevas);
  const otra = L.elegirPreguntas(L.BANCO, "dep", 15, L.crearAzar(2), rec, "mezclado");
  assert.ok(otra.every(q => !rec.includes(q.id)), "repitió habiendo preguntas nuevas");
  // Con nivel fijo: aunque todas las fáciles ya salieron, sigue con fáciles (las más viejas primero)
  const faciles = L.BANCO.filter(q => q.cat === "dep" && q.nivel === 1).map(q => q.id);
  const fijo = L.elegirPreguntas(L.BANCO, "dep", 5, L.crearAzar(3), faciles, "facil");
  igual(fijo.map(q => q.id).sort(), faciles.slice(0, 5).sort());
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
  // Con todo visto, vuelve primero a las más viejas (de cada nivel)
  const todas = L.BANCO.filter(q => q.cat === "coc").map(q => q.id);
  for (const nivel of NIVELES_FIJOS) {
    const delNivel = todas.filter(id => L.BANCO.find(q => q.id === id).nivel === nivelN(nivel));
    const tercera = L.elegirPreguntas(L.BANCO, "coc", 3, L.crearAzar(1), todas, nivel);
    igual(tercera.map(q => q.id).sort(), delNivel.slice(0, 3).sort(), nivel);
  }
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
test("valores por defecto: mezcla, nivel mezclado, voz encendida y sin música", () => {
  const e = L.crearEstado();
  assert.equal(e.cat, "mezcla");
  assert.equal(e.nivel, "mezclado");
  assert.equal(e.voz, true);
  assert.equal(e.musica, "");
  assert.equal(e.cantidad, 10);
});

test("menú del celular: empezar, tema, nivel, cantidad, voz y música (máximo 6 botones)", () => {
  const e = L.crearEstado();
  L.unirJugador(e, 2);
  const ctx = { azar: L.crearAzar(2), recientes: [], generos: GENEROS };
  const opc = { vozDisponible: true, generos: GENEROS };
  let u = L.uiParaSlot(e, 2, 0, opc);
  assert.equal(u.ui, "buttons");
  igual(u.buttons.map(b => b.id), ["empezar", "temas", "nivel", "cantidad", "voz", "musica"]);
  assert.equal(u.buttons[0].id, "empezar", "el e2e toca «empezar» en el primer menú");
  assert.equal(u.buttons[2].label, "Nivel: Mezclado");
  assert.equal(u.buttons[4].label, "Leer en voz alta: sí");
  assert.equal(u.buttons[5].label, "Música: Sin música");
  igual(L.uiParaSlot(e, 2, 0, { vozDisponible: false, generos: GENEROS }).buttons.map(b => b.id), ["empezar", "temas", "nivel", "cantidad", "musica"], "sin voz no se ofrece");
  igual(L.uiParaSlot(e, 2, 0).buttons.map(b => b.id), ["empezar", "temas", "nivel", "cantidad", "voz"], "sin géneros no se ofrece la música");

  // Temas en dos páginas
  assert.equal(L.manejarBoton(e, 2, "temas", 0, ctx), "pagina");
  const pag1 = L.uiParaSlot(e, 2, 0, opc);
  assert.equal(L.manejarBoton(e, 2, "mas", 0, ctx), "pagina");
  const pag2 = L.uiParaSlot(e, 2, 0, opc);
  for (const pg of [pag1, pag2]) assert.ok(pg.buttons.length <= 6, "máximo 6 botones");
  const temas = [...pag1.buttons, ...pag2.buttons].filter(b => b.id.startsWith("cat:")).map(b => b.id.slice(4));
  igual(temas, L.CATEGORIAS.map(c => c.id), "están todos los temas y la mezcla");
  assert.ok(pag1.buttons.some(b => b.id === "cat:antes"), "«Colombia de antes» en la primera página");
  assert.equal(L.uiParaSlot(e, 1, 0, opc).buttons[0].id, "empezar", "cada celular tiene su propia página");

  assert.equal(L.manejarBoton(e, 2, "cat:tv", 0, ctx), "ajustes");
  assert.equal(e.cat, "tv");
  assert.equal(L.uiParaSlot(e, 2, 0, opc).buttons[1].label, "Tema: Cine, radio y TV");
  assert.equal(L.manejarBoton(e, 2, "cat:nada", 0, ctx), null);

  // Página de niveles
  assert.equal(L.manejarBoton(e, 2, "nivel", 0, ctx), "pagina");
  const pn = L.uiParaSlot(e, 2, 0, opc);
  igual(pn.buttons.map(b => b.id), ["nivel:facil", "nivel:medio", "nivel:dificil", "nivel:mezclado", "volver"]);
  assert.match(pn.buttons[3].label, /^✔ Mezclado/);
  assert.equal(L.manejarBoton(e, 2, "nivel:dificil", 0, ctx), "ajustes");
  assert.equal(e.nivel, "dificil");
  assert.equal(L.uiParaSlot(e, 2, 0, opc).buttons[2].label, "Nivel: Difícil", "vuelve al menú principal");
  assert.equal(L.manejarBoton(e, 2, "nivel:imposible", 0, ctx), null);

  assert.equal(L.manejarBoton(e, 2, "cantidad", 0, ctx), "ajustes");
  assert.equal(e.cantidad, 15);
  assert.equal(L.manejarBoton(e, 2, "cantidad", 0, ctx), "ajustes");
  assert.equal(e.cantidad, 10);
  assert.equal(L.manejarBoton(e, 2, "voz", 0, ctx), "ajustes");
  assert.equal(e.voz, false);
  assert.equal(L.uiParaSlot(e, 2, 0, opc).buttons[4].label, "Leer en voz alta: no");
  assert.equal(L.manejarBoton(e, 2, "voz", 0, ctx), "ajustes");
  assert.equal(e.voz, true);
  assert.equal(L.manejarBoton(e, 2, "botón raro", 0, ctx), null);

  e.cantidad = 15;
  assert.equal(L.manejarBoton(e, 2, "empezar", 0, ctx), "empezar");
  assert.equal(e.preguntas.length, 15);
  assert.ok(e.preguntas.every(q => q.cat === "tv"));
  assert.equal(L.manejarBoton(e, 2, "cat:col", 0, ctx), null, "no se cambia el tema a mitad de partida");
  assert.equal(L.manejarBoton(e, 2, "nivel:facil", 0, ctx), null, "ni el nivel");
  assert.equal(L.manejarBoton(e, 2, "nivel", 0, ctx), null);
  const msg = L.uiParaSlot(e, 2, 0, opc);
  assert.equal(msg.ui, "message");
  assert.match(msg.sub, /Nivel: Difícil/);
});

test("música de fondo con los 15 géneros del catálogo: páginas de 5, todas con 6 botones o menos", () => {
  const muchos = [{ id: "", nombre: "Sin música", emoji: "🔇" }, ...Array.from({ length: 14 }, (_, i) => ({ id: "g" + i, nombre: "G" + i, emoji: "🎵" }))];
  const e = L.crearEstado();
  L.unirJugador(e, 1);
  const ctx = { azar: L.crearAzar(2), recientes: [], generos: muchos };
  L.manejarBoton(e, 1, "musica", 0, ctx);
  const vistos = [];
  for (let i = 0; i < 6; i++) {
    const pg = L.uiParaSlot(e, 1, 0, { vozDisponible: true, generos: muchos });
    assert.ok(pg.buttons.length <= 6, `página ${i + 1}: ${pg.buttons.length} botones`);
    vistos.push(...pg.buttons.filter(b => b.id.startsWith("musica:")).map(b => b.id));
    if (!pg.buttons.some(b => b.id === "musica-mas")) break;
    assert.equal(L.manejarBoton(e, 1, "musica-mas", 0, ctx), "pagina");
  }
  igual(vistos, muchos.map(g => "musica:" + (g.id || "no")), "se llega a todos los géneros");
});

test("música de fondo: páginas de géneros, elegir, quitar y «otra canción» en la pausa", () => {
  const e = L.crearEstado();
  L.unirJugador(e, 1);
  const ctx = { azar: L.crearAzar(2), recientes: [], generos: GENEROS };
  const opc = { vozDisponible: true, generos: GENEROS };
  assert.equal(L.manejarBoton(e, 1, "musica", 0, ctx), "pagina");
  const p1 = L.uiParaSlot(e, 1, 0, opc);
  assert.equal(L.manejarBoton(e, 1, "musica-mas", 0, ctx), "pagina");
  const p2 = L.uiParaSlot(e, 1, 0, opc);
  for (const pg of [p1, p2]) assert.ok(pg.buttons.length <= 6, "máximo 6 botones");
  const ids = [...p1.buttons, ...p2.buttons].filter(b => b.id.startsWith("musica:")).map(b => b.id);
  igual(ids, GENEROS.map(g => "musica:" + (g.id || "no")), "todos los géneros, empezando por «Sin música»");
  assert.match(p1.buttons[0].label, /^✔ Sin música/);

  assert.equal(L.manejarBoton(e, 1, "musica:boleros", 0, ctx), "musica");
  assert.equal(e.musica, "boleros");
  assert.equal(L.uiParaSlot(e, 1, 0, opc).buttons[5].label, "Música: Boleros", "vuelve al menú principal");
  assert.equal(L.manejarBoton(e, 1, "musica:boleros", 0, ctx), "pagina", "el mismo género no reinicia la música");
  assert.equal(L.manejarBoton(e, 1, "musica:tango", 0, ctx), null, "género desconocido");
  assert.equal(L.manejarBoton(e, 1, "musica:salsa", 0, { azar: L.crearAzar(1) }), null, "sin la lista de géneros no se acepta");

  // En la partida, la pausa ofrece «Otra canción» y «Quitar la música»
  L.manejarBoton(e, 1, "empezar", 0, ctx);
  L.pausar(e, 10);
  igual(L.uiParaSlot(e, 1, 10, opc).buttons.map(b => b.id), ["seguir", "terminar", "musica-otra", "musica:no"]);
  assert.equal(L.manejarBoton(e, 1, "musica-otra", 10, ctx), "otra-cancion");
  assert.equal(L.manejarBoton(e, 1, "musica:no", 10, ctx), "musica");
  assert.equal(e.musica, "");
  igual(L.uiParaSlot(e, 1, 10, opc).buttons.map(b => b.id), ["seguir", "terminar"]);
  assert.equal(L.manejarBoton(e, 1, "musica-otra", 10, ctx), null, "sin música no hay «otra canción»");

  assert.equal(L.siguienteDe(["", "boleros", "salsa"], "salsa"), "");
  assert.equal(L.siguienteDe(["", "boleros", "salsa"], ""), "boleros");
});

test("en «mezclado» el marcador avisa cuando suben de nivel", () => {
  const p = partida({ cat: "antes", cantidad: 10, slots: [1], nivel: "mezclado" });
  const { e } = p;
  igual(e.preguntas.map(q => q.nivel), [1, 1, 1, 1, 2, 2, 2, 3, 3, 3]);
  const avisos = [];
  for (let i = 0; i < 9; i++) {
    L.avanzar(e, p.pasar(L.TIEMPO_PREGUNTA));
    assert.equal(L.avanzar(e, p.pasar(L.DURACION.revelar)), "marcador");
    const sube = L.subeNivel(e);
    const u = L.uiParaSlot(e, 1, p.t);
    if (sube) { avisos.push(e.idx + 1 + ":" + sube.id); assert.match(u.sub, /Suben de nivel/); }
    else assert.doesNotMatch(u.sub, /Suben de nivel/);
    L.avanzar(e, p.pasar(L.DURACION.marcador));
  }
  igual(avisos, ["4:medio", "7:dificil"]);
  const fijo = partida({ cat: "antes", nivel: "facil", slots: [1] });
  fijo.e.preguntas[1].nivel = 3;   // aunque cambie, con nivel fijo no se avisa
  L.avanzar(fijo.e, fijo.pasar(L.TIEMPO_PREGUNTA));
  L.avanzar(fijo.e, fijo.pasar(L.DURACION.revelar));
  assert.equal(L.subeNivel(fijo.e), null);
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

test("textos para leer en voz alta: pregunta, opciones por color y respuesta", () => {
  const ref = L.prepararPregunta(L.BANCO.find(q => q.cat === "ref"), L.crearAzar(1));
  assert.match(L.vozPregunta(ref), /^Completa el refrán: .+…$/);
  assert.doesNotMatch(L.vozPregunta(ref), /[«»]/);
  const q = L.prepararPregunta(L.BANCO[0], L.crearAzar(1));
  assert.equal(L.vozPregunta(q), "¿Cuál es la capital de Colombia?");
  const ops = L.vozOpciones(q);
  assert.equal(ops, q.opciones.map((o, i) => `${["Rojo", "Azul", "Amarillo", "Verde"][i]}: ${o}.`).join(" "));
  assert.equal(L.vozRespuesta(q), "La respuesta es: Bogotá. " + L.BANCO[0].dato);
  const conComillas = L.prepararPregunta(L.BANCO.find(x => x.texto.includes("«Hoy no fío")), L.crearAzar(1));
  assert.doesNotMatch(L.vozPregunta(conComillas) + L.vozOpciones(conComillas), /[«»]/);
  assert.equal(L.vozSinEmojis("🏆 ¡Ganó Oso 🐻!"), "¡Ganó Oso!");
  assert.equal(L.vozSinEmojis("🏆 ¡Empate entre Ardilla y Burro 🫏!"), "¡Empate entre Ardilla y Burro!");
  assert.match(L.vozSubeNivel(L.nivelDeN(2)), /nivel medio/);
  assert.ok(Math.abs(L.RAPIDEZ_VOZ - 1.1) < 0.051, "rapidez ~1.1 (más despacio, para los mayores)");
  // CMVoz.decir corta en 300 letras: todo lo que se lee cabe
  for (const b of L.BANCO) {
    const x = L.prepararPregunta(b, L.crearAzar(1));
    for (const t of [L.vozPregunta(x), L.vozOpciones(x), L.vozRespuesta(x)]) assert.ok(t.length <= 300, t);
  }
});

test("textos para precargar: los de cada pregunta de la partida, en orden", () => {
  const p = partida({ cat: "antes", cantidad: 10, slots: [1] });
  const t = L.textosVoz(p.e);
  assert.equal(t.length, 10 * 3 + 2, "pregunta, opciones y respuesta de cada una + avisos de nivel");
  assert.equal(t[0], L.vozPregunta(p.e.preguntas[0]));
  assert.equal(t[1], L.vozOpciones(p.e.preguntas[0]));
  assert.equal(t[2], L.vozRespuesta(p.e.preguntas[0]));
  assert.equal(t[3], L.vozPregunta(p.e.preguntas[1]));
  assert.ok(t.length <= 200, "CMVoz.precargar acepta hasta 200");
  p.e.nivel = "facil";
  assert.equal(L.textosVoz(p.e).length, 30);
});

// ---------------------------------------------------------------- Archivo
test("archivo autocontenido: sin recursos de internet y conexión al juego correcta", () => {
  assert.doesNotMatch(HTML, /(src|href)=["']https?:/i);
  assert.doesNotMatch(HTML, /@import|fonts\.googleapis|cdn\./i);
  assert.match(HTML, /\/assets\/fonts\/outfit-latin-wght\.woff2/);
  assert.match(HTML, /\/ws\?role=game&app=preguntas/);
  assert.ok(!HTML.includes("\r"), "debe usar finales de línea LF");
});

test("carga la voz y la música compartidas en orden, antes del juego, y no usa speechSynthesis directamente", () => {
  const i = ["/assets/canciones.js", "/assets/voz.js", "/assets/musica-fondo.js"].map(s => HTML.indexOf(`<script src="${s}"></script>`));
  assert.ok(i.every(x => x > 0), "faltan scripts compartidos");
  assert.ok(i[0] < i[1] && i[1] < i[2], "orden: canciones, voz, música");
  const juego = HTML.lastIndexOf("<script>");
  assert.ok(i[2] < juego, "antes del script del juego");
  const codigo = HTML.slice(juego + 8, HTML.lastIndexOf("</script>"));
  assert.doesNotMatch(codigo, /speechSynthesis|SpeechSynthesisUtterance/, "la voz va por CMVoz");
  assert.match(codigo, /CMVoz/);
  assert.match(codigo, /CMMusica/);
  // canciones.js define GENEROS, CANCIONES y CATALOGO en el ámbito global: el juego no puede volver a declararlos
  assert.doesNotMatch(codigo, /^(?:const|let|var|function|class)\s+(GENEROS|CANCIONES|CATALOGO)\b/m);
  assert.doesNotThrow(() => new Function(codigo), "el script de la página debe ser JavaScript válido");
});
