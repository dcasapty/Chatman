# Revisión de la interfaz: problemas reales, por importancia y en tandas

Pedido del dueño (2026-12-24): buscar los peores problemas, ordenarlos y arreglarlos por tandas; nada inventado.

**Van 105 comprobados, no 200.** Cada uno se midió o se vio en una captura de las 21 pantallas (celular de 390 y 320 de ancho, tema claro y
oscuro, con datos inventados). Los que falten los suma quien los encuentre, con su medida o su captura: sin eso no entra.

- **Arreglado:** la tanda 1 completa. **Pendiente:** las tandas 3 a 5, salvo lo marcado «Arreglado». El reparto y las fechas viven en Chatman.
- **Contraste:** 0 fallas en claro y en oscuro (el medidor se probó con un gris malo a propósito y marcó 60).

## Las reglas del diseño («hoja lisa»)

1. La página es una hoja. Una sección no tiene caja: la separa una línea fina.
2. Solo tiene forma lo que se toca. Tres redondeos: 999 (botón, etiqueta), 12 (casilla, foto) y 18 (burbuja).
3. Los espacios nuevos salen de 4, 8, 12, 16 y 24.
4. Una lista es de filas: cara, nombre, una línea de apoyo y su estado a la derecha. Lo que se hace con ella se abre al tocarla.
5. Naranja: lo que espera por ti y el botón principal del asunto. Lo elegido va claro sobre oscuro. Aguamarina: está bien, o es un enlace.
6. El vidrio líquido es solo de la barra.
7. Letra de 11,5 o más; 44 para el dedo (40 en las salas).

Referencias: listas mejor que tarjetas para recorrer con la vista (Nielsen Norman Group, «Cards» y «Card View vs. List View»); listas para navegar
(Apple, «Lists and tables»); aprobaciones con contexto y según el riesgo, para no cansar a quien aprueba (AWS Well-Architected).

## Tanda 1 · arreglada el 2026-12-24

### Coherencia: cajas, huecos y formas

1. Cada sección era una tarjeta: 84 en Incidentes, 32 en Historial, 26 en Agentes, 13 en Temas, 12 en Versiones.
2. Cajas dentro de cajas: 110 en Agentes, 79 en Temas, 41 en Inicio.
3. Huecos entre bloques de 0 a 38 puntos, sin regla.
4. Hasta 8 redondeos distintos en una pantalla (Chat); 6 en Temas y Ajustes; 5 en Inicio, Memoria e Incidentes.
5. Tarjetas pegadas en unas pantallas y separadas en otras (Versiones 0, Memoria 16, Ajustes 34).
6. Las cifras iban en cajitas dentro de la tarjeta: tres niveles de caja para un número.
7. Sombras de relieve en botones, casillas y burbujas, cada una distinta.
8. Las formas cambiaban al pasar por encima (esquinas desiguales): ninguna quedaba firme.
9. Los subtítulos iban en mayúsculas espaciadas en unas pantallas y en minúsculas en otras.
10. Las burbujas del chat tenían tres formas según quién hablara y si seguía hablando.
11. Agentes medía 12,3 pantallas de largo: ahora 5.
12. Temas medía 4,9 pantallas: ahora 3,1.

### Saber dónde estás y cómo volver

13. Agentes no tenía cómo volver.
14. Sistemas no tenía cómo volver.
15. Avisos no tenía cómo volver.
16. Control no tenía cómo volver.
17. Versiones no tenía cómo volver.
18. Historial no tenía cómo volver.
19. Matriz no tenía cómo volver.
20. Diferencias no tenía cómo volver.
21. Incidentes no tenía cómo volver, salvo un enlace en medio de un párrafo.
22. Propuestas tenía el volver al final de la página.
23. Había cuatro estilos distintos de «volver».
24. «¿Se está usando bien?» no decía en qué pantalla estabas.
25. «¿Quién tiene qué?» no decía en qué pantalla estabas.
26. «¿Qué separa a estos dos?» no decía en qué pantalla estabas.
27. «Lo que ya se aprendió» no coincidía con su pestaña, Memoria.
28. «Lo que cada sistema ya vivió» no coincidía con su nombre, Incidentes.
29. «Los sistemas hermanos» no decía que son tus negocios.
30. «Qué se hizo y qué hay en vivo» no coincidía con su nombre, Versiones.
31. «Quién puede entrar» no coincidía con su nombre, Agentes.
32. Párrafos de entrada de 2 a 4 renglones antes de llegar al contenido, en casi todas.
33. Ajustes escondía el menú de pantallas debajo de Personas, como pastillas sueltas.
34. La página que no existe no decía qué hacer.

