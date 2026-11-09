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
  "LETTERS", "FREE", "SPEEDS", "PLAYERS", "LINES", "FIRST_CALL_MS", "RESUME_MS", "REMIND_MS", "AUTO_CLAIM_MS",
  "END_LOCK_MS", "LATE_WIN_MS", "RESEND_MS", "SYNC_MS", "letterOf", "ballLabel", "joinNames", "makeRng",
  "shuffle", "makeCard", "isValidCard", "coveredIdx", "winningLine", "missing", "createBingo",
];
const L = vm.runInNewContext(`${block[1]}\n;({ ${NAMES.join(", ")} })`, {}, { filename: "bingo-logica.js" });
// Los objetos del vm son de otro «reino»: se pasan a JSON para compararlos con deepStrictEqual
const plain = x => JSON.parse(JSON.stringify(x));

// ---------- Banco de pruebas: reloj falso, celulares grabados ----------
function bench({ seed = 7, slots = [1], help = true, mode = "linea", speed = "tranquila" } = {}) {
  let t = 1000;
  const out = [], events = [];
  const game = L.createBingo({
    send: (slot, data) => out.push({ slot, at: t, data: plain(data) }),
    emit: (type, data) => events.push({ type, at: t, data: plain(data ?? {}) }),
    now: () => t,
    rng: L.makeRng(seed),
  });
  const b = {
    game, out, events,
    get t() { return t; },
    advance(ms, step = 50) { const end = t + ms; while (t < end) { t = Math.min(end, t + step); game.tick(); } },
    clear() { out.length = 0; events.length = 0; },
    to: slot => out.filter(o => o.slot === slot).map(o => o.data),
    last(slot, ui) { const l = out.filter(o => o.slot === slot && (!ui || o.data.ui === ui)); return l.length ? l[l.length - 1].data : null; },
    ev: type => events.filter(e => e.type === type),
    card: slot => [...game.st.players[slot].card],
    btn: (slot, id) => game.custom(slot, { kind: "button", id }),
    // Pone primero en la tómbola estas balotas (en este orden); el resto sigue en orden
    rig(first) {
      const rest = [];
      for (let n = 1; n <= 75; n++) if (!first.includes(n)) rest.push(n);
      game.st.deck = [...first, ...rest];
    },
    calls: () => events.filter(e => e.type === "call").length,
  };
  game.hello(slots);
  if (slots.length) {
    if (!help) b.btn(slots[0], "ayuda");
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
  // Fila de arriba
  for (const i of [0, 1, 2, 3]) called.add(card[i]);
  assert.equal(L.winningLine(card, called, "linea"), null);
  assert.equal(L.missing(card, called, "linea"), 1);
  called.add(card[4]);
  assert.deepEqual(plain(L.winningLine(card, called, "linea")), [0, 1, 2, 3, 4]);
  assert.equal(L.missing(card, called, "linea"), 0);
  // Diagonal: el centro es libre, bastan 4 números
  const diag = new Set([0, 6, 18, 24].map(i => card[i]));
  assert.deepEqual(plain(L.winningLine(card, diag, "linea")), [0, 6, 12, 18, 24]);
  // Columna N: 4 números + libre
  const colN = new Set([2, 7, 17, 22].map(i => card[i]));
  assert.deepEqual(plain(L.winningLine(card, colN, "linea")), [2, 7, 12, 17, 22]);
  // Las casillas cubiertas incluyen siempre la libre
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

// =====================================================================================
// Inicio y opciones (ui:"buttons")
// =====================================================================================
test("al abrir: cada celular conectado recibe la pantalla de opciones", () => {
  const b = bench({ slots: [1, 3] });
  const ui1 = b.last(1, "buttons"), ui3 = b.last(3, "buttons");
  assert.ok(ui1 && ui3, "Oso y Ratón reciben botones");
  assert.equal(b.to(2).length, 0, "Ardilla no está conectada");
  assert.deepEqual(ui1.buttons.map(x => x.id), ["modo_linea", "modo_lleno", "vel_tranquila", "vel_normal", "ayuda", "empezar"]);
  assert.ok(ui1.buttons.length <= 6);
  assert.match(ui1.buttons[0].label, /^✅ Línea/, "Línea elegida por defecto");
  assert.match(ui1.buttons[2].label, /^✅ Tranquila/, "Tranquila por defecto");
  assert.equal(ui1.buttons[4].label, "Ayuda: Sí", "ayuda activada por defecto");
  assert.equal(b.game.st.phase, "setup");
});

test("cualquier jugador cambia las opciones y todos ven la selección", () => {
  const b = bench({ slots: [1, 2, 3] });
  b.clear();
  b.btn(3, "modo_lleno");
  assert.equal(b.game.st.mode, "lleno");
  for (const s of [1, 2, 3]) {
    const ui = b.last(s, "buttons");
    assert.match(ui.buttons[1].label, /^✅ Cartón lleno/, `jugador ${s} ve la selección`);
    assert.doesNotMatch(ui.buttons[0].label, /✅/);
  }
  b.btn(2, "vel_normal");
  assert.equal(b.game.st.speed, "normal");
  b.btn(1, "ayuda");
  assert.equal(b.game.st.help, false);
  assert.equal(b.last(2, "buttons").buttons[4].label, "Ayuda: No");
  b.btn(1, "ayuda");
  assert.equal(b.game.st.help, true);
  assert.equal(b.ev("options").length, 4);
  b.btn(1, "no_existe");
  assert.equal(b.ev("options").length, 4, "un botón desconocido no hace nada");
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
// Balotas, ritmo y ayuda
// =====================================================================================
test("las balotas salen al ritmo elegido: Tranquila 12 s y Normal 8 s", () => {
  for (const [speed, gap] of [["tranquila", 12000], ["normal", 8000]]) {
    const b = bench({ slots: [1], help: false, speed });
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
  }
});

test("salen las 75 balotas sin repetir y luego se avisa", () => {
  const b = bench({ slots: [1], help: false, speed: "normal" });
  b.game.start();
  b.advance(L.FIRST_CALL_MS + 74 * 8000 + 20000, 500);
  const nums = b.ev("call").map(e => e.data.n);
  assert.equal(nums.length, 75);
  assert.equal(new Set(nums).size, 75);
  assert.equal(b.ev("exhausted").length, 1);
  assert.equal(b.ev("call")[0].data.label, L.ballLabel(nums[0]));
});

test("con ayuda: el juego marca solo las casillas y avisa en el celular", () => {
  const b = bench({ slots: [1, 2] });
  b.game.start();
  const card = b.card(1), card2 = b.card(2);
  const nobodys = Array.from({ length: 75 }, (_, i) => i + 1).find(n => !card.includes(n) && !card2.includes(n));
  b.rig([card[0], nobodys, card[6]]);
  b.clear();
  b.advance(L.FIRST_CALL_MS);
  const first = b.ev("call")[0].data.n;
  let ui = b.last(1, "bingo");
  assert.equal(ui.last, first);
  assert.equal(ui.lastLabel, L.ballLabel(first));
  assert.deepEqual(ui.marked, [0, 12], "la casilla de la balota queda marcada");
  assert.equal(ui.toast, `✅ Tienes el ${L.ballLabel(first)}`);
  assert.equal(ui.buzz, 70);
  // A cada jugador le llega la balota aunque no la tenga
  assert.equal(b.last(2, "bingo").last, first);
  b.advance(12000 * 2);
  ui = b.last(1, "bingo");
  const st = b.game.st;
  assert.deepEqual(ui.marked, plain(L.coveredIdx(card, st.calledSet)), "marcado = todo lo que ya salió");
  assert.ok(ui.marked.includes(6));
});

test("con ayuda: tocar un número que no ha salido (o desmarcar uno que sí) se corrige con un aviso", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  const card = b.card(1);
  b.rig([card[0]]);
  b.advance(L.FIRST_CALL_MS);
  b.clear();
  b.game.custom(1, { kind: "mark", idx: 1, on: true });
  let ui = b.last(1, "bingo");
  assert.deepEqual(ui.marked, [0, 12], "no se marca lo que no ha salido");
  assert.equal(ui.toast, `El ${L.ballLabel(card[1])} todavía no ha salido`);
  b.game.custom(1, { kind: "mark", idx: 0, on: false });
  ui = b.last(1, "bingo");
  assert.deepEqual(ui.marked, [0, 12], "lo que salió sigue marcado");
  assert.match(ui.toast, /ya salió/);
});

test("quien entra a mitad recibe cartón al instante y al reconectarse recibe el mismo", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.advance(L.FIRST_CALL_MS + 12000 * 3);
  b.clear();
  b.game.join(3);
  const ui = b.last(3, "bingo");
  assert.ok(ui, "cartón al instante");
  assert.ok(L.isValidCard(ui.card));
  assert.equal(ui.last, b.game.st.called.at(-1), "ve la última balota");
  assert.deepEqual(ui.marked, plain(L.coveredIdx(ui.card, b.game.st.calledSet)), "con ayuda ya trae marcado lo que salió");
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
  const b = bench({ slots: [1], help: false });
  b.game.start();
  b.advance(L.FIRST_CALL_MS);
  assert.equal(b.calls(), 1);
  b.game.act(1, "select", true);
  assert.equal(b.game.st.paused, true);
  assert.equal(b.last(1).toast, "⏸ Pausa: descansamos un momento");
  b.advance(120000);
  assert.equal(b.calls(), 1, "nada sale durante la pausa");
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

test("sin conexión con el servidor el juego se congela y sigue al volver (hello)", () => {
  const b = bench({ slots: [1, 2], help: false });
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
  b.advance(12000);
  assert.equal(b.calls(), 1, "las balotas siguen saliendo");
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.ev("wrong").length, 2, "puede volver a intentarlo cuantas veces quiera");
});

test("con ayuda: al completar la línea avisa, espera sin prisa y gana al tocar ¡BINGO!", () => {
  const b = bench({ slots: [1, 2] });
  b.game.start();
  const card = b.card(1);
  b.rig(row0(card));
  b.advance(L.FIRST_CALL_MS + 12000 * 3);
  assert.equal(b.ev("pending").length, 0);
  b.clear();
  b.advance(12000);
  assert.equal(b.calls(), 1);
  assert.deepEqual(b.ev("pending")[0].data, { slots: [1] });
  const alert = b.to(1).find(d => d.toast === "¡Tienes BINGO! Toca el botón");
  assert.ok(alert, "el celular avisa «¡Tienes BINGO! Toca el botón»");
  assert.ok(Array.isArray(alert.buzz), "con vibración larga");
  assert.deepEqual(b.last(1, "bingo").marked, [0, 1, 2, 3, 4, 12]);
  // Espera: no salen más balotas y se le recuerda cada 12 s
  b.clear();
  b.advance(L.REMIND_MS * 2 + 100);
  assert.equal(b.calls(), 0, "no salen balotas mientras espera");
  assert.equal(b.ev("remind").length, 2);
  assert.equal(b.to(1).filter(d => d.toast && /BINGO/.test(d.toast)).length, 2);
  assert.equal(b.to(2).filter(d => d.toast && /BINGO/.test(d.toast)).length, 0, "a Ardilla no se le avisa");
  // Toca ¡BINGO!
  b.clear();
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "won");
  assert.deepEqual(b.ev("win")[0].data, { slots: [1], auto: false });
  assert.deepEqual(plain(b.game.st.winLines[1]), [0, 1, 2, 3, 4]);
  const mine = b.last(1, "buttons"), other = b.last(2, "buttons");
  assert.equal(mine.title, "🎉 ¡Ganaste! ¡Felicitaciones!");
  assert.equal(other.title, "🎉 ¡Ganó Oso!");
  assert.deepEqual(mine.buttons.map(x => x.id), ["otra", "opciones"]);
  b.advance(60000);
  assert.equal(b.calls(), 0, "terminada la partida no salen balotas");
});

test("con ayuda: si no toca el botón, a los 45 s el juego canta BINGO por él", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.rig(row0(b.card(1)));
  b.advance(L.FIRST_CALL_MS + 12000 * 4);
  assert.ok(b.game.st.waiting);
  b.advance(L.AUTO_CLAIM_MS - 100);
  assert.equal(b.game.st.phase, "playing");
  b.advance(100);
  assert.equal(b.game.st.phase, "won");
  assert.deepEqual(b.ev("win")[0].data, { slots: [1], auto: true });
});

test("con ayuda: la pausa no cuenta para la espera del BINGO", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.rig(row0(b.card(1)));
  b.advance(L.FIRST_CALL_MS + 12000 * 4);
  b.advance(20000);
  b.game.togglePause();
  b.advance(120000);
  b.game.togglePause();
  assert.equal(b.game.st.phase, "playing");
  b.advance(L.AUTO_CLAIM_MS - 20000 - 100);
  assert.equal(b.game.st.phase, "playing");
  b.advance(100);
  assert.equal(b.game.st.phase, "won");
});

