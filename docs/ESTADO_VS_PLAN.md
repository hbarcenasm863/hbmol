# Estado de HBMol frente al plan 2027

Revisión del 15 de diciembre de 2026, comparando este repositorio con `gestionqm/hbmol/PLAN_2027.md` y con lo que hoy hace GestiónQM.

## Ya está

| Tema | Dónde |
|---|---|
| Un solo Apps Script para asistencia y notas, con un router | `backend/Code.gs` |
| Una sola lista de estudiantes con ID único | Hoja `Estudiantes` |
| Un libro por año, creado desde una plantilla vacía, sin estudiantes | `libro_()`, `crearLibroAnio_()` |
| Grupos (curso + asignatura) configurables | `getGrupos` / `saveGrupos` |
| Código aleatorio de 6 caracteres sin letras confusas (opción C del plan, todavía sin dígito verificador) | `codigoAleatorio_()` |
| Carga de listas por lote con vista previa y detección de repetidos | `previewImport` / `importStudents` |
| Contraseña en Propiedades del script, por POST, con límite de intentos y bloqueo | `autenticado_()` |
| Categorías con porcentaje por periodo y notas truncadas a un decimal | `saveCategorias`, `saveGrade` |
| Asistencia diaria y tabla histórica; estados P, A, T, J y E como en GestiónQM | `markAttendance`, `web/` |
| PWA publicada en GitHub Pages | `.github/workflows/pages.yml` |
| Pruebas del backend con simulador | `backend/pruebas/` |
| Reglas de trabajo con IA e historial (§13.2) | `CLAUDE.md`, `HISTORIAL_CAMBIOS.md` |
| Periodos del año (1 a 6, con fechas), propuestos desde el año anterior | `getPeriodos` / `savePeriodos`, módulo Cursos |
| Dos asignaturas en un mismo curso, con asignatura obligatoria | `saveGrupos`, botón «+ Otra asignatura» |
| Cambio de curso con revisión nota por nota (pasa o se queda) e historial | `previewTransfer` / `transferStudent`, hoja `Matriculas` |
| Portal de consulta por código para estudiantes y acudientes (notas y asistencia en vivo, nombre abreviado, límite de intentos) | `consultarCodigo`, `web/consulta.html` |
| Logo de HBMol en el inicio de sesión, la barra lateral y el portal | `web/` |

## Falta, por etapa del plan

**Etapa 2: estudiantes y cursos**
- **Stickers para el cuaderno** (§5.1): ya existen en GestiónQM y se pueden traer casi igual.
- **Dígito verificador** en el código (§5).

**Etapa 3: asistencia y notas**
- **Nivelación** por periodo y **acumulado** con las reglas del manual: parágrafo 1 del Art. 28.5 y sustentación del Art. 28.15.
- **Cola sin conexión**: hoy, si falla la red, la marca se deshace; GestiónQM guarda en cola y sincroniza después.
- **Bloqueo automático** y **aviso de nueva versión**, como en GestiónQM.

**Etapa 4: informes**
- Ninguno todavía. Hay que traer de GestiónQM los informes individual, de grupo y final de año, la sustentación, el acta de firmas, la lista para nivelar, el consolidado y los boletines PDF, adaptados a categorías y grupos.
- Pie "Informe generado automáticamente con reglas predefinidas y revisado por el docente" y casilla "Revisado por el docente" (§13.4).

**Etapa 5: año nuevo y varios docentes**
- Asistente "Iniciar año" (§7). Hoy el libro se crea solo al primer uso del año; falta poder copiar grupos, pesos y fechas, y cerrar el año anterior.
- Directorio de docentes, inicio de sesión por docente con token y hojas por docente (§3.1, §8). Depende de las preguntas 1 y 5.

**Etapa 6 y §13**
- Librerías externas dentro del repositorio o con `integrity` (§13.5).

## Preguntas que siguen abiertas (§11 del plan)

1. Cuenta administradora (personal o una solo para HBMol).
2. Código: ¿se le agrega el dígito verificador?
3. ~~Número de periodos y fechas de 2027.~~ Se definen en la app, en el módulo Cursos.
4. ~~Notas en traslados~~: el docente decide nota por nota en la ventana de cambio de curso.
5. Otros docentes.
6. ~~Portal del estudiante~~: hecho (`consulta.html`). Falta decidir si muestra observaciones del docente.
7. Nombre definitivo del repositorio.
8. Consulta a rectoría o a la SED sobre la Directiva 002.

## Comparación con GestiónQM (lo que hoy usa el docente)

| Función de GestiónQM | En HBMol |
|---|---|
| Asistencia diaria, «todos presentes», tabla histórica | ✅ |
| «Todos ausentes», guardar en cola sin conexión e indicador «Todo guardado» | ❌ Falta |
| Consolidado de asistencia por rango o periodo (copiar, imprimir, CSV) y exportar asistencia | ❌ Falta |
| Notas por actividades y pesos | ✅ Con categorías y porcentajes (otro modelo, más flexible) |
| NE («no entregó») distinto de 0 | ❌ Falta |
| Nivelación por periodo y acumulado con el Art. 28.5 y la sustentación del Art. 28.15 | ❌ Falta |
| Periodo activo y bloqueo de periodo (🔒) para no editar notas cerradas | ❌ Falta |
| PDF de notas, exportar a la sistematizadora, exportar notas, backup CSV, importar | ❌ Falta |
| Informes: individual con análisis, de grupo, final de año, sustentación, citaciones, comparativas, reprobados, lista para nivelar, acta de firmas, boletines PDF | ❌ Faltan todos |
| Stickers para el cuaderno con QR | ❌ Falta (los códigos ya existen) |
| Fechas de los periodos | ✅ Más completo: de 1 a 6 periodos |
| Gestión de cursos | ✅ Más completo: varias asignaturas por curso |
| Cambio de curso | ✅ Más completo: revisión nota por nota |
| Portal de consulta por código | ✅ Más seguro: códigos no adivinables, límite de intentos, nombre abreviado |
| Bloqueo automático y aviso de nueva versión | ❌ Falta |
| Acceso rápido por curso en el inicio | ❌ Falta |

## Mejoras adicionales posibles

1. **Copiar la estructura de notas** (categorías y actividades) de un curso a otro o de un periodo al siguiente, para no rehacerla en cada grupo.
2. **Pegar una columna de notas desde Excel** en una actividad.
3. **Alertas tempranas en el inicio**: estudiantes con 3 o más inasistencias, con una nota del periodo menor a 3.0 o con actividades sin entregar.
4. **Días de clase por grupo**: avisar si un día de clase quedó sin asistencia.
5. **Historial de cambios de cada nota** (quién, cuándo y el valor anterior), visible para el docente.
6. **Observación del docente por estudiante y periodo**, que se vea en el informe y, si se decide, en el portal.
7. **QR del sticker que abra el portal** con el código ya escrito, sin que el código quede en el historial del navegador.
8. **Respaldo automático diario** del libro del año en Drive.
9. **Modo oscuro** en la app del docente.
