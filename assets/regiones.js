// Narradores regionales del Centro Multimedia: quién comenta los juegos y con qué acento.
// La jerga de cada región la pone cada juego (bancos de dichos por región); el acento y el timbre
// los pone el Mac (VOCES_REGION en server.py). Esta es la lista común y la elección del narrador.
//
//   CMRegion.LISTA                  -> [{ id, nombre, quien, emoji, de }]
//   CMRegion.modo()                 -> "todas" (rotan) o el id de una región fija; se guarda en este Mac
//   CMRegion.siguienteModo()        -> pasa a la siguiente opción (todas → paisa → costeño → … → todas)
//   CMRegion.etiqueta(modo)         -> "Todas las regiones" / "Paisa"…
//   CMRegion.turno()                -> el narrador que sigue: en «todas» rota sin repetir hasta pasar por todos
//   CMRegion.info(id)               -> { nombre, quien, emoji, de }
(function () {
  const LISTA = [
    { id: "paisa",         nombre: "Paisa",         quien: "el Paisa",         emoji: "☕", de: "Antioquia y el Eje Cafetero" },
    { id: "costeno",       nombre: "Costeño",       quien: "el Costeño",       emoji: "🌴", de: "la Costa Caribe" },
    { id: "rolo",          nombre: "Rolo",          quien: "el Rolo",          emoji: "🏙️", de: "Bogotá" },
    { id: "boyaco",        nombre: "Boyaco",        quien: "el Boyaco",        emoji: "🥔", de: "Boyacá" },
    { id: "pastuso",       nombre: "Pastuso",       quien: "el Pastuso",       emoji: "🌋", de: "Nariño" },
    { id: "valluno",       nombre: "Valluno",       quien: "el Valluno",       emoji: "💃", de: "el Valle del Cauca" },
    { id: "santandereano", nombre: "Santandereano", quien: "el Santandereano", emoji: "🐜", de: "los Santanderes" },
    { id: "llanero",       nombre: "Llanero",       quien: "el Llanero",       emoji: "🐎", de: "los Llanos Orientales" },
    { id: "pacifico",      nombre: "Pacífico",      quien: "el del Pacífico",  emoji: "🥁", de: "el Chocó y el Pacífico" },
  ];
  const IDS = LISTA.map(r => r.id);
  const CLAVE = "cm_narrador";
  const TODAS = { id: "todas", nombre: "Todas las regiones", quien: "", emoji: "🇨🇴", de: "toda Colombia" };

  function leer() {
    try { const m = localStorage.getItem(CLAVE); if (m === "todas" || IDS.includes(m)) return m; } catch (e) {}
    return "todas";
  }
  let modo = leer(), bolsa = [], ultimo = "";

  const api = {
    LISTA, IDS, TODAS,
    info: id => LISTA.find(r => r.id === id) || TODAS,
    modo: () => modo,
    ponerModo(m) {
      modo = m === "todas" || IDS.includes(m) ? m : "todas";
      bolsa = [];
      try { localStorage.setItem(CLAVE, modo); } catch (e) {}
      return modo;
    },
    siguienteModo() {
      const ops = ["todas", ...IDS];
      return api.ponerModo(ops[(ops.indexOf(modo) + 1) % ops.length]);
    },
    etiqueta: m => api.info(m || modo).nombre,
    emoji: m => api.info(m || modo).emoji,
    // El narrador que sigue. rnd: función 0…1 (para pruebas)
    turno(rnd) {
      if (modo !== "todas") return modo;
      const r = typeof rnd === "function" ? rnd : Math.random;
      if (!bolsa.length) {
        bolsa = IDS.slice();
        for (let i = bolsa.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bolsa[i], bolsa[j]] = [bolsa[j], bolsa[i]]; }
        if (bolsa[bolsa.length - 1] === ultimo) bolsa.unshift(bolsa.pop());  // que no repita al cambiar de vuelta
      }
      ultimo = bolsa.pop();
      return ultimo;
    },
    // Los narradores que pueden sonar con el modo actual (para precargar sus frases)
    activos: () => (modo === "todas" ? IDS.slice() : [modo]),
  };
  window.CMRegion = api;
})();
