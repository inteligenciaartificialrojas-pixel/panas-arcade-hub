# Ideas para la próxima fase (2026-11-09)

Menú para elegir. Pedido del usuario: juegos de **tertulia con los papás** (hablar, relatar historias, decir conceptos e
ideas, contar lo que se siente al ver o escuchar algo), un **rompecabezas cooperativo de más de 1000 piezas** y poder
jugar **hasta 8** en algunos juegos.

**Hecho el 2026-11-09:** T1 (sin grabar), T2, T3, T4 y T6, en `tertulia.html` (sección 12 de CLAUDE.md). Lo demás sigue pendiente de elegir.

## 1. Juegos de tertulia

Principios para todos:
- **La conversación es el juego.** La pantalla pone la pregunta, la imagen o la canción; lo importante pasa en la sala.
- **No hay respuestas malas** cuando se habla de recuerdos o sentimientos (nada de eliminar ni de «perdiste»).
- **Los mayores son los expertos**: varios juegos ponen al abuelo de juez o de narrador.
- La voz (Piper) **lee todo en voz alta**; el celular solo sirve para votar, elegir o escribir con botones grandes. Para
  escribir, el teclado del celular (Gboard) tiene micrófono: se puede **dictar** en vez de teclear (interfaz `text`).
- Ya existe casi todo lo que necesitan: voz, música del catálogo de 202 canciones, micrófono en modo seguro, teclado,
  votos con `buttons`, sala de jugadores.

| # | Juego | Cómo se juega | Qué usa | Esfuerzo |
|---|---|---|---|---|
| T1 | **Baúl de los recuerdos** ⭐ | Una ruleta elige a quién le toca y la pregunta (infancia, noviazgo, trabajo, fiestas, travesuras, cocina, viajes…). Los demás reaccionan desde el celular (❤️ 😂 😮 «¡Cuente más!») y pueden pedir una pregunta de seguimiento. Opcional: **grabar la historia** con el micrófono del celular y guardarla en el Mac → «Las historias de la familia» (audio con la pregunta como título). | Voz, botones, micrófono (grabar es nuevo: hoy el micrófono solo mide el tono) | Medio |
| T2 | **La canción de mi vida** ⭐ | Suena el comienzo de una canción vieja del catálogo; se adivina (opciones grandes) y luego la pregunta: «¿Dónde estaba usted cuando sonaba esta canción?». | Audio ya guardado del Karaoke, `quiz` | Bajo |
| T3 | **¿Qué le hace sentir?** ⭐ | Suena un fragmento de canción, o sale un paisaje, una pintura o una foto antigua. Cada uno escribe o dicta una palabra o un recuerdo; salen todas juntas en una nube (sin nombre) y se conversa: «¿quién escribió “mi papá”?». Variante: adivinar quién escribió cada una. | `text` + dictado, música | Bajo |
| T4 | **¿Quién de nosotros…?** ⭐ | «¿Quién bailaba mejor de joven?», «¿quién se volaba de la casa?». Todos votan en secreto, se revela, y el más votado cuenta la historia. | `buttons` con los animales | Bajo |
| T5 | **Dos verdades y una mentira de mi vida** | Cada uno cuenta tres anécdotas; los demás votan cuál es la mentira. Puntos por engañar y por descubrir. | `buttons` | Bajo |
| T6 | **Descríbalo sin decirlo** ⭐ | El celular del que describe muestra la palabra y 3 prohibidas (ARRIERO: mula, café, camino). Los demás adivinan en voz alta; ✔ cuando aciertan. Por equipos, banco «Colombia de antes». | `buttons`, banco nuevo de ~300 tarjetas | Medio |
| T7 | **Historia encadenada** | La pantalla da personaje + lugar + objeto («una gallina, en un bus escalera, con una ruana»); cada uno sigue el cuento en su turno con una palabra obligada que le sale en el celular. Si se dicta, al final Piper lee el cuento completo. | `text` + dictado, voz | Medio |
| T8 | **El abuelo sabe** | Preguntas que solo los mayores saben («¿cuánto costaba el bus en los 70?», «¿cómo se lavaba sin lavadora?»): los jóvenes apuestan en el celular y el abuelo da la respuesta y la historia. El mayor es el juez. | `buttons` | Bajo |
| T9 | **Refranes y dichos** | Sale media frase («Camarón que se duerme…»); se completa y se conversa: ¿qué significa?, ¿quién lo decía en su casa? Al final, inventar uno nuevo. | Banco de refranes (Preguntas ya tiene algunos) | Bajo |
| T10 | **¿Usted qué prefiere?** (debate amable) | «¿Tinto con panela o con azúcar?», «¿radio o televisión?». Votan, cada bando defiende su lado y se vuelve a votar: ¿quién convenció a más? | `buttons` | Bajo |
| T11 | **Fotos de la familia** | Se suben fotos viejas desde el celular; sale una y se pregunta quién, dónde, cuándo. El abuelo la explica y su voz queda pegada a la foto (álbum con voz). | Subir fotos (nuevo), grabar (nuevo) | Medio-alto |
| T12 | **Cuéntame con una imagen** | El narrador ve 6 imágenes en su celular, elige una y dice una palabra, frase o refrán; los demás eligen de las suyas la que más se parezca; se vota cuál era la del narrador. | Banco de imágenes de dominio público o fotos de la familia | Medio-alto |
| T13 | **Trova y coplas** | Tema y dos palabras que riman; duelo de coplas, los demás aplauden desde el celular. | `buttons` | Bajo |
| T14 | **Adivinanzas de siempre** | Piper lee adivinanzas tradicionales; niños contra abuelos. | Voz, `quiz` | Bajo |
| T15 | **Línea del tiempo** | Ordenar sucesos (la televisión llega a Colombia, el hombre en la luna, la boda de los abuelos…) y contar dónde estaba cada uno. | `buttons`, banco de fechas | Medio |

