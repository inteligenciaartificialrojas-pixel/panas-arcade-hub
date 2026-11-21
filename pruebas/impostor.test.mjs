// Pruebas de «¿Quién es el impostor?» (impostor.html).
// Ejecutar desde la raíz del proyecto:  node --test pruebas/impostor.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = fs.readFileSync(path.join(RAIZ, "impostor.html"), "utf8");
function cargarLogica() {
  const a = HTML.indexOf("// <logica>"), b = HTML.indexOf("// </logica>");
  assert.ok(a >= 0 && b > a, "faltan las marcas // <logica> y // </logica>");
  return vm.runInNewContext(HTML.slice(a, b) + "\n;LOGICA", {}, { filename: "impostor-logica.js" });
}
const L = cargarLogica();
const plano = x => JSON.parse(JSON.stringify(x));
const igual = (a, b, msg) => assert.deepEqual(plano(a), plano(b), msg);

/** Partida con reloj manual. `invitados`: nombres de personas sin celular. */
function partida({ slots = [1, 2, 3, 4], invitados = [], semilla = 5, modo = "clasico", tema = "todo", op = {} } = {}) {
  const e = L.crearEstado();
  e.modo = modo; e.tema = tema;
  Object.assign(e.op, op);
  L.fijarConectados(e, slots);
  invitados.forEach(n => L.agregarInvitado(e, n));
  const ctx = { azar: L.crearAzar(semilla) };
  let t = 1000;
  const res = L.manejarBoton(e, slots[0] || 0, "empezar", t, ctx);
  return { e, ctx, res, get t() { return t; }, pasar(ms) { t += ms; return t; }, avanzar() { return L.avanzar(e, t, ctx); } };
}
/** Todos miran su palabra (y la de las personas que ayudan) y pasan a las pistas. */
function verTodos(P) {
  const { e } = P;
  for (const s of e.conectados) { L.manejarBoton(e, s, "ver-mia", P.t, P.ctx); L.manejarBoton(e, s, "visto", P.t, P.ctx); }
  for (const s of e.conectados) for (const inv of L.ayudados(e, s)) { L.manejarBoton(e, s, "ver-inv:" + inv, P.t, P.ctx); L.manejarBoton(e, s, "visto", P.t, P.ctx); }
  P.pasar(L.DURACION.visto);
  assert.equal(P.avanzar(), "pistas");
}
/** Todos dicen su pista hasta que toca votar. */
function pistasTodos(P) {
  const { e } = P;
  for (let n = 0; e.fase === "pistas" && n < 100; n++) {
    const id = L.hablaAhora(e);
    L.manejarBoton(e, L.esInvitado(id) ? L.ayudanteDe(e, id) : id, "dije", P.t, P.ctx);
  }
  assert.equal(e.fase, "votar");
}
/** Cada uno vota por `quien(votante)` (por sí mismo y por las personas que ayuda). */
function votarTodos(P, quien) {
  const { e } = P, r = e.ronda;
  for (const id of r.jugadores) {
    const slot = L.esInvitado(id) ? L.ayudanteDe(e, id) : id;
    if (!e.conectados.includes(slot)) continue;
    assert.ok(L.votar(e, slot, id, quien(id), P.t), `voto de ${id}`);
  }
}

// ---------------------------------------------------------------- Palabras
test("banco: 11 temas con 16 pares o más, ninguna palabra repetida en ningún tema", () => {
  igual(L.validarTemas(), []);
  assert.equal(L.TEMAS.length, 11);
  assert.ok(L.TEMAS.reduce((s, t) => s + t.pares.length, 0) >= 200);
});

test("elegirPar no repite pares en la partida hasta que se acaban, y el tema elegido manda", () => {
  const e = L.crearEstado();
  e.tema = "animales";
  const az = L.crearAzar(3), vistos = new Set();
  const n = L.temaInfo("animales").pares.length;
  for (let i = 0; i < n; i++) {
    const p = L.elegirPar(e, az);
    assert.equal(p.tema, "animales");
    assert.ok(!vistos.has(p.civil + p.otra) && !vistos.has(p.otra + p.civil), "par repetido");
    vistos.add(p.civil + p.otra);
    assert.ok(L.temaInfo("animales").pares.some(x => x.includes(p.civil) && x.includes(p.otra)));
  }
  assert.ok(L.elegirPar(e, az), "al acabarse vuelve a empezar");
});

