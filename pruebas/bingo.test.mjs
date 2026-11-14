// Pruebas de la lógica del Bingo familiar.
// Se extrae el bloque «// <logica> … // </logica>» de bingo.html y se ejecuta en un contexto vm aislado
// (sin DOM ni temporizadores). Ejecutar:  node --test pruebas/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../bingo.html", import.meta.url), "utf8");
const block = html.match(/\/\/ <logica>[^\n]*\n([\s\S]*?)\/\/ <\/logica>/);
if (!block) throw new Error("No se encontró el bloque // <logica> … // </logica> en bingo.html");
const NAMES = [
  "LETTERS", "FREE", "SPEEDS", "PLAYERS", "LINES", "FIRST_CALL_MS", "ROLL_MS", "RESUME_MS", "END_LOCK_MS", "LATE_WIN_MS",
  "RESEND_MS", "SYNC_MS", "MARK_RACE_MS", "BUZZ_BALL", "FIGS", "RAPIDEZ", "letterOf", "ballLabel", "joinNames", "makeRng",
  "shuffle", "makeCard", "isValidCard", "coveredIdx", "winningLine", "missing", "lineIn", "missingIn",
  "validMarks", "wrongMarks", "markedWin", "numberWords", "NICKNAMES", "callText", "FIRST_LEAD", "LEADS", "TENSE", "SAY",
  "nearText", "wrongText", "winText", "lateWinText", "joinText", "pickOther", "voicePhrases", "allCalls", "musicText",
  "createBingo", "SLOTS_ALL", "MODES", "BINGO_REGION", "SAY_R", "callTextRegion", "voicePhrasesRegion",
];
const L = vm.runInNewContext(`${block[1]}\n;({ ${NAMES.join(", ")} })`, {}, { filename: "bingo-logica.js" });
// Los objetos del vm son de otro «reino»: se pasan a JSON para compararlos con deepStrictEqual
const plain = x => JSON.parse(JSON.stringify(x));
const GENRES = [
  { id: "", nombre: "Sin música", emoji: "🔇" },
  { id: "cumbias", nombre: "Cumbias", emoji: "🌴" },
  { id: "boleros", nombre: "Boleros", emoji: "🌹" },
];

// ---------- Banco de pruebas: reloj falso, celulares grabados ----------
function bench({ seed = 7, slots = [1], mode = "linea", speed = "tranquila", genres = GENRES } = {}) {
  let t = 1000, startAt = t;
  const out = [], events = [];
  const game = L.createBingo({
    send: (slot, data) => out.push({ slot, at: t, data: plain(data) }),
    emit: (type, data) => { if (type === "start") startAt = t; events.push({ type, at: t, data: plain(data ?? {}) }); },
    now: () => t,
    rng: L.makeRng(seed),
    genres,
  });
  const gap = L.SPEEDS[speed];
  const b = {
    game, out, events, gap,
    get t() { return t; },
    advance(ms, step = 50) { const end = t + ms; while (t < end) { t = Math.min(end, t + step); game.tick(); } },
    clear() { out.length = 0; events.length = 0; },
    to: slot => out.filter(o => o.slot === slot).map(o => o.data),
    last(slot, ui) { const l = out.filter(o => o.slot === slot && (!ui || o.data.ui === ui)); return l.length ? l[l.length - 1].data : null; },
    ev: type => events.filter(e => e.type === type),
    card: slot => [...game.st.players[slot].card],
    btn: (slot, id) => game.custom(slot, { kind: "button", id }),
    mark(slot, idxs, on = true) { for (const idx of idxs) game.custom(slot, { kind: "mark", idx, on }); },
    marks: slot => [...game.st.players[slot].marks].sort((a, c) => a - c),
    // Pone primero en la tómbola estas balotas (en este orden); el resto sigue en orden
    rig(first) {
      const rest = [];
      for (let n = 1; n <= 75; n++) if (!first.includes(n)) rest.push(n);
      game.st.deck = [...first, ...rest];
    },
    // Hasta el momento en que sale la balota k de esta partida
    toCall(k) { b.advance(startAt + L.FIRST_CALL_MS + gap * (k - 1) - t); },
    calls: () => events.filter(e => e.type === "call").length,
    // Partida ganada por `slot` con la fila de arriba que él mismo marca
    winRow0(slot) {
      b.rig(row0(b.card(slot)));
      b.toCall(5);
      b.mark(slot, [0, 1, 2, 3, 4]);
      game.custom(slot, { kind: "bingo" });
    },
  };
  game.hello(slots);
  if (slots.length) {
    if (mode === "lleno") b.btn(slots[0], "modo_lleno");
    if (speed === "normal") b.btn(slots[0], "vel_normal");
  }
  return b;
}
const row0 = card => [0, 1, 2, 3, 4].map(i => card[i]);

// =====================================================================================
// Cartones, balotas y líneas
// =====================================================================================
test("letras y etiquetas de las 75 balotas", () => {
  const expected = { 1: "B", 15: "B", 16: "I", 30: "I", 31: "N", 45: "N", 46: "G", 60: "G", 61: "O", 75: "O" };
  for (const [n, l] of Object.entries(expected)) assert.equal(L.letterOf(+n), l, `balota ${n}`);
  assert.equal(L.ballLabel(42), "N-42");
  assert.equal(L.ballLabel(7), "B-7");
  assert.equal(L.joinNames(["Oso"]), "Oso");
  assert.equal(L.joinNames(["Oso", "Ardilla"]), "Oso y Ardilla");
  assert.equal(L.joinNames(["Oso", "Ardilla", "Ratón"]), "Oso, Ardilla y Ratón");
});

test("cartones válidos: 5 por columna sin repetir, centro libre y columnas ordenadas", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const card = L.makeCard(L.makeRng(seed));
    assert.ok(L.isValidCard(card), `cartón inválido con semilla ${seed}: ${card}`);
    assert.equal(card.length, 25);
    assert.equal(card[12], 0, "índice 12 = casilla libre");
    assert.equal(new Set(card.filter(n => n)).size, 24, "sin números repetidos");
    for (let c = 0; c < 5; c++) {
      const col = [0, 1, 2, 3, 4].map(r => card[r * 5 + c]).filter((n, r) => !(c === 2 && r === 2));
      assert.equal(col.length, c === 2 ? 4 : 5);
      for (const n of col) assert.ok(n >= c * 15 + 1 && n <= c * 15 + 15, `columna ${"BINGO"[c]} fuera de rango: ${n}`);
      assert.deepEqual(col, [...col].sort((a, b) => a - b), "cada columna ordenada de menor a mayor");
    }
  }
});

