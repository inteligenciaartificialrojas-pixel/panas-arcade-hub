// Pruebas de «¡Esquiva!»: extraen la lógica pura de esquiva.html (entre // <logica> y // </logica>)
// y la ejecutan en un vm de Node, sin navegador. Ejecutar desde la raíz del proyecto:
//   node --test pruebas/esquiva.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = readFileSync(path.join(RAIZ, "esquiva.html"), "utf8");

function extraerLogica(src) {
  const ini = src.indexOf("// <logica>");
  const fin = src.indexOf("// </logica>");
  assert.ok(ini >= 0, "falta la marca // <logica>");
  assert.ok(fin > ini, "falta la marca // </logica> después de // <logica>");
  assert.equal(src.indexOf("// <logica>", ini + 1), -1, "solo debe haber un bloque de lógica");
  return src.slice(ini + "// <logica>".length, fin);
}

// Contexto vacío: sin window, document, WebSocket ni AudioContext. Si la lógica los usara, fallaría aquí.
const L = vm.runInContext(`${extraerLogica(HTML)}\nLogica;`, vm.createContext({}), { filename: "esquiva-logica.js" });

const A = L.AJUSTES;
const DT = 1 / 60;
const plano = x => JSON.parse(JSON.stringify(x));  // los objetos del vm tienen otros prototipos
const quieto = () => ({ lx: 0, ly: 0 });
const lim = v => Math.max(-1, Math.min(1, v));

function globo(extra = {}) {
  return { slot: 1, x: 683, y: 500, vx: 0, vy: 0, puntos: 0, estrellas: 0, frutas: 0, choques: 0, invul: 0, presente: true, ...extra };
}
function mover(g, entrada, segundos) {
  const n = Math.round(segundos / DT);
  for (let i = 0; i < n; i++) L.moverGlobo(g, entrada, DT);
  return g;
}
// Juega una ronda completa a 60 cuadros por segundo con un «controlador» por jugador
function jugarRonda(modo, semilla, controlador, slots = [1]) {
  const p = L.crearPartida(modo, slots, semilla);
  const eventos = [];
  for (let i = 0; i < 60 * 130 && !p.terminado; i++) {
    const entradas = {};
    for (const s of slots) entradas[s] = controlador ? controlador(p, s) : quieto();
    for (const e of L.paso(p, DT, entradas)) {
      eventos.push({
        tipo: e.tipo, slot: e.slot, puntos: e.puntos, perdidos: e.perdidos, t: p.t,
        obj: e.objeto ? { tipo: e.objeto.tipo, x0: e.objeto.x0, y: e.objeto.y } : null,
      });
    }
  }
  return { p, eventos };
}
// Un jugador atento: va hacia el premio más cercano y se aparta de los obstáculos
function piloto(p, s) {
  const g = p.globos[s];
  let lx = 0, ly = 0, mejor = null, md = Infinity;
  for (const o of p.objetos) {
    if (!L.TIPOS[o.tipo].premio || o.y < 0) continue;
    const d = Math.hypot(o.x - g.x, o.y - g.y);
    if (d < md) { md = d; mejor = o; }
  }
  if (mejor) { lx = (mejor.x - g.x) / 60; ly = (mejor.y - g.y) / 60; }
  for (const o of p.objetos) {
    if (L.TIPOS[o.tipo].premio) continue;
    const dx = g.x - o.x, dy = g.y - o.y, d = Math.hypot(dx, dy) || 1;
    if (d < 200) { lx += (dx / d) * 2; ly += (dy / d) * 2; }
  }
  return { lx: lim(lx), ly: lim(ly) };
}

// ------------------------------------------------------------------------------------
test("la lógica se carga sola, sin navegador", () => {
  for (const f of ["moverGlobo", "paso", "chocar", "recoger", "crearPartida", "uiCelular", "interpretar", "clasificacion"]) {
    assert.equal(typeof L[f], "function", `falta Logica.${f}`);
  }
  assert.equal(L.W, 1366);
  assert.equal(L.H, 768);
  assert.deepEqual(plano(Object.values(L.JUGADORES).map(j => j.nombre)), ["Oso", "Ardilla", "Ratón", "Burro"]);
  assert.deepEqual(plano(Object.values(L.JUGADORES).map(j => j.color)), ["#3b82f6", "#ef4444", "#22c55e", "#eab308"]);
});

