// Pruebas de la «Tertulia en familia» (tertulia.html): Baúl de los recuerdos, La canción de mi vida, ¿Qué le hace
// sentir?, ¿Quién de nosotros…? y Descríbalo sin decirlo.
// Ejecutar desde la raíz del proyecto:  node --test pruebas/tertulia.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HTML = fs.readFileSync(path.join(RAIZ, "tertulia.html"), "utf8");
function cargarLogica() {
  const a = HTML.indexOf("// <logica>"), b = HTML.indexOf("// </logica>");
  assert.ok(a >= 0 && b > a, "faltan las marcas // <logica> y // </logica>");
  return vm.runInNewContext(HTML.slice(a, b) + "\n;LOGICA", {}, { filename: "tertulia-logica.js" });
}
const L = cargarLogica();
const plano = x => JSON.parse(JSON.stringify(x));
const igual = (a, b, msg) => assert.deepEqual(plano(a), plano(b), msg);

const CATALOGO = [
  ["La barca", "Luis Miguel", "boleros"], ["Sin ti", "Trío Los Panchos", "boleros"], ["El reloj", "Lucho Gatica", "boleros"],
  ["Adoro", "Armando Manzanero", "boleros"], ["Dos gardenias", "Antonio Machín", "boleros"], ["La gota fría", "Carlos Vives", "vallenatos"],
  ["Matilde Lina", "Carlos Vives", "vallenatos"], ["Yesterday", "The Beatles", "ingles"],
].map(([titulo, artista, genero]) => ({ titulo, artista, genero }));
const lista = (titulo, artista, genero) => ({ key: L.claveCancion(artista, titulo), titulo, artista, genero, inicio: 12 });
const LISTAS = [lista("La barca", "Luis Miguel", "boleros"), lista("El reloj", "Lucho Gatica", "boleros"), lista("La gota fría", "Carlos Vives", "vallenatos")];

function partida(juego, { slots = [1, 2, 3], semilla = 5, op = {}, listas = LISTAS } = {}) {
  const e = L.crearEstado();
  e.juego = juego;
  Object.assign(e.op[juego], op);
  L.fijarConectados(e, slots);
  const ctx = { azar: L.crearAzar(semilla), listas, catalogo: CATALOGO, recientes: [], generosCanciones: [{ id: "boleros", nombre: "Boleros", emoji: "🌹" }] };
  let t = 1000;
  const res = L.manejarBoton(e, slots[0] || 0, "empezar", t, ctx);
  return { e, ctx, res, get t() { return t; }, pasar(ms) { t += ms; return t; }, avanzar() { return L.avanzar(e, t, ctx); } };
}

// ---------------------------------------------------------------- Bancos
test("bancos: 11 temas del baúl con 12 preguntas, 70 de «¿quién de nosotros?», 50 recuerdos y 140 tarjetas, sin repetir", () => {
  assert.equal(L.BAUL_TEMAS.length, 11);
  for (const t of L.BAUL_TEMAS) {
    assert.equal(t.preguntas.length, 12, t.id);
    for (const p of t.preguntas) assert.match(p, /^¿.+\?$/, p);
  }
  const todas = L.BAUL_TEMAS.flatMap(t => t.preguntas);
  assert.equal(new Set(todas).size, todas.length, "preguntas del baúl repetidas");
  assert.ok(L.PREGUNTAS_QUIEN.length >= 70);
  assert.equal(new Set(L.PREGUNTAS_QUIEN).size, L.PREGUNTAS_QUIEN.length);
  assert.ok(L.EVOCACIONES.length >= 50);
  assert.ok(L.TARJETAS.length >= 140, `solo ${L.TARJETAS.length} tarjetas`);
  const palabras = L.TARJETAS.map(c => c.palabra.toLowerCase());
  assert.equal(new Set(palabras).size, palabras.length, "tarjetas repetidas");
});

test("cada tarjeta tiene 3 palabras prohibidas distintas y ninguna es la misma palabra", () => {
  for (const c of L.TARJETAS) {
    assert.equal(c.prohibidas.length, 3, c.palabra);
    assert.equal(new Set(c.prohibidas.map(p => p.toLowerCase())).size, 3, c.palabra);
    for (const p of c.prohibidas) assert.notEqual(p.toLowerCase(), c.palabra.toLowerCase(), c.palabra);
  }
});

test("limpiarTexto quita saltos y < >, recorta; los nombres van de 16 letras como máximo", () => {
  assert.equal(L.limpiarTexto("  hola\n  <b>mundo</b> "), "hola b mundo /b");
  assert.equal(L.limpiarTexto("x".repeat(300)).length, L.LARGO_TEXTO);
  const e = L.crearEstado();
  L.ponerNombre(e, 1, "  Abuela Rosa María de los Ángeles ");
  assert.equal(L.nombreDe(e, 1), "Abuela Rosa Marí");
  L.ponerNombre(e, 1, "");
  assert.equal(L.nombreDe(e, 1), "Oso");
});

test("claveCancion es la misma del karaoke (artista y título sin tildes, con guiones)", () => {
  assert.equal(L.claveCancion("Trío Los Panchos", "Sin ti"), "trio-los-panchos-sin-ti");
  assert.equal(L.claveCancion("Juanes", "La camisa negra"), "juanes-la-camisa-negra");
});