// ---------------------------------------------------------------- Empezar
test("se necesita un celular y 3 personas (con o sin celular)", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1, 2]);
  assert.equal(L.manejarBoton(e, 1, "empezar", 0, {}), "no-alcanza");
  L.agregarInvitado(e, "Abuela Rosa");
  assert.ok(L.puedeEmpezar(e).ok, "2 celulares + 1 persona sin celular");
  const s = L.crearEstado();
  L.agregarInvitado(s, "A"); L.agregarInvitado(s, "B"); L.agregarInvitado(s, "C");
  assert.match(L.puedeEmpezar(s).motivo, /celular/);
});

test("papeles: un impostor (dos desde 6 personas si se eligen), distinto al de la ronda anterior", () => {
  const P = partida({ slots: [1, 2, 3, 4, 5], semilla: 9 });
  assert.equal(P.res, "empezar");
  assert.equal(P.e.ronda.impostores.length, 1);
  const Q = partida({ slots: [1, 2, 3, 4, 5, 6], op: { impostores: 2 } });
  assert.equal(Q.e.ronda.impostores.length, 2);
  const R = partida({ slots: [1, 2, 3, 4, 5], op: { impostores: 2 } });
  assert.equal(R.e.ronda.impostores.length, 1, "con 5 personas solo 1");
  // no repite impostor entre rondas
  const S = partida({ slots: [1, 2, 3, 4], semilla: 2 });
  const antes = S.e.ronda.impostores[0];
  L.cerrarRonda(S.e, S.t);
  L.siguiente(S.e, S.t, S.ctx);
  assert.notEqual(S.e.ronda.impostores[0], antes);
});

test("vueltas de pistas en automático: 2 hasta 6 personas, 1 si son más", () => {
  assert.equal(partida({ slots: [1, 2, 3, 4, 5, 6] }).e.ronda.vueltas, 2);
  assert.equal(partida({ slots: [1, 2, 3, 4, 5, 6, 7] }).e.ronda.vueltas, 1);
  assert.equal(partida({ slots: [1, 2, 3], op: { vueltas: 3 } }).e.ronda.vueltas, 3);
});

// ---------------------------------------------------------------- Ver la palabra
test("cada uno ve SU palabra: los civiles la misma, el impostor «no tienes palabra» con el tema (o sin él en difícil)", () => {
  const P = partida({ slots: [1, 2, 3, 4], semilla: 4 });
  const r = P.e.ronda, imp = r.impostores[0], civ = [1, 2, 3, 4].find(s => s !== imp);
  assert.equal(L.uiParaSlot(P.e, civ, P.t, {}).buttons[0].id, "ver-mia", "la palabra no sale hasta tocar «Ver»");
  L.manejarBoton(P.e, civ, "ver-mia", P.t, P.ctx);
  const c = L.uiParaSlot(P.e, civ, P.t, {});
  igual([c.ui, c.text], ["tarjeta", r.civil.toUpperCase()]);
  L.manejarBoton(P.e, imp, "ver-mia", P.t, P.ctx);
  const i = L.uiParaSlot(P.e, imp, P.t, {});
  assert.match(i.title, /impostor/);
  assert.ok(!JSON.stringify(i).includes(r.civil), "el impostor no ve la palabra");
  assert.match(i.lines[0], /Tema/);
  const D = partida({ slots: [1, 2, 3], modo: "dificil", semilla: 4 });
  const di = D.e.ronda.impostores[0];
  L.manejarBoton(D.e, di, "ver-mia", D.t, D.ctx);
  assert.match(L.uiParaSlot(D.e, di, D.t, {}).lines[0], /Ni siquiera/);
});

test("palabra parecida: el impostor recibe la otra palabra y no sabe que es el impostor", () => {
  const P = partida({ slots: [1, 2, 3, 4], modo: "parecida", semilla: 8 });
  const r = P.e.ronda, imp = r.impostores[0];
  L.manejarBoton(P.e, imp, "ver-mia", P.t, P.ctx);
  const u = L.uiParaSlot(P.e, imp, P.t, {});
  assert.equal(u.text, r.otra.toUpperCase());
  assert.ok(!/impostor/i.test(u.title));
  assert.notEqual(r.otra, r.civil);
});

