// Pruebas de «Carreras 4J»: extraen la lógica pura de carreras.html (entre // <logica> y // </logica>)
// y la ejecutan en un vm de Node, sin navegador. Ejecutar desde la raíz del proyecto:
//   node --test pruebas/carreras.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = readFileSync(path.join(RAIZ, "carreras.html"), "utf8");

function extraerLogica(src) {
  const ini = src.indexOf("// <logica>");
  const fin = src.indexOf("// </logica>");
  assert.ok(ini >= 0, "falta la marca // <logica>");
  assert.ok(fin > ini, "falta la marca // </logica> después de // <logica>");
  assert.equal(src.indexOf("// <logica>", ini + 1), -1, "solo debe haber un bloque de lógica");
  return src.slice(ini + "// <logica>".length, fin);
}

// Contexto vacío: sin window, document, WebSocket ni AudioContext. Si la lógica los usara, fallaría aquí.
const L = vm.runInContext(`${extraerLogica(HTML)}\nLogica;`, vm.createContext({}), { filename: "carreras-logica.js" });

const A = L.AJUSTES;
const DT = 1 / 60;
const plano = x => JSON.parse(JSON.stringify(x));  // los objetos del vm tienen otros prototipos
const LIM = A.anchoMedio - A.radioCarro;           // hasta dónde puede llegar el centro del carrito

// Carrito suelto (sin pista) para probar el manejo
function carro(extra = {}) { return { x: 500, y: 400, ang: 0, v: 0, ex: 0, ey: 0, turbo: 0, ...extra }; }
function manejar(k, e, segundos, modo = "facil", factor = 1) {
  const n = Math.round(segundos / DT);
  for (let i = 0; i < n; i++) L.conducir(k, e, DT, modo, factor);
  return k;
}
// Pone un carrito de una carrera en un punto de la pista (s = distancia desde la meta)
function colocar(k, pista, s, lat = 0, ang) {
  const p = L.puntoEn(pista, s, lat);
  const pr = L.proyectar(pista, p.x, p.y, -1);
  Object.assign(k, { x: p.x, y: p.y, ang: ang ?? Math.atan2(p.ty, p.tx), v: 0, ex: 0, ey: 0, idx: pr.i, sPista: pr.s, prog: s, lat: pr.lat });
  return k;
}
// Piloto de pruebas: apunta a un punto de la pista un poco más adelante (o más atrás, en reversa)
function piloto(c, k, reversa = false, lat = 0) {
  const p = L.puntoEn(c.pista, k.prog + (reversa ? -70 : 70), lat);
  const dx = p.x - k.x, dy = p.y - k.y, d = Math.hypot(dx, dy) || 1;
  return { lx: dx / d, ly: dy / d };
}
// Corre una carrera a 60 cuadros por segundo; «control(c)» da las entradas de las personas
function correr(c, control, maxSeg = 150) {
  const eventos = [];
  for (let i = 0; i < maxSeg * 60 && !c.terminada; i++) {
    for (const e of L.pasoCarrera(c, DT, control ? control(c) : {})) eventos.push({ ...plano(e), t: c.t });
  }
  return eventos;
}
const radioLocal = (pista, i, k = 4) => {
  const N = pista.N, a = (i - k + N) % N, c = (i + k) % N;
  const abx = pista.px[i] - pista.px[a], aby = pista.py[i] - pista.py[a], bcx = pista.px[c] - pista.px[i], bcy = pista.py[c] - pista.py[i];
  const cr = Math.abs(abx * bcy - aby * bcx);
  return cr < 1e-6 ? Infinity : Math.hypot(abx, aby) * Math.hypot(bcx, bcy) * Math.hypot(pista.px[c] - pista.px[a], pista.py[c] - pista.py[a]) / (2 * cr);
};

// Banco de pruebas del juego completo: reloj falso y celulares grabados
function banco({ demo = 0, semilla = 5 } = {}) {
  let t = 1000;
  const out = [], eventos = [];
  const j = L.crearJuego({
    enviar: (slot, data) => out.push({ slot, at: t, data: plano(data) }),
    evento: (tipo, d) => eventos.push({ tipo, d: plano(d ?? {}), at: t }),
    ahora: () => t,
    semilla, demo,
  });
  return {
    j, out, eventos,
    get t() { return t; },
    avanzar(seg, paso = DT) { const n = Math.round(seg / paso); for (let i = 0; i < n; i++) { t += paso * 1000; j.tick(paso); } },
    de: slot => out.filter(o => o.slot === slot).map(o => o.data),
    ui: (slot, tipo) => { const l = out.filter(o => o.slot === slot && o.data.ui && (!tipo || o.data.ui === tipo)); return l.length ? l[l.length - 1].data : null; },
    limpiar() { out.length = 0; eventos.length = 0; },
    act: (slot, act, down) => j.boton(slot, act, down),
    tocar(slot, act) { j.boton(slot, act, true); j.boton(slot, act, false); },
    boton: (slot, id) => j.custom(slot, { kind: "button", id }),
  };
}
const actsDe = ui => ui.buttons.map(b => b.act);

// ====================================================================================
test("la lógica se carga sola, sin navegador", () => {
  for (const f of ["conducir", "bordes", "chocarCarros", "usarTurbo", "pasoCarrera", "crearCarrera", "crearJuego", "uiCelular", "pilotoBot", "factorAyuda"]) {
    assert.equal(typeof L[f], "function", `falta Logica.${f}`);
  }
  assert.equal(L.W, 1366);
  assert.equal(L.H, 768);
  assert.deepEqual(plano(Object.values(L.JUGADORES).map(j => j.nombre)), ["Oso", "Ardilla", "Ratón", "Burro"]);
  assert.deepEqual(plano(Object.values(L.JUGADORES).map(j => j.color)), ["#3b82f6", "#ef4444", "#22c55e", "#eab308"]);
  assert.deepEqual(plano(Object.values(L.JUGADORES).map(j => j.emoji)), ["🐻", "🐿️", "🐭", "🫏"]);
  assert.equal(A.vueltas, 3);
});

test("4 pistas distintas que caben enteras en la pantalla, debajo del marcador", () => {
  assert.equal(L.PISTAS.length, 4);
  assert.equal(new Set(L.PISTAS.map(p => p.id)).size, 4);
  assert.equal(new Set(L.PISTAS.map(p => p.tema)).size, 4, "cada pista con su escenario");
  const largos = [];
  for (let i = 0; i < 4; i++) {
    const p = L.obtenerPista(i), borde = p.ancho + 8;   // asfalto + bordillo
    for (let k = 0; k < p.N; k++) {
      assert.ok(p.px[k] - borde >= 0 && p.px[k] + borde <= L.W, `${p.id}: se sale por un lado (x=${p.px[k].toFixed(0)})`);
      assert.ok(p.py[k] - borde >= L.HUD && p.py[k] + borde <= L.H, `${p.id}: se sale por arriba o abajo (y=${p.py[k].toFixed(0)})`);
    }
    assert.ok(p.L > 2400 && p.L < 4200, `${p.id}: vuelta de ${p.L.toFixed(0)} px (corta, pero no tanto)`);
    largos.push(Math.round(p.L));
  }
  assert.equal(new Set(largos).size, 4, "las pistas tienen formas distintas");
});