test("isValidCard rechaza cartones mal hechos", () => {
  const good = L.makeCard(L.makeRng(3));
  assert.ok(L.isValidCard(good));
  const dup = [...good]; dup[5] = dup[0];
  const range = [...good]; range[0] = 16;
  const center = [...good]; center[12] = 40;
  assert.equal(L.isValidCard(dup), false, "número repetido");
  assert.equal(L.isValidCard(range), false, "número fuera de su columna");
  assert.equal(L.isValidCard(center), false, "centro no libre");
  assert.equal(L.isValidCard(good.slice(0, 24)), false, "faltan casillas");
  assert.equal(L.isValidCard(null), false);
});

test("los cartones salen distintos (aleatorios)", () => {
  const rng = L.makeRng(99);
  const seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(L.makeCard(rng).join(","));
  assert.equal(seen.size, 200);
});

test("la tómbola es una permutación de 1 a 75", () => {
  const all = Array.from({ length: 75 }, (_, i) => i + 1);
  const deck = [...L.shuffle(all, L.makeRng(5))];
  assert.equal(deck.length, 75);
  assert.deepEqual([...deck].sort((a, b) => a - b), all);
  assert.notDeepEqual(deck, all, "debe quedar mezclada");
});

test("12 líneas posibles: 5 filas, 5 columnas y 2 diagonales", () => {
  assert.equal(L.LINES.length, 12);
  for (const line of L.LINES) assert.equal(line.length, 5);
  const keys = new Set(L.LINES.map(l => [...l].sort((a, b) => a - b).join(",")));
  assert.equal(keys.size, 12);
  assert.ok(keys.has("0,6,12,18,24") && keys.has("4,8,12,16,20"));
});

test("modo línea: fila, columna, diagonal (con la casilla libre) y cuántas faltan", () => {
  const card = L.makeCard(L.makeRng(11));
  const called = new Set();
  assert.equal(L.winningLine(card, called, "linea"), null);
  assert.equal(L.missing(card, called, "linea"), 4, "la fila/columna/diagonal del centro solo necesita 4");
  for (const i of [0, 1, 2, 3]) called.add(card[i]);
  assert.equal(L.winningLine(card, called, "linea"), null);
  assert.equal(L.missing(card, called, "linea"), 1);
  called.add(card[4]);
  assert.deepEqual(plain(L.winningLine(card, called, "linea")), [0, 1, 2, 3, 4]);
  assert.equal(L.missing(card, called, "linea"), 0);
  const diag = new Set([0, 6, 18, 24].map(i => card[i]));
  assert.deepEqual(plain(L.winningLine(card, diag, "linea")), [0, 6, 12, 18, 24]);
  const colN = new Set([2, 7, 17, 22].map(i => card[i]));
  assert.deepEqual(plain(L.winningLine(card, colN, "linea")), [2, 7, 12, 17, 22]);
  assert.deepEqual(plain(L.coveredIdx(card, new Set())), [12]);
  assert.deepEqual(plain(L.coveredIdx(card, colN)), [2, 7, 12, 17, 22]);
});

test("modo cartón lleno: una línea no basta, hacen falta las 24", () => {
  const card = L.makeCard(L.makeRng(12));
  const called = new Set(row0(card));
  assert.equal(L.winningLine(card, called, "lleno"), null);
  assert.equal(L.missing(card, called, "lleno"), 19);
  for (const n of card) if (n) called.add(n);
  assert.equal(L.winningLine(card, called, "lleno").length, 25);
  assert.equal(L.missing(card, called, "lleno"), 0);
});

test("marcas: solo cuentan las que el jugador tocó Y cuyo número salió", () => {
  const card = L.makeCard(L.makeRng(21));
  const called = new Set(row0(card));
  // La fila salió completa pero el jugador no marcó nada: no hay BINGO (hay que estar pendiente)
  assert.deepEqual(plain(L.winningLine(card, called, "linea")), [0, 1, 2, 3, 4], "por balotas sí estaría");
  assert.equal(L.markedWin(card, new Set([12]), called, "linea"), null, "sin marcar no gana");
  // Marcó 4 de 5
  const four = new Set([12, 0, 1, 2, 3]);
  assert.equal(L.markedWin(card, four, called, "linea"), null);
  assert.equal(L.missingIn(L.validMarks(card, four, called), "linea"), 1);
  // Marcó la fila entera
  assert.deepEqual(plain(L.markedWin(card, new Set([12, 0, 1, 2, 3, 4]), called, "linea")), [0, 1, 2, 3, 4]);
  // Una marca en un número que no ha salido no cuenta: esa fila no es BINGO
  const notYet = new Set(row0(card).slice(0, 4));
  const marksBad = new Set([12, 0, 1, 2, 3, 4]);
  assert.equal(L.markedWin(card, marksBad, notYet, "linea"), null);
  assert.deepEqual(plain(L.wrongMarks(card, marksBad, notYet)), [4]);
  assert.deepEqual(plain([...L.validMarks(card, marksBad, notYet)].sort((a, b) => a - b)), [0, 1, 2, 3, 12]);
  // Una marca equivocada FUERA de la línea no daña un BINGO bueno
  const extra = new Set([12, 0, 1, 2, 3, 4, 7]);
  assert.deepEqual(plain(L.markedWin(card, extra, called, "linea")), [0, 1, 2, 3, 4]);
  assert.deepEqual(plain(L.wrongMarks(card, extra, called)), [7]);
  // La casilla libre siempre cuenta, aunque no venga en las marcas
  assert.ok(L.validMarks(card, new Set(), called).has(12));
  // Diagonal marcada con la libre
  const diagCalled = new Set([0, 6, 18, 24].map(i => card[i]));
  assert.deepEqual(plain(L.markedWin(card, new Set([0, 6, 18, 24]), diagCalled, "linea")), [0, 6, 12, 18, 24]);
});

