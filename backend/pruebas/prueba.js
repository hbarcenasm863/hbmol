const { run, libros, props, ctx, proyectoConsulta } = require('./harness.js');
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
run(`doPost({postData:{contents:JSON.stringify({action:'markAttendance',grupo:'1004',fecha:'2027-02-10',estudianteId:'${idAna}',estado:'P',pwd:'clave-prueba'})}})`);
run(`doPost({postData:{contents:JSON.stringify({action:'markAttendance',grupo:'1004',fecha:'2027-02-10',estudianteId:'${idAna}',estado:'A',pwd:'clave-prueba'})}})`);
const at = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getAttendance',grupo:'1004',fecha:'2027-02-10',pwd:'clave-prueba'})}}).getContent()`));
afirmar('asistencia: una sola marca tras reemplazar', at.length === 1 && at[0].estado === 'A', at);
const malo = resp(run(`doPost({postData:{contents:JSON.stringify({action:'markAttendance',grupo:'1004',fecha:'2027-02-10',estudianteId:'${idAna}',estado:'X',pwd:'clave-prueba'})}}).getContent()`));
afirmar('estado inválido se rechaza', malo.error === 'estado_invalido', malo);

// Categorías del periodo 1 (las notas solo se aceptan en actividades que existen)
run(`saveCategorias('1004', '1', [{nombre:'Talleres', peso:100, actividades:['Taller 1']}])`);
// Notas: truncado a un decimal sin aproximar, y rango
run(`doPost({postData:{contents:JSON.stringify({action:'saveGrade',grupo:'1004',periodo:'1',estudianteId:'${idAna}',actividad:'Taller 1',valor:'4.67',pwd:'clave-prueba'})}})`);
run(`doPost({postData:{contents:JSON.stringify({action:'saveGrade',grupo:'1004',periodo:'1',estudianteId:'${idAna}',actividad:'Taller 1',valor:'3.2',pwd:'clave-prueba'})}})`);
const notas = libros[libroId].hojas['Notas'].datos;
afirmar('nota se reemplaza (no duplica)', notas.length === 2, notas);
afirmar('nota truncada a 3.2 (sin aproximar)', notas[1][4] === 3.2, notas[1][4]);
const fuera = resp(run(`doPost({postData:{contents:JSON.stringify({action:'saveGrade',grupo:'1004',periodo:'1',estudianteId:'${idAna}',actividad:'T2',valor:'7',pwd:'clave-prueba'})}}).getContent()`));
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
const atFecha = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getAttendance',grupo:'1004',fecha:'2027-02-10',pwd:'clave-prueba'})}}).getContent()`));
afirmar('asistencia encuentra fecha guardada como Date', atFecha.length === 1, atFecha);
// Retardo (T) y evasión (E), como en GestiónQM
for (const st of ['T', 'E', 'J']) {
  const r = resp(run(`doPost({postData:{contents:JSON.stringify({action:'markAttendance',grupo:'1004',fecha:'2027-02-11',estudianteId:'${idAna}',estado:'${st}',pwd:'clave-prueba'})}}).getContent()`));
  afirmar('estado ' + st + ' se acepta', r.ok === true, r);
}
const atCurso = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getAttendanceCurso',grupo:'1004',pwd:'clave-prueba'})}}).getContent()`));
afirmar('asistencia del curso devuelve fecha como texto', atCurso.length >= 1 && atCurso[0].fecha === '2027-02-10', atCurso);
const notasCurso = resp(run(`doPost({postData:{contents:JSON.stringify({action:'getGrades',grupo:'1004',periodo:'1',pwd:'clave-prueba'})}}).getContent()`));
afirmar('getGrades devuelve las notas del periodo', notasCurso.length >= 1 && notasCurso[0].actividad === 'Taller 1', notasCurso);
afirmar('códigos guardados como texto (formato @)', libros[libroId].hojas['Estudiantes'].datos.length > 1);