test("las pistas no se tocan entre tramos y no tienen curvas imposibles", () => {
  for (let i = 0; i < 4; i++) {
    const p = L.obtenerPista(i);
    const sep = L.separacionMinima(p, 260);
    assert.ok(sep >= 2 * p.ancho + 24, `${p.id}: dos tramos a solo ${sep.toFixed(0)} px (se verían pegados y habría atajo)`);
    const r = L.radioMinimo(p);
    assert.ok(r >= p.ancho * 1.15, `${p.id}: curva de radio ${r.toFixed(0)} px, más cerrada que el ancho de la pista`);
  }
});

test("la meta y los 4 cajones de salida están en una recta, dentro de la pista", () => {
  for (let i = 0; i < 4; i++) {
    const p = L.obtenerPista(i);
    for (let s = -140; s <= 30; s += 6) {
      const q = L.puntoEn(p, s, 0);
      assert.ok(radioLocal(p, q.i) > 400, `${p.id}: la salida no está en una recta (s=${s})`);
    }
    assert.equal(p.salidas.length, 4);
    for (const sal of p.salidas) {
      const pr = L.proyectar(p, sal.x, sal.y, -1);
      assert.ok(Math.abs(pr.lat) <= LIM, `${p.id}: cajón fuera de la pista`);
      assert.ok(sal.s < 0, "los cajones quedan detrás de la meta");
    }
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) {
      const d = Math.hypot(p.salidas[a].x - p.salidas[b].x, p.salidas[a].y - p.salidas[b].y);
      assert.ok(d >= 2 * A.radioCarro + 10, `${p.id}: cajones ${a} y ${b} muy juntos`);
    }
    for (const r of p.rayos) {
      const pr = L.proyectar(p, r.x, r.y, -1);
      assert.ok(Math.abs(pr.lat) <= p.ancho - 20, `${p.id}: ⚡ fuera de la pista`);
      assert.ok(r.s > 200 && r.s < p.L - 200, `${p.id}: ⚡ muy cerca de la salida`);
    }
  }
});

test("puntoEn y proyectar se entienden entre sí", () => {
  const p = L.obtenerPista(3);
  for (let s = 0; s < p.L; s += 97) {
    for (const lat of [-40, 0, 25]) {
      const q = L.puntoEn(p, s, lat);
      const pr = L.proyectar(p, q.x, q.y, -1);
      assert.ok(Math.abs(pr.lat - lat) < 1.5, `lateral ${pr.lat.toFixed(2)} vs ${lat} en s=${s}`);
      const ds = Math.abs(((pr.s - s) % p.L + p.L * 1.5) % p.L - p.L / 2);
      assert.ok(ds < 3, `s ${pr.s.toFixed(1)} vs ${s}`);
    }
  }
});

test("los mensajes del celular se limpian", () => {
  assert.deepEqual(plano(L.normalizarStick({ lx: "0.5", ly: null })), { lx: 0.5, ly: 0 });
  assert.deepEqual(plano(L.normalizarStick({ lx: 3, ly: -9 })), { lx: 1, ly: -1 });
  assert.deepEqual(plano(L.normalizarStick(undefined)), { lx: 0, ly: 0 });
  assert.deepEqual(plano(L.normalizarStick({ lx: "abc", ly: Infinity })), { lx: 0, ly: 0 });
});

// ------------------------------------------------------------------------------------ física
test("modo Fácil: el carrito gira suavemente hacia donde apunta la cruceta", () => {
  const k = carro();
  manejar(k, { lx: 0, ly: -1 }, 0.1);                 // apunta hacia arriba
  assert.ok(k.ang < -0.3 && k.ang > -0.5, `gira de a poquito (${k.ang.toFixed(2)} rad en 0,1 s)`);
  manejar(k, { lx: 0, ly: -1 }, 0.4);
  assert.ok(Math.abs(k.ang + Math.PI / 2) < 1e-9, "y termina mirando exactamente hacia arriba");
  manejar(k, { lx: 0, ly: -1 }, 1);
  assert.ok(k.y < 400 - 100 && Math.abs(k.x - 500) < 25, "y avanza hacia arriba");
  const d = carro();
  manejar(d, { lx: 1, ly: 1 }, 1);                    // diagonal de la cruceta
  assert.ok(Math.abs(d.ang - Math.PI / 4) < 1e-9, "la diagonal también vale");
  assert.ok(d.v > A.velMax * 0.95 && d.v <= A.velMax + 1e-9, "la diagonal no pasa de la velocidad máxima");
});

test("modo Fácil: acelera solo mientras se empuja y, al soltar, frena despacio", () => {
  const k = manejar(carro(), { lx: 1, ly: 0 }, 0.2);
  assert.ok(k.v > 0 && k.v < A.velMax * 0.4, "arranca sin brusquedad");
  manejar(k, { lx: 1, ly: 0 }, 1.5);
  assert.ok(Math.abs(k.v - A.velMax) < 1e-6, "llega a su velocidad");
  manejar(k, { lx: 0, ly: 0 }, 0.5);
  assert.ok(k.v > A.velMax - A.frenoSuelto * 0.5 - 1 && k.v < A.velMax, "al soltar sigue rodando y frena de a poco");
  manejar(k, { lx: 0, ly: 0 }, 3);
  assert.equal(k.v, 0, "y se detiene");
  const x = k.x;
  manejar(k, { lx: 0.2, ly: 0.1 }, 1);
  assert.equal(k.x, x, "empujoncitos muy pequeños (zona muerta) no mueven el carrito");
  const medio = manejar(carro(), { lx: 0.5, ly: 0 }, 3);
  assert.ok(medio.v > 40 && medio.v < A.velMax * 0.6, `empujar a medias = ir más despacio (${medio.v.toFixed(0)} px/s)`);
});

test("modo Fácil: apuntar hacia atrás da la vuelta en U y frena mientras gira", () => {
  const k = manejar(carro(), { lx: 1, ly: 0 }, 1.5);
  const antes = k.v;
  manejar(k, { lx: -1, ly: 0 }, 0.3);
  assert.ok(Math.abs(k.ang) > 1 && Math.abs(k.ang) < Math.PI, "está girando");
  assert.ok(k.v < antes, "dando la vuelta va más despacio");
  manejar(k, { lx: -1, ly: 0 }, 2);
  assert.ok(Math.abs(Math.abs(k.ang) - Math.PI) < 1e-6, "termina mirando hacia el otro lado");
  assert.ok(k.v > A.velMax * 0.95);
});

