// Pruebas de «Trío Elemental»: extraen la lógica pura de trio.html (entre // <logica> y // </logica>)
// y la ejecutan en un vm de Node, sin navegador. Ejecutar desde la raíz del proyecto:
//   node --test pruebas/trio.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = readFileSync(path.join(RAIZ, "trio.html"), "utf8");

function extraerLogica(src) {
  const ini = src.indexOf("// <logica>");
  const fin = src.indexOf("// </logica>");
  assert.ok(ini >= 0, "falta la marca // <logica>");
  assert.ok(fin > ini, "falta la marca // </logica> después de // <logica>");
  assert.equal(src.indexOf("// <logica>", ini + 1), -1, "solo debe haber un bloque de lógica");
  return src.slice(ini + "// <logica>".length, fin);
}

// Contexto vacío: sin window, document, WebSocket ni AudioContext. Si la lógica los usara, fallaría aquí.
const L = vm.runInNewContext(`${extraerLogica(HTML)}\nTrio;`, {}, { filename: "trio-logica.js" });
const { T, COLS, FILAS } = L;
const DT = 1 / 60;
const plano = x => JSON.parse(JSON.stringify(x));

// Un nivel de prueba hecho a mano: piso de abajo con los tres charcos y el barro
function fila(txt) { return ("#" + txt).padEnd(COLS - 1, ".") + "#"; }
function nivelPrueba(filas, cosas = [], extra = {}) {
  const mapa = [];
  for (let f = 0; f < FILAS; f++) {
    if (f === 0) mapa.push("#".repeat(COLS));
    else mapa.push(filas[f] != null ? filas[f] : f === FILAS - 1 ? "#".repeat(COLS) : fila(""));
  }
  return Object.assign({ nombre: "prueba", objetivo: 60, mapa, cosas, solucion: [] }, extra);
}
// por defecto: los tres empiezan en la fila 15 y las puertas quedan lejos, arriba a la derecha
const BASE = { 15: fila("213"), 3: fila(".........................AFP") };
function crear(filas, cosas, extra) {
  const def = nivelPrueba(Object.assign({}, BASE, filas), cosas, extra);
  return L.crearNivel([def], 0);
}
const quieto = () => ({ agua: { lx: 0, salto: false }, fuego: { lx: 0, salto: false }, planta: { lx: 0, salto: false } });
function correr(nv, seg, ent) {
  const ev = [];
  for (let i = 0; i < Math.round(seg / DT); i++) ev.push(...L.pasoNivel(nv, DT, typeof ent === "function" ? ent(nv, i) : ent || quieto()));
  return ev;
}
const con = (id, e) => Object.assign(quieto(), { [id]: e });
const col = p => (p.x + p.w / 2) / T;
// Pone a un personaje parado en una casilla
function poner(nv, id, c, f) {
  const p = nv.pj[id];
  p.x = c * T + (T - p.w) / 2; p.y = (f + 1) * T - p.h; p.vx = 0; p.vy = 0; p.suelo = "pared";
  p.inicio = { x: p.x, y: p.y };
}

// ---------------------------------------------------------------------------------
// Niveles
// ---------------------------------------------------------------------------------
test("la lógica no usa nada del navegador y trae 50 niveles en 5 mundos de 10", () => {
  assert.equal(L.NIVELES.length, 50);
  assert.equal(L.MUNDOS.length, 5);
  for (let m = 0; m < 5; m++) assert.equal(L.NIVELES.filter(n => n.mundo === m).length, 10, `mundo ${m + 1}`);
  // los niveles de cada mundo van seguidos (11-20 = mundo 2…)
  L.NIVELES.forEach((n, i) => assert.equal(n.mundo, Math.floor(i / 10), n.nombre));
  assert.deepEqual(plano(L.IDS), ["agua", "fuego", "planta"]);
  assert.deepEqual(plano(L.ELEMENTOS.map(e => [e.nombre, e.slot])), [["Oso", 1], ["Ardilla", 2], ["Ratón", 3]]);
});

test("cada nivel está bien armado: 17×32, tres inicios, tres puertas y gemas de los tres", () => {
  for (const def of L.NIVELES) {
    assert.equal(def.mapa.length, FILAS, def.nombre);
    for (const f of def.mapa) assert.equal(f.length, COLS, def.nombre);
    assert.ok(def.nombre && def.consejo && def.objetivo > 0, def.nombre);
    const nv = L.crearNivel(L.NIVELES, L.NIVELES.indexOf(def));
    for (const id of L.IDS) {
      assert.ok(nv.puertas[id], `${def.nombre}: puerta de ${id}`);
      assert.ok(nv.gemas.some(g => g.el === id), `${def.nombre}: gemas de ${id}`);
      // nadie empieza dentro de algo sólido
      assert.equal(L.solidos(nv, nv.pj[id], nv.pj[id]).length, 0, `${def.nombre}: ${id} empieza atrapado`);
    }
    // el borde es pared (en el piso de abajo puede haber charcos)
    assert.ok(def.mapa[0].split("").every(ch => ch === "#"), def.nombre);
    assert.ok(def.mapa[FILAS - 1].split("").every(ch => "#LWTX.<>~%".includes(ch)), def.nombre);  // «.» = abismo
    assert.ok(def.mapa.every(f => f[0] === "#" && f[COLS - 1] === "#"), def.nombre);
  }
  const nombres = L.NIVELES.map(n => n.nombre);
  assert.equal(new Set(nombres).size, nombres.length, "sin nombres repetidos");
});

test("todos los niveles se pueden pasar (con su solución), sin caídas, con todas las gemas y a tiempo", () => {
  for (let i = 0; i < L.NIVELES.length; i++) {
    const r = L.probarNivel(L.NIVELES, i);
    const n = L.NIVELES[i];
    assert.ok(r.completo, `${i + 1}. ${n.nombre}: no se completó (${r.fallo || "paso " + r.paso}) ${JSON.stringify(plano(r.pos))}`);
    assert.equal(r.caidas, 0, `${n.nombre}: caídas`);
    assert.equal(r.gemas, r.totalGemas, `${n.nombre}: gemas`);
    assert.ok(r.t <= n.objetivo, `${n.nombre}: ${r.t.toFixed(1)} s > ${n.objetivo} s`);
  }
});