test("zona muerta: inclinaciones pequeñas no mueven y no hay saltos", () => {
  assert.equal(L.aplicarZonaMuerta(0), 0);
  assert.equal(L.aplicarZonaMuerta(0.1), 0);
  assert.equal(L.aplicarZonaMuerta(-A.zonaMuerta), 0);
  assert.equal(L.aplicarZonaMuerta(1), 1);
  assert.equal(L.aplicarZonaMuerta(-1), -1);
  assert.equal(L.aplicarZonaMuerta(7), 1, "valores fuera de rango se recortan");
  assert.equal(L.aplicarZonaMuerta(NaN), 0);
  assert.equal(L.aplicarZonaMuerta("hola"), 0);
  assert.ok(L.aplicarZonaMuerta(A.zonaMuerta + 0.01) < 0.02, "al salir de la zona muerta empieza despacio");
  let antes = -Infinity;
  for (let v = -1; v <= 1.0001; v += 0.01) {
    const r = L.aplicarZonaMuerta(v);
    assert.ok(r >= antes - 1e-12, `debe ser creciente (falló en ${v.toFixed(2)})`);
    antes = r;
  }
});

test("los mensajes del celular se limpian", () => {
  assert.deepEqual(plano(L.normalizarStick({ lx: "0.5", ly: null })), { lx: 0.5, ly: 0 });
  assert.deepEqual(plano(L.normalizarStick({ lx: 3, ly: -9 })), { lx: 1, ly: -1 });
  assert.deepEqual(plano(L.normalizarStick(undefined)), { lx: 0, ly: 0 });
  assert.deepEqual(plano(L.normalizarStick({ lx: "abc", ly: Infinity })), { lx: 0, ly: 0 });
});

test("sin inclinar (o inclinando muy poquito) el globo se queda quieto", () => {
  const g = mover(globo(), quieto(), 3);
  assert.equal(g.x, 683);
  assert.equal(g.y, 500);
  mover(g, { lx: 0.1, ly: -0.12 }, 3);
  assert.equal(g.x, 683);
  assert.equal(g.y, 500);
});

test("inclinar a la derecha mueve a la derecha, con inercia suave", () => {
  const g = mover(globo(), { lx: 1, ly: 0 }, 0.1);
  assert.ok(g.vx > 0, "ya empezó a moverse");
  assert.ok(g.vx < A.velMax.x * 0.5, "pero no arranca de golpe");
  mover(g, { lx: 1, ly: 0 }, 1.4);
  assert.ok(g.vx > A.velMax.x * 0.97, "llega a su velocidad en un momento");
  assert.ok(g.vx <= A.velMax.x + 1e-9, "nunca pasa de la velocidad máxima");
  assert.ok(g.x > 683 + 300);
  assert.equal(g.y, 500, "no se mueve en vertical");
});

test("inclinar a la izquierda va a la izquierda; ly negativo sube y positivo baja", () => {
  assert.ok(mover(globo(), { lx: -1, ly: 0 }, 0.5).x < 683);
  assert.ok(mover(globo(), { lx: 0, ly: -1 }, 0.5).y < 500);
  assert.ok(mover(globo(), { lx: 0, ly: 1 }, 0.5).y > 500);
});

test("al soltar, el globo frena suave (no se detiene de golpe)", () => {
  const g = mover(globo({ x: 300 }), { lx: 1, ly: 0 }, 1.5);
  mover(g, quieto(), 0.1);
  assert.ok(g.vx > A.velMax.x * 0.3, "sigue deslizándose un poquito");
  mover(g, quieto(), 2);
  assert.ok(Math.abs(g.vx) < 1, "y después se queda quieto");
});