test("con ayuda: empate con la misma balota, ganan todos los que tenían BINGO", () => {
  const b = bench({ slots: [1, 2, 3] });
  b.game.start();
  b.game.st.players[2].card = b.card(1);  // mismo cartón: completan con la misma balota
  b.rig(row0(b.card(1)));
  b.advance(L.FIRST_CALL_MS + 12000 * 4);
  assert.deepEqual(b.ev("pending")[0].data, { slots: [1, 2] });
  b.game.custom(2, { kind: "bingo" });
  assert.deepEqual(plain(b.game.st.winners), [2, 1]);
  assert.equal(b.last(1, "buttons").title, "🎉 ¡Ganaste junto con Ardilla!");
  assert.equal(b.last(3, "buttons").title, "🎉 ¡Ganaron Ardilla y Oso!");
});

test("sin ayuda: no marca solo, guarda las marcas del jugador y valida contra las balotas cantadas", () => {
  const b = bench({ slots: [1], help: false });
  b.game.start();
  const card = b.card(1);
  b.rig(row0(card));
  b.advance(L.FIRST_CALL_MS);
  assert.deepEqual(b.last(1, "bingo").marked, [12], "sin ayuda no se marca nada");
  b.game.custom(1, { kind: "mark", idx: 0, on: true });
  b.game.custom(1, { kind: "mark", idx: 7, on: true });   // puede marcar lo que quiera
  b.game.custom(1, { kind: "mark", idx: 7, on: false });
  b.game.custom(1, { kind: "mark", idx: 3, on: true });
  b.advance(12000 * 4);
  assert.equal(b.ev("pending").length, 0, "sin ayuda no hay aviso");
  b.advance(12000);
  assert.equal(b.calls(), 6, "las balotas siguen aunque tenga línea");
  // Reconexión: sus marcas vuelven tal cual
  b.game.leave(1);
  b.clear();
  b.game.join(1);
  assert.deepEqual(b.last(1, "bingo").marked, [0, 3, 12]);
  // Aunque no marcó todo, el BINGO se valida con las balotas que salieron
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.phase, "won");
  assert.deepEqual(plain(b.game.st.winners), [1]);
});

