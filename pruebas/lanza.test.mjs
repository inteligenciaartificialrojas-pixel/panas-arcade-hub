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
  test("el script de la página se puede interpretar y usa la voz compartida /assets/voz.js", () => {
    const scripts = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    assert.equal(scripts.length, 1);
    assert.doesNotThrow(() => new Function(scripts[0]));
    assert.match(HTML, /<script src="\/assets\/voz\.js"><\/script>/);
    assert.match(scripts[0], /CMVoz\.precargar\(/);
    assert.match(scripts[0], /CMVoz\.decir\(/);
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
  test("consejo con la cancha en movimiento: si el tejo quedó atrás, lanzar hacia donde va", () => {
    assert.match(L.consejo("tejo", { kind: "fuera", x: -1.6, z: ZB, lag: true }), /adelant/);
    assert.match(L.consejo("tejo", { kind: "greda", x: 0.8, z: ZB, lag: true }), /adelant/);
    assert.match(L.consejo("tejo", { kind: "corto", x: 0.8, z: 3, lag: true }), /más rápido/, "corto sigue pidiendo fuerza");
    assert.doesNotMatch(L.consejo("tejo", { kind: "fuera", x: -1.6, z: ZB, lag: false }), /adelant/);
  });
  test("puntaje del tejo colombiano: mecha 3, embocinada 6, moñona 9 (las dos en el mismo tiro), mano 1", () => {
    // moñona = el tejo queda en el bocín Y revienta una mecha en el mismo lanzamiento
    for (const i of [0, 1, 2, 3]) {
      const m = MECHAS[i], k = 0.2 / Math.hypot(m.x, m.z - ZB);  // a 0,2 m del centro, hacia esa mecha
      const r = L.tejoPuntaje(m.x * k, ZB + (m.z - ZB) * k);
      assert.deepEqual([r.kind, r.points, plano(r.mechas)], ["monona", 9, [i]]);
    }
    // la mano (1) se la lleva el más cercano dentro de la greda: un tejo embocinado le gana a uno a 0,3 m
    assert.equal(L.tejoMano([{ slot: 1, x: 0.3, z: ZB }, { slot: 2, x: 0.05, z: ZB }]), 1);
    // un tejo fuera de la caja nunca gana la mano, aunque esté más cerca en línea recta
    assert.equal(L.tejoMano([{ slot: 1, x: 1.0, z: ZB + 1.0 }, { slot: 2, x: 0, z: ZB - HALF - 0.05 }]), 0);
  });
});

describe("polas (modo fiesta) y modo sobrio", () => {
  const maxDa = (polas, sobrio = false) => {
    let m = 0;
    for (let s = 1; s <= 400; s++) for (const t of [0, 0.7, 1.9, 3.3, 5.1]) m = Math.max(m, Math.abs(L.desvioPolas(polas, s, sobrio, t).da));
    return m;
  };
  const mediaDa = polas => {
    let s = 0, n = 0;
    for (let i = 1; i <= 1500; i++) { s += Math.abs(L.desvioPolas(polas, i, false, i * 0.37).da); n++; }
    return s / n;
  };
  test("el temblor crece con las polas y tiene tope", () => {
    const serie = [0, 1, 2, 3, 4, 5, 6].map(n => mediaDa(n));
    assert.equal(serie[0], 0);
    serie.forEach((v, i) => { if (i) assert.ok(v > serie[i - 1], `polas ${i}: ${v} <= ${serie[i - 1]}`); });
    assert.ok(serie[6] > serie[1] * 4, `poco efecto: ${serie}`);
    // tope: 6 polas tiemblan exactamente igual que 30
    assert.equal(mediaDa(30), mediaDa(6));
    assert.equal(maxDa(30), maxDa(6));
    const P = L.POLAS, cota = P.VAIVEN + P.AZAR + P.HIPO_A;
    assert.ok(maxDa(50) <= cota + 1e-9, `máx ${maxDa(50)} > ${cota}`);
    assert.equal(L.polasNivel(3, false), 0.5);
    assert.equal(L.polasNivel(99, false), 1);
  });
  test("modo sobrio: cero temblor, cero hipo, con cualquier cantidad de polas", () => {
    assert.equal(maxDa(6, true), 0);
    for (let s = 1; s <= 300; s++) {
      const d = L.desvioPolas(9, s, true, s * 0.1);
      assert.deepEqual([d.da, d.dp, d.hip, d.nivel], [0, 0, false, 0]);
    }
    assert.equal(L.polasNivel(9, true), 0);
  });
  test("determinista: misma semilla y mismo instante = mismo desvío", () => {
    const a = L.desvioPolas(4, 1234, false, 2.5), b = L.desvioPolas(4, 1234, false, 2.5);
    assert.deepEqual(plano(a), plano(b));
    const distintos = new Set(Array.from({ length: 20 }, (_, i) => L.desvioPolas(4, i + 1, false, 2.5).da.toFixed(6)));
    assert.ok(distintos.size > 15, "la semilla no cambia nada");
  });
  test("el hipo: nunca con menos de 2 polas, y más seguido con más polas", () => {
    const hipos = polas => { let n = 0; for (let s = 1; s <= 3000; s++) if (L.desvioPolas(polas, s, false, 0).hip) n++; return n; };
    assert.equal(hipos(0), 0);
    assert.equal(hipos(1), 0);
    const h2 = hipos(2), h6 = hipos(6);
    assert.ok(h2 > 0 && h6 > h2, `h2=${h2} h6=${h6}`);
    assert.ok(h6 / 3000 <= L.POLAS.HIPO_PROB + 0.03);
  });
  test("el vaivén de la vista va de -1 a 1 y la puntería se va hacia donde se ladea", () => {
    let mn = 1, mx = -1;
    for (let t = 0; t < 60; t += 0.01) { const v = L.vaiven(t); mn = Math.min(mn, v); mx = Math.max(mx, v); }
    assert.ok(mn >= -1 && mx <= 1 && mx > 0.8 && mn < -0.8, `${mn} ${mx}`);
    // promediando el azar, el desvío sigue el vaivén
    const prom = t => { let s = 0; for (let i = 1; i <= 800; i++) s += L.desvioPolas(6, i, false, t).da; return s / 800; };
    const tDer = 0.83, tIzq = 2.5;  // vaivén ≈ +0,9 y ≈ -0,7
    assert.ok(L.vaiven(tDer) > 0.5 && L.vaiven(tIzq) < -0.5);
    assert.ok(prom(tDer) > 0.15 && prom(tIzq) < -0.1, `${prom(tDer)} ${prom(tIzq)}`);
  });
  test("con polas es más difícil pero nunca frustrante: el tejo siempre cae en la greda", () => {
    const { aim, power } = L.leerLanzamiento(0, -0.6, 0.9);  // un deslizamiento perfecto
    const tirar = polas => {
      const c = { dentro: 0, puntos: 0, embocina: 0 };
      for (let s = 1; s <= 600; s++) {
        const r = L.tejoLanzar(aim, power, { polas, semilla: s, t: s * 0.29, ronda: 1, tau: 0, mueve: false });
        if (r.sc.enCaja) c.dentro++;
        if (r.sc.kind === "embocinada" || r.sc.kind === "monona") c.embocina++;
        c.puntos += r.sc.points;
      }
      return c;
    };
    const sobrio = tirar(0), prendido = tirar(6), rascado = tirar(40);
    assert.equal(sobrio.embocina, 600, "sin polas el tiro perfecto siempre emboca");
    assert.ok(prendido.puntos < sobrio.puntos * 0.8, `con 6 polas casi no cambia: ${prendido.puntos} vs ${sobrio.puntos}`);
    assert.ok(prendido.embocina > 100, "con polas todavía se puede embocinar");
    assert.equal(prendido.dentro, 600, "con el tope de polas un buen tiro igual cae en la greda");
    assert.deepEqual(rascado, prendido, "más de 6 polas no empeora nada (tope)");
  });
  test("tejoLanzar es determinista y en modo sobrio con la cancha quieta es igual a tejoDestino", () => {
    const op = { polas: 4, semilla: 77, t: 1.3, ronda: 3, tau: 2.2, mueve: true };
    assert.deepEqual(plano(L.tejoLanzar(0.2, 0.6, op)), plano(L.tejoLanzar(0.2, 0.6, op)));
    for (const [aim, power] of [[0, 0.5], [0.4, 0.3], [-0.7, 0.9]]) {
      const r = L.tejoLanzar(aim, power, { polas: 5, sobrio: true, semilla: 3, ronda: 4, tau: 1, mueve: false });
      const d = L.tejoDestino(aim, power);
      assert.ok(cerca(r.x, d.x) && cerca(r.z, d.z) && r.ox === 0 && cerca(r.lx, d.x));
      assert.equal(r.hip, false);
    }
  });
  test("bolos y dardos también tiemblan con polas (y se recortan a rangos válidos)", () => {
    const a = L.aplicarPolas(0.95, 0.98, { polas: 6, semilla: 9, t: 0.83 });
    assert.ok(a.aim <= 1 && a.aim >= -1 && a.power >= 0 && a.power <= 1);
    const s0 = L.dardoLanzar(0, 0.5, { polas: 0, semilla: 1 }), s6 = new Set();
    for (let s = 1; s <= 50; s++) s6.add(L.dardoLanzar(0, 0.5, { polas: 6, semilla: s, t: s }).x.toFixed(4));
    assert.equal(s0.sc.points, 50);
    assert.ok(s6.size > 40, "los dardos con polas no varían");
  });
});

describe("el blanco se mueve", () => {
  test("quieto si la opción está apagada o el juego no tiene movimiento", () => {
    for (let t = 0; t < 20; t += 0.7) {
      assert.equal(L.objetivoX("tejo", 4, t, false), 0);
      assert.equal(L.objetivoX("bolos", 4, t, true), 0);
    }
    assert.equal(L.objetivoX("dardos", 1, 3.3, true), 0, "dardos: la primera ronda es quieta");
  });
  test("cada ronda más lejos y más rápido, con tope en la última fila", () => {
    for (const juego of ["tejo", "dardos"]) {
      const vel = r => { const { amp, per } = L.objetivoMov(juego, r, true); return 2 * Math.PI * amp / per; };
      const amp = r => L.objetivoMov(juego, r, true).amp;
      for (let r = 2; r <= 4; r++) {
        assert.ok(vel(r) > vel(r - 1), `${juego} ronda ${r}: no acelera`);
        assert.ok(amp(r) >= amp(r - 1));
      }
      assert.equal(vel(9), vel(4), "tope");
      for (let r = 1; r <= 5; r++) for (let t = 0; t < 30; t += 0.13) {
        assert.ok(Math.abs(L.objetivoX(juego, r, t, true)) <= amp(r) + 1e-12);
      }
    }
    assert.ok(L.objetivoMov("tejo", 4, true).amp + L.TEJO.HALF + 0.16 < 2.9, "la cancha se sale del pasillo");
  });
  test("la velocidad es la derivada de la posición", () => {
    for (const t of [0, 1.1, 2.7, 5.5]) {
      const h = 1e-5, num = (L.objetivoX("tejo", 3, t + h, true) - L.objetivoX("tejo", 3, t - h, true)) / (2 * h);
      assert.ok(cerca(num, L.objetivoVel("tejo", 3, t, true), 1e-6));
    }
  });
  test("al cambiar de ronda no salta: misma posición y mismo sentido", () => {
    for (const juego of ["tejo", "dardos"]) for (let r = 1; r <= 4; r++) for (let t = 0; t < 12; t += 0.37) {
      const x = L.objetivoX(juego, r, t, true), v = L.objetivoVel(juego, r, t, true);
      const t2 = L.objetivoRefase(juego, r, r + 1, t, true);
      assert.ok(cerca(L.objetivoX(juego, r + 1, t2, true), x, 1e-9), `${juego} r${r} t=${t}`);
      if (Math.abs(v) > 1e-6) assert.equal(Math.sign(L.objetivoVel(juego, r + 1, t2, true)), Math.sign(v));
    }
  });
  test("el puntaje se mide desde donde está la cancha cuando cae el tejo", () => {
    const { power } = L.leerLanzamiento(0, -0.6, 0.9);
    for (let i = 0; i < 40; i++) {
      const tau = i * 0.31, r = L.tejoLanzar(0.1, power, { ronda: 4, tau, mueve: true, semilla: i });
      assert.ok(cerca(r.tCae, tau + r.f.T / L.TEJO.VEL));
      assert.ok(cerca(r.ox, L.objetivoX("tejo", 4, r.tCae, true)));
      assert.ok(cerca(r.lx, r.x - r.ox));
      assert.deepEqual(plano(r.sc), plano(L.tejoPuntaje(r.lx, r.z)));
    }
  });
  test("apuntarle a donde va a estar la cancha emboca; apuntarle a donde está, en la ronda rápida, no", () => {
    const { power } = L.leerLanzamiento(0, -0.6, 0.9);
    let adelantado = 0, quieto = 0, n = 0;
    for (let i = 0; i < 120; i++) {
      const tau = i * 0.173, op = { ronda: 4, tau, mueve: true, semilla: i };
      const futuro = L.objetivoX("tejo", 4, tau + 1.5, true) / 1.6, ahora = L.objetivoX("tejo", 4, tau, true) / 1.6;
      const a = L.tejoLanzar(futuro, power, op), b = L.tejoLanzar(ahora, power, op);
      if (["embocinada", "monona"].includes(a.sc.kind)) adelantado++;
      if (["embocinada", "monona"].includes(b.sc.kind)) quieto++;
      n++;
    }
    assert.ok(adelantado / n > 0.95, `adelantado ${adelantado}/${n}`);
    assert.ok(quieto / n < 0.5, `sin adelantarse emboca demasiado: ${quieto}/${n}`);
    // justo en el centro y a toda velocidad: sin adelantarse no emboca
    const r = L.tejoLanzar(0, power, { ronda: 4, tau: 0, mueve: true });
    assert.ok(!["embocinada", "monona"].includes(r.sc.kind), r.sc.kind);
    assert.ok(r.vel > 0 && r.lx < 0, "la cancha iba a la derecha y el tejo quedó atrás");
  });
  test("dardos: el puntaje se mide desde la diana en el momento en que llega el dardo", () => {
    for (let i = 0; i < 20; i++) {
      const tau = i * 0.41, r = L.dardoLanzar(0.2, 0.5, { ronda: 3, tau, mueve: true });
      assert.ok(cerca(r.ox, L.objetivoX("dardos", 3, tau + L.DARDOS.T / L.DARDOS.VEL, true)));
      assert.deepEqual(plano(r.sc), plano(L.dardoPuntaje(r.lx, r.y)));
    }
    const quieta = L.dardoLanzar(0.3, 0.6, { ronda: 4, tau: 2, mueve: false }), d = L.dardoDestino(0.3, 0.6);
    assert.ok(cerca(quieta.x, d.x) && cerca(quieta.y, d.y) && quieta.ox === 0);
  });
});

describe("dichos", () => {
  const D = L.DICHOS;
  const todos = Object.values(D).flat();
  test("los pedidos por la familia están, y todos son exclamaciones cortas", () => {
    for (const t of ["¡Uy, acabó con el nido de la perra!", "¡Ese tejo llegó hasta Girardot!", "¡Le falta pola, mijo!", "¡Uy, por un pelito!",
      "¡MECHAAA!", "¡Embocinada, papá!", "¡MOÑONA! ¡Qué berraquera!", "¡Le toca {a}, hágale pues!", "¡Otra polita!"]) {
      assert.ok(todos.includes(t), `falta «${t}»`);
    }
    for (const t of todos) {
      assert.ok(t.startsWith("¡") && t.length <= 60, t);
    }
  });
  test("aptos para la familia (nada más fuerte que «nido de la perra»)", () => {
    const groserias = /\b(mierda|puta|put[oa]s?|hijueputa|marica|gonorrea|chimba|verga|culo|carajo|malparid|jueputa|coño|joder)\b/i;
    for (const t of todos) assert.doesNotMatch(t, groserias, t);
  });
  test("en modo sobrio no se habla de trago", () => {
    const trago = /pola|polita|fría|destap|\bsalud\b|trago|borrach|prendid|guaro|cerveza/i;
    for (const cat of Object.keys(D)) {
      if (cat.endsWith("Polas")) continue;
      for (const t of L.dichosDe(cat, false)) assert.doesNotMatch(t, trago, `${cat}: ${t}`);
    }
    assert.deepEqual(plano(L.dichosDe("ronda", false)), []);
    assert.ok(L.dichosDe("lejos", true).includes("¡Le falta pola, mijo!"));
    assert.ok(!L.dichosDe("lejos", false).includes("¡Le falta pola, mijo!"));
  });
  test("elegir: determinista con la misma semilla, variado y sin repetir los recientes", () => {
    const seq = s => { const r = L.makeRng(s); return Array.from({ length: 10 }, () => L.elegirDicho("lejos", r, [], true)); };
    assert.deepEqual(seq(42), seq(42));
    assert.ok(new Set(seq(42)).size >= 5, "poca variedad");
    const r = L.makeRng(7), recientes = [];
    for (let i = 0; i < 40; i++) {
      const d = L.elegirDicho("cerca", r, recientes, true);
      assert.ok(!recientes.slice(-6).includes(d), `repitió «${d}»`);
      recientes.push(d);
    }
    // si todos son recientes, igual dice algo
    assert.ok(D.nadieMano.includes(L.elegirDicho("nadieMano", Math.random, D.nadieMano, true)));
    assert.equal(L.elegirDicho("no-existe", Math.random, [], true), "");
  });
  test("nombres con su artículo: «al Oso», «a la Ardilla»", () => {
    assert.equal(L.rellenarDicho("¡Le toca {a}, hágale pues!", 2), "¡Le toca a la Ardilla, hágale pues!");
    assert.equal(L.rellenarDicho("¡Le toca {a}, hágale pues!", 1), "¡Le toca al Oso, hágale pues!");
    assert.equal(L.rellenarDicho("¡{El} se lleva la mano!", 2), "¡La Ardilla se lleva la mano!");
    assert.equal(L.rellenarDicho("¡Con toda, {n}!", 4), "¡Con toda, Burro!");
    assert.equal(L.rellenarDicho("¡Abran cancha, que ahí viene {el}!", 3), "¡Abran cancha, que ahí viene el Ratón!");
  });
  test("texto para la voz: sin emojis y sin gritos en mayúsculas (la voz los deletrearía)", () => {
    assert.equal(L.paraVoz("¡MECHAAA! 💥"), "¡Mechaaa!");
    assert.equal(L.paraVoz("¡MOÑONA! ¡Qué berraquera!"), "¡Moñona! ¡Qué berraquera!");
    assert.equal(L.paraVoz("🍺×3  ¡Salud!"), "3 ¡Salud!");
    assert.equal(L.paraVoz("¡Le toca a la Ardilla, hágale pues!"), "¡Le toca a la Ardilla, hágale pues!");
  });
  test("lista para precargar la voz: todas las frases, sin plantillas, sin repetir y caben en una precarga (≤ 200)", () => {
    const lista = L.listaDichos(true);
    assert.ok(lista.length > 100 && lista.length <= 200, `${lista.length}`);
    assert.equal(new Set(lista).size, lista.length);
    for (const t of lista) { assert.doesNotMatch(t, /[{}]/); assert.equal(t, L.paraVoz(t)); }
    for (const t of ["¡Uy, acabó con el nido de la perra!", "¡Le toca a la Ardilla, hágale pues!", "¡Le toca al Burro, hágale pues!",
      "¡Mechaaa!", "¡Moñona! ¡Qué berraquera!", "¡La mano es para el Ratón!", "Tejo"]) assert.ok(lista.includes(t), t);
    assert.ok(!lista.some(t => /se celebra/.test(t)), "los de celebrar solo van en la pantalla");
    assert.ok(L.listaDichos(false).length < lista.length);
  });
  test("qué dicho corresponde a cada tejo", () => {
    const { ZB, HALF, MECHAS } = L.TEJO;
    const cat = (x, z) => L.dichoTejo(L.tejoPuntaje(x, z), x, z);
    assert.equal(cat(0, ZB), "embocinada");
    assert.equal(cat(MECHAS[1].x, MECHAS[1].z), "mecha");
    assert.equal(cat(0, ZB - 0.2), "monona");
    assert.equal(cat(0.35, ZB + 0.25), "cerca");           // en la greda, rozando
    assert.equal(cat(0.95, ZB + 0.95), "greda");           // en la greda, lejos del bocín
    assert.equal(cat(0, ZB - HALF - 0.15), "afuera");      // se salió por poquito
    assert.equal(cat(0, ZB - HALF - 1.2), "lejos");        // «¡acabó con el nido de la perra!»
    assert.equal(cat(HALF + 0.8, ZB), "lejos");
    assert.equal(L.dichoDardos(50), "diana");
    assert.equal(L.dichoDardos(25), "cercaDardos");
    assert.equal(L.dichoDardos(0), "lejosDardos");
    assert.equal(L.dichoDardos(10), "");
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
    assert.deepEqual([...L.nuevaPartida("tejo", [3, 1, 3, 13, 0, 2.5]).order], [1, 3]);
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
    assert.equal(L.sumarJugador(m, 13), false);
    assert.deepEqual([...m.order], [1, 2, 4]);
    assert.equal(L.sumarJugador(m, 12), true, "el Pulpo (J12) también puede entrar a mitad de partida");
    assert.equal(m.scores[4], 0);
    assert.equal(m.scores[1], 6);
  });
  test("opciones: con polas y cancha que se mueve por defecto; modo sobrio a pedido", () => {
    const m = L.nuevaPartida("tejo", [1, 2]);
    assert.deepEqual(plano(m.op), { polas: true, mueve: true, nivel: "normal" });
    assert.deepEqual({ ...m.polas }, { 1: 0, 2: 0 });
    assert.deepEqual(plano(L.nuevaPartida("tejo", [1], [1], { polas: false, mueve: false, nivel: "facil" }).op), { polas: false, mueve: false, nivel: "facil" });
    assert.equal(L.nuevaPartida("tejo", [1], [1], { nivel: "rarísimo" }).op.nivel, "normal");
  });
  test("polas: una para cada uno al terminar la ronda, y una de premio por embocinar (nada en modo sobrio)", () => {
    const m = L.nuevaPartida("tejo", [1, 3]);
    assert.deepEqual(plano(L.polasRonda(m)), [1, 3]);
    assert.deepEqual({ ...m.polas }, { 1: 1, 3: 1 });
    assert.equal(L.polasCelebrar(m, 3), 2);
    const s = L.nuevaPartida("tejo", [1, 3], [1, 3], { polas: false });
    assert.deepEqual(plano(L.polasRonda(s)), []);
    assert.equal(L.polasCelebrar(s, 1), 0);
    assert.deepEqual({ ...s.polas }, { 1: 0, 3: 0 });
  });
  test("quien entra a mitad de partida llega sobrio (0 polas)", () => {
    const m = L.nuevaPartida("tejo", [1, 2]);
    L.polasRonda(m); L.polasRonda(m);
    L.sumarJugador(m, 4);
    assert.equal(m.polas[4], 0);
    assert.equal(m.polas[1], 2);
  });
  test("tejo: 4 rondas", () => { assert.equal(L.JUEGOS.tejo.rounds, 4); });
  test("partida de tejo con polas y cancha que se mueve: los puntos cuadran y nada se vuelve NaN", () => {
    const rnd = L.makeRng(99), m = L.nuevaPartida("tejo", [1, 2, 3]);
    const esperado = { 1: 0, 2: 0, 3: 0 };
    let ronda = [], e, tau = 0, t = 0, n = 0;
    do {
      const slot = L.jugadorActual(m);
      const { aim, power } = L.leerLanzamiento(rnd() * 0.8 - 0.4, -0.3 - rnd() * 0.6, 0.3 + rnd() * 1.5);
      const r = L.tejoLanzar(aim, power, { polas: m.polas[slot], semilla: n + 1, t, ronda: m.round, tau, mueve: m.op.mueve });
      for (const v of [r.x, r.z, r.ox, r.lx, r.f.T]) assert.ok(Number.isFinite(v));
      L.darPuntos(m, slot, r.sc.points); esperado[slot] += r.sc.points;
      if (r.sc.points >= 6) L.polasCelebrar(m, slot);
      ronda.push(r.sc.enCaja ? { slot, x: r.lx, z: r.z } : null);
      tau += 4 + rnd() * 3; t += 5; n++;
      const vieja = m.round;
      e = L.terminarLanzamiento(m, false);
      if (e.finRonda) {
        const i = L.tejoMano(ronda);
        if (i >= 0) { L.darPuntos(m, ronda[i].slot, 1); esperado[ronda[i].slot] += 1; }
        ronda = [];
        if (e.tipo !== "fin") { L.polasRonda(m); tau = L.objetivoRefase("tejo", vieja, m.round, tau, true); }
      }
    } while (e.tipo !== "fin");
    assert.equal(n, 3 * 3 * 4);
    assert.deepEqual({ ...m.scores }, esperado);
    for (const s of [1, 2, 3]) assert.ok(m.polas[s] >= 3, `polas ${s}: ${m.polas[s]}`);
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

describe("dificultad: viento", () => {
  test("tres niveles; Fácil siempre en calma, Normal hasta «Viento» (2), Experto entre «Brisa» y «Ventarrón» (1-3)", () => {
    assert.deepEqual(plano(L.NIVEL_IDS), ["facil", "normal", "experto"]);
    const cuenta = nivel => { const c = [0, 0, 0, 0]; for (let s = 0; s < 400; s++) c[L.vientoNuevo(nivel, s).fuerza]++; return c; };
    assert.deepEqual(cuenta("facil"), [400, 0, 0, 0]);
    const n = cuenta("normal"), e = cuenta("experto");
    assert.equal(n[3], 0); assert.ok(n[0] > 30 && n[1] > 100 && n[2] > 80, JSON.stringify(n));
    assert.equal(e[0], 0); assert.ok(e[1] > 60 && e[2] > 60 && e[3] > 60, JSON.stringify(e));
    assert.equal(L.nivelDe("nada").id, "normal");
  });
  test("determinista con la semilla, con dirección legible (8 rumbos) y vector = fuerza", () => {
    for (let s = 0; s < 200; s++) {
      const a = L.vientoNuevo("experto", s), b = L.vientoNuevo("experto", s);
      assert.deepEqual(plano(a), plano(b));
      assert.ok([0, 45, 90, 135, 180, 225, 270, 315].includes(a.grados), a.grados);
      assert.ok(cerca(Math.hypot(a.x, a.z), a.fuerza, 0.01), JSON.stringify(a));
      assert.equal(a.nombre, L.VIENTO.NOMBRES[a.fuerza]);
    }
    const lados = Array.from({ length: 300 }, (_, s) => L.vientoNuevo("normal", s)).filter(w => w.fuerza);
    assert.ok(lados.filter(w => Math.abs(w.x) > 0.5).length > lados.length * 0.6, "casi siempre sopla de lado (lo que más se nota)");
  });
  test("Normal: el mismo viento en todo el turno; cambia de un turno a otro. Experto: cambia en cada tiro", () => {
    const base = 4242;
    for (let idx = 0; idx < 6; idx++) {
      const t0 = L.vientoDe("normal", base, 1, idx, 0);
      for (let tiro = 1; tiro < 3; tiro++) assert.deepEqual(plano(L.vientoDe("normal", base, 1, idx, tiro)), plano(t0));
    }
    const turnos = new Set(Array.from({ length: 12 }, (_, i) => JSON.stringify(plano(L.vientoDe("normal", base, 1 + (i % 3), i, 0)))));
    assert.ok(turnos.size >= 4, `poca variedad entre turnos: ${turnos.size}`);
    const tiros = new Set(Array.from({ length: 9 }, (_, t) => JSON.stringify(plano(L.vientoDe("experto", base, 1, 0, t)))));
    assert.ok(tiros.size >= 4, `en Experto casi siempre cambia: ${tiros.size}`);
    assert.equal(L.vientoDe("facil", base, 3, 2, 1).fuerza, 0);
    const m = L.nuevaPartida("tejo", [1, 2], [1, 2], { nivel: "experto", semilla: base });
    assert.deepEqual(plano(L.vientoActual(m)), plano(L.vientoDe("experto", base, 1, 0, 0)));
  });
  test("en palabras: «hacia la derecha», «en contra», «a favor y hacia la izquierda»", () => {
    assert.equal(L.vientoTexto({ fuerza: 0, x: 0, z: 0 }), "Sin viento");
    assert.equal(L.vientoTexto({ fuerza: 2, x: 2, z: 0 }), "hacia la derecha");
    assert.equal(L.vientoTexto({ fuerza: 1, x: 0, z: -1 }), "en contra");
    assert.equal(L.vientoTexto({ fuerza: 3, x: -2.1, z: 2.1 }), "a favor y hacia la izquierda");
  });
  test("tejo: el viento corre el tejo de forma predecible (20 cm de lado por punto, 15 cm a favor/en contra)", () => {
    const lejos = { ronda: 1 }, aim = -0.6, power = 0.2;  // lejos del bocín (sin imán): el corrimiento es exacto
    const quieto = L.tejoLanzar(aim, power, lejos);
    for (const f of [1, 2, 3]) {
      const der = L.tejoLanzar(aim, power, { ...lejos, viento: { x: f, z: 0 } });
      const izq = L.tejoLanzar(aim, power, { ...lejos, viento: { x: -f, z: 0 } });
      assert.ok(cerca(der.x - quieto.x, 0.2 * f, 1e-9), `fuerza ${f}: ${der.x - quieto.x}`);
      assert.ok(cerca(quieto.x - izq.x, 0.2 * f, 1e-9));
      const favor = L.tejoLanzar(aim, power, { ...lejos, viento: { x: 0, z: f } });
      assert.ok(cerca(favor.z - quieto.z, 0.15 * f, 1e-9), "a favor llega más lejos");
      assert.ok(cerca(der.dv, 0.2 * f, 1e-12));
    }
    const op = { polas: 4, semilla: 77, t: 3.3, viento: { x: 2, z: -1 }, efecto: 0.4 };
    assert.deepEqual(plano(L.tejoLanzar(0.1, 0.5, op)), plano(L.tejoLanzar(0.1, 0.5, op)));
  });
  test("tejo: con «Viento» de lado un tiro derecho pierde el bocín; apuntando contra el viento vuelve a embocinar", () => {
    const w = { x: 2, z: 0 };
    const derecho = L.tejoLanzar(0, 0.5, { viento: w });
    assert.ok(derecho.lx > L.TEJO.RB, `el viento lo sacó del bocín: ${derecho.lx}`);
    const contra = L.tejoLanzar(-0.4 / (1.6 * 0.65), 0.5, { viento: w });  // con ayuda 0,35: 1,6·0,65·aim = -0,4
    assert.ok(Math.abs(contra.lx) < L.TEJO.RB, `contra el viento: ${contra.lx}`);
    assert.ok(contra.sc.points >= 6, contra.sc.kind);
  });
  test("tejo: en Experto la ayuda es la mitad (un tiro torcido queda más lejos que en Normal)", () => {
    const normal = L.tejoLanzar(0.5, 0.85, { ayuda: 1 }), experto = L.tejoLanzar(0.5, 0.85, { ayuda: L.NIVELES.experto.ayuda });
    assert.ok(Math.hypot(experto.lx, experto.z - L.TEJO.ZB) > Math.hypot(normal.lx, normal.z - L.TEJO.ZB) + 0.2);
    assert.equal(L.NIVELES.facil.ayuda, 1); assert.equal(L.NIVELES.normal.ayuda, 1);
  });
  test("dardos: el viento corre el dardo de lado y en contra lo baja", () => {
    const q = L.dardoLanzar(0, 0.5, {});
    const der = L.dardoLanzar(0, 0.5, { viento: { x: 2, z: 0 } });
    const contra = L.dardoLanzar(0, 0.5, { viento: { x: 0, z: -2 } });
    assert.ok(cerca(der.x - q.x, 0.24, 1e-9));
    assert.ok(cerca(contra.y - q.y, -0.1, 1e-9));
    assert.ok(der.sc.points < q.sc.points, "el viento le quita la diana a un tiro perfecto");
    const comp = L.dardoLanzar(-0.24 / (1.1 * 0.65), 0.5, { viento: { x: 2, z: 0 } });
    assert.equal(comp.sc.points, 50, "apuntando contra el viento vuelve a la diana");
  });
  test("bolos: el viento empuja la bola de lado y la deja más lejos del bolsillo; el gancho contra el viento ayuda", () => {
    const sinV = L.bolosNuevo(TODOS, 0, 0.6, 5), conV = L.bolosNuevo(TODOS, 0, 0.6, 5, { viento: { x: 2 } });
    L.bolosSimular(sinV); L.bolosSimular(conV);
    assert.ok(conV.ball.maxX > sinV.ball.maxX + 0.15, `${conV.ball.maxX}`);
    const prom = ex => { let s = 0; for (let i = 1; i <= 150; i++) s += L.bolosSimular(L.bolosNuevo(TODOS, 0.15, 0.6, i, ex)); return s / 150; };
    const calma = prom({}), viento = prom({ viento: { x: 2 } }), contra = prom({ viento: { x: 2 }, efecto: -1 });
    assert.ok(viento < calma - 0.5, `viento ${viento} vs calma ${calma}`);
    assert.ok(contra > viento + 0.3, `el gancho contra el viento ayuda: ${contra} vs ${viento}`);
  });
  test("consejo con viento: si el tiro se fue hacia donde sopla, pide apuntar al otro lado (y curva si se puede)", () => {
    assert.match(L.consejo("tejo", { kind: "fuera", x: 1.5, z: 7, vx: 2, curva: true }), /viento lo corrió a la derecha.*izquierda.*curva/);
    assert.doesNotMatch(L.consejo("tejo", { kind: "fuera", x: 1.5, z: 7, vx: 2, curva: false }), /curva/);
    assert.match(L.consejo("tejo", { kind: "fuera", x: -1.5, z: 7, vx: 2 }), /izquierda: desliza/, "se fue contra el viento: el consejo de siempre");
    assert.match(L.consejo("dardos", { points: 5, x: -0.6, y: 0, vx: -1 }), /viento lo corrió a la izquierda/);
    assert.match(L.consejo("bolos", { knocked: 4, aim: 0, salida: 0.3, vx: 2 }), /viento/);
    assert.equal(L.consejo("tejo", { kind: "embocinada", x: 0, z: 7, vx: 3 }), null);
  });
});

describe("dificultad: efecto (curva)", () => {
  test("leer la curva del celular: zona muerta, signo y tope; en Fácil no hay efecto", () => {
    assert.equal(L.leerEfecto(0, "normal"), 0);
    assert.equal(L.leerEfecto(0.25, "normal"), 0, "un trazo normal del pulgar no da efecto");
    assert.equal(L.leerEfecto(-0.25, "normal"), 0);
    assert.ok(L.leerEfecto(0.7, "normal") > 0.4 && L.leerEfecto(0.7, "normal") < 1);
    assert.equal(L.leerEfecto(2, "normal"), 1); assert.equal(L.leerEfecto(-2, "experto"), -1);
    assert.equal(L.leerEfecto(1, "facil"), 0);
    for (const v of [undefined, null, "x", NaN]) assert.equal(L.leerEfecto(v, "normal"), 0);
  });
  test("curva de un trazo: recto = 0; termina girando a la derecha = +; a la izquierda = −", () => {
    const recto = Array.from({ length: 12 }, (_, i) => [0, -i * 20]);
    assert.ok(Math.abs(L.curvaDeTrazo(recto)) < 1e-9);
    const arco = sgn => Array.from({ length: 20 }, (_, i) => { const a = i / 19 * 1.2; return [sgn * 150 * (1 - Math.cos(a)), -150 * Math.sin(a)]; });
    assert.ok(L.curvaDeTrazo(arco(1)) > 0.6, `${L.curvaDeTrazo(arco(1))}`);
    assert.ok(L.curvaDeTrazo(arco(-1)) < -0.6);
    assert.ok(cerca(L.curvaDeTrazo(arco(1)), -L.curvaDeTrazo(arco(-1)), 1e-9));
    assert.equal(L.curvaDeTrazo([[0, 0], [0, -5], [0, -10]]), 0, "muy pocos puntos");
    assert.equal(L.curvaDeTrazo([[0, 0], [1, -2], [2, -4], [3, -6]]), 0, "muy corto");
    assert.equal(L.curvaDeTrazo("nada"), 0);
  });
  test("forma del vuelo: el efecto primero abre al otro lado y luego vuelve; al final suma viento + efecto", () => {
    assert.equal(L.desvioVuelo(0, 0.3, 0.5), 0);
    assert.ok(cerca(L.desvioVuelo(1, 0.3, 0.5), 0.8));
    assert.ok(L.desvioVuelo(0.3, 0, 1) < -0.2, "con efecto a la derecha sale primero a la izquierda");
    assert.ok(L.desvioVuelo(0.3, 1, 0) > 0, "el viento empuja siempre para su lado");
  });
  test("tejo: el efecto corre el tejo 55 cm y el vuelo se ve en curva, terminando justo donde cae", () => {
    const q = L.tejoLanzar(-0.6, 0.2, {}), e = L.tejoLanzar(-0.6, 0.2, { efecto: 1 });
    assert.ok(cerca(e.x - q.x, 0.55, 1e-9));
    const f = e.f;
    const p0 = L.tejoPos(f, 0), p1 = L.tejoPos(f, f.T);
    assert.ok(cerca(p0.x, 0) && cerca(p0.z, 0) && cerca(p0.y, L.TEJO.Y0));
    assert.ok(cerca(p1.x, e.x) && cerca(p1.z, e.z) && p1.y < 1e-9);
    const kMid = 0.3, recta = e.x * kMid;  // a la mitad del vuelo va a la izquierda de la línea recta (abre al otro lado)
    assert.ok(L.tejoPos(f, f.T * kMid).x < recta - 0.1);
    const w = L.tejoLanzar(0, 0.4, { viento: { x: -1, z: 2 } });
    const fin = L.tejoPos(w.f, w.f.T);
    assert.ok(cerca(fin.x, w.x) && cerca(fin.z, w.z));
  });
  test("tejo: la curva contra el viento salva el tiro (Viento a la derecha + efecto a la izquierda = embocinada)", () => {
    const w = { x: 2, z: 0 };
    const sin = L.tejoLanzar(0, 0.5, { viento: w }), con = L.tejoLanzar(0, 0.5, { viento: w, efecto: -0.75 });
    assert.ok(Math.abs(con.lx) < Math.abs(sin.lx));
    assert.ok(con.sc.points >= 6, con.sc.kind);
  });
  test("dardos: el efecto corre el dardo y el vuelo termina clavado en el destino", () => {
    const q = L.dardoLanzar(0, 0.5, {}), e = L.dardoLanzar(0, 0.5, { efecto: -1, viento: { x: 1, z: 1 } });
    assert.ok(cerca(e.x - q.x, 0.12 - 0.32, 1e-9));
    const d = { x: e.x, y: e.y, dv: e.dv, de: e.de, dy: e.dy };
    const fin = L.dardoPos(d, L.DARDOS.T);
    assert.ok(cerca(fin.x, e.x) && cerca(fin.y, e.y) && cerca(fin.scale, 1));
    assert.ok(L.dardoPos(d, L.DARDOS.T * 0.3).x > L.dardoPos({ x: e.x, y: e.y }, L.DARDOS.T * 0.3).x, "abre al otro lado");
  });
  test("bolos: con gancho la bola sale hacia un lado y se cierra hacia el otro (determinista)", () => {
    for (const e of [1, -1]) {
      const s = L.bolosNuevo(TODOS, 0, 0.6, 9, { efecto: e }), s2 = L.bolosNuevo(TODOS, 0, 0.6, 9, { efecto: e });
      const xs = [];
      while (!s.done) { L.bolosPaso(s, L.BOLOS.DT); if (s.ball.z < L.BOLOS.L) xs.push(s.ball.x); }
      L.bolosSimular(s2);
      assert.deepEqual(s.pins.map(p => p.state), s2.pins.map(p => p.state));
      const abre = e > 0 ? Math.min(...xs) : Math.max(...xs), cierra = xs[xs.length - 1];
      assert.ok(e * abre < -0.1, `e=${e}: primero abre (${abre})`);
      assert.ok(e * cierra > 0.1, `e=${e}: luego se cierra (${cierra})`);
      assert.ok(Math.max(...xs.map(Math.abs)) <= L.BOLOS.HALF, "nunca se sale de la pista");
    }
  });
  test("una partida en Experto con viento, efecto y polas: todo determinista y sin NaN", () => {
    const juega = () => {
      const rnd = L.makeRng(5), m = L.nuevaPartida("dardos", [1, 2, 3, 4, 5], [], { nivel: "experto", semilla: 99 });
      const out = [];
      let e;
      do {
        const slot = L.jugadorActual(m), w = L.vientoActual(m);
        const { aim, power } = L.leerLanzamiento(rnd() * 0.8 - 0.4, -0.3 - rnd() * 0.6, 0.3 + rnd() * 1.5);
        const r = L.dardoLanzar(aim, power, { polas: m.polas[slot], semilla: out.length + 1, t: out.length, ronda: m.round, tau: out.length * 3,
          mueve: true, viento: w, efecto: L.leerEfecto(rnd() * 2 - 1, "experto"), ayuda: L.NIVELES.experto.ayuda });
        for (const v of [r.x, r.y, r.lx]) assert.ok(Number.isFinite(v));
        L.darPuntos(m, slot, r.sc.points); out.push(r.sc.points);
        e = L.terminarLanzamiento(m, false);
        if (e.finRonda && e.tipo !== "fin") L.polasRonda(m);
      } while (e.tipo !== "fin");
      return { out, scores: { ...m.scores } };
    };
    const a = juega(), b = juega();
    assert.deepEqual(a, b);
    assert.equal(a.out.length, 5 * 3 * 3, "5 jugadores: 3 rondas");
  });
});

describe("12 jugadores", () => {
  test("los 12 puestos son los mismos de /assets/jugadores.js (nombre, avatar, color y artículo)", () => {
    const js = fs.readFileSync(path.join(RAIZ, "assets", "jugadores.js"), "utf8");
    const filas = [...js.matchAll(/\["([^"]+)", "([^"]+)", "(#[0-9a-f]{6})", "#[0-9a-f]{6}", "(el|la)"\]/g)];
    assert.equal(filas.length, 12);
    filas.forEach(([, nombre, emo, color, art], i) => {
      assert.deepEqual(plano(L.JUGADORES[i + 1]), { slot: i + 1, name: nombre, emo, color, art });
    });
    assert.equal(L.MAX_JUG, 12);
    assert.match(HTML, /<script src="\/assets\/jugadores\.js"><\/script>/);
  });
  test("partida con los 12: orden 1-12, sin repetidos, y menos rondas para que no se alargue", () => {
    const todos = Array.from({ length: 12 }, (_, i) => 12 - i);
    const m = L.nuevaPartida("tejo", [...todos, 5, 5]);
    assert.deepEqual([...m.order], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    assert.equal(m.rounds, 2);
    for (const [n, tejo, bolos] of [[1, 4, 5], [4, 4, 5], [5, 3, 3], [8, 3, 3], [9, 2, 2], [12, 2, 2]]) {
      assert.equal(L.rondasPara("tejo", n), tejo, `tejo ${n}`);
      assert.equal(L.rondasPara("dardos", n), tejo, `dardos ${n}`);
      assert.equal(L.rondasPara("bolos", n), bolos, `bolos ${n}`);
    }
  });
  test("tejo con 12: termina tras 11 × 3 × 2 lanzamientos (uno desconectado), la mano y los puntos cuadran", () => {
    const rnd = L.makeRng(1212), slots = Array.from({ length: 12 }, (_, i) => i + 1);
    const conectados = slots.filter(s => s !== 7);  // el Conejo se desconectó
    const m = L.nuevaPartida("tejo", slots, conectados, { nivel: "normal", semilla: 3 });
    const esperado = Object.fromEntries(slots.map(s => [s, 0]));
    let ronda = [], e, n = 0;
    do {
      const slot = L.jugadorActual(m);
      assert.notEqual(slot, 7);
      const { aim, power } = L.leerLanzamiento(rnd() * 0.8 - 0.4, -0.3 - rnd() * 0.6, 0.3 + rnd() * 1.5);
      const r = L.tejoLanzar(aim, power, { viento: L.vientoActual(m), efecto: L.leerEfecto(rnd() * 2 - 1, "normal"), ronda: m.round });
      L.darPuntos(m, slot, r.sc.points); esperado[slot] += r.sc.points;
      ronda.push(r.sc.enCaja ? { slot, x: r.lx, z: r.z } : null);
      n++;
      e = L.terminarLanzamiento(m, false, conectados);
      if (e.finRonda) {
        const i = L.tejoMano(ronda);
        if (i >= 0) { L.darPuntos(m, ronda[i].slot, 1); esperado[ronda[i].slot] += 1; }
        ronda = [];
      }
    } while (e.tipo !== "fin" && n < 1000);
    assert.equal(n, 11 * 3 * 2);
    assert.deepEqual({ ...m.scores }, esperado);
    const cl = L.clasificacion(m);
    assert.equal(cl.length, 12);
    assert.ok(cl.every((c, i) => i === 0 || c.score <= cl[i - 1].score));
  });
  test("dichos con los nombres nuevos y su artículo («a la Rana», «al Pulpo»)", () => {
    assert.equal(L.rellenarDicho("¡Le toca {a}, hágale pues!", 8), "¡Le toca a la Rana, hágale pues!");
    assert.equal(L.rellenarDicho("¡Le toca {a}, hágale pues!", 12), "¡Le toca al Pulpo, hágale pues!");
    assert.equal(L.rellenarDicho("¡{El} se lleva la mano!", 10), "¡La Vaca se lleva la mano!");
    const doce = L.listaDichos(true, "", Array.from({ length: 12 }, (_, i) => i + 1));
    assert.ok(doce.includes("¡Le toca a la Rana, hágale pues!"));
    assert.ok(doce.includes("¡La mano es para el Pingüino!"));
    assert.equal(new Set(doce).size, doce.length);
    assert.ok(!L.listaDichos(true).includes("¡Le toca a la Rana, hágale pues!"), "por defecto solo los 4 primeros (caben en una precarga)");
  });
});

describe("dichos del viento y la curva", () => {
  test("existen en general y en las 9 regiones; cortos, de exclamación y sin trago", () => {
    for (const cat of ["viento", "ventarron", "calma", "seLoLlevo", "curva"]) {
      assert.ok(L.DICHOS[cat].length >= 2, cat);
      for (const t of L.DICHOS[cat]) assert.ok(t.startsWith("¡") && t.length <= 60, t);
    }
    assert.ok(L.DICHOS.ventarron.includes("¡Ojo con ese ventarrón!"));
    for (const [region, R] of Object.entries(L.DICHOS_REGION)) {
      for (const cat of ["viento", "ventarron", "seLoLlevo", "curva"]) {
        assert.ok(R[cat] && R[cat].length, `${region}.${cat}`);
        for (const t of R[cat]) {
          assert.ok(t.startsWith("¡") && t.length <= 60, t);
          assert.doesNotMatch(t, /pola|fría|trago|guaro|cerveza|\bchicha\b|viche|aguardiente/i, t);
        }
      }
    }
  });
  test("caben en las precargas de la voz (≤ 200 por narrador con 4 jugadores)", () => {
    for (const region of ["", ...Object.keys(L.DICHOS_REGION)]) {
      const lista = L.listaDichos(true, region);
      assert.ok(lista.length <= 200, `${region}: ${lista.length}`);
      if (!region) for (const t of ["¡Ojo con ese ventarrón!", "¡Se lo llevó el viento!"]) assert.ok(lista.includes(t), t);
    }
  });
});

describe("pantalla y mando", () => {
  test("música de fondo compartida, cargada en el orden del protocolo", () => {
    const i = s => HTML.indexOf(`<script src="/assets/${s}"></script>`);
    assert.ok(i("canciones.js") > 0 && i("canciones.js") < i("voz.js") && i("voz.js") < i("musica-fondo.js"));
    assert.match(HTML, /MUS\.poner\(/);
  });
  test("opciones nuevas en el celular (máximo 6 botones por pantalla) y teclas D (dificultad) y C (música)", () => {
    for (const id of ['id: "nivel"', 'id: "mas"', 'id: "volver"', 'id: "musica"']) assert.ok(HTML.includes(id), id);
    assert.match(HTML, /k === "d" \|\| k === "D"\) alternar\("nivel"\)/);
    assert.match(HTML, /k === "c" \|\| k === "C"/);
  });
  test("el mando manda la curva del trazo con la misma cuenta que el juego", () => {
    const M = fs.readFileSync(path.join(RAIZ, "mando.html"), "utf8");
    assert.match(M, /kind: "throw",[^}]*curva: curvaTrazo\(pts\)/);
    const cuerpo = src => src.slice(src.indexOf("{"), src.indexOf("\n}"));
    const limpio = s => s.replace(/\s*\/\/.*$/gm, "").replace(/\s+/g, " ").trim();
    const delMando = cuerpo(M.slice(M.indexOf("function curvaTrazo(pts)")));
    const delJuego = cuerpo(HTML.slice(HTML.indexOf("function curvaDeTrazo(pts)")));
    assert.ok(delMando.length > 200);
    assert.equal(limpio(delMando), limpio(delJuego));
  });
});