// =====================================================================================
// Inicio y opciones (ui:"buttons")
// =====================================================================================
test("al abrir: cada celular conectado recibe la pantalla de opciones (sin «Ayuda», con «Música»)", () => {
  const b = bench({ slots: [1, 3] });
  const ui1 = b.last(1, "buttons"), ui3 = b.last(3, "buttons");
  assert.ok(ui1 && ui3, "Oso y Ratón reciben botones");
  assert.equal(b.to(2).length, 0, "Ardilla no está conectada");
  assert.deepEqual(ui1.buttons.map(x => x.id), ["modo", "vel", "musica", "empezar"]);
  assert.ok(ui1.buttons.length <= 6);
  assert.equal(ui1.buttons[0].label, "Figura: Línea", "Línea elegida por defecto");
  assert.equal(ui1.buttons[1].label, "Velocidad: Tranquila", "Tranquila por defecto");
  assert.equal(ui1.buttons[2].label, "Música: No", "sin música por defecto");
  assert.equal(ui1.buttons[2].emoji, "🔇");
  assert.doesNotMatch(ui1.sub, /🎵/, "nada sonando todavía");
  assert.ok(!JSON.stringify(ui1).includes("Ayuda"), "ya no existe la opción de ayuda");
  assert.equal(b.game.st.phase, "setup");
  assert.equal(b.game.st.music, "");
});

test("cualquier jugador cambia las opciones y todos ven la selección", () => {
  const b = bench({ slots: [1, 2, 3] });
  b.clear();
  b.btn(3, "modo_lleno");
  assert.equal(b.game.st.mode, "lleno");
  for (const s of [1, 2, 3]) {
    const ui = b.last(s, "buttons");
    assert.equal(ui.buttons[0].label, "Figura: Cartón lleno", `jugador ${s} ve la selección`);
  }
  b.btn(2, "vel_normal");
  assert.equal(b.game.st.speed, "normal");
  assert.equal(b.last(1, "buttons").buttons[1].label, "Velocidad: Normal");
  assert.equal(b.ev("options").length, 2);
  // «Figura» recorre todas las figuras (y la sorpresa) y vuelve a empezar
  const seen = [];
  for (let i = 0; i < L.MODES.length; i++) { b.btn(1, "modo"); seen.push(b.game.st.mode); }
  assert.deepEqual([...seen].sort(), [...L.MODES].sort());
  assert.equal(b.game.st.mode, "lleno", "da la vuelta completa");
  b.btn(2, "vel");
  assert.equal(b.game.st.speed, "tranquila", "«Velocidad» alterna");
  const n = b.ev("options").length;
  b.btn(1, "no_existe");
  b.btn(1, "ayuda");
  assert.equal(b.ev("options").length, n, "un botón desconocido (o la vieja «ayuda») no hace nada");
  assert.equal(b.game.st.help, undefined);
});

test("música: el botón recorre los géneros, todos lo ven y se mantiene entre partidas", () => {
  const b = bench({ slots: [1, 2] });
  b.clear();
  b.btn(2, "musica");
  assert.equal(b.game.st.music, "cumbias");
  assert.deepEqual(b.ev("music")[0].data, { id: "cumbias" });
  for (const s of [1, 2]) {
    const btn = b.last(s, "buttons").buttons[2];
    assert.equal(btn.label, "Música: Cumbias");
    assert.equal(btn.emoji, "🎵");
  }
  b.btn(1, "musica");
  assert.equal(b.game.st.music, "boleros");
  b.btn(1, "musica");
  assert.equal(b.game.st.music, "", "después del último vuelve a «Sin música»");
  assert.equal(b.last(1, "buttons").buttons[2].label, "Música: No");
  b.btn(1, "musica");
  assert.equal(b.game.st.music, "cumbias");
  // Lo que está sonando se ve en el celular mientras se eligen las opciones
  b.clear();
  b.game.setMusicInfo("Sonando: La pollera colorá — Wilson Choperena");
  assert.match(b.last(1, "buttons").sub, / · 🎵 Sonando: La pollera colorá — Wilson Choperena$/);
  assert.match(b.last(2, "buttons").sub, / · 🎵 Sonando: La pollera colorá — Wilson Choperena$/);
  b.clear();
  b.game.setMusicInfo("Sonando: La pollera colorá — Wilson Choperena");
  assert.equal(b.out.length, 0, "el mismo texto no se reenvía");
  // En plena partida no se le cambia la pantalla al celular (tiene su cartón)
  b.btn(1, "empezar");
  b.clear();
  b.game.setMusicInfo("Sonando: Otra — Alguien");
  assert.equal(b.out.length, 0);
  b.btn(1, "musica");
  assert.equal(b.game.st.music, "cumbias", "en plena partida el botón no existe");
  // La música elegida sigue en la siguiente partida
  b.winRow0(1);
  assert.equal(b.game.st.phase, "won");
  b.advance(L.END_LOCK_MS);
  b.btn(1, "otra");
  assert.equal(b.game.st.music, "cumbias");
});

test("música: sin el módulo de música solo existe «Sin música»", () => {
  const b = bench({ slots: [1], genres: null });
  b.btn(1, "musica");
  assert.equal(b.game.st.music, "");
  assert.equal(b.last(1, "buttons").buttons[2].label, "Música: No");
});

test("no empieza si no hay celulares conectados", () => {
  const b = bench({ slots: [] });
  b.game.act(0, "start", true);
  assert.equal(b.game.st.phase, "setup");
  assert.equal(b.ev("need-players").length, 1);
});

test("START (act start) o «¡Empezar!» reparten un cartón válido a cada conectado", () => {
  const b = bench({ slots: [1, 4] });
  b.game.act(1, "start", false);
  assert.equal(b.game.st.phase, "setup", "soltar el botón no cuenta");
  b.clear();
  b.game.act(4, "start", true);
  assert.equal(b.game.st.phase, "playing");
  assert.equal(b.ev("start").length, 1);
  for (const s of [1, 4]) {
    const ui = b.last(s, "bingo");
    assert.ok(ui, `jugador ${s} recibe su cartón`);
    assert.ok(L.isValidCard(ui.card));
    assert.deepEqual(ui.marked, [12]);
    assert.equal(ui.last, undefined, "todavía no ha salido ninguna balota");
  }
  assert.notDeepEqual(b.last(1, "bingo").card, b.last(4, "bingo").card);
  assert.equal(b.game.st.players[2].card, null, "Ardilla no está y no tiene cartón");

  const b2 = bench({ slots: [2] });
  b2.btn(2, "empezar");
  assert.equal(b2.game.st.phase, "playing");
});