test("el globo nunca sale de la pantalla", () => {
  const g = mover(globo(), { lx: 1, ly: 1 }, 10);
  assert.equal(g.x, A.limites.der);
  assert.equal(g.y, A.limites.abajo);
  assert.equal(g.vx, 0);
  mover(g, { lx: -1, ly: -1 }, 10);
  assert.equal(g.x, A.limites.izq);
  assert.equal(g.y, A.limites.arriba);
  assert.ok(A.limites.izq > 0 && A.limites.der < L.W && A.limites.arriba > 0 && A.limites.abajo < L.H);
});

test("rozar no es chocar: el choque usa un círculo más pequeño que el dibujo", () => {
  const pajaro = { tipo: "pajaro", x: 600, y: 400 };
  const dibujo = A.radioGlobo + 28;              // tela del globo + cuerpo del pájaro
  const choque = A.radioChoque + L.TIPOS.pajaro.circulos[0][2];
  assert.ok(choque < dibujo - 10, "hay margen de perdón");
  assert.equal(L.tocaObstaculo(globo({ x: 600 + choque + 4, y: 400 }), pajaro), false, "se ven tocándose pero no cuenta");
  assert.equal(L.tocaObstaculo(globo({ x: 600 + choque - 4, y: 400 }), pajaro), true);
  assert.equal(L.tocaObstaculo(globo({ x: 600, y: 400 }), pajaro), true);
  const tormenta = { tipo: "tormenta", x: 600, y: 400 };
  assert.equal(L.tocaObstaculo(globo({ x: 600, y: 400 + 100 }), tormenta), false, "pasar por debajo de la nube no cuenta");
  assert.equal(L.tocaObstaculo(globo({ x: 640, y: 440 }), tormenta), true);
});

test("recoger es generoso: basta con pasar cerca", () => {
  const g = globo({ x: 600, y: 500 });
  const alcance = A.radioRecoger + L.TIPOS.estrella.r;
  assert.equal(L.alcanzaPremio(g, { tipo: "estrella", x: 600 + alcance - 2, y: 512 }), true);
  assert.equal(L.alcanzaPremio(g, { tipo: "estrella", x: 600 + alcance + 2, y: 512 }), false);
  assert.ok(alcance > A.radioGlobo, "se alcanza más allá de la tela");
});

test("estrellas y frutas suman puntos", () => {
  const g = globo();
  const est = { tipo: "estrella", vivo: true }, fru = { tipo: "fruta", vivo: true }, gra = { tipo: "estrellaGrande", vivo: true };
  assert.equal(L.recoger(g, est), 10);
  assert.equal(L.recoger(g, fru), 5);
  assert.equal(L.recoger(g, gra), 25);
  assert.equal(g.puntos, 40);
  assert.equal(g.estrellas, 2);
  assert.equal(g.frutas, 1);
  assert.equal(est.vivo, false, "lo recogido desaparece");
});

test("chocar quita pocos puntos, no elimina y deja 2 s parpadeando", () => {
  const g = globo({ puntos: 30, y: 500 });
  const nube = { tipo: "tormenta", x: 683, y: 450 };
  assert.equal(L.chocar(g, nube), A.penalizacion);
  assert.equal(g.puntos, 30 - A.penalizacion);
  assert.equal(g.invul, 2);
  assert.equal(g.choques, 1);
  assert.equal(g.presente, true, "sigue jugando");
  assert.ok(g.vy > 0, "empujoncito suave, lejos de la nube");
  assert.equal(L.chocar(g, nube), 0, "mientras parpadea no pierde más");
  assert.equal(g.puntos, 25);
  const p = { globos: { 1: g } };
  for (let i = 0; i < 1.9 * 60; i++) L.moverGlobos(p, DT, { 1: quieto() });
  assert.ok(g.invul > 0, "todavía parpadea a los 1,9 s");
  for (let i = 0; i < 0.2 * 60; i++) L.moverGlobos(p, DT, { 1: quieto() });
  assert.equal(g.invul, 0);
  assert.equal(L.chocar(g, nube), A.penalizacion, "después de 2 s ya puede volver a chocar");
});

