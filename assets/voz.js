// Voz del Centro Multimedia para los juegos propios: Piper en el Mac (/api/tts), natural y sin internet.
// Si Piper no responde, usa la voz del navegador (robótica, pero algo es algo).
//
//   CMVoz.decir("¡Con la B, el doce!")          -> Promise que se cumple al terminar; las frases se encolan
//   CMVoz.decir(texto, { rapidez: 1.15, volumen: 1 })   rapidez > 1 = más despacio (más claro para los mayores)
//   CMVoz.decir(texto, { region: "costeno" })           narrador regional (ver /assets/regiones.js y VOCES_REGION en server.py)
//   CMVoz.precargar(["frase 1", "frase 2"], { rapidez, region })  -> el Mac las genera de una vez (p. ej. las 75 balotas)
//   CMVoz.precargar([{ texto, region }, …], { rapidez })        -> cada frase con su propio narrador, en ese orden
//   CMVoz.callar()                               -> corta lo que suena y vacía la cola
//   CMVoz.alHablar = on => …                     -> avisa al empezar/terminar de hablar (CMMusica la usa para bajarse)
//   CMVoz.ctx()                                  -> AudioContext compartido (para efectos de sonido y la música)
(function () {
  let ctx = null, actual = null, cola = Promise.resolve(), gen = 0, hablando = false;
  const datos = new Map();   // "región|rapidez|texto" -> Promise<ArrayBuffer> (WAV sin decodificar: ocupa menos memoria)
  const api = { alHablar: null };

  function audioCtx() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  function avisar(on) {
    if (on === hablando) return;
    hablando = on;
    try { if (typeof api.alHablar === "function") api.alHablar(on); } catch (e) {}
  }
  function rap(r) { return Math.max(0.6, Math.min(1.8, +r || 1)); }
  function reg(r) { return /^[a-z]{2,20}$/.test(r || "") ? r : ""; }
  function traer(texto, rapidez, region) {
    const k = region + "|" + rapidez.toFixed(2) + "|" + texto;
    if (!datos.has(k)) {
      const p = fetch(`/api/tts?t=${encodeURIComponent(texto)}&r=${rapidez.toFixed(2)}${region ? "&v=" + region : ""}`)
        .then(r => { if (!r.ok) throw new Error("tts " + r.status); return r.arrayBuffer(); });
      datos.set(k, p);
      p.catch(() => datos.delete(k));
      if (datos.size > 150) datos.delete(datos.keys().next().value);
    }
    return datos.get(k);
  }
  function respaldo(texto, rapidez) {
    return new Promise(ok => {
      if (!("speechSynthesis" in window)) return ok();
      try {
        const u = new SpeechSynthesisUtterance(texto);
        u.lang = "es-CO";
        const v = speechSynthesis.getVoices().find(x => /^es/i.test(x.lang));
        if (v) u.voice = v;
        u.rate = 1 / rapidez;
        u.onend = u.onerror = () => ok();
        speechSynthesis.speak(u);
        setTimeout(ok, 12000);
      } catch (e) { ok(); }
    });
  }

  api.decir = function (texto, op = {}) {
    texto = String(texto || "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (!texto) return cola;
    const rapidez = rap(op.rapidez), volumen = op.volumen == null ? 1 : op.volumen, g = gen, region = reg(op.region);
    traer(texto, rapidez, region).catch(() => {});   // que el Mac empiece a generarla ya
    cola = cola.then(async () => {
      if (g !== gen) return;
      let ok = false;
      try {
        const ab = await traer(texto, rapidez, region);
        if (g !== gen) return;
        const a = audioCtx();
        const buf = await a.decodeAudioData(ab.slice(0));
        if (g !== gen) return;
        const src = a.createBufferSource(), gn = a.createGain();
        gn.gain.value = volumen;
        src.buffer = buf;
        src.connect(gn).connect(a.destination);
        actual = src;
        avisar(true);
        await new Promise(r => { src.onended = r; src.start(); });
        ok = true;
      } catch (e) {}
      if (!ok && g === gen) { avisar(true); await respaldo(texto, rapidez); }
      actual = null;
      avisar(false);
    });
    return cola;
  };

  api.precargar = function (textos, op = {}) {
    // Cada frase: un texto (con op.region) o { texto, region } si cada una tiene su narrador
    const limpio = t => String(t || "").replace(/\s+/g, " ").trim();
    const lista = (textos || []).map(t => (t && typeof t === "object" ? (limpio(t.texto) ? { t: limpio(t.texto), v: reg(t.region) } : "") : limpio(t)))
      .filter(Boolean).slice(0, 200);
    if (!lista.length) return;
    fetch("/api/tts/precargar", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ textos: lista, r: rap(op.rapidez), v: reg(op.region) }) }).catch(() => {});
  };

  api.callar = function () {
    gen++;
    try { if (actual) actual.stop(); } catch (e) {}
    try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch (e) {}
    actual = null;
    cola = Promise.resolve();
    avisar(false);
  };

  api.ctx = audioCtx;
  window.CMVoz = api;
})();
