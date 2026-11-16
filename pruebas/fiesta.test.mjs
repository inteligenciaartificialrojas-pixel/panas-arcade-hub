// Pruebas de «Fiesta 4J»: extraen la lógica pura de fiesta.html (entre // <logica> y // </logica>)
// y la ejecutan en un vm de Node, sin navegador. Ejecutar desde la raíz del proyecto:
//   node --test pruebas/fiesta.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = readFileSync(path.join(RAIZ, "fiesta.html"), "utf8");

function extraerLogica(src) {
  const ini = src.indexOf("// <logica>");
  const fin = src.indexOf("// </logica>");
  assert.ok(ini >= 0, "falta la marca // <logica>");
  assert.ok(fin > ini, "falta la marca // </logica> después de // <logica>");
  assert.equal(src.indexOf("// <logica>", ini + 1), -1, "solo debe haber un bloque de lógica");
  return src.slice(ini + "// <logica>".length, fin);
}

// Contexto vacío: sin window, document, WebSocket, AudioContext ni Math.random de la página.
const F = vm.runInContext(`${extraerLogica(HTML)}\nFiesta;`, vm.createContext({}), { filename: "fiesta-logica.js" });

const DT = 1 / 60;
const plano = x => JSON.parse(JSON.stringify(x));  // los objetos del vm tienen otros prototipos
const MJ = F.MINIJUEGOS;
const LAT = F.AJUSTES.latencia;

// ---------- Ayudas para probar un minijuego solo ----------
function contexto(entrada = {}, conectado = () => true, semilla = 5) {
  const e = {};
  for (const s of [1, 2, 3, 4]) e[s] = Object.assign({ lx: 0, ly: 0, fire: false, jump: false }, entrada[s] || {});
  return { azar: F.crearAzar(semilla), entrada: e, conectado };
}
function mini(id, slots = [1], semilla = 5) { return F.crearMini(id, slots, F.crearAzar(semilla)); }
function correr(m, c, segundos, cadaCuadro) {
  const ev = [];
  const n = Math.round(segundos / DT);
  for (let i = 0; i < n; i++) {
    if (cadaCuadro) cadaCuadro(m, i);
    const r = F.avanzarMini(m, DT, c);
    for (const e of r.ev) ev.push(plano(Object.assign({ t: m.t }, e)));
    if (r.fin) return { ev, fin: true };
  }
  return { ev, fin: false };
}
const entrar = (m, s, e) => plano(MJ[m.id].entrada(m, s, e, contexto()));
const boton = id => ({ tipo: "boton", id });

// ---------- Banco de pruebas del motor: reloj por pasos, celulares grabados ----------
function banco({ semilla = 3, lista = null, slots = [1] } = {}) {
  const enviados = [], eventos = [];
  let motor = null;
  motor = F.crearFiesta({
    semilla, lista,
    enviar: (slot, data) => enviados.push({ slot, t: motor ? motor.st.reloj : 0, data: plano(data) }),
    emitir: (tipo, datos) => eventos.push({ tipo, t: motor ? motor.st.reloj : 0, datos: plano(datos ?? {}) }),
  });
  const b = {
    motor, st: motor.st, enviados, eventos,
    avanzar(seg) { const n = Math.round(seg / DT); for (let i = 0; i < n; i++) motor.paso(DT); },
    hasta(cond, max = 200) { for (let i = 0; i < max / DT; i++) { if (cond()) return true; motor.paso(DT); } return cond(); },
    ui: slot => plano(motor.uiPara(slot)),
    ultimo(slot) {
      for (let i = enviados.length - 1; i >= 0; i--) if (enviados[i].slot === slot && enviados[i].data.ui) return enviados[i].data;
      return null;
    },
    a: slot => enviados.filter(e => e.slot === slot),
    ev: tipo => eventos.filter(e => e.tipo === tipo),
    boton: (slot, id) => motor.custom(slot, { kind: "button", id }),
    listos() { for (const s of [...motor.st.mini.orden]) b.boton(s, "listo"); },
    alJuego() { b.listos(); assert.ok(b.hasta(() => motor.st.fase === "jugando", 20), "debió empezar el minijuego"); },
    alFinal() { assert.ok(b.hasta(() => motor.st.fase === "tiempo", 120), "debió terminar el minijuego"); },
  };
  if (slots.length) motor.hello(slots);
  return b;
}

// =====================================================================================
// Generales
// =====================================================================================
test("la lógica se carga sola, sin navegador", () => {
  for (const f of ["crearFiesta", "crearBots", "crearMini", "avanzarMini", "sortear", "puntosRonda", "clasificar", "crearAzar"]) {
    assert.equal(typeof F[f], "function", `falta Fiesta.${f}`);
  }
  assert.equal(F.W, 1366);
  assert.equal(F.H, 768);
  assert.deepEqual(plano(Object.values(F.JUGADORES).map(j => j.nombre)), ["Oso", "Ardilla", "Ratón", "Burro"]);
  assert.deepEqual(plano(Object.values(F.JUGADORES).map(j => j.emoji)), ["🐻", "🐿️", "🐭", "🫏"]);
  assert.deepEqual(plano(Object.values(F.JUGADORES).map(j => j.color)), ["#3b82f6", "#ef4444", "#22c55e", "#eab308"]);
});