test("los niveles en espejo tienen el mapa volteado y las palancas se empujan hacia la izquierda", () => {
  const espejados = L.NIVELES.filter(n => n.espejo);
  assert.ok(espejados.length >= 3);
  const def = { nombre: "x", objetivo: 9, mapa: Array.from({ length: FILAS }, () => "#..1".padEnd(COLS, ".")),
    cosas: [{ t: "palanca", c: 3, f: 5, enlace: "a" }, { t: "reja", c: 6, f: 2, an: 2, al: 3, enlace: "a" }, { t: "plataforma", c: 4, f: 8, an: 2, c2: 10, enlace: "b" }],
    solucion: [{ pj: "agua", ir: 5 }, { esperar: 1 }] };
  const m = L.espejar(def);
  assert.equal(m.mapa[0], def.mapa[0].split("").reverse().join(""));
  assert.equal(m.cosas[0].c, COLS - 1 - 3);
  assert.equal(m.cosas[0].izq, true);
  assert.equal(m.cosas[1].c, COLS - 2 - 6);      // la reja de 2 de ancho queda en las mismas casillas, volteadas
  assert.equal(m.cosas[2].c, COLS - 2 - 4);
  assert.equal(m.cosas[2].c2, COLS - 2 - 10);
  assert.equal(m.solucion[0].ir, COLS - 1 - 5);
  assert.equal(m.solucion[1].esperar, 1);
  assert.equal(L.espejar(m).espejo, false);
});

// ---------------------------------------------------------------------------------
// Motor: charcos, saltos, tablones, mecanismos
// ---------------------------------------------------------------------------------
test("cada uno aguanta SOLO su charco; el barro morado no lo aguanta nadie", () => {
  // piso con charcos: lava 5, agua 7, zarzas 9, barro 11
  const piso = "#".repeat(5) + "L#W#T#X" + "#".repeat(COLS - 12);
  for (const [ch, c, vive] of [["L", 5, "fuego"], ["W", 7, "agua"], ["T", 9, "planta"], ["X", 11, null]]) {
    for (const id of L.IDS) {
      const nv = crear({ 16: piso.slice(0, COLS - 1) + "#", 14: fila(".") });
      poner(nv, id, c, 14);
      nv.pj[id].suelo = null;
      const ev = correr(nv, 0.6);
      const ups = ev.filter(e => e.tipo === "ups" && e.el === id);
      if (id === vive) assert.equal(ups.length, 0, `${id} en ${ch}`);
      else {
        assert.equal(ups.length, 1, `${id} en ${ch} debería caer`);
        assert.equal(ups[0].charco, ch);
      }
    }
  }
});

test("después de un ¡uy! el personaje vuelve a su inicio", () => {
  const nv = crear({ 16: "#####L" + "#".repeat(COLS - 6), 14: fila(".") });
  poner(nv, "agua", 5, 15);
  const ini = { x: nv.pj.agua.inicio.x, y: nv.pj.agua.inicio.y };
  nv.pj.agua.inicio = { x: 2 * T + 7, y: 16 * T - nv.pj.agua.h };
  const ev = correr(nv, 2);
  assert.ok(ev.some(e => e.tipo === "ups" && e.el === "agua"));
  assert.ok(ev.some(e => e.tipo === "vuelve" && e.el === "agua"));
  assert.equal(nv.pj.agua.caidas, 1);
  assert.ok(Math.abs(col(nv.pj.agua) - 2.5) < 0.1, `quedó en ${col(nv.pj.agua)}`);
  assert.notDeepEqual(ini, nv.pj.agua.inicio);
});

test("el salto sube unas 2 casillas; soltar antes da un salto más bajito", () => {
  const alto = salto => {
    const nv = crear({});
    correr(nv, 0.2);
    const y0 = nv.pj.agua.y;
    let min = y0;
    for (let i = 0; i < 60; i++) { L.pasoNivel(nv, DT, con("agua", { lx: 0, salto: salto(i) })); min = Math.min(min, nv.pj.agua.y); }
    return y0 - min;
  };
  const largo = alto(() => true), corto = alto(i => i < 4);
  assert.ok(largo > 2 * T && largo < 2.6 * T, `salto largo ${largo}`);
  assert.ok(corto < largo * 0.6, `salto corto ${corto} vs ${largo}`);
});

test("se puede saltar un poquito tarde (coyote) y un poquito antes de caer (salto guardado)", () => {
  // coyote: sale caminando de un borde y salta 60 ms después
  const nv = crear({ 15: fila("213"), 16: "#".repeat(8) + ".".repeat(COLS - 9) + "#", 14: fila("") });
  poner(nv, "agua", 6, 15);
  let salto = false, cayendo = 0;
  for (let i = 0; i < 120 && !salto; i++) {
    const p = nv.pj.agua;
    if (!p.suelo) cayendo++;
    const ev = L.pasoNivel(nv, DT, con("agua", { lx: 1, salto: cayendo >= 3 && cayendo <= 6 }));
    if (ev.some(e => e.tipo === "salta")) salto = true;
  }
  assert.ok(salto, "el salto con coyote no salió");
  // salto guardado: aprieta saltar justo antes de tocar el piso
  const nv2 = crear({});
  poner(nv2, "agua", 2, 13);
  nv2.pj.agua.suelo = null;
  let salto2 = false;
  for (let i = 0; i < 90 && !salto2; i++) {
    const p = nv2.pj.agua;
    const cerca = !p.suelo && (15 + 1) * T - (p.y + p.h) < 12;
    const ev = L.pasoNivel(nv2, DT, con("agua", { lx: 0, salto: cerca }));
    if (ev.some(e => e.tipo === "salta")) salto2 = true;
  }
  assert.ok(salto2, "el salto guardado no salió");
});

