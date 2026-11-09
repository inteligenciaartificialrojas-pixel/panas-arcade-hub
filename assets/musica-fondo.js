// Música de fondo para los juegos propios (Bingo, Preguntas, Tejo…): canciones del catálogo
// (assets/canciones.js) que el Mac baja de YouTube la primera vez y guarda (las mismas del Karaoke,
// /api/karaoke/song). Después suenan sin internet. Se baja sola mientras habla la voz (CMVoz).
// Cargar antes: /assets/canciones.js y /assets/voz.js
//
//   CMMusica.GENEROS               -> [{ id, nombre, emoji }] para el menú (el primero es { id: "", nombre: "Sin música" })
//   CMMusica.poner("cumbias")      -> prepara y hace sonar canciones de ese género, al azar ("" = apagar)
//   CMMusica.apagar()
//   CMMusica.siguiente()           -> salta a otra canción del género
//   CMMusica.bajar(true | false)   -> más bajita mientras habla alguien (CMVoz.alHablar ya lo hace solo)
//   CMMusica.volumen(0..1)         -> volumen de la música (por defecto 0,4)
//   CMMusica.estado()              -> { genero, nombre, sonando: "Título — Artista" | "", preparando: bool }
//   CMMusica.alCambiar = est => …  -> para mostrar «🎵 Sonando: …» en la pantalla o en el celular
(function () {
  const voz = window.CMVoz;
  const audio = new Audio();
  audio.preload = "auto";
  let nodo = null, ganancia = null, vol = 0.4, abajo = false;
  let genero = "", cola = [], listas = [], idx = -1, enCurso = 0, sonando = null, generacion = 0, cacheadas = null;
  const api = { alCambiar: null };

  api.GENEROS = [{ id: "", nombre: "Sin música", emoji: "🔇" },
    ...((typeof GENEROS !== "undefined" ? GENEROS : []).map(g => ({ id: g.id, nombre: g.corto || g.nombre, emoji: g.emoji })))];

  const clave = (a, t) => {
    const n = String(`${a} ${t}`).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    return (n.replace(/ /g, "-") || "cancion").slice(0, 90);
  };
  function ctx() { return voz && voz.ctx ? voz.ctx() : null; }
  function montar() {
    if (nodo) return true;
    const a = ctx();
    if (!a) return false;
    try {
      nodo = a.createMediaElementSource(audio);
      ganancia = a.createGain();
      ganancia.gain.value = 0;
      nodo.connect(ganancia).connect(a.destination);
      return true;
    } catch (e) { return false; }
  }
  function nivel() { return abajo ? vol * 0.22 : vol; }
  function aplicar(seg = 0.4) {
    if (!ganancia) return;
    const a = ctx(), t = a.currentTime;
    ganancia.gain.cancelScheduledValues(t);
    ganancia.gain.setValueAtTime(ganancia.gain.value, t);
    ganancia.gain.linearRampToValueAtTime(sonando ? nivel() : 0, t + seg);
  }
  function avisar() {
    try { if (typeof api.alCambiar === "function") api.alCambiar(api.estado()); } catch (e) {}
  }
  function barajar(lista) {
    const l = lista.slice();
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    return l;
  }

  async function preparar(c, gen) {
    enCurso++;
    try {
      const t0 = Date.now();
      while (gen === generacion && Date.now() - t0 < 180000) {
        let r = null;
        try { r = await (await fetch(`/api/karaoke/song?artist=${encodeURIComponent(c.artista)}&title=${encodeURIComponent(c.titulo)}`)).json(); } catch (e) {}
        if (gen !== generacion) return;
        if (r && r.state === "listo" && r.meta) {
          listas.push(r.meta);
          if (!sonando) reproducir(listas.length - 1);
          else avisar();
          return;
        }
        if (r && r.state === "error") return;
        await new Promise(ok => setTimeout(ok, 2500));
      }
    } finally {
      enCurso--;
      if (gen === generacion) seguirPreparando(gen);
    }
  }
  function seguirPreparando(gen) {
    // Dos a la vez como máximo y hasta tener unas 8 listas (el Mac baja una canción a la vez)
    while (gen === generacion && enCurso < 2 && cola.length && listas.length + enCurso < 8) preparar(cola.shift(), gen);
    avisar();
  }

  function reproducir(i) {
    if (!listas.length || !montar()) return;
    idx = (i + listas.length) % listas.length;
    const m = listas[idx];
    sonando = m;
    audio.src = "/api/karaoke/audio?key=" + encodeURIComponent(m.key);
    audio.currentTime = 0;
    audio.play().then(() => aplicar(1.5)).catch(() => {});
    avisar();
  }
  audio.addEventListener("ended", () => { if (genero) reproducir(idx + 1); });
  audio.addEventListener("error", () => { if (genero && listas.length > 1) { listas.splice(idx, 1); reproducir(idx); } });

  // Al pasar de género en género (botón «Música» varias veces) no se empieza a bajar nada hasta que
  // la elección se queda quieta 1,5 s: si no, el Mac se pone a bajar boleros, vallenatos… y la elegida espera.
  let espera = null;
  api.poner = function (g) {
    g = g || "";
    if (g === genero) return;
    clearTimeout(espera);
    if (!g) return api.apagar();
    genero = g;
    generacion++;
    avisar();
    espera = setTimeout(() => empezar(g), 1500);
  };
  async function empezar(g) {
    if (g !== genero) return;
    const gen = ++generacion;
    listas = []; idx = -1;
    const canciones = (typeof CATALOGO !== "undefined" ? CATALOGO : []).filter(c => c.genero === g);
    // Primero las que ya están guardadas en el Mac (suenan al instante); luego las demás
    if (!cacheadas) { try { cacheadas = new Set((await (await fetch("/api/karaoke/cached")).json()).keys || []); } catch (e) { cacheadas = new Set(); } }
    if (gen !== generacion) return;
    const ya = barajar(canciones.filter(c => cacheadas.has(clave(c.artista, c.titulo))));
    const faltan = barajar(canciones.filter(c => !cacheadas.has(clave(c.artista, c.titulo))));
    cola = [...ya, ...faltan];
    if (sonando) { sonando = null; aplicar(0.6); setTimeout(() => { if (gen === generacion && !sonando) audio.pause(); }, 650); }
    seguirPreparando(gen);
  }

  api.apagar = function () {
    clearTimeout(espera);
    genero = ""; generacion++; cola = []; listas = []; sonando = null;
    aplicar(0.8);
    setTimeout(() => { if (!sonando) audio.pause(); }, 850);
    avisar();
  };
  api.siguiente = function () { if (listas.length > 1) reproducir(idx + 1); };
  api.bajar = function (on) { abajo = !!on; aplicar(on ? 0.25 : 0.9); };
  api.volumen = function (v) { vol = Math.max(0, Math.min(1, +v)); aplicar(0.3); };
  api.estado = function () {
    const g = api.GENEROS.find(x => x.id === genero);
    return { genero, nombre: g ? g.nombre : "", sonando: sonando ? `${sonando.title} — ${sonando.artist}` : "",
      preparando: !!genero && !sonando };
  };

  if (voz) voz.alHablar = on => api.bajar(on);
  window.CMMusica = api;
})();