test("modo Clásico: izquierda/derecha giran y el botón acelera", () => {
  const k = carro();
  manejar(k, { lx: 0, ly: 0 }, 1, "clasico");
  assert.equal(k.v, 0, "sin acelerar no se mueve");
  manejar(k, { lx: 1, ly: 0 }, 0.5, "clasico");
  assert.ok(Math.abs(k.ang - A.giroClasico * 0.5) < 1e-6, "derecha gira (también quieto)");
  assert.equal(k.v, 0);
  manejar(k, { lx: -1, ly: 0 }, 0.5, "clasico");
  assert.ok(Math.abs(k.ang) < 1e-6, "izquierda gira al otro lado");
  manejar(k, { lx: 0, ly: 0, acel: true }, 1.2, "clasico");
  assert.ok(k.v > A.velMax * 0.95, "el botón ACELERAR acelera");
  assert.ok(k.x > 600 && Math.abs(k.y - 400) < 1e-6, "hacia donde mira");
  const b = manejar(carro(), { lx: 0, ly: -1 }, 1, "clasico");
  assert.ok(b.v > A.velMax * 0.9, "cruceta arriba también acelera");
  const suelto = manejar(carro({ v: A.velMax }), { lx: 0, ly: 0 }, 0.5, "clasico");
  const frenado = manejar(carro({ v: A.velMax }), { lx: 0, ly: 1 }, 0.5, "clasico");
  assert.ok(frenado.v < suelto.v - 100, "cruceta abajo frena más rápido que soltar");
  assert.ok(suelto.v > A.velMax * 0.6, "soltar frena despacio");
});

test("bordes: frenan, empujan de vuelta y nunca eliminan", () => {
  const p = L.obtenerPista(3);                        // ciudad: recta de arriba (va hacia la derecha)
  const k = L.crearCarro(p, 1, 0, false);
  colocar(k, p, 200, 0);
  const afuera = -1;                                   // hacia arriba = afuera (lat negativo)
  k.ang = Math.atan2(p.ny[k.idx] * afuera, p.nx[k.idx] * afuera);
  k.v = A.velMax;
  let golpes = 0, maxLat = 0, vMin = Infinity;
  for (let i = 0; i < 60; i++) {
    L.conducir(k, { lx: Math.cos(k.ang), ly: Math.sin(k.ang) }, DT, "facil");
    const { impacto } = L.bordes(k, p);
    if (impacto > 0) golpes++;
    maxLat = Math.max(maxLat, Math.abs(k.lat));
    vMin = Math.min(vMin, k.v);
  }
  assert.ok(golpes >= 1, "chocó con el borde");
  assert.ok(maxLat <= LIM + 1e-6, `nunca se sale de la pista (|lat| máx ${maxLat.toFixed(2)})`);
  assert.ok(vMin < 0, "de frente rebota un poquito hacia atrás");
  assert.ok(vMin > -A.velMax * 0.5, "pero el rebote es suave");
  // un golpe aislado: la velocidad hacia el borde se invierte, más suave
  const g = L.crearCarro(p, 1, 0, false);
  colocar(g, p, 300, -(LIM + 5));
  g.ang = Math.atan2(p.ty[g.idx], p.tx[g.idx]) - 0.5;   // en diagonal hacia el borde de arriba
  g.v = A.velMax;
  const vx0 = Math.cos(g.ang) * g.v, vy0 = Math.sin(g.ang) * g.v;
  const nx = -p.nx[g.idx], ny = -p.ny[g.idx];           // hacia afuera
  const vn0 = vx0 * nx + vy0 * ny;
  const { impacto } = L.bordes(g, p);
  assert.ok(impacto > 0);
  assert.ok(Math.abs(Math.abs(g.lat) - LIM) < 1e-6, "vuelve justo al borde");
  const vx1 = Math.cos(g.ang) * g.v + g.ex, vy1 = Math.sin(g.ang) * g.v + g.ey;
  const vn1 = vx1 * nx + vy1 * ny;
  assert.ok(vn1 < 0, "rebota hacia la pista");
  assert.ok(Math.abs(vn1) <= vn0 * 0.5, `suave: vuelve a ${Math.abs(vn1).toFixed(0)} px/s de los ${vn0.toFixed(0)} con que llegó`);
  assert.ok(Math.hypot(vx1, vy1) < Math.hypot(vx0, vy0), "y frena");
  assert.ok(g.presente && !g.llego, "sigue en carrera");
});

test("raspar el borde frena: chocando contra la pared se avanza menos que por el centro", () => {
  const c1 = L.crearCarrera(0, [{ slot: 1, bot: false }], { semilla: 1 });
  const c2 = L.crearCarrera(0, [{ slot: 1, bot: false }], { semilla: 1 });
  const k1 = c1.carros[1], k2 = c2.carros[1];
  for (let i = 0; i < 6 * 60; i++) {
    L.pasoCarrera(c1, DT, { 1: piloto(c1, k1) });
    // el segundo apunta siempre un poquito hacia afuera de la pista
    const e = piloto(c2, k2, false, -(A.anchoMedio + 40));
    L.pasoCarrera(c2, DT, { 1: e });
    assert.ok(Math.abs(k2.lat) <= LIM + 1e-6);
  }
  assert.ok(k2.prog < k1.prog - 150, `por el borde avanza menos (${k2.prog.toFixed(0)} vs ${k1.prog.toFixed(0)})`);
});

test("entre carritos: rebote leve, sin encimarse ni eliminar", () => {
  const a = carro({ x: 500, v: 200 }), b = carro({ x: 530, ang: Math.PI, v: 200 });
  const f = L.chocarCarros(a, b);
  assert.ok(f > 0);
  assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - 2 * A.radioCarro) < 1e-6, "quedan tocándose, no encimados");
  const va = Math.cos(a.ang) * a.v + a.ex, vb = Math.cos(b.ang) * b.v + b.ex;
  assert.ok(Math.abs((vb - va) - A.reboteCarros * 400) < 1e-6, "se separan con un rebote leve");
  assert.ok(Math.abs(va) < 200 && Math.abs(vb) < 200, "los dos frenan");
  // por detrás: el de atrás frena y el de adelante recibe un empujoncito
  const t1 = carro({ x: 500, v: 250 }), t2 = carro({ x: 530, v: 100 });
  L.chocarCarros(t1, t2);
  assert.ok(t1.v + t1.ex < 250 && t2.v + t2.ex > 100);
  assert.equal(L.chocarCarros(carro({ x: 0 }), carro({ x: 100 })), 0, "lejos no chocan");
  // en una carrera de 4 nunca quedan encimados
  const c = L.crearCarrera(1, [1, 2, 3, 4].map(s => ({ slot: s, bot: true })), { semilla: 3 });
  let peor = 0;
  for (let i = 0; i < 40 * 60 && !c.terminada; i++) {
    L.pasoCarrera(c, DT, {});
    const ks = Object.values(c.carros).filter(k => !k.llego);
    for (let x = 0; x < ks.length; x++) for (let y = x + 1; y < ks.length; y++) {
      peor = Math.max(peor, 2 * A.radioCarro - Math.hypot(ks[x].x - ks[y].x, ks[x].y - ks[y].y));
    }
  }
  assert.ok(peor < 8, `máximo encimado ${peor.toFixed(1)} px`);
});