test("los tablones se atraviesan saltando desde abajo y aguantan desde arriba", () => {
  const nv = crear({ 14: fila("....==="), 15: fila("213") });
  poner(nv, "agua", 5, 15);
  // por debajo se camina sin chocar
  correr(nv, 0.6, con("agua", { lx: 1, salto: false }));
  assert.ok(col(nv.pj.agua) > 7, "no pudo caminar debajo del tablón");
  // salta desde abajo: atraviesa y queda parado encima (fila 12)
  poner(nv, "agua", 6, 15);
  correr(nv, 0.9, (n, i) => con("agua", { lx: 0, salto: i < 30 }));
  assert.equal(Math.round(nv.pj.agua.y + nv.pj.agua.h), 14 * T, "debería quedar parado encima del tablón");
  assert.equal(nv.pj.agua.suelo, "tablon");
});

test("subir el borde de un charco propio no frena (escalón bajito)", () => {
  const nv = crear({ 16: "#".repeat(6) + "WW" + "#".repeat(COLS - 8) });
  poner(nv, "agua", 6, 15);
  correr(nv, 1.2, con("agua", { lx: 1, salto: false }));
  assert.ok(col(nv.pj.agua) > 9, `se quedó en el charco (${col(nv.pj.agua).toFixed(1)})`);
  assert.equal(nv.pj.agua.caidas, 0);
});

test("las gemas son solo de su dueño", () => {
  const nv = crear({ 15: fila("213.wfp") });
  correr(nv, 2.5, { agua: { lx: 1, salto: false }, fuego: { lx: 1, salto: false }, planta: { lx: 0, salto: false } });
  const tom = nv.gemas.filter(g => g.tomada).map(g => g.el).sort();
  assert.deepEqual(plano(tom), ["agua", "fuego"]);
  assert.equal(nv.pj.agua.gemas, 1);
  assert.equal(nv.pj.fuego.gemas, 1);
});

test("botón: la reja se abre solo mientras alguien está encima, y no se cierra encima de nadie", () => {
  const nv = crear({}, [{ t: "boton", c: 6, f: 15, enlace: "a" }, { t: "reja", c: 10, f: 12, an: 1, al: 4, enlace: "a" }]);
  poner(nv, "agua", 6, 15);
  correr(nv, 0.8);
  assert.ok(nv.botones[0].activo);
  assert.equal(nv.rejas[0].abre, 1);
  // el Ratón cruza la reja abierta y se queda debajo
  poner(nv, "planta", 10, 15);
  poner(nv, "agua", 4, 15);
  correr(nv, 0.8);
  assert.equal(nv.botones[0].activo, false);
  // la reja baja hasta la cabeza del Ratón y ahí se detiene
  assert.ok(nv.rejas[0].abre > 0.15, "se cerró encima del Ratón");
  assert.equal(nv.pj.planta.caidas, 0);
  assert.ok(Math.abs(col(nv.pj.planta) - 10.5) < 0.1, "la reja empujó al Ratón");
  poner(nv, "planta", 13, 15);
  correr(nv, 0.8);
  assert.equal(nv.rejas[0].abre, 0, "sin nadie encima del botón ni debajo, se cierra");
  // cerrada, no deja pasar
  poner(nv, "planta", 8, 15);
  correr(nv, 1.5, con("planta", { lx: 1, salto: false }));
  assert.ok(col(nv.pj.planta) < 10, "atravesó la reja cerrada");
});

test("caja: se empuja (más despacio) y aprieta el botón para siempre", () => {
  const nv = crear({}, [{ t: "caja", c: 6, f: 15 }, { t: "boton", c: 9, f: 15, enlace: "a" }, { t: "reja", c: 14, f: 12, an: 1, al: 4, enlace: "a" }]);
  poner(nv, "fuego", 4, 15);
  let maxVx = 0;
  correr(nv, 3, (n) => { if (n.pj.fuego.empujando) maxVx = Math.max(maxVx, Math.abs(n.pj.fuego.vx)); return con("fuego", { lx: col(n.cajas[0]) < 9.5 ? 1 : 0, salto: false }); });
  assert.ok(maxVx > 0 && maxVx <= L.FIS.empuje + 0.01, `velocidad empujando ${maxVx}`);
  poner(nv, "fuego", 3, 15);
  correr(nv, 1);
  assert.ok(nv.botones[0].activo, "la caja no aprieta el botón");
  assert.equal(nv.rejas[0].abre, 1);
});

test("palancas: se encienden caminando hacia su lado (las «izq» hacia la izquierda) y se quedan así", () => {
  const nv = crear({}, [{ t: "palanca", c: 6, f: 15, enlace: "a" }, { t: "palanca", c: 12, f: 15, enlace: "b", izq: true }]);
  poner(nv, "agua", 4, 15);
  correr(nv, 1.2, con("agua", { lx: 1, salto: false }));
  assert.equal(nv.palancas[0].estado, 1);
  assert.ok(nv.enlaces.a);
  correr(nv, 1.6, con("agua", { lx: 1, salto: false }));   // pasa por la «izq» caminando a la derecha: sigue apagada
  assert.equal(nv.palancas[1].estado, 0);
  correr(nv, 2.6, con("agua", { lx: -1, salto: false }));  // y de vuelta, hacia la izquierda: se enciende (la primera se apaga)
  assert.equal(nv.palancas[1].estado, 1);
  assert.equal(nv.palancas[0].estado, 0);
});

test("ascensor: sube con su botón, lleva al que va encima y baja cuando lo sueltan", () => {
  const nv = crear({ 10: fila("....") }, [{ t: "plataforma", c: 4, f: 14, an: 1, f2: 9, enlace: "e" }, { t: "boton", c: 9, f: 15, enlace: "e" }]);
  // el Oso se sube al ascensor (está a la altura de la fila 14: salta encima)
  poner(nv, "agua", 4, 13);
  correr(nv, 0.4);
  assert.equal(nv.pj.agua.suelo, nv.plataformas[0]);
  poner(nv, "fuego", 9, 15);
  correr(nv, 5);
  assert.equal(Math.round(nv.plataformas[0].y), 9 * T);
  assert.equal(Math.round(nv.pj.agua.y + nv.pj.agua.h), 9 * T, "el Oso no subió con el ascensor");
  poner(nv, "fuego", 12, 15);
  correr(nv, 5);
  assert.equal(Math.round(nv.plataformas[0].y), 14 * T);
});

