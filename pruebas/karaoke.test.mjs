// Pruebas del Karaoke (karaoke.html). Ejecutar desde la raíz del proyecto:
//   node --test pruebas/karaoke.test.mjs
// Se prueba la lógica pura que está entre «// <logica>» y «// </logica>» dentro de karaoke.html.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../karaoke.html", import.meta.url), "utf8");
const bloque = html.match(/\/\/ <logica>\n([\s\S]*?)\/\/ <\/logica>/);
if (!bloque) throw new Error("No se encontró el bloque // <logica> … // </logica> en karaoke.html");
const logica = bloque[1];

const K = new Function(`${logica}
return { GENEROS, CANCIONES, CATALOGO, URL_BUSQUEDA, MAX_RECIENTES, CLAVE_RECIENTES, urlBusqueda, mensajeBusqueda,
  normalizar, claveCancion, cancionesDe, alAzar, agregarReciente, leerRecientes, guardarRecientes, moverEnCuadricula, pedirAbrir };`)();

// Normalización propia de las pruebas (no depende del código probado)
const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const buscar = titulo => K.CATALOGO.find(c => c.titulo === titulo);

// Almacenamiento falso tipo localStorage
function memoria(inicial = {}) {
  const datos = { ...inicial };
  return {
    datos,
    getItem: k => (k in datos ? datos[k] : null),
    setItem: (k, v) => { datos[k] = String(v); },
  };
}
const roto = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("QuotaExceededError"); } };

