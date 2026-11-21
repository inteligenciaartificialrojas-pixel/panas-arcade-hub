// Los 12 puestos del Centro Multimedia. J1-J4 juegan en todo; J5-J12 solo en los juegos de familia
// que no dividen la pantalla (Bingo, Preguntas, Karaoke, Tertulia, Lanza y gana, Sopa de letras, Impostor).
//
//   CMJugadores.MAX            -> 12
//   CMJugadores.MAX_FAMILIA    -> 12   (CMJugadores.MAX_PANTALLA -> 4, juegos de pantalla dividida)
//   CMJugadores.lista          -> [{ slot, name, nombre, emo, color, c, c2, art }, …] (12)
//   CMJugadores.de(slot)       -> el jugador de ese puesto (o el Oso si no existe)
//   CMJugadores.SLOTS          -> [1, 2, …, 12]
//   CMJugadores.valido(s)      -> ¿s es un puesto 1-12?
//
// art: artículo para los dichos («le toca al Oso», «a la Ardilla»). c2: color clarito para fondos.
(function () {
  const BASE = [
    ["Oso", "🐻", "#3b82f6", "#bfdbfe", "el"],
    ["Ardilla", "🐿️", "#ef4444", "#fecaca", "la"],
    ["Ratón", "🐭", "#22c55e", "#bbf7d0", "el"],
    ["Burro", "🫏", "#eab308", "#fef08a", "el"],
    ["Gato", "🐱", "#a855f7", "#e9d5ff", "el"],
    ["Perro", "🐶", "#f97316", "#fed7aa", "el"],
    ["Conejo", "🐰", "#ec4899", "#fbcfe8", "el"],
    ["Rana", "🐸", "#84cc16", "#d9f99d", "la"],
    ["Pingüino", "🐧", "#06b6d4", "#a5f3fc", "el"],
    ["Vaca", "🐮", "#94a3b8", "#e2e8f0", "la"],
    ["León", "🦁", "#b45309", "#fde68a", "el"],
    ["Pulpo", "🐙", "#6366f1", "#c7d2fe", "el"],
  ];
  const lista = BASE.map(([nombre, emo, color, c2, art], i) =>
    ({ slot: i + 1, name: nombre, nombre, emo, color, c: color, c2, art }));
  const SLOTS = lista.map(p => p.slot);
  window.CMJugadores = {
    MAX: 12, MAX_FAMILIA: 12, MAX_PANTALLA: 4, lista, SLOTS,
    de: s => lista[s - 1] || lista[0],
    valido: s => Number.isInteger(s) && s >= 1 && s <= 12,
  };
})();
