// Pruebas de «Arena de Bombas»: extraen la lógica pura de bombas.html (entre // <logica> y // </logica>)
// y la ejecutan en un vm de Node, sin navegador. Ejecutar desde la raíz del proyecto:
//   node --test pruebas/bombas.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = readFileSync(path.join(RAIZ, "bombas.html"), "utf8");

function extraerLogica(src) {
  const ini = src.indexOf("// <logica>");
  const fin = src.indexOf("// </logica>");
  assert.ok(ini >= 0, "falta la marca // <logica>");
  assert.ok(fin > ini, "falta la marca // </logica> después de // <logica>");
  assert.equal(src.indexOf("// <logica>", ini + 1), -1, "solo debe haber un bloque de lógica");
  return src.slice(ini + "// <logica>".length, fin);
}

// Contexto vacío: sin window, document, WebSocket, performance ni AudioContext. Si la lógica los usara, fallaría aquí.
const L = vm.runInNewContext(`${extraerLogica(HTML)}\nLogica;`, {}, { filename: "bombas-logica.js" });

const A = L.AJUSTES;
const DT = 1 / 60;
const plano = x => JSON.parse(JSON.stringify(x));  // los objetos del vm tienen otros prototipos
const quieto = () => ({ lx: 0, ly: 0 });

// ---------- Ayudas ----------
// Ronda con el tablero sin cajas (solo los bloques fijos): para probar cada regla por separado
function rondaLimpia(slots = [1, 2]) {
  const r = L.crearRonda(slots, L.crearAzar(1));
  for (let i = 0; i < r.tab.c.length; i++) if (r.tab.c[i] === L.CAJA) r.tab.c[i] = L.LIBRE;
  for (const k of Object.keys(r.tab.ocultos)) delete r.tab.ocultos[k];
  return r;
}
function caja(r, x, y, poder) {
  r.tab.c[L.idx(x, y)] = L.CAJA;
  if (poder) r.tab.ocultos[L.idx(x, y)] = poder;
}
function ubicar(r, slot, x, y) { const a = r.jugadores[slot]; a.x = x; a.y = y; return a; }
function bombaAqui(r, x, y, dueno = 1, alcance = 2, t = A.mecha) {
  const b = { id: r.sigBomba++, x, y, dueno, alcance, t, pasan: [] };
  r.bombas.push(b);
  if (r.jugadores[dueno]) r.jugadores[dueno].puestas++;
  return b;
}
// Corre la ronda `seg` segundos a 60 cuadros por segundo; devuelve los eventos
function correr(r, seg, entradas, azar) {
  const ev = [];
  const n = Math.round(seg / DT);
  for (let i = 0; i < n; i++) {
    const e = typeof entradas === "function" ? entradas(r, i) : entradas;
    for (const x of L.pasoRonda(r, DT, e || {}, azar)) ev.push(x);
  }
  return ev;
}
// Solo el movimiento (como en el juego: después de cada cuadro se revisa quién sigue encima de cada bomba)
function mover(r, slot, entrada, seg) {
  const a = r.jugadores[slot];
  const n = Math.round(seg / DT);
  for (let i = 0; i < n; i++) { L.moverAnimal(r, a, entrada, DT); L.actualizarPasan(r); }
  return a;
}
const celdas = lista => Array.from(lista, c => `${c.x},${c.y}`).sort();

// Banco de pruebas del juego completo: reloj falso, celulares grabados
function banco({ semilla = 3, demo = 0 } = {}) {
  let t = 1000;
  const out = [], eventos = [];
  const juego = L.crearJuego({
    send: (slot, data) => out.push({ slot, at: t, data: plano(data) }),
    emit: (tipo, d) => eventos.push({ tipo, at: t, d: plano(d == null ? {} : d) }),
    now: () => t,
    semilla, demo,
  });
  const b = {
    juego, out, eventos, st: juego.st,
    get t() { return t; },
    // avanza el juego (y los reenvíos) `seg` segundos
    avanzar(seg, teclas) {
      const n = Math.round(seg / DT);
      for (let i = 0; i < n; i++) { t += DT * 1000; juego.actualizar(DT, teclas); juego.tick(); }
    },
    a: slot => (juego.st.ronda ? juego.st.ronda.jugadores[slot] : undefined),
    limpiar() { out.length = 0; eventos.length = 0; },
    para: slot => out.filter(o => o.slot === slot).map(o => o.data),
    ultimo(slot, ui) {
      const l = out.filter(o => o.slot === slot && o.data.ui && (!ui || o.data.ui === ui));
      return l.length ? l[l.length - 1].data : null;
    },
    ev: tipo => eventos.filter(e => e.tipo === tipo),
    boton: (slot, id) => juego.custom(slot, { kind: "button", id }),
    // deja la ronda lista para jugar (pasa la cuenta 3-2-1)
    aJugar() { b.avanzar(A.cuenta + 0.1); assert.equal(juego.st.fase, "jugando"); },
    // termina la ronda actual con este ganador (los demás se vuelven fantasmitas)
    ganaRonda(slot) {
      const r = juego.st.ronda;
      for (const a of Object.values(r.jugadores)) if (a.slot !== slot) { a.corazones = 0; a.fantasma = true; a.cayoEn = -1; }
      b.avanzar(DT * 2);
      assert.equal(juego.st.fase, "finRonda");
    },
  };
  return b;
}

// ====================================================================================
test("la lógica se carga sola, sin navegador", () => {
  for (const f of ["crearTablero", "celdasExplosion", "pasoRonda", "moverAnimal", "pensarBot", "crearJuego", "ponerBomba", "golpear"]) {
    assert.equal(typeof L[f], "function", `falta Logica.${f}`);
  }
  assert.equal(L.COLS, 15);
  assert.equal(L.FILAS, 11);
  assert.deepEqual(plano(Object.values(L.JUGADORES).map(j => j.nombre)), ["Oso", "Ardilla", "Ratón", "Burro"]);
  assert.deepEqual(plano(Object.values(L.JUGADORES).map(j => j.emoji)), ["🐻", "🐿️", "🐭", "🫏"]);
  assert.deepEqual(plano(Object.values(L.JUGADORES).map(j => j.color)), ["#3b82f6", "#ef4444", "#22c55e", "#eab308"]);
  assert.deepEqual(plano(L.ESQUINAS), { 1: [0, 0], 2: [14, 0], 3: [0, 10], 4: [14, 10] }, "cada animal en su esquina");
  assert.equal(A.mecha, 2.5);
  assert.equal(A.corazones, 3);
  assert.equal(A.ronda, 120);
});