// =====================================================================================
// Balotas, ritmo y tómbola
// =====================================================================================
test("las balotas salen al ritmo elegido (Tranquila 12 s, Normal 8 s) y la tómbola gira antes de cada una", () => {
  for (const [speed, gap] of [["tranquila", 12000], ["normal", 8000]]) {
    const b = bench({ slots: [1], speed });
    b.game.start();
    const t0 = b.t;
    b.advance(L.FIRST_CALL_MS - 100);
    assert.equal(b.calls(), 0, "espera antes de la primera balota");
    b.advance(100);
    assert.equal(b.calls(), 1);
    b.advance(gap * 5);
    assert.equal(b.calls(), 6);
    const at = b.ev("call").map(e => e.at - t0);
    assert.deepEqual(at, [0, 1, 2, 3, 4, 5].map(k => L.FIRST_CALL_MS + k * gap), `ritmo ${speed}`);
    const rolls = b.ev("roll");
    assert.deepEqual(rolls.map(e => e.at - t0), at.map(x => x - L.ROLL_MS), "redoble justo antes de cada balota");
    assert.deepEqual(rolls.map(e => e.data.k), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(b.ev("call").map(e => e.data.k), [1, 2, 3, 4, 5, 6]);
  }
});

test("salen las 75 balotas sin repetir, cada una con su texto del binguero, y luego se avisa", () => {
  const b = bench({ slots: [1], speed: "normal" });
  b.game.start();
  b.advance(L.FIRST_CALL_MS + 74 * 8000 + 20000, 500);
  const calls = b.ev("call");
  const nums = calls.map(e => e.data.n);
  assert.equal(nums.length, 75);
  assert.equal(new Set(nums).size, 75);
  assert.equal(b.ev("exhausted").length, 1);
  assert.equal(b.ev("roll").length, 75, "no gira la tómbola cuando ya no quedan balotas");
  for (const c of calls) {
    assert.equal(c.data.label, L.ballLabel(c.data.n));
    assert.equal(c.data.text, L.callText(c.data.n));
  }
});

test("el juego NUNCA marca: las balotas no tocan el cartón ni avisan a quién le salió", () => {
  const b = bench({ slots: [1, 2] });
  b.game.start();
  const card = b.card(1), card2 = b.card(2);
  const nobodys = Array.from({ length: 75 }, (_, i) => i + 1).find(n => !card.includes(n) && !card2.includes(n));
  b.rig([card[0], nobodys, card[6], card[1], card[2], card[3], card[4]]);
  b.clear();
  b.toCall(7);
  assert.equal(b.calls(), 7);
  assert.deepEqual(b.marks(1), [12], "en el juego no hay marcas puestas por nadie más");
  const cardMsgs = b.to(1).filter(d => d.ui === "bingo");
  for (const d of cardMsgs) {
    assert.deepEqual(d.marked, [12], "el cartón llega sin marcas");
    assert.equal(d.toast, undefined, "sin «✅ Tienes el…»");
  }
  const ballMsgs = cardMsgs.filter(d => d.buzz === L.BUZZ_BALL);
  assert.equal(ballMsgs.length, 7, "una vibración cortica por balota, igual para todos");
  assert.deepEqual(ballMsgs.map(d => d.last), plain(b.game.st.called));
  // A cada jugador le llega la misma balota, la tenga o no
  assert.equal(b.last(1, "bingo").last, card[4]);
  assert.equal(b.last(2, "bingo").last, card[4]);
  assert.equal(b.last(2, "bingo").buzz, L.BUZZ_BALL);
  // Tiene la fila completa por balotas pero no la marcó: no hay aviso, ni espera, ni BINGO automático
  assert.equal(b.ev("pending").length, 0);
  assert.equal(b.ev("win").length, 0);
  b.advance(b.gap * 10);
  assert.equal(b.calls(), 17, "las balotas siguen saliendo");
  assert.equal(b.game.st.phase, "playing");
});

test("marcar y desmarcar: el juego guarda lo que el jugador toca (aunque el número no haya salido)", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  const card = b.card(1);
  b.rig([card[0]]);
  b.toCall(1);
  b.mark(1, [0, 7]);
  assert.deepEqual(b.marks(1), [0, 7, 12], "también lo que todavía no salió (el error es del jugador)");
  b.mark(1, [7], false);
  assert.deepEqual(b.marks(1), [0, 12]);
  b.mark(1, [12], false);
  assert.deepEqual(b.marks(1), [0, 12], "la casilla libre no se desmarca");
  assert.deepEqual(b.ev("mark").map(e => e.data), [
    { slot: 1, idx: 0, on: true }, { slot: 1, idx: 7, on: true }, { slot: 1, idx: 7, on: false },
  ]);
  // La siguiente balota trae sus marcas tal cual
  b.toCall(2);
  assert.deepEqual(b.last(1, "bingo").marked, [0, 12]);
  // Reconexión: sus marcas vuelven tal cual
  b.game.leave(1);
  b.clear();
  b.game.join(1);
  assert.deepEqual(b.last(1, "bingo").marked, [0, 12]);
});

test("si una marca se cruza con un cartón recién enviado, se le reenvía (no se «desmarca» en el celular)", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.toCall(1);
  b.clear();
  b.mark(1, [0]);
  assert.deepEqual(b.last(1, "bingo").marked, [0, 12], "justo después de una balota se confirma");
  b.advance(5000);
  b.clear();
  b.mark(1, [1]);
  assert.equal(b.to(1).length, 0, "lejos de un envío no hace falta reenviar");
});

test("quien entra a mitad recibe cartón al instante (sin marcas) y al reconectarse recibe el mismo", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.advance(L.FIRST_CALL_MS + 12000 * 3);
  b.clear();
  b.game.join(3);
  const ui = b.last(3, "bingo");
  assert.ok(ui, "cartón al instante");
  assert.ok(L.isValidCard(ui.card));
  assert.equal(ui.last, b.game.st.called.at(-1), "ve la última balota");
  assert.deepEqual(ui.marked, [12], "no se le marca lo que ya salió: lo marca él si quiere");
  assert.deepEqual(b.ev("join")[0].data, { slot: 3, dealt: true });
  const before = ui.card;
  b.game.leave(3);
  b.advance(30000);
  b.clear();
  b.game.join(3);
  assert.deepEqual(b.last(3, "bingo").card, before, "mismo cartón tras reconectar");
  assert.deepEqual(b.ev("join")[0].data, { slot: 3, dealt: false });
  // hello (p. ej. el juego se reconecta al servidor) también le da cartón a quien no tenía
  b.game.hello([1, 2, 3]);
  assert.ok(L.isValidCard(b.last(2, "bingo").card));
  assert.deepEqual(b.last(3, "bingo").card, before);
});