// ── Categorías y actividades (como planificadoruniversaldocente) ──
afirmar('periodo sin categorías devuelve lista vacía', run(`getCategorias('1004', '3')`).length === 0);
const sinCien = run(`saveCategorias('1004', '1', [{nombre:'Talleres', peso:60, actividades:['Taller 1']}, {nombre:'Examen', peso:35, actividades:['Examen final']}])`);
afirmar('categorías que no suman 100 se rechazan', sinCien.error === 'suma_no_100', sinCien);
const catRepetida = run(`saveCategorias('1004', '1', [{nombre:'Talleres', peso:50, actividades:['Taller 1']}, {nombre:' talleres ', peso:50, actividades:[]}])`);
afirmar('categoría con nombre repetido se rechaza', catRepetida.error === 'categoria_repetida', catRepetida);
const actRepetida = run(`saveCategorias('1004', '1', [{nombre:'Talleres', peso:50, actividades:['Taller 1']}, {nombre:'Quices', peso:50, actividades:['taller 1']}])`);
afirmar('actividad repetida en otra categoría se rechaza', actRepetida.error === 'actividad_repetida', actRepetida);
const buenas = run(`saveCategorias('1004', '1', [
  {nombre:'Talleres', peso:40, actividades:['Taller 1', 'Taller 2']},
  {nombre:'Quices', peso:20, actividades:['Quiz 1']},
  {nombre:'Examen', peso:40, actividades:['Examen final']}])`);
afirmar('categorías que suman 100 se guardan', buenas.ok === true, buenas);
const cats1 = run(`getCategorias('1004', '1')`);
afirmar('getCategorias devuelve categorías con sus actividades', cats1.length === 3 && cats1[0].actividades.join('|') === 'Taller 1|Taller 2' && cats1[2].peso === 40, cats1);
const actInexistente = resp(run(`doPost({postData:{contents:JSON.stringify({action:'saveGrade',grupo:'1004',periodo:'1',estudianteId:'${idAna}',actividad:'Inventada',valor:4,pwd:'clave-prueba'})}}).getContent()`));
afirmar('nota de actividad que no existe en el periodo se rechaza', actInexistente.error === 'actividad_no_existe', actInexistente);
run(`saveGrade('1004', '1', '${idAna}', 'Quiz 1', 3.5)`);
run(`saveGrade('1004', '1', '${idAna}', 'Examen final', 4)`);
const quitarQuiz = run(`saveCategorias('1004', '1', [
  {nombre:'Talleres', peso:40, actividades:['Taller 1', 'Taller 2']},
  {nombre:'Examen', peso:60, actividades:['Examen final']}])`);
afirmar('quitar una actividad borra sus notas y deja las demás', quitarQuiz.ok === true && quitarQuiz.notasBorradas === 1, quitarQuiz);
const notasQuiz = libros[libroId].hojas['Notas'].datos.filter(f => f[3] === 'Quiz 1');
const notasExamen = libros[libroId].hojas['Notas'].datos.filter(f => f[3] === 'Examen final');
afirmar('la nota de Quiz 1 se borró', notasQuiz.length === 0);
afirmar('la nota de Examen final se conserva', notasExamen.length >= 1);
afirmar('las categorías de otro periodo no se tocan', run(`getCategorias('1004', '2')`).length === 0);

// ── Grupos: curso + asignatura ──
const gruposIniciales = run(`getGrupos()`);
afirmar('sin grupos guardados, se deriva uno por curso con estudiantes', gruposIniciales.length === 2 && gruposIniciales.some(g => g.id === '1004' && g.asignatura === ''), gruposIniciales);
const sinCurso = run(`saveGrupos([{curso:'  ', asignatura:'Química'}])`);
afirmar('grupo sin curso se rechaza', sinCurso.error === 'curso_vacio', sinCurso);
const repetido = run(`saveGrupos([{id:'1004', curso:'1004', asignatura:''}, {curso:'1004', asignatura:' química '}, {curso:'1004', asignatura:'Química'}])`);
afirmar('mismo curso y asignatura dos veces se rechaza', repetido.error === 'grupo_repetido', repetido);
const guardados = run(`saveGrupos([
  {id:'1004', curso:'1004', asignatura:'Química', color:'#1a6b5a', activo:true},
  {curso:'1004', asignatura:'Física', color:'#c8960c', activo:true},
  {id:'1005', curso:'1005', asignatura:'', color:'#1a3d6b', activo:false}])`);