// ---------------------------------------------------------------- Menú y nombres
test("menú del celular: los 5 juegos y «Quiénes juegan»; cada juego con ≤ 6 botones de opciones", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1, 2]);
  const m = L.uiParaSlot(e, 1, 0, {});
  igual(m.buttons.map(b => b.id), ["j:baul", "j:cancion", "j:sentir", "j:quien", "j:describa", "gente"]);
  for (const j of L.JUEGOS) {
    assert.equal(L.manejarBoton(e, 1, "j:" + j.id, 0, {}), "ajustes");
    const ui = L.uiParaSlot(e, 1, 0, { generos: [{ id: "" }, { id: "boleros", nombre: "Boleros" }] });
    assert.ok(ui.buttons.length <= 6, j.id);
    assert.equal(ui.buttons[0].id, "empezar");
    assert.ok(ui.buttons.some(b => b.id === "otro-juego"));
    L.manejarBoton(e, 1, "otro-juego", 0, {});
  }
});

test("«Mi nombre»: el celular escribe su nombre y la pantalla lo usa", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [2]);
  assert.equal(L.manejarBoton(e, 2, "gente", 0, {}), "pagina");
  L.manejarBoton(e, 2, "nombre", 0, {});
  const ui = L.uiParaSlot(e, 2, 0, {});
  assert.equal(ui.ui, "text");
  assert.ok(ui.buttons.some(b => b.id === "nombre-borrar"));
  assert.equal(L.manejarTexto(e, 2, "Abuelo Pacho", 0), "nombre");
  assert.equal(L.etiqueta(e, 2), "🐿️ Abuelo Pacho");
  assert.equal(e.paginas[2], "gente");
  assert.match(L.uiParaSlot(e, 2, 0, {}).buttons.find(b => b.id === "nombre").label, /Abuelo Pacho/);
});

test("opciones: rondas, recuerdos, adivinar, turnos y tiempo cambian con un toque; tema y música desde una lista", () => {
  const e = L.crearEstado();
  e.juego = "sentir";
  L.manejarBoton(e, 1, "o:estimulo", 0, {}); assert.equal(e.op.sentir.estimulo, "frases");
  L.manejarBoton(e, 1, "o:rondas", 0, {}); assert.equal(e.op.sentir.rondas, 5);
  L.manejarBoton(e, 1, "o:adivinar", 0, {}); assert.equal(e.op.sentir.adivinar, false);
  e.juego = "describa";
  L.manejarBoton(e, 1, "o:vueltas", 0, {}); assert.equal(e.op.describa.vueltas, 1);
  L.manejarBoton(e, 1, "o:tiempo", 0, {}); assert.equal(e.op.describa.tiempo, 90);
  assert.equal(L.manejarBoton(e, 1, "o:estimulo", 0, {}), null, "opción de otro juego");
  e.juego = "baul";
  L.manejarBoton(e, 1, "elegir", 0, {});
  const pags = [];
  for (let i = 0; i < 4; i++) {
    const ui = L.uiParaSlot(e, 1, 0, {});
    pags.push(...ui.buttons.filter(b => b.id.startsWith("v:")).map(b => b.id.slice(2)));
    if (!ui.buttons.some(b => b.id === "mas")) break;
    L.manejarBoton(e, 1, "mas", 0, {});
  }
  igual(pags.sort(), ["todo", ...L.BAUL_TEMAS.map(t => t.id)].sort(), "se llega a todos los temas");
  assert.equal(L.manejarBoton(e, 1, "v:amor", 0, {}), "ajustes");
  assert.equal(e.op.baul.tema, "amor");
  assert.equal(e.paginas[1], "opciones");
});

test("juegos que necesitan celulares no empiezan sin ellos (y lo dicen)", () => {
  const e = L.crearEstado();
  e.juego = "quien";
  L.fijarConectados(e, [1]);
  assert.equal(L.manejarBoton(e, 1, "empezar", 0, {}), "no-alcanza");
  assert.equal(e.fase, "inicio");
  assert.match(L.puedeEmpezar(e).motivo, /2 personas/);
  e.juego = "baul";
  L.fijarConectados(e, []);
  assert.equal(L.manejarBoton(e, 0, "empezar", 0, { azar: L.crearAzar(1) }), "empezar", "el baúl se juega sin celulares");
});

// ---------------------------------------------------------------- Baúl de los recuerdos
test("baúl: ruleta → el que menos ha contado cuenta; reacciones, «¡Cuente más!» y «Ya conté»", () => {
  const P = partida("baul", { semilla: 9 });
  assert.equal(P.e.fase, "ruleta");
  const n1 = P.e.ronda.narrador;
  assert.ok([1, 2, 3].includes(n1));
  P.pasar(L.DURACION.ruleta);
  assert.equal(P.avanzar(), "contar");
  const narr = L.uiParaSlot(P.e, n1, P.t, {}), oyente = [1, 2, 3].find(s => s !== n1);
  assert.equal(narr.ui, "tarjeta");
  igual(narr.buttons.map(b => b.id), ["listo", "otra-pregunta", "otro-narrador"]);
  const uo = L.uiParaSlot(P.e, oyente, P.t, {});
  assert.ok(uo.buttons.some(b => b.id === "r:corazon") && uo.buttons.some(b => b.id === "mas-cuente"));
  assert.equal(L.manejarBoton(P.e, oyente, "r:corazon", P.t, P.ctx), "reaccion:corazon");
  assert.equal(L.manejarBoton(P.e, oyente, "mas-cuente", P.t, P.ctx), "seguimiento");
  assert.ok(P.e.ronda.seguimiento);
  assert.equal(L.manejarBoton(P.e, oyente, "mas-cuente", P.pasar(1000), P.ctx), null, "una pregunta extra cada pocos segundos");
  assert.equal(L.manejarBoton(P.e, oyente, "listo", P.t, P.ctx), null, "solo el que cuenta dice «Ya conté»");
  assert.equal(L.manejarBoton(P.e, n1, "listo", P.t, P.ctx), "fase");
  assert.equal(P.e.jugadores[n1].conto, 1);
  assert.equal(P.e.jugadores[n1].reacciones, 1);
  assert.equal(P.e.fase, "ruleta");
  assert.notEqual(P.e.ronda.narrador, n1, "el siguiente es otro");
});