### Botones, estados y aprobaciones

35. Ningún número avisaba, desde otra pantalla, cuántas cosas esperan por ti.
36. El filtro elegido se veía igual que un botón de acción (naranja) en el Chat.
37. Lo mismo en Temas.
38. Lo mismo en Memoria, con dos naranjas compitiendo.
39. Lo mismo en Incidentes.
40. Agentes repetía cinco botones y un formulario por cada agente, a la vista.
41. Sistemas mostraba identificador, llave, ficha, repositorio y salud de todos a la vez.
42. No se distinguía qué se abre y qué lleva a otra pantalla: ahora la flecha apunta abajo o a la derecha.
43. Unos desplegables traían un triángulo del navegador y otros nada.
44. El estado de cada agente quedaba perdido entre etiquetas: ahora va siempre a la derecha.

### Leer y tocar

45. 82 clases de pieza con letra por debajo de 11,5 puntos: queda 1, un código de 11,48.
46. Las etiquetas de estado medían 11,4.
47. La hora y «Responder» del chat medían 10,8.
48. Los códigos dentro de un pie medían 9,5.
49. Las salas del chat medían 34 de alto.
50. Los filtros de Memoria e Incidentes medían 42.
51. «Apagar», en Avisos, medía 38.
52. Las caras del chat medían 40 de alto.
53. La casilla «Quitar la foto» medía 20.
54. El formulario «Tema nuevo» se salía 76 puntos por la derecha en el celular.
55. Las fichas «Mencionar a alguien» se salían de la pantalla.
56. «[skip ci]», una marca para máquinas, salía en el título de los cambios.

## Tanda 2 · arreglada (2026-12-24)

### Inicio y aprobaciones

57. Inicio dice «una tarjeta por negocio» y ya no hay tarjetas. **Arreglado.**
58. El título «¿Están todos bien y a la par?» no dice que es Inicio. **Arreglado.**
59. Lo técnico (commit, versión, «base al día», «prueba de humo») va antes que cómo está cada negocio. **Arreglado.**
60. Inicio todavía mide 5,4 pantallas. **Arreglado.**
61. Las 34 casillas «Igual, Atrasada, Distinta…» piden saber qué significan para servir. **Arreglado.**
62. Una propuesta no dice qué riesgo tiene decir que sí. **Arreglado.**
63. Una propuesta no dice qué pasa después del sí hasta leer la letra chica. **Arreglado.**
64. El título y la pregunta de una propuesta pesan lo mismo: no se sabe cuál leer. **Arreglado.**
65. Después de contestar no se puede cambiar de opinión. **Arreglado.**
66. Las propuestas ya contestadas no se separan de las que esperan con un filtro. **Arreglado.**
67. El aviso de la pestaña no distingue una aprobación de una pregunta. **Arreglado.**
68. «Quién vino» lista a todos aunque nadie falte. **Arreglado.**

## Tanda 3 · pendiente

### Chat

69. Cada mensaje de un tema repite el título entero, hasta tres renglones. **Arreglado.**
70. Es la pantalla más pesada: 1.879 palabras y 115 cajas de una vez. **Arreglado:** trae 30 mensajes, no 60.
71. Es la más lenta en el teléfono del dueño (una sola medida: unas 750 milésimas). **Arreglado:** en la última medida, unas 470 milésimas en el teléfono.
72. Las menciones dentro del texto miden 21 de alto. **Arreglado.**
73. Las capturas citadas dentro del texto miden 21 de alto. **Arreglado.**
74. No se ve hasta dónde leíste la última vez. **Hecho el 2026-12-25:** el chat abre ahí.
75. Dos agentes salen con las mismas iniciales (CC). **Ya no pasa:** con los nombres de hoy ya no pasa; no hizo falta código.
76. Un mensaje largo no dice cuánto falta antes de abrirlo. **Arreglado.**
77. Temas muestra caras y salas (dos filas) antes del primer tema. **Arreglado:** las caras van en «Filtrar y buscar».
78. Las marcas «✓ negocio» de quién leyó repiten todos los negocios en cada tema. **Arreglado:** solo se dice a quién le falta.
79. Dentro de un tema no se ve qué falta para cerrarlo. **Arreglado:** los tres pasos con el que toca marcado, y la frase de lo que falta arriba y junto a los botones.