⭐ = recomendados para empezar (gustan a todas las edades y reusan casi todo).

## 2. Rompecabezas cooperativo (>1000 piezas)

- **Programarlo no es lo difícil.** Cada pieza se recorta una sola vez (forma de rompecabezas con curvas) y se guarda
  como imagen pequeña; la pantalla solo se redibuja cuando algo se mueve. 1000 piezas de ~60 px ocupan ~15 MB: la HD 6000
  lo aguanta.
- **Lo difícil es que sea cómodo:** en una pantalla de 13" con 1000 piezas cada una mide ~30 px vista desde el sofá, y
  mover piezas una por una con el celular es lento (un rompecabezas real de 1000 lleva 10-20 horas en familia).
- Propuesta «**El rompecabezas de la mesa**»:
  - Cooperativo y **guardado entre sesiones** (como el que queda en la mesa del comedor).
  - Tamaños 48 / 100 / 300 / 500 / 1000; el de 1000 como proyecto de varios días.
  - Cada celular tiene **su propia bandeja** de piezas, grandes, ordenadas (bordes primero, por color); se toca una pieza
    y se lleva a su sitio con el dedo sobre un mapa del tablero; encaja sola si queda cerca.
  - La pantalla hace zoom a la zona donde está trabajando cada uno.
  - **Fotos de la familia** como imagen (subidas desde el celular): armar la foto del matrimonio de los abuelos.
- Recomendación: hacerlo, con 100-300 piezas como lo normal y 1000 como reto largo.

## 3. Hasta 8 jugadores en algunos juegos

- Hoy todo gira alrededor de 4: puestos J1-J4, 4 animales, 4 mandos virtuales de Xbox, y el 5.º celular recibe «Ya hay
  4 mandos».
- Cambio propuesto: 8 puestos con 4 animales nuevos (con su color); cada juego dice cuántos admite y los celulares de
  más ven «Este juego es de 4: espera el próximo» (o votan/miran).
- **Sí sirven para 8**: los juegos donde cada uno juega en su celular y la pantalla solo muestra el marcador — Bingo,
  Preguntas, Sopa de letras, Karaoke (turnos y ranking), Lanza y gana (por turnos) y todos los de tertulia. También
  Hedgewars (por turnos, hasta 8 equipos) y BombSquad (8 de fábrica; harían falta 8 mandos virtuales).
- **No**: los de pantalla dividida (Cyber Arena, OpenArena, Motos de luz, Carreras, SuperTuxKart) y los de arena
  pequeña (Arena de Bombas, Fiesta 4J): en 13" no caben 8 vistas.
- Esfuerzo: medio (servidor, mando, sala de jugadores del hub y el marcador de cada juego).