test("baúl: todos cuentan antes de que alguien repita, y las preguntas no se repiten", () => {
  const P = partida("baul", { semilla: 4, slots: [1, 2, 3, 4] });
  const narradores = [], preguntas = new Set();
  for (let i = 0; i < 8; i++) {
    narradores.push(P.e.ronda.narrador);
    preguntas.add(P.e.ronda.pregunta);
    P.pasar(L.DURACION.ruleta); P.avanzar();
    L.siguiente(P.e, P.t, P.ctx);
  }
  igual(narradores.slice(0, 4).sort(), [1, 2, 3, 4]);
  igual(narradores.slice(4).sort(), [1, 2, 3, 4]);
  assert.equal(preguntas.size, 8);
});

test("baúl: «Otra pregunta» deja al mismo narrador; «Que cuente otro», la misma pregunta con otro", () => {
  const P = partida("baul", { semilla: 2 });
  P.pasar(L.DURACION.ruleta); P.avanzar();
  const n = P.e.ronda.narrador, p = P.e.ronda.pregunta;
  assert.equal(L.manejarBoton(P.e, n, "otra-pregunta", P.t, P.ctx), "fase");
  assert.equal(P.e.ronda.narrador, n);
  assert.notEqual(P.e.ronda.pregunta, p);
  assert.equal(P.e.fase, "contar");
  const p2 = P.e.ronda.pregunta;
  assert.equal(L.manejarBoton(P.e, n, "otro-narrador", P.t, P.ctx), "fase");
  assert.notEqual(P.e.ronda.narrador, n);
  assert.equal(P.e.ronda.pregunta, p2);
  assert.equal(P.e.numero, 1, "no cuenta como otra historia");
});

test("baúl con tema elegido y límite de historias: termina y resume", () => {
  const P = partida("baul", { op: { tema: "amor", rondas: 8 }, semilla: 6 });
  const amor = L.baulTema("amor").preguntas;
  for (let i = 0; i < 8; i++) {
    assert.ok(amor.includes(P.e.ronda.pregunta));
    P.pasar(L.DURACION.ruleta); P.avanzar();
    L.siguiente(P.e, P.t, P.ctx);
  }
  assert.equal(P.e.fase, "fin");
  assert.match(L.resumenFin(P.e).titulo, /8 historias/);
});

// ---------------------------------------------------------------- La canción de mi vida
test("canción: 4 opciones con la verdadera y otras del mismo género; acierto = 1 punto", () => {
  const P = partida("cancion", { semilla: 3 });
  assert.equal(P.e.fase, "escuchar");
  const r = P.e.ronda;
  assert.equal(r.opciones.length, 4);
  assert.equal(new Set(r.opciones).size, 4);
  assert.equal(r.opciones[r.correcta], L.textoCancion(r.cancion));
  const ui = L.uiParaSlot(P.e, 1, P.t, {});
  assert.equal(ui.ui, "quiz");
  assert.ok(L.responderCancion(P.e, 1, r.correcta, P.pasar(2000)));
  assert.ok(!L.responderCancion(P.e, 1, 0, P.t), "una sola respuesta");
  assert.ok(L.responderCancion(P.e, 2, (r.correcta + 1) % 4, P.t));
  assert.ok(L.responderCancion(P.e, 3, (r.correcta + 2) % 4, P.t));
  assert.equal(P.avanzar(), null, "espera un momento después de la última respuesta");
  P.pasar(L.DURACION.cierre);
  assert.equal(P.avanzar(), "revelar");
  assert.equal(P.e.jugadores[1].aciertos, 1);
  assert.equal(P.e.jugadores[2].aciertos, 0);
  assert.equal(L.uiParaSlot(P.e, 1, P.t, {}).result, "correct");
  P.pasar(L.DURACION.revelar);
  assert.equal(P.avanzar(), "recordar");
  const rec = L.uiParaSlot(P.e, 2, P.t, {});
  assert.equal(rec.ui, "tarjeta");
  assert.ok(L.RECUERDO_PREGUNTAS.includes(rec.text));
});

test("canción: corazones, «Yo cuento» y la que más recuerdos trajo", () => {
  const P = partida("cancion", { semilla: 3, op: { rondas: 5 } });
  P.pasar(L.TIEMPOS.escuchar); P.avanzar(); P.pasar(L.DURACION.revelar); P.avanzar();
  const primera = P.e.ronda.cancion.titulo;
  assert.equal(L.manejarBoton(P.e, 1, "corazon", P.t, P.ctx), "ronda");
  assert.equal(L.manejarBoton(P.e, 2, "corazon", P.t, P.ctx), "ronda");
  assert.equal(L.manejarBoton(P.e, 3, "yo-cuento", P.t, P.ctx), "ronda");
  assert.equal(P.e.ronda.cuenta, 3);
  L.manejarBoton(P.e, 2, "corazon", P.t, P.ctx);   // se arrepiente
  igual(P.e.ronda.corazones, [1]);
  L.manejarBoton(P.e, 1, "corazon", P.t, P.ctx); L.manejarBoton(P.e, 1, "corazon", P.t, P.ctx);
  L.manejarBoton(P.e, 2, "corazon", P.t, P.ctx);
  assert.equal(L.manejarBoton(P.e, 1, "siguiente", P.t, P.ctx), "fase");
  assert.equal(P.e.fase, "escuchar");
  assert.notEqual(P.e.ronda.cancion.titulo, primera, "no repite canción");
  L.manejarBoton(P.e, 0, "pausa", P.t, P.ctx);
  L.manejarBoton(P.e, 0, "terminar", P.t, P.ctx);
  assert.equal(P.e.fase, "fin");
  assert.match(L.resumenFin(P.e).sub, new RegExp(primera));
});