test("el nivel se completa cuando los tres están en su puerta medio segundo; estrellas", () => {
  const nv = crear({ 15: fila("213...FAP") });
  poner(nv, "fuego", 7, 15); poner(nv, "agua", 8, 15);
  let ev = correr(nv, 1);
  assert.ok(!nv.completo, "faltaba el Ratón");
  assert.equal(ev.filter(e => e.tipo === "puerta").length, 2);
  poner(nv, "planta", 9, 15);
  ev = correr(nv, 0.4);
  assert.ok(!nv.completo, "aún no pasa medio segundo");
  ev = correr(nv, 0.3);
  assert.ok(nv.completo);
  assert.ok(ev.some(e => e.tipo === "completo"));
  // estrellas: pasar + gemas (no hay gemas = todas) + a tiempo
  assert.equal(L.estrellas(nv), 3);
  nv.t = 999;
  assert.equal(L.estrellas(nv), 2);
});

test("un personaje que cae fuera del mapa vuelve a su inicio", () => {
  const nv = crear({});
  nv.pj.agua.y = FILAS * T + 100;
  const ev = correr(nv, 0.1);
  assert.ok(ev.some(e => e.tipo === "ups" && e.charco === "vacio"));
});

// ---------------------------------------------------------------------------------
// El juego: celulares, quién maneja a quién, menú, pausa y progreso
// ---------------------------------------------------------------------------------
function nuevoJuego(opc = {}) {
  let t = 0;
  const env = [], ev = [];
  const j = L.crearJuego(Object.assign({ now: () => t, send: (s, d) => env.push([s, plano(d)]), emit: (tipo, d) => ev.push([tipo, plano(d || {})]) }, opc));
  const avanzar = seg => { for (let i = 0; i < Math.round(seg / DT); i++) { t += DT * 1000; j.actualizar(DT); } };
  const ultima = s => { for (let i = env.length - 1; i >= 0; i--) if (env[i][0] === s && env[i][1].ui) return env[i][1]; return null; };
  return { j, env, ev, avanzar, ultima, get t() { return t; } };
}

test("cada celular maneja a su animalito; el Burro toma el que esté libre", () => {
  const { j, ultima } = nuevoJuego();
  j.hello([1, 2, 3]);
  assert.deepEqual(plano(j.st.control), { agua: 1, fuego: 2, planta: 3 });
  const g = nuevoJuego();
  g.j.hello([1, 4]);
  assert.deepEqual(plano(g.j.st.control), { agua: 1, fuego: 4, planta: 0 });
  assert.equal(ultima(1).ui, "buttons");          // en el menú: elegir nivel
  assert.match(ultima(1).title, /^Nivel 1: /);
});

test("en el juego el celular es un mando con SALTAR y CAMBIAR (máx. 3 botones, acts del protocolo)", () => {
  const { j, avanzar, ultima } = nuevoJuego();
  j.hello([1, 4]);
  avanzar(1);
  j.custom(1, { kind: "button", id: "jugar" });
  assert.equal(j.st.fase, "cuenta");
  const pad = ultima(1);
  assert.equal(pad.ui, "pad");
  assert.ok(pad.buttons.length <= 3);
  assert.deepEqual(plano(pad.buttons.map(b => b.act)), ["jump", "weapon"]);
  assert.match(pad.title, /Oso/);
  assert.match(ultima(4).title, /Ardilla/);
  assert.match(ultima(4).title, /lava/);
});

test("CAMBIAR salta al personaje libre; si no hay libres, avisa", () => {
  const { j, avanzar, env } = nuevoJuego();
  j.hello([1]);
  avanzar(1);
  j.act(1, "start", true);
  avanzar(5);
  assert.equal(j.st.fase, "jugando");
  j.act(1, "weapon", true); j.act(1, "weapon", false);
  assert.deepEqual(plano(j.st.control), { agua: 0, fuego: 1, planta: 0 });
  j.act(1, "weapon", true); j.act(1, "weapon", false);
  assert.deepEqual(plano(j.st.control), { agua: 0, fuego: 0, planta: 1 });
  j.act(1, "weapon", true); j.act(1, "weapon", false);
  assert.deepEqual(plano(j.st.control), { agua: 1, fuego: 0, planta: 0 });
  const g = nuevoJuego();
  g.j.hello([1, 2, 3]);
  g.avanzar(1);
  g.j.act(1, "start", true);
  g.avanzar(5);
  g.env.length = 0;
  g.j.act(2, "weapon", true);
  assert.deepEqual(plano(g.j.st.control), { agua: 1, fuego: 2, planta: 3 });
  assert.ok(g.env.some(([s, d]) => s === 2 && /dueño/.test(d.toast || "")));
  assert.ok(env.length > 0);
});

test("el que se va suelta su personaje; un celular sin personaje puede tomar uno libre", () => {
  const { j, avanzar, ultima } = nuevoJuego();
  j.hello([1, 2, 3, 4]);
  assert.deepEqual(plano(j.st.control), { agua: 1, fuego: 2, planta: 3 });
  avanzar(1);
  j.act(1, "start", true);
  avanzar(5);
  assert.equal(ultima(4).ui, "message");           // los tres tienen dueño: el Burro mira
  j.leave(2);
  assert.equal(j.st.control.fuego, 4, "el Burro toma a la Ardilla que quedó libre");
  j.join(2);
  assert.equal(j.personajeDe(2), null);
  const ui = ultima(2);
  assert.equal(ui.ui, "message");
  j.act(4, "weapon", true); j.act(4, "weapon", false);   // no hay otro libre: sigue con la Ardilla
  assert.equal(j.st.control.fuego, 4);
  j.leave(3);
  assert.equal(j.st.control.planta, 2);
  j.leave(2);
  const tomar = ultima(4);
  assert.equal(j.st.control.planta, 0);
  j.join(5);  // el 5 no es un puesto válido para este juego
  assert.equal(j.st.conectados.has(5), false);
  assert.ok(tomar);
});