test("tablero: bloques fijos, cajas, esquinas libres, simétrico y con poderes solo dentro de cajas", () => {
  const tipos = { bomba: 0, fuego: 0, patin: 0, escudo: 0 };
  for (let semilla = 1; semilla <= 300; semilla++) {
    const t = L.crearTablero(L.crearAzar(semilla));
    assert.equal(t.c.length, 15 * 11);
    let cajas = 0;
    for (let y = 0; y < 11; y++) {
      for (let x = 0; x < 15; x++) {
        const v = t.c[L.idx(x, y)];
        assert.equal(v === L.PARED, x % 2 === 1 && y % 2 === 1, `bloque fijo mal puesto en ${x},${y}`);
        if (L.zonaSegura(x, y)) assert.notEqual(v, L.CAJA, `la esquina debe quedar libre (${x},${y})`);
        assert.equal(v, t.c[L.idx(14 - x, y)], "simétrico izquierda-derecha");
        assert.equal(v, t.c[L.idx(x, 10 - y)], "simétrico arriba-abajo");
        if (v === L.CAJA) cajas++;
      }
    }
    assert.ok(cajas >= 36 && cajas <= 96, `cajas: ${cajas}`);
    for (const [k, tipo] of Object.entries(t.ocultos)) {
      assert.equal(t.c[Number(k)], L.CAJA, "los poderes solo se esconden en cajas");
      assert.ok(tipo in tipos, `poder desconocido ${tipo}`);
      tipos[tipo]++;
    }
    const n = Object.keys(t.ocultos).length;
    assert.ok(n >= cajas * 0.25 && n <= cajas * 0.6, `poderes: ${n} de ${cajas} cajas`);
  }
  for (const [tipo, n] of Object.entries(tipos)) assert.ok(n > 300, `salen pocos «${tipo}»: ${n}`);
  // camino libre alrededor de cada esquina: 7 casillas en anillo alrededor del primer bloque fijo
  const libres = [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2]];
  for (const [x, y] of libres) assert.ok(L.zonaSegura(x, y) && L.zonaSegura(14 - x, 10 - y));
  assert.deepEqual(plano(L.crearTablero(L.crearAzar(42))), plano(L.crearTablero(L.crearAzar(42))), "misma semilla, mismo tablero");
  assert.notDeepEqual(plano(L.crearTablero(L.crearAzar(42)).c), plano(L.crearTablero(L.crearAzar(43)).c));
});

test("explosión en cruz: el alcance cuenta y los bloques fijos la frenan", () => {
  const r = rondaLimpia();
  // en una casilla con pasillos en las 4 direcciones
  const cruz = L.celdasExplosion(r, 4, 4, 2);
  assert.deepEqual(celdas(cruz), ["2,4", "3,4", "4,2", "4,3", "4,4", "4,5", "4,6", "5,4", "6,4"].sort());
  assert.equal(cruz[0].centro, true);
  assert.equal(cruz[0].lados, 15, "el centro se une a los 4 brazos");
  assert.equal(cruz.find(c => c.x === 6).lados, 1, "la punta derecha solo se une hacia el centro");
  assert.equal(cruz.find(c => c.x === 5).lados, 3, "el medio del brazo se une a los dos lados");
  assert.equal(L.celdasExplosion(r, 4, 4, 4).length, 17, "más alcance, cruz más grande");
  // en una fila de bloques fijos solo sale hacia arriba y hacia abajo
  assert.deepEqual(celdas(L.celdasExplosion(r, 4, 3, 3)), ["4,0", "4,1", "4,2", "4,3", "4,4", "4,5", "4,6"].sort());
  // en el borde no se sale del tablero
  assert.deepEqual(celdas(L.celdasExplosion(r, 0, 0, 3)), ["0,0", "0,1", "0,2", "0,3", "1,0", "2,0", "3,0"].sort());
  // una caja recibe la explosión pero la detiene
  caja(r, 6, 4);
  const c2 = L.celdasExplosion(r, 4, 4, 5);
  assert.ok(c2.some(c => c.x === 6 && c.y === 4 && c.caja));
  assert.ok(!c2.some(c => c.x === 7 && c.y === 4), "detrás de la caja no llega");
});

test("al explotar: fuego en cruz, la caja se rompe y suelta su poder", () => {
  const r = rondaLimpia([1, 2]);
  ubicar(r, 1, 0, 0); ubicar(r, 2, 14, 10);
  caja(r, 6, 4, "fuego");
  caja(r, 4, 6);
  bombaAqui(r, 4, 4, 1, 2, 0.01);
  const ev = correr(r, DT);
  assert.equal(ev.filter(e => e.tipo === "explosion").length, 1);
  for (const k of ["4,4", "5,4", "6,4", "3,4", "2,4", "4,5", "4,6", "4,3", "4,2"]) {
    const [x, y] = k.split(",").map(Number);
    assert.ok(r.fuego[L.idx(x, y)], `debería arder ${k}`);
  }
  assert.equal(r.tab.c[L.idx(6, 4)], L.LIBRE, "la caja se rompió");
  assert.equal(r.tab.c[L.idx(4, 6)], L.LIBRE);
  assert.equal(r.poderes[L.idx(6, 4)], "fuego", "salió el poder escondido");
  assert.equal(r.poderes[L.idx(4, 6)], undefined, "esa caja estaba vacía");
  assert.equal(ev.filter(e => e.tipo === "caja").length, 2);
  assert.equal(r.jugadores[1].cajas, 2, "las cajas cuentan para quien puso la bomba");
  assert.equal(r.jugadores[1].puestas, 0, "puede volver a poner su bomba");
  correr(r, A.fuegoDura + 0.05);
  assert.equal(Object.keys(r.fuego).length, 0, "el fuego se apaga solo");
  assert.equal(r.poderes[L.idx(6, 4)], "fuego", "el fuego no quema los poderes");
});

test("las bombas encadenan otras bombas (pero no a través de una caja)", () => {
  const r = rondaLimpia([1, 2]);
  ubicar(r, 1, 0, 10); ubicar(r, 2, 14, 10);
  bombaAqui(r, 2, 4, 1, 2, 0.01);
  bombaAqui(r, 4, 4, 2, 2, 2.4);
  const lejos = bombaAqui(r, 10, 4, 2, 2, 2.4);
  const ev = correr(r, DT);
  assert.equal(ev.filter(e => e.tipo === "explosion").length, 2, "explotan las dos al mismo tiempo");
  assert.ok(r.fuego[L.idx(6, 4)], "el fuego de la segunda también sale");
  assert.ok(r.bombas.includes(lejos), "la que está lejos sigue esperando");
  // con una caja en medio no hay cadena
  const q = rondaLimpia([1, 2]);
  ubicar(q, 1, 0, 10); ubicar(q, 2, 14, 10);
  caja(q, 3, 4);
  bombaAqui(q, 2, 4, 1, 2, 0.01);
  const segunda = bombaAqui(q, 4, 4, 2, 2, 2.4);
  correr(q, DT);
  assert.ok(q.bombas.includes(segunda), "la caja protegió a la otra bomba");
  assert.equal(q.tab.c[L.idx(3, 4)], L.LIBRE);
  // y una bomba que queda en el fuego todavía encendido explota también
  correr(q, DT);
  assert.ok(q.bombas.includes(segunda), "la caja ya no está, pero el fuego no llega hasta la bomba");
});