test("al menos 6 minijuegos con nombre propio, una frase de instrucción e interfaces variadas", () => {
  assert.ok(F.IDS.length >= 6, `hay ${F.IDS.length}`);
  const interfaces = new Set(F.IDS.map(id => MJ[id].interfaz));
  for (const i of ["buttons", "pad", "tilt", "swipe", "quiz"]) assert.ok(interfaces.has(i), `ningún minijuego usa «${i}»`);
  assert.equal(new Set(F.IDS.map(id => MJ[id].nombre)).size, F.IDS.length, "nombres repetidos");
  for (const id of F.IDS) {
    const d = MJ[id];
    assert.equal(d.id, id);
    assert.ok(d.nombre && d.emoji && d.frase, `${id}: falta nombre, emoji o frase`);
    assert.ok(!/[.!?]\s+\S/.test(d.frase) && d.frase.length <= 80, `${id}: la instrucción debe ser una sola frase corta`);
    assert.ok(/^#[0-9a-f]{6}$/i.test(d.color));
    assert.ok(d.duracion >= 30 && d.duracion <= 48, `${id}: dura ${d.duracion} s`);
    assert.equal(d.metas.length, 3);
    assert.ok(d.metas[0] > 0 && d.metas[0] < d.metas[1] && d.metas[1] < d.metas[2], `${id}: metas crecientes`);
    for (const f of ["crear", "jugador", "paso", "marcador", "texto", "ui"]) assert.equal(typeof d[f], "function", `${id}.${f}`);
  }
});

test("sorteo: 5 minijuegos al azar sin repetir", () => {
  const vistos = new Set(), primeros = new Set();
  for (let semilla = 1; semilla <= 1500; semilla++) {
    const l = plano(F.sortear(F.crearAzar(semilla), 5));
    assert.equal(l.length, 5);
    assert.equal(new Set(l).size, 5, `repetidos con semilla ${semilla}: ${l}`);
    for (const id of l) { assert.ok(F.IDS.includes(id)); vistos.add(id); }
    primeros.add(l[0]);
  }
  assert.equal(vistos.size, F.IDS.length, "todos los minijuegos salen alguna vez");
  assert.equal(primeros.size, F.IDS.length, "cualquiera puede salir primero");
  assert.notDeepEqual(plano(F.sortear(F.crearAzar(1), 5)), plano(F.sortear(F.crearAzar(2), 5)));
});

test("otra fiesta: primero salen los minijuegos que no se jugaron la vez pasada", () => {
  for (let semilla = 1; semilla <= 50; semilla++) {
    const azar = F.crearAzar(semilla);
    const a = plano(F.sortear(azar, 5));
    const b = plano(F.sortear(azar, 5, a));
    assert.equal(new Set(b).size, 5);
    for (const id of b) assert.ok(!a.includes(id), `${id} se repitió aunque faltaban otros`);
  }
});

test("fiestas seguidas: no se repite ningún minijuego hasta que salgan todos", () => {
  for (const semilla of [1, 2, 3, 4, 5]) {
    const b = banco({ semilla, slots: [1] });
    const vistos = [];
    const fiestas = Math.ceil(F.IDS.length / 5);
    for (let f = 0; f < fiestas; f++) {
      b.motor.empezar();
      vistos.push(...plano(b.st.lista));
    }
    assert.equal(new Set(vistos).size, F.IDS.length, `semilla ${semilla}: en ${fiestas} fiestas se ven los ${F.IDS.length}`);
    b.motor.empezar();
    assert.equal(new Set(plano(b.st.lista)).size, 5, "y después vuelve a empezar la vuelta");
  }
});

test("hay al menos 20 minijuegos", () => {
  assert.ok(F.IDS.length >= 20, `hay ${F.IDS.length}`);
});

test("puntos de la ronda: por puesto, empates comparten y todos ganan por participar", () => {
  const r = plano(F.puntosRonda({ 1: 40, 2: 30, 3: 20, 4: 10 }, [5, 10, 15]));
  assert.deepEqual([1, 2, 3, 4].map(s => r[s].puesto), [1, 2, 3, 4]);
  assert.deepEqual([1, 2, 3, 4].map(s => r[s].puntos), [10, 7, 5, 4]);
  const e = plano(F.puntosRonda({ 1: 30, 2: 50, 3: 50, 4: 0 }, [5, 10, 15]));
  assert.equal(e[2].puesto, 1);
  assert.equal(e[3].puesto, 1, "empate en el primer lugar");
  assert.equal(e[2].puntos, 10);
  assert.equal(e[3].puntos, 10);
  assert.equal(e[1].puesto, 3, "después de dos primeros viene el tercero");
  assert.equal(e[1].puntos, 2 + 3);
  assert.equal(e[4].puesto, null, "con 0 no hay puesto…");
  assert.equal(e[4].puntos, F.AJUSTES.participar, "…pero sí puntos por participar");
  const ceros = plano(F.puntosRonda({ 1: 0, 2: 0 }, [5, 10, 15]));
  assert.equal(ceros[1].puntos, 2);
  assert.equal(ceros[2].puntos, 2);
  for (const x of Object.values(r)) assert.ok(x.puntos >= F.AJUSTES.participar);
});

test("jugando solo: puntos por estrellas, contra el reloj", () => {
  const metas = [10, 20, 30];
  const pts = c => plano(F.puntosRonda({ 3: c }, metas))[3];
  assert.equal(pts(0).puntos, 2);
  assert.equal(pts(0).estrellas, 0);
  assert.equal(pts(9).puntos, 2);
  assert.equal(pts(10).estrellas, 1);
  assert.equal(pts(10).puntos, 5);
  assert.equal(pts(25).puntos, 7);
  assert.equal(pts(30).puntos, 10);
  assert.equal(pts(99).estrellas, 3);
  assert.equal(pts(30).solo, true);
});

test("tabla y podio: puestos de competencia con empates (1, 1, 3)", () => {
  const t = plano(F.clasificar([{ slot: 1, total: 30 }, { slot: 2, total: 45 }, { slot: 3, total: 45 }, { slot: 4, total: 10 }]));
  assert.deepEqual(t.map(f => f.slot), [2, 3, 1, 4], "empates: primero el de menor número");
  assert.deepEqual(t.map(f => f.puesto), [1, 1, 3, 4]);
  assert.deepEqual(plano(F.clasificar([{ slot: 4, total: 7 }])).map(f => f.puesto), [1]);
});

// =====================================================================================
// 1) ¡Pum, pum, tambor!
// =====================================================================================
function tocarTambor(m, s, tJuzgado) { m.t = tJuzgado + LAT; return entrar(m, s, boton("pum"))[0]; }

test("tambor: perfecto, bien o fuera de ritmo según qué tan cerca del golpe", () => {
  const m = mini("tambor", [1]);
  const g = m.golpes;
  assert.equal(tocarTambor(m, 1, g[0] + 0.1).calif, "perfecto");
  assert.equal(tocarTambor(m, 1, g[0] + 0.05).calif, "repetido", "un golpe se califica una sola vez");
  assert.equal(tocarTambor(m, 1, g[1] - 0.3).calif, "bien");
  assert.equal(tocarTambor(m, 1, g[2] + 0.45).calif, "fuera");
  assert.equal(m.j[1].puntos, 3 + 1, "fuera de ritmo no quita puntos");
  assert.equal(m.j[1].racha, 0, "pero corta la racha");
  assert.equal(entrar(m, 1, { tipo: "act", act: "fire", down: false }).length, 0, "soltar no es tocar");
  assert.equal(entrar(m, 1, { tipo: "act", act: "fire", down: true })[0].tipo, "toque", "el botón de acción del teclado también toca");
});

test("tambor: se descuenta la demora del celular", () => {
  const m = mini("tambor", [1]);
  m.t = m.golpes[0] + LAT + 0.19;  // llega 0,26 s después del golpe, pero 0,07 s son de la Wi-Fi
  assert.equal(entrar(m, 1, boton("pum"))[0].calif, "perfecto");
  assert.ok(LAT > 0.03 && LAT < 0.15);
});

test("tambor: los golpes se aceleran poquito y nunca quedan muy juntos", () => {
  const g = mini("tambor").golpes;
  assert.ok(g.length >= 25 && g.length <= 40, `${g.length} golpes`);
  assert.ok(g[0] >= 2, "da tiempo de prepararse");
  assert.ok(g[g.length - 1] < MJ.tambor.duracion);
  for (let i = 1; i < g.length; i++) {
    const d = g[i] - g[i - 1];
    assert.ok(d >= 0.8 && d <= 1.2, `intervalo ${d}`);
    assert.ok(d > 2 * F.TAMBOR.bien, "las ventanas de dos golpes no se tocan");
    if (i > 1) assert.ok(d <= g[i - 1] - g[i - 2] + 1e-9, "nunca se hace más lento");
  }
});

test("tambor: tocar a lo loco suma mucho menos que seguir el ritmo", () => {
  const atento = mini("tambor", [1, 2]);
  const c = contexto();
  let k = 0, siguiente = 0;
  correr(atento, c, 40, m => {
    // Oso toca en cada golpe (con ±0,06 s de error); Ardilla toca 6 veces por segundo sin mirar
    while (k < m.golpes.length && m.t >= m.golpes[k] + LAT + (k % 2 ? 0.06 : -0.06)) { entrar(m, 1, boton("pum")); k++; }
    if (m.t >= siguiente) { entrar(m, 2, boton("pum")); siguiente += 1 / 6; }
  });
  const oso = atento.j[1].puntos, ardilla = atento.j[2].puntos;
  assert.equal(oso, atento.golpes.length * 3, "siguiendo el ritmo, todo perfecto");
  assert.ok(oso > ardilla * 2, `ritmo ${oso} vs a lo loco ${ardilla}`);
  assert.equal(atento.j[1].mejorRacha, atento.golpes.length);
});

test("tambor: dejar pasar un golpe corta la racha", () => {
  const m = mini("tambor", [1]);
  tocarTambor(m, 1, m.golpes[0]);
  tocarTambor(m, 1, m.golpes[1]);
  assert.equal(m.j[1].racha, 2);
  m.t = m.golpes[1] + LAT;
  correr(m, contexto(), m.golpes[2] - m.golpes[1] + 0.6);
  assert.equal(m.j[1].racha, 0);
  assert.equal(m.j[1].puntos, 6);
});

// =====================================================================================
// 2) El búho dormilón
// =====================================================================================
test("búho: mientras duerme, mantener apretado hace caminar y soltar detiene", () => {
  const m = mini("buho", [1, 2]);
  const c = contexto({ 1: { fire: true } });
  correr(m, c, 2);
  assert.equal(m.estado, "dormido");
  assert.ok(Math.abs(m.j[1].pos - 2 * F.BUHO.vel) < 0.5, `avanzó ${m.j[1].pos}`);
  assert.equal(m.j[2].pos, 0, "quien no aprieta no se mueve");
  c.entrada[1].fire = false;
  const antes = m.j[1].pos;
  correr(m, c, 0.5);
  assert.equal(m.j[1].pos, antes);
  c.entrada[2].lx = 1;  // la cruceta también sirve para caminar
  correr(m, c, 0.5);
  assert.ok(m.j[2].pos > 0);
});

test("búho: el búho duerme, avisa, despierta y vuelve a dormir", () => {
  const m = mini("buho", [1]);
  const { ev } = correr(m, contexto(), 30);
  const estados = ev.filter(e => ["aviso", "despierta", "duerme"].includes(e.tipo));
  assert.ok(estados.length >= 9);
  const orden = ["aviso", "despierta", "duerme"];
  estados.forEach((e, i) => assert.equal(e.tipo, orden[i % 3]));
  assert.ok(Math.abs(estados[0].t - F.BUHO.primero) < 0.05, "la primera siesta tiene duración fija");
  for (let i = 0; i + 1 < estados.length; i++) {
    const d = estados[i + 1].t - estados[i].t;
    if (estados[i].tipo === "aviso") assert.ok(Math.abs(d - F.BUHO.aviso) < 0.05, "aviso corto antes de abrir los ojos");
    if (estados[i].tipo === "despierta") assert.ok(d >= F.BUHO.despierto[0] - 0.05 && d <= F.BUHO.despierto[1] + 0.05);
    if (estados[i].tipo === "duerme") assert.ok(d >= F.BUHO.dormido[0] + F.BUHO.aviso - 0.05);
  }
  assert.deepEqual(estados.find(e => e.tipo === "despierta").celular.slot, 0, "todos los celulares vibran al despertar");
});

test("búho: al despertar hay un momentito de gracia; después, moverse hace retroceder (una vez)", () => {
  const m = mini("buho", [1, 2]);
  Object.assign(m, { estado: "despierto", tEstado: 0, durEstado: 3, ciclo: 1 });
  m.j[1].pos = 50; m.j[2].pos = 50;
  const c = contexto({ 1: { fire: true } });
  correr(m, c, F.BUHO.gracia - 0.1);
  assert.equal(m.j[1].pos, 50, "despierto no se avanza");
  assert.equal(m.j[1].pilladas, 0, "en la gracia no lo pillan");
  const { ev } = correr(m, c, 2.2);
  const pill = ev.filter(e => e.tipo === "pillado");
  assert.equal(pill.length, 1, "lo pillan una sola vez por despertar");
  assert.equal(pill[0].slot, 1);
  assert.deepEqual(pill[0].celular, { slot: 1, buzz: [400] });
  assert.equal(m.j[1].pos, 50 - F.BUHO.retro);
  assert.equal(m.j[2].pos, 50, "quien se quedó quieto no pierde nada");
  m.j[1].pos = 5; m.j[1].pillado = -1; m.j[1].congelado = 0;
  correr(m, c, 0.6);
  assert.ok(m.j[1].pos >= 0, "nunca retrocede antes de la salida");
});

test("búho: llegar primero da más puntos y termina cuando todos llegan", () => {
  const m = mini("buho", [1, 2]);
  const c = contexto({ 1: { fire: true }, 2: { fire: true } });
  m.j[1].pos = 95; m.j[2].pos = 90;
  const { ev } = correr(m, c, 3);
  const llegadas = ev.filter(e => e.tipo === "llega");
  assert.deepEqual(llegadas.map(e => [e.slot, e.puesto]), [[1, 1], [2, 2]]);
  assert.ok(MJ.buho.terminado(m));
  const mk = plano(MJ.buho.marcador(m));
  assert.ok(mk[1] > mk[2] && mk[2] > F.BUHO.meta, `${mk[1]} > ${mk[2]}`);
  const n = mini("buho", [3]);
  n.j[3].pos = 60.7;
  assert.equal(plano(MJ.buho.marcador(n))[3], 60, "sin llegar: lo que avanzó");
  assert.equal(MJ.buho.texto(m, 1), "🏁 1º");
  assert.equal(plano(MJ.buho.ui(m, 1)).ui, "message", "quien llegó ve un mensaje");
});

// =====================================================================================
// 3) Lluvia de frutas
// =====================================================================================
test("canasta: inclinar mueve, inclinar poquito no, y nunca sale de la pantalla", () => {
  const m = mini("canasta", [1]);
  const x0 = m.j[1].x;
  const c = contexto({ 1: { lx: 0.1 } });
  m.prox = 999;
  correr(m, c, 1);
  assert.equal(m.j[1].x, x0, "zona muerta");
  c.entrada[1].lx = 1;
  correr(m, c, 0.5);
  assert.ok(m.j[1].x > x0 + 200);
  correr(m, c, 5);
  assert.equal(m.j[1].x, F.W - F.CANASTA.margen);
  c.entrada[1].lx = -1;
  correr(m, c, 5);
  assert.equal(m.j[1].x, F.CANASTA.margen);
});

test("canasta: atrapa la canasta más cercana y la estrella vale 3", () => {
  const m = mini("canasta", [1, 2]);
  m.prox = 999;
  m.j[1].x = 500; m.j[2].x = 560;
  const fruta = (x, tipo = "fruta") => ({ id: 0, tipo, variante: 0, x, y: F.CANASTA.y - 30, vy: 200, giro: 0, vivo: true, revisado: false });
  m.objs = [fruta(540), fruta(300), fruta(470, "estrella")];
  const { ev } = correr(m, contexto(), 0.2);
  const at = ev.filter(e => e.tipo === "atrapa").map(e => [e.slot, e.objeto.tipo, e.puntos]);
  assert.deepEqual(at.sort(), [[1, "estrella", 3], [2, "fruta", 1]].sort());
  assert.equal(m.j[1].puntos, 3);
  assert.equal(m.j[2].puntos, 1);
  assert.equal(m.objs.length, 1, "la que nadie alcanzó sigue cayendo");
});

test("canasta: un jugador desconectado no atrapa y con más jugadores llueven más frutas", () => {
  const m = mini("canasta", [1]);
  m.prox = 999;
  m.objs = [{ id: 0, tipo: "fruta", variante: 0, x: m.j[1].x, y: F.CANASTA.y - 30, vy: 200, giro: 0, vivo: true, revisado: false }];
  correr(m, contexto({}, () => false), 0.2);
  assert.equal(m.j[1].puntos, 0);
  const cuenta = slots => { const x = mini("canasta", slots); correr(x, contexto(), 20); return x.sigId; };
  assert.ok(cuenta([1, 2, 3, 4]) > cuenta([1]) * 1.6);
});

// =====================================================================================
// 4) ¡Pop! Globos al aire
// =====================================================================================
test("globos: deslizar lanza un dardo y hay que esperar un momentito para el siguiente", () => {
  const m = mini("globos", [2]);
  m.globos = [];
  const l1 = entrar(m, 2, { tipo: "lanzar", dx: 0, dy: -1, speed: 2 });
  assert.equal(l1[0].tipo, "lanza");
  assert.equal(entrar(m, 2, { tipo: "lanzar", dx: 0, dy: -1 }).length, 0, "enfriamiento");
  m.t += F.GLOBOS.enfriar;
  assert.equal(entrar(m, 2, { tipo: "act", act: "fire", down: true }).length, 1, "el teclado también lanza");
  assert.equal(m.dardos.length, 2);
  assert.equal(m.dardos[0].x, F.lanzadorX(2));
  assert.ok(m.dardos[0].vy < 0, "hacia arriba");
  m.t += 1;
  entrar(m, 2, { tipo: "lanzar", dx: 0.2, dy: 0.5 });
  assert.ok(m.dardos[2].vy < 0, "un deslizamiento raro nunca lanza hacia abajo");
});

test("globos: la ayuda para apuntar lleva el dardo al globo, y reventarlo da puntos", () => {
  const m = mini("globos", [1]);
  const x0 = F.lanzadorX(1);
  m.prox = 999;
  m.globos = [{ id: 1, x: x0 + 150, x0: x0 + 150, y: 300, vy: 0, fase: -Math.PI / 2, dorado: false, color: 0, vivo: true }];
  // el dedo va un poco a la derecha (no exacto): el dardo se corrige solo
  const ang = Math.atan2(150, F.GLOBOS.y - 300);
  entrar(m, 1, { tipo: "lanzar", dx: Math.sin(ang - 0.2), dy: -Math.cos(ang - 0.2) });
  assert.ok(Math.abs(m.dardos[0].ang - ang) < 0.02, "apunta al globo");
  const { ev } = correr(m, contexto(), 1);
  const pop = ev.filter(e => e.tipo === "pop");
  assert.equal(pop.length, 1);
  assert.equal(pop[0].slot, 1);
  assert.equal(m.j[1].puntos, 1);
  // muy lejos de la dirección: no se corrige y el dardo sigue de largo
  const n = mini("globos", [1]);
  n.prox = 999;
  n.globos = [{ id: 1, x: x0 + 400, x0: x0 + 400, y: 300, vy: 0, fase: 0, dorado: false, color: 0, vivo: true }];
  entrar(n, 1, { tipo: "lanzar", dx: 0, dy: -1 });
  assert.equal(n.dardos[0].ang, 0);
});

test("globos: el dorado vale 3 y un dardo rápido no lo atraviesa aunque el cuadro sea largo", () => {
  const m = mini("globos", [1]);
  const x0 = F.lanzadorX(1);
  m.prox = 999;
  m.globos = [{ id: 1, x: x0, x0, y: 400, vy: 0, fase: 0, dorado: true, color: 0, vivo: true }];
  entrar(m, 1, { tipo: "lanzar", dx: 0, dy: -1 });
  const c = contexto();
  let pops = 0;
  for (let i = 0; i < 10; i++) {
    m.t += 0.1;
    for (const e of MJ.globos.paso(m, 0.1, c)) if (e.tipo === "pop") pops++;
    m.globos.forEach(g => { g.x = x0; });
  }
  assert.equal(pops, 1);
  assert.equal(m.j[1].puntos, 3);
  assert.equal(m.j[1].dorados, 1);
});

test("globos: suben desde abajo, dentro del ancho de la pantalla", () => {
  const m = mini("globos", [1, 2, 3, 4]);
  const ids = new Set(m.globos.map(g => g.id));
  correr(m, contexto(), 10);
  const nuevos = m.globos.filter(g => !ids.has(g.id));
  assert.ok(nuevos.length > 10);
  for (const g of nuevos) {
    assert.ok(g.vy < 0, "suben");
    assert.ok(g.x0 >= 110 && g.x0 <= F.W - 110);
  }
});

// =====================================================================================
// 5) Campanitas mágicas
// =====================================================================================
function aRepetir(m, c) {
  const { ev } = correr(m, c, F.duracionMostrar(m.sec.length) + 0.05);
  assert.equal(m.sub, "repetir");
  return ev;
}

test("campanas: primero suenan las campanitas en orden, una por una", () => {
  const m = mini("campanas", [1]);
  assert.equal(m.sec.length, F.CAMPANAS.inicial);
  assert.equal(plano(MJ.campanas.ui(m, 1)).ui, "message", "mientras suenan, el celular dice «Mira y escucha»");
  const ev = aRepetir(m, contexto());
  const sonaron = ev.filter(e => e.tipo === "campana");
  assert.deepEqual(sonaron.map(e => e.nota), plano(m.sec));
  for (let i = 1; i < sonaron.length; i++) assert.ok(sonaron[i].t - sonaron[i - 1].t >= F.CAMPANAS.luz);
  const ui = plano(MJ.campanas.ui(m, 1));
  assert.equal(ui.ui, "buttons");
  assert.deepEqual(ui.buttons.map(b => b.id), ["c0", "c1", "c2", "c3"]);
  assert.ok(ui.buttons.every(b => b.emoji && b.label && /^#[0-9a-f]{6}$/i.test(b.color)));
});

test("campanas: repetir bien da tantos puntos como campanitas; equivocarse no elimina", () => {
  const m = mini("campanas", [1, 2]);
  const c = contexto();
  aRepetir(m, c);
  const L = m.sec.length;
  for (const n of m.sec) entrar(m, 1, boton(F.NOTAS[n].id));
  const mala = F.NOTAS[(m.sec[0] + 1) % 4].id;
  assert.equal(entrar(m, 2, boton(mala))[0].tipo, "ups");
  assert.equal(m.j[1].estado, "bien");
  assert.equal(m.j[1].puntos, L);
  assert.equal(m.j[2].estado, "ups");
  assert.equal(entrar(m, 2, boton(F.NOTAS[m.sec[0]].id)).length, 0, "después del error espera la otra ronda");
  assert.equal(plano(MJ.campanas.ui(m, 2)).text, "¡Casi! No pasa nada");
  const antes = plano(m.sec);
  correr(m, c, F.CAMPANAS.feedback + 0.1);
  assert.equal(m.sub, "mostrar");
  assert.equal(m.sec.length, L + 1, "la secuencia crece una campanita");
  assert.deepEqual(plano(m.sec).slice(0, L), antes, "y empieza igual que la anterior");
  aRepetir(m, c);
  assert.equal(m.j[2].estado, "toca", "Ardilla vuelve a jugar");
});

test("campanas: si se acaba el tiempo cuenta como «tarde», y el minijuego dura entre 33 y 48 s", () => {
  const m = mini("campanas", [1]);
  const c = contexto();
  aRepetir(m, c);
  correr(m, c, F.limiteRepetir(m.sec.length) + 0.1);
  assert.equal(m.j[1].estado, "tarde");
  assert.equal(plano(MJ.campanas.ui(m, 1)).emoji, "⏰");
  const n = mini("campanas", [1]);
  const r = correr(n, c, 60);
  assert.ok(r.fin);
  assert.ok(n.t >= F.CAMPANAS.ultimaRonda && n.t <= MJ.campanas.duracion, `terminó a los ${n.t.toFixed(1)} s`);
});

test("campanas: nunca tres campanitas iguales seguidas", () => {
  for (let semilla = 1; semilla <= 200; semilla++) {
    const m = mini("campanas", [1], semilla);
    const c = contexto({}, () => true, semilla);
    for (let i = 0; i < 12; i++) MJ.campanas.paso(Object.assign(m, { sub: "feedback", tSub: 99, t: 0 }), 0, c);
    for (let i = 2; i < m.sec.length; i++) assert.ok(!(m.sec[i] === m.sec[i - 1] && m.sec[i] === m.sec[i - 2]), `semilla ${semilla}: ${m.sec}`);
  }
});

// =====================================================================================
// 6) ¿Cuántos hay?
// =====================================================================================
test("granja: 4 opciones distintas, ordenadas, y una es la correcta", () => {
  for (let semilla = 1; semilla <= 300; semilla++) {
    const azar = F.crearAzar(semilla);
    for (let n = 1; n <= 12; n++) {
      const o = plano(F.opcionesNumero(n, azar));
      assert.equal(o.length, 4);
      assert.equal(new Set(o).size, 4);
      assert.ok(o.includes(n));
      assert.ok(o.every(v => v >= 1));
      assert.deepEqual(o, [...o].sort((a, b) => a - b));
    }
  }
});

test("granja: preguntas cada vez un poquito más difíciles, animales sin encimarse", () => {
  for (let semilla = 1; semilla <= 60; semilla++) {
    const m = mini("granja", [1], semilla);
    assert.equal(m.preguntas.length, F.GRANJA.preguntas);
    const usados = new Set();
    m.preguntas.forEach((p, q) => {
      assert.ok(p.n >= F.GRANJA.rangos[q][0] && p.n <= F.GRANJA.rangos[q][1]);
      assert.notEqual(p.animal, p.distractor);
      assert.ok(!usados.has(p.animal), "cada pregunta pregunta por otro animal");
      usados.add(p.animal);
      assert.equal(p.animales.filter(a => a.objetivo).length, p.n);
      assert.deepEqual(plano(p.animales.filter(a => a.objetivo).map(a => a.orden)).sort((a, b) => a - b), Array.from({ length: p.n }, (_, i) => i + 1));
      assert.equal(p.opciones[p.correcta], p.n);
      for (let i = 0; i < p.animales.length; i++) {
        for (let k = i + 1; k < p.animales.length; k++) {
          const a = p.animales[i], b = p.animales[k];
          assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 48, "animales encimados");
        }
      }
    });
  }
});

test("granja: solo cuenta la primera respuesta, acertar rápido da más, y se revela cuando todos responden", () => {
  const m = mini("granja", [1, 2, 3]);
  const c = contexto();
  const p = m.preguntas[0];
  correr(m, c, 1);
  assert.equal(plano(MJ.granja.ui(m, 1, { fase: "jugando" })).ui, "quiz");
  entrar(m, 1, { tipo: "respuesta", choice: p.correcta });
  assert.equal(entrar(m, 1, { tipo: "respuesta", choice: (p.correcta + 1) % 4 }).length, 0, "no se puede cambiar");
  const ui1 = plano(MJ.granja.ui(m, 1, { fase: "jugando" }));
  assert.equal(ui1.locked, true);
  assert.equal(ui1.chosen, p.correcta);
  correr(m, c, 4);
  entrar(m, 2, { tipo: "respuesta", choice: p.correcta });
  entrar(m, 3, { tipo: "respuesta", choice: (p.correcta + 1) % 4 });
  assert.equal(entrar(m, 3, { tipo: "respuesta", choice: 9 }).length, 0);
  const { ev } = correr(m, c, DT * 2);
  assert.equal(ev.filter(e => e.tipo === "revela").length, 1, "todos respondieron: se revela ya");
  assert.ok(m.j[1].puntos > m.j[2].puntos && m.j[2].puntos >= 2, `rápido ${m.j[1].puntos}, lento ${m.j[2].puntos}`);
  assert.ok(m.j[1].puntos <= 4);
  assert.equal(m.j[3].puntos, 0);
  const r1 = plano(MJ.granja.ui(m, 1, { fase: "jugando" }));
  assert.equal(r1.result, "correct");
  assert.equal(r1.points, m.j[1].puntos);
  assert.equal(plano(MJ.granja.ui(m, 3, { fase: "jugando" })).result, "wrong");
  correr(m, c, F.GRANJA.revelar + F.GRANJA.entre + 0.1);
  assert.equal(m.q, 1);
  assert.equal(m.j[1].resp, null, "nueva pregunta, nueva respuesta");
});

test("granja: si nadie responde, al tiempo se revela y sigue; dura menos de 48 s", () => {
  const m = mini("granja", [1]);
  const r = correr(m, contexto(), 60);
  assert.ok(r.fin);
  assert.equal(r.ev.filter(e => e.tipo === "revela").length, F.GRANJA.preguntas);
  assert.ok(m.t <= MJ.granja.duracion);
  assert.equal(m.j[1].puntos, 0);
  assert.equal(plano(MJ.granja.ui(mini("granja", [1]), 1, { fase: "cuenta" })).ui, "message", "en la cuenta 3-2-1 todavía no hay pregunta");
});

// =====================================================================================
// 7) Carrera de patitas
// =====================================================================================
test("carrera: hay que alternar los pies; el mismo pie no avanza (y no castiga)", () => {
  const m = mini("carrera", [1]);
  m.t = 1;
  entrar(m, 1, boton("izq"));
  m.t += 0.3;
  assert.equal(entrar(m, 1, boton("izq"))[0].tipo, "tropieza");
  assert.equal(m.j[1].pos, F.CARRERA.paso);
  m.t += 0.3;
  assert.equal(entrar(m, 1, boton("der"))[0].tipo, "paso");
  assert.equal(m.j[1].pos, 2 * F.CARRERA.paso);
  assert.equal(entrar(m, 1, boton("saltar")).length, 0);
});

test("carrera: tocar rapidísimo no da ventaja (tope de velocidad)", () => {
  const corre = hz => {
    const m = mini("carrera", [1]);
    let sig = 0, pie = "izq";
    correr(m, contexto(), 10, x => { if (x.t >= sig) { entrar(x, 1, boton(pie)); pie = pie === "izq" ? "der" : "izq"; sig += 1 / hz; } });
    return m.j[1].pos;
  };
  const rapido = corre(12), normal = corre(4.5), lento = corre(3);
  assert.ok(rapido <= 10 / F.CARRERA.minIntervalo * F.CARRERA.paso + 1, `rapidísimo ${rapido}`);
  assert.ok(rapido <= normal * 1.15, `12 toques/s (${rapido}) casi igual que 4,5 (${normal})`);
  assert.ok(lento > normal * 0.6);
});

test("carrera: puesto por orden de llegada y termina cuando todos llegan", () => {
  const m = mini("carrera", [1, 2]);
  m.j[1].pos = 99; m.j[2].pos = 99;
  m.t = 5;
  entrar(m, 2, boton("der"));
  m.t = 5.5;
  const e = entrar(m, 1, boton("izq"));
  assert.equal(e[1].tipo, "llega");
  assert.deepEqual([m.j[2].puesto, m.j[1].puesto], [1, 2]);
  assert.ok(MJ.carrera.terminado(m));
  const mk = plano(MJ.carrera.marcador(m));
  assert.ok(mk[2] > mk[1]);
  assert.equal(entrar(m, 1, boton("der")).length, 0, "quien llegó ya no corre");
  assert.equal(plano(MJ.carrera.ui(m, 1)).text, "¡Llegaste en segundo lugar!");
});

// =====================================================================================
// 8) Pinta tu color
// =====================================================================================
test("pinta: pinta la casilla donde está y nunca sale del piso", () => {
  const m = mini("pinta", [1, 2]);
  const c = contexto({ 1: { lx: 1 }, 2: { ly: -1 } });
  correr(m, c, 1);
  const mk = plano(MJ.pinta.marcador(m));
  assert.ok(mk[1] >= 4, `Oso pintó ${mk[1]}`);
  assert.ok(mk[2] >= 4);
  assert.equal(m.celdas[F.celdaEn(m.j[1].x, m.j[1].y)], 1);
  correr(m, Object.assign(c, contexto({ 1: { lx: -1, ly: -1 }, 2: { lx: 1, ly: 1 } })), 8);
  const x1 = F.PINTA.x0 + F.PINTA.cols * F.PINTA.celda, y1 = F.PINTA.y0 + F.PINTA.filas * F.PINTA.celda;
  for (const s of [1, 2]) {
    assert.ok(m.j[s].x > F.PINTA.x0 && m.j[s].x < x1 && m.j[s].y > F.PINTA.y0 && m.j[s].y < y1);
    assert.ok(F.celdaEn(m.j[s].x, m.j[s].y) >= 0);
  }
  assert.equal(MJ.pinta.texto(m, 1), String(plano(MJ.pinta.marcador(m))[1]));
});

test("pinta: la mancha pinta 3×3 (también encima de otro color) y hay que esperar 4 s", () => {
  const m = mini("pinta", [1, 2]);
  m.j[1].x = F.PINTA.x0 + 5.5 * F.PINTA.celda; m.j[1].y = F.PINTA.y0 + 4.5 * F.PINTA.celda;
  m.celdas.fill(2, 0, 200);
  m.t = 5;
  const e = entrar(m, 1, { tipo: "act", act: "fire", down: true });
  assert.equal(e[0].tipo, "mancha");
  assert.equal(e[0].celdas, 9);
  const mk = plano(MJ.pinta.marcador(m));
  assert.deepEqual([mk[1], mk[2]], [9, 191]);
  m.t = 8;
  assert.equal(entrar(m, 1, { tipo: "act", act: "fire", down: true }).length, 0, "todavía no");
  m.t = 9.01;
  assert.equal(entrar(m, 1, { tipo: "act", act: "fire", down: true }).length, 1);
  m.j[1].x = F.PINTA.x0 + 5; m.j[1].y = F.PINTA.y0 + 5; m.t = 20;
  assert.equal(entrar(m, 1, { tipo: "act", act: "fire", down: true })[0].celdas, 4, "en la esquina solo caben 4 casillas");
});

// =====================================================================================
// Motor de la fiesta: fases, puntos, pausa, entrada/salida
// =====================================================================================
test("fiesta: sin celulares no empieza", () => {
  const b = banco({ slots: [] });
  assert.equal(b.motor.empezar(), false);
  assert.equal(b.ev("faltan").length, 1);
  assert.equal(b.st.fase, "titulo");
  b.motor.act(0, "start", true);
  assert.equal(b.st.fase, "titulo");
});

test("fiesta: título → instrucción → 3-2-1 → minijuego → ¡tiempo! → resultados → … → podio", () => {
  const b = banco({ slots: [1, 2], lista: ["carrera", "tambor"] });
  assert.equal(b.st.fase, "titulo");
  b.boton(1, "empezar");
  assert.equal(b.st.fase, "intro");
  assert.equal(b.st.id, "carrera");
  assert.deepEqual(plano(b.st.mini.orden), [1, 2]);
  b.boton(1, "listo");
  assert.equal(b.st.fase, "intro", "falta Ardilla");
  b.boton(2, "listo");
  assert.equal(b.st.fase, "cuenta", "todos entendieron: cuenta 3-2-1");
  b.avanzar(F.AJUSTES.cuenta + 0.05);
  assert.equal(b.st.fase, "jugando");
  // Oso corre bien; Ardilla toca de vez en cuando
  let sig = 0, pie = "izq", n = 0;
  b.hasta(() => {
    if (b.st.fase !== "jugando") return true;
    const t = b.st.mini.t;
    if (t >= sig) { b.boton(1, pie); if (n++ % 3 === 0) b.boton(2, pie); pie = pie === "izq" ? "der" : "izq"; sig += 0.25; }
    return false;
  }, 60);
  assert.equal(b.st.fase, "tiempo");
  const r = b.st.resultados.res;
  assert.equal(r[1].puesto, 1);
  assert.equal(r[1].puntos, 10);
  assert.equal(r[2].puntos, 7);
  assert.equal(b.st.jug[1].total, 10);
  b.avanzar(F.AJUSTES.tiempo + 0.05);
  assert.equal(b.st.fase, "resultado");
  b.avanzar(F.AJUSTES.resultado + 0.05);
  assert.equal(b.st.fase, "intro");
  assert.equal(b.st.id, "tambor");
  b.avanzar(F.AJUSTES.intro + 0.05);
  assert.equal(b.st.fase, "cuenta", "la instrucción también pasa sola");
  b.hasta(() => b.st.fase === "podio", 80);
  assert.equal(b.st.fase, "podio");
  const podio = plano(b.st.podio);
  assert.equal(podio[0].slot, 1);
  for (const f of podio) assert.equal(f.total, f.rondas.reduce((s, x) => s + x.puntos, 0), "el total es la suma de las rondas");
  assert.equal(podio[0].rondas.length, 2);
});

test("START salta la instrucción; en resultados solo después de 2,5 s; en el podio empieza otra fiesta", () => {
  const b = banco({ slots: [1], lista: ["pinta"] });
  b.motor.act(1, "start", true);
  assert.equal(b.st.fase, "intro");
  b.motor.act(1, "start", true);
  assert.equal(b.st.fase, "cuenta");
  b.hasta(() => b.st.fase === "resultado", 60);
  b.avanzar(1);
  b.motor.act(1, "start", true);
  assert.equal(b.st.fase, "resultado", "muy pronto: todavía no");
  b.avanzar(F.AJUSTES.saltarResultado);
  b.motor.act(1, "start", true);
  assert.equal(b.st.fase, "podio");
  const total = b.st.jug[1].total;
  assert.ok(total >= 2);
  b.boton(1, "otra");
  assert.equal(b.st.fase, "podio", "«Otra fiesta» espera un momentito");
  b.avanzar(F.AJUSTES.bloqueoPodio);
  b.boton(1, "otra");
  assert.equal(b.st.fase, "intro");
  assert.equal(b.st.jug[1].total, 0, "otra fiesta: los puntos vuelven a cero");
  assert.equal(b.st.fiestas, 2);
});

test("pausa: cualquiera pausa con PAUSA, el minijuego se congela y se sigue con 3-2-1", () => {
  const b = banco({ slots: [1, 2], lista: ["tambor"] });
  b.motor.empezar();
  b.alJuego();
  b.avanzar(2);
  const t = b.st.mini.t, sonados = b.st.mini.sonados;
  b.motor.act(2, "select", true);
  assert.deepEqual(plano(b.st.pausa), { por: 2, auto: false });
  for (const s of [1, 2]) {
    const ui = b.ultimo(s);
    assert.equal(ui.ui, "buttons");
    assert.deepEqual(ui.buttons.map(x => x.id), ["seguir"]);
    assert.ok(ui.sub.includes("Ardilla"));
  }
  b.avanzar(5);
  assert.equal(b.st.mini.t, t, "el tiempo del minijuego no corre");
  assert.equal(b.st.mini.sonados, sonados, "el tambor no suena");
  b.boton(1, "pum");
  assert.equal(b.st.mini.j[1].tUltimo, -9, "en pausa los toques no cuentan");
  b.boton(1, "seguir");
  assert.equal(b.st.pausa, null);
  assert.equal(b.st.reanudar, F.AJUSTES.reanudar);
  assert.equal(b.ultimo(1).buttons[0].id, "pum", "vuelve la interfaz del juego");
  b.avanzar(F.AJUSTES.reanudar - 0.1);
  assert.equal(b.st.mini.t, t, "durante el 3-2-1 todavía no corre");
  b.avanzar(0.5);
  assert.ok(b.st.mini.t > t);
});

test("pausa: PAUSA o START la quitan; dos toques seguidos no la deshacen; no hay pausa en título ni podio", () => {
  const b = banco({ slots: [1], lista: ["pinta"] });
  b.motor.act(1, "select", true);
  assert.equal(b.st.pausa, null, "en el título no se pausa");
  b.motor.empezar();
  b.motor.act(1, "select", true);
  assert.ok(b.st.pausa, "en la instrucción sí");
  b.motor.act(1, "select", true);
  assert.ok(b.st.pausa, "un doble toque no la quita");
  b.avanzar(1);
  b.motor.act(1, "start", true);
  assert.equal(b.st.pausa, null, "START la quita");
  b.avanzar(1);
  b.motor.act(1, "select", true);
  b.avanzar(1);
  b.motor.act(1, "select", true);
  assert.equal(b.st.pausa, null, "PAUSA otra vez la quita");
  b.hasta(() => b.st.fase === "podio", 120);
  b.motor.act(1, "select", true);
  assert.equal(b.st.pausa, null, "en el podio no se pausa");
});

test("pausa automática si se van todos; y si se van solo los que juegan, el minijuego se cierra", () => {
  const b = banco({ slots: [1], lista: ["pinta", "carrera"] });
  b.motor.empezar();
  b.alJuego();
  b.motor.leave(1);
  b.avanzar(0.1);
  assert.ok(b.st.pausa && b.st.pausa.auto, "nadie conectado: pausa");
  b.motor.join(1);
  b.avanzar(1);
  b.boton(1, "seguir");
  assert.equal(b.st.pausa, null);
  b.motor.leave(1);
  b.motor.join(3);  // llega Ratón, pero el minijuego era de Oso
  b.avanzar(F.AJUSTES.sinNadie + 0.2);
  assert.equal(b.st.fase, "tiempo", "se cerró para que Ratón juegue el siguiente");
  assert.ok(b.st.resultados.res[1], "Oso igual recibe sus puntos de la ronda");
  b.hasta(() => b.st.fase === "intro", 20);
  assert.deepEqual(plano(b.st.mini.orden), [3]);
});

test("entrar a mitad: espera el próximo minijuego y después juega; durante la instrucción juega este", () => {
  const b = banco({ slots: [1], lista: ["carrera", "tambor", "pinta"] });
  b.motor.empezar();
  b.motor.join(2);
  assert.deepEqual(plano(b.st.mini.orden), [1, 2], "llegó durante la instrucción: juega este");
  b.alJuego();
  b.motor.join(3);
  assert.equal(b.ev("hola").pop().datos.espera, true);
  assert.equal(b.st.mini.j[3], undefined, "ya empezó: no entra a este");
  const ui = b.ultimo(3);
  assert.equal(ui.ui, "message");
  assert.ok(ui.sub.includes("próximo minijuego"));
  b.boton(3, "izq");
  assert.equal(b.st.mini.j[3], undefined);
  b.hasta(() => b.st.fase === "resultado", 60);
  assert.equal(b.ultimo(3).ui, "message", "en los resultados también espera");
  b.hasta(() => b.st.fase === "intro", 20);
  assert.deepEqual(plano(b.st.mini.orden), [1, 2, 3], "en el siguiente ya juega");
  assert.equal(b.st.jug[3].total, 0);
  b.alJuego();
  b.hasta(() => b.st.fase === "resultado", 60);
  assert.ok(b.st.jug[3].total >= F.AJUSTES.participar, "y gana puntos por participar");
});

test("reconexión: conserva los puntos y su avance en el minijuego", () => {
  const b = banco({ slots: [1, 2], lista: ["pinta", "carrera"] });
  b.motor.empezar();
  b.alJuego();
  b.hasta(() => b.st.fase === "resultado", 60);
  b.hasta(() => b.st.fase === "intro", 20);
  const total = b.st.jug[2].total;
  assert.ok(total >= 2);
  b.alJuego();
  b.st.mini.t = 1;
  b.boton(2, "izq"); b.st.mini.t = 1.5; b.boton(2, "der");
  const pos = b.st.mini.j[2].pos;
  assert.ok(pos > 0);
  b.motor.leave(2);
  assert.equal(b.ev("adios").length, 1);
  b.avanzar(2);
  b.motor.join(2);
  assert.equal(b.st.jug[2].total, total, "conserva los puntos de la fiesta");
  assert.equal(b.st.mini.j[2].pos, pos, "y lo que llevaba corrido");
  assert.equal(b.ultimo(2).ui, "buttons", "vuelve a ver sus botones");
  assert.deepEqual(b.ultimo(2).buttons.map(x => x.id), ["izq", "der"]);
});

test("salir suelta los botones apretados y no deja esperando a los demás en la instrucción", () => {
  const b = banco({ slots: [1, 2], lista: ["buho"] });
  b.motor.empezar();
  b.boton(1, "listo");
  b.motor.leave(2);
  assert.equal(b.st.fase, "cuenta", "Ardilla se fue: los que quedan ya estaban listos");
  assert.deepEqual(plano(b.st.mini.orden), [1]);
  b.motor.join(2);
  assert.deepEqual(plano(b.st.mini.orden), [1, 2], "volvió en la cuenta: alcanza a jugar");
  b.hasta(() => b.st.fase === "jugando", 10);
  b.motor.act(2, "fire", true);
  b.avanzar(1);
  assert.ok(b.st.mini.j[2].caminando);
  b.motor.leave(2);
  assert.equal(b.st.entrada[2].fire, false);
  const pos = b.st.mini.j[2].pos;
  b.avanzar(1);
  assert.equal(b.st.mini.j[2].pos, pos, "desconectado no camina");
});

test("cada celular recibe la interfaz que corresponde en cada fase y en cada minijuego", () => {
  for (const id of F.IDS) {
    const b = banco({ slots: [1, 2], lista: [id] });
    const d = MJ[id];
    assert.equal(b.ultimo(1).ui, "buttons");
    assert.deepEqual(b.ultimo(1).buttons.map(x => x.id), ["empezar"]);
    assert.ok(b.ultimo(2).title.includes("Ardilla"));
    b.motor.empezar();
    const intro = b.ultimo(1);
    if (d.uiIntro) {
      assert.equal(intro.ui, "tilt", "con inclinar se puede practicar desde la instrucción");
      assert.ok(intro.button);
      b.motor.act(1, "fire", true);
      assert.equal(b.ultimo(1).ui, "tilt");
      assert.equal(b.ultimo(1).button, undefined);
    } else {
      assert.equal(intro.ui, "buttons");
      assert.deepEqual(intro.buttons.map(x => x.id), ["listo"]);
      assert.ok(intro.title.includes(d.nombre));
      assert.equal(intro.sub, d.frase);
      b.boton(1, "listo");
      assert.equal(b.ultimo(1).ui, "message");
    }
    b.boton(2, "listo");
    b.motor.act(2, "fire", true);
    assert.equal(b.st.fase, "cuenta");
    b.hasta(() => b.st.fase === "jugando", 10);
    b.avanzar(0.1);
    const juego = b.ultimo(1);
    const esperado = { campanas: "message", granja: "quiz" }[id] || d.uiInicial || d.interfaz;
    if (id === "buho" || id === "pinta") assert.equal(juego.ui, "pad");
    assert.equal(juego.ui, esperado, `${id}: interfaz en el juego`);
    if (juego.ui === "pad") assert.ok(juego.buttons.length >= 1 && juego.buttons.length <= 3 && juego.buttons.every(x => ["fire", "jump", "weapon", "zoom"].includes(x.act)));
    if (juego.ui === "buttons") assert.ok(juego.buttons.length >= 1 && juego.buttons.length <= 6);
    if (juego.ui === "quiz") assert.ok(juego.options.length >= 2 && juego.options.length <= 4 && juego.question);
    if (juego.ui === "swipe") assert.ok(juego.hint);
    b.hasta(() => b.st.fase === "tiempo", 60);
    assert.equal(b.ultimo(1).text, "¡Tiempo!");
    b.hasta(() => b.st.fase === "resultado", 5);
    const res = b.ultimo(1);
    assert.equal(res.ui, "message");
    assert.ok(/^¡\+\d+ puntos!$/.test(res.text), res.text);
    assert.ok(res.sub.includes("podio"), "fue el último: viene el podio");
    b.hasta(() => b.st.fase === "podio", 20);
    const fin = b.ultimo(1);
    assert.equal(fin.ui, "buttons");
    assert.deepEqual(fin.buttons.map(x => x.id), ["otra"]);
    for (const x of [intro, juego, res, fin]) assert.ok(JSON.stringify(x).length < 1500, "mensajes pequeños");
  }
});

test("podio: corona para todos los empatados en primer lugar", () => {
  const b = banco({ slots: [1, 2, 3], lista: ["carrera"] });
  b.motor.empezar();
  b.alJuego();
  let sig = 0, pie = "izq";
  b.hasta(() => {
    if (b.st.fase !== "jugando") return true;
    if (b.st.mini.t >= sig) { b.boton(1, pie); b.boton(2, pie); pie = pie === "izq" ? "der" : "izq"; sig += 0.3; }
    return false;
  }, 60);
  b.hasta(() => b.st.fase === "podio", 30);
  const p = plano(b.st.podio);
  assert.deepEqual(p.map(f => f.puesto), [1, 1, 3]);
  assert.ok(b.ultimo(1).title.includes("junto con Ardilla"));
  assert.ok(b.ultimo(2).title.includes("junto con Oso"));
  assert.ok(b.ultimo(3).title.includes("tercer lugar"));
  assert.ok(b.ultimo(3).sub.includes(`${p[2].total} puntos`));
});

test("la interfaz se reenvía al entrar, ~1 s y ~3 s después, y no se repite si no cambia", () => {
  const b = banco({ slots: [], lista: ["tambor"] });
  b.avanzar(0.5);
  b.motor.join(3);
  const t0 = b.st.reloj;
  b.avanzar(5);
  const envios = b.a(3).map(e => +(e.t - t0).toFixed(2));
  assert.equal(envios.length, 3, `envíos: ${envios}`);
  assert.equal(envios[0], 0);
  assert.ok(Math.abs(envios[1] - 1) < 0.05);
  assert.ok(Math.abs(envios[2] - 3) < 0.05);
  b.avanzar(F.AJUSTES.sync);
  assert.equal(b.a(3).length, 4, "y de vez en cuando, por si acaso");
  b.motor.hello([3, 4]);
  b.avanzar(0.1);
  assert.ok(b.a(4).length >= 1 && b.a(3).length >= 5, "hello también reenvía");
  b.avanzar(3.1);
  assert.equal(b.a(4).length, 3);
  // dentro del juego: solo se manda lo que cambia (tambor: siempre el mismo botón)
  b.motor.empezar();
  b.alJuego();
  const interfaces = () => b.a(3).filter(e => e.data.ui).length;
  const n = interfaces();
  b.avanzar(8);
  assert.equal(interfaces(), n, "sin cambios no se manda nada (el botón no se redibuja)");
});

test("los mensajes del servidor se entienden (hello, join, leave, stick, act, custom)", () => {
  const b = banco({ slots: [], lista: ["pinta"] });
  b.motor.mensaje({ t: "hello", slots: [1, 9, "x"] });
  assert.deepEqual(plano(b.motor.conectados()), [1]);
  b.motor.mensaje({ t: "join", slot: 4 });
  b.motor.mensaje({ t: "custom", slot: 4, data: { kind: "button", id: "empezar" } });
  assert.equal(b.st.fase, "intro");
  b.motor.mensaje({ t: "act", slot: 1, act: "start", down: true });
  assert.equal(b.st.fase, "cuenta");
  b.motor.mensaje({ t: "stick", slot: 4, lx: 7, ly: "-0.5" });
  assert.deepEqual(plano(b.st.entrada[4]), { lx: 1, ly: -0.5, fire: false, jump: false });
  b.motor.mensaje({ t: "leave", slot: 4 });
  assert.deepEqual(plano(b.motor.conectados()), [1]);
  b.motor.mensaje(null);
  b.motor.mensaje({ t: "custom", slot: 1, data: "hola" });
  b.motor.mensaje({ t: "rarísimo" });
  assert.equal(b.st.fase, "cuenta");
});

test("jugadores del teclado del Mac: no se van cuando se reconecta el servidor", () => {
  const b = banco({ slots: [] });
  b.motor.join(1, true);
  b.motor.hello([3]);
  assert.deepEqual(plano(b.motor.conectados()), [1, 3]);
  b.motor.leave(1);
  assert.deepEqual(plano(b.motor.conectados()), [1, 3]);
});

test("jugadores simulados (?demo): fiestas completas con 1 a 4 jugadores, puntos sumados y duración 30-45 s", () => {
  for (const n of [1, 2, 4]) {
    for (const semilla of [1, 2, 3]) {
      const slots = [1, 2, 3, 4].slice(0, n);
      const b = banco({ semilla, slots });
      const bots = F.crearBots(slots, semilla * 7);
      b.motor.empezar();
      const dur = {};
      let ini = 0;
      for (let i = 0; i < 60 * 600 && b.st.fase !== "podio"; i++) {
        const antes = b.st.fase;
        bots.paso(b.motor, DT);
        b.motor.paso(DT);
        if (antes !== "jugando" && b.st.fase === "jugando") ini = b.st.reloj;
        if (antes === "jugando" && b.st.fase !== "jugando") dur[b.st.resultados.id] = b.st.reloj - ini;
      }
      assert.equal(b.st.fase, "podio", `n=${n} semilla=${semilla}`);
      assert.equal(Object.keys(dur).length, 5);
      for (const [id, d] of Object.entries(dur)) assert.ok(d >= 25 && d <= 48.5, `${id} duró ${d.toFixed(1)} s`);
      for (const s of slots) {
        const j = b.st.jug[s];
        assert.equal(j.rondas.length, 5);
        assert.equal(j.total, j.rondas.reduce((a, r) => a + r.puntos, 0));
        assert.ok(j.rondas.every(r => r.puntos >= F.AJUSTES.participar && r.puntos <= 10));
        if (n === 1) assert.ok(j.rondas.every(r => r.puesto === null), "solo: por estrellas");
      }
      assert.ok(b.st.reloj < 60 * 6, "una fiesta dura menos de 6 minutos");
    }
  }
});

test("fiesta.html: protocolo, recursos locales, finales de línea LF y modo demo", () => {
  assert.ok(!HTML.includes("\r"), "el archivo debe usar finales de línea LF");
  assert.ok(HTML.includes("/ws?role=game&app=fiesta"), "WebSocket del juego");
  assert.ok(/t: "to_pad"/.test(HTML), "envía la interfaz a los celulares");
  assert.ok(HTML.includes("/assets/fonts/outfit-latin-wght.woff2"));
  assert.ok(!/(src|href)\s*=\s*["']https?:/i.test(HTML), "sin recursos de internet");
  assert.ok(!/url\(\s*["']?https?:/i.test(HTML), "sin recursos de internet en el CSS");
  assert.ok(!/@import/i.test(HTML));
  assert.ok(!/fetch\(\s*["'`]https?:/i.test(HTML), "sin llamadas a internet");
  assert.ok(/get\("demo"\)/.test(HTML), "modo ?demo=3");
  assert.ok(HTML.includes("speechSynthesis") && HTML.includes("AudioContext"));
  assert.ok(HTML.includes('"🐴"'), "🫏 se cambia por 🐴 si no se dibuja");
  assert.ok(/<html lang="es">/.test(HTML));
});

// ==================================================================================
// Minijuegos nuevos (2026-11-15): uno por uno
// ==================================================================================
const NUEVOS = ["reflejos", "infla", "arepas", "tapitas", "pesca", "colores", "sombras", "cambio", "sumo", "nocaiga", "cuchara", "penales"];
const toque = { tipo: "act", act: "fire", down: true };

test("minijuegos nuevos: están todos y cada uno se juega completo con simulados (1, 2 y 4 jugadores)", () => {
  for (const id of NUEVOS) assert.ok(F.IDS.includes(id), `falta ${id}`);
  for (const id of NUEVOS) {
    for (const n of [1, 2, 4]) {
      const slots = [1, 2, 3, 4].slice(0, n);
      const b = banco({ semilla: 9, slots, lista: [id] });
      const bots = F.crearBots(slots, 31);
      b.motor.empezar();
      let ini = 0, fin = 0;
      for (let i = 0; i < 60 * 120 && b.st.fase !== "podio"; i++) {
        const antes = b.st.fase;
        bots.paso(b.motor, DT);
        b.motor.paso(DT);
        if (antes !== "jugando" && b.st.fase === "jugando") ini = b.st.reloj;
        if (antes === "jugando" && b.st.fase !== "jugando") fin = b.st.reloj;
      }
      assert.equal(b.st.fase, "podio", `${id} con ${n}`);
      const d = fin - ini;
      assert.ok(d >= 25 && d <= 48.5, `${id} con ${n} duró ${d.toFixed(1)} s`);
      const crudos = slots.map(s => b.st.jug[s].rondas[0].crudo);
      assert.ok(crudos.some(c => c > 0), `${id} con ${n}: los simulados no hicieron nada (${crudos})`);
    }
  }
});

// ==================================================================================
// Los 30 de 2026-11-16 (de 20 a 50): uno por uno con simulados
// ==================================================================================
const NUEVOS50 = ["sumas", "diferente", "sigue", "reloj", "refranes", "vive", "contrarios", "zoom", "banderas", "mas", "adivinanzas", "revueltas",
  "sonidos", "tinta", "ppt", "dados", "verdad", "cofre", "mayor", "cronometro", "topos", "cuerda", "vuelo", "blanco", "iguales", "cafe", "cocos",
  "laberinto", "aro", "latas"];

test("hay 50 minijuegos y los 30 nuevos se juegan completos con simulados (1, 2 y 4 jugadores)", () => {
  assert.equal(F.IDS.length, 50);
  for (const id of NUEVOS50) assert.ok(F.IDS.includes(id), `falta ${id}`);
  for (const id of NUEVOS50) {
    for (const n of [1, 2, 4]) {
      const slots = [1, 2, 3, 4].slice(0, n);
      const b = banco({ semilla: 9, slots, lista: [id] });
      const bots = F.crearBots(slots, 31);
      b.motor.empezar();
      let ini = 0, fin = 0;
      for (let i = 0; i < 60 * 120 && b.st.fase !== "podio"; i++) {
        const antes = b.st.fase;
        bots.paso(b.motor, DT);
        b.motor.paso(DT);
        if (antes !== "jugando" && b.st.fase === "jugando") ini = b.st.reloj;
        if (antes === "jugando" && b.st.fase !== "jugando") fin = b.st.reloj;
      }
      assert.equal(b.st.fase, "podio", `${id} con ${n}`);
      const d = fin - ini;
      assert.ok(d >= 25 && d <= 48.5, `${id} con ${n} duró ${d.toFixed(1)} s`);
      const crudos = slots.map(s => b.st.jug[s].rondas[0].crudo);
      assert.ok(crudos.some(c => c > 0), `${id} con ${n}: los simulados no hicieron nada (${crudos})`);
    }
  }
});

test("rayo: tocar antes de la estrella pierde la ronda; rápido da 3 y el primero +1", () => {
  const m = mini("reflejos", [1, 2]);
  const c = contexto();
  assert.equal(m.sub, "espera");
  assert.equal(entrar(m, 1, toque)[0].tipo, "pronto");
  assert.equal(m.j[1].estado, "pronto");
  while (m.sub === "espera") F.avanzarMini(m, DT, c);
  F.avanzarMini(m, 0.2 + LAT, c);
  const r = entrar(m, 2, toque)[0];
  assert.equal(r.tipo, "rapido");
  assert.equal(r.puntos, 4, "menos de 0,45 s = 3, y fue el primero = +1");
  assert.deepEqual(entrar(m, 1, toque), [], "quien tocó antes ya no juega esta ronda");
  assert.deepEqual(entrar(m, 2, toque), [], "un solo toque por ronda");
  // con un solo jugador no hay «primero»
  const s = mini("reflejos", [1]);
  while (s.sub === "espera") F.avanzarMini(s, DT, c);
  F.avanzarMini(s, 0.8 + LAT, c);
  assert.equal(entrar(s, 1, toque)[0].puntos, 1, "lento (más de 0,7 s) = 1");
});

test("rayo: el señuelo engaña (tocarlo cuenta como muy pronto) y no sale en las primeras rondas", () => {
  let vistos = 0;
  for (let semilla = 1; semilla <= 40; semilla++) {
    const m = mini("reflejos", [1], semilla);
    const c = contexto({}, () => true, semilla);
    for (let i = 0; i < 60 * 46 && !m.fin; i++) {
      if (m.falsa) assert.ok(m.ronda >= F.REFLEJOS.desdeFalsa, "señuelo en las primeras rondas");
      if (F.senueloVisible(m) && m.j[1].estado === "espera") {
        const r = entrar(m, 1, toque)[0];
        assert.equal(r.tipo, "pronto");
        assert.equal(r.senuelo, true);
        vistos++;
      }
      F.avanzarMini(m, DT, c);
    }
  }
  assert.ok(vistos > 5, `solo ${vistos} señuelos en 40 partidas`);
});

test("infla: cada toque infla 5; pasarse revienta sin puntos y guardar da el tamaño entre 10", () => {
  const m = mini("infla", [1]);
  const inflar = { tipo: "boton", id: "inflar" }, guardar = { tipo: "boton", id: "guardar" };
  assert.deepEqual(entrar(m, 1, guardar), [], "sin inflar no se puede guardar");
  const limite = F.limiteGlobo(m, 1, 0);
  let t = 0;
  while (m.j[1].tam + 5 <= limite - 5) { m.t = (t += 0.2); entrar(m, 1, inflar); }
  const tam = m.j[1].tam;
  const r = entrar(m, 1, guardar)[0];
  assert.equal(r.tipo, "guarda");
  assert.equal(r.puntos, Math.round(tam / 10));
  assert.equal(m.j[1].tam, 0);
  // el siguiente se infla hasta reventar
  m.j[1].espera = 0;
  const lim2 = F.limiteGlobo(m, 1, 1);
  let ev = [];
  while (!ev.length || ev[0].tipo !== "revienta") { m.t = (t += 0.2); ev = entrar(m, 1, inflar); }
  assert.ok(ev[0].tam > lim2);
  assert.equal(m.j[1].puntos, r.puntos, "reventar no da ni quita puntos");
  assert.ok(m.j[1].espera > 0, "un momentito para el globo nuevo");
});

test("infla: tocar rapidísimo no infla más (tope de velocidad) y tiembla cerca del límite", () => {
  const m = mini("infla", [1]);
  m.t = 1;
  entrar(m, 1, { tipo: "boton", id: "inflar" });
  entrar(m, 1, { tipo: "boton", id: "inflar" });
  assert.equal(m.j[1].tam, 5);
  m.j[1].tam = F.limiteGlobo(m, 1, 0) - 5;
  assert.ok(F.tiembla(m, 1));
  m.j[1].tam = 10;
  assert.ok(!F.tiembla(m, 1) || F.limiteGlobo(m, 1, 0) < 25);
});

test("arepas: doradita = perfecta, cruda = 0, se quema sola y un doble toque no cuenta", () => {
  const A = F.AREPA;
  assert.deepEqual(plano([0.3, 0.7, 0.9, 1.1, 1.3].map(F.notaArepa)), ["cruda", "bien", "perfecta", "tostada", "quemada"]);
  const m = mini("arepas", [1]);
  const c = contexto();
  m.j[1].coc[0] = 0.95;
  const ev = entrar(m, 1, toque);
  assert.equal(ev[0].nota, "perfecta");
  assert.equal(ev[0].puntos, 2);
  assert.equal(m.j[1].lado, 1);
  assert.deepEqual(entrar(m, 1, toque), [], "recién volteada: el segundo toque no cuenta");
  m.j[1].coc[1] = 0.9;
  const ev2 = entrar(m, 1, toque);
  assert.equal(ev2[1].tipo, "sirve");
  assert.equal(ev2[1].bonus, 1, "los dos lados bien: +1");
  assert.equal(m.j[1].puntos, 5);
  // la siguiente se deja quemar
  for (let i = 0; i < 60 * 8; i++) F.avanzarMini(m, DT, c);
  assert.ok(m.j[1].quemadas >= 1, "se quemó y se volteó sola");
  assert.ok(A.carbon > A.quemada);
});

test("bolita: la respuesta sigue a la tapita en cada cambio y acertar rápido da 3", () => {
  const m = mini("tapitas", [1, 2]);
  const c = contexto();
  // a mano: la bolita en la tapita 0 y un cambio entre los lugares 0 y 2
  m.bola = 0;
  m.cambios = [{ a: 0, b: 2, t0: 0, dur: 0.5 }];
  m.mezclaDur = 0.56;
  assert.equal(F.lugarBola(m), 2);
  const medio = plano(F.lugaresEn(m, 0.25));
  assert.ok(medio.pos[0] > 0 && medio.pos[0] < 2, "a mitad del cambio está en camino");
  while (m.sub !== "elige") F.avanzarMini(m, DT, c);
  assert.deepEqual(plano(MJ.tapitas.ui(m, 1).buttons.map(x => x.id)), ["t0", "t1", "t2"]);
  entrar(m, 1, boton("t2"));
  F.avanzarMini(m, 3, c);
  entrar(m, 2, boton("t0"));
  F.avanzarMini(m, DT, c);
  assert.equal(m.sub, "revela");
  assert.equal(m.j[1].puntos, 3);
  assert.equal(m.j[2].puntos, 0);
  // las rondas tienen cada vez más cambios
  assert.deepEqual(plano(F.TAPITAS.cambios), [3, 4, 6, 7]);
});

test("pesca: el pez en la franja se pesca; sin pez hay que esperar; bota 0 y dorado 3", () => {
  const m = mini("pesca", [1]);
  const X = F.PESCA.x;
  m.peces = [{ id: 1, slot: 1, x: X + 30, dir: 1, vel: 200, tipo: "pez", variante: 0, vivo: true }];
  let r = entrar(m, 1, toque)[0];
  assert.equal(r.tipo, "pesca");
  assert.equal(r.puntos, 1);
  r = entrar(m, 1, toque)[0];
  assert.equal(r.tipo, "nada");
  assert.ok(m.j[1].espera > 0);
  m.j[1].espera = 0;
  m.peces = [{ id: 2, slot: 1, x: X, dir: -1, vel: 200, tipo: "bota", variante: 0, vivo: true }];
  assert.equal(entrar(m, 1, toque)[0].puntos, 0);
  m.j[1].espera = 0;
  m.peces = [{ id: 3, slot: 1, x: X - 10, dir: -1, vel: 300, tipo: "dorado", variante: 0, vivo: true },
    { id: 4, slot: 2, x: X, dir: -1, vel: 300, tipo: "pez", variante: 0, vivo: true }];
  assert.equal(entrar(m, 1, toque)[0].puntos, 3);
  assert.equal(F.valorPez({ tipo: "pez", vel: 300 }), 2, "los rápidos valen 2");
});

test("colores: acertar da 2 (+1 el primero), equivocarse bloquea esa cosa y la interfaz no cambia", () => {
  const m = mini("colores", [1, 2]);
  const ui0 = JSON.stringify(plano(MJ.colores.ui(m, 1)));
  const ok = F.COLOR_OPC[m.lista[0].c].id, mal = F.COLOR_OPC[(m.lista[0].c + 1) % 4].id;
  assert.equal(entrar(m, 2, boton(mal))[0].puntos, 0);
  assert.deepEqual(entrar(m, 2, boton(ok)), [], "una sola respuesta por cosa");
  assert.equal(entrar(m, 1, boton(ok))[0].puntos, 3);
  assert.equal(JSON.stringify(plano(MJ.colores.ui(m, 1))), ui0);
  for (const o of F.COLOR_OPC) assert.equal(new Set(o.cosas).size, 8);
  const todas = F.COLOR_OPC.flatMap(o => o.cosas);
  assert.equal(new Set(todas).size, todas.length, "ninguna cosa en dos colores");
});

test("sombras y ¿qué falta?: 4 opciones distintas con la correcta; lo que falta estaba en la pantalla", () => {
  for (let semilla = 1; semilla <= 30; semilla++) {
    const s = mini("sombras", [1], semilla);
    for (const p of s.preguntas) {
      assert.equal(new Set(p.opciones).size, 4);
      assert.equal(p.opciones[p.correcta], p.nombre);
    }
    const c = mini("cambio", [1], semilla);
    assert.deepEqual(plano(c.preguntas.map(p => p.cosas.length)), [5, 6, 8]);
    for (const p of c.preguntas) {
      const nombres = p.cosas.map(x => `${x[0]} ${x[1]}`);
      assert.equal(p.opciones[p.correcta], nombres[p.falta]);
      for (const o of p.opciones) assert.ok(nombres.includes(o), "todas las opciones estaban en la pantalla");
      assert.equal(p.pos.length, p.cosas.length);
      for (let i = 0; i < p.pos.length; i++) for (let k = i + 1; k < p.pos.length; k++) {
        assert.ok(Math.hypot(p.pos[i].x - p.pos[k].x, p.pos[i].y - p.pos[k].y) > 90, "dibujos sin encimarse");
      }
    }
  }
  const c = mini("cambio", [1]);
  assert.equal(MJ.cambio.ui(c, 1).ui, "message", "primero se mira");
  while (c.sub !== "pregunta") F.avanzarMini(c, DT, contexto());
  assert.equal(MJ.cambio.ui(c, 1).ui, "quiz");
});

test("hielo: sacar a otro da 3 al que lo empujó; caerse solo no da puntos; los pingüinos valen 2", () => {
  const S = F.SUMO;
  const m = mini("sumo", [1, 2]);
  const c = contexto();
  const a = m.j[1], b = m.j[2];
  a.prot = b.prot = 0;
  for (const p of m.ping) { p.x = -9999; p.cae = 99; }  // sin pingüinos en esta prueba
  a.x = S.cx + S.r - 100; a.y = S.cy; a.vx = 0; a.vy = 0;
  b.x = S.cx + S.r - 170; b.y = S.cy; b.vx = 600; b.vy = 0;
  for (let i = 0; i < 60 && a.cae <= 0; i++) F.avanzarMini(m, DT, c);
  assert.ok(a.cae > 0, "el Oso salió de la pista");
  assert.equal(b.puntos, S.ptsSacar);
  assert.equal(a.caidas, 1);
  // la Ardilla se va sola
  b.prot = 0; b.x = S.cx - S.r + 20; b.y = S.cy; b.vx = -500; b.vy = 0; b.toque = null;
  for (let i = 0; i < 60 && b.cae <= 0; i++) F.avanzarMini(m, DT, c);
  assert.ok(b.cae > 0);
  assert.equal(a.puntos, 0, "nadie la empujó");
  // el empujón necesita esperar
  const m2 = mini("sumo", [1]);
  m2.t = 5;
  assert.equal(MJ.sumo.entrada(m2, 1, toque, c)[0].tipo, "empujon");
  assert.deepEqual(plano(MJ.sumo.entrada(m2, 1, toque, c)), []);
  assert.equal(S.ptsPinguino, 2);
});

test("pelota: quedarse debajo la hace rebotar y suma; alejarse la deja caer", () => {
  const m = mini("nocaiga", [1]);
  const c = contexto();
  for (let i = 0; i < 60 * 6; i++) { m.j[1].x = m.j[1].g.x; F.avanzarMini(m, DT, c); }
  assert.ok(m.j[1].puntos >= 2, `rebotó ${m.j[1].puntos} veces`);
  const m2 = mini("nocaiga", [1]);
  for (let i = 0; i < 60 * 3; i++) { m2.j[1].x = m2.j[1].g.x > 0.5 ? 0.07 : 0.93; F.avanzarMini(m2, DT, c); }
  assert.equal(m2.j[1].puntos, 0);
  assert.equal(m2.j[1].caidas, 1);
  assert.ok(F.gravedadGlobo(40) > F.gravedadGlobo(0), "cada vez cae más rápido");
});

test("huevo: derecho y sin viento suma 2 por segundo; inclinado rueda y se cae", () => {
  const m = mini("cuchara", [1]);
  const c = contexto();
  m.proxViento = 999;
  for (let i = 0; i < 60 * 5; i++) F.avanzarMini(m, DT, c);
  assert.ok(m.j[1].puntos >= 9 && m.j[1].puntos <= 10, `${m.j[1].puntos}`);
  const m2 = mini("cuchara", [1]);
  m2.proxViento = 999;
  const c2 = contexto({ 1: { lx: 1 } });
  for (let i = 0; i < 60 * 4 && !m2.j[1].caidas; i++) F.avanzarMini(m2, DT, c2);
  assert.equal(m2.j[1].caidas, 1, "inclinado a tope, el huevo se cae");
});

test("penaltis: esquina lejos del arquero = 3, donde está el arquero = atajada, afuera = 0", () => {
  const P = F.PENAL, W = F.W;
  const m = mini("penales", [2]);
  const c = contexto();
  const x0 = F.pateadorX(2);
  const tiro = tx => { const a = Math.atan2(tx - x0, P.y0 - P.linea); return { tipo: "lanzar", dx: Math.sin(a), dy: -Math.cos(a) }; };
  m.arquero.x = P.x1 - 40;
  entrar(m, 2, tiro(P.x0 + 40));
  let ev = [];
  for (let i = 0; i < 60 && !ev.length; i++) ev = F.avanzarMini(m, DT, c).ev.filter(e => e.tipo === "penal");
  assert.equal(ev[0].res, "gol");
  assert.equal(ev[0].puntos, 3);
  m.t += 2;
  m.arquero.x = W / 2;
  entrar(m, 2, tiro(W / 2));
  ev = [];
  for (let i = 0; i < 60 && !ev.length; i++) ev = F.avanzarMini(m, DT, c).ev.filter(e => e.tipo === "penal");
  assert.equal(ev[0].res, "atajada");
  m.t += 2;
  entrar(m, 2, tiro(P.x1 + 200));
  ev = [];
  for (let i = 0; i < 60 && !ev.length; i++) ev = F.avanzarMini(m, DT, c).ev.filter(e => e.tipo === "penal");
  assert.equal(ev[0].res, "afuera");
  assert.equal(m.j[2].puntos, 3);
  assert.deepEqual(entrar(m, 2, tiro(W / 2)), [], "hay que esperar un momentito entre tiros");
});

test("preguntas nuevas: opciones distintas con la correcta; sumas, reloj, más y letras revueltas bien armadas", () => {
  for (const id of ["sumas", "diferente", "sigue", "reloj", "refranes", "vive", "contrarios", "zoom", "banderas", "mas", "adivinanzas", "revueltas", "sonidos"]) {
    for (const semilla of [1, 2, 3]) {
      const m = mini(id, [1], semilla);
      for (const p of m.preguntas) {
        assert.ok(p.opciones.length >= 2 && p.opciones.length <= 4, id);
        assert.equal(new Set(p.opciones).size, p.opciones.length, `${id}: opciones repetidas ${p.opciones}`);
        assert.ok(p.correcta >= 0 && p.correcta < p.opciones.length, id);
      }
    }
  }
  const s = mini("sumas", [1], 4);
  for (const p of s.preguntas) assert.equal(p.opciones[p.correcta], String(p.a + p.b));
  const r = mini("reloj", [1], 4);
  for (const p of r.preguntas) assert.equal(p.opciones[p.correcta], `${p.h}:${String(p.mi).padStart(2, "0")}`);
  const ms = mini("mas", [1], 4);
  for (const p of ms.preguntas) assert.equal(p.correcta, p.a > p.b ? 0 : p.b > p.a ? 1 : 2);
  const rv = mini("revueltas", [1], 4);
  for (const p of rv.preguntas) {
    assert.notEqual(p.letras, p.palabra);
    assert.equal([...p.letras].sort().join(""), [...p.palabra].sort().join(""));
  }
  const b = mini("banderas", [1], 4);
  assert.match(b.preguntas[0].nombre, /Colombia/, "la primera bandera es la nuestra");
});

test("preguntas que se leen en voz alta (refranes, adivinanzas, sonidos) mandan el texto a la voz", () => {
  for (const id of ["refranes", "adivinanzas", "sonidos"]) {
    const m = mini(id, [1]);
    const { ev } = correr(m, contexto(), 0.1);
    const p = ev.find(e => e.tipo === "pregunta");
    assert.ok(p && p.decir, `${id}: la primera pregunta se lee`);
  }
});

test("rondas: piedra le gana a tijera (3), empate 1; en verdad o mentira el primero que acierta +1", () => {
  const m = mini("ppt", [1, 2], 3);
  m.rondas[0].mac = "tijera";
  const c = contexto();
  assert.equal(entrar(m, 1, boton("piedra")).length, 1);
  entrar(m, 2, boton("tijera"));
  assert.equal(entrar(m, 1, boton("papel")).length, 0, "solo cuenta la primera elección");
  correr(m, c, 1);
  assert.equal(m.j[1].puntos, 3);
  assert.equal(m.j[2].puntos, 1);
  const v = mini("verdad", [1, 2], 3);
  const R = v.rondas[0], bien = R.v ? "v" : "m", mal = R.v ? "m" : "v";
  correr(v, c, 0.5);
  entrar(v, 2, boton(bien));
  correr(v, c, 0.3);
  entrar(v, 1, boton(bien));
  correr(v, c, 1);
  assert.equal(v.j[2].puntos, 3, "acertó primero");
  assert.equal(v.j[1].puntos, 2);
  const d = mini("dados", [1], 3);
  d.rondas[0] = { d1: 3, d2: 4 };
  entrar(d, 1, boton("siete"));
  correr(d, c, 1);
  assert.equal(d.j[1].puntos, 5, "el siete vale 5");
  assert.ok(mal);
});

test("para el reloj: más cerca de la meta = más puntos; el reloj se esconde a los 2,5 s", () => {
  const m = mini("cronometro", [1, 2]);
  const c = contexto();
  correr(m, c, F.CRONO.listo + 0.01);
  assert.equal(m.sub, "corre");
  correr(m, c, 2.6);
  assert.ok(m.escondido);
  correr(m, c, 5 - 2.6 - 0.01 + LAT);
  entrar(m, 1, boton("parar"));
  correr(m, c, 1.5);
  entrar(m, 2, boton("parar"));
  correr(m, c, 0.2);
  assert.equal(m.sub, "res");
  assert.equal(m.j[1].res.pts, 5);
  assert.ok(m.j[2].res.pts < 3);
});

test("topos: el primero que toca el hoyo correcto gana; tocar un hoyo vacío castiga un momentito", () => {
  const m = mini("topos", [1, 2]);
  const c = contexto();
  correr(m, c, 1.3);
  const t = m.topos[0];
  assert.ok(t, "asomó un topo");
  const vacio = [0, 1, 2, 3, 4, 5].find(h => h !== t.k);
  assert.equal(entrar(m, 2, boton("h" + vacio))[0].tipo, "falla");
  assert.equal(entrar(m, 2, boton("h" + t.k)).length, 0, "castigado");
  assert.equal(entrar(m, 1, boton("h" + t.k))[0].tipo, "golpeTopo");
  assert.equal(m.j[1].puntos, t.oro ? 4 : 2);
});

test("cuerda: saltar justo antes de que pase suma; no saltar corta la racha", () => {
  const m = mini("cuerda", [1, 2]);
  const c = contexto();
  const tk = m.abajos[0];
  correr(m, c, tk - 0.15 + LAT);
  entrar(m, 1, boton("saltar"));
  correr(m, c, 0.4);
  assert.equal(m.j[1].puntos, 1);
  assert.equal(m.j[2].puntos, 0);
  assert.equal(m.j[2].racha, 0);
});

test("laberinto: siempre tiene salida; llegar a la estrella da 3 y trae otro", () => {
  for (const semilla of [1, 2, 3]) {
    const m = mini("laberinto", [1], semilla);
    for (const muros of m.labs) assert.ok(F.caminoLab(muros, 0).length >= F.LAB.n * 2 - 2, "hay camino a la meta");
  }
  const m = mini("laberinto", [1], 5);
  const e = { 1: { lx: 0, ly: 0 } };
  const c = contexto(e);
  for (let k = 0; k < 400 && m.j[1].hechos === 0; k++) {
    const cam = F.caminoLab(m.labs[m.j[1].lab], m.j[1].i), d = cam[0] - m.j[1].i;
    c.entrada[1].lx = d === 1 ? 1 : d === -1 ? -1 : 0; c.entrada[1].ly = d === F.LAB.n ? 1 : d === -F.LAB.n ? -1 : 0;
    correr(m, c, 0.18);
  }
  assert.equal(m.j[1].hechos, 1);
  assert.equal(m.j[1].puntos, 3);
  assert.equal(m.j[1].i, 0);
});

test("encesta y latas: el balón va hacia donde se desliza; tumbar todas da +3 y se vuelven a armar", () => {
  const m = mini("aro", [1]);
  const c = contexto();
  correr(m, c, 1);
  const x0 = F.tiradorX(m, 1), objetivo = F.aroX(m, m.t + F.ARO.vuelo);
  entrar(m, 1, { tipo: "lanzar", dx: (objetivo - x0) / (F.ARO.yLanza - F.ARO.y), dy: -1, speed: 1.5 });
  correr(m, c, F.ARO.vuelo + 0.05);
  assert.ok(m.j[1].puntos >= 2, `encestó (${m.j[1].puntos})`);
  const l = mini("latas", [1]);
  correr(l, c, 0.5);
  let n = 0;
  while (l.latas.some(x => !x.caida) && n++ < 10) {
    const lata = l.latas.find(x => !x.caida && x.f === 0) || l.latas.find(x => !x.caida);
    l.j[1].ultimo = -9;
    entrar(l, 1, { tipo: "lanzar", dx: (lata.x - F.tiradorX(l, 1)) / (F.LATAS.yLanza - F.LATAS.y), dy: -1, speed: 1.5 });
    correr(l, c, F.LATAS.vuelo + 0.05);
  }
  assert.ok(l.latas.every(x => x.caida));
  assert.ok(l.j[1].puntos >= 9, "6 latas + 3 de premio");
  correr(l, c, F.LATAS.rearmar + 0.1);
  assert.ok(l.latas.every(x => !x.caida), "se vuelven a armar");
});
