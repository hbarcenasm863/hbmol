# Historial de cambios

Constancia de cada sesión de trabajo (numeral 3.9 de la Directiva 002 de 2026). La más reciente va primero.

## 2026-12-16 · Claude Code (sesión en la nube)

**Qué se hizo** (pedido del docente: «a esa página solo accederé yo… la consulta de notas como lo hacía GestiónQM con otro Apps Script… agregando el timestamp de cuando se calificó» y «dejar elegir el porcentaje de cada periodo o si todos pesan lo mismo»)
- **Consulta aparte para Google Sites** (`backend/Consulta.gs`): otro proyecto de Apps Script, de solo lectura, con su propia página. Muestra por asignatura y periodo cada actividad con su nota y la fecha y hora en que se calificó, la nota del periodo, la nivelación, la pestaña Acumulado y la asistencia. Mismo límite de intentos y nombre abreviado.
- **La app del docente ya no tiene nada público:** se quitaron `web/consulta.html`, el enlace del inicio de sesión y la acción `consultar` de `Code.gs`. La página pide a los buscadores no indexarla.
- **Fecha de calificación:** la hoja Notas tiene la columna `Calificada` (fecha y hora de la última vez que cambió la nota). En libros existentes se agrega sola (esquema 6).
- **Peso de cada periodo:** en Cursos → Periodos, la casilla «Todos los periodos pesan lo mismo» o un porcentaje por periodo (deben sumar 100). El acumulado de la app, los informes y la consulta lo usan; mientras falten periodos, el peso se reparte entre los que ya tienen nota.

**Datos usados:** solo datos inventados.

**Pendiente de revisión del docente**
- Pegar `backend/Code.gs` en el proyecto de HBMol y publicar una versión nueva.
- Crear el proyecto «HBMol Consulta» con `backend/Consulta.gs`, publicarlo e insertarlo en Google Sites (pasos en `docs/PORTAL_CONSULTA.md`).
- Revisar en Cursos → Periodos si el colegio usa el mismo peso o porcentajes distintos.

## 2026-12-15 · Claude Code (sesión en la nube), quinta parte

**Qué se hizo** (pedido del docente: «fechas de periodo o algo donde pueda clickear fin de periodo»)
- **Periodos:** las fechas de inicio y fin son opcionales. El inicio que falta es el día siguiente al fin del periodo anterior (o el 1 de enero) y el fin que falta es la víspera del siguiente. El primer periodo sin fin está «en curso» hasta hoy.
- **Botón «🏁 Fin de periodo (hoy)»** en Cursos → Periodos: cierra el periodo en curso con la fecha de hoy y el siguiente empieza mañana. Informes, boletines y portal cuentan la asistencia con esos rangos.
- En GestiónQM se hizo lo mismo, y además Notas y Asistencia comparten una sola lista de estudiantes con código único desde 2027.

**Datos usados:** solo datos inventados.

**Pendiente de revisión del docente**
- Pegar `backend/Code.gs` en Apps Script y publicar una nueva versión.

## 2026-12-15 · Claude Code (sesión en la nube), cuarta parte

**Qué se hizo** (pedido del docente: «agrega todo lo que falte para HBMol»)
- **Notas:** NE, columna de nivelación, vista Acumulado (Art. 28.5 y sustentación del Art. 28.15), cierre de periodo con contraseña, cola sin conexión, «Todos ausentes», bloqueo automático y aviso de nueva versión. El cálculo es uno solo en el backend para la app, el portal y los informes, con un decimal truncado.
- **Informes** (nuevo módulo): del periodo y final de año para padres, de grupo, final del curso, sustentación, citaciones, acta de notas y firmas, consolidado de asistencia, stickers, boletines PDF en ZIP y listas de todos los cursos. Exportes: sistematizadora con un decimal, notas CSV, asistencia CSV y copia de seguridad. «Revisé este documento» antes de imprimir.
- **Datos del colegio y del docente** por año (colegio, docente, área, ciudad y logo que sube el docente), propuestos desde el año anterior. Se quitó el logo del colegio que venía dentro de la app.
- **Mejoras:** copiar la estructura de notas a otros cursos o periodos, pegar notas desde Excel y alertas del curso.

**Datos usados:** solo datos inventados.