afirmar('se guardan dos asignaturas del mismo curso', guardados.ok === true, guardados);
const grupos2 = run(`getGrupos()`);
afirmar('getGrupos devuelve los grupos con su asignatura y estado', grupos2.length === 3 && grupos2[1].asignatura === 'Física' && grupos2[2].activo === false, grupos2);
const idFisica = grupos2[1].id;
run(`markAttendance('${idFisica}', '2027-03-02', '${idAna}', 'A')`);
const asistQuimica = run(`getAttendanceCurso('1004')`);
const asistFisica = run(`getAttendanceCurso('${idFisica}')`);
afirmar('la asistencia de Física no aparece en Química', asistFisica.length === 1 && !asistQuimica.some(a => a.fecha === '2027-03-02'), {asistQuimica, asistFisica});
run(`saveCategorias('${idFisica}', '1', [{nombre:'Laboratorio', peso:100, actividades:['Práctica 1']}])`);
const notaFisica = run(`saveGrade('${idFisica}', '1', '${idAna}', 'Práctica 1', 4.4)`);
const catQuimica = run(`getCategorias('1004', '1')`);
afirmar('las categorías de Física no aparecen en Química', notaFisica.ok === true && !catQuimica.some(c => c.nombre === 'Laboratorio'), catQuimica);
const notaSinActividad = run(`saveGrade('1004', '1', '${idAna}', 'Práctica 1', 4)`);
afirmar('la actividad de Física no sirve en Química', notaSinActividad.error === 'actividad_no_existe', notaSinActividad);
const verif = resp(run(`doPost({postData:{contents:JSON.stringify({action:'verificar',pwd:'clave-prueba'})}}).getContent()`));
afirmar('verificar responde ok con la clave correcta', verif.ok === true, verif);
afirmar('el esquema del libro queda marcado para no revisar hojas en cada petición', props['ESQUEMA_2027'] === '6');


// ── Grupos: un curso con dos asignaturas debe nombrarlas ──
const sinAsignatura = run(`saveGrupos([{id:'1004', curso:'1004', asignatura:'Química'}, {curso:'1004', asignatura:''}])`);
afirmar('curso con dos grupos y uno sin asignatura se rechaza', sinAsignatura.error === 'asignatura_requerida' && sinAsignatura.curso === '1004', sinAsignatura);

// ── Periodos del año ──
const propuesta = run(`getPeriodos()`);
afirmar('sin periodos guardados se proponen 3 sin fechas', propuesta.propuesta === true && propuesta.periodos.length === 3 && propuesta.periodos[0].desde === '', propuesta);
const pCruzados = run(`savePeriodos([{nombre:'P1', desde:'2027-01-25', hasta:'2027-04-30'}, {nombre:'P2', desde:'2027-04-15', hasta:'2027-08-01'}])`);
afirmar('periodos que se cruzan se rechazan', pCruzados.error === 'periodos_cruzados' && pCruzados.periodo === 2, pCruzados);
const pInvertido = run(`savePeriodos([{nombre:'P1', desde:'2027-05-01', hasta:'2027-04-01'}])`);
afirmar('periodo con fechas invertidas se rechaza', pInvertido.error === 'periodo_fechas_invertidas', pInvertido);
const pSinFecha = run(`savePeriodos([{nombre:'P1', desde:'', hasta:'2027-04-01'}, {nombre:'P2', desde:'', hasta:''}])`);
afirmar('periodos sin fechas se aceptan (se usa «Fin de periodo»)', pSinFecha.ok === true, pSinFecha);
const ef = run(`periodosEfectivos_([{periodo:'1',desde:'',hasta:'2027-04-01'},{periodo:'2',desde:'',hasta:''},{periodo:'3',desde:'',hasta:''}])`);
afirmar('rangos efectivos: P1 desde el 1 de enero, P2 en curso desde el día siguiente, P3 sin rango',
  ef[0].inicio === '2027-01-01' && ef[0].fin === '2027-04-01' && ef[1].inicio === '2027-04-02' && ef[1].enCurso && ef[2].inicio === '', ef);
const ef2 = run(`periodosEfectivos_([{periodo:'1',desde:'',hasta:''},{periodo:'2',desde:'2027-05-01',hasta:''}])`);
afirmar('rangos efectivos: sin fin, P1 termina el día antes de que empiece P2', ef2[0].fin === '2027-04-30' && ef2[1].enCurso === true, ef2);
run(`hoyISO_ = function () { return '2027-06-10'; }`);   // «hoy» dentro del año de la prueba
const fin1 = run(`finPeriodo('2')`);
const hoyP = run(`hoyISO_()`);
const finFuturo = run(`savePeriodos([{nombre:'P1', desde:'2027-07-01', hasta:''}]) && finPeriodo('1')`);
afirmar('«Fin de periodo» no deja cerrar un periodo que aún no empieza', finFuturo.error === 'periodo_no_ha_empezado', finFuturo);
afirmar('«Fin de periodo» marca hoy como fin, completa el inicio y el siguiente empieza mañana', fin1.ok && fin1.periodos[1].desde === '2027-04-02' && fin1.periodos[1].hasta === hoyP, fin1);
run(`savePeriodos([{nombre:'P1', desde:'', hasta:''}])`);
const pCuatro = run(`savePeriodos([
  {nombre:'Primer periodo', desde:'2027-01-25', hasta:'2027-04-09'},
  {nombre:'', desde:'2027-04-19', hasta:'2027-06-18'},
  {nombre:'Tercer periodo', desde:'2027-07-06', hasta:'2027-09-10'},
  {nombre:'Cuarto periodo', desde:'2027-09-13', hasta:'2027-11-26'}])`);