// ------------------------------------------------------------------------------------ vueltas
test("3 vueltas: avisos de vuelta en orden y llegada a la meta", () => {
  const c = L.crearCarrera(2, [{ slot: 1, bot: false }], { semilla: 1 });
  const k = c.carros[1];
  const ev = correr(c, c => ({ 1: piloto(c, k) }));
  const vueltas = ev.filter(e => e.tipo === "vuelta");
  assert.deepEqual(vueltas.map(e => e.vuelta), [2, 3]);
  assert.deepEqual(vueltas.map(e => e.ultima), [false, true]);
  assert.equal(ev.filter(e => e.tipo === "ultima").length, 1, "«¡Última vuelta!» una sola vez");
  const metas = ev.filter(e => e.tipo === "meta");
  assert.equal(metas.length, 1);
  assert.equal(metas[0].lugar, 1);
  assert.ok(k.llego && k.prog >= 3 * c.pista.L);
  assert.ok(k.tiempo > 25 && k.tiempo < 70, `3 vueltas en ${k.tiempo.toFixed(1)} s`);
  assert.equal(ev.filter(e => e.tipo === "fin").length, 1);
  assert.ok(c.terminada);
  assert.deepEqual(L.pasoCarrera(c, DT, {}).length, 0, "después del final ya no pasa nada");
});

test("sin atajos: cruzar la meta para atrás y para adelante no cuenta vueltas", () => {
  const c = L.crearCarrera(0, [{ slot: 1, bot: false }], { semilla: 1 });
  const k = c.carros[1], ev = [];
  const p0 = L.puntoEn(c.pista, 0, 0), adelante = { lx: p0.tx, ly: p0.ty }, atras = { lx: -p0.tx, ly: -p0.ty };
  const ir = (e, s) => { for (let i = 0; i < s * 60; i++) ev.push(...plano(L.pasoCarrera(c, DT, { 1: e }))); };
  ir(adelante, 0.8);
  assert.ok(k.prog > 0, "cruzó la meta hacia adelante");
  ir(atras, 1.8);
  assert.ok(k.prog < 0, "volvió a cruzarla en reversa");
  ir(adelante, 1.8);
  assert.ok(k.prog > 0);
  ir(atras, 1.8);
  ir(adelante, 1.8);
  assert.equal(ev.filter(e => e.tipo === "vuelta" || e.tipo === "meta").length, 0, "ninguna vuelta contada");
  assert.equal(L.vueltaDe(k), 1);
});

test("sin atajos: una vuelta entera en reversa no suma, y hay que deshacerla", () => {
  const c = L.crearCarrera(3, [{ slot: 1, bot: false }], { semilla: 1 });
  const k = c.carros[1], ev = [];
  for (let i = 0; i < 90 * 60 && k.prog > -c.pista.L - 60; i++) ev.push(...plano(L.pasoCarrera(c, DT, { 1: piloto(c, k, true) })));
  assert.ok(k.prog <= -c.pista.L - 60, "dio una vuelta completa al revés");
  for (let i = 0; i < 90 * 60 && k.prog < -10; i++) ev.push(...plano(L.pasoCarrera(c, DT, { 1: piloto(c, k) })));
  assert.equal(ev.filter(e => e.tipo === "vuelta" || e.tipo === "meta").length, 0, "volver a la salida tampoco cuenta");
  assert.equal(L.vueltaDe(k), 1);
});

test("sin atajos: un carrito no puede «saltar» por el pasto a otro tramo", () => {
  const c = L.crearCarrera(2, [{ slot: 1, bot: false }], { semilla: 1 });   // nieve: la horquilla del medio
  const k = c.carros[1];
  colocar(k, c.pista, 900, 0);
  const antes = { x: k.x, y: k.y, prog: k.prog };
  const lejos = L.puntoEn(c.pista, c.pista.L - 300, 0);   // casi la meta, por otro lado de la pista
  k.x = lejos.x; k.y = lejos.y;
  const ev = plano(L.pasoCarrera(c, DT, { 1: { lx: 0, ly: 0 } }));
  assert.ok(Math.abs(k.lat) <= LIM + 1e-6, "vuelve a su tramo");
  assert.ok(Math.abs(k.prog - antes.prog) < 90, `no avanzó de golpe (${(k.prog - antes.prog).toFixed(0)} px)`);
  assert.ok(Math.hypot(k.x - antes.x, k.y - antes.y) < 120, "quedó cerca de donde estaba");
  assert.equal(ev.filter(e => e.tipo === "vuelta").length, 0);
});

test("orden de llegada y posiciones durante la carrera", () => {
  const c = L.crearCarrera(1, [1, 2, 3, 4].map(s => ({ slot: s, bot: true })), { semilla: 11 });
  let revisadas = 0;
  const ev = [];
  for (let i = 0; i < 150 * 60 && !c.terminada; i++) {
    ev.push(...plano(L.pasoCarrera(c, DT, {})));
    if (i % 120 === 0) {
      const pos = L.posiciones(c);
      for (let n = 1; n < pos.length; n++) {
        const a = pos[n - 1], b = pos[n];
        if (!a.llego && !b.llego) assert.ok(a.prog >= b.prog, "el que va adelante, primero");
        if (b.llego) assert.ok(a.llego && a.lugar < b.lugar, "los que llegaron, por orden de llegada");
      }
      revisadas++;
    }
  }
  assert.ok(revisadas > 10);
  const metas = ev.filter(e => e.tipo === "meta");
  assert.deepEqual(metas.map(e => e.lugar), [1, 2, 3, 4]);
  for (let n = 1; n < metas.length; n++) assert.ok(metas[n].tiempo >= metas[n - 1].tiempo);
  const res = plano(L.resultados(c));
  assert.deepEqual(res.map(r => r.slot), metas.map(e => e.slot), "el podio respeta el orden de llegada");
  assert.deepEqual(res.map(r => r.lugar), [1, 2, 3, 4]);
  assert.ok(res.every(r => r.llego && r.tiempo > 0 && r.nombre && r.emoji && r.color));
});

// ------------------------------------------------------------------------------------ turbo
test("turbo: gasta una carga, va más rápido un rato y no se acumula", () => {
  const k = carro({ cargas: 1, recarga: 0 });
  assert.equal(L.usarTurbo(k), true);
  assert.equal(k.cargas, 0);
  assert.equal(k.turbo, A.turbo.duracion);
  assert.equal(L.usarTurbo(k), false, "mientras dura no se gasta otra");
  const r = carro({ cargas: 2, recarga: 0 });
  manejar(r, { lx: 1, ly: 0 }, 2);
  assert.ok(Math.abs(r.v - A.velMax) < 1e-6);
  L.usarTurbo(r);
  let maxV = 0;
  for (let i = 0; i < A.turbo.duracion * 60 - 1; i++) { L.conducir(r, { lx: 1, ly: 0 }, DT, "facil"); L.recargarTurbo(r, DT); maxV = Math.max(maxV, r.v); }
  assert.ok(maxV > A.velMax * 1.3, `con turbo pasa de la velocidad máxima (${maxV.toFixed(0)} px/s)`);
  assert.ok(maxV <= A.velMax * A.turbo.vel + 1e-6);
  for (let i = 0; i < 5; i++) L.recargarTurbo(r, DT);
  assert.equal(r.turbo, 0, "y se acaba");
  manejar(r, { lx: 1, ly: 0 }, 2);
  assert.ok(Math.abs(r.v - A.velMax) < 1e-6, "después vuelve a su velocidad normal");
  const sin = carro({ cargas: 0 });
  assert.equal(L.usarTurbo(sin), false, "sin cargas no hay turbo");
  const quieto = carro({ cargas: 1 });
  L.usarTurbo(quieto);
  assert.ok(quieto.v >= A.velMax * 0.6, "el turbo da un empujoncito aunque esté quieto");
});