test("canción: sin canciones listas espera («preparando») y arranca cuando llega una", () => {
  const P = partida("cancion", { listas: [] });
  assert.equal(P.e.fase, "preparando");
  assert.equal(L.uiParaSlot(P.e, 1, P.t, {}).ui, "message");
  P.ctx.listas.push(LISTAS[0]);
  assert.equal(P.avanzar(), "escuchar");
  assert.equal(P.e.numero, 1);
  // se acaban las listas: vuelve a esperar
  P.pasar(L.TIEMPOS.escuchar); P.avanzar(); P.pasar(L.DURACION.revelar); P.avanzar();
  assert.equal(L.siguiente(P.e, P.t, P.ctx), "preparando");
});

test("canción: el género elegido manda", () => {
  const P = partida("cancion", { op: { genero: "vallenatos" } });
  assert.equal(P.e.ronda.cancion.genero, "vallenatos");
});

// ---------------------------------------------------------------- ¿Qué le hace sentir?
test("sentir: cada uno escribe (o toca una emoción), sale la nube sin nombres y luego se adivina el autor", () => {
  const P = partida("sentir", { semilla: 8, op: { estimulo: "frases" } });
  assert.equal(P.e.fase, "sentir");
  assert.equal(P.e.ronda.estimulo.tipo, "frase");
  const ui = L.uiParaSlot(P.e, 1, P.t, {});
  assert.equal(ui.ui, "text");
  assert.equal(ui.buttons.length, 6);
  assert.equal(L.manejarTexto(P.e, 1, "Mi mamá cocinando", P.pasar(3000)), "ronda");
  assert.equal(L.manejarBoton(P.e, 2, "s:nostalgia", P.t, P.ctx), "ronda");
  assert.equal(P.e.ronda.respuestas[2], "🥲 Nostalgia");
  assert.equal(L.uiParaSlot(P.e, 1, P.t, {}).sent, "Mi mamá cocinando");
  assert.equal(L.manejarTexto(P.e, 3, "El patio <de> la finca", P.t), "ronda");
  assert.equal(P.avanzar(), null, "todos respondieron pero espera un poco");
  P.pasar(8000);
  assert.equal(P.avanzar(), "nube");
  igual(P.e.ronda.orden.slice().sort(), [1, 2, 3]);
  P.pasar(L.DURACION.nubeBase + 3 * L.DURACION.nubePor);
  assert.equal(P.avanzar(), "adivinar");
  const autor = L.autorActual(P.e);
  assert.equal(L.uiParaSlot(P.e, autor, P.t, {}).emoji, "🤫");
  const otros = [1, 2, 3].filter(s => s !== autor);
  const votoUI = L.uiParaSlot(P.e, otros[0], P.t, {});
  assert.ok(!votoUI.buttons.some(b => b.id === "voto:" + otros[0]), "no se vota por uno mismo");
  assert.equal(L.manejarBoton(P.e, autor, "voto:" + otros[0], P.t, P.ctx), null, "el autor no vota");
  L.manejarBoton(P.e, otros[0], "voto:" + autor, P.t, P.ctx);
  L.manejarBoton(P.e, otros[1], "voto:" + otros[0], P.t, P.ctx);
  P.pasar(L.DURACION.cierre);
  assert.equal(P.avanzar(), "autor");
  igual(P.e.ronda.aciertos, [otros[0]]);
  assert.equal(P.e.jugadores[otros[0]].aciertos, 1);
  // siguiente tarjeta … y al final otra ronda
  assert.equal(L.siguiente(P.e, P.t, P.ctx), "adivinar");
  assert.equal(P.e.ronda.idx, 1);
});

test("sentir: el texto que llega se limpia; fuera de su momento no cuenta", () => {
  const P = partida("sentir", { op: { estimulo: "frases" } });
  L.manejarTexto(P.e, 1, "  <script>hola</script>\n ", P.t);
  assert.equal(P.e.ronda.respuestas[1], "script hola /script");
  assert.equal(L.manejarTexto(P.e, 2, "   ", P.t), null);
  P.pasar(L.TIEMPOS.sentir); P.avanzar();
  assert.equal(L.manejarTexto(P.e, 2, "tarde", P.t), null);
});

test("sentir: con una sola respuesta (o sin «adivinar») se conversa sin votar", () => {
  const P = partida("sentir", { op: { estimulo: "frases" } });
  L.manejarTexto(P.e, 1, "Paz", P.t);
  P.pasar(L.TIEMPOS.sentir); P.avanzar();
  P.pasar(L.DURACION.nubeBase + L.DURACION.nubePor);
  assert.equal(P.avanzar(), "charla");
  const Q = partida("sentir", { op: { estimulo: "frases", adivinar: false } });
  ["a", "b", "c"].forEach((x, i) => L.manejarTexto(Q.e, i + 1, x, Q.t));
  Q.pasar(L.TIEMPOS.sentir); Q.avanzar();
  assert.equal(L.siguiente(Q.e, Q.t, Q.ctx), "charla");
});

test("sentir en «mezcla»: alterna recuerdo y canción (si hay canciones listas)", () => {
  const P = partida("sentir", { op: { estimulo: "mezcla", rondas: 3, adivinar: false } });
  const tipos = [];
  for (let i = 0; i < 3; i++) {
    tipos.push(P.e.ronda.estimulo.tipo);
    P.pasar(L.TIEMPOS.sentir); P.avanzar();
    L.siguiente(P.e, P.t, P.ctx);
  }
  igual(tipos, ["frase", "cancion", "frase"]);
  assert.equal(P.e.fase, "fin");
});

