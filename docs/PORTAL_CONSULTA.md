# Portal de consulta: cómo insertarlo en Google Sites

El portal es la página `consulta.html` publicada con la app:

```
https://hbarcenasm863.github.io/hbmol/consulta.html
```

## Insertarlo en una página de Google Sites

1. Abre el sitio en modo edición y la página donde va la consulta.
2. En el panel derecho elige **Insertar → Insertar (Embed)**.
3. En la pestaña **Por URL** pega la dirección de arriba y elige **Toda la página**.
4. Haz el recuadro alto (unos 900 px) y ancho para que quepan los resultados sin desplazarse mucho.
5. Publica el sitio.

Dentro de Sites la consulta oculta su propio encabezado y usa el fondo de la página, porque Sites ya pone el título. Abierta sola, se ve con su encabezado.

## Qué ve el estudiante o el acudiente

- Escribe el código de 6 caracteres del sticker (mayúsculas o minúsculas, con o sin guion).
- Ve, por asignatura y periodo, las notas de cada actividad, la nota del periodo y su desempeño, el promedio de los periodos y la asistencia en números.
- Las notas se leen en vivo del libro del año: lo que el docente guarda en la app se ve al tocar **Actualizar**.

## Protección de los datos

- Solo muestra los datos del dueño del código, con el nombre abreviado.
- 30 códigos fallidos en 10 minutos bloquean el portal 10 minutos (queda en el `Log`).
- El código no queda en la dirección de la página; **Salir** lo borra.
- Si cambias el código de un estudiante o lo inactivas, deja de poder consultar.

## Requisito

El Apps Script de HBMol debe tener publicada la versión que incluye la acción `consultar` (`backend/Code.gs`). Si no, el portal responde «No encontramos ese código».
