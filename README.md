# HBMol

Gestión escolar unificada para docentes de química:
**asistencia y notas en una sola aplicación, con una sola lista de estudiantes**.

Es la evolución de dos herramientas separadas que hoy usan libros distintos
(`gestionqm`: Notas y Asistencia). Ver [docs/DISEÑO.md](docs/DISEÑO.md).

## Principios

- **Un estudiante, un registro.** Asistencia y notas leen la misma lista de estudiantes.
- **Un libro por año escolar.** El año empieza en enero. El libro del año nuevo se crea
  automáticamente a partir de una plantilla vacía; los años anteriores no se modifican.
- **Sin datos reales fuera de la aplicación.** Los datos de menores no se pegan en
  herramientas de IA abiertas (ver `PLAN_2027` en `gestionqm`, §13).
- **Instalable en Android** como PWA, con funcionamiento en modo sin conexión (cola de cambios).

## Estado

- [x] Documento de diseño y modelo de datos (`docs/DISEÑO.md`)
- [x] Backend unificado en Apps Script: router, libro por año, estudiantes, asistencia y notas (`backend/Code.gs`, sin probar aún en Apps Script)
- [x] Frontend PWA unificado (`web/`: asistencia, notas y estudiantes; sin probar contra Apps Script aún)
- [x] Estados de asistencia iguales a GestiónQM (P, A, T, J, E)
- [x] Reglas de trabajo con IA y historial (`CLAUDE.md`, `HISTORIAL_CAMBIOS.md`)
- [x] Consulta de notas por código para estudiantes y acudientes: proyecto de Apps Script aparte (`backend/Consulta.gs`) insertado en Google Sites
- [x] NE, nivelación, acumulado, cierre de periodos, cola sin conexión
- [x] Informes para padres y dirección de grupo, boletines PDF, sistematizadora, stickers
- [ ] Asistente de año nuevo y varios docentes: ver [docs/ESTADO_VS_PLAN.md](docs/ESTADO_VS_PLAN.md)
- [ ] Pruebas en Android real

## Estructura prevista

```
backend/   Apps Script (Code.gs, modelo, libro del año)
web/       PWA (index.html, manifest.json, sw.js, íconos). Configurar API_URL antes de usar.
docs/      Diseño y decisiones
```