test("los puntos nunca bajan de cero", () => {
  const nube = { tipo: "tormenta", x: 0, y: 0 };
  const g = globo({ puntos: 3 });
  assert.equal(L.chocar(g, nube), 3);
  assert.equal(g.puntos, 0);
  g.invul = 0;
  assert.equal(L.chocar(g, nube), 0);
  assert.equal(g.puntos, 0);
  assert.equal(g.choques, 2);
});

test("el mismo obstáculo no golpea dos veces al mismo globo", () => {
  const p = L.crearPartida("aventura", [1], 9);
  p.objetos = [];
  p.proxPremio = 999;
  p.proxObstaculo = 999;
  const g = p.globos[1];
  g.puntos = 50;
  p.objetos.push({ id: 99, tipo: "tormenta", x: g.x, x0: g.x, y: g.y, vx: 0, factor: 0, fase: 0, edad: 0, variante: 0, amp: 0, w: 0, vivo: true, golpeados: [] });
  let choques = 0;
  for (let i = 0; i < 5 * 60; i++) for (const e of L.paso(p, DT, { 1: quieto() })) if (e.tipo === "choque") choques++;
  assert.equal(choques, 1, "una nube quieta encima del globo cuenta una sola vez");
  assert.equal(g.puntos, 45);
});

test("modo Paseo: ronda de 2 minutos sin ningún obstáculo", () => {
  const { p, eventos } = jugarRonda("paseo", 123, piloto, [1, 2]);
  assert.ok(p.terminado);
  assert.equal(p.t, A.duracion);
  assert.equal(eventos.filter(e => e.tipo === "fin").length, 1, "termina una sola vez");
  const aparecen = eventos.filter(e => e.tipo === "aparece");
  assert.ok(aparecen.length > 80, "salen muchos premios");
  assert.ok(aparecen.every(e => L.TIPOS[e.obj.tipo].premio), "solo premios");
  assert.equal(eventos.filter(e => e.tipo === "choque").length, 0);
  assert.ok(p.globos[1].puntos > 0 && p.globos[2].puntos > 0);
  assert.deepEqual(L.paso(p, DT, {}).length, 0, "después del final ya no pasa nada");
});

test("modo Aventura: hay obstáculos, pero no en la lluvia de estrellas del final", () => {
  const { eventos } = jugarRonda("aventura", 7, piloto, [1]);
  const obst = eventos.filter(e => e.tipo === "aparece" && !L.TIPOS[e.obj.tipo].premio);
  assert.ok(obst.length >= 40, `obstáculos: ${obst.length}`);
  for (const tipo of ["tormenta", "cometa", "pajaro"]) assert.ok(obst.some(e => e.obj.tipo === tipo), `falta ${tipo}`);
  const inicioLluvia = A.duracion - A.lluvia;
  assert.ok(obst.every(e => e.t < inicioLluvia), "en la lluvia de estrellas no salen obstáculos");
  const lluvia = eventos.filter(e => e.tipo === "lluvia");
  assert.equal(lluvia.length, 1);
  assert.ok(Math.abs(lluvia[0].t - inicioLluvia) < 0.05);
  assert.equal(eventos.filter(e => e.tipo === "ultimos").length, 1);
  const premiosLluvia = eventos.filter(e => e.tipo === "aparece" && e.t >= inicioLluvia).length;
  const premiosAntes = eventos.filter(e => e.tipo === "aparece" && e.obj && L.TIPOS[e.obj.tipo].premio && e.t >= inicioLluvia - A.lluvia && e.t < inicioLluvia).length;
  assert.ok(premiosLluvia > premiosAntes * 1.5, "en la lluvia salen muchos más premios");
});

test("los objetos nacen arriba, fuera de la vista y dentro del ancho de la pantalla", () => {
  const { eventos } = jugarRonda("aventura", 31, null, [1, 2, 3, 4]);
  const aparecen = eventos.filter(e => e.tipo === "aparece");
  assert.ok(aparecen.length > 100);
  for (const e of aparecen) {
    const margen = L.TIPOS[e.obj.tipo].margen || 90;
    assert.ok(e.obj.y < 0, "aparece fuera de la vista");
    assert.ok(e.obj.x0 >= margen - 1e-9 && e.obj.x0 <= L.W - margen + 1e-9, `${e.obj.tipo} fuera del ancho: ${e.obj.x0}`);
  }
});