// ---------------------------------------------------------------- ¿Quién de nosotros…?
test("quién: votos secretos (se puede cambiar), conteo, ganador que cuenta y el más nombrado al final", () => {
  const P = partida("quien", { op: { rondas: 10 } });
  assert.equal(P.e.fase, "votar");
  assert.match(P.e.ronda.pregunta, /^¿Quién de nosotros .+\?$/);
  const ui = L.uiParaSlot(P.e, 1, P.t, {});
  igual(ui.buttons.map(b => b.id), ["voto:1", "voto:2", "voto:3"]);
  L.manejarBoton(P.e, 1, "voto:3", P.t, P.ctx);
  L.manejarBoton(P.e, 1, "voto:2", P.t, P.ctx);   // cambia el voto
  L.manejarBoton(P.e, 2, "voto:2", P.t, P.ctx);
  assert.equal(L.manejarBoton(P.e, 3, "voto:4", P.t, P.ctx), null, "el 4 no está jugando");
  L.manejarBoton(P.e, 3, "voto:1", P.t, P.ctx);
  P.pasar(L.DURACION.cierre);
  assert.equal(P.avanzar(), "resultado");
  igual(P.e.ronda.conteo, { 1: 1, 2: 2, 3: 0 });
  igual(P.e.ronda.ganadores, [2]);
  assert.match(L.uiParaSlot(P.e, 2, P.t, {}).sub, /Te eligieron/);
  assert.equal(L.siguiente(P.e, P.t, P.ctx), "votar");
  L.manejarBoton(P.e, 0, "pausa", P.t, P.ctx);
  L.manejarBoton(P.e, 0, "terminar", P.t, P.ctx);
  assert.match(L.resumenFin(P.e).titulo, /más nombrado: Ardilla/);
});

test("quién: empate y nadie votó", () => {
  const P = partida("quien", { slots: [1, 2] });
  L.manejarBoton(P.e, 1, "voto:2", P.t, P.ctx);
  L.manejarBoton(P.e, 2, "voto:1", P.t, P.ctx);
  P.pasar(2000); P.avanzar();
  igual(P.e.ronda.ganadores, [1, 2]);
  L.siguiente(P.e, P.t, P.ctx);
  P.pasar(L.TIEMPOS.votar); P.avanzar();
  igual(P.e.ronda.ganadores, []);
  assert.match(L.vozFase(P.e), /Nadie/);
});

// ---------------------------------------------------------------- Descríbalo sin decirlo
test("descríbalo: turnos en orden, la tarjeta solo la ve quien describe y los puntos se reparten", () => {
  const P = partida("describa", { op: { vueltas: 1, tiempo: 60 } });
  assert.equal(P.e.fase, "turno");
  igual(P.e.orden, [1, 2, 3]);
  const d = P.e.ronda.describe;
  assert.equal(d, 1);
  assert.equal(L.manejarBoton(P.e, 2, "empezar-turno", P.t, P.ctx), null, "solo quien describe empieza");
  assert.equal(L.manejarBoton(P.e, 1, "empezar-turno", P.t, P.ctx), "fase");
  const yo = L.uiParaSlot(P.e, 1, P.t, {}), otro = L.uiParaSlot(P.e, 2, P.t, {});
  assert.equal(yo.ui, "tarjeta");
  const tarjeta = L.TARJETAS[P.e.ronda.tarjeta];
  assert.equal(yo.text, tarjeta.palabra.toUpperCase());
  assert.equal(yo.lines.length, 3);
  assert.ok(!JSON.stringify(otro).includes(tarjeta.palabra), "los que adivinan no ven la palabra");
  assert.equal(L.manejarBoton(P.e, 1, "ok", P.pasar(300), P.ctx), null, "doble toque");
  assert.equal(L.manejarBoton(P.e, 1, "ok", P.pasar(1000), P.ctx), "describa:ok");
  assert.equal(L.manejarBoton(P.e, 3, "yo", P.pasar(500), P.ctx), "describa:yo");
  assert.equal(L.manejarBoton(P.e, 2, "yo", P.t, P.ctx), null, "el punto ya lo reclamó otro");
  assert.equal(P.e.jugadores[1].puntos, 1);
  assert.equal(P.e.jugadores[3].puntos, 1);
  assert.equal(L.manejarBoton(P.e, 1, "paso", P.pasar(1000), P.ctx), "describa:paso");
  assert.equal(L.manejarBoton(P.e, 2, "prohibida", P.pasar(2000), P.ctx), "describa:prohibida");
  assert.equal(L.manejarBoton(P.e, 3, "prohibida", P.pasar(200), P.ctx), null, "dos avisos a la vez no saltan dos tarjetas");
  assert.equal(P.e.ronda.prohibidas.length, 1);
  P.pasar(60000);
  assert.equal(P.avanzar(), "finTurno");
  P.pasar(L.DURACION.finTurno);
  assert.equal(P.avanzar(), "turno");
  assert.equal(P.e.ronda.describe, 2);
});

test("descríbalo: el reclamo «¡Yo adiviné!» vence a los 8 segundos y las tarjetas no se repiten en la partida", () => {
  const P = partida("describa", { op: { vueltas: 2 }, slots: [1, 2] });
  L.siguiente(P.e, P.t, P.ctx);
  L.manejarBoton(P.e, 1, "ok", P.pasar(1000), P.ctx);
  assert.equal(L.manejarBoton(P.e, 2, "yo", P.pasar(L.DURACION.reclamo + 1), P.ctx), null);
  const vistas = new Set();
  for (let i = 0; i < 60; i++) { vistas.add(P.e.ronda.tarjeta); L.manejarBoton(P.e, 1, "paso", P.pasar(800), P.ctx); }
  assert.equal(vistas.size, 60);
});