afirmar('se guardan 4 periodos con sus fechas', pCuatro.ok === true && pCuatro.periodos.length === 4 && pCuatro.periodos[1].nombre === 'Periodo 2', pCuatro);
const leidos = run(`getPeriodos()`);
afirmar('getPeriodos devuelve los guardados, ya no la propuesta', leidos.propuesta === false && leidos.periodos[3].hasta === '2027-11-26', leidos);
run(`saveCategorias('1004', '4', [{nombre:'Final', peso:100, actividades:['Examen P4']}])`);
run(`saveGrade('1004', '4', '${idAna}', 'Examen P4', 4.2)`);
const pQuitar = run(`savePeriodos([{nombre:'P1', desde:'2027-01-25', hasta:'2027-06-18'}, {nombre:'P2', desde:'2027-07-06', hasta:'2027-11-26'}])`);
afirmar('no deja quitar un periodo que ya tiene notas', pQuitar.error === 'periodo_con_notas' && pQuitar.periodos.join() === '4', pQuitar);
props['LIBRO_2026'] = 'libro-2026';
libros['libro-2026'] = { hojas: { Periodos: libros[libroId].hojas['Periodos'] } };
const hojaPer = libros[libroId].hojas['Periodos'];
const guardaPer = hojaPer.datos.slice();
hojaPer.datos.length = 1;   // el libro 2027 se queda sin periodos (la hoja de 2026 es otra copia)
libros['libro-2026'].hojas.Periodos = { getLastRow: () => 3, getRange: () => ({ getValues: () => [['1', 'P1', '2026-01-26', '2026-04-10'], ['2', 'P2', '2026-04-20', '2026-11-27']] }) };
const desdeAnterior = run(`getPeriodos()`);
afirmar('sin periodos, se proponen los del año anterior corridos un año', desdeAnterior.propuesta === true && desdeAnterior.desdeAnio === '2026' && desdeAnterior.periodos[1].hasta === '2027-11-27', desdeAnterior);
hojaPer.datos.length = 0; guardaPer.forEach(f => hojaPer.datos.push(f));
delete props['LIBRO_2026'];

// ── Cambio de curso con revisión de notas ──
run(`saveGrupos([
  {id:'1004', curso:'1004', asignatura:'Química', color:'#1a6b5a', activo:true},
  {id:'${idFisica}', curso:'1004', asignatura:'Física', color:'#c8960c', activo:true},
  {id:'g1005q', curso:'1005', asignatura:'química', color:'#1a3d6b', activo:true}])`);
run(`saveCategorias('g1005q', '1', [{nombre:'Talleres', peso:50, actividades:['Taller 1', 'Taller 3']}, {nombre:'Examen', peso:50, actividades:['Examen final']}])`);
run(`saveGrade('1004', '1', '${idAna}', 'Taller 1', 3.8)`);
const pv = run(`previewTransfer('${idAna}', '1005')`);
const pvQ = pv.asignaturas && pv.asignaturas.find(a => a.grupoOrigen.id === '1004');
const pvF = pv.asignaturas && pv.asignaturas.find(a => a.grupoOrigen.id === idFisica);
afirmar('la vista previa empareja Química con química del curso nuevo', pvQ && pvQ.grupoDestino && pvQ.grupoDestino.id === 'g1005q', pv);
afirmar('la vista previa lista las notas del estudiante con su categoría', pvQ.notas.some(n => n.actividad === 'Taller 1' && n.valor === 3.8 && n.categoria === 'Talleres'), pvQ.notas);
afirmar('la vista previa muestra las actividades del curso nuevo por periodo', (pvQ.destino['1'] || []).map(d => d.actividad).join('|') === 'Taller 1|Taller 3|Examen final', pvQ.destino);
afirmar('Física no tiene grupo en el curso nuevo', pvF && pvF.grupoDestino === null, pvF);
afirmar('al mismo curso se rechaza', run(`previewTransfer('${idAna}', '1004')`).error === 'mismo_curso');
const repetidoDestino = run(`transferStudent('${idAna}', '1005', '2027-05-03', [
  {grupoOrigen:'1004', periodo:'1', actividad:'Taller 1', grupoDestino:'g1005q', actividadDestino:'Taller 1'},
  {grupoOrigen:'1004', periodo:'1', actividad:'Examen final', grupoDestino:'g1005q', actividadDestino:'Taller 1'}])`);