// ------------------------------------------------------------------------------------------------
// Catálogo
// ------------------------------------------------------------------------------------------------
test("el catálogo tiene al menos 150 canciones repartidas en los 8 géneros pedidos", () => {
  assert.ok(K.CATALOGO.length >= 150, `solo hay ${K.CATALOGO.length} canciones`);
  assert.deepEqual(K.GENEROS.map(g => g.nombre), [
    "Boleros", "Vallenatos clásicos", "Baladas en español (70-90)", "Rancheras", "Salsa",
    "Cumbias y tropicales", "Pop y rock en español", "Clásicos en inglés",
  ]);
  assert.deepEqual(Object.keys(K.CANCIONES).sort(), K.GENEROS.map(g => g.id).sort(), "cada género tiene su lista y viceversa");
  for (const g of K.GENEROS) {
    const n = K.cancionesDe(g.id).length;
    assert.ok(n >= 15, `${g.nombre} tiene solo ${n} canciones`);
    assert.match(g.emoji, /\p{Extended_Pictographic}/u);
    assert.ok(g.colores.every(c => /^#[0-9a-f]{6}$/i.test(c)), `colores de ${g.nombre}`);
  }
  assert.equal(K.CATALOGO.length, Object.values(K.CANCIONES).reduce((s, l) => s + l.length, 0));
});

test("no hay canciones duplicadas (ni el mismo título dos veces)", () => {
  const pares = new Map(), titulos = new Map();
  for (const c of K.CATALOGO) {
    const par = `${norm(c.titulo)}|${norm(c.artista)}`;
    assert.ok(!pares.has(par), `repetida: ${c.titulo} — ${c.artista}`);
    pares.set(par, c);
    const t = norm(c.titulo);
    assert.ok(!titulos.has(t), `título repetido: «${c.titulo}» (${titulos.get(t)?.artista} y ${c.artista})`);
    titulos.set(t, c);
  }
  assert.equal(new Set(K.CATALOGO.map(K.claveCancion)).size, K.CATALOGO.length);
});

test("cada canción tiene solo título y artista, bien escritos (sin letras)", () => {
  for (const c of K.CATALOGO) {
    assert.deepEqual(Object.keys(c).sort(), ["artista", "genero", "titulo"]);
    for (const [campo, max] of [["titulo", 45], ["artista", 40]]) {
      const v = c[campo];
      assert.equal(typeof v, "string");
      assert.ok(v.length > 0 && v.length <= max, `${campo} demasiado largo o vacío: «${v}»`);
      assert.equal(v, v.trim(), `espacios sobrantes: «${v}»`);
      assert.ok(!/\s{2,}|[\n\r\t]/.test(v), `espacios raros: «${v}»`);
      assert.ok(!/[“”‘’]/.test(v), `comillas tipográficas: «${v}»`);
    }
  }
});

// ------------------------------------------------------------------------------------------------
// URL de búsqueda y mensaje
// ------------------------------------------------------------------------------------------------
test("la URL de búsqueda se arma como pide el servidor", () => {
  const c = buscar("Sabor a mí");
  assert.equal(K.urlBusqueda(c),
    "https://www.youtube.com/results?search_query=karaoke%20Sabor%20a%20m%C3%AD%20Eydie%20Gorm%C3%A9%20y%20Los%20Panchos%20con%20letra");
  assert.equal(K.urlBusqueda({ titulo: "Hey", artista: "Julio Iglesias" }),
    "https://www.youtube.com/results?search_query=" + encodeURIComponent("karaoke Hey Julio Iglesias con letra"));
  assert.equal(K.urlBusqueda(buscar("Bridge over Troubled Water")),
    "https://www.youtube.com/results?search_query=karaoke%20Bridge%20over%20Troubled%20Water%20Simon%20%26%20Garfunkel%20con%20letra");
});

test("el apóstrofo va como %27 porque el servidor rechaza las URLs con '", () => {
  const url = K.urlBusqueda(buscar("Can't Help Falling in Love"));
  assert.ok(url.includes("Can%27t%20Help"), url);
  assert.ok(!url.includes("'"));
  assert.ok(K.urlBusqueda(buscar("Llorarás")).includes("D%27Le%C3%B3n"));
});

test("todas las canciones del catálogo dan una URL que el servidor acepta", () => {
  for (const c of K.CATALOGO) {
    const url = K.urlBusqueda(c);
    // Mismo filtro que /api/open_url en server.py
    assert.ok(url.startsWith("https://www.youtube.com/"), url);
    assert.ok(![..." \"'<>"].some(ch => url.includes(ch)), `carácter no permitido en ${url}`);
    const q = new URL(url).searchParams.get("search_query");
    assert.equal(q, `karaoke ${c.titulo} ${c.artista} con letra`);
    assert.equal(url, K.URL_BUSQUEDA + encodeURIComponent(`karaoke ${c.titulo} ${c.artista} con letra`).replaceAll("'", "%27"));
  }
});

test("el mensaje de confirmación dice qué se busca", () => {
  assert.equal(K.mensajeBusqueda(buscar("El triste")), 'Buscando "El triste — José José" en YouTube…');
});

// ------------------------------------------------------------------------------------------------
// Cantadas hace poco (localStorage)
// ------------------------------------------------------------------------------------------------
test("agregarReciente pone la última primero, sin repetir y máximo 8", () => {
  let lista = [];
  const diez = K.CATALOGO.slice(0, 10);
  for (const c of diez) lista = K.agregarReciente(lista, c);
  assert.equal(K.MAX_RECIENTES, 8);
  assert.equal(lista.length, 8);
  assert.deepEqual(lista, diez.slice(2).reverse());
  const repetida = diez[5];
  lista = K.agregarReciente(lista, { ...repetida });  // otra copia del mismo objeto también cuenta como la misma
  assert.equal(lista.length, 8);
  assert.equal(lista[0].titulo, repetida.titulo);
  assert.equal(lista.filter(c => c.titulo === repetida.titulo).length, 1);
  assert.deepEqual(K.agregarReciente(undefined, diez[0]), [diez[0]]);
});

test("guardar y leer las recientes en el almacenamiento", () => {
  const mem = memoria();
  const tres = [buscar("Amor eterno"), buscar("La gota fría"), buscar("My Way")];
  assert.equal(K.guardarRecientes(mem, tres), true);
  const guardado = JSON.parse(mem.datos[K.CLAVE_RECIENTES]);
  assert.deepEqual(guardado[0], { titulo: "Amor eterno", artista: "Rocío Dúrcal", genero: "rancheras" });
  const leidas = K.leerRecientes(mem);
  assert.deepEqual(leidas, tres);
  assert.ok(leidas.every(c => K.CATALOGO.includes(c)), "devuelve los objetos del catálogo");
});

test("leer recientes aguanta datos dañados, viejos o un almacenamiento que falla", () => {
  assert.deepEqual(K.leerRecientes(null), []);
  assert.deepEqual(K.leerRecientes(roto), []);
  assert.equal(K.guardarRecientes(roto, [buscar("My Way")]), false);
  assert.equal(K.guardarRecientes(null, []), false);
  for (const malo of ["{no es json", '"texto"', "42", "null", '{"titulo":"My Way"}']) {
    assert.deepEqual(K.leerRecientes(memoria({ [K.CLAVE_RECIENTES]: malo })), [], malo);
  }
  const mezcla = JSON.stringify([
    null, 7, { titulo: 5, artista: "x" },
    { titulo: "Canción que ya no está", artista: "Nadie" },
    { titulo: "sabor a mi", artista: "EYDIE GORMÉ Y LOS PANCHOS" },  // se reconoce sin tildes ni mayúsculas
    { titulo: "Sabor a mí", artista: "Eydie Gormé y Los Panchos" },  // repetida
    { titulo: "Matador", artista: "Los Fabulosos Cadillacs", genero: "otro" },
  ]);
  const leidas = K.leerRecientes(memoria({ [K.CLAVE_RECIENTES]: mezcla }));
  assert.deepEqual(leidas.map(c => c.titulo), ["Sabor a mí", "Matador"]);
  assert.equal(leidas[1].genero, "pop");
  const muchas = JSON.stringify(K.CATALOGO.slice(0, 20));
  assert.equal(K.leerRecientes(memoria({ [K.CLAVE_RECIENTES]: muchas })).length, 8);
});

// ------------------------------------------------------------------------------------------------
// Al azar y navegación
// ------------------------------------------------------------------------------------------------
test("al azar elige dentro de la lista y evita repetir la última", () => {
  const lista = K.cancionesDe("salsa");
  assert.equal(K.alAzar(lista, () => 0), lista[0]);
  assert.equal(K.alAzar(lista, () => 0.9999999), lista[lista.length - 1]);
  assert.equal(K.alAzar(lista, () => 1), lista[lista.length - 1], "rnd() = 1 no se sale de la lista");
  assert.equal(K.alAzar(lista, () => 0, lista[0]), lista[1], "evita la última cantada");
  assert.equal(K.alAzar([lista[0]], () => 0, lista[0]), lista[0], "si solo hay una, la repite");
  assert.equal(K.alAzar([], () => 0), null);
  for (let i = 0; i < 200; i++) assert.ok(lista.includes(K.alAzar(lista)));
});

test("moverEnCuadricula: flechas en 3 columnas", () => {
  const n = 8, cols = 3;  // filas: [0 1 2] [3 4 5] [6 7]
  const m = (i, d) => K.moverEnCuadricula(i, d, n, cols);
  assert.deepEqual(m(0, "izq"), { i: 0 });
  assert.deepEqual(m(2, "der"), { i: 3 }, "a la derecha del final de la fila sigue la fila de abajo");
  assert.deepEqual(m(7, "der"), { i: 7 });
  assert.deepEqual(m(1, "arriba"), { fuera: "arriba" });
  assert.deepEqual(m(4, "arriba"), { i: 1 });
  assert.deepEqual(m(1, "abajo"), { i: 4 });
  assert.deepEqual(m(5, "abajo"), { i: 7 }, "si abajo no hay nada en esa columna, va a la última");
  assert.deepEqual(m(7, "abajo"), { i: 7 });
  assert.deepEqual(K.moverEnCuadricula(0, "abajo", 0, cols), { i: 0 });
});

// ------------------------------------------------------------------------------------------------
// Llamada al servidor
// ------------------------------------------------------------------------------------------------
test("pedirAbrir hace el POST a /api/open_url con la URL en JSON", async () => {
  const llamadas = [];
  const url = K.urlBusqueda(buscar("La pollera colorá"));
  const r = await K.pedirAbrir(url, async (ruta, opciones) => {
    llamadas.push([ruta, opciones]);
    return { ok: true, status: 200, json: async () => ({ ok: true, launched: "ytcinema" }) };
  });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(llamadas, [["/api/open_url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  }]]);
});

test("pedirAbrir avisa los errores del servidor y de red", async () => {
  const resp = (status, cuerpo) => async () => ({ ok: status < 400, status, json: async () => cuerpo });
  assert.deepEqual(await K.pedirAbrir("x", resp(400, { error: "bad_url" })), { ok: false, error: "bad_url" });
  assert.deepEqual(await K.pedirAbrir("x", resp(403, { error: "local_only" })), { ok: false, error: "local_only" });
  assert.deepEqual(await K.pedirAbrir("x", async () => ({ ok: false, status: 501, json: async () => { throw new SyntaxError(); } })),
    { ok: false, error: "http_501" });
  assert.deepEqual(await K.pedirAbrir("x", async () => { throw new TypeError("Failed to fetch"); }), { ok: false, error: "red" });
});

// ------------------------------------------------------------------------------------------------
// Archivo
// ------------------------------------------------------------------------------------------------
test("karaoke.html es autocontenido y usa el hub sin WebSocket", () => {
  assert.ok(!/<script[^>]+src=/i.test(html), "sin scripts externos");
  assert.ok(!/<link\b/i.test(html), "sin hojas de estilo externas");
  const urls = html.match(/https?:\/\/[^\s"'`)]+/g) || [];
  assert.ok(urls.length > 0 && urls.every(u => u.startsWith("https://www.youtube.com/")), `solo YouTube: ${urls.join(", ")}`);
  assert.ok(html.includes('url("/assets/fonts/outfit-latin-wght.woff2")'));
  assert.ok(!/new WebSocket/.test(html), "el Karaoke no usa el WebSocket de juego");
  assert.ok(!/\b(document|window|localStorage)\b/.test(logica), "la lógica no toca el DOM");
  assert.ok(!html.includes("\r"), "finales de línea LF");
  assert.ok(html.includes("En YouTube: usa el touchpad del celular para tocar el video; 🏠 vuelve a esta lista de canciones"));
});