test("poner bombas: una por casilla, con límite; quien la pone se baja y ya no puede volver a pisarla", () => {
  const r = rondaLimpia([1, 2]);
  const oso = ubicar(r, 1, 2, 0), ardilla = ubicar(r, 2, 6, 0);
  const b = L.ponerBomba(r, oso);
  assert.ok(b);
  assert.deepEqual([b.x, b.y, b.dueno, b.alcance], [2, 0, 1, A.alcanceIni]);
  assert.equal(L.ponerBomba(r, oso), null, "solo una bomba al principio");
  oso.bombasMax = 3;
  assert.equal(L.ponerBomba(r, oso), null, "no se ponen dos bombas en la misma casilla");
  mover(r, 1, { lx: 1, ly: 0 }, 0.6);
  assert.ok(oso.x >= 3.9, "se baja de su bomba sin problema");
  mover(r, 1, { lx: -1, ly: 0 }, 1);
  assert.equal(oso.x, 3, "ya no puede volver a pisarla");
  mover(r, 2, { lx: -1, ly: 0 }, 2);
  assert.equal(ardilla.x, 3, "los demás tampoco la atraviesan (entre animales no se estorban)");
  ubicar(r, 2, 0, 0);
  mover(r, 2, { lx: 1, ly: 0 }, 2);
  assert.equal(ardilla.x, 1, "desde el otro lado tampoco");
  // en una casilla con una bomba ajena encima (alguien la puso donde estaba parado): puede salir
  ubicar(r, 2, 6, 0);
  ubicar(r, 1, 6.4, 0);
  const b2 = L.ponerBomba(r, ardilla);
  assert.ok(b2 && b2.pasan.includes(1) && b2.pasan.includes(2), "los dos estaban encima");
});

test("poderes: más bombas, más alcance, patines y escudo, cada uno con su tope", () => {
  const a = L.crearAnimal(1, false);
  L.aplicarPoder(a, "bomba"); L.aplicarPoder(a, "fuego"); L.aplicarPoder(a, "patin"); L.aplicarPoder(a, "escudo");
  assert.deepEqual([a.bombasMax, a.alcance, a.patines, a.escudo], [2, 3, 1, true]);
  for (let i = 0; i < 20; i++) for (const p of ["bomba", "fuego", "patin"]) L.aplicarPoder(a, p);
  assert.deepEqual([a.bombasMax, a.alcance, a.patines], [A.maxBombas, A.maxAlcance, A.maxPatines]);
  // recogerlo: basta con pasar por encima
  const r = rondaLimpia([1, 2]);
  ubicar(r, 1, 2, 0); ubicar(r, 2, 14, 10);
  r.poderes[L.idx(4, 0)] = "bomba";
  const ev = correr(r, 1, { 1: { lx: 1, ly: 0 } });
  const rec = ev.filter(e => e.tipo === "poder");
  assert.equal(rec.length, 1);
  assert.deepEqual([rec[0].slot, rec[0].poder], [1, "bomba"]);
  assert.equal(r.jugadores[1].bombasMax, 2);
  assert.equal(r.poderes[L.idx(4, 0)], undefined, "desaparece del suelo");
});

test("los patines hacen ir más rápido", () => {
  const r = rondaLimpia([1, 2]);
  const lento = ubicar(r, 1, 0, 0);
  const rapido = ubicar(r, 2, 0, 2);
  rapido.patines = 3;
  mover(r, 1, { lx: 1, ly: 0 }, 1);
  mover(r, 2, { lx: 1, ly: 0 }, 1);
  assert.ok(Math.abs(lento.x - A.velBase) < 0.05, `sin patines: ${lento.x.toFixed(2)} casillas en 1 s`);
  assert.ok(rapido.x > lento.x * 1.4, `con 3 patines: ${rapido.x.toFixed(2)}`);
});

test("corazones: un golpe marea y quita un corazón; la misma explosión no pega dos veces", () => {
  const r = rondaLimpia([1, 2]);
  const oso = ubicar(r, 1, 2, 0);
  ubicar(r, 2, 14, 10);
  bombaAqui(r, 2, 0, 1, 2, 0.01);
  const ev = correr(r, DT, { 1: { lx: 1, ly: 0 } });
  const x0 = oso.x;
  for (const e of correr(r, 1.0, { 1: { lx: 1, ly: 0 } })) ev.push(e);
  const golpes = ev.filter(e => e.tipo === "golpe");
  assert.equal(golpes.length, 1, "una sola vez");
  assert.deepEqual([golpes[0].slot, golpes[0].por, golpes[0].corazones, golpes[0].fantasma], [1, 1, 2, false]);
  assert.equal(oso.corazones, 2);
  assert.equal(oso.x, x0, "mareado no se mueve aunque empuje");
  assert.ok(oso.mareo > 0);
  assert.equal(L.ponerBomba(r, oso), null, "mareado no pone bombas");
  correr(r, A.mareo, { 1: { lx: 1, ly: 0 } });
  assert.ok(oso.x > x0 + 0.3, "al pasar el mareo vuelve a moverse");
  assert.ok(oso.invul > 0, "y parpadea un ratico más");
});

test("escudo: aguanta un golpe sin perder corazones", () => {
  const r = rondaLimpia([1, 2]);
  const oso = ubicar(r, 1, 2, 0);
  ubicar(r, 2, 14, 10);
  oso.escudo = true;
  bombaAqui(r, 2, 0, 2, 2, 0.01);
  const ev = correr(r, 0.5);
  const g = ev.filter(e => e.tipo === "golpe");
  assert.equal(g.length, 1);
  assert.equal(g[0].escudo, true);
  assert.equal(oso.corazones, 3);
  assert.equal(oso.escudo, false, "el escudo se gasta");
  assert.equal(oso.mareo, 0, "ni siquiera se marea");
  assert.equal(r.jugadores[2].mareos, 0, "no cuenta como mareo para Ardilla");
});

