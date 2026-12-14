// ═══════════════════════════════════════════════════════════
// HBMol — backend unificado (Google Apps Script)
//
// Un solo proyecto, un solo router y un libro de Google Sheets por año
// escolar. La lista de estudiantes es única: asistencia y notas usan el mismo ID.
//
// Despliegue: Implementar → Aplicación web → Ejecutar como: yo,
// Acceso: cualquiera con el enlace. Tras cada cambio, publicar una NUEVA VERSIÓN.
//
// Propiedades del script (Configuración del proyecto → Propiedades del script):
//   PASSWORD     contraseña del docente (obligatoria; sin ella todo responde 'auth')
//   PLANTILLA    ID de un libro VACÍO con las hojas y encabezados de este archivo
//   LIBRO_<año>  ID del libro de cada año (lo crea el script al primer uso del año)
// ═══════════════════════════════════════════════════════════

const ZONA = 'America/Bogota';
const PREFIJO_LIBRO = 'LIBRO_';

const HOJAS = {
  Config:       ['Curso', 'Color', 'Activo'],
  Estudiantes:  ['ID', 'Curso', 'Nombre', 'Código', 'Activo'],
  Asistencia:   ['Curso', 'Fecha', 'EstudianteID', 'Estado'],
  Notas:        ['Curso', 'Periodo', 'EstudianteID', 'Actividad', 'Valor'],
  Pesos:        ['Curso', 'Periodo', 'Actividades', 'Autoevaluación', 'Coevaluación', 'Final'],
  Especiales:   ['Curso', 'Periodo', 'Nombre', 'Peso'],
  Log:          ['Fecha', 'Acción', 'Curso', 'Detalle']
};
const ESTADOS_ASISTENCIA = ['P', 'A', 'E', 'J'];  // presente, ausente, excusa, justificada

// ═══ LIBRO DEL AÑO ═══════════════════════════════════════════

function anioActual_() {
  return Utilities.formatDate(new Date(), ZONA, 'yyyy');
}

var _libro = null;

function libro_() {
  if (_libro) return _libro;
  const props = PropertiesService.getScriptProperties();
  const clave = PREFIJO_LIBRO + anioActual_();
  let id = props.getProperty(clave);
  if (!id) {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      id = props.getProperty(clave);
      if (!id) id = crearLibroAnio_(anioActual_());
    } finally { lock.releaseLock(); }
  }
  _libro = SpreadsheetApp.openById(id);
  return _libro;
}

// Copia la plantilla vacía. Nunca toca el libro de un año anterior.
function crearLibroAnio_(anio) {
  const props = PropertiesService.getScriptProperties();
  const plantillaId = props.getProperty('PLANTILLA');
  if (!plantillaId) throw new Error('Falta la propiedad PLANTILLA');
  const plantilla = DriveApp.getFileById(plantillaId);
  const padres = plantilla.getParents();
  const carpeta = padres.hasNext() ? padres.next() : DriveApp.getRootFolder();
  const copia = plantilla.makeCopy('HBMol ' + anio, carpeta);
  const ss = SpreadsheetApp.openById(copia.getId());
  asegurarHojas_(ss);
  props.setProperty(PREFIJO_LIBRO + anio, ss.getId());
  return ss.getId();
}

// Crea las hojas que falten con sus encabezados. Idempotente.
function asegurarHojas_(ss) {
  Object.keys(HOJAS).forEach(function (nombre) {
    let sh = ss.getSheetByName(nombre);
    if (!sh) sh = ss.insertSheet(nombre);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HOJAS[nombre].length).setValues([HOJAS[nombre]]);
      sh.setFrozenRows(1);
    }
  });
}

// ═══ UTILIDADES ══════════════════════════════════════════════

function filas_(hoja) {
  const sh = libro_().getSheetByName(hoja);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HOJAS[hoja].length).getValues();
}

function registrar_(accion, curso, detalle) {
  libro_().getSheetByName('Log').appendRow([new Date(), accion, curso || '', detalle || '']);
}

function uid_() {
  return Utilities.getUuid().slice(0, 8);
}

function responder_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function autenticado_(pwd) {
  const clave = PropertiesService.getScriptProperties().getProperty('PASSWORD');
  return !!clave && pwd === clave;   // nunca se acepta una clave vacía
}

// ═══ OPERACIONES ═════════════════════════════════════════════