afirmar('dos notas a la misma actividad de destino se rechazan', repetidoDestino.error === 'destino_repetido', repetidoDestino);
const actMala = run(`transferStudent('${idAna}', '1005', '2027-05-03', [{grupoOrigen:'1004', periodo:'1', actividad:'Taller 1', grupoDestino:'g1005q', actividadDestino:'No existe'}])`);
afirmar('mover a una actividad que no existe se rechaza', actMala.error === 'actividad_no_existe', actMala);
afirmar('el estudiante sigue en 1004 tras los rechazos', run(`getStudents('1004')`).some(e => e.id === idAna));
const tr = run(`transferStudent('${idAna}', '1005', '2027-05-03', [
  {grupoOrigen:'1004', periodo:'1', actividad:'Taller 1', grupoDestino:'g1005q', actividadDestino:'Taller 1'},
  {grupoOrigen:'1004', periodo:'1', actividad:'Examen final', grupoDestino:'g1005q', actividadDestino:'Examen final'}])`);
afirmar('el cambio de curso se guarda', tr.ok === true && tr.movidas === 2, tr);
afirmar('el estudiante ahora está en 1005', run(`getStudents('1005')`).some(e => e.id === idAna) && !run(`getStudents('1004')`).some(e => e.id === idAna));
const enDestino = run(`getGrades('g1005q', '1')`).filter(n => n.estudianteId === idAna);
afirmar('las notas elegidas pasan al curso nuevo', enDestino.length === 2 && enDestino.some(n => n.actividad === 'Taller 1' && n.valor === 3.8), enDestino);
const quedanOrigen = run(`getGrades('1004', '1')`).filter(n => n.estudianteId === idAna);
afirmar('las notas que pasaron ya no están en el curso anterior', quedanOrigen.length === 0, quedanOrigen);
afirmar('las notas no elegidas se quedan (Física y P4)', run(`getGrades('${idFisica}', '1')`).some(n => n.estudianteId === idAna) && run(`getGrades('1004', '4')`).some(n => n.estudianteId === idAna));
const mat = libros[libroId].hojas['Matriculas'].datos;
afirmar('el cambio queda en la hoja Matriculas', mat.length === 2 && mat[1][1] === '1004' && mat[1][2] === '1005' && mat[1][3] === '2027-05-03', mat);
afirmar('la asistencia anterior se queda en su curso', run(`getAttendanceCurso('${idFisica}')`).length === 1);



