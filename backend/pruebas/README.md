# Pruebas del backend

Simulan las funciones de Apps Script (SpreadsheetApp, DriveApp, PropertiesService…)
en memoria para comprobar la lógica de `../Code.gs` sin publicarlo.

    node backend/pruebas/prueba.js

No sustituyen una prueba en Apps Script real: el simulador no reproduce
permisos, cuotas ni el formato exacto de las celdas de Google Sheets.