test("un celular sin personaje ve botones para tomar los libres", () => {
  const { j, avanzar, ultima } = nuevoJuego();
  j.hello([1, 2, 3, 4]);
  avanzar(1);
  j.act(1, "start", true);
  avanzar(5);
  j.act(2, "weapon", true);   // no hay libres
  j.st.control.fuego = 0;     // la Ardilla queda libre (como si su celular la hubiera soltado)
  j.st.envio[4] = null;
  j.tick();
  const ui = ultima(4);
  assert.equal(ui.ui, "buttons");
  assert.deepEqual(plano(ui.buttons.map(b => b.id)), ["tomar:fuego"]);
  j.custom(4, { kind: "button", id: "tomar:fuego" });
  assert.equal(j.st.control.fuego, 4);
  j.custom(4, { kind: "button", id: "tomar:agua" });   // ya tiene dueño: no cambia
  assert.equal(j.st.control.agua, 1);
});

test("la cruceta mueve y ▲ también salta; el botón SALTAR se puede mantener", () => {
  const { j, avanzar } = nuevoJuego();
  j.hello([1]);
  avanzar(1);
  j.act(1, "start", true);
  avanzar(L.AJUSTES.cuenta + 0.2);
  const p = () => j.st.nv.pj.agua;
  const x0 = p().x;
  j.stick(1, 1, 0);
  avanzar(0.5);
  assert.ok(p().x > x0 + 40, "no caminó");
  j.stick(1, 0, -1);
  avanzar(0.1);
  assert.ok(p().vy < 0, "▲ no saltó");
  j.stick(1, 0, 0);
  avanzar(1);
  j.act(1, "jump", true);
  avanzar(0.1);
  assert.ok(p().vy < 0, "SALTAR no saltó");
  j.act(1, "jump", false);
});

test("una cruceta vieja que llega sin el mando en pantalla no mueve a nadie", () => {
  const { j } = nuevoJuego();
  j.hello([1]);
  j.stick(1, 1, 0);   // en el menú el celular tiene botones, no cruceta
  assert.deepEqual(plano(j.st.entrada[1]), { lx: 0, ly: 0 });
});

test("menú: ◀ ▶ eligen el nivel y «¡A jugar!» lo empieza", () => {
  const { j, avanzar, ultima } = nuevoJuego();
  j.hello([2]);
  avanzar(1);
  j.custom(2, { kind: "button", id: "ant" });
  assert.equal(j.st.sel, L.NIVELES.length - 1);
  j.custom(2, { kind: "button", id: "sig" });
  j.custom(2, { kind: "button", id: "sig" });
  j.custom(2, { kind: "button", id: "sig" });
  assert.equal(j.st.sel, 2);
  assert.match(ultima(2).title, /^Nivel 3: /);
  j.custom(2, { kind: "button", id: "jugar" });
  assert.equal(j.st.fase, "cuenta");
  assert.equal(j.st.nv.idx, 2);
});

test("pausa: seguir, empezar de nuevo y volver a los niveles", () => {
  const { j, avanzar, ultima } = nuevoJuego();
  j.hello([1, 2]);
  avanzar(1);
  j.act(1, "start", true);
  avanzar(5);
  j.stick(1, 1, 0);
  avanzar(1);
  j.stick(1, 0, 0);
  j.act(2, "select", true);
  assert.equal(j.st.fase, "pausa");
  assert.deepEqual(plano(ultima(1).buttons.map(b => b.id)), ["seguir", "reiniciar", "niveles"]);
  const x = j.st.nv.pj.agua.x;
  avanzar(1);
  assert.equal(j.st.nv.pj.agua.x, x, "en pausa no se mueve");
  j.custom(1, { kind: "button", id: "seguir" });
  assert.equal(j.st.fase, "jugando");
  avanzar(1);
  j.act(1, "select", true);
  avanzar(1);
  j.custom(1, { kind: "button", id: "reiniciar" });
  assert.equal(j.st.fase, "cuenta");
  assert.ok(j.st.nv.pj.agua.x < x, "el nivel no volvió a empezar");
  avanzar(5);
  j.act(1, "select", true);
  avanzar(1);
  j.custom(2, { kind: "button", id: "niveles" });
  assert.equal(j.st.fase, "menu");
});

test("sin celulares ni teclado, se pausa sola a los 25 s", () => {
  const { j, avanzar } = nuevoJuego();
  j.hello([1]);
  avanzar(1);
  j.act(1, "start", true);
  avanzar(5);
  j.leave(1);
  avanzar(L.AJUSTES.sinHumanos + 0.5);
  assert.equal(j.st.fase, "pausa");
});

test("al pasar un nivel: estrellas, progreso guardado y «Siguiente nivel»", () => {
  let guardado = null;
  const { j, avanzar, ultima, ev } = nuevoJuego({ guardar: p => { guardado = plano(p); } });
  j.hello([1, 2, 3]);
  avanzar(1);
  j.act(1, "start", true);
  // la solución del nivel 1 maneja a los tres (como la demo)
  j.st.guion = L.crearGuion(L.NIVELES[0].solucion);
  avanzar(40);
  assert.equal(j.st.fase, "listo");
  const fin = ev.find(e => e[0] === "completo")[1];
  assert.equal(fin.e, 3);
  assert.equal(fin.gemas, fin.totalGemas);
  assert.equal(guardado[0].e, 3);
  assert.ok(guardado[0].t > 0);
  assert.deepEqual(plano(ultima(2).buttons.map(b => b.id)), ["siguiente", "repetir", "niveles"]);
  avanzar(1.2);
  j.custom(2, { kind: "button", id: "siguiente" });
  assert.equal(j.st.fase, "cuenta");
  assert.equal(j.st.nv.idx, 1);
});