test("sin ayuda: si una balota se cruza con una marca, se le reenvía el cartón", () => {
  const b = bench({ slots: [1], help: false });
  b.game.start();
  b.advance(L.FIRST_CALL_MS);
  b.clear();
  b.game.custom(1, { kind: "mark", idx: 0, on: true });
  assert.deepEqual(b.last(1, "bingo").marked, [0, 12], "justo después de una balota se confirma");
  b.advance(5000);
  b.clear();
  b.game.custom(1, { kind: "mark", idx: 1, on: true });
  assert.equal(b.to(1).length, 0, "lejos de una balota no hace falta reenviar");
});

test("sin ayuda: otro BINGO válido que llega justo después también gana", () => {
  const b = bench({ slots: [1, 2, 3], help: false });
  b.game.start();
  b.game.st.players[2].card = b.card(1);
  b.game.st.players[3].card = b.card(1);
  b.rig(row0(b.card(1)));
  b.advance(L.FIRST_CALL_MS + 12000 * 4);
  b.game.custom(1, { kind: "bingo" });
  assert.deepEqual(plain(b.game.st.winners), [1], "sin ayuda gana quien canta");
  b.advance(2000);
  b.game.custom(2, { kind: "bingo" });
  assert.deepEqual(plain(b.game.st.winners), [1, 2]);
  assert.equal(b.ev("win")[1].data.late, 2);
  b.advance(L.LATE_WIN_MS);
  b.game.custom(3, { kind: "bingo" });
  assert.deepEqual(plain(b.game.st.winners), [1, 2], "ya pasó el momento");
});