test("las pistas empiezan cuando todos (también las personas sin celular) vieron su palabra; START las adelanta", () => {
  const P = partida({ slots: [1, 2], invitados: ["Abuela Rosa"] });
  const inv = P.e.invitados[0].id, ay = L.ayudanteDe(P.e, inv);
  assert.ok([1, 2].includes(ay));
  for (const s of [1, 2]) { L.manejarBoton(P.e, s, "ver-mia", P.t, P.ctx); L.manejarBoton(P.e, s, "visto", P.t, P.ctx); }
  P.pasar(5000);
  assert.equal(P.avanzar(), null, "falta la abuela");
  const u = L.uiParaSlot(P.e, ay, P.t, {});
  assert.match(u.title, /Pásale el celular a .*Abuela Rosa/);
  assert.equal(L.manejarBoton(P.e, ay === 1 ? 2 : 1, "ver-inv:" + inv, P.t, P.ctx), null, "solo su ayudante le muestra la palabra");
  L.manejarBoton(P.e, ay, "ver-inv:" + inv, P.t, P.ctx);
  assert.match(L.uiParaSlot(P.e, ay, P.t, {}).title, /Abuela Rosa/);
  L.manejarBoton(P.e, ay, "visto", P.t, P.ctx);
  P.pasar(L.DURACION.visto);
  assert.equal(P.avanzar(), "pistas");
  const Q = partida({ slots: [1, 2, 3] });
  assert.equal(L.accionStart(Q.e, Q.t, Q.ctx), "fase");
  assert.equal(Q.e.fase, "pistas");
});

// ---------------------------------------------------------------- Pistas
test("pistas por turnos: el que habla (o su ayudante) las dice o las escribe; se saltan los que se fueron", () => {
  const P = partida({ slots: [1, 2, 3], invitados: ["Abuelo Juan"], op: { vueltas: 1 } });
  verTodos(P);
  const r = P.e.ronda, primero = L.hablaAhora(P.e);
  const otro = [1, 2, 3].find(s => s !== primero && !(L.esInvitado(primero) && L.ayudanteDe(P.e, primero) === s));
  assert.equal(L.manejarBoton(P.e, otro, "dije", P.t, P.ctx), null, "solo el que habla");
  const quien = L.esInvitado(primero) ? L.ayudanteDe(P.e, primero) : primero;
  const ui = L.uiParaSlot(P.e, quien, P.t, {});
  assert.equal(ui.ui, "text");
  assert.equal(L.manejarTexto(P.e, quien, "  harina <b> ", P.t), "fase");
  igual(r.pistas[primero], ["harina b"]);
  // alguien se va: su turno se salta
  const tercero = r.orden[2];
  if (!L.esInvitado(tercero)) L.salirJugador(P.e, tercero);
  L.accionStart(P.e, P.t, P.ctx);
  if (!L.esInvitado(tercero)) assert.notEqual(L.hablaAhora(P.e), tercero);
  for (let n = 0; P.e.fase === "pistas" && n < 10; n++) L.accionStart(P.e, P.t, P.ctx);
  assert.equal(P.e.fase, "votar");
});

test("dos vueltas: cada uno dice dos pistas y luego se vota", () => {
  const P = partida({ slots: [1, 2, 3], op: { vueltas: 2 } });
  verTodos(P);
  pistasTodos(P);
  for (const id of P.e.ronda.jugadores) assert.equal(P.e.ronda.pistas[id].length, 2);
});

// ---------------------------------------------------------------- Votos y revelación
test("votos secretos: no se vota por uno mismo, se puede cambiar, y la persona sin celular vota por su ayudante", () => {
  const P = partida({ slots: [1, 2, 3], invitados: ["Abuela Rosa"], op: { vueltas: 1 } });
  verTodos(P); pistasTodos(P);
  const inv = P.e.invitados[0].id, ay = L.ayudanteDe(P.e, inv);
  assert.ok(!L.votar(P.e, 1, 1, 1, P.t), "por sí mismo no");
  assert.ok(!L.votar(P.e, 2, 1, 3, P.t), "por otro celular no");
  const u = L.uiParaSlot(P.e, ay, P.t, {});
  assert.ok(u.buttons.every(b => b.id.startsWith(`voto:${ay}:`)), "primero vota él");
  assert.ok(L.votar(P.e, ay, ay, inv, P.t));
  assert.match(L.uiParaSlot(P.e, ay, P.t, {}).title, /Abuela Rosa/, "luego le pasa el celular a la abuela");
  assert.ok(L.votar(P.e, ay, inv, ay, P.t));
  assert.ok(L.votar(P.e, ay, ay, [1, 2, 3].find(x => x !== ay), P.t), "puede cambiar su voto");
  assert.equal(P.e.ronda.votos[ay], [1, 2, 3].find(x => x !== ay));
});