test("turbo: las cargas se recuperan solas, hasta 3", () => {
  const k = carro({ cargas: 0, recarga: 0 });
  let nuevas = 0;
  for (let i = 0; i < Math.round((A.turbo.recarga - 0.1) * 60); i++) if (L.recargarTurbo(k, DT)) nuevas++;
  assert.equal(k.cargas, 0, "todavía no");
  for (let i = 0; i < 12; i++) if (L.recargarTurbo(k, DT)) nuevas++;
  assert.equal(k.cargas, 1);
  for (let i = 0; i < 60 * 60; i++) if (L.recargarTurbo(k, DT)) nuevas++;
  assert.equal(k.cargas, A.turbo.max, "nunca más de 3");
  assert.equal(nuevas, A.turbo.max);
  const c = L.crearCarrera(0, [{ slot: 1, bot: false }]);
  assert.equal(c.carros[1].cargas, A.turbo.inicial, "se empieza con una carga");
});

test("turbo: los ⚡ de la pista dan una carga y reaparecen", () => {
  const c = L.crearCarrera(0, [{ slot: 1, bot: false }], { semilla: 1 });
  const k = c.carros[1], r = c.rayos[0], pr = c.pista.rayos[0];
  k.cargas = 1;
  colocar(k, c.pista, pr.s - 4, pr.lat);
  const ev = plano(L.pasoCarrera(c, DT, {}));
  assert.equal(ev.filter(e => e.tipo === "recoge").length, 1);
  assert.equal(k.cargas, 2);
  assert.equal(r.activo, false, "desaparece");
  colocar(k, c.pista, pr.s + 400, 0);
  for (let i = 0; i < (A.rayo.reaparece + 0.1) * 60; i++) L.pasoCarrera(c, DT, {});
  assert.equal(r.activo, true, "reaparece a los 5 s");
  k.cargas = A.turbo.max;
  colocar(k, c.pista, pr.s - 4, pr.lat);
  L.pasoCarrera(c, DT, {});
  assert.equal(r.activo, true, "con las cargas llenas se queda para otro");
  assert.equal(k.cargas, A.turbo.max);
});

test("turbo desde el celular: 🚀 TURBO (fire) durante la carrera", () => {
  const b = banco();
  b.j.hola([1]);
  b.tocar(1, "fire");
  b.avanzar(A.cuenta + 0.1);
  assert.equal(b.j.st.fase, "carrera");
  b.limpiar();
  b.act(1, "fire", true);
  b.avanzar(0.05);
  b.act(1, "fire", false);
  assert.equal(b.eventos.filter(e => e.tipo === "turbo").length, 1);
  assert.ok(b.de(1).some(d => d.buzz), "el celular vibra");
  b.act(1, "fire", true);
  b.avanzar(0.05);
  assert.equal(b.eventos.filter(e => e.tipo === "turbo").length, 1, "sin cargas no hay otro turbo");
});

// ------------------------------------------------------------------------------------ ayuda
test("ayuda al último: un poco más de velocidad según qué tan atrás va", () => {
  assert.equal(L.factorAyuda(0), 1);
  assert.equal(L.factorAyuda(A.ayuda.desde), 1);
  assert.ok(Math.abs(L.factorAyuda(A.ayuda.hasta) - (1 + A.ayuda.max)) < 1e-12);
  assert.equal(L.factorAyuda(99999), 1 + A.ayuda.max, "nunca más de +15 %");
  let antes = 1;
  for (let d = 0; d < 3000; d += 50) { const f = L.factorAyuda(d); assert.ok(f >= antes); antes = f; }
  assert.ok(A.ayuda.max <= 0.2, "es solo un poquito");
});

test("ayuda al último: el que va atrás alcanza al de adelante; los bots no reciben ayuda", () => {
  const c = L.crearCarrera(3, [{ slot: 1, bot: false }, { slot: 2, bot: false }, { slot: 3, bot: true }], { semilla: 2 });
  const [a, b, bot] = [c.carros[1], c.carros[2], c.carros[3]];
  colocar(a, c.pista, 1400, 0);                         // el Oso va muy adelante
  colocar(bot, c.pista, 900, 0);                        // el bot también va lejos del primero (y nadie lo alcanza)
  bot.cargas = 0;
  c.rayos.length = 0;                                   // sin ⚡: el bot no puede usar turbo
  let vMaxB = 0, vMaxA = 0, vMaxBot = 0;
  const gap0 = a.prog - b.prog;
  for (let i = 0; i < 12 * 60; i++) {
    L.pasoCarrera(c, DT, { 1: piloto(c, a), 2: piloto(c, b) });
    vMaxA = Math.max(vMaxA, a.v); vMaxB = Math.max(vMaxB, b.v);
    if (i < 4 * 60) vMaxBot = Math.max(vMaxBot, bot.v);  // antes de que lo alcancen
  }
  assert.ok(vMaxA <= A.velMax + 1e-6, "el primero no recibe ayuda");
  assert.ok(vMaxB > A.velMax * 1.08, `el de atrás va un poquito más rápido (${vMaxB.toFixed(0)} px/s)`);
  assert.ok(a.prog - b.prog < gap0 - 150, "y se acerca");
  assert.ok(vMaxBot > A.velMax * A.bot.habilidad * 0.95, "el bot sí avanzó");
  assert.ok(vMaxBot <= A.velMax * A.bot.habilidad + 1e-6, "los bots no tienen ayuda y van un poco más despacio");
});

// ------------------------------------------------------------------------------------ bots
test("bots: completan la carrera en las 4 pistas siguiendo los puntos de control", () => {
  for (let i = 0; i < 4; i++) {
    const c = L.crearCarrera(i, [1, 2, 3, 4].map(s => ({ slot: s, bot: true })), { semilla: 100 + i });
    const ev = correr(c, null, 120);
    assert.ok(c.terminada, `${c.pista.id}: la carrera de bots no terminó`);
    const metas = ev.filter(e => e.tipo === "meta");
    assert.equal(metas.length, 4, `${c.pista.id}: llegaron ${metas.length} de 4`);
    assert.ok(metas.every(e => e.tiempo < 75), `${c.pista.id}: bots muy lentos`);
    assert.ok(ev.filter(e => e.tipo === "borde").length < 40, `${c.pista.id}: los bots chocan mucho con los bordes`);
    for (const k of Object.values(c.carros)) assert.ok(Math.abs(k.lat) <= LIM + 1e-6);
  }
});

test("misma semilla, misma carrera", () => {
  const una = s => { const c = L.crearCarrera(0, [1, 2, 3].map(x => ({ slot: x, bot: true })), { semilla: s }); correr(c, null); return plano(L.resultados(c)); };
  assert.deepEqual(una(42), una(42));
});

