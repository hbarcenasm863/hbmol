# Diseño de HBMol unificado

## 1. Por qué unificar

Hoy hay dos proyectos (`gestionqm` con Notas y Asistencia en libros separados). Cada uno
guarda su propia lista de estudiantes, así que un alta, una baja o un cambio de nombre
hay que hacerlo dos veces, y las dos listas pueden dejar de coincidir.

## 2. Modelo de datos (un libro por año escolar)

| Hoja | Columnas | Notas |
|---|---|---|
| `Grupos` | ID, Curso, Asignatura, Color, Activo | Un grupo es un curso dictado en una asignatura (ej. 1004 · Química). Asistencia, categorías y notas pertenecen al grupo. |
| `Estudiantes` | ID, Curso, Nombre, Código, Activo | **Lista única.** Asistencia y notas usan el mismo ID. |
| `Asistencia` | Curso (ID de grupo), Fecha, EstudianteID, Estado | Una fila por marca. |
| `Notas` | Curso (ID de grupo), Periodo, EstudianteID, Actividad, Valor | Valores a un decimal, sin aproximar. |
| `Categorias` | Curso, Periodo, Nombre, Peso | Categorías de un periodo; sus porcentajes suman 100 (como en planificadoruniversaldocente). |
| `Actividades` | Curso, Periodo, Categoria, Actividad | Actividades de cada categoría. Cada actividad recibe una nota por estudiante. |
| `Log` | Fecha, Acción, Curso, Detalle | Auditoría de escrituras. |

Cambios frente a los libros actuales:
- `Estudiantes` deja de repetirse en dos libros; cada alta guarda un ID único.
- Las hojas por curso y periodo (`rebuildCourseSheet`) pasan a ser vistas generadas,
  no la fuente de verdad.

## 3. Año escolar

- El año activo es el año calendario (`America/Bogota`).
- Al primer uso de un año nuevo se copia la plantilla (`PLANTILLA`), se conserva `Config`
  y se vacían los datos. **Los estudiantes empiezan vacíos**, como se decidió.
- Un bloqueo (`LockService`) evita crear dos libros del mismo año a la vez.
- El libro de 2026 queda fijado en el código y no se reemplaza.

## 4. Arquitectura

- **Backend:** un solo proyecto de Apps Script con un router (`doGet`/`doPost`).
- **Frontend:** una PWA (`web/`) con la misma experiencia de hoy, sin duplicar listas.
- **Offline:** cola de cambios en IndexedDB (migración desde `localStorage`) y
  reenvío al recuperar la red.

## 5. Privacidad

- Los datos de menores siguen la Ley 1581 de 2012 y la Directiva 002 de 2026
  (ver `gestionqm/hbmol/PLAN_2027.md`, §3.2 y §13).
- Contraseña y claves solo en Propiedades del script, nunca en el repositorio.

## 6. Decisiones pendientes

1. Nombre definitivo del repositorio y del producto (hoy: `hbmol`).
2. ~~¿Se conserva Apps Script o se migra a otra base de datos?~~ **Decidido: se mantiene Apps Script** (ver `backend/Code.gs`).
3. ¿La migración de datos de 2026 se hace como importación única?