test("expulsados: el más votado; con empate no sale nadie (y el impostor se salva)", () => {
  igual(L.calcularExpulsados({ 1: 3, 2: 1, 3: 0 }, 1), { expulsados: [1], empate: false });
  igual(L.calcularExpulsados({ 1: 2, 2: 2, 3: 1 }, 1), { expulsados: [], empate: true });
  igual(L.calcularExpulsados({ 1: 3, 2: 2, 3: 2, 4: 0 }, 2), { expulsados: [1], empate: true });
  igual(L.calcularExpulsados({ 1: 3, 2: 2, 3: 1 }, 2), { expulsados: [1, 2], empate: false });
  igual(L.calcularExpulsados({ 1: 0, 2: 0 }, 1), { expulsados: [], empate: false });
});

test("ronda completa: atrapan al impostor, no adivina → los civiles ganan; si adivina, se salva", () => {
  for (const acierta of [false, true]) {
    const P = partida({ slots: [1, 2, 3, 4], semilla: 12, op: { vueltas: 1 } });
    const r = P.e.ronda, imp = r.impostores[0];
    verTodos(P); pistasTodos(P);
    votarTodos(P, id => (id === imp ? (imp === 1 ? 2 : 1) : imp));
    P.pasar(L.DURACION.cierreVotos);
    assert.equal(P.avanzar(), "revelar");
    igual(r.expulsados, [imp]);
    P.pasar(L.duracionRevelar(P.e));
    assert.equal(P.avanzar(), "adivinar");
    const ops = r.opciones[imp];
    assert.equal(ops.length, 6);
    assert.ok(ops.includes(r.civil));
    const u = L.uiParaSlot(P.e, imp, P.t, {});
    assert.equal(u.buttons.length, 6);
    const otro = [1, 2, 3, 4].find(s => s !== imp);
    assert.equal(L.manejarBoton(P.e, otro, `adiv:${imp}:0`, P.t, P.ctx), null, "solo el impostor adivina");
    const idx = acierta ? ops.indexOf(r.civil) : ops.findIndex(w => w !== r.civil);
    assert.equal(L.manejarBoton(P.e, imp, `adiv:${imp}:${idx}`, P.t, P.ctx), "fase");
    assert.equal(P.e.fase, "resultado");
    if (acierta) {
      assert.equal(r.puntos[imp], L.PUNTOS.adivino);
      assert.equal(r.puntos[otro], L.PUNTOS.votoBien, "los que votaron bien suman igual");
      assert.match(L.textoDesenlace(P.e), /adivinó/);
    } else {
      assert.equal(r.puntos[imp], 0);
      assert.equal(r.puntos[otro], L.PUNTOS.atrapado + L.PUNTOS.votoBien);
      assert.match(L.textoDesenlace(P.e), /Atraparon/);
    }
  }
});

test("si votan a un inocente (o hay empate) el impostor se salva y gana 3", () => {
  const P = partida({ slots: [1, 2, 3, 4], semilla: 21, op: { vueltas: 1 } });
  const r = P.e.ronda, imp = r.impostores[0], inocente = [1, 2, 3, 4].find(s => s !== imp);
  verTodos(P); pistasTodos(P);
  votarTodos(P, id => (id === inocente ? imp : inocente));
  L.accionStart(P.e, P.t, P.ctx);   // START cierra la votación
  assert.equal(P.e.fase, "revelar");
  igual(r.expulsados, [inocente]);
  P.pasar(L.duracionRevelar(P.e));
  assert.equal(P.avanzar(), "resultado");
  assert.equal(r.puntos[imp], L.PUNTOS.salvado);
  assert.equal(r.puntos[inocente], L.PUNTOS.votoBien, "el inocente votó por el impostor");
  assert.match(L.textoDesenlace(P.e), /se salvó/);
});

test("el tiempo de votar y el de adivinar se acaban solos", () => {
  const P = partida({ slots: [1, 2, 3], semilla: 3, op: { vueltas: 1 } });
  const r = P.e.ronda, imp = r.impostores[0];
  verTodos(P); pistasTodos(P);
  for (const id of r.jugadores) if (id !== imp) L.votar(P.e, id, id, imp, P.t);
  P.pasar(L.TIEMPOS.votar);
  assert.equal(P.avanzar(), "revelar");
  P.pasar(L.duracionRevelar(P.e));
  assert.equal(P.avanzar(), "adivinar");
  P.pasar(L.TIEMPOS.adivinar);
  assert.equal(P.avanzar(), "resultado");
  assert.equal(r.puntos[imp], 0, "no respondió: no se salvó");
});