test("el progreso guardado se respeta (y lo que no sirve se ignora); el menú empieza en el primero sin pasar", () => {
  const { j } = nuevoJuego({ progreso: { 0: { e: 3, t: 20 }, 1: { e: 2, t: 50 }, 7: { e: 9 }, x: 4, 400: { e: 1 }, 3: "nada" } });
  assert.equal(j.st.sel, 2);
  assert.deepEqual(plano(j.st.progreso), { 0: { e: 3, t: 20 }, 1: { e: 2, t: 50 }, 7: { e: 3, t: 0 } });
  const k = nuevoJuego({ nivel: 6 });
  assert.equal(k.j.st.sel, 6);
});

test("la demo pasa los 50 niveles seguidos sin caerse", () => {
  const { j, avanzar, ev } = nuevoJuego({ demo: true });
  const total = L.NIVELES.reduce((a, n, i) => a + L.AJUSTES.cuenta + L.probarNivel(L.NIVELES, i).t + L.AJUSTES.listoDemo + 0.5, 0);
  avanzar(total + 5);
  const completos = ev.filter(e => e[0] === "completo").map(e => e[1].idx);
  assert.deepEqual(plano(completos.slice(0, 50)), plano(L.NIVELES.map((n, i) => i)));
  assert.equal(ev.filter(e => e[0] === "ups").length, 0);
  assert.ok(j.st.fase);
});

test("las interfaces del celular respetan el protocolo (botones máx. 6, ids de texto)", () => {
  const { j, avanzar } = nuevoJuego();
  j.hello([1, 2, 3, 4]);
  const revisar = () => {
    for (const s of [1, 2, 3, 4]) {
      const ui = j.uiPara(s);
      assert.ok(["buttons", "pad", "message"].includes(ui.ui), ui.ui);
      if (ui.ui === "buttons") {
        assert.ok(ui.buttons.length >= 1 && ui.buttons.length <= 6);
        for (const b of ui.buttons) assert.equal(typeof b.id, "string");
      }
    }
  };
  revisar();
  avanzar(1);
  j.act(1, "start", true);
  revisar();
  avanzar(5);
  j.act(1, "select", true);
  revisar();
});

// ---------------------------------------------------------------------------------
// Mundos 2 a 5: mecanismos nuevos y poderes
// ---------------------------------------------------------------------------------
test("resorte: saltar parado en él es un súper salto (~5,7 casillas); al lado, salto normal", () => {
  const alto = c => {
    const nv = crear({}, [{ t: "resorte", c: 6, f: 15 }]);
    poner(nv, "agua", c, 15);
    correr(nv, 0.1);
    const y0 = nv.pj.agua.y;
    let min = y0;
    for (let i = 0; i < 80; i++) { L.pasoNivel(nv, DT, con("agua", { lx: 0, salto: i < 3 })); min = Math.min(min, nv.pj.agua.y); }
    return y0 - min;
  };
  assert.ok(alto(6) > 5 * T, `súper salto ${alto(6)}`);
  assert.ok(alto(9) < 1.5 * T, `salto corto lejos del resorte ${alto(9)}`);
});

test("botón con reloj: la reja sigue abierta unos segundos después de bajarse", () => {
  const nv = crear({}, [{ t: "boton", c: 6, f: 15, enlace: "a", tiempo: 2 }, { t: "reja", c: 12, f: 12, an: 1, al: 4, enlace: "a" }]);
  poner(nv, "agua", 6, 15);
  correr(nv, 0.6);
  poner(nv, "agua", 3, 15);
  correr(nv, 1.2);
  assert.ok(nv.botones[0].activo, "a 1,2 s de bajarse todavía cuenta");
  assert.equal(nv.rejas[0].abre, 1);
  correr(nv, 1.6);
  assert.equal(nv.botones[0].activo, false);
  assert.ok(nv.rejas[0].abre < 0.5);
});

test("plataforma «auto»: va y viene sola, espera en cada punta y lleva al que va encima", () => {
  const nv = crear({ 14: fila("") }, [{ t: "plataforma", c: 8, f: 14, an: 2, c2: 14, auto: true, pausa: 0.5 }]);
  const p = nv.plataformas[0];
  poner(nv, "agua", 8, 13);
  nv.pj.agua.x = 8 * T + 27;
  correr(nv, 0.3);
  assert.equal(nv.pj.agua.suelo, p);
  correr(nv, 0.2 + 240 / L.FIS.plataforma + 0.25);   // a mitad de la espera en la otra punta
  assert.equal(Math.round(p.x), 14 * T, "llegó al otro lado");
  assert.ok(col(nv.pj.agua) > 14, "lo llevó encima");
  correr(nv, 0.5 + 240 / L.FIS.plataforma);          // otra vez a mitad de la espera
  assert.equal(Math.round(p.x), 8 * T, "y volvió");
});

test("hielo: cuesta frenar (resbala más del doble que en piedra)", () => {
  const frenado = piso => {
    const nv = crear({ 16: "#" + piso.repeat(COLS - 2) + "#" });
    poner(nv, "agua", 4, 15);
    correr(nv, 1, con("agua", { lx: 1, salto: false }));
    const x = nv.pj.agua.x;
    correr(nv, 1.5);
    return nv.pj.agua.x - x;
  };
  const piedra = frenado("#"), hielo = frenado("~");
  assert.ok(hielo > piedra * 2 && hielo > 60, `hielo ${hielo} vs piedra ${piedra}`);
});

test("bloque que se cae: se desmorona poco después de pisarlo y vuelve a los 5 s", () => {
  const nv = crear({ 13: fila("....%") });
  poner(nv, "agua", 5, 12);
  let ev = correr(nv, 0.3);
  assert.ok(ev.some(e => e.tipo === "cruje"));
  ev = correr(nv, 0.6);
  assert.ok(ev.some(e => e.tipo === "rompe"));
  assert.ok(nv.pj.agua.y + nv.pj.agua.h > 14 * T, "se cayó al romperse");
  ev = correr(nv, L.FIS.fragilVuelve + 0.3);
  assert.ok(ev.some(e => e.tipo === "repara"));
  assert.equal(L.solidos(nv, { x: 5 * T + 5, y: 13 * T + 5, w: 10, h: 10 }).length, 1, "volvió a estar");
});

