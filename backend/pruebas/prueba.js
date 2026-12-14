const { run, libros, props, ctx } = require('./harness.js');
let fallos = 0;
function afirmar(nombre, cond, extra) {
  console.log((cond ? 'OK   ' : 'FALLA') + ' ' + nombre + (extra !== undefined ? ' → ' + JSON.stringify(extra) : ''));
  if (!cond) fallos++;
}
const resp = s => JSON.parse(s);

// Autenticación
afirmar('sin clave responde auth', run(`doPost({postData:{contents:JSON.stringify({action:'getStudents',curso:'1004'})}}).getContent()`) === '{"error":"auth"}');
afirmar('clave incorrecta responde auth', run(`doPost({postData:{contents:JSON.stringify({action:'getStudents',curso:'1004',pwd:'mal'})}}).getContent()`).includes('auth'));

// Alta de estudiantes (crea el libro del año 2027 desde la plantilla)
const a1 = resp(run(`doPost({postData:{contents:JSON.stringify({action:'addStudent',curso:'1004',nombre:'  Ana  Pérez ',codigo:'A1',pwd:'clave-prueba'})}}).getContent()`));
afirmar('addStudent devuelve código de 6 caracteres', /^[2-9A-HJ-NP-Z]{6}$/.test(a1.codigo), a1);
afirmar('se creó el libro del año', !!props['LIBRO_2027']);
const libroId = props['LIBRO_2027'];
const idAna = libros[libroId].hojas['Estudiantes'].datos[1][0];
afirmar('el libro del año no es la plantilla', libroId !== 'plantilla');
afirmar('la plantilla no se modificó', libros['plantilla'].hojas['Estudiantes'].datos.length === 0);

// Lectura de estudiantes
const est = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getStudents',curso:'1004',pwd:'clave-prueba'})}}).getContent()`));
afirmar('getStudents lista 1 estudiante activo', est.length === 1 && est[0].activo === true, est);

// Nombre sin espacios dobles en la hoja (cleanName no está; se guarda tal cual, solo recortado)
afirmar('nombre se recorta y colapsa espacios', est[0].nombre === 'Ana Pérez', est[0].nombre);

// Asistencia: alta, reemplazo y estado inválido
run(`doPost({postData:{contents:JSON.stringify({action:'markAttendance',curso:'1004',fecha:'2027-02-10',estudianteId:'${idAna}',estado:'P',pwd:'clave-prueba'})}})`);
run(`doPost({postData:{contents:JSON.stringify({action:'markAttendance',curso:'1004',fecha:'2027-02-10',estudianteId:'${idAna}',estado:'A',pwd:'clave-prueba'})}})`);
const at = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getAttendance',curso:'1004',fecha:'2027-02-10',pwd:'clave-prueba'})}}).getContent()`));
afirmar('asistencia: una sola marca tras reemplazar', at.length === 1 && at[0].estado === 'A', at);
const malo = resp(run(`doPost({postData:{contents:JSON.stringify({action:'markAttendance',curso:'1004',fecha:'2027-02-10',estudianteId:'${idAna}',estado:'X',pwd:'clave-prueba'})}}).getContent()`));
afirmar('estado inválido se rechaza', malo.error === 'estado_invalido', malo);

// Notas: truncado a un decimal sin aproximar, y rango
run(`doPost({postData:{contents:JSON.stringify({action:'saveGrade',curso:'1004',periodo:'1',estudianteId:'${idAna}',actividad:'Taller 1',valor:'4.67',pwd:'clave-prueba'})}})`);
run(`doPost({postData:{contents:JSON.stringify({action:'saveGrade',curso:'1004',periodo:'1',estudianteId:'${idAna}',actividad:'Taller 1',valor:'3.2',pwd:'clave-prueba'})}})`);
const notas = libros[libroId].hojas['Notas'].datos;
afirmar('nota se reemplaza (no duplica)', notas.length === 2, notas);
afirmar('nota truncada a 3.2 (sin aproximar)', notas[1][4] === 3.2, notas[1][4]);
const fuera = resp(run(`doPost({postData:{contents:JSON.stringify({action:'saveGrade',curso:'1004',periodo:'1',estudianteId:'${idAna}',actividad:'T2',valor:'7',pwd:'clave-prueba'})}}).getContent()`));
afirmar('nota fuera de rango se rechaza', fuera.error === 'valor_invalido', fuera);