test("modo cartón lleno: con una línea todavía no se gana", () => {
  const b = bench({ slots: [1], mode: "lleno" });
  b.game.start();
  const card = b.card(1);
  b.rig(card.filter(n => n));
  b.advance(L.FIRST_CALL_MS + 12000 * 4);
  assert.equal(b.ev("pending").length, 0);
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.ev("wrong").length, 1);
  b.advance(12000 * 19);
  assert.equal(b.calls(), 24);
  assert.deepEqual(b.ev("pending")[0].data, { slots: [1] });
  b.game.custom(1, { kind: "bingo" });
  assert.equal(b.game.st.winLines[1].length, 25);
});

// =====================================================================================
// Después de ganar
// =====================================================================================
test("«Otra partida»: se ignora un toque inmediato y luego reparte cartones nuevos", () => {
  const b = bench({ slots: [1, 2] });
  b.game.start();
  const old = b.card(1);
  b.rig(row0(old));
  b.advance(L.FIRST_CALL_MS + 12000 * 4);
  b.game.custom(1, { kind: "bingo" });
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
});

test("START después de ganar empieza otra partida; «Cambiar opciones» vuelve al inicio", () => {
  const b = bench({ slots: [1] });
  b.game.start();
  b.rig(row0(b.card(1)));
  b.advance(L.FIRST_CALL_MS + 12000 * 4);
  b.game.custom(1, { kind: "bingo" });
  b.advance(L.END_LOCK_MS);
  b.game.act(1, "start", true);
  assert.equal(b.game.st.phase, "playing");
  b.rig(row0(b.card(1)));
  b.advance(L.FIRST_CALL_MS + 12000 * 4);
  b.game.custom(1, { kind: "bingo" });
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
    g.custom(1, { kind: "mark", idx: "x", on: true });
    g.custom(1, { kind: "otra_cosa" });
    g.custom(1, { kind: "button", id: "empezar" });
    g.join(0); g.join(7); g.leave(-1);
    g.act(1, "fire", true);
    g.hello(null);
  });
  assert.equal(g.st.phase, "playing");
  assert.equal(b.ev("wrong").length, 0, "el slot 9 no existe");
});