test("madera: solo la Ardilla la quema (y el fuego pasa a la madera de al lado)", () => {
  for (const id of L.IDS) {
    const nv = crear({ 15: fila("213.mmm") });
    poner(nv, id, 4, 15);
    const ev = correr(nv, 2, con(id, { lx: 1, salto: false }));
    const quemo = ev.some(e => e.tipo === "ceniza");
    assert.equal(quemo, id === "fuego", id);
    if (id === "fuego") assert.equal(L.celda(nv, 7, 15), ".", "se quemó toda la fila");
    else assert.ok(col(nv.pj[id]) < 5, `${id} pasó la madera`);
  }
});

test("semilla: el Oso la riega y salen las hojas (tablones) una por una; los demás no", () => {
  for (const id of L.IDS) {
    const nv = crear({}, [{ t: "semilla", c: 6, f: 15, hojas: [[8, 9, 13], [10, 11, 11]] }]);
    poner(nv, id, 4, 15);
    const ev = correr(nv, 1.5, con(id, { lx: 1, salto: false }));
    const hojas = ev.filter(e => e.tipo === "hoja").length;
    assert.equal(hojas, id === "agua" ? 2 : 0, id);
    if (id === "agua") { assert.equal(L.celda(nv, 8, 13), "="); assert.equal(L.celda(nv, 11, 11), "="); assert.ok(nv.hojas["8,13"]); }
  }
});

test("enredadera: el Ratón sube manteniendo SALTAR y sale arriba de un saltito; los demás no trepan", () => {
  const mapa = { 12: fila("........==="), 13: fila("") };
  const nv = crear(mapa, [{ t: "enredadera", c: 12, f: 12, al: 4 }]);
  poner(nv, "planta", 12, 15);
  correr(nv, 2.5, n => { const q = n.pj.planta; return con("planta", { lx: !q.trepando && q.y + q.h <= 12 * T + 2 && col(q) > 10.5 ? -1 : 0, salto: true }); });
  assert.equal(Math.round(nv.pj.planta.y + nv.pj.planta.h), 12 * T, "el Ratón quedó en la repisa");
  const nv2 = crear(mapa, [{ t: "enredadera", c: 12, f: 12, al: 4 }]);
  poner(nv2, "agua", 12, 15);
  correr(nv2, 2.5, () => con("agua", { lx: -1, salto: true }));
  assert.ok(nv2.pj.agua.y + nv2.pj.agua.h > 15 * T, "el Oso no trepa");
});

test("viento: sube a quien entra (solo si su botón está apretado, cuando tiene uno)", () => {
  for (const conBoton of [false, true]) {
    const nv = crear({}, [{ t: "viento", c: 8, f: 9, an: 2, al: 7, enlace: conBoton ? "v" : undefined }, { t: "boton", c: 4, f: 15, enlace: "v" }]);
    poner(nv, "agua", 8, 15);
    correr(nv, 2);
    if (!conBoton) assert.ok(nv.pj.agua.y + nv.pj.agua.h < 10 * T + 10, "lo subió hasta arriba del viento");
    else {
      assert.equal(Math.round(nv.pj.agua.y + nv.pj.agua.h), 16 * T, "sin el botón no sopla");
      poner(nv, "fuego", 4, 15);
      correr(nv, 2);
      assert.ok(nv.pj.agua.y + nv.pj.agua.h < 10 * T + 10, "con el botón apretado, sopla");
    }
  }
});

test("portal: al entrar sale por el otro y no vuelve hasta salir y entrar de nuevo", () => {
  const nv = crear({}, [{ t: "portal", c: 8, f: 15, c2: 20, f2: 15 }]);
  poner(nv, "agua", 6, 15);
  const ev = correr(nv, 0.8, con("agua", { lx: 1, salto: false }));
  assert.equal(ev.filter(e => e.tipo === "portal").length, 1);
  assert.ok(col(nv.pj.agua) > 20, `salió por el otro (${col(nv.pj.agua)})`);
  assert.equal(nv.pj.agua.viajes, 1);
  poner(nv, "agua", 20, 15);
  nv.pj.agua.portalLibre = L.FIS.portalLibre;
  assert.equal(correr(nv, 1).filter(e => e.tipo === "portal").length, 0, "quieto en el portal de salida no rebota");
});

test("altar: solo lo prende su elemento y se queda prendido", () => {
  const nv = crear({}, [{ t: "altar", c: 8, f: 15, el: "planta", enlace: "a" }, { t: "reja", c: 14, f: 12, an: 1, al: 4, enlace: "a" }]);
  poner(nv, "fuego", 8, 15); poner(nv, "agua", 8, 15);
  correr(nv, 0.5);
  assert.equal(nv.altares[0].encendido, false);
  poner(nv, "planta", 8, 15);
  const ev = correr(nv, 0.3);
  assert.ok(ev.some(e => e.tipo === "altar" && e.el === "planta"));
  poner(nv, "planta", 3, 15);
  correr(nv, 1);
  assert.equal(nv.altares[0].encendido, true);
  assert.equal(nv.rejas[0].abre, 1);
});

test("burbuja: por 8 s se puede cruzar cualquier charco; después no", () => {
  const piso = "#".repeat(6) + "LLL" + "#".repeat(COLS - 9);
  const nv = crear({ 16: piso }, [{ t: "poder", c: 4, f: 15, tipo: "burbuja" }]);
  poner(nv, "agua", 3, 15);
  const ev = correr(nv, 2, con("agua", { lx: 1, salto: false }));
  assert.ok(ev.some(e => e.tipo === "poder" && e.poder === "burbuja"));
  assert.equal(nv.pj.agua.caidas, 0, "con la burbuja no se cae en la lava");
  assert.ok(col(nv.pj.agua) > 9);
  correr(nv, L.FIS.poderDur.burbuja);
  assert.equal(nv.pj.agua.poder, null);
  poner(nv, "agua", 5, 15);
  correr(nv, 1, con("agua", { lx: 1, salto: false }));
  assert.equal(nv.pj.agua.caidas, 1, "sin burbuja, sí");
});

