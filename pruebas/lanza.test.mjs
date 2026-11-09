// Pruebas de «Lanza y gana» (lanza.html): física, puntajes y turnos.
// Extrae la lógica pura entre «// <logica>» y «// </logica>» y la ejecuta en un vm, sin navegador.
//   node --test pruebas/lanza.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = fs.readFileSync(path.join(RAIZ, "lanza.html"), "utf8");
const INI = HTML.indexOf("// <logica>"), FIN = HTML.indexOf("// </logica>");
const CODIGO = HTML.slice(INI, FIN);
const L = vm.runInNewContext(`${CODIGO}\n;LOGICA;`, {}, { filename: "lanza-logica.js" });

const TODOS = [true, true, true, true, true, true, true, true, true, true];
const cerca = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const plano = v => JSON.parse(JSON.stringify(v));  // los arreglos del vm son de otro «realm»
const media = arr => arr.reduce((s, v) => s + v, 0) / arr.length;

describe("archivo", () => {
  test("el bloque de lógica existe una sola vez y no toca el DOM", () => {
    assert.ok(INI > 0 && FIN > INI, "faltan las marcas // <logica> y // </logica>");
    assert.equal(HTML.indexOf("// <logica>", INI + 1), -1);
    assert.doesNotMatch(CODIGO, /\b(document|window|localStorage|WebSocket|AudioContext|requestAnimationFrame)\b/);
  });
  test("autocontenido, con finales de línea LF y el WebSocket del protocolo", () => {
    assert.equal(HTML.includes("\r"), false, "hay finales de línea CRLF");
    assert.doesNotMatch(HTML, /(src|href)\s*=\s*["']https?:/i);
    assert.doesNotMatch(HTML, /url\(\s*["']?https?:/i);
    assert.match(HTML, /\/ws\?role=game&app=lanza/);
    assert.match(HTML, /\/assets\/fonts\/outfit-latin-wght\.woff2/);
  });
  test("jugadores con los nombres y colores del protocolo", () => {
    const esperados = { 1: ["Oso", "#3b82f6"], 2: ["Ardilla", "#ef4444"], 3: ["Ratón", "#22c55e"], 4: ["Burro", "#eab308"] };
    for (const [slot, [name, color]] of Object.entries(esperados)) {
      assert.equal(L.JUGADORES[slot].name, name);
      assert.equal(L.JUGADORES[slot].color, color);
    }
  });
});

describe("deslizamiento → puntería y fuerza", () => {
  test("derecho hacia arriba: puntería 0", () => {
    assert.equal(L.leerLanzamiento(0, -0.6, 1).aim, 0);
  });
  test("zona muerta: un trazo algo torcido sigue casi derecho", () => {
    const { aim } = L.leerLanzamiento(0.1, -0.6, 1);  // ~9.5°
    assert.ok(Math.abs(aim) < 0.02, `aim=${aim}`);
  });
  test("la diagonal apunta hacia ese lado y es simétrica", () => {
    const der = L.leerLanzamiento(0.6, -0.6, 1).aim, izq = L.leerLanzamiento(-0.6, -0.6, 1).aim;
    assert.ok(der > 0.3 && der <= 1, `der=${der}`);
    assert.ok(cerca(der, -izq));
  });
  test("más rapidez = más fuerza, siempre entre 0 y 1", () => {
    let prev = -1;
    for (const sp of [0, 0.2, 0.5, 0.8, 1.1, 1.5, 2, 3]) {
      const { power } = L.leerLanzamiento(0, -0.6, sp);
      assert.ok(power >= prev && power >= 0 && power <= 1, `speed=${sp} power=${power}`);
      prev = power;
    }
    assert.equal(L.leerLanzamiento(0, -0.6, 3).power <= 1, true);
  });
  test("datos raros no producen NaN", () => {
    for (const [dx, dy, sp] of [[undefined, undefined, undefined], ["x", null, "y"], [5, 2, -1], [0, 0, 0]]) {
      const r = L.leerLanzamiento(dx, dy, sp);
      assert.ok(Number.isFinite(r.aim) && Number.isFinite(r.power), JSON.stringify(r));
    }
  });
});

describe("tejo", () => {
  const { ZB, HALF, MECHAS } = L.TEJO;
  test("embocinada = 6, mecha = 3, moñona = 9", () => {
    assert.deepEqual([L.tejoPuntaje(0, ZB).points, L.tejoPuntaje(0, ZB).kind], [6, "embocinada"]);
    const m = MECHAS[0];
    assert.deepEqual([L.tejoPuntaje(m.x, m.z).points, L.tejoPuntaje(m.x, m.z).kind], [3, "mecha"]);
    const mon = L.tejoPuntaje(0, ZB - 0.2);  // dentro del bocín y encima de la mecha de adelante
    assert.equal(mon.points, 9);
    assert.equal(mon.kind, "monona");
    assert.deepEqual(plano(mon.mechas), [0]);
  });
  test("cada mecha está en su sitio y solo se revienta una a la vez", () => {
    MECHAS.forEach((m, i) => assert.deepEqual(plano(L.tejoPuntaje(m.x, m.z).mechas), [i]));
  });
  test("en la greda = 0 puntos; fuera de la caja dice si fue corto, largo o de lado", () => {
    assert.deepEqual([L.tejoPuntaje(0.8, ZB + 0.6).points, L.tejoPuntaje(0.8, ZB + 0.6).kind], [0, "greda"]);
    assert.equal(L.tejoPuntaje(0, ZB - HALF - 0.5).kind, "corto");
    assert.equal(L.tejoPuntaje(0, ZB + HALF + 0.5).kind, "largo");
    assert.equal(L.tejoPuntaje(HALF + 0.5, ZB).kind, "fuera");
    assert.equal(L.tejoPuntaje(HALF + 0.5, ZB).enCaja, false);
  });
  test("la mano: el tejo más cerca del bocín dentro de la greda (empate: el primero)", () => {
    const tejos = [{ slot: 1, x: 0.5, z: ZB }, { slot: 2, x: 0, z: 2 }, { slot: 3, x: 0.2, z: ZB + 0.1 }, { slot: 4, x: -0.4, z: ZB }];
    assert.equal(L.tejoMano(tejos), 2);
    assert.equal(L.tejoMano([{ slot: 1, x: 0, z: 1 }]), -1);
    assert.equal(L.tejoMano([]), -1);
    assert.equal(L.tejoMano([{ slot: 1, x: 0.3, z: ZB }, { slot: 2, x: -0.3, z: ZB }]), 0);
  });
  test("vuelo en arco: sale de la mano, sube y cae justo en el destino", () => {
    const f = L.tejoVuelo(0.3, ZB);
    assert.ok(f.T > 0.8 && f.T < 2, `T=${f.T}`);
    const p0 = L.tejoPos(f, 0), pm = L.tejoPos(f, f.T * 0.4), p1 = L.tejoPos(f, f.T);
    assert.ok(cerca(p0.y, L.TEJO.Y0) && cerca(p0.z, 0));
    assert.ok(pm.y > L.TEJO.Y0, "no sube");
    assert.ok(cerca(p1.y, 0, 1e-6) && cerca(p1.x, 0.3) && cerca(p1.z, ZB));
  });
  test("un deslizamiento derecho y moderado emboca", () => {
    const { aim, power } = L.leerLanzamiento(0, -0.6, 0.9);
    const d = L.tejoDestino(aim, power);
    assert.equal(L.tejoPuntaje(d.x, d.z).kind, "embocinada");
  });
  test("ayuda generosa: hasta un trazo torpe hacia arriba cae en la greda", () => {
    let dentro = 0, total = 0;
    for (let dx = -0.5; dx <= 0.5; dx += 0.1) for (let dy = -0.2; dy >= -1; dy -= 0.2) for (let sp = 0.3; sp <= 1.6; sp += 0.1) {
      const { aim, power } = L.leerLanzamiento(dx, dy, sp);
      const d = L.tejoDestino(aim, power);
      total++; if (L.tejoPuntaje(d.x, d.z).enCaja) dentro++;
    }
    assert.ok(dentro / total >= 0.9, `${dentro}/${total}`);
    const torpe = L.leerLanzamiento(0.35, -0.45, 0.9);
    const d = L.tejoDestino(torpe.aim, torpe.power);
    assert.ok(L.tejoPuntaje(d.x, d.z).enCaja);
  });
  test("consejos: corto pide más fuerza y largo más suavidad", () => {
    assert.match(L.consejo("tejo", { kind: "corto", x: 0, z: 3 }), /más rápido/);
    assert.match(L.consejo("tejo", { kind: "largo", x: 0, z: 9 }), /más suave/);
    assert.match(L.consejo("tejo", { kind: "fuera", x: 2, z: 7 }), /derecha/);
    assert.equal(L.consejo("tejo", { kind: "embocinada", x: 0, z: ZB }), null);
  });
});

describe("bolos", () => {
  test("la misma semilla repite exactamente la jugada (repeticiones)", () => {
    const a = L.bolosNuevo(TODOS, 0.15, 0.6, 1234), b = L.bolosNuevo(TODOS, 0.15, 0.6, 1234);
    assert.equal(L.bolosSimular(a), L.bolosSimular(b));
    assert.deepEqual(a.pins.map(p => [p.state, p.x.toFixed(6), p.z.toFixed(6)]), b.pins.map(p => [p.state, p.x.toFixed(6), p.z.toFixed(6)]));
  });
  test("un buen tiro al bolsillo tumba casi todo", () => {
    const tumbados = [];
    for (let s = 1; s <= 40; s++) tumbados.push(L.bolosSimular(L.bolosNuevo(TODOS, 0.15, 0.6, s * 97)));
    assert.ok(media(tumbados) >= 8, `media=${media(tumbados)}`);
    assert.ok(tumbados.some(n => n === 10), "ninguna chuza en 40 tiros buenos");
  });
  test("un tiro muy torcido tumba menos que uno bueno", () => {
    const malo = [], bueno = [];
    for (let s = 1; s <= 30; s++) {
      malo.push(L.bolosSimular(L.bolosNuevo(TODOS, 1, 0.9, s)));
      bueno.push(L.bolosSimular(L.bolosNuevo(TODOS, 0.15, 0.6, s)));
    }
    assert.ok(media(malo) < media(bueno), `malo=${media(malo)} bueno=${media(bueno)}`);
  });
  test("con barandas la bola nunca se sale de la pista; el efecto la devuelve al centro", () => {
    const s = L.bolosNuevo(TODOS, 1, 0.2, 5);
    assert.ok(s.ball.vx > 0 && s.ball.spin < 0, "debe salir a la derecha con efecto hacia la izquierda");
    let maxX = 0;
    while (!s.done) {
      L.bolosPaso(s, L.BOLOS.DT);
      if (s.ball.active && s.ball.z < L.BOLOS.L) maxX = Math.max(maxX, Math.abs(s.ball.x));
      for (const p of s.pins) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z), "pino con NaN");
    }
    assert.ok(maxX <= L.BOLOS.HALF - L.BOLOS.BALL_R + 1e-9, `x=${maxX}`);
  });
  test("segundo tiro: solo cuentan los pinos que seguían en pie", () => {
    const quedan = [false, false, false, true, false, true, false, false, false, false];
    for (let s = 1; s <= 20; s++) {
      const sim = L.bolosNuevo(quedan, 0, 0.5, s);
      const n = L.bolosSimular(sim);
      assert.ok(n >= 0 && n <= 2, `n=${n}`);
      assert.equal(n + L.bolosEnPie(sim).filter(Boolean).length, 2);
    }
  });
  test("tumbados + en pie = 10 y la simulación siempre termina", () => {
    for (let s = 1; s <= 30; s++) {
      const sim = L.bolosNuevo(TODOS, (s % 7) / 3 - 1, (s % 5) / 4, s);
      const n = L.bolosSimular(sim);
      assert.equal(n + L.bolosEnPie(sim).filter(Boolean).length, 10);
      assert.ok(sim.t <= 9.01);
    }
  });
  test("marcador: chuza +10, los 10 en dos tiros +5", () => {
    assert.equal(L.bolosBono(10, 0).bono, 10);
    assert.equal(L.bolosBono(7, 3).bono, 5);
    assert.equal(L.bolosBono(5, 3).bono, 0);
  });
});

describe("dardos", () => {
  test("anillos: centro 50 y luego 25, 15, 10, 5, 2; fuera 0", () => {
    assert.equal(L.dardoPuntaje(0, 0).points, 50);
    assert.equal(L.dardoPuntaje(0.2, 0).points, 25);
    assert.equal(L.dardoPuntaje(0, -0.4).points, 15);
    assert.equal(L.dardoPuntaje(0.6, 0).points, 10);
    assert.equal(L.dardoPuntaje(0, 0.79).points, 5);
    assert.equal(L.dardoPuntaje(0.7, 0.7).points, 2);
    assert.equal(L.dardoPuntaje(1.2, 0).points, 0);
  });
  test("un deslizamiento derecho y moderado da en el centro", () => {
    const { aim, power } = L.leerLanzamiento(0, -0.6, 0.9);
    const d = L.dardoDestino(aim, power);
    assert.equal(L.dardoPuntaje(d.x, d.y).points, 50);
  });
  test("rápido = más alto; hacia la derecha = a la derecha", () => {
    assert.ok(L.dardoDestino(0, 0.9).y > L.dardoDestino(0, 0.5).y);
    assert.ok(L.dardoDestino(0, 0.5).y > L.dardoDestino(0, 0.1).y);
    assert.ok(L.dardoDestino(0.6, 0.5).x > 0 && L.dardoDestino(-0.6, 0.5).x < 0);
  });
  test("ayuda generosa: ningún lanzamiento se sale de la diana", () => {
    for (const aim of [-1, -0.5, 0, 0.5, 1]) for (const power of [0, 0.5, 1]) {
      const d = L.dardoDestino(aim, power);
      assert.ok(L.dardoPuntaje(d.x, d.y).points > 0, `aim=${aim} power=${power}`);
    }
  });
  test("vuelo: sale de abajo, grande, y termina clavado en el destino", () => {
    const d = { x: 0.3, y: -0.2 };
    const a = L.dardoPos(d, 0), b = L.dardoPos(d, L.DARDOS.T);
    assert.ok(a.y < -1 && a.scale > 2);
    assert.ok(cerca(b.x, 0.3) && cerca(b.y, -0.2) && cerca(b.scale, 1));
  });
  test("consejo según dónde quedó", () => {
    assert.match(L.consejo("dardos", { points: 10, x: 0, y: -0.5 }), /más rápido/);
    assert.match(L.consejo("dardos", { points: 10, x: 0, y: 0.5 }), /más suave/);
    assert.equal(L.consejo("dardos", { points: 50, x: 0, y: 0 }), null);
  });
});

describe("partida y turnos", () => {
  test("orden de jugadores: sin repetidos ni slots inválidos; sin celulares juega Oso", () => {
    assert.deepEqual([...L.nuevaPartida("tejo", [3, 1, 3, 9, 0]).order], [1, 3]);
    assert.deepEqual([...L.nuevaPartida("tejo", []).order], [1]);
  });
  test("tejo: 3 tejos por turno, luego el siguiente; ronda nueva al dar la vuelta", () => {
    const m = L.nuevaPartida("tejo", [1, 2]);
    assert.equal(L.terminarLanzamiento(m, false).tipo, "otro");
    assert.equal(L.terminarLanzamiento(m, false).tipo, "otro");
    const e = L.terminarLanzamiento(m, false);
    assert.deepEqual([e.tipo, e.finRonda, L.jugadorActual(m), m.round], ["turno", false, 2, 1]);
    L.terminarLanzamiento(m, false); L.terminarLanzamiento(m, false);
    const e2 = L.terminarLanzamiento(m, false);
    assert.deepEqual([e2.tipo, e2.finRonda, L.jugadorActual(m), m.round], ["turno", true, 1, 2]);
  });
  test("la partida termina tras jugadores × lanzamientos × rondas, una sola vez", () => {
    for (const juego of ["tejo", "bolos", "dardos"]) {
      const J = L.JUEGOS[juego], m = L.nuevaPartida(juego, [1, 2, 3, 4]);
      let n = 0, fin = 0, e;
      do { e = L.terminarLanzamiento(m, false); n++; if (e.tipo === "fin") fin++; } while (e.tipo !== "fin" && n < 1000);
      assert.equal(n, 4 * J.throws * J.rounds, juego);
      assert.equal(fin, 1);
      assert.equal(m.over, true);
    }
  });
  test("bolos: la chuza termina el turno al primer tiro", () => {
    const m = L.nuevaPartida("bolos", [1, 2]);
    const e = L.terminarLanzamiento(m, true);
    assert.equal(e.tipo, "turno");
    assert.equal(L.jugadorActual(m), 2);
    assert.equal(m.shot, 0);
  });
  test("se salta a quien está desconectado, también al dar la vuelta", () => {
    const m = L.nuevaPartida("dardos", [1, 2, 3], [1, 2, 3]);
    for (let i = 0; i < 3; i++) L.terminarLanzamiento(m, false, [1, 3]);
    assert.equal(L.jugadorActual(m), 3);
    for (let i = 0; i < 3; i++) var e = L.terminarLanzamiento(m, false, [1, 3]);
    assert.equal(L.jugadorActual(m), 1);
    assert.equal(e.finRonda, true);
    const m2 = L.nuevaPartida("tejo", [1, 2], [2]);
    assert.equal(L.jugadorActual(m2), 2, "si Oso no está, empieza el siguiente conectado");
  });
  test("sin ningún celular conectado nadie se salta (se juega con el mouse)", () => {
    assert.equal(L.activo(3, []), true);
    const m = L.nuevaPartida("tejo", [1, 2]);
    for (let i = 0; i < 3; i++) L.terminarLanzamiento(m, false, []);
    assert.equal(L.jugadorActual(m), 2);
  });
  test("entrar a mitad de partida: al final del orden con 0 puntos, sin duplicar", () => {
    const m = L.nuevaPartida("tejo", [1, 2]);
    L.darPuntos(m, 1, 6);
    assert.equal(L.sumarJugador(m, 4), true);
    assert.equal(L.sumarJugador(m, 4), false);
    assert.equal(L.sumarJugador(m, 7), false);
    assert.deepEqual([...m.order], [1, 2, 4]);
    assert.equal(m.scores[4], 0);
    assert.equal(m.scores[1], 6);
  });
  test("clasificación con empates (1, 1, 3)", () => {
    const m = L.nuevaPartida("dardos", [1, 2, 3]);
    L.darPuntos(m, 1, 10); L.darPuntos(m, 2, 10); L.darPuntos(m, 3, 5);
    assert.deepEqual(plano(L.clasificacion(m).map(e => [e.slot, e.place])), [[1, 1], [2, 1], [3, 3]]);
  });
  test("partida de tejo simulada de principio a fin: los puntos cuadran", () => {
    const rnd = L.makeRng(2024), m = L.nuevaPartida("tejo", [1, 2, 3, 4]);
    const esperado = { 1: 0, 2: 0, 3: 0, 4: 0 };
    let ronda = [], e;
    do {
      const slot = L.jugadorActual(m);
      const { aim, power } = L.leerLanzamiento(rnd() * 0.8 - 0.4, -0.3 - rnd() * 0.6, 0.3 + rnd() * 1.5);
      const d = L.tejoDestino(aim, power), p = L.tejoPuntaje(d.x, d.z).points;
      L.darPuntos(m, slot, p); esperado[slot] += p;
      ronda.push({ slot, x: d.x, z: d.z });
      e = L.terminarLanzamiento(m, false);
      if (e.finRonda) {
        const i = L.tejoMano(ronda);
        if (i >= 0) { L.darPuntos(m, ronda[i].slot, 1); esperado[ronda[i].slot] += 1; }
        ronda = [];
      }
    } while (e.tipo !== "fin");
    assert.deepEqual({ ...m.scores }, esperado);
    assert.equal(L.clasificacion(m).length, 4);
  });
});