test("la velocidad sube muy poco y nunca baja", () => {
  for (const modo of ["paseo", "aventura"]) {
    const p = L.crearPartida(modo, [1], 1);
    const inicio = L.velocidadMundo(p);
    let antes = inicio;
    for (let t = 0; t <= A.duracion; t++) {
      p.t = t;
      const v = L.velocidadMundo(p);
      assert.ok(v >= antes);
      antes = v;
    }
    assert.ok(antes / inicio <= 1.35, `${modo}: sube ${(antes / inicio).toFixed(2)}×`);
    assert.ok(inicio <= 90, "empieza despacio");
  }
  const p = L.crearPartida("aventura", [1], 1);
  for (let t = 0; t <= A.duracion; t += 10) { p.t = t; assert.ok(L.intervaloObstaculo(p) >= 1.8, "nunca llueven obstáculos"); }
});

test("con más jugadores salen más premios", () => {
  const uno = L.crearPartida("aventura", [1], 1);
  const cuatro = L.crearPartida("aventura", [1, 2, 3, 4], 1);
  assert.ok(L.intervaloPremio(cuatro) < L.intervaloPremio(uno));
});

test("misma semilla, misma partida", () => {
  const a = jugarRonda("aventura", 2024, piloto, [1, 3]);
  const b = jugarRonda("aventura", 2024, piloto, [1, 3]);
  assert.deepEqual(plano(L.clasificacion(a.p)), plano(L.clasificacion(b.p)));
  assert.equal(a.eventos.length, b.eventos.length);
});

test("un jugador atento suma mucho más que uno quieto, y nadie queda eliminado", () => {
  const atento = jugarRonda("aventura", 99, piloto, [1]).p.globos[1];
  const { p, eventos } = jugarRonda("aventura", 99, null, [1]);
  const inmovil = p.globos[1];
  assert.ok(atento.puntos >= 250, `el piloto hizo ${atento.puntos}`);
  assert.ok(atento.puntos > inmovil.puntos * 2, `${atento.puntos} vs ${inmovil.puntos}`);
  assert.ok(inmovil.puntos >= 0);
  assert.equal(inmovil.presente, true);
  const choques = eventos.filter(e => e.tipo === "choque");
  assert.ok(choques.length <= A.duracion / A.invulnerable + 1);
  for (let i = 1; i < choques.length; i++) assert.ok(choques[i].t - choques[i - 1].t >= A.invulnerable - 1e-9, "2 s de respiro entre choques");
});

test("los globos no se enciman", () => {
  const p = { globos: { 1: globo({ slot: 1 }), 2: globo({ slot: 2 }), 3: globo({ slot: 3, x: 690 }) } };
  for (let i = 0; i < 60; i++) L.moverGlobos(p, DT, {});
  const gs = Object.values(p.globos);
  for (let i = 0; i < gs.length; i++) {
    for (let j = i + 1; j < gs.length; j++) {
      const d = L.distanciaGlobos(gs[i], gs[j]);
      assert.ok(d >= A.radioGlobo * 2 * 0.97, `globos ${gs[i].slot} y ${gs[j].slot} a ${d.toFixed(1)} px`);
      assert.ok(Math.hypot(gs[i].x - gs[j].x, gs[i].y - gs[j].y) >= A.radioGlobo * 2 * 0.97);
    }
  }
  // uno encima del otro: la canasta del de arriba no tapa la tela del de abajo
  const q = { globos: { 1: globo({ slot: 1, y: 400 }), 2: globo({ slot: 2, y: 420 }) } };
  for (let i = 0; i < 90; i++) L.moverGlobos(q, DT, {});
  assert.ok(Math.abs(q.globos[1].y - q.globos[2].y) >= 150, `separación vertical ${Math.abs(q.globos[1].y - q.globos[2].y).toFixed(0)} px`);
  assert.ok(q.globos[1].y < q.globos[2].y, "cada uno se queda de su lado");
});