test("pluma: un segundo salto en el aire (solo uno hasta tocar el piso)", () => {
  const nv = crear({}, [{ t: "poder", c: 6, f: 15, tipo: "pluma" }]);
  poner(nv, "agua", 6, 15);
  correr(nv, 0.2);
  assert.equal(nv.pj.agua.poder, "pluma");
  const y0 = nv.pj.agua.y;
  let min = y0, dobles = 0;
  for (let i = 0; i < 90; i++) {
    const t = i * DT;
    const salto = t < 0.3 || (t > 0.33 && t < 0.62) || (t > 0.7 && t < 0.8);
    for (const e of L.pasoNivel(nv, DT, con("agua", { lx: 0, salto }))) if (e.tipo === "doble") dobles++;
    min = Math.min(min, nv.pj.agua.y);
  }
  assert.equal(dobles, 1);
  assert.ok(y0 - min > 3.3 * T, `con doble salto sube ${y0 - min}`);
});

test("rayo: corre 45 % más rápido mientras dura", () => {
  const nv = crear({}, [{ t: "poder", c: 3, f: 15, tipo: "rapido" }]);
  poner(nv, "agua", 3, 15);
  correr(nv, 0.1);
  const x0 = nv.pj.agua.x;
  correr(nv, 1, con("agua", { lx: 1, salto: false }));
  assert.ok(nv.pj.agua.x - x0 > L.FIS.vel * 1.3, `${nv.pj.agua.x - x0}`);
});

test("cinta: lleva lo que está encima; una caja que la cinta trae contra alguien se detiene", () => {
  const piso = "#".repeat(5) + ">>>>" + "#".repeat(COLS - 9);
  const nv = crear({ 16: piso }, [{ t: "caja", c: 20, f: 15 }]);
  poner(nv, "agua", 5, 15);
  correr(nv, 1);
  assert.ok(col(nv.pj.agua) > 7, "la cinta lo llevó");
  const nv2 = crear({ 16: piso }, [{ t: "caja", c: 5, f: 15 }]);
  poner(nv2, "agua", 9, 15);
  const x = nv2.pj.agua.x;
  correr(nv2, 2);
  assert.ok(nv2.cajas[0].x + nv2.cajas[0].w <= nv2.pj.agua.x + 0.5, "la caja no se le mete encima");
  assert.ok(nv2.cajas[0].x + nv2.cajas[0].w > nv2.pj.agua.x - 2, "la cinta la trajo hasta el Oso");
  assert.ok(Math.abs(nv2.pj.agua.x - x) < 2, "y el Oso no se movió");
});

test("abismo: caer por un hueco del piso de abajo = vuelve al inicio", () => {
  const piso = "#".repeat(8) + "...." + "#".repeat(COLS - 12);
  const nv = crear({ 16: piso });
  poner(nv, "agua", 6, 15);
  const ev = correr(nv, 2, con("agua", { lx: 1, salto: false }));
  assert.ok(ev.some(e => e.tipo === "ups" && e.charco === "vacio"));
});

test("espejo: también voltea las hojas de las semillas, los portales y los pasos de trepar y de portal", () => {
  const def = { nombre: "x", objetivo: 9, mapa: Array.from({ length: FILAS }, () => "#..1".padEnd(COLS, ".")),
    cosas: [{ t: "semilla", c: 4, f: 15, hojas: [[1, 3, 12]] }, { t: "portal", c: 1, f: 11, c2: 23, f2: 10 }, { t: "viento", c: 5, f: 10, an: 2, al: 6 }],
    solucion: [{ pj: "planta", trepar: 9 }, { pj: "agua", portal: 1 }] };
  const m = L.espejar(def);
  assert.deepEqual(plano(m.cosas[0].hojas), [[28, 30, 12]]);
  assert.equal(m.cosas[1].c, 30);
  assert.equal(m.cosas[1].c2, 8);
  assert.equal(m.cosas[2].c, COLS - 2 - 5);
  assert.equal(m.solucion[0].trepar, COLS - 1 - 9);
  assert.equal(m.solucion[1].portal, COLS - 2);
});

test("menú por mundos: ⏪ ⏩ saltan al primer nivel del mundo anterior o siguiente", () => {
  const { j, avanzar, ultima } = nuevoJuego();
  j.hello([1]);
  avanzar(1);
  const ui = ultima(1);
  assert.deepEqual(plano(ui.buttons.map(b => b.id)), ["jugar", "ant", "sig", "mundoAnt", "mundoSig"]);
  assert.match(ui.sub, /Mundo 1/);
  j.custom(1, { kind: "button", id: "mundoSig" });
  assert.equal(j.st.sel, 10);
  assert.match(ultima(1).sub, /Mundo 2: Cueva de cristal/);
  j.custom(1, { kind: "button", id: "mundoAnt" });
  j.custom(1, { kind: "button", id: "mundoAnt" });
  assert.equal(j.st.sel, 40, "del mundo 1 hacia atrás da la vuelta al 5");
});

test("cada mundo estrena algo: resortes, poderes de cada uno, volcán y poderes que se recogen", () => {
  const usa = (m, f) => L.NIVELES.filter(n => n.mundo === m).some(f);
  const cosa = t => n => n.cosas.some(k => k.t === t);
  const enMapa = re => n => n.mapa.some(f => re.test(f));
  assert.ok(usa(1, cosa("resorte")) && usa(1, n => n.cosas.some(k => k.tiempo)) && usa(1, n => n.cosas.some(k => k.auto)) && usa(1, enMapa(/~/)));
  assert.ok(usa(2, enMapa(/m/)) && usa(2, cosa("semilla")) && usa(2, cosa("enredadera")) && usa(2, cosa("altar")));
  assert.ok(usa(3, enMapa(/%/)) && usa(3, enMapa(/[<>]/)) && usa(3, cosa("viento")) && usa(3, cosa("portal")));
  for (const tipo of ["burbuja", "pluma", "rapido"]) assert.ok(usa(4, n => n.cosas.some(k => k.t === "poder" && k.tipo === tipo)), tipo);
});