test("tras entrar se reenvía la interfaz (0,8 s y 3 s) y luego cada 10 s si no hubo nada", () => {
  const b = bench({ slots: [] });
  b.game.join(2);
  const at = () => b.out.filter(o => o.slot === 2 && o.data.ui === "buttons").map(o => o.at - 1000);
  assert.deepEqual(at(), [0]);
  b.advance(3000);
  assert.deepEqual(at(), [0, 800, 3000]);
  b.advance(L.SYNC_MS);
  assert.deepEqual(at(), [0, 800, 3000, 13000]);
  b.game.leave(2);
  b.advance(L.SYNC_MS * 3);
  assert.equal(at().length, 4, "a un celular desconectado no se le manda nada");
});

test("PAUSA (act select) detiene y reanuda las balotas; START también reanuda", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.advance(L.FIRST_CALL_MS);
  assert.equal(b.calls(), 1);
  b.game.act(1, "select", true);
  assert.equal(b.game.st.paused, true);
  assert.equal(b.last(1).toast, "⏸ Pausa: descansamos un momento");
  b.advance(120000);
  assert.equal(b.calls(), 1, "nada sale durante la pausa");
  assert.equal(b.ev("roll").length, 1, "ni gira la tómbola");
  b.game.act(1, "select", false);
  assert.equal(b.game.st.paused, true, "soltar no cuenta");
  b.game.act(1, "select", true);
  assert.equal(b.game.st.paused, false);
  assert.equal(b.last(1).toast, "▶ ¡Seguimos!");
  b.advance(12000 - 50);
  assert.equal(b.calls(), 1, "se respeta el tiempo que quedaba (12 s)");
  b.advance(50);
  assert.equal(b.calls(), 2);
  // Pausa cuando faltaba 1 s: al reanudar se espera al menos RESUME_MS
  b.advance(11000);
  b.game.act(1, "select", true);
  b.advance(60000);
  b.game.act(1, "start", true);
  assert.equal(b.game.st.paused, false, "START reanuda");
  b.advance(L.RESUME_MS - 50);
  assert.equal(b.calls(), 2);
  b.advance(50);
  assert.equal(b.calls(), 3);
  assert.equal(b.ev("pause").length, 4);
});

test("una pausa en pleno redoble: al seguir, la tómbola vuelve a girar antes de la balota", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.advance(L.FIRST_CALL_MS - 1000);
  assert.equal(b.ev("roll").length, 1);
  b.game.togglePause();
  b.advance(30000);
  b.game.togglePause();
  b.advance(L.RESUME_MS);
  assert.equal(b.calls(), 1);
  const rolls = b.ev("roll");
  assert.equal(rolls.length, 2, "gira otra vez");
  assert.ok(rolls[1].at < b.ev("call")[0].at);
  assert.equal(rolls[1].data.text, L.FIRST_LEAD);
});

test("sin conexión con el servidor el juego se congela y sigue al volver (hello)", () => {
  const b = bench({ slots: [1, 2] });
  b.game.start();
  b.advance(L.FIRST_CALL_MS);
  b.game.setOffline();
  assert.equal(b.game.st.players[1].online, false);
  b.advance(60000);
  assert.equal(b.calls(), 1);
  b.clear();
  b.game.hello([1, 2]);
  assert.equal(b.game.st.offline, false);
  assert.ok(b.last(1, "bingo") && b.last(2, "bingo"), "cada uno recibe su cartón otra vez");
  b.advance(12000 - 50);
  assert.equal(b.calls(), 0, "se respeta el tiempo que quedaba");
  b.advance(50);
  assert.equal(b.calls(), 1, "y sigue cantando");
});

// =====================================================================================
// ¡BINGO!
// =====================================================================================
test("BINGO antes de tiempo: mensaje amable, sin castigo, y el juego sigue", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.advance(L.FIRST_CALL_MS + 12000);
  b.clear();
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "playing");
  assert.equal(b.last(1).toast, "Todavía no, revisa tu cartón");
  const wrong = b.ev("wrong")[0].data;
  assert.equal(wrong.slot, 1);
  assert.ok(wrong.missing > 0);
  assert.equal(wrong.wrong, 0);
  b.advance(12000);
  assert.equal(b.calls(), 1, "las balotas siguen saliendo");
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.ev("wrong").length, 2, "puede volver a intentarlo cuantas veces quiera");
});

test("BINGO válido: la fila que el jugador marcó con balotas que salieron gana", () => {
  const b = bench({ slots: [1, 2] });
  b.game.start();
  const card = b.card(1);
  b.rig(row0(card));
  b.toCall(5);
  b.mark(1, [0, 1, 2, 3, 4]);
  b.clear();
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "won");
  assert.deepEqual(b.ev("win")[0].data, { slots: [1] });
  assert.deepEqual(plain(b.game.st.winLines[1]), [0, 1, 2, 3, 4]);
  const mine = b.last(1, "buttons"), other = b.last(2, "buttons");
  assert.equal(mine.title, "🎉 ¡Ganaste! ¡Felicitaciones!");
  assert.equal(other.title, "🎉 ¡Ganó Oso!");
  assert.deepEqual(mine.buttons.map(x => x.id), ["otra", "opciones", "r0", "r4"], "otra, opciones y aplausos");
  b.advance(60000);
  assert.equal(b.game.st.called.length, 5, "terminada la partida no salen balotas");
  assert.equal(b.ev("roll").length, 0, "ni gira la tómbola");
  b.mark(1, [10]);
  assert.equal(b.ev("mark").length, 0, "ni se marca nada");
});

test("tener la fila por balotas no basta: si no la marcó, «todavía no»; al marcarla, gana", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.rig(row0(b.card(1)));
  b.toCall(5);
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "playing");
  assert.equal(b.ev("wrong").length, 1);
  assert.equal(b.last(1).toast, "Todavía no, revisa tu cartón");
  b.mark(1, [0, 1, 2, 3]);
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "playing", "marcó 4 de 5");
  b.mark(1, [4]);
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "won");
});