test("descríbalo: se saltan los turnos de quien se desconectó y al final gana el que más puntos tiene", () => {
  const P = partida("describa", { op: { vueltas: 1 }, slots: [1, 2, 3] });
  L.salirJugador(P.e, 2);
  L.siguiente(P.e, P.t, P.ctx);
  L.manejarBoton(P.e, 1, "ok", P.pasar(1000), P.ctx);
  P.pasar(60000); P.avanzar();
  assert.equal(L.siguiente(P.e, P.t, P.ctx), "turno");
  assert.equal(P.e.ronda.describe, 3, "el 2 se fue: le toca al 3");
  L.siguiente(P.e, P.t, P.ctx);
  P.pasar(60000); P.avanzar();
  assert.equal(L.siguiente(P.e, P.t, P.ctx), "fin");
  assert.match(L.resumenFin(P.e).titulo, /Ganó el Oso/);
});

// ---------------------------------------------------------------- Pausa, START y fin
test("pausa: congela los tiempos; terminar lleva al resumen; «Otra vez» y «Otro juego»", () => {
  const P = partida("quien");
  L.accionPausa(P.e, P.pasar(1000));
  P.pasar(600000);
  assert.equal(P.avanzar(), null);
  assert.equal(L.uiParaSlot(P.e, 1, P.t, {}).title, "⏸️ Pausa");
  assert.equal(L.accionStart(P.e, P.t, P.ctx), "seguir");
  assert.equal(L.enFase(P.e, P.t), 1000);
  L.accionPausa(P.e, P.t);
  L.manejarBoton(P.e, 1, "terminar", P.t, P.ctx);
  assert.equal(P.e.fase, "fin");
  const fin = L.uiParaSlot(P.e, 1, P.t, {});
  igual(fin.buttons.map(b => b.id), ["otra", "menu"]);
  assert.equal(L.accionStart(P.e, P.t, P.ctx), "empezar");
  assert.equal(P.e.fase, "votar");
  L.accionPausa(P.e, P.t); L.manejarBoton(P.e, 1, "terminar", P.t, P.ctx);
  assert.equal(L.manejarBoton(P.e, 1, "menu", P.t, P.ctx), "fase");
  assert.equal(P.e.fase, "inicio");
});

test("START no se salta los momentos de votar o escribir, pero sí avanza los que esperan a la gente", () => {
  const P = partida("quien");
  assert.equal(L.accionStart(P.e, P.t, P.ctx), null);
  P.pasar(L.TIEMPOS.votar); P.avanzar();
  assert.equal(L.accionStart(P.e, P.t, P.ctx), "fase");
});

test("todas las pantallas del celular son mensajes chicos y válidos en cada fase", () => {
  for (const j of L.JUEGOS) {
    const P = partida(j.id, { slots: [1, 2, 3], op: j.id === "sentir" ? { estimulo: "frases" } : {} });
    for (let i = 0; i < 120 && P.e.fase !== "fin"; i++) {
      for (const s of [1, 2, 3]) {
        const ui = L.uiParaSlot(P.e, s, P.t, {});
        assert.ok(["message", "buttons", "quiz", "text", "tarjeta"].includes(ui.ui), `${j.id}/${P.e.fase}: ${ui.ui}`);
        if (ui.buttons) assert.ok(ui.buttons.length <= 6, `${j.id}/${P.e.fase}: ${ui.buttons.length} botones`);
        assert.ok(JSON.stringify(ui).length < 3000);
      }
      if (P.e.fase === "sentir") L.manejarTexto(P.e, 1 + (i % 3), "algo " + i, P.t);
      P.pasar(5000);
      if (!P.avanzar()) L.siguiente(P.e, P.t, P.ctx);
    }
  }
});

test("la voz tiene algo que decir en cada momento importante", () => {
  const P = partida("baul", { semilla: 1 });
  P.pasar(L.DURACION.ruleta); P.avanzar();
  // Con artículo: «Le toca al Oso», «Le toca a la Ardilla»
  assert.match(L.vozFase(P.e), new RegExp("^Le toca (al|a la|a) " + L.nombreDe(P.e, P.e.ronda.narrador) + "\. "));
  const Q = partida("describa");
  assert.equal(L.vozFase(Q.e), "Le toca describir al Oso.");
  L.ponerNombre(Q.e, 1, "Abuela Rosa");
  assert.equal(L.vozFase(Q.e), "Le toca describir a Abuela Rosa.", "un nombre propio va sin artículo");
  assert.equal(L.vozSinEmojis("🏆 ¡Ganó «Oso» 🐻!"), "¡Ganó Oso!");
});

// ---------------------------------------------------------------- Personas sin celular (2026-11-15)
// Pocos celulares para todos: los abuelos juegan con su nombre y los celulares de los demás les ayudan.
function conInvitados(juego, { slots = [1], invitados = ["Abuela Rosa", "Abuelo Juan"], semilla = 5, op = {} } = {}) {
  const e = L.crearEstado();
  e.juego = juego;
  Object.assign(e.op[juego], op);
  L.fijarConectados(e, slots);
  for (const n of invitados) assert.ok(L.agregarInvitado(e, n), n);
  const ctx = { azar: L.crearAzar(semilla), listas: LISTAS, catalogo: CATALOGO, recientes: [], generosCanciones: [] };
  let t = 1000;
  const res = L.manejarBoton(e, slots[0] || 0, "empezar", t, ctx);
  return { e, ctx, res, get t() { return t; }, pasar(ms) { t += ms; return t; }, avanzar() { return L.avanzar(e, t, ctx); } };
}