// ------------------------------------------------------------------------------------ juego completo
test("menú: cualquier celular elige la pista con la cruceta; 🤖 y 🎮 cambian las opciones", () => {
  const b = banco();
  b.j.hola([1, 2]);
  assert.equal(b.j.st.pista, 0);
  b.j.stick(2, { lx: 1, ly: 0 });
  assert.equal(b.j.st.pista, 1, "derecha = siguiente pista");
  b.j.stick(2, { lx: 0.9, ly: 0.1 });
  assert.equal(b.j.st.pista, 1, "mantener no salta de una");
  b.avanzar(0.6);
  assert.equal(b.j.st.pista, 2, "pero mantenido un rato sigue pasando");
  b.j.stick(2, { lx: 0, ly: 0 });
  b.j.stick(1, { lx: -1, ly: 0 }); b.j.stick(1, { lx: 0, ly: 0 });
  assert.equal(b.j.st.pista, 1, "el otro celular también puede");
  b.j.stick(1, { lx: -1, ly: 0 }); b.j.stick(1, { lx: 0, ly: 0 });
  b.j.stick(1, { lx: -1, ly: 0 }); b.j.stick(1, { lx: 0, ly: 0 });
  assert.equal(b.j.st.pista, L.PISTAS.length - 1, "da la vuelta");
  assert.ok(b.eventos.some(e => e.tipo === "pista"));
  b.limpiar();
  b.tocar(1, "jump");
  assert.equal(b.j.st.bots, true, "🤖 Bots");
  assert.ok(b.de(1).some(d => d.toast) && b.de(2).some(d => d.toast), "se les avisa a todos");
  assert.ok(!b.de(1).some(d => d.ui), "el mando no se redibuja");
  b.tocar(2, "weapon");
  assert.equal(b.j.st.modo, "clasico", "🎮 Modo");
  b.tocar(2, "weapon");
  assert.equal(b.j.st.modo, "facil");
  assert.equal(b.j.st.fase, "menu");
});

test("menú: 🏁 empieza al SOLTAR el botón (y START de una vez)", () => {
  const b = banco();
  b.j.hola([1]);
  b.act(1, "fire", true);
  assert.equal(b.j.st.fase, "menu", "al apretar todavía no cambia el mando");
  b.act(1, "fire", false);
  assert.equal(b.j.st.fase, "cuenta");
  const c = banco();
  c.j.hola([3]);
  c.act(3, "start", true);
  assert.equal(c.j.st.fase, "cuenta");
  const d = banco();
  d.j.hola([2]);
  d.act(2, "fire", false);
  assert.equal(d.j.st.fase, "menu", "un «soltar» suelto (de otra pantalla) no hace nada");
});