test("una marca en un número que no ha salido: no es BINGO, aviso amable, y gana cuando sale de verdad", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  const card = b.card(1);
  b.rig([...row0(card).slice(0, 4), card[24], card[4]]);   // el 5.º de la fila sale de sexto
  b.toCall(4);
  b.mark(1, [0, 1, 2, 3, 4]);                               // se adelantó con el de la casilla 4
  b.clear();
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "playing", "no gana");
  assert.equal(b.last(1).toast, "Todavía no: marcaste un número que no ha salido");
  assert.deepEqual(b.ev("wrong")[0].data, { slot: 1, missing: 1, wrong: 1 });
  b.mark(1, [9]);                                           // otra marca equivocada (casilla 9, no ha salido)
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.last(1).toast, "Todavía no: marcaste números que no han salido");
  // Sale de verdad el número que se había adelantado: ahora la fila es buena
  b.toCall(6);
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "won", "la marca equivocada fuera de la fila no le daña el BINGO");
  assert.deepEqual(plain(b.game.st.winLines[1]), [0, 1, 2, 3, 4]);
});

test("otro BINGO válido que llega justo después también gana", () => {
  const b = bench({ slots: [1, 2, 3] });
  b.game.start();
  b.game.st.players[2].card = b.card(1);
  b.game.st.players[3].card = b.card(1);
  b.rig(row0(b.card(1)));
  b.toCall(5);
  for (const s of [1, 2, 3]) b.mark(s, [0, 1, 2, 3, 4]);
  b.game.custom(1, { kind: "bingo" });
  assert.deepEqual(plain(b.game.st.winners), [1], "gana quien canta primero");
  b.advance(2000);
  b.game.custom(2, { kind: "bingo" });
  assert.deepEqual(plain(b.game.st.winners), [1, 2]);
  assert.equal(b.ev("win")[1].data.late, 2);
  assert.equal(b.last(1, "buttons").title, "🎉 ¡Ganaste junto con Ardilla!");
  assert.equal(b.last(3, "buttons").title, "🎉 ¡Ganaron Oso y Ardilla!");
  b.advance(L.LATE_WIN_MS);
  b.game.custom(3, { kind: "bingo" });
  assert.deepEqual(plain(b.game.st.winners), [1, 2], "ya pasó el momento");
});

test("un BINGO tardío también tiene que estar marcado", () => {
  const b = bench({ slots: [1, 2] });
  b.game.start();
  b.game.st.players[2].card = b.card(1);
  b.winRow0(1);
  assert.equal(b.game.st.phase, "won");
  b.advance(1000);
  b.game.custom(2, { kind: "bingo" });
  assert.deepEqual(plain(b.game.st.winners), [1], "Ardilla tenía la fila por balotas pero no la marcó");
});

test("modo cartón lleno: con una línea marcada todavía no se gana", () => {
  const b = bench({ slots: [1], mode: "lleno" });
  b.game.start();
  const card = b.card(1);
  const order = card.map((n, i) => i).filter(i => i !== 12);
  b.rig(order.map(i => card[i]));
  b.toCall(5);
  b.mark(1, order.slice(0, 5));
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.ev("wrong").length, 1);
  assert.equal(b.game.st.phase, "playing");
  b.toCall(24);
  assert.equal(b.calls(), 24);
  b.mark(1, order.slice(5, 23));
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "playing", "le falta marcar una");
  b.mark(1, order.slice(23));
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "won");
  assert.equal(b.game.st.winLines[1].length, 25);
});

// =====================================================================================
// Después de ganar
// =====================================================================================
test("«Otra partida»: se ignora un toque inmediato y luego reparte cartones nuevos sin marcas", () => {
  const b = bench({ slots: [1, 2] });
  b.game.start();
  const old = b.card(1);
  b.winRow0(1);
  assert.equal(b.game.st.phase, "won");
  b.advance(500);
  b.btn(1, "otra");
  b.game.act(2, "start", true);
  assert.equal(b.game.st.phase, "won", "toque doble sin querer: no pasa nada");
  b.advance(L.END_LOCK_MS);
  b.clear();
  b.btn(2, "otra");
  assert.equal(b.game.st.phase, "playing");
  assert.equal(b.game.st.called.length, 0);
  assert.equal(b.game.st.round, 2);
  assert.notDeepEqual(b.last(1, "bingo").card, old, "cartón nuevo");
  assert.deepEqual(b.last(1, "bingo").marked, [12]);
  assert.deepEqual(b.marks(1), [12]);
});

test("START después de ganar empieza otra partida; «Cambiar opciones» vuelve al inicio", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.winRow0(1);
  b.advance(L.END_LOCK_MS);
  b.game.act(1, "start", true);
  assert.equal(b.game.st.phase, "playing");
  b.winRow0(1);
  assert.equal(b.game.st.phase, "won");
  b.advance(L.END_LOCK_MS);
  b.clear();
  b.btn(1, "opciones");
  assert.equal(b.game.st.phase, "setup");
  assert.equal(b.game.st.players[1].card, null);
  assert.ok(b.last(1, "buttons").buttons.some(x => x.id === "empezar"));
});

test("las entradas raras se ignoran sin romper nada", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.advance(L.FIRST_CALL_MS);
  const g = b.game;
  assert.doesNotThrow(() => {
    g.custom(9, { kind: "bingo" });
    g.custom(1, null);
    g.custom(1, "hola");
    g.custom(1, { kind: "mark", idx: 12, on: false });
    g.custom(1, { kind: "mark", idx: 99, on: true });
    g.custom(1, { kind: "mark", idx: -1, on: true });
    g.custom(1, { kind: "mark", idx: "x", on: true });
    g.custom(1, { kind: "mark", idx: 2.5, on: true });
    g.custom(1, { kind: "otra_cosa" });
    g.custom(1, { kind: "button", id: "empezar" });
    g.join(0); g.join(7); g.leave(-1);
    g.act(1, "fire", true);
    g.hello(null);
  });
  assert.equal(g.st.phase, "playing");
  assert.equal(b.ev("wrong").length, 0, "el slot 9 no existe");
  assert.deepEqual(b.marks(1), [12], "ninguna marca rara quedó guardada");
  // Marcar antes de empezar no hace nada
  const b2 = bench({ slots: [1] });
  b2.mark(1, [0]);
  assert.equal(b2.ev("mark").length, 0);
});