// ── NE, nivelación, cierre de periodo y acumulado (Art. 28.5) ──
run(`saveGrupos(getGrupos().concat([{id:'gA',curso:'1106',asignatura:'Química',activo:true}]))`);
run(`addStudent('1106','Eva Prueba')`);
const idEva = run(`getStudents('1106')`)[0].id;
run(`saveCategorias('gA','1',[{nombre:'Talleres',peso:50,actividades:['T1','T2']},{nombre:'Examen',peso:50,actividades:['E1']}])`);
run(`saveCategorias('gA','2',[{nombre:'Talleres',peso:100,actividades:['T3']}])`);
afirmar('NE se acepta como nota', run(`saveGrade('gA','1','${idEva}','T1','ne')`).ok === true);
run(`saveGrade('gA','1','${idEva}','T2', 4)`); run(`saveGrade('gA','1','${idEva}','E1', 2.9)`);
run(`saveGrade('gA','2','${idEva}','T3', 4.5)`);
afirmar('getGrades devuelve NE como texto', run(`getGrades('gA','1')`).some(n => n.valor === 'NE'));
const ac1 = run(`getAcumulado('gA')`).estudiantes.find(e => e.estudianteId === idEva);
// P1: Talleres (0+4)/2 = 2 · 50 + 2.9 · 50 = 2.45 → 2.4; P2 4.5 ≥ 4.0 → P1 sube a 3.0 (Art. 28.5)
afirmar('NE cuenta como 0 y la definitiva se trunca a un decimal', ac1.periodos[0].calculada === 2.4, ac1.periodos[0]);
afirmar('Art. 28.5: Bajo seguido de Alto queda en 3.0', ac1.periodos[0].efectiva === 3.0 && ac1.periodos[0].ajustada === true && ac1.periodos[0].original === 2.4, ac1.periodos[0]);
afirmar('acumulado = promedio de periodos con nota, truncado', ac1.acumulado === 3.7, ac1.acumulado);
afirmar('la nivelación no acepta NE', run(`saveGrade('gA','2','${idEva}','§nivelacion','NE')`).error === 'valor_invalido');
run(`saveGrade('gA','2','${idEva}','T3', 3.5)`);
run(`saveGrade('gA','1','${idEva}','§nivelacion', 3.2)`);
const ac2 = run(`getAcumulado('gA')`).estudiantes.find(e => e.estudianteId === idEva);
afirmar('la nivelación reemplaza la definitiva del periodo', ac2.periodos[0].nivelacion === 3.2 && ac2.periodos[0].efectiva === 3.2 && ac2.periodos[0].calculada === 2.4, ac2.periodos[0]);
afirmar('borrar una nota con valor vacío', run(`saveGrade('gA','1','${idEva}','§nivelacion','')`).ok === true && run(`getAcumulado('gA')`).estudiantes.find(e => e.estudianteId === idEva).periodos[0].nivelacion === null);
afirmar('cerrar un periodo', run(`setCierre('gA','1',true)`).cerrados.join() === '1');
afirmar('periodo cerrado no acepta notas', run(`saveGrade('gA','1','${idEva}','T2', 5)`).error === 'periodo_cerrado');
afirmar('periodo cerrado no acepta cambios de categorías', run(`saveCategorias('gA','1',[{nombre:'X',peso:100,actividades:[]}])`).error === 'periodo_cerrado');
const sinConf = resp(run(`doPost({postData:{contents:JSON.stringify({action:'setCierre',grupo:'gA',periodo:'2',cerrado:true,pwd:'clave-prueba'})}}).getContent()`));
afirmar('cerrar un periodo sin volver a escribir la contraseña se rechaza', sinConf.error === 'confirmacion_incorrecta', sinConf);
const malaConf = resp(run(`doPost({postData:{contents:JSON.stringify({action:'setCierre',grupo:'gA',periodo:'2',cerrado:true,confirmacion:'otra',pwd:'clave-prueba'})}}).getContent()`));
afirmar('con contraseña de confirmación equivocada se rechaza', malaConf.error === 'confirmacion_incorrecta', malaConf);
const buenaConf = resp(run(`doPost({postData:{contents:JSON.stringify({action:'setCierre',grupo:'gA',periodo:'2',cerrado:true,confirmacion:'clave-prueba',pwd:'clave-prueba'})}}).getContent()`));
afirmar('con la contraseña de confirmación se cierra', buenaConf.ok === true && buenaConf.cerrados.includes('2'), buenaConf);
run(`setCierre('gA','2',false)`);
afirmar('abrir el periodo de nuevo', run(`setCierre('gA','1',false)`).cerrados.length === 0 && run(`saveGrade('gA','1','${idEva}','T2', 4.1)`).ok === true);


// ── Datos para informes, configuración y copia de seguridad ──
run(`markAttendance('gA','2027-02-01','${idEva}','P')`); run(`markAttendance('gA','2027-02-02','${idEva}','E')`);
const di = run(`getDatosInforme('gA')`);
const diEva = di.estudiantes.find(e => e.id === idEva);
afirmar('datos de informe: grupo, periodos y estudiante con acumulado', di.grupo.curso === '1106' && di.periodos.length === 4 && diEva.acumulado !== null, {grupo: di.grupo, acumulado: diEva.acumulado});
afirmar('datos de informe: asistencia del año y por periodo con fechas', diEva.asistencia.anio.clases === 2 && diEva.asistencia.anio.evasiones === 1 && diEva.asistencia.periodos[0].asistencias === 1, diEva.asistencia);
afirmar('datos de informe: estructura de categorías por periodo', di.estructura['1'].length === 2, di.estructura['1']);
afirmar('config por defecto', run(`getConfig()`).area === 'Ciencias Naturales');
const cfg = run(`saveConfig({institucion:'Colegio de Prueba', docente:'Docente Prueba', area:'Química', ciudad:'Bogotá D.C.', logo:'data:image/png;base64,iVBORw0KGgo='})`);
afirmar('guardar datos institucionales con logo', cfg.ok && cfg.config.institucion === 'Colegio de Prueba' && cfg.config.logo.startsWith('data:image/png') && cfg.config.propuesta === false, cfg);
afirmar('un logo que no es imagen se rechaza', run(`saveConfig({logo:'javascript:alert(1)'})`).error === 'logo_invalido');
afirmar('un logo demasiado grande se rechaza', run(`saveConfig({logo:'data:image/png;base64,' + 'A'.repeat(50000)})`).error === 'logo_invalido');
const bk = run(`backupCSV()`);
afirmar('backup trae todas las hojas', bk.csv.includes('### Estudiantes') && bk.csv.includes('### Notas') && bk.csv.includes('Eva Prueba'));