test("sin corazones queda de fantasmita: ya no lo golpean, no pone bombas ni recoge poderes", () => {
  const r = rondaLimpia([1, 2, 3]);
  const oso = ubicar(r, 1, 2, 0);
  ubicar(r, 2, 14, 10); ubicar(r, 3, 0, 10);
  oso.corazones = 1;
  bombaAqui(r, 2, 0, 2, 2, 0.01);
  const ev = correr(r, 0.2);
  const g = ev.find(e => e.tipo === "golpe");
  assert.equal(g.fantasma, true);
  assert.equal(oso.fantasma, true);
  assert.equal(r.jugadores[2].mareos, 1, "cuenta para quien puso la bomba");
  assert.equal(L.ponerBomba(r, oso), null);
  r.poderes[L.idx(2, 0)] = "patin";
  bombaAqui(r, 2, 1, 3, 1, 0.01);
  const ev2 = correr(r, 0.3, { 1: { lx: 1, ly: 0 } });
  assert.equal(ev2.filter(e => e.tipo === "golpe").length, 0, "un fantasmita no recibe golpes");
  assert.equal(ev2.filter(e => e.tipo === "poder").length, 0, "ni recoge poderes");
  assert.equal(oso.x, 2, "se queda flotando donde estaba");
  assert.equal(r.terminada, false, "quedan dos jugando");
});

test("fin de ronda: gana el último con corazones; si caen juntos, empate", () => {
  const r = rondaLimpia([1, 2, 3]);
  ubicar(r, 1, 2, 0); ubicar(r, 2, 4, 0); ubicar(r, 3, 0, 10);
  r.jugadores[1].corazones = 1; r.jugadores[2].corazones = 1;
  bombaAqui(r, 3, 0, 3, 2, 0.01);
  const ev = correr(r, 0.2);
  const fin = ev.filter(e => e.tipo === "fin");
  assert.equal(fin.length, 1, "termina una sola vez");
  assert.deepEqual(plano(fin[0].ganadores), [3]);
  assert.equal(fin[0].motivo, "ultimo");
  assert.equal(r.terminada, true);
  assert.deepEqual(L.pasoRonda(r, DT, {}).length, 0, "después del final ya no pasa nada");
  // los dos últimos caen con la misma explosión: ganan los dos
  const q = rondaLimpia([1, 2, 3]);
  ubicar(q, 1, 2, 0); ubicar(q, 2, 4, 0); ubicar(q, 3, 0, 10);
  q.jugadores[3].corazones = 0; q.jugadores[3].fantasma = true;
  q.jugadores[1].corazones = 1; q.jugadores[2].corazones = 1;
  bombaAqui(q, 3, 0, 1, 2, 0.01);
  const fin2 = correr(q, 0.2).filter(e => e.tipo === "fin");
  assert.deepEqual(plano(fin2[0].ganadores), [1, 2]);
  assert.equal(fin2[0].motivo, "empate");
});

test("si se acaba el tiempo gana quien tenga más corazones (empate: ganan todos los empatados)", () => {
  const r = rondaLimpia([1, 2, 3]);
  r.jugadores[1].corazones = 2; r.jugadores[2].corazones = 3; r.jugadores[3].corazones = 1;
  r.t = A.ronda - 0.5;
  const ev = correr(r, 1);
  const fin = ev.filter(e => e.tipo === "fin");
  assert.equal(fin.length, 1);
  assert.deepEqual(plano(fin[0].ganadores), [2]);
  assert.equal(fin[0].motivo, "tiempo");
  const q = rondaLimpia([1, 2, 3]);
  q.jugadores[1].corazones = 2; q.jugadores[3].corazones = 2; q.jugadores[2].corazones = 1;
  q.t = A.ronda - 0.1;
  assert.deepEqual(plano(correr(q, 0.5).find(e => e.tipo === "fin").ganadores), [1, 3]);
  // avisos de tiempo
  const z = rondaLimpia([1, 2]);
  z.t = A.ronda - 31;
  const av = correr(z, 25).filter(e => e.tipo === "aviso").map(e => e.queda);
  assert.deepEqual(av, [30, 10]);
});

test("movimiento fluido por casillas: no atraviesa bloques, cajas ni el borde", () => {
  const r = rondaLimpia([1, 2]);
  const oso = ubicar(r, 1, 0, 0);
  mover(r, 1, { lx: 1, ly: 0 }, 0.1);
  assert.ok(oso.x > 0.3 && oso.x < 0.4, "se mueve un poquito cada cuadro (fluido)");
  assert.equal(oso.y, 0);
  mover(r, 1, { lx: -1, ly: 0 }, 1);
  assert.equal(oso.x, 0, "el borde lo detiene");
  mover(r, 1, { lx: 0, ly: -1 }, 1);
  assert.equal(oso.y, 0);
  ubicar(r, 1, 1, 0);
  mover(r, 1, { lx: 0, ly: 1 }, 1);
  assert.deepEqual([oso.x, oso.y], [1, 0], "debajo hay un bloque fijo");
  caja(r, 4, 0);
  ubicar(r, 1, 2, 0);
  mover(r, 1, { lx: 1, ly: 0 }, 2);
  assert.equal(oso.x, 3, "la caja también lo frena");
  ubicar(r, 1, 0, 0);
  mover(r, 1, { lx: 0, ly: 1 }, 10);
  assert.deepEqual([oso.x, oso.y], [0, 10], "baja por toda la columna");
  assert.equal(oso.mira, "aba");
});

test("ayuda en las esquinas: si empuja hacia un pasillo cercano, se alinea solo", () => {
  const r = rondaLimpia([1, 2]);
  // va por la fila 0 y se pasó un poquito de la columna 2: al empujar hacia abajo entra al pasillo
  const oso = ubicar(r, 1, 2.35, 0);
  mover(r, 1, { lx: 0, ly: 1 }, 0.6);
  assert.equal(oso.x, 2, "se alineó con la columna");
  assert.ok(oso.y > 1, "y bajó por el pasillo");
  // un poco antes de llegar a la columna también sirve
  ubicar(r, 1, 1.6, 0);
  mover(r, 1, { lx: 0, ly: 1 }, 0.6);
  assert.equal(oso.x, 2);
  assert.ok(oso.y > 1);
  // a mitad de una casilla entre dos bloques fijos no hay pasillo: no se mueve
  ubicar(r, 1, 1, 0);
  mover(r, 1, { lx: 0, ly: 1 }, 0.5);
  assert.deepEqual([oso.x, oso.y], [1, 0]);
  // en vertical igual: baja por la columna 0, empuja a la derecha cerca de la fila 2
  ubicar(r, 1, 0, 1.7);
  mover(r, 1, { lx: 1, ly: 0 }, 0.6);
  assert.equal(oso.y, 2);
  assert.ok(oso.x > 1);
});

