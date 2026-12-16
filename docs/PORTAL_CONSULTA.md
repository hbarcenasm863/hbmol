# Consulta de notas en Google Sites

La consulta para estudiantes y acudientes es un **proyecto de Apps Script aparte**, `backend/Consulta.gs`, como `Code.Consulta.gs` en GestiónQM. La app web del docente (GitHub Pages + `backend/Code.gs`) ya no tiene ninguna acción pública: todo pide la contraseña, y solo el docente entra ahí.

## Instalarla (una sola vez)

1. En [script.google.com](https://script.google.com) → **Nuevo proyecto**, con la **misma cuenta de Google dueña del libro «HBMol <año>»**. Nómbralo «HBMol Consulta».
2. Borra el contenido de `Código.gs` y pega `backend/Consulta.gs` completo. Guarda.
3. **Implementar → Nueva implementación → Aplicación web**.
   - Ejecutar como: **yo**.
   - Quién tiene acceso: **cualquier usuario**.
   - Autoriza el acceso a Drive y Sheets cuando lo pida.
4. Copia la URL que termina en `/exec`.

Tras cada cambio de `Consulta.gs`: **Implementar → Gestionar implementaciones → editar → Versión nueva**. La URL no cambia.

El libro del año se busca solo en Drive por su nombre («HBMol 2027»). Si hubiera dos archivos con ese nombre, escribe el ID del correcto en **Configuración del proyecto → Propiedades del script → `LIBRO_2027`**. Ese ID no va en el repositorio.

## Insertarla en Google Sites

1. Abre el sitio en modo edición y la página donde va la consulta.
2. En el panel derecho elige **Insertar → Insertar (Embed) → Por URL** y pega la URL `/exec`.
3. Haz el recuadro alto (unos 900 px) y ancho para que quepan los resultados.
4. Publica el sitio.

## Qué ve el estudiante o el acudiente

- Escribe el código de 6 caracteres del sticker (mayúsculas o minúsculas, con o sin guion).
- Por asignatura y periodo: cada actividad con su nota y **la fecha y hora en que se calificó**, el promedio de cada categoría, la nota del periodo con su desempeño, la nivelación (si la hay, con su fecha) y la asistencia en números.
- Pestaña **Acumulado**: la nota de cada periodo (calculada, nivelación y la que cuenta), el peso de cada periodo si el año usa pesos, y el acumulado.
- La fecha de la última nota registrada, en general y por asignatura.
- Los datos se leen en vivo del libro del año: lo que el docente guarda en la app se ve al tocar **Actualizar**.

## Protección de los datos

- Es de solo lectura: no cambia notas, asistencia ni estudiantes. Solo escribe en el `Log` cuando bloquea intentos.
- Solo muestra los datos del dueño del código, con el nombre abreviado; nunca IDs internos.
- 30 códigos fallidos en 10 minutos bloquean la consulta 10 minutos; durante el bloqueo responde igual que a un código inexistente (PLAN_2027 §13.3).
- Si cambias el código de un estudiante o lo inactivas, deja de poder consultar.

## El cálculo

Es el mismo de la app (`resumenGrupo_` en `Code.gs`): un decimal truncado, NE cuenta 0, la nivelación reemplaza la nota del periodo, parágrafo 1 del Art. 28.5 y acumulado ponderado por el peso de cada periodo. Si se cambia en un archivo hay que cambiarlo en el otro; `backend/pruebas/prueba.js` compara los dos resultados.