function getStudents(curso) {
  return filas_('Estudiantes')
    .filter(function (f) { return f[1] === curso; })
    .map(function (f) { return { id: f[0], nombre: f[2], codigo: f[3], activo: f[4] !== false && f[4] !== 'NO' }; });
}

function addStudent(curso, nombre, codigo) {
  const n = String(nombre || '').trim();
  if (!n) return { error: 'nombre_vacio' };
  const id = uid_();
  libro_().getSheetByName('Estudiantes').appendRow([id, curso, n, codigo || '', true]);
  registrar_('alta_estudiante', curso, n);
  return { id: id };
}

// Un estudiante no se borra: se marca como inactivo para conservar su historial.
function setStudentActive(id, activo) {
  const sh = libro_().getSheetByName('Estudiantes');
  const datos = sh.getDataRange().getValues();
  for (let i = 1; i < datos.length; i++) {
    if (datos[i][0] === id) {
      sh.getRange(i + 1, 5).setValue(!!activo);
      registrar_(activo ? 'reactiva_estudiante' : 'inactiva_estudiante', datos[i][1], datos[i][2]);
      return { ok: true };
    }
  }
  return { error: 'no_encontrado' };
}

function getAttendance(curso, fecha) {
  return filas_('Asistencia')
    .filter(function (f) { return f[0] === curso && String(f[1]) === fecha; })
    .map(function (f) { return { estudianteId: f[2], estado: f[3] }; });
}

// Una sola marca por estudiante y fecha: si existe, se reemplaza.
function markAttendance(curso, fecha, estudianteId, estado) {
  if (ESTADOS_ASISTENCIA.indexOf(estado) === -1) return { error: 'estado_invalido' };
  const sh = libro_().getSheetByName('Asistencia');
  const datos = sh.getDataRange().getValues();
  for (let i = 1; i < datos.length; i++) {
    if (datos[i][0] === curso && String(datos[i][1]) === fecha && datos[i][2] === estudianteId) {
      sh.getRange(i + 1, 4).setValue(estado);
      return { ok: true };
    }
  }
  sh.appendRow([curso, fecha, estudianteId, estado]);
  return { ok: true };
}

// Valor a un decimal sin aproximar (como en la versión anterior).
function saveGrade(curso, periodo, estudianteId, actividad, valor) {
  const v = Number(valor);
  if (isNaN(v) || v < 0 || v > 5) return { error: 'valor_invalido' };
  const vDecimal = Math.floor(v * 10 + 1e-7) / 10;
  const sh = libro_().getSheetByName('Notas');
  const datos = sh.getDataRange().getValues();
  for (let i = 1; i < datos.length; i++) {
    if (datos[i][0] === curso && datos[i][1] === periodo &&
        datos[i][2] === estudianteId && datos[i][3] === actividad) {
      sh.getRange(i + 1, 5).setValue(vDecimal);
      return { ok: true };
    }
  }
  sh.appendRow([curso, periodo, estudianteId, actividad, vDecimal]);
  return { ok: true };
}

// ═══ ROUTER ══════════════════════════════════════════════════

function doGet(e) {
  const p = e.parameter || {};
  if (!autenticado_(p.pwd)) return responder_({ error: 'auth' });
  try {
    if (p.action === 'getStudents')   return responder_(getStudents(p.curso));
    if (p.action === 'getAttendance') return responder_(getAttendance(p.curso, p.fecha));
    return responder_({ error: 'accion_desconocida' });
  } catch (err) {
    return responder_({ error: 'servidor', detalle: String(err) });
  }
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return responder_({ error: 'json' }); }
  if (!autenticado_(body.pwd)) return responder_({ error: 'auth' });
  try {
    switch (body.action) {
      case 'addStudent':       return responder_(addStudent(body.curso, body.nombre, body.codigo));
      case 'setStudentActive': return responder_(setStudentActive(body.id, body.activo));
      case 'markAttendance':   return responder_(markAttendance(body.curso, body.fecha, body.estudianteId, body.estado));
      case 'saveGrade':        return responder_(saveGrade(body.curso, body.periodo, body.estudianteId, body.actividad, body.valor));
      default:                 return responder_({ error: 'accion_desconocida' });
    }
  } catch (err) {
    return responder_({ error: 'servidor', detalle: String(err) });
  }
}