// =====================================================================================
// Voz del binguero
// =====================================================================================
test("números en palabras para la voz", () => {
  const cases = { 1: "uno", 10: "diez", 15: "quince", 16: "dieciséis", 20: "veinte", 21: "veintiuno", 22: "veintidós",
    29: "veintinueve", 30: "treinta", 31: "treinta y uno", 44: "cuarenta y cuatro", 50: "cincuenta", 66: "sesenta y seis",
    70: "setenta", 75: "setenta y cinco" };
  for (const [n, w] of Object.entries(cases)) assert.equal(L.numberWords(+n), w, `número ${n}`);
  for (let n = 1; n <= 75; n++) assert.match(L.numberWords(n), /^[a-záéíóúñ ]+$/, `palabras de ${n}`);
});

test("cada balota tiene su canto fijo con la letra correcta, el número repetido y el apodo donde lo hay", () => {
  const SAYL = { B: "be", I: "i", N: "ene", G: "ge", O: "o" };
  const texts = new Set();
  for (let n = 1; n <= 75; n++) {
    const t = L.callText(n), w = L.numberWords(n), Lt = L.letterOf(n);
    assert.equal(Lt, "BINGO"[Math.floor((n - 1) / 15)]);
    assert.ok(t.startsWith(`¡Con la ${SAYL[Lt]}… el ${w}!`), `balota ${n}: ${t}`);
    assert.ok(t.endsWith(`¡${w.charAt(0).toUpperCase() + w.slice(1)}!`), `repite el número: ${t}`);
    assert.ok(t.length <= 300);
    assert.equal(L.callText(n), t, "siempre el mismo texto (el Mac reusa el audio guardado)");
    const nick = L.NICKNAMES[n];
    if (nick) assert.ok(t.includes(` ${nick} `), `apodo del ${n}`);
    else assert.equal(t, `¡Con la ${SAYL[Lt]}… el ${w}! ¡${w.charAt(0).toUpperCase() + w.slice(1)}!`, `sin apodo: ${n}`);
    texts.add(t);
  }
  assert.equal(texts.size, 75);
  assert.equal(L.callText(12), "¡Con la be… el doce! ¡La docena! ¡Doce!");
  assert.equal(L.callText(15), "¡Con la be… el quince! ¡La niña bonita! ¡Quince!");
  assert.equal(L.callText(22), "¡Con la i… el veintidós! ¡Los dos patitos! ¡Veintidós!");
  assert.equal(L.callText(33), "¡Con la ene… el treinta y tres! ¡La edad de Cristo! ¡Treinta y tres!");
  assert.equal(L.callText(50), "¡Con la ge… el cincuenta! ¡Medio siglo! ¡Cincuenta!");
  assert.equal(L.callText(64), "¡Con la o… el sesenta y cuatro! ¡Sesenta y cuatro!");
  for (const [n, nick] of Object.entries(L.NICKNAMES)) {
    assert.ok(+n >= 1 && +n <= 75);
    assert.match(nick, /^¡.+!$/);
  }
  assert.deepEqual(plain(L.allCalls()), Array.from({ length: 75 }, (_, i) => L.callText(i + 1)));
});

test("frases del binguero: cortas, sin repetirse y caben en la precarga del Mac", () => {
  const fixed = L.voicePhrases();
  const all = [...fixed, ...L.allCalls()];
  assert.ok(all.length <= 200, `CMVoz.precargar admite 200 (hay ${all.length})`);
  assert.equal(new Set(all).size, all.length, "sin repetidas");
  for (const t of all) assert.ok(t.length > 0 && t.length <= 300, t);
  for (const t of [...L.LEADS, ...L.TENSE, L.FIRST_LEAD]) assert.ok(fixed.includes(t), `precargada: ${t}`);
  // Los jugadores van por puesto (1-12) y con su artículo
  assert.equal(L.nearText([1]), "¡Uy! ¡Al Oso le falta una!");
  assert.equal(L.nearText([1, 2]), "¡Uy! ¡Al Oso y a la Ardilla les falta una!");
  assert.equal(L.winText([3]), "¡Bingo! ¡Ganó el Ratón! ¡Un aplauso para el Ratón!");
  assert.equal(L.winText([1, 4]), "¡Bingo! ¡Ganaron el Oso y el Burro! ¡Un aplauso!");
  assert.equal(L.wrongText(10), "¡Todavía no, Vaca! Revisa tu cartón con calma.");
  assert.equal(L.SLOTS_ALL.length, 12);
  for (const s of L.SLOTS_ALL) {
    assert.ok(fixed.includes(L.wrongText(s)) && fixed.includes(L.joinText(s)) && fixed.includes(L.nearText([s])), `precargadas las de ${s}`);
  }
  assert.ok(L.RAPIDEZ >= 1 && L.RAPIDEZ <= 1.2, "un poquito despacio");
  const rng = L.makeRng(4);
  let last = "";
  for (let i = 0; i < 300; i++) { const x = L.pickOther(L.LEADS, rng, last); assert.notEqual(x, last); assert.ok(L.LEADS.includes(x)); last = x; }
});

test("la tómbola: frase de entrada variada, nervios en ciertas balotas y nunca la misma dos veces seguidas", () => {
  const b = bench({ slots: [1], speed: "normal", seed: 3 });
  b.game.start();
  b.advance(L.FIRST_CALL_MS + 74 * 8000, 100);
  const rolls = b.ev("roll").map(e => e.data);
  assert.equal(rolls.length, 75);
  assert.deepEqual({ k: rolls[0].k, kind: rolls[0].kind, text: rolls[0].text }, { k: 1, kind: "lead", text: L.FIRST_LEAD });
  for (const k of L.FIGS.linea.tense) {
    const r = rolls[k - 1];
    assert.equal(r.kind, "tense", `nervios en la balota ${k}`);
    assert.ok(L.TENSE.includes(r.text));
  }
  const leads = rolls.slice(1).filter(r => r.kind === "lead");
  for (const r of leads) assert.ok(L.LEADS.includes(r.text));
  for (let i = 1; i < leads.length; i++) assert.notEqual(leads[i].text, leads[i - 1].text, "no repite la frase anterior");
  const share = leads.length / (rolls.length - 1 - L.FIGS.linea.tense.length);
  assert.ok(share > 0.35 && share < 0.85, `frase de entrada en ~60 % de las balotas (${share.toFixed(2)})`);
  for (const r of rolls.filter(r => r.kind === "")) assert.equal(r.text, "");
  // En cartón lleno los nervios llegan más tarde
  const b2 = bench({ slots: [1], speed: "normal", mode: "lleno" });
  b2.game.start();
  b2.advance(L.FIRST_CALL_MS + 74 * 8000, 100);
  for (const k of L.FIGS.lleno.tense) assert.equal(b2.ev("roll")[k - 1].data.kind, "tense");
});