test("dos impostores: cada uno se juzga aparte", () => {
  const P = partida({ slots: [1, 2, 3, 4, 5, 6], semilla: 30, op: { impostores: 2, vueltas: 1 } });
  const r = P.e.ronda, [a, b] = r.impostores;
  verTodos(P); pistasTodos(P);
  // todos votan por «a» menos «a», que vota por un inocente; nadie vota por «b»
  const inocente = [1, 2, 3, 4, 5, 6].find(s => !r.impostores.includes(s));
  votarTodos(P, id => (id === a ? inocente : a));
  L.accionStart(P.e, P.t, P.ctx);
  igual(r.expulsados, [a, inocente].sort((x, y) => r.conteo[y] - r.conteo[x] || x - y));
  P.pasar(L.duracionRevelar(P.e));
  assert.equal(P.avanzar(), "adivinar");
  P.pasar(L.TIEMPOS.adivinar); P.avanzar();
  assert.equal(r.puntos[b], L.PUNTOS.salvado);
  assert.equal(r.puntos[a], 0);
  assert.equal(L.desenlace(r), "mixto");
});

// ---------------------------------------------------------------- Partida
test("partida completa de 3 rondas con personas sin celular: fin con clasificación", () => {
  const P = partida({ slots: [1, 2, 3], invitados: ["Abuela Rosa", "Abuelo Juan"], op: { rondas: 3, vueltas: 1 }, semilla: 44 });
  for (let i = 0; i < 3; i++) {
    const r = P.e.ronda, imp = r.impostores[0];
    verTodos(P); pistasTodos(P);
    votarTodos(P, id => (id === imp ? r.jugadores.find(x => x !== imp) : imp));
    L.accionStart(P.e, P.t, P.ctx);
    P.pasar(L.duracionRevelar(P.e)); P.avanzar();
    if (P.e.fase === "adivinar") { P.pasar(L.TIEMPOS.adivinar); P.avanzar(); }
    assert.equal(P.e.fase, "resultado");
    assert.equal(L.manejarBoton(P.e, 1, "siguiente", P.t, P.ctx), "fase");
  }
  assert.equal(P.e.fase, "fin");
  const cl = L.clasificacion(P.e);
  assert.equal(cl.length, 5);
  assert.ok(cl[0].puntos >= cl[cl.length - 1].puntos);
  assert.match(L.tituloFinal(P.e), /Ganó|Empate/);
  igual(L.uiParaSlot(P.e, 2, P.t, {}).buttons.map(b => b.id), ["otra", "menu"]);
});

test("pausa: congela los tiempos y no deja votar", () => {
  const P = partida({ slots: [1, 2, 3], op: { vueltas: 1 } });
  verTodos(P); pistasTodos(P);
  L.accionPausa(P.e, P.t);
  assert.ok(!L.votar(P.e, 1, 1, 2, P.t));
  P.pasar(10 * L.TIEMPOS.votar);
  assert.equal(P.avanzar(), null);
  assert.equal(L.accionStart(P.e, P.t, P.ctx), "seguir");
  assert.ok(L.votar(P.e, 1, 1, 2, P.t));
});

test("quien entra a mitad de ronda mira y juega desde la siguiente", () => {
  const P = partida({ slots: [1, 2, 3], op: { vueltas: 1 } });
  L.unirJugador(P.e, 7);
  assert.match(L.uiParaSlot(P.e, 7, P.t, {}).sub, /próxima ronda/);
  assert.equal(L.manejarBoton(P.e, 7, "ver-mia", P.t, P.ctx), null);
  L.cerrarRonda(P.e, P.t);
  L.siguiente(P.e, P.t, P.ctx);
  assert.ok(P.e.ronda.jugadores.includes(7));
});

