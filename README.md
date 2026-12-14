# HBMol

Gestión escolar unificada para el docente de química del Colegio Rufino José Cuervo IED (Bogotá):
**asistencia y notas en una sola aplicación, con una sola lista de estudiantes**.

Es la evolución de dos herramientas separadas que hoy usan libros distintos
(`gestionqm`: Notas y Asistencia). Ver [docs/DISEÑO.md](docs/DISEÑO.md).

## Principios

- **Un estudiante, un registro.** Asistencia y notas leen la misma lista de estudiantes.
- **Un libro por año escolar.** El año empieza en enero. El libro del año nuevo se crea
  automáticamente a partir de una plantilla vacía; los años anteriores no se modifican.
- **Sin datos reales fuera del entorno del colegio.** Los datos de menores no se pegan en
  herramientas de IA abiertas (ver `PLAN_2027` en `gestionqm`, §13).
- **Instalable en Android** como PWA, con funcionamiento en modo sin conexión (cola de cambios).

## Estado

- [x] Documento de diseño y modelo de datos (`docs/DISEÑO.md`)
- [x] Backend unificado en Apps Script: router, libro por año, estudiantes, asistencia y notas (`backend/Code.gs`, sin probar aún en Apps Script)
- [x] Frontend PWA unificado (`web/`: asistencia, notas y estudiantes; sin probar contra Apps Script aún)
- [ ] Migración de datos desde los libros actuales
- [ ] Pruebas en Android real

## Estructura prevista

```
backend/   Apps Script (Code.gs, modelo, libro del año)
web/       PWA (index.html, manifest.json, sw.js, íconos). Configurar API_URL antes de usar.
docs/      Diseño y decisiones
```