test("cuando a alguien le falta una (según lo que ÉL marcó) el binguero lo anuncia una sola vez", () => {
  const b = bench({ slots: [1, 2] });
  b.game.start();
  const card = b.card(1);
  b.game.st.players[2].card = card.slice();
  b.rig(row0(card));
  b.toCall(4);
  // Ardilla no ha marcado: aunque por balotas también le falta una, no se anuncia
  b.mark(1, [0, 1, 2, 3]);
  b.clear();
  b.advance(b.gap);
  let r = b.ev("roll")[0].data;
  assert.equal(r.kind, "near");
  assert.equal(r.text, "¡Uy! ¡Al Oso le falta una!");
  assert.deepEqual(r.slots, [1]);
  b.clear();
  b.advance(b.gap);
  assert.notEqual(b.ev("roll")[0].data.kind, "near", "no lo repite");
  b.mark(2, [0, 1, 2, 3]);
  b.clear();
  b.advance(b.gap);
  r = b.ev("roll")[0].data;
  assert.equal(r.text, "¡Uy! ¡A la Ardilla le falta una!");
  // Dos a la vez
  const b2 = bench({ slots: [1, 2] });
  b2.game.start();
  const c2 = b2.card(1);
  b2.game.st.players[2].card = c2.slice();
  b2.rig(row0(c2));
  b2.toCall(4);
  b2.mark(1, [0, 1, 2, 3]);
  b2.mark(2, [0, 1, 2, 3]);
  b2.clear();
  b2.advance(b2.gap);
  assert.equal(b2.ev("roll")[0].data.text, "¡Uy! ¡Al Oso y a la Ardilla les falta una!");
});

test("línea de música para la pantalla", () => {
  assert.equal(L.musicText(null, 0), "");
  assert.equal(L.musicText({ genero: "", sonando: "" }, 0), "");
  assert.equal(L.musicText({ genero: "cumbias", sonando: "" }, 1000), "Preparando la música…");
  assert.equal(L.musicText({ genero: "cumbias", sonando: "" }, 120000), "No se pudo traer la música 😕");
  assert.equal(L.musicText({ genero: "cumbias", sonando: "La pollera colorá — Wilson Choperena" }, 120000),
    "Sonando: La pollera colorá — Wilson Choperena");
});

// =====================================================================================
// Narradores regionales (CMRegion) con 12 jugadores
// =====================================================================================
test("el botón «Canta» aparece solo con narradores y cambia el narrador", () => {
  let cambios = 0, etiqueta = "Todas las regiones";
  const out = [];
  const game = L.createBingo({
    send: (slot, data) => out.push({ slot, data: plain(data) }), emit: () => {}, now: () => 1000, rng: L.makeRng(1), genres: GENRES,
    narrador: { etiqueta: () => etiqueta, emoji: () => "🇨🇴", cambiar: () => { cambios++; etiqueta = "Paisa"; } },
  });
  game.hello([1]);
  let ui = out.filter(o => o.slot === 1).pop().data;
  assert.deepEqual(ui.buttons.map(x => x.id), ["modo", "vel", "musica", "narra", "empezar"]);
  assert.ok(ui.buttons.length <= 6);
  assert.equal(ui.buttons[3].label, "Canta: Todas las regiones");
  game.custom(1, { kind: "button", id: "narra" });
  assert.equal(cambios, 1);
  ui = out.filter(o => o.slot === 1).pop().data;
  assert.equal(ui.buttons[3].label, "Canta: Paisa", "todos ven el narrador nuevo");
});

test("frases regionales: con artículo, sin {x} sueltos y caben en la precarga (12 jugadores)", () => {
  const regiones = Object.keys(L.BINGO_REGION);
  assert.equal(regiones.length, 9);
  assert.equal(L.SAY_R.near("paisa", [1]), "¡Uy, parce! ¡Al Oso le falta una!");
  assert.equal(L.SAY_R.near("costeno", [2, 8]), "¡Erda! ¡A la Ardilla y a la Rana les falta una!");
  assert.equal(L.SAY_R.win("boyaco", [12]), "¡Bingo! ¡Ganó el Pulpo! ¡Ala, qué berraquera, sumercé!");
  assert.equal(L.SAY_R.wrong("valluno", 5), "¡Todavía no, Gato! Revisá bien ese cartón, oís.");
  assert.equal(L.SAY_R.late("llanero", 2), "¡Epa, también ganó la Ardilla!");
  assert.equal(L.SAY_R.join("santandereano", 9), "¡Quiubo! ¡Llegó el Pingüino! Ya tiene su cartón, mano.");
  assert.equal(L.SAY_R.fixed("rolo", "pause"), "¡Pausa! Tomémonos un tintico.");
  // Sin región: las frases de siempre
  assert.equal(L.SAY_R.near("", [1]), L.nearText([1]));
  assert.equal(L.SAY_R.fixed("", "start"), L.SAY.luck);
  assert.equal(L.SAY_R.fixed("", "pause"), L.SAY.pause);
  assert.equal(L.callTextRegion(12, "boyaco"), "¡Con la be… el doce! ¡La docena! ¡Doce, sumercé!");
  assert.equal(L.callTextRegion(12, "rolo"), L.callText(12), "el rolo no le agrega remate");
  assert.equal(L.callTextRegion(12, ""), L.callText(12));
  for (const r of regiones) {
    const all = L.voicePhrasesRegion(r);
    assert.equal(all.length, 11 + 5 * 12, `${r}: frases fijas + 5 por cada uno de los 12`);
    assert.ok(all.length <= 200, `CMVoz.precargar admite 200 (${r}: ${all.length})`);
    assert.equal(new Set(all).size, all.length, `${r}: sin repetidas`);
    for (const t of all) {
      assert.ok(t && t.length <= 300, `${r}: ${t}`);
      assert.doesNotMatch(t, /\{x\}|undefined/, `${r}: ${t}`);
    }
    assert.equal(L.voicePhrasesRegion(r, [1, 2]).length, 11 + 10, "solo los que juegan");
    for (let n = 1; n <= 75; n++) assert.match(L.callTextRegion(n, r), /!$/);
  }
  assert.equal(L.voicePhrasesRegion("").length, L.voicePhrases().length, "sin región = las de siempre");
});
