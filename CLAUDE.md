# Reglas para trabajar en HBMol con IA

Este repositorio guarda la aplicación de notas y asistencia de un docente de un colegio público de Bogotá. Las reglas vienen del plan `PLAN_2027.md` (§13) de `gestionqm` y de la Directiva 002 de 2026 de la Secretaría General de Bogotá.

## Datos de estudiantes

- **Nunca** pegar, subir ni pedir datos reales de estudiantes: nombres, códigos, notas, asistencia, informes o correos de acudientes. Son datos de menores (nivel N3) y lo que entra a una herramienta de IA no se puede recuperar.
- Para probar se usan **datos inventados** y el simulador de `backend/pruebas/`.
- Los IDs de hojas, las URL de despliegue de Apps Script y las contraseñas **no** van en el repositorio: van en Propiedades del script.

## Cómo se trabaja

- Cada sesión de trabajo se anota en `HISTORIAL_CAMBIOS.md`: fecha, herramienta, qué se hizo y qué queda por revisar el docente.
- El docente revisa y aprueba cada cambio antes de publicarlo (fusionar a `main` publica la PWA en GitHub Pages).
- Antes de subir cambios del backend, correr `node backend/pruebas/prueba.js`; todas las pruebas deben pasar.
- Los cambios en `backend/Code.gs` no se publican solos: el docente pega el código en Apps Script y publica una nueva versión de la implementación.

## Coherencia con GestiónQM

- Estados de asistencia: **P** presente, **A** ausente, **T** retardo, **J** justificada, **E** evasión.
- Notas a un decimal, **truncadas** (sin aproximar), como en GestiónQM.
- Los textos de la interfaz y de los informes van en español, en el lenguaje del docente.