test("un jugador que se desconecta no recoge ni choca, y al volver conserva sus puntos", () => {
  const p = L.crearPartida("paseo", [1, 2], 3);
  p.objetos = [];
  p.proxPremio = 999;
  const g2 = p.globos[2];
  g2.puntos = 40;
  L.quitarJugador(p, 2);
  assert.equal(L.globosPresentes(p).length, 1);
  const o = L.soltarPremio(p);
  o.x = o.x0 = g2.x; o.y = g2.y; o.factor = 0;
  const ev1 = L.paso(p, DT, { 1: quieto(), 2: { lx: 1, ly: 0 } });
  assert.equal(ev1.filter(e => e.tipo === "recoger").length, 0, "ausente: no recoge");
  assert.equal(g2.x, 0.4 * L.W, "ausente: no se mueve");
  L.agregarJugador(p, 2);
  const ev2 = L.paso(p, DT, { 1: quieto(), 2: quieto() });
  const rec = ev2.filter(e => e.tipo === "recoger");
  assert.equal(rec.length, 1);
  assert.equal(rec[0].slot, 2);
  assert.ok(g2.puntos > 40, "conserva lo que tenía y suma");
});

test("se puede entrar a mitad de ronda, y entra protegido", () => {
  const p = L.crearPartida("aventura", [1], 4);
  for (let i = 0; i < 30 * 60; i++) L.paso(p, DT, { 1: quieto() });
  const g = L.agregarJugador(p, 3);
  assert.ok(g);
  assert.equal(g.invul, A.invulnerable);
  assert.equal(g.puntos, 0);
  assert.ok(g.x >= A.limites.izq && g.x <= A.limites.der);
  assert.equal(L.agregarJugador(p, 9), null, "solo hay 4 jugadores");
  assert.equal(L.globosPresentes(p).length, 2);
});

test("al empezar ya hay estrellas y frutas esperando en el cielo", () => {
  const p = L.crearPartida("paseo", [1, 2], 5);
  const visibles = p.objetos.filter(o => o.y > 0 && o.y < A.limites.arriba + 100);
  assert.ok(visibles.length >= 3);
  assert.ok(visibles.every(o => L.TIPOS[o.tipo].premio));
});

test("clasificación de mayor a menor y total del equipo", () => {
  const p = L.crearPartida("paseo", [1, 2, 3], 1);
  p.globos[1].puntos = 30;
  p.globos[2].puntos = 50;
  p.globos[3].puntos = 50;
  const c = plano(L.clasificacion(p));
  assert.deepEqual(c.map(r => r.slot), [2, 3, 1], "empates: primero el jugador de menor número");
  assert.deepEqual(c.map(r => r.nombre), ["Ardilla", "Ratón", "Oso"]);
  assert.equal(c[0].emoji, "🐿️");
  assert.equal(L.totalEquipo(p), 130);
});

test("reloj de la ronda", () => {
  assert.equal(L.formatoReloj(120), "2:00");
  assert.equal(L.formatoReloj(65), "1:05");
  assert.equal(L.formatoReloj(9), "0:09");
  assert.equal(L.formatoReloj(-3), "0:00");
  const p = L.crearPartida("paseo", [1], 1);
  assert.equal(L.tiempoRestante(p), 120);
  p.t = 119.2;
  assert.equal(L.tiempoRestante(p), 1);
  p.t = 120;
  assert.equal(L.tiempoRestante(p), 0);
});