**Pendiente de revisión del docente**
- Pegar `backend/Code.gs` en Apps Script y publicar una nueva versión (esquema 5: hojas `Cierres` y `Config`).
- Al empezar 2027: llenar en Cursos los datos del colegio con el logo, los periodos y los cursos.
- Revisar un informe y un boletín de prueba antes de entregarlos.

## 2026-12-15 · Claude Code (sesión en la nube), tercera parte

**Qué se hizo**
- **Portal de consulta** (`web/consulta.html`): estudiantes y acudientes entran con el código de 6 caracteres, sin contraseña, y ven en vivo las notas por categoría y actividad, la nota de cada periodo, el promedio de los periodos y la asistencia en números (asistencias, inasistencias, retardos, evasiones y justificadas). Muestra el nombre abreviado y nunca IDs internos. Treinta códigos fallidos en 10 minutos bloquean el portal 10 minutos; el bloqueo responde igual que un código inexistente y queda en el `Log` (§13.3). Un estudiante inactivo no aparece.
- **Logo de HBMol** en el inicio de sesión, la barra lateral y el portal, y un enlace al portal desde el inicio de sesión.
- Comparación completa con GestiónQM y lista de mejoras en `docs/ESTADO_VS_PLAN.md`.

**Datos usados:** solo datos inventados.

**Pendiente de revisión del docente**
- Pegar `backend/Code.gs` en Apps Script y publicar una nueva versión: sin eso, el portal responde «no encontramos ese código».
- Decidir si el portal muestra también las observaciones del docente.

## 2026-12-15 · Claude Code (sesión en la nube), segunda parte

**Qué se hizo** (pedido del docente: periodos al crear cursos, dos asignaturas por curso y revisión de notas al cambiar de curso)
- **Periodos del año** (hoja `Periodos`): en el módulo Cursos se eligen de 1 a 6 periodos con nombre y fechas. Si el año aún no los tiene, se proponen los del año anterior corridos un año, o tres sin fechas. No se puede quitar un periodo que ya tenga notas. Notas muestra los periodos guardados.
- **Dos asignaturas en un curso**: botón «+ Otra asignatura» por fila; si un curso tiene más de una fila, cada una debe decir su asignatura.
- **Cambio de curso** (botón en Estudiantes): ventana que muestra, por asignatura y periodo, cada nota del estudiante y deja elegir si **pasa** a una actividad del curso nuevo o **se queda** en el anterior. Muestra las actividades del curso nuevo para validar cuáles reciben nota y cuáles quedan vacías, y no deja mandar dos notas a la misma actividad. La asistencia se queda donde se tomó y el cambio queda en la hoja `Matriculas` con su fecha.

**Datos usados:** solo datos inventados (simulador del backend y una prueba de la app completa en el navegador con ese simulador).

**Pendiente de revisión del docente**
- Probar la ventana de cambio de curso con datos de prueba antes de usarla con estudiantes reales.
- Pegar `backend/Code.gs` en Apps Script y publicar una nueva versión (agrega las hojas `Periodos` y `Matriculas`).

## 2026-12-15 · Claude Code (sesión en la nube)

**Qué se hizo**
- Revisión del repositorio frente a `gestionqm/hbmol/PLAN_2027.md` y a la app actual. El resultado está en `docs/ESTADO_VS_PLAN.md`.
- Estados de asistencia iguales a GestiónQM: P, A, **T (retardo)**, J y **E (evasión)**. Antes la E significaba "excusa" y no había retardo. Se cambió en el backend, en la interfaz y en las pruebas.
- Se agregan las reglas de trabajo con IA (`CLAUDE.md`) y este historial.

**Datos usados:** solo datos inventados del simulador de pruebas.

**Pendiente de revisión del docente**
- Aprobar el pull request.
- Después de fusionar, pegar `backend/Code.gs` en Apps Script y publicar una nueva versión, para que el servidor acepte T y E.

## 2026-12-14 · Sesión anterior (registrada después)

- Base del repositorio: backend unificado en Apps Script con un libro por año, PWA con asistencia, notas y estudiantes, códigos aleatorios de 6 caracteres, carga de listas por lote, límite de intentos de contraseña, categorías con porcentaje por periodo y publicación en GitHub Pages. El detalle está en el historial de git.