test("cruceta y joystick dan lo mismo; la zona muerta ignora toques pequeños; en diagonal dobla", () => {
  const r = rondaLimpia([1, 2]);
  const a = ubicar(r, 1, 0, 0);
  mover(r, 1, { lx: 0.2, ly: -0.25 }, 1);
  assert.deepEqual([a.x, a.y], [0, 0], "dentro de la zona muerta no se mueve");
  mover(r, 1, { lx: "0.9", ly: 0.1 }, 0.5);
  const conJoystick = a.x;
  ubicar(r, 1, 0, 0);
  mover(r, 1, { lx: 1, ly: 0 }, 0.5);
  assert.equal(a.x, conJoystick, "joystick casi derecho = cruceta a la derecha");
  assert.equal(L.direccion(NaN, "hola"), null);
  assert.equal(L.direccion(5, 0).p[0], 1, "valores fuera de rango se recortan");
  // diagonal (cruceta): encima de un bloque fijo sigue a la derecha y dobla hacia abajo apenas puede,
  // y así baja en escalera sin quedarse temblando en las esquinas
  const escalera = (x, y, eje) => {
    ubicar(r, 1, x, y);
    a.eje = eje;
    let giro = null;
    for (let i = 0; i < 6 * 60; i++) {
      const antes = [a.x, a.y];
      L.moverAnimal(r, a, { lx: 1, ly: 1 }, DT);
      const d = Math.abs(a.x - antes[0]) + Math.abs(a.y - antes[1]);
      assert.ok(d > 0.05 || a.x >= 14 || a.y >= 10, `se quedó quieto en ${a.x.toFixed(2)},${a.y.toFixed(2)}`);
      if (!giro && (eje === "h" ? a.y > 0.01 + y : a.x > 0.01 + x)) giro = [a.x, a.y];
    }
    return giro;
  };
  assert.equal(escalera(1, 0, "h")[0], 2, "dobló hacia abajo en la primera columna libre");
  assert.ok(a.x >= 6 && a.y >= 6 && a.x + a.y >= 18, `bajó en escalera hasta ${a.x.toFixed(1)},${a.y.toFixed(1)}`);
  assert.equal(escalera(0, 1, "v")[1], 2, "bajando, dobló hacia la derecha en la primera fila libre");
  assert.ok(a.x >= 6 && a.y >= 6 && a.x + a.y >= 18);
});

test("bots fáciles: rompen cajas, recogen poderes y casi nunca se lastiman con sus propias bombas", () => {
  let bombas = 0, cajas = 0, propios = 0, golpes = 0, poderes = 0, fines = 0;
  for (let semilla = 1; semilla <= 8; semilla++) {
    const azar = L.crearAzar(semilla * 977);
    const r = L.crearRonda([{ slot: 1, bot: true }, { slot: 2, bot: true }, { slot: 3, bot: true }, { slot: 4, bot: true }], azar);
    let i = 0;
    while (!r.terminada && i++ < 60 * 125) {
      for (const e of L.pasoRonda(r, DT, {}, azar)) {
        if (e.tipo === "bomba") bombas++;
        else if (e.tipo === "caja") cajas++;
        else if (e.tipo === "poder") poderes++;
        else if (e.tipo === "golpe") { golpes++; if (e.por === e.slot) propios++; }
        else if (e.tipo === "fin") fines++;
      }
    }
    assert.ok(r.terminada, `la ronda ${semilla} termina (sola o por tiempo)`);
  }
  assert.equal(fines, 8);
  assert.ok(bombas >= 80, `pusieron ${bombas} bombas`);
  assert.ok(cajas >= 150, `rompieron ${cajas} cajas`);
  assert.ok(poderes >= 20, `recogieron ${poderes} poderes`);
  assert.ok(propios <= bombas * 0.1, `se lastimaron solos ${propios} veces con ${bombas} bombas`);
  assert.ok(golpes >= 3, "pero sí hay golpes entre ellos");
});

test("un bot que pone una bomba siempre tiene por dónde escapar, y escapa", () => {
  const r = rondaLimpia([1, 2]);
  const bot = ubicar(r, 1, 0, 0);
  bot.bot = true;
  ubicar(r, 2, 14, 10);
  // encerrado en su esquina con una caja al lado: debe ponerla y huir por el anillo libre
  caja(r, 3, 0); caja(r, 0, 3); caja(r, 2, 2);
  const azar = L.crearAzar(5);
  let puso = null;
  for (let i = 0; i < 60 * 8 && !puso; i++) for (const e of L.pasoRonda(r, DT, {}, azar)) if (e.tipo === "bomba") puso = e;
  assert.ok(puso, "puso una bomba para abrirse camino");
  const golpes = correr(r, 4, null, azar).filter(e => e.tipo === "golpe");
  assert.equal(golpes.length, 0, "y no se quedó al lado de su bomba");
  // sin salida (todo lleno de cajas) no pone la bomba
  const q = rondaLimpia([1, 2]);
  const b2 = ubicar(q, 1, 0, 0);
  b2.bot = true;
  ubicar(q, 2, 14, 10);
  caja(q, 1, 0); caja(q, 0, 1);
  const ev = correr(q, 6, null, L.crearAzar(9));
  assert.equal(ev.filter(e => e.tipo === "bomba").length, 0, "encerrado del todo no se arriesga");
});

test("mapa de peligro: cuenta las cadenas y lo que ya está ardiendo", () => {
  const r = rondaLimpia([1, 2]);
  bombaAqui(r, 2, 4, 1, 2, 0.5);
  bombaAqui(r, 4, 4, 2, 2, 2.0);
  r.fuego[L.idx(0, 0)] = { t: 0.3, lados: 0, centro: true, dueno: 1 };
  const T = L.mapaPeligro(r);
  assert.equal(T[L.idx(0, 0)], 0, "ya arde");
  assert.equal(T[L.idx(6, 4)], 0.5, "la segunda explota con la primera");
  assert.equal(T[L.idx(8, 4)], Infinity);
  assert.equal(T[L.idx(0, 10)], Infinity);
});