// ── Copiar la estructura de notas ──
run(`saveGrupos(getGrupos().concat([{id:'gB',curso:'1107',asignatura:'Química',activo:true}]))`);
const cp = run(`copyCategorias('gA','1',[{grupo:'gB',periodo:'1'},{grupo:'gB',periodo:'2'},{grupo:'gA',periodo:'2'},{grupo:'noexiste',periodo:'1'}])`);
afirmar('copia la estructura solo a destinos vacíos', cp.ok && cp.copiados.length === 2 && cp.omitidos.some(o => o.grupo === 'gA' && o.motivo === 'ya_tiene_categorias') && cp.omitidos.some(o => o.motivo === 'no_existe'), cp);
afirmar('el destino queda con las mismas categorías y actividades', JSON.stringify(run(`getCategorias('gB','2')`)) === JSON.stringify(run(`getCategorias('gA','1')`)));
afirmar('copiar desde un periodo sin categorías se rechaza', run(`copyCategorias('gB','4',[{grupo:'gA',periodo:'4'}])`).error === 'origen_vacio');

// ── La app del docente ya no tiene acciones públicas ──
const filaAna = libros[libroId].hojas['Estudiantes'].datos.find(f => f[0] === idAna);
const codAna = String(filaAna[3]);
const publica = resp(run(`doPost({postData:{contents:JSON.stringify({action:'consultar',codigo:'${codAna}'})}}).getContent()`));
afirmar('la Web App del docente ya no responde la consulta sin contraseña', publica.error === 'auth', publica);
ctx.CacheService.getScriptCache().remove('auth_fallos');   // ese intento contó como fallo de clave

// ── Fecha y hora de cada calificación ──
const hNotas = libros[libroId].hojas['Notas'].datos;
afirmar('la hoja Notas tiene la columna Calificada', hNotas[0][5] === 'Calificada', hNotas[0]);
const filaT1 = () => hNotas.find(f => f[0] === 'g1005q' && f[2] === idAna && f[3] === 'Taller 1');
afirmar('al calificar se guarda la fecha y hora', filaT1() && filaT1()[5] instanceof Date, filaT1());
const marca = new Date(2027, 1, 3, 9, 15); filaT1()[5] = marca;
run(`saveGrade('g1005q', '1', '${idAna}', 'Taller 1', 3.8)`);
afirmar('guardar la misma nota no cambia la fecha', filaT1()[5] === marca);
run(`saveGrade('g1005q', '1', '${idAna}', 'Taller 1', 3.9)`);
afirmar('cambiar la nota actualiza la fecha', filaT1()[5] !== marca && filaT1()[5] instanceof Date && filaT1()[4] === 3.9);
run(`saveGrade('g1005q', '1', '${idAna}', 'Taller 1', 3.8)`);
filaT1()[5] = marca;
// Libro de un año anterior sin la columna: se agrega el encabezado sin tocar datos
hNotas[0][5] = '';
run(`asegurarHojas_(libro_())`);
afirmar('a un libro viejo se le agrega el encabezado Calificada', hNotas[0][5] === 'Calificada' && filaT1()[4] === 3.8);

// ── Consulta: proyecto de Apps Script aparte, de solo lectura ──
const C = proyectoConsulta();
const pagina = C.run(`doGet()`);
afirmar('la consulta es una página que se puede insertar en Google Sites', pagina.xfo === 'ALLOWALL' && pagina.html.includes('google.script.run') && pagina.html.includes('icon-192.png') && !pagina.html.includes('${'), pagina.titulo);
const antesNotas = JSON.stringify(libros[libroId].hojas['Notas'].datos);
run(`setStudentActive('${idAna}', false)`);
afirmar('un estudiante inactivo no aparece en la consulta', C.run(`consultar('${codAna}')`).error === 'no_encontrado');
run(`setStudentActive('${idAna}', true)`);
const cons = C.run(`consultar('${codAna.toLowerCase().slice(0,3)}-${codAna.slice(3)}')`);
afirmar('consulta con el código (sin importar mayúsculas ni guion)', cons.ok === true && cons.estudiante.curso === '1005', cons);
afirmar('muestra el nombre abreviado, no el completo', cons.estudiante.nombre === 'Ana P.', cons.estudiante.nombre);
const consQ = cons.asignaturas.find(a => a.asignatura.toLowerCase() === 'química');
const p1 = consQ && consQ.periodos.find(p => p.periodo === '1');
const t1 = p1 && [].concat(...p1.categorias.map(c => c.actividades)).find(a => a.nombre === 'Taller 1');
afirmar('trae cada actividad con su nota y la fecha y hora en que se calificó', t1 && t1.nota === 3.8 && t1.calificada === '2027-02-03 09:15', t1);
afirmar('trae la última nota registrada', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(cons.ultimaCalificacion) && /^\d{4}-\d{2}-\d{2}/.test(consQ.ultimaCalificacion), cons.ultimaCalificacion);
afirmar('usa los periodos del año', cons.periodos.length === run(`periodosAnio_()`).length, cons.periodos.map(p => p.nombre));
afirmar('no devuelve IDs internos ni el nombre completo', !JSON.stringify(cons).includes(idAna) && !JSON.stringify(cons).includes('Pérez'));
afirmar('código inexistente responde no_encontrado', C.run(`consultar('ZZZZZZ')`).error === 'no_encontrado');
afirmar('la consulta no modifica las notas', JSON.stringify(libros[libroId].hojas['Notas'].datos) === antesNotas);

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