test("sin celular: se agregan y se quitan desde «Quiénes juegan» (texto en el celular), sin repetir y hasta 8", () => {
  const e = L.crearEstado();
  L.fijarConectados(e, [1]);
  L.manejarBoton(e, 1, "gente", 0, {});
  let ui = L.uiParaSlot(e, 1, 0, {});
  igual(ui.buttons.map(b => b.id), ["nombre", "inv-agregar", "volver"]);
  assert.equal(L.manejarBoton(e, 1, "inv-agregar", 0, {}), "pagina");
  assert.equal(L.uiParaSlot(e, 1, 0, {}).ui, "text");
  assert.equal(L.manejarTexto(e, 1, "  Abuela   Rosa ", 0), "invitados");
  assert.equal(e.paginas[1], "gente");
  const id = e.invitados[0].id;
  assert.ok(L.esInvitado(id) && id > 100);
  assert.equal(L.etiqueta(e, id), "👵 Abuela Rosa");
  assert.equal(L.manejarTexto(e, 1, "abuela rosa", 0) === null || e.invitados.length === 1, true);
  L.manejarBoton(e, 1, "inv-agregar", 0, {});
  assert.equal(L.manejarTexto(e, 1, "abuela rosa", 0), null, "no se repite");
  for (let i = 2; i <= 9; i++) L.agregarInvitado(e, "Tío " + i);
  assert.equal(e.invitados.length, L.MAX_INVITADOS);
  e.paginas[1] = "gente";
  ui = L.uiParaSlot(e, 1, 0, {});
  assert.ok(!ui.buttons.some(b => b.id === "inv-agregar"), "con 8 ya no se agregan más");
  assert.match(ui.sub, /Abuela Rosa/);
  L.manejarBoton(e, 1, "inv-quitar", 0, {});
  assert.equal(L.manejarBoton(e, 1, "inv-q:" + id, 0, {}), "invitados");
  assert.ok(!e.invitados.some(i => i.id === id));
  assert.equal(L.agregarInvitado(e, "Nueva"), id, "el número libre se vuelve a usar");
  // en el menú principal se ve cuántos hay
  e.paginas[1] = "main";
  assert.match(L.uiParaSlot(e, 1, 0, {}).buttons.find(b => b.id === "gente").label, /\+8 sin celular/);
});

test("sin celular: el baúl los elige en la ruleta y cualquier celular maneja su turno", () => {
  const P = conInvitados("baul", { slots: [1], invitados: ["Abuela Rosa", "Abuelo Juan", "Tía Luz"] });
  const vistos = new Set();
  for (let k = 0; k < 8; k++) {
    if (P.e.fase === "ruleta") { P.pasar(L.DURACION.ruleta); P.avanzar(); }
    const n = P.e.ronda.narrador;
    vistos.add(n);
    if (L.esInvitado(n)) {
      const ui = L.uiParaSlot(P.e, 1, P.t, {});
      assert.equal(ui.ui, "tarjeta");
      assert.match(ui.title, /Cuenta/);
      assert.ok(["listo", "otra-pregunta", "otro-narrador", "mas-cuente"].every(id => ui.buttons.some(b => b.id === id)));
      assert.ok(ui.buttons.length <= 6);
    }
    assert.equal(L.manejarBoton(P.e, 1, "listo", P.t, P.ctx), "fase", `ronda ${k}: el celular termina el turno de ${n}`);
  }
  assert.equal(vistos.size, 4, "le tocó a todos: al celular y a los tres sin celular");
  assert.ok(L.resumenFin(P.e).lista.some(x => L.esInvitado(x.slot) && x.valor > 0), "sus historias cuentan en el resumen");
});

test("sin celular: el baúl se juega aunque no haya ningún celular (START lleva los turnos)", () => {
  const P = conInvitados("baul", { slots: [], invitados: ["Abuela Rosa", "Abuelo Juan"] });
  assert.equal(P.res, "empezar");
  assert.ok(L.esInvitado(P.e.ronda.narrador));
  P.pasar(L.DURACION.ruleta); P.avanzar();
  assert.equal(L.accionStart(P.e, P.t, P.ctx), "fase");
});

test("sin celular: «¿Quién de nosotros?» con un solo celular y dos abuelos; el celular anota sus votos en secreto", () => {
  const P = conInvitados("quien", { slots: [1] });
  assert.equal(P.res, "empezar", "1 celular + 2 personas sin celular alcanzan");
  const [a, b] = L.idsInvitados(P.e);
  igual(P.e.ronda.candidatos, [1, a, b]);
  assert.equal(L.manejarBoton(P.e, 1, "voto:" + a, P.t, P.ctx), "ronda");
  let ui = L.uiParaSlot(P.e, 1, P.t, {});
  assert.ok(ui.buttons.some(x => x.id === "por"), "después de votar ofrece los votos de los que no tienen celular");
  L.manejarBoton(P.e, 1, "por", P.t, P.ctx);
  ui = L.uiParaSlot(P.e, 1, P.t, {});
  igual(ui.buttons.map(x => x.id), ["por:" + a, "por:" + b, "volver-juego"]);
  L.manejarBoton(P.e, 1, "por:" + a, P.t, P.ctx);
  ui = L.uiParaSlot(P.e, 1, P.t, {});
  assert.match(ui.title, /Vota Abuela Rosa/);
  assert.equal(L.manejarBoton(P.e, 1, "vi:" + b, P.t, P.ctx), "ronda");
  assert.equal(P.e.ronda.votos[a], b);
  assert.equal(P.avanzar(), null, "falta el voto del abuelo: espera");
  L.manejarBoton(P.e, 1, "por:" + b, P.t, P.ctx);
  L.manejarBoton(P.e, 1, "vi:" + a, P.t, P.ctx);
  P.pasar(1500);
  assert.equal(P.avanzar(), "resultado", "votaron los tres: se cierra");
  igual(P.e.ronda.ganadores, [a]);
  assert.ok(L.tiempoVotar(P.e) > L.TIEMPOS.votar, "con personas sin celular hay más tiempo para votar");
});