// ---------------------------------------------------------------- Celular
test("menú del celular: ≤ 6 botones por página, temas, modos y opciones", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1, 2, 3]);
  const m = L.uiParaSlot(e, 1, 0, {});
  igual(m.buttons.map(b => b.id), ["empezar", "temas", "modo", "opciones", "gente"]);
  L.manejarBoton(e, 1, "temas", 0, {});
  const vistos = [];
  for (let i = 0; i < 5; i++) {
    const u = L.uiParaSlot(e, 1, 0, {});
    assert.ok(u.buttons.length <= 6);
    vistos.push(...u.buttons.filter(b => b.id.startsWith("tema:")).map(b => b.id.slice(5)));
    if (!u.buttons.some(b => b.id === "mas")) break;
    L.manejarBoton(e, 1, "mas", 0, {});
  }
  igual(vistos.sort(), ["todo", ...L.TEMAS.map(t => t.id)].sort());
  assert.equal(L.manejarBoton(e, 1, "tema:comida", 0, {}), "ajustes");
  assert.equal(e.tema, "comida");
  assert.equal(L.manejarBoton(e, 1, "modo:parecida", 0, {}), "ajustes");
  assert.equal(e.modo, "parecida");
  L.manejarBoton(e, 1, "opciones", 0, {});
  const o = L.uiParaSlot(e, 1, 0, { generos: [{ id: "" }, { id: "boleros", nombre: "Boleros" }] });
  assert.ok(o.buttons.length <= 6);
  L.manejarBoton(e, 1, "impostores", 0, {}); assert.equal(e.op.impostores, 2);
  L.manejarBoton(e, 1, "vueltas", 0, {}); assert.equal(e.op.vueltas, 1);
  L.manejarBoton(e, 1, "rondas", 0, {}); assert.equal(e.op.rondas, 3);
});

test("«Quiénes juegan»: nombre propio y personas sin celular desde el celular", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1]);
  L.manejarBoton(e, 1, "gente", 0, {});
  L.manejarBoton(e, 1, "inv-agregar", 0, {});
  assert.equal(L.manejarTexto(e, 1, "Abuela Rosa", 0), "invitados");
  assert.equal(e.invitados.length, 1);
  L.manejarBoton(e, 1, "nombre", 0, {});
  assert.equal(L.manejarTexto(e, 1, "Tío Pacho", 0), "nombre");
  assert.equal(L.nombreDe(e, 1), "Tío Pacho");
  L.manejarBoton(e, 1, "inv-quitar", 0, {});
  assert.equal(L.manejarBoton(e, 1, "inv-q:" + e.invitados[0].id, 0, {}), "invitados");
  assert.equal(e.invitados.length, 0);
});

test("con 12 personas el voto usa la rejilla compacta del celular", () => {
  const P = partida({ slots: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], op: { vueltas: 1 } });
  verTodos(P); pistasTodos(P);
  const u = L.uiParaSlot(P.e, 5, P.t, {});
  assert.equal(u.ui, "tvotos");
  assert.equal(u.buttons.length, 11);
});

test("todas las pantallas del celular son válidas y livianas en cada fase", () => {
  const P = partida({ slots: [1, 2, 3, 4], invitados: ["Abuela Rosa"], modo: "parecida", op: { vueltas: 1 } });
  const ver = () => { for (const s of [1, 2, 3, 4]) { const u = L.uiParaSlot(P.e, s, P.t, {}); assert.ok(["message", "buttons", "tvotos", "text", "tarjeta"].includes(u.ui), P.e.fase + " " + u.ui); assert.ok(JSON.stringify(u).length < 3000); } };
  ver(); verTodos(P); ver(); pistasTodos(P); ver();
  const imp = P.e.ronda.impostores[0];
  votarTodos(P, id => (id === imp ? P.e.ronda.jugadores.find(x => x !== imp) : imp));
  L.accionStart(P.e, P.t, P.ctx); ver();
  P.pasar(L.duracionRevelar(P.e)); P.avanzar(); ver();
  P.pasar(L.TIEMPOS.adivinar); P.avanzar(); ver();
  assert.equal(P.e.fase, "resultado");
  assert.match(L.uiParaSlot(P.e, 1, P.t, {}).sub, /palabra era/);
});

test("la voz no dice la palabra antes de tiempo", () => {
  const P = partida({ slots: [1, 2, 3], op: { vueltas: 1 } });
  const r = P.e.ronda;
  for (const f of ["ver", "pistas", "votar"]) {
    if (f === "pistas") verTodos(P);
    if (f === "votar") pistasTodos(P);
    assert.ok(!L.vozFase(P.e).includes(r.civil), f);
  }
  L.accionStart(P.e, P.t, P.ctx);
  P.pasar(L.duracionRevelar(P.e)); P.avanzar();
  if (P.e.fase === "adivinar") { P.pasar(L.TIEMPOS.adivinar); P.avanzar(); }
  assert.ok(L.vozFase(P.e).includes(r.civil), "en el resultado sí");
});