test("cada celular recibe la interfaz correcta (protocolo to_pad)", () => {
  const juego = L.uiCelular("jugando", 2, { modo: "aventura" });
  assert.equal(juego.ui, "tilt");
  assert.ok(juego.title.includes("¡A volar!"));
  assert.ok(juego.hint.length > 10);
  assert.equal(typeof juego.button, "string");
  assert.equal(L.uiCelular("reanudar", 2, { modo: "aventura" }).ui, "tilt");
  assert.ok(L.uiCelular("jugando", 1, { modo: "paseo" }).hint.includes("recoger"));
  const prep = L.uiCelular("preparar", 1);
  assert.equal(prep.ui, "tilt");
  assert.ok(prep.title && prep.hint && prep.button);
  assert.deepEqual(plano(L.uiCelular("menu", 1).buttons.map(b => b.id)), ["paseo", "aventura"]);
  assert.equal(L.uiCelular("menu", 1).ui, "buttons");
  assert.deepEqual(plano(L.uiCelular("pausa", 3).buttons.map(b => b.id)), ["seguir", "terminar"]);
  const fin = L.uiCelular("final", 2, { puntos: 35 });
  assert.equal(fin.ui, "buttons");
  assert.ok(fin.title.includes("Ardilla") && fin.title.includes("35 puntos"));
  assert.ok(L.uiCelular("final", 1, { puntos: 1 }).title.includes("1 punto"));
  assert.ok(!L.uiCelular("final", 1, { puntos: 1 }).title.includes("1 puntos"));
  assert.ok(L.uiCelular("final", 4, {}).title.includes("Otra vez"), "quien llega al final puede empezar");
  assert.ok(!/0 puntos/.test(L.uiCelular("final", 3, { puntos: 0 }).title), "con 0 puntos, un mensaje amable");
  for (const f of ["menu", "pausa", "final"]) {
    for (const b of L.uiCelular(f, 1, { puntos: 0 }).buttons) assert.ok(b.id && b.label && b.emoji && /^#[0-9a-f]{6}$/i.test(b.color));
  }
  assert.ok(L.uiCelular("final", 1, { puntos: 0 }).buttons.length <= 6);
});

test("PAUSA, START y los botones se entienden según la pantalla", () => {
  const act = (act, down = true) => ({ t: "act", act, down, slot: 1 });
  const boton = id => ({ t: "custom", slot: 1, data: { kind: "button", id } });
  assert.equal(L.interpretar("jugando", act("select")), "pausar", "PAUSA pausa");
  assert.equal(L.interpretar("jugando", act("select", false)), null, "soltar el botón no hace nada");
  assert.equal(L.interpretar("jugando", act("fire")), "pausar", "el botón «Pausa» del celular");
  assert.equal(L.interpretar("jugando", act("jump")), null);
  assert.equal(L.interpretar("pausa", act("select")), "seguir");
  assert.equal(L.interpretar("pausa", boton("seguir")), "seguir");
  assert.equal(L.interpretar("pausa", boton("terminar")), "terminar");
  assert.equal(L.interpretar("menu", act("start")), "empezar", "START elige el modo marcado");
  assert.equal(L.interpretar("menu", boton("paseo")), "paseo");
  assert.equal(L.interpretar("menu", boton("aventura")), "aventura");
  assert.equal(L.interpretar("menu", boton("hackear")), null);
  assert.equal(L.interpretar("jugando", boton("paseo")), null, "un toque viejo del menú no hace nada en el juego");
  assert.equal(L.interpretar("preparar", act("fire")), "listo");
  assert.equal(L.interpretar("preparar", act("start")), "saltar");
  assert.equal(L.interpretar("final", act("fire")), "otra");
  assert.equal(L.interpretar("final", boton("otra")), "otra");
  assert.equal(L.interpretar("final", boton("menu")), "menu");
  assert.equal(L.interpretar("reanudar", act("fire")), null, "durante la cuenta atrás no se pausa");
  assert.equal(L.interpretar("jugando", null), null);
  assert.equal(L.interpretar("jugando", { t: "stick", lx: 1 }), null);
});

test("esquiva.html: protocolo, recursos locales y finales de línea LF", () => {
  assert.ok(!HTML.includes("\r"), "el archivo debe usar finales de línea LF");
  assert.ok(HTML.includes("/ws?role=game&app=esquiva"), "WebSocket del juego");
  assert.ok(/t: "to_pad"/.test(HTML), "envía la interfaz a los celulares");
  assert.ok(HTML.includes("/assets/fonts/outfit-latin-wght.woff2"));
  assert.ok(!/(src|href)\s*=\s*["']https?:/i.test(HTML), "sin recursos de internet");
  assert.ok(!/url\(\s*["']?https?:/i.test(HTML), "sin recursos de internet en el CSS");
  assert.ok(!/@import/i.test(HTML));
});