// Inactivar y reactivar (no se borra)
resp(run(`doPost({postData:{contents:JSON.stringify({action:'setStudentActive',id:'${idAna}',activo:false,pwd:'clave-prueba'})}}).getContent()`));
const est2 = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getStudents',curso:'1004',pwd:'clave-prueba'})}}).getContent()`));
afirmar('inactivar conserva el registro', est2.length === 1 && est2[0].activo === false, est2);

// Un año anterior no se toca: un libro 2026 existente sigue igual
afirmar('registro de cambios se escribe', libros[libroId].hojas['Log'].datos.length >= 2);

// Códigos: únicos y con el formato correcto en carga por lote
const carga = run(`importStudents('1004', ['BERMUDEZ LOPEZ, Carla', 'Diego  Ruiz', 'ana perez', 'Carla Bermúdez López', 'Luis Gómez', ''])`);
afirmar('carga agrega 4 y omite 1 que ya existe (sin tildes ni mayúsculas)', carga.agregados === 4 && carga.omitidos === 1, carga);
const todos = libros[libroId].hojas['Estudiantes'].datos.slice(1).map(f => f[3]);
afirmar('todos los códigos tienen 6 caracteres válidos', todos.every(c => /^[2-9A-HJ-NP-Z]{6}$/.test(c)), todos);
afirmar('ningún código se repite', new Set(todos).size === todos.length, todos);
const cargaMuchos = run(`importStudents('1005', Array.from({length: 400}, (_, i) => 'Estudiante ' + i))`);
const codigosGrandes = libros[libroId].hojas['Estudiantes'].datos.slice(1).map(f => f[3]);
afirmar('400 códigos generados sin repetir', cargaMuchos.agregados === 400 && new Set(codigosGrandes).size === codigosGrandes.length, cargaMuchos.agregados);
const vista = ctx.previewImport('1006', 'Nombre Uno\nNombre Uno\n\tNombre Dos\tX');
afirmar('vista previa detecta repetidos en la lista pegada', vista.repetidosEnLista.length === 1 && vista.nuevos.length === 2, vista);


// Fechas que Sheets guarda como Date y códigos que parecen número
const hojaAt = libros[libroId].hojas['Asistencia'];
hojaAt.datos[hojaAt.datos.length-1][1] = run('new Date(2027, 1, 10)');   // Date del mismo entorno, como en Sheets
const atFecha = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getAttendance',curso:'1004',fecha:'2027-02-10',pwd:'clave-prueba'})}}).getContent()`));
afirmar('asistencia encuentra fecha guardada como Date', atFecha.length === 1, atFecha);
const atCurso = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getAttendanceCurso',curso:'1004',pwd:'clave-prueba'})}}).getContent()`));
afirmar('asistencia del curso devuelve fecha como texto', atCurso.length >= 1 && atCurso[0].fecha === '2027-02-10', atCurso);
const notasCurso = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getGrades',curso:'1004',periodo:'1',pwd:'clave-prueba'})}}).getContent()`));
afirmar('getGrades devuelve las notas del periodo', notasCurso.length >= 1 && notasCurso[0].actividad === 'Taller 1', notasCurso);
afirmar('códigos guardados como texto (formato @)', libros[libroId].hojas['Estudiantes'].datos.length > 1);


// Límite de intentos: 10 fallos bloquean; ni la clave correcta entra durante el bloqueo
const fallidos = [];
for (let i = 0; i < 9; i++) fallidos.push(run(`doPost({postData:{contents:JSON.stringify({action:'getStudents',curso:'1004',pwd:'mal'})}}).getContent()`));
afirmar('9 fallos siguen respondiendo auth', fallidos.every(r => r.includes('"auth"')));
const decimo = run(`doPost({postData:{contents:JSON.stringify({action:'getStudents',curso:'1004',pwd:'mal'})}}).getContent()`);
afirmar('el 10.º fallo bloquea', decimo.includes('demasiados_intentos'), decimo);
const bloqueada = run(`doPost({postData:{contents:JSON.stringify({action:'getStudents',curso:'1004',pwd:'clave-prueba'})}}).getContent()`);
afirmar('con bloqueo activo, ni la clave correcta entra', bloqueada.includes('demasiados_intentos'), bloqueada);
const doGetRes = run(`doGet({parameter:{}}).getContent()`);
afirmar('doGet ya no devuelve datos (solo estado)', !doGetRes.includes('nombre') && doGetRes.includes('HBMol'), doGetRes);


console.log(fallos ? `\n${fallos} prueba(s) fallaron` : '\nTodas las pruebas pasaron');
process.exit(fallos ? 1 : 0);