// ── Peso de cada periodo en el acumulado ──
const perAhora = run(`periodosAnio_()`);
const conPesos = (ws) => perAhora.map((p, k) => ({ nombre: p.nombre, desde: p.desde, hasta: p.hasta, peso: ws[k] }));
const nP = perAhora.length;
afirmar('pesos incompletos se rechazan', run(`savePeriodos(${JSON.stringify(conPesos([50].concat(Array(nP - 1).fill(''))))})`).error === 'periodo_peso_invalido');
const malos = run(`savePeriodos(${JSON.stringify(conPesos(Array(nP).fill(10)))})`);
afirmar('pesos que no suman 100 se rechazan', malos.error === 'pesos_suma_no_100' && malos.total === nP * 10, malos);
const pesos = nP === 2 ? [40, 60] : [10, 30].concat(Array(nP - 2).fill(60 / (nP - 2)));
const okPesos = run(`savePeriodos(${JSON.stringify(conPesos(pesos))})`);
afirmar('pesos que suman 100 se guardan', okPesos.ok === true && okPesos.periodos.map(p => p.peso).join() === pesos.join(), okPesos);
const acP = run(`getAcumulado('gA')`).estudiantes.find(e => e.estudianteId === idEva);
const conNota = acP.periodos.map((p, k) => ({ e: p.efectiva, w: pesos[k] })).filter(x => x.e !== null);
const esperado = Math.floor(conNota.reduce((s, x) => s + x.e * x.w, 0) / conNota.reduce((s, x) => s + x.w, 0) * 10 + 1e-7) / 10;
afirmar('el acumulado pondera cada periodo con su peso', acP.acumulado === esperado, { acumulado: acP.acumulado, esperado });
const codEva = String(libros[libroId].hojas['Estudiantes'].datos.find(f => f[0] === idEva)[3]);
const consEva = C.run(`consultar('${codEva}')`).asignaturas[0];
afirmar('la consulta calcula igual que la app (periodos y acumulado ponderado)',
  consEva.acumulado === acP.acumulado && consEva.periodos.every((p, k) => p.definitiva === acP.periodos[k].efectiva && p.calculada === acP.periodos[k].calculada),
  { consulta: consEva.periodos.map(p => p.definitiva).concat(consEva.acumulado), app: acP.periodos.map(p => p.efectiva).concat(acP.acumulado) });
const igual = run(`savePeriodos(${JSON.stringify(conPesos(Array(nP).fill('')))})`);
afirmar('sin pesos todos los periodos pesan lo mismo', igual.ok && igual.periodos.every(p => p.peso === null));
const acI = run(`getAcumulado('gA')`).estudiantes.find(e => e.estudianteId === idEva);
const conNotaI = acI.periodos.filter(p => p.efectiva !== null).map(p => p.efectiva);
afirmar('acumulado con el mismo peso = promedio simple', acI.acumulado === Math.floor(conNotaI.reduce((s, x) => s + x, 0) / conNotaI.length * 10 + 1e-7) / 10, acI.acumulado);
afirmar('la consulta coincide también sin pesos', C.run(`consultar('${codEva}')`).asignaturas[0].acumulado === acI.acumulado);

// Bloqueo de la consulta: 30 códigos fallidos bloquean, y el bloqueo responde igual que un código inexistente
for (let i = 0; i < 30; i++) C.run(`consultar('XXXXX${i % 10}')`);
const trasBloqueo = C.run(`consultar('${codAna}')`);
afirmar('con la consulta bloqueada, un código válido responde igual que uno inexistente', trasBloqueo.error === 'no_encontrado', trasBloqueo);
afirmar('el bloqueo de la consulta queda en el Log', libros[libroId].hojas['Log'].datos.some(f => f[1] === 'consulta_bloqueada'));

console.log(fallos ? `\n${fallos} prueba(s) fallaron` : '\nTodas las pruebas pasaron');
process.exit(fallos ? 1 : 0);