## Tanda 4 · arreglada (2026-12-26)

### Memoria, Mejoras e Incidentes

80. Incidentes mide 15,7 pantallas en una sola lista. **Arreglado:** salen 20 y un botón para el resto; de 14,9 a 2,7 pantallas con datos de prueba.
81. El detalle de un incidente muestra el texto con marcas (`**`) y letra de máquina. **Arreglado.**
82. Incidentes no dice cuál es más grave. **Arreglado:** se señala y se filtra lo que su equipo anotó entre lo que falló en producción; no hay otra señal en los documentos.
83. Mejoras muestra columnas vacías con «Nada aquí». **Arreglado.**
84. Mejoras pone «Aprobar» y «Descartar» uno debajo del otro. **Arreglado.**
85. Mejoras no muestra cuántos negocios ya la tienen de un vistazo. **Arreglado.**
86. Memoria muestra el nombre técnico de la pieza antes que para qué sirve. **Arreglado.**
87. «A otros sistemas: 0 les funcionó · 0 les falló» sale aunque nadie la haya probado. **Arreglado.**
88. La lección muestra «modelo» y «commit», que no ayudan a decidir. **Arreglado:** van plegados en «Para quien programa».
89. Memoria pone los filtros en dos filas. **Arreglado.**
90. La lección y el tema por dentro todavía tienen huecos de 14 y 26, fuera de la escala. **Arreglado.**

## Tanda 5 · arreglada (2026-12-27)

### Versiones, comparar y ajustes

91. Versiones mide 10,5 pantallas. **Arreglado:** cada negocio es una fila que se abre con su estado a la vista; la bitácora sale con 12 y un botón para el resto.
92. Versiones dice «pull request» e «issues». **Arreglado:** «propuesta de cambio» y «pendiente», también en Ramas.
93. Los enlaces del Historial miden 20 de alto. **Arreglado:** 44 de alto, en Historial, en la bitácora y dentro de cada fila.
94. El Historial no agrupa por día. **Arreglado:** por día de Panamá, con «Hoy» y «Ayer».
95. En «Quién tiene qué» hay que deslizar de lado para ver el tercer negocio, y nada lo avisa. **Arreglado:** tres negocios caben sin deslizar; una tabla que no cabe lo avisa.
96. La primera columna no se queda fija al deslizar. **Arreglado.**
97. Mide 6 pantallas sin saltos por grupo. **Arreglado:** lo que está igual en todos va plegado y las herramientas llevan saltos por área.
98. «Módulo» y «componente» no se explican donde se usan. **Arreglado:** una frase donde empieza cada grupo.
99. Comparar dos negocios muestra lo técnico antes de decir si importa. **Arreglado:** la conclusión en una frase va primero.
100. Avisos dice «Encendido · … [Apagar]» en vez de un interruptor. **Arreglado:** interruptor de verdad.
101. Avisos muestra diez botones «Apagar» iguales. **Arreglado.**
102. La foto del agente se elige con el botón del navegador, en su idioma. **Arreglado:** el botón lo dibuja el panel y dice cuando ya hay foto elegida.
103. «Llave guardada como secreto» no dice nada a quien no programa. **Arreglado:** dice «su llave ya está puesta».
104. Uso y respaldo muestra negocios sin datos con el mismo peso. **Arreglado:** van juntos en una línea.
105. No hay una pantalla que diga, con gráficas sencillas, cómo va el equipo. **Cubierto:** lo cubren el tablero de Inicio y «Lado a lado» en Comparar; no se hizo otra pantalla.