test("cada celular recibe su interfaz (uiCelular)", () => {
  const menu = L.uiCelular("menu", 1);
  assert.equal(menu.ui, "pad");
  assert.deepEqual(plano(actsDe(menu)), ["fire", "jump", "weapon"]);
  assert.ok(menu.title.includes("pista"));
  const facil = L.uiCelular("carrera", 2, { corre: true, modo: "facil" });
  assert.equal(facil.ui, "pad");
  assert.deepEqual(plano(actsDe(facil)), ["fire"], "Fácil: solo 🚀 TURBO");
  assert.ok(facil.buttons[0].label.includes("TURBO") && facil.buttons[0].emoji === "🚀");
  assert.ok(facil.title.includes("🐿️"));
  const clasico = L.uiCelular("carrera", 3, { corre: true, modo: "clasico" });
  assert.deepEqual(plano(actsDe(clasico)), ["jump", "fire"], "Clásico: ACELERAR y TURBO");
  assert.deepEqual(plano(L.uiCelular("cuenta", 1, { corre: true, modo: "facil" })), plano(L.uiCelular("carrera", 1, { corre: true, modo: "facil" })),
    "el mismo mando en el semáforo y en la carrera (no se redibuja)");
  const espera = L.uiCelular("carrera", 4, { corre: false });
  assert.equal(espera.ui, "message");
  assert.ok(espera.text.includes("Burro") && espera.sub.includes("próxima"));
  assert.deepEqual(plano(L.uiCelular("pausa", 1).buttons.map(x => x.id)), ["seguir", "menu"]);
  assert.equal(L.uiCelular("pausa", 1).ui, "buttons");
  const fin = L.uiCelular("final", 2, { lugar: 1, total: 3 });
  assert.equal(fin.ui, "buttons");
  assert.ok(fin.title.includes("Ganaste") && fin.title.includes("Ardilla"));
  assert.deepEqual(plano(fin.buttons.map(x => x.id)), ["otra", "pista"]);
  assert.deepEqual(plano(fin.buttons.map(x => x.label)), ["Otra carrera", "Otra pista"]);
  assert.ok(L.uiCelular("final", 1, { lugar: 3, total: 4 }).title.includes("3º"));
  assert.ok(L.uiCelular("final", 1, { lugar: 1, total: 1 }).title.includes("meta"), "solo: llegó a la meta");
  assert.ok(L.uiCelular("final", 4, {}).title.includes("Corremos"), "quien no corrió puede empezar la próxima");
  for (const [f, d] of [["menu", {}], ["carrera", { corre: true, modo: "facil" }], ["carrera", { corre: true, modo: "clasico" }]]) {
    const u = L.uiCelular(f, 1, d);
    assert.ok(u.buttons.length <= 3);
    for (const x of u.buttons) assert.ok(["fire", "jump", "weapon", "zoom"].includes(x.act) && x.label && x.emoji);
  }
  for (const f of ["pausa", "final"]) {
    const u = L.uiCelular(f, 1, { lugar: 2, total: 2 });
    assert.ok(u.buttons.length <= 6);
    for (const x of u.buttons) assert.ok(x.id && x.label && x.emoji && /^#[0-9a-f]{6}$/i.test(x.color));
  }
});

test("el celular recibe su mando al entrar, y se lo repiten ~1 s y ~3 s después", () => {
  const b = banco();
  b.j.hola([1, 2]);
  assert.equal(b.ui(1).ui, "pad");
  assert.equal(b.ui(2).ui, "pad");
  b.avanzar(0.5);
  assert.equal(b.de(1).filter(d => d.ui).length, 1, "mismo mando: no se repite de más");
  b.avanzar(0.6);
  assert.equal(b.de(1).filter(d => d.ui).length, 2, "~1 s");
  b.avanzar(2);
  assert.equal(b.de(1).filter(d => d.ui).length, 3, "~3 s");
  b.avanzar(5);
  assert.equal(b.de(1).filter(d => d.ui).length, 3);
  b.j.entra(3);
  assert.equal(b.ui(3).ui, "pad", "join = mando al instante");
  assert.equal(b.de(3).length, 1);
  b.avanzar(3.1);
  assert.equal(b.de(3).filter(d => d.ui).length, 3);
});

test("no se le cambia el mando a quien tiene el dedo encima (el celular perdería el «soltar»)", () => {
  const b = banco();
  b.j.hola([1, 2]);
  b.j.stick(2, { lx: 0, ly: -1 });   // la Ardilla mantiene la cruceta
  b.avanzar(0.1);
  b.limpiar();
  b.act(1, "start", true);
  assert.equal(b.j.st.fase, "cuenta");
  assert.equal(b.ui(1).buttons[0].label, "TURBO", "el Oso recibe el mando de carrera");
  assert.equal(b.ui(2), null, "la Ardilla todavía no");
  b.avanzar(0.5);
  assert.equal(b.ui(2), null);
  b.j.stick(2, { lx: 0, ly: 0 });
  assert.equal(b.ui(2).buttons[0].label, "TURBO", "al soltar, le llega");
  // lo mismo con un botón apretado cuando termina la carrera
  b.avanzar(A.cuenta + 0.1);
  b.act(1, "fire", true);
  b.j.st.carrera.terminada = true;
  b.limpiar();
  b.avanzar(0.05);
  assert.equal(b.j.st.fase, "final");
  assert.equal(b.ui(1), null, "con TURBO apretado espera");
  assert.equal(b.ui(2).ui, "buttons");
  b.act(1, "fire", false);
  assert.equal(b.ui(1).ui, "buttons");
});

test("entrar a mitad: desde la salida si va empezando; si no, en la próxima carrera", () => {
  const b = banco();
  b.j.hola([1, 2]);
  b.tocar(1, "fire");
  b.j.entra(3);                                        // durante el semáforo
  const k3 = b.j.st.carrera.carros[3];
  assert.ok(k3 && !k3.bot && k3.prog < 0, "el Ratón sale desde los cajones");
  assert.equal(k3.puesto, 2);
  assert.equal(b.ui(3).ui, "pad");
  b.avanzar(A.cuenta + 2);
  b.j.entra(4);                                        // a los 2 s de carrera: todavía va empezando
  assert.ok(b.j.st.carrera.carros[4], "el Burro alcanza a entrar");
  assert.ok(b.eventos.some(e => e.tipo === "entra" && e.d.slot === 4 && e.d.como === "nuevo"));
  const c = banco();
  c.j.hola([1]);
  c.tocar(1, "fire");
  c.avanzar(A.cuenta + A.entrarHasta + 1);
  c.j.entra(2);
  assert.equal(c.j.st.carrera.carros[2], undefined, "ya va lejos: espera");
  assert.ok(c.j.st.esperan.has(2));
  const msg = c.ui(2);
  assert.equal(msg.ui, "message");
  assert.ok(msg.sub.includes("próxima"));
  c.j.st.carrera.terminada = true;
  c.avanzar(0.1);
  assert.equal(c.j.st.fase, "final");
  c.avanzar(A.bloqueoFinal + 0.1);
  c.boton(1, "otra");
  assert.equal(c.j.st.fase, "cuenta");
  assert.ok(c.j.st.carrera.carros[2] && !c.j.st.carrera.carros[2].bot, "y corre en la siguiente");
});

test("si alguien se desconecta, su carrito se orilla y espera; al volver sigue con lo suyo", () => {
  const b = banco();
  b.j.hola([1, 2]);
  b.tocar(1, "fire");
  b.avanzar(A.cuenta + 0.1);
  for (let i = 0; i < 4 * 60; i++) {
    const c = b.j.st.carrera;
    b.j.stick(1, piloto(c, c.carros[1]));
    b.j.stick(2, piloto(c, c.carros[2]));
    b.avanzar(DT);
  }
  const k2 = b.j.st.carrera.carros[2];
  k2.cargas = 2;
  b.j.sale(2);
  assert.equal(k2.presente, false);
  b.avanzar(4);
  assert.equal(k2.aparcado, true, "se detiene");
  assert.equal(k2.v, 0);
  assert.ok(Math.abs(k2.lat) > LIM - 12, `a un lado de la pista (lat ${k2.lat.toFixed(0)})`);
  const guardado = { prog: k2.prog, x: k2.x, y: k2.y, vueltasMax: k2.vueltasMax };
  b.avanzar(3);
  assert.deepEqual({ prog: k2.prog, x: k2.x, y: k2.y, vueltasMax: k2.vueltasMax }, guardado, "quieto mientras no está");
  // no estorba: el Oso puede pasar por encima
  const k1 = b.j.st.carrera.carros[1];
  k1.x = k2.x + 5; k1.y = k2.y;
  const ev = plano(L.pasoCarrera(b.j.st.carrera, DT, {}));
  assert.equal(ev.filter(e => e.tipo === "toque").length, 0);
  assert.equal(k2.x, guardado.x);
  b.limpiar();
  b.j.entra(2);
  assert.equal(b.j.st.carrera.carros[2], k2, "su mismo carrito");
  assert.equal(k2.presente, true);
  assert.equal(k2.aparcado, false);
  assert.equal(k2.prog, guardado.prog, "conserva lo recorrido");
  assert.ok(k2.cargas >= 2, "y sus turbos (que se siguieron recargando)");
  assert.equal(b.ui(2).ui, "pad");
  assert.ok(b.eventos.some(e => e.tipo === "entra" && e.d.como === "vuelve"));
  b.j.stick(2, { lx: 1, ly: 0 });
  b.avanzar(0.5);
  assert.ok(k2.v > 50, "vuelve a manejar");
});

test("un «soltar» tardío de un celular que ya se fue no lo revive; mover la cruceta sí cuenta como conectado", () => {
  const b = banco();
  b.j.hola([1, 2]);
  b.tocar(1, "fire");
  b.avanzar(A.cuenta + 1);
  b.j.sale(2);
  b.limpiar();
  b.j.stick(2, { lx: 0, ly: 0, rx: 0, ry: 0 });        // el servidor limpia el mando viejo
  b.j.boton(2, "fire", false);
  assert.equal(b.j.st.conectados.has(2), false);
  assert.equal(b.j.st.carrera.carros[2].presente, false, "su carrito sigue orillado");
  assert.equal(b.de(2).length, 0, "no se le manda nada");
  b.j.stick(3, { lx: 1, ly: 0 });                      // se perdió el «join» del Ratón, pero ya está jugando
  assert.equal(b.j.st.conectados.has(3), true);
  assert.equal(b.ui(3).ui, "pad");
});

test("con bots: llenan los puestos libres y una persona que llega toma su carrito", () => {
  const b = banco();
  b.j.hola([1]);
  b.tocar(1, "jump");
  b.tocar(1, "fire");
  const c = b.j.st.carrera;
  assert.deepEqual(plano(Object.values(c.carros).map(k => [k.slot, k.bot])).sort(), [[1, false], [2, true], [3, true], [4, true]]);
  b.avanzar(A.cuenta + A.entrarHasta + 2);
  const k3 = c.carros[3], prog = k3.prog;
  assert.ok(prog > 0);
  b.j.entra(3);
  assert.equal(k3.bot, false, "el Ratón maneja el carrito que llevaba el bot");
  assert.equal(k3.prog, prog);
  assert.equal(b.ui(3).ui, "pad");
  assert.ok(!b.j.st.esperan.has(3));
  const sinBots = banco();
  sinBots.j.hola([1, 2]);
  sinBots.tocar(1, "fire");
  assert.deepEqual(Object.keys(sinBots.j.st.carrera.carros).map(Number), [1, 2], "sin bots: solo los que juegan");
});

test("pausa, seguir con semáforo y final con «Otra carrera» / «Otra pista»", () => {
  const b = banco();
  b.j.hola([1, 2]);
  b.tocar(2, "fire");
  b.avanzar(A.cuenta + 1);
  b.limpiar();
  b.act(2, "select", true);
  assert.equal(b.j.st.fase, "pausa");
  assert.equal(b.j.st.pausaPor, 2);
  assert.equal(b.ui(1).ui, "buttons");
  const t = b.j.st.carrera.t;
  b.avanzar(2);
  assert.equal(b.j.st.carrera.t, t, "en pausa no corre el tiempo");
  b.boton(1, "seguir");
  assert.equal(b.j.st.fase, "reanudar");
  assert.equal(b.ui(1).ui, "pad");
  b.avanzar(A.cuenta - 0.1);
  assert.equal(b.j.st.carrera.t, t, "durante el 3-2-1 tampoco");
  b.avanzar(0.2);
  assert.equal(b.j.st.fase, "carrera");
  b.j.st.carrera.terminada = true;
  b.avanzar(0.05);
  assert.equal(b.j.st.fase, "final");
  assert.ok(b.j.st.resultado.length === 2);
  assert.ok(b.ui(1).title.includes("Oso") && b.ui(2).title.includes("Ardilla"));
  b.act(1, "start", true);
  assert.equal(b.j.st.fase, "final", "START justo al terminar no se salta el podio");
  b.avanzar(A.bloqueoFinal);
  const pista = b.j.st.pista;
  b.boton(1, "otra");
  assert.equal(b.j.st.fase, "cuenta", "Otra carrera");
  assert.equal(b.j.st.pista, pista, "en la misma pista");
  b.j.st.carrera.terminada = true;
  b.avanzar(A.cuenta + 0.1);
  b.avanzar(A.bloqueoFinal + 0.1);
  assert.equal(b.j.st.fase, "final");
  b.boton(2, "pista");
  assert.equal(b.j.st.fase, "menu", "Otra pista: al menú…");
  assert.equal(b.j.st.pista, (pista + 1) % L.PISTAS.length, "…con la siguiente pista marcada");
  assert.equal(b.ui(1).ui, "pad");
});

test("pausa: «Salir al menú» y botones viejos que llegan tarde", () => {
  const b = banco();
  b.j.hola([1]);
  b.tocar(1, "fire");
  b.avanzar(A.cuenta + 1);
  b.boton(1, "otra");
  assert.equal(b.j.st.fase, "carrera", "un toque viejo del final no hace nada en la carrera");
  b.tocar(1, "select");
  b.boton(1, "menu");
  assert.equal(b.j.st.fase, "menu");
  assert.equal(b.j.st.carrera, null);
});

test("si se van todas las personas, la carrera espera en pausa", () => {
  const b = banco();
  b.j.hola([1, 2]);
  b.tocar(1, "fire");
  b.avanzar(A.cuenta + 1);
  b.j.sale(1);
  b.j.sale(2);
  b.avanzar(2);
  assert.equal(b.j.st.fase, "carrera");
  b.avanzar(1.5);
  assert.equal(b.j.st.fase, "pausa");
  b.j.entra(1);
  assert.equal(b.j.st.carrera.carros[1].presente, true);
  assert.equal(b.ui(1).ui, "buttons", "al volver ve la pausa");
  // si solo queda alguien esperando turno, se vuelve al menú para que corra ya
  const c = banco();
  c.j.hola([1]);
  c.tocar(1, "fire");
  c.avanzar(A.cuenta + A.entrarHasta + 1);
  c.j.entra(2);
  c.j.sale(1);
  c.avanzar(3.5);
  assert.equal(c.j.st.fase, "menu");
});

test("orden de salida: el último de la carrera anterior sale adelante", () => {
  const b = banco();
  b.j.hola([1, 2, 3]);
  b.tocar(1, "fire");
  assert.deepEqual([1, 2, 3].map(s => b.j.st.carrera.carros[s].puesto), [0, 1, 2], "la primera vez, por número");
  b.avanzar(A.cuenta + 1);
  const c = b.j.st.carrera;
  c.carros[3].llego = true; c.carros[3].lugar = 1; c.carros[3].tiempo = 30;
  c.carros[1].llego = true; c.carros[1].lugar = 2; c.carros[1].tiempo = 31;
  c.carros[2].llego = true; c.carros[2].lugar = 3; c.carros[2].tiempo = 32;
  c.terminada = true;
  b.avanzar(A.bloqueoFinal + 0.2);
  assert.deepEqual(plano(b.j.st.resultado.map(r => r.slot)), [3, 1, 2]);
  b.act(1, "start", true);
  assert.deepEqual([2, 1, 3].map(s => b.j.st.carrera.carros[s].puesto), [0, 1, 2], "la Ardilla (3ª) sale de primera");
});

test("sin celulares: Enter en el Mac empieza con el Oso del teclado; ?demo pone bots solos", () => {
  const b = banco();
  b.act(0, "start", true);
  assert.equal(b.j.st.fase, "cuenta");
  assert.ok(b.j.st.teclado.has(1));
  assert.deepEqual(Object.keys(b.j.st.carrera.carros).map(Number), [1]);
  b.j.teclado(1, { lx: 1, ly: 0 });
  b.avanzar(A.cuenta + 1);
  assert.ok(b.j.st.carrera.carros[1].v > 100, "el teclado maneja");
  const d = banco({ demo: 3 });
  d.avanzar(3.1);
  assert.equal(d.j.st.fase, "cuenta", "el demo arranca solo");
  assert.deepEqual(plano(Object.values(d.j.st.carrera.carros).map(k => [k.slot, k.bot])), [[1, true], [2, true], [3, true]]);
  for (let i = 0; i < 100 && d.j.st.fase !== "final"; i++) d.avanzar(1);
  assert.equal(d.j.st.fase, "final", "y los bots terminan la carrera");
  assert.ok(d.j.st.resultado.every(r => r.llego));
  d.j.entra(1, true);                                  // flechas del Mac en el demo: el Oso es de verdad
  d.avanzar(13);                                       // 9 s de podio + 3 s de menú
  assert.equal(d.j.st.fase, "cuenta", "otra pista, otra carrera");
  assert.equal(d.j.st.carrera.carros[1].bot, false);
});

// ------------------------------------------------------------------------------------ archivo
test("carreras.html: protocolo, recursos locales y finales de línea LF", () => {
  assert.ok(!HTML.includes("\r"), "el archivo debe usar finales de línea LF");
  assert.ok(HTML.includes("/ws?role=game&app=carreras"), "WebSocket del juego");
  assert.ok(/t: "to_pad"/.test(HTML), "envía la interfaz a los celulares");
  assert.ok(HTML.includes("/assets/fonts/outfit-latin-wght.woff2"));
  assert.ok(!/(src|href)\s*=\s*["']https?:/i.test(HTML), "sin recursos de internet");
  assert.ok(!/url\(\s*["']?https?:/i.test(HTML), "sin recursos de internet en el CSS");
  assert.ok(!/@import/i.test(HTML));
  assert.ok(!/fetch\(\s*["'`]https?:/i.test(HTML), "sin pedidos a internet");
  const rutas = [...HTML.matchAll(/["'(]\/(assets\/[^"')]+)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(rutas)], ["assets/fonts/outfit-latin-wght.woff2"], "solo la fuente compartida");
  assert.ok(HTML.includes('"🫏"') && HTML.includes('"🐴"'), "detecta si 🫏 no se dibuja y usa 🐴");
  assert.ok(HTML.includes('qs.get("demo")'), "modo ?demo=N");
  assert.ok(/AudioContext/.test(HTML), "sonidos con WebAudio");
});