test("sin celular: en «¿Qué le hace sentir?» un celular escribe por ellos y no adivina lo que él escribió", () => {
  const P = conInvitados("sentir", { slots: [1, 2], invitados: ["Abuela Rosa"], op: { estimulo: "frases" } });
  const a = L.idsInvitados(P.e)[0];
  let ui = L.uiParaSlot(P.e, 1, P.t, {});
  assert.ok(ui.buttons.length <= 6 && ui.buttons.some(x => x.id === "por"));
  L.manejarBoton(P.e, 1, "por", P.t, P.ctx);
  L.manejarBoton(P.e, 1, "por:" + a, P.t, P.ctx);
  ui = L.uiParaSlot(P.e, 1, P.t, {});
  assert.equal(ui.ui, "text");
  assert.match(ui.title, /Qué siente Abuela Rosa/);
  assert.equal(L.manejarTexto(P.e, 1, "el olor del café de la finca", P.t), "ronda");
  assert.equal(P.e.ronda.respuestas[a], "el olor del café de la finca");
  assert.equal(P.e.ronda.respuestas[1], undefined, "no se mezcla con la respuesta del celular");
  assert.equal(P.e.paginas[1], "por");
  L.manejarBoton(P.e, 1, "volver-juego", P.t, P.ctx);
  L.manejarTexto(P.e, 1, "mi infancia", P.t);
  L.manejarTexto(P.e, 2, "paz", P.t);
  P.pasar(9000); P.avanzar();
  while (P.e.fase === "nube") { P.pasar(30000); P.avanzar(); }
  // le toca a la de la abuela: el celular 1 no vota (él la escribió)
  while (P.e.fase === "adivinar" && L.autorActual(P.e) !== a) { P.pasar(30000); P.avanzar(); if (P.e.fase === "autor") L.siguiente(P.e, P.t, P.ctx); }
  if (P.e.fase === "adivinar") {
    igual(L.votantesSentir(P.e), [2]);
    assert.match(L.uiParaSlot(P.e, 1, P.t, {}).text, /escribiste por Abuela Rosa/);
    assert.equal(L.manejarBoton(P.e, 1, "voto:" + a, P.t, P.ctx), null);
    assert.equal(L.manejarBoton(P.e, 2, "voto:" + a, P.t, P.ctx), "ronda");
  }
});

test("sin celular: en «Descríbalo» les toca turno y la palabra llega al celular que les ayuda", () => {
  const P = conInvitados("describa", { slots: [1, 2], invitados: ["Abuela Rosa"], op: { vueltas: 1 } });
  const a = L.idsInvitados(P.e)[0];
  igual(P.e.orden, [1, 2, a]);
  let turnos = 0;
  while (P.e.fase !== "fin" && turnos < 5) {
    turnos++;
    const r = P.e.ronda;
    if (r.describe === a) {
      assert.ok([1, 2].includes(r.ayuda), "un celular le ayuda");
      const ui = L.uiParaSlot(P.e, r.ayuda, P.t, {});
      assert.match(ui.title, /Pásale este celular a Abuela Rosa/);
      assert.equal(L.manejarBoton(P.e, r.ayuda, "empezar-turno", P.t, P.ctx), "fase");
      const otro = r.ayuda === 1 ? 2 : 1;
      assert.equal(L.uiParaSlot(P.e, r.ayuda, P.t, {}).ui, "tarjeta", "la palabra sale en el celular que ayuda");
      assert.equal(L.uiParaSlot(P.e, otro, P.t, {}).ui, "buttons", "el otro adivina");
      P.pasar(1000);
      assert.equal(L.manejarBoton(P.e, r.ayuda, "ok", P.t, P.ctx), "describa:ok");
      assert.equal(P.e.jugadores[a].puntos, 1, "el punto es de la abuela, no del dueño del celular");
    } else {
      L.manejarBoton(P.e, r.describe, "empezar-turno", P.t, P.ctx);
    }
    P.pasar(200000); P.avanzar();
    P.pasar(20000); P.avanzar();
  }
  assert.equal(P.e.fase, "fin");
  assert.equal(turnos, 3);
});

test("sin celular: en «La canción de mi vida» un celular les da la palabra", () => {
  const P = conInvitados("cancion", { slots: [1], invitados: ["Abuela Rosa", "Abuelo Juan"] });
  if (P.e.fase === "escuchar") { P.pasar(L.TIEMPOS.escuchar + 10); P.avanzar(); P.pasar(L.DURACION.revelar + 10); P.avanzar(); }
  assert.equal(P.e.fase, "recordar");
  const ui = L.uiParaSlot(P.e, 1, P.t, {});
  assert.ok(ui.buttons.some(b => b.id === "cuenta-inv"));
  assert.equal(L.manejarBoton(P.e, 1, "cuenta-inv", P.t, P.ctx), "ronda");
  const c1 = P.e.ronda.cuenta;
  assert.ok(L.esInvitado(c1));
  L.manejarBoton(P.e, 1, "cuenta-inv", P.t, P.ctx);
  assert.ok(L.esInvitado(P.e.ronda.cuenta) && P.e.ronda.cuenta !== c1, "la próxima vez le toca al otro");
});