// ====================================================================================
// El juego completo: menú, rondas, partida, celulares
// ====================================================================================
test("menú: con una sola persona se ofrece jugar con bots o esperar a más", () => {
  const b = banco();
  b.juego.hello([2]);
  const m = b.ultimo(2, "buttons");
  assert.ok(m.title.includes("Ardilla"));
  assert.deepEqual(m.buttons.map(x => x.id), ["bots", "esperar"]);
  for (const x of m.buttons) assert.ok(x.id && x.label && x.emoji && /^#[0-9a-f]{6}$/i.test(x.color));
  b.boton(2, "esperar");
  const e = b.ultimo(2, "buttons");
  assert.ok(e.title.includes("Esperando"));
  assert.deepEqual(e.buttons.map(x => x.id), ["bots"]);
  b.juego.join(4);
  assert.deepEqual(b.ultimo(2, "buttons").buttons.map(x => x.id), ["jugar", "bots"], "llegó alguien: ¡a jugar!");
  assert.ok(b.ultimo(4, "buttons").title.includes("Somos 2"));
  b.juego.join(1); b.juego.join(3);
  assert.deepEqual(b.ultimo(1, "buttons").buttons.map(x => x.id), ["jugar"], "con los cuatro no hacen falta bots");
});

test("con bots: los puestos libres los juega la compu; sin bots solo juegan los conectados", () => {
  const b = banco();
  b.juego.hello([3]);
  b.avanzar(1);
  b.boton(3, "bots");
  assert.equal(b.st.fase, "cuenta");
  const js = b.st.ronda.jugadores;
  assert.deepEqual(Object.keys(js).map(Number), [1, 2, 3, 4]);
  assert.equal(js[3].bot, false);
  assert.ok(js[1].bot && js[2].bot && js[4].bot);
  assert.deepEqual([js[3].x, js[3].y], [0, 10], "el Ratón empieza en su esquina");
  const c = banco();
  c.juego.hello([1, 2]);
  c.avanzar(1);
  c.boton(1, "jugar");
  assert.deepEqual(Object.keys(c.st.ronda.jugadores).map(Number), [1, 2]);
  assert.ok(!c.st.partida.conBots);
  // START con una sola persona también empieza (con bots)
  const d = banco();
  d.juego.hello([4]);
  d.avanzar(1);
  d.juego.act(4, "start", true);
  assert.equal(d.st.fase, "cuenta");
  assert.equal(Object.keys(d.st.ronda.jugadores).length, 4);
});

test("cada celular recibe su interfaz: mando con 💣 BOMBA, mareado, fantasmita y espera", () => {
  const b = banco();
  b.juego.hello([1, 2, 3]);
  b.avanzar(1);
  b.boton(1, "jugar");
  const pad = b.ultimo(1, "pad");
  assert.ok(pad, "en la cuenta ya tiene el mando");
  assert.equal(pad.ui, "pad");
  assert.ok(pad.title.includes("Oso") && pad.title.includes("🐻"));
  assert.deepEqual(pad.buttons, [{ act: "fire", label: "BOMBA", emoji: "💣" }]);
  assert.ok(pad.buttons.length <= 3);
  b.aJugar();
  // el mismo mando no se vuelve a mandar (no se redibuja el celular)
  const antes = b.para(1).filter(d => d.ui === "pad").length;
  b.avanzar(2);
  assert.equal(b.para(1).filter(d => d.ui === "pad").length, antes);
  // golpe: vibra y muestra «mareado»
  b.limpiar();
  const r = b.st.ronda, oso = b.a(1);
  r.fuego[L.idx(oso.x, oso.y)] = { t: 0.5, lados: 0, centro: true, dueno: 2 };
  b.avanzar(DT * 2);
  const msgs = b.para(1);
  const aviso = msgs.find(d => Array.isArray(d.buzz) && !d.ui);
  assert.ok(aviso, "vibra al recibir el golpe");
  assert.ok(aviso.toast.includes("❤️❤️🤍"), "y avisa cuántos corazones le quedan");
  const mareado = b.ultimo(1, "message");
  assert.equal(mareado.emoji, "💫");
  assert.ok(mareado.sub.includes("❤️❤️🤍"));
  b.avanzar(A.mareo + 0.1);
  assert.equal(b.ultimo(1).ui, "pad", "después del mareo vuelve el mando");
  assert.deepEqual(b.ultimo(1), pad, "el mismo mando de siempre (el título no cambia en la partida)");
  // fantasmita: sin corazones solo mira
  oso.corazones = 1; oso.invul = 0;
  r.fuego[L.idx(oso.x, oso.y)] = { t: 0.5, lados: 0, centro: true, dueno: 2 };
  b.avanzar(DT * 2);
  assert.equal(b.ultimo(1).ui, "message");
  assert.equal(b.ultimo(1).emoji, "👻");
  assert.equal(b.st.fase, "jugando", "Ardilla y Ratón siguen");
  assert.equal(b.juego.uiPara(2).ui, "pad");
  assert.equal(b.ultimo(2), null, "a la Ardilla no se le redibujó nada");
  // el Ratón también cae: la Ardilla gana la ronda
  const raton = b.a(3);
  raton.corazones = 1;
  r.fuego[L.idx(raton.x, raton.y)] = { t: 0.5, lados: 0, centro: true, dueno: 2 };
  b.avanzar(DT * 2);
  assert.equal(b.st.fase, "finRonda");
  assert.equal(b.ultimo(2).emoji, "🏆");
  assert.ok(b.ultimo(2).text.includes("Ganaste"));
  assert.ok(b.ultimo(1).text.includes("Ardilla"));
  assert.ok(b.para(2).some(d => Array.isArray(d.buzz) && !d.ui), "quien gana la ronda también vibra");
});

test("con el dedo en la cruceta no se le quita el mando hasta que lo suelte (así el toque no se queda pegado)", () => {
  const b = banco();
  b.juego.hello([1, 2, 3]);
  b.avanzar(1);
  b.boton(1, "jugar");
  b.aJugar();
  const oso = b.a(1);
  b.juego.stick(1, 1, 0);  // tiene el dedo en la flecha derecha
  b.avanzar(0.2);
  b.limpiar();
  b.st.ronda.fuego[L.idx(Math.round(oso.x), Math.round(oso.y))] = { t: 0.5, lados: 0, centro: true, dueno: 2 };
  b.avanzar(DT * 2);
  assert.ok(oso.mareo > 0);
  assert.ok(b.para(1).some(d => d.toast && d.buzz), "el aviso y la vibración llegan de una vez");
  assert.equal(b.ultimo(1), null, "pero no se le cambia la pantalla mientras tiene el dedo puesto");
  b.juego.stick(1, 0, 0);  // soltó
  b.avanzar(DT * 2);
  assert.equal(b.ultimo(1).emoji, "💫", "al soltar ya ve que está mareado");
  b.juego.stick(1, 1, 0);
  assert.equal(b.st.entrada[1].lx, 0, "sin mando en pantalla, un movimiento que llegue es viejo");
  b.avanzar(A.mareo);
  assert.equal(b.ultimo(1).ui, "pad");
  // si nunca suelta (o el celular no avisa), igual se cambia después de un ratico
  b.juego.stick(1, 0, 1);
  b.juego.act(2, "fire", true);
  b.avanzar(1);
  b.juego.act(3, "select", true);
  b.avanzar(DT * 2);
  assert.equal(b.st.envio[2].ui, "pad", "Ardilla tiene BOMBA apretado: sigue viendo el mando");
  assert.equal(b.st.envio[3].ui, "buttons", "el Ratón ya ve la pausa");
  b.juego.act(2, "fire", false);
  b.avanzar(DT * 2);
  assert.equal(b.st.envio[2].ui, "buttons", "al soltar BOMBA ve la pausa");
  assert.equal(b.st.envio[1].ui, "pad", "Oso sigue con el dedo puesto");
  b.avanzar(A.esperaDedo / 1000);
  assert.equal(b.st.envio[1].ui, "buttons", "pero no se espera para siempre");
});

test("los botones del mando ponen bombas; PAUSA dice quién la pidió y START sigue", () => {
  const b = banco();
  b.juego.hello([1, 3]);
  b.avanzar(1);
  b.boton(3, "jugar");
  b.juego.act(1, "fire", true);
  assert.equal(b.st.ronda.bombas.length, 0, "en la cuenta todavía no se ponen bombas");
  b.aJugar();
  b.juego.act(1, "fire", true);
  b.juego.act(1, "fire", false);
  assert.equal(b.st.ronda.bombas.length, 1);
  assert.equal(b.ev("bomba").length, 1);
  b.avanzar(1);
  b.juego.act(3, "select", true);
  assert.equal(b.st.fase, "pausa");
  assert.equal(b.st.pausaQuien, 3);
  const p = b.ultimo(1, "buttons");
  assert.ok(p.sub.includes("Ratón"));
  assert.deepEqual(p.buttons.map(x => x.id), ["seguir", "terminar"]);
  const mecha = b.st.ronda.bombas[0].t;
  b.avanzar(3);
  assert.equal(b.st.ronda.bombas[0].t, mecha, "en pausa no corre nada");
  b.juego.act(1, "select", true);
  assert.equal(b.st.fase, "reanudar", "PAUSA otra vez = seguir, con cuenta 3-2-1");
  b.avanzar(A.cuenta + 0.1);
  assert.equal(b.st.fase, "jugando");
  b.juego.act(1, "select", true);
  assert.equal(b.st.fase, "jugando", "justo al volver, un toque viejo no vuelve a pausar");
  b.avanzar(1);
  b.juego.act(1, "select", true);
  b.juego.act(1, "select", true);
  assert.equal(b.st.fase, "pausa", "un doble toque no pausa y quita la pausa a la vez");
  b.avanzar(1);
  b.boton(1, "seguir");
  assert.equal(b.st.fase, "reanudar");
});

test("partida al mejor de 3: estrellas por ronda, empate = todos ganan, final con corona", () => {
  const b = banco();
  b.juego.hello([1, 2, 3]);
  b.avanzar(1);
  b.boton(1, "jugar");
  b.aJugar();
  b.ganaRonda(2);
  assert.deepEqual(plano(b.st.partida.victorias), { 1: 0, 2: 1, 3: 0 });
  assert.equal(b.st.partida.terminar, false);
  assert.ok(b.ultimo(2).text.includes("Ganaste"));
  assert.ok(b.ultimo(2).sub.includes("1 estrella"));
  b.avanzar(A.finRonda + 0.1);
  assert.equal(b.st.fase, "cuenta", "sigue la ronda 2 sola");
  assert.equal(b.st.partida.ronda, 2);
  assert.equal(b.a(2).corazones, 3, "cada ronda empieza con 3 corazones");
  assert.equal(b.a(2).bombasMax, 1, "y sin poderes");
  b.aJugar();
  // empate por tiempo entre Oso y Ardilla
  const r = b.st.ronda;
  r.jugadores[3].corazones = 1;
  r.jugadores[1].corazones = 2; r.jugadores[2].corazones = 2;
  r.t = r.duracion - DT / 2;
  b.avanzar(DT * 2);
  assert.equal(b.st.fase, "finRonda");
  assert.deepEqual(plano(r.ganadores), [1, 2]);
  assert.deepEqual(plano(b.st.partida.victorias), { 1: 1, 2: 2, 3: 0 });
  assert.equal(b.st.partida.terminar, true, "Ardilla ya tiene 2");
  b.avanzar(2);
  b.juego.act(1, "start", true);
  assert.equal(b.st.fase, "final", "START se salta la espera");
  assert.deepEqual(plano(b.st.partida.campeones), [2]);
  assert.equal(b.ev("final").length, 1);
  const f2 = b.ultimo(2, "buttons");
  assert.ok(f2.title.includes("Ganaste"));
  assert.deepEqual(f2.buttons.map(x => x.id), ["otra", "menu"]);
  assert.ok(b.ultimo(1, "buttons").title.includes("Ardilla"));
  b.juego.act(1, "start", true);
  assert.equal(b.st.fase, "final", "un toque apurado no reinicia");
  b.avanzar(2.1);
  b.boton(3, "otra");
  assert.equal(b.st.fase, "cuenta");
  assert.equal(b.st.partida.ronda, 1);
  assert.deepEqual(plano(b.st.partida.victorias), { 1: 0, 2: 0, 3: 0 }, "otra partida desde cero");
});

test("terminar desde la pausa: final con quien tenga más estrellas", () => {
  const b = banco();
  b.juego.hello([1, 2]);
  b.avanzar(1);
  b.boton(1, "jugar");
  b.aJugar();
  b.ganaRonda(1);
  b.avanzar(A.finRonda + 0.1);
  b.aJugar();
  b.avanzar(1);
  b.juego.act(2, "select", true);
  assert.equal(b.st.fase, "pausa");
  b.avanzar(1);
  b.boton(2, "terminar");
  assert.equal(b.st.fase, "final");
  assert.deepEqual(plano(b.st.partida.campeones), [1]);
  b.avanzar(1.1);
  b.boton(1, "menu");
  assert.equal(b.st.fase, "menu");
  assert.equal(b.st.partida, null);
});

test("entrar a mitad de partida: espera la próxima ronda; en la cuenta 3-2-1 entra de una vez", () => {
  const b = banco();
  b.juego.hello([1, 2]);
  b.avanzar(1);
  b.boton(1, "jugar");
  b.juego.join(3);
  assert.ok(b.a(3), "en la cuenta entra de una vez a su esquina");
  assert.equal(b.ultimo(3).ui, "pad");
  b.aJugar();
  b.limpiar();
  b.juego.join(4);
  assert.equal(b.a(4), undefined, "a mitad de ronda no aparece en el tablero");
  const m = b.ultimo(4);
  assert.equal(m.ui, "message");
  assert.ok(m.text.includes("próxima ronda"));
  assert.ok(b.ev("hola").some(e => e.d.slot === 4 && e.d.espera));
  b.ganaRonda(1);
  assert.equal(b.ultimo(4).text, "¡Ahora entras tú!");
  b.avanzar(A.finRonda + 0.1);
  assert.ok(b.a(4), "en la ronda siguiente ya juega");
  assert.equal(b.st.partida.victorias[4], 0);
  assert.equal(b.ultimo(4).ui, "pad");
});

test("reconectar no pierde nada: corazones, poderes, bombas y estrellas", () => {
  const b = banco();
  b.juego.hello([1, 2, 3]);
  b.avanzar(1);
  b.boton(1, "jugar");
  b.aJugar();
  b.ganaRonda(1);
  b.avanzar(A.finRonda + 0.1);
  b.aJugar();
  const oso = b.a(1);
  oso.corazones = 2; oso.alcance = 4; oso.escudo = true;
  b.juego.leave(1);
  assert.equal(oso.ausente, true);
  // mientras está desconectado queda dormido y protegido
  const r = b.st.ronda;
  r.fuego[L.idx(oso.x, oso.y)] = { t: 0.5, lados: 0, centro: true, dueno: 2 };
  b.avanzar(0.3);
  assert.equal(oso.corazones, 2, "dormido no lo golpean");
  assert.equal(oso.escudo, true);
  b.limpiar();
  b.juego.join(1);
  assert.equal(oso.ausente, false);
  assert.deepEqual([oso.corazones, oso.alcance, oso.escudo], [2, 4, true]);
  assert.equal(b.st.partida.victorias[1], 1, "conserva su estrella");
  assert.equal(b.ultimo(1).ui, "pad", "vuelve a su mando");
  assert.equal(b.ev("hola").length, 1);
});

test("un celular desconectado mucho rato deja de contar, y si nadie queda la ronda espera en pausa", () => {
  const b = banco();
  b.juego.hello([1, 2]);
  b.avanzar(1);
  b.boton(1, "jugar");
  b.aJugar();
  b.juego.leave(2);
  b.avanzar(A.ausenteMax - 1);
  assert.equal(b.st.fase, "jugando", "se le espera un rato");
  b.avanzar(1.5);
  assert.equal(b.st.fase, "finRonda", "después de 10 s gana el que sí está");
  assert.deepEqual(plano(b.st.ronda.ganadores), [1]);
  // nadie conectado: pausa
  const c = banco();
  c.juego.hello([1, 2]);
  c.avanzar(1);
  c.boton(1, "jugar");
  c.aJugar();
  c.juego.desconectado();
  c.avanzar(A.sinHumanos + 0.2);
  assert.equal(c.st.fase, "pausa");
});

test("un celular que entra en el puesto de un bot lo maneja (y conserva lo que llevaba)", () => {
  const b = banco();
  b.juego.hello([1]);
  b.avanzar(1);
  b.boton(1, "bots");
  b.aJugar();
  const burro = b.a(4);
  assert.equal(burro.bot, true);
  burro.alcance = 5;
  b.juego.join(4);
  assert.equal(burro.bot, false);
  assert.equal(burro.alcance, 5);
  assert.equal(b.ultimo(4).ui, "pad");
  assert.equal(b.ev("relevo").length, 1);
  burro.x = 14; burro.y = 10;
  b.juego.stick(4, -1, 0);
  b.avanzar(0.3);
  assert.ok(burro.x < 13.2, "ahora lo mueve el celular");
  b.juego.stick(4, 0, 0);
  const x1 = burro.x;
  b.avanzar(0.5);
  assert.equal(burro.x, x1, "y ya no se mueve solo como bot");
});

test("reenvía la interfaz ~1 s y ~3 s después de entrar (el celular puede estar cambiando de pantalla)", () => {
  const b = banco();
  b.juego.hello([2]);
  const t0 = b.t;
  b.avanzar(4);
  const envios = b.out.filter(o => o.slot === 2 && o.data.ui).map(o => o.at - t0);
  assert.equal(envios[0], 0, "al instante");
  assert.ok(envios.some(t => t >= 950 && t <= 1100), `~1 s (${envios})`);
  assert.ok(envios.some(t => t >= 2950 && t <= 3100), `~3 s (${envios})`);
  b.limpiar();
  b.juego.join(3);
  b.avanzar(3.5);
  assert.ok(b.para(3).filter(d => d.ui).length >= 3, "también al hacer join");
  b.limpiar();
  b.avanzar(11);
  assert.ok(b.para(2).some(d => d.ui), "cada 10 s se repite por si acaso");
});

test("el teclado del Mac también juega (flechas = Oso, WASD = Ardilla)", () => {
  const b = banco();
  b.juego.teclado(1);
  b.juego.teclado(2);
  assert.equal(b.juego.humanos().length, 2);
  b.avanzar(1);
  b.juego.act(0, "start", true);
  assert.equal(b.st.fase, "cuenta");
  b.aJugar();
  b.avanzar(0.5, { 1: { lx: 1, ly: 0 }, 2: { lx: 0, ly: 1 } });
  assert.ok(b.a(1).x > 1);
  assert.ok(b.a(2).y > 1);
  b.juego.act(1, "fire", true);
  assert.equal(b.st.ronda.bombas.length, 1);
  assert.equal(b.out.length, 0, "sin celulares no se manda nada");
});

test("modo demostración: solo bots, arranca solo", () => {
  const b = banco({ demo: 3 });
  b.avanzar(2);
  assert.equal(b.st.fase, "cuenta");
  assert.deepEqual(Object.keys(b.st.ronda.jugadores).map(Number), [1, 2, 3]);
  b.avanzar(30);
  assert.ok(b.ev("bomba").length > 3, "los bots juegan solos");
  assert.notEqual(b.st.fase, "pausa", "en la demostración no se pausa sin celulares");
});

test("bombas.html: protocolo, recursos locales y finales de línea LF", () => {
  assert.ok(!HTML.includes("\r"), "el archivo debe usar finales de línea LF");
  assert.ok(HTML.includes("/ws?role=game&app=bombas"), "WebSocket del juego");
  assert.ok(/t: "to_pad"/.test(HTML), "envía la interfaz a los celulares");
  assert.ok(HTML.includes("/assets/fonts/outfit-latin-wght.woff2"));
  assert.ok(!/(src|href)\s*=\s*["']https?:/i.test(HTML), "sin recursos de internet");
  assert.ok(!/url\(\s*["']?https?:/i.test(HTML), "sin recursos de internet en el CSS");
  assert.ok(!/@import/i.test(HTML));
  assert.ok(!/\bfetch\(|XMLHttpRequest|https?:\/\/(?!www\.w3\.org)/.test(HTML), "no pide nada a internet");
});
