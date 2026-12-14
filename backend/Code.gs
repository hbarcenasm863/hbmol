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

// Sheets convierte textos como '2027-02-10' en fechas. Siempre se compara como texto yyyy-MM-dd.
function fechaTexto_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, ZONA, 'yyyy-MM-dd');
  return String(v);
}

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

// Límite de intentos: 10 fallos en 10 min bloquean el acceso por 15 min.
// Apps Script no expone la IP, así que el límite es global para la app; con un
// solo docente es suficiente. Devuelve 'ok', 'auth' o 'demasiados_intentos'.
const MAX_FALLOS = 10;
const VENTANA_FALLOS_S = 600;
const BLOQUEO_S = 900;

function autenticado_(pwd) {
  const cache = CacheService.getScriptCache();
  if (cache.get('auth_bloqueo')) return 'demasiados_intentos';
  const clave = PropertiesService.getScriptProperties().getProperty('PASSWORD');
  if (!!clave && pwd === clave) {          // nunca se acepta una clave vacía
    cache.remove('auth_fallos');
    return 'ok';
  }
  const fallos = Number(cache.get('auth_fallos') || 0) + 1;
  if (fallos >= MAX_FALLOS) {
    cache.put('auth_bloqueo', '1', BLOQUEO_S);
    cache.remove('auth_fallos');
    return 'demasiados_intentos';
  }
  cache.put('auth_fallos', String(fallos), VENTANA_FALLOS_S);
  return 'auth';
}

// ═══ OPERACIONES ═════════════════════════════════════════════

function getStudents(curso) {
  return filas_('Estudiantes')
    .filter(function (f) { return f[1] === curso; })
    .map(function (f) { return { id: f[0], nombre: f[2], codigo: f[3], activo: f[4] !== false && f[4] !== 'NO' }; });
}

// ═══ CÓDIGOS DEL ESTUDIANTE ═════════════════════════════════
// 6 caracteres aleatorios, sin letras que se confunden (0/O, 1/I/L).
// Se generan en el servidor, son únicos en todo el libro y no cambian si el
// estudiante cambia de curso. Sirven para entrar al portal de consulta, así
// que no deben poder adivinarse: por eso no contienen el curso ni un consecutivo.
const ALFABETO_CODIGO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';  // 31 símbolos
const LONGITUD_CODIGO = 6;

function codigoAleatorio_() {
  // Utilities.getUuid() usa un generador criptográfico. Cada byte (0–255) da un
  // símbolo del alfabeto; los bytes por encima del último múltiplo del alfabeto se
  // descartan, para que todos los símbolos tengan la misma probabilidad.
  const m = ALFABETO_CODIGO.length;
  const limite = 256 - (256 % m);
  let codigo = '';
  let bytes = [];
  while (codigo.length < LONGITUD_CODIGO) {
    if (!bytes.length) {
      const hex = Utilities.getUuid().replace(/-/g, '');   // 32 hex = 16 bytes
      for (let i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.substr(i, 2), 16));
    }
    const b = bytes.shift();
    if (b < limite) codigo += ALFABETO_CODIGO.charAt(b % m);
  }
  return codigo;
}

function codigosUsados_() {
  const usados = {};
  filas_('Estudiantes').forEach(function (f) { if (f[3]) usados[String(f[3])] = true; });
  return usados;
}

function nuevoCodigoUnico_(usados) {
  for (let intento = 0; intento < 100; intento++) {
    const c = codigoAleatorio_();
    if (!usados[c]) { usados[c] = true; return c; }
  }
  throw new Error('No se pudo generar un código único');
}

// Nombre normalizado para detectar repetidos (sin tildes, mayúsculas ni espacios dobles).
function claveNombre_(nombre) {
  return String(nombre).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ').trim().toUpperCase();
}

function addStudent(curso, nombre) {
  const n = String(nombre || '').replace(/\s+/g, ' ').trim();
  if (!n) return { error: 'nombre_vacio' };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const usados = codigosUsados_();
    const codigo = nuevoCodigoUnico_(usados);
    const sh = libro_().getSheetByName('Estudiantes');
    const fila = sh.getLastRow() + 1;
    sh.getRange(fila, 4).setNumberFormat('@');      // código como texto, nunca número
    sh.getRange(fila, 1, 1, 5).setValues([[uid_(), curso, n, codigo, true]]);
    registrar_('alta_estudiante', curso, n);
    return { codigo: codigo, nombre: n };
  } finally { lock.releaseLock(); }
}

// Convierte el texto pegado (una línea por estudiante, o celdas de Excel separadas por
// tabulador) en nombres limpios, sin líneas vacías.
function nombresDeTexto_(texto) {
  return String(texto || '').split(/\r?\n/).map(function (linea) {
    const celdas = linea.split('\t').map(function (c) { return c.replace(/\s+/g, ' ').trim(); });
    return celdas.find(function (c) { return /[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(c); }) || '';
  }).filter(function (n) { return n !== ''; });
}

// Vista previa: no escribe nada. Separa lo nuevo de lo que ya existe en el curso o se repite.
function previewImport(curso, texto) {
  const nombres = nombresDeTexto_(texto);
  const existentes = {};
  getStudents(curso).forEach(function (e) { existentes[claveNombre_(e.nombre)] = e.nombre; });
  const vistos = {};
  const nuevos = [], repetidosEnLista = [], yaExisten = [];
  nombres.forEach(function (n) {
    const k = claveNombre_(n);
    if (vistos[k]) { repetidosEnLista.push(n); return; }
    vistos[k] = true;
    if (existentes[k]) { yaExisten.push(n); return; }
    nuevos.push(n);
  });
  return { nuevos: nuevos, repetidosEnLista: repetidosEnLista, yaExisten: yaExisten };
}

// Carga en bloque. Confirma con la vista previa: solo agrega los nombres nuevos.
// Devuelve el código asignado a cada estudiante, para imprimir stickers.
function importStudents(curso, nombres) {
  if (!Array.isArray(nombres) || !nombres.length) return { error: 'sin_nombres' };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const previa = previewImport(curso, nombres.join('\n'));
    const usados = codigosUsados_();
    const sh = libro_().getSheetByName('Estudiantes');
    const filasNuevas = previa.nuevos.map(function (n) {
      return [uid_(), curso, n, nuevoCodigoUnico_(usados), true];
    });
    if (filasNuevas.length) {
      const ini = sh.getLastRow() + 1;
      sh.getRange(ini, 4, filasNuevas.length, 1).setNumberFormat('@');   // códigos como texto
      sh.getRange(ini, 1, filasNuevas.length, 5).setValues(filasNuevas);
    }
    registrar_('carga_estudiantes', curso, filasNuevas.length + ' estudiantes');
    return {
      agregados: filasNuevas.length,
      omitidos: previa.repetidosEnLista.length + previa.yaExisten.length,
      estudiantes: filasNuevas.map(function (f) { return { nombre: f[2], codigo: f[3] }; })
    };
  } finally { lock.releaseLock(); }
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
    .filter(function (f) { return f[0] === curso && fechaTexto_(f[1]) === fecha; })
    .map(function (f) { return { estudianteId: f[2], estado: f[3] }; });
}

// Toda la asistencia del curso (para la tabla histórica).
function getAttendanceCurso(curso) {
  return filas_('Asistencia')
    .filter(function (f) { return f[0] === curso; })
    .map(function (f) { return { fecha: fechaTexto_(f[1]), estudianteId: f[2], estado: f[3] }; });
}

// ═══ PESOS DE EVALUACIÓN ═══════════════════════════════════
// Por curso y periodo: actividades, autoevaluación, coevaluación y final suman
// 100 junto con las actividades especiales. Las notas de estos componentes se
// guardan en la hoja Notas con nombres reservados (prefijo §) para no chocar con
// nombres que escribe el docente.
const PESO_DEFAULT = { actividades: 60, autoeval: 5, coeval: 5, final: 30 };
const CLAVE_AUTOEVAL = '§autoeval', CLAVE_COEVAL = '§coeval', CLAVE_FINAL = '§final';
const PREFIJO_ESPECIAL = '§esp:';

function getSpecials(curso, periodo) {
  return filas_('Especiales')
    .filter(function (f) { return f[0] === curso && String(f[1]) === String(periodo); })
    .map(function (f) { return { nombre: String(f[2]), peso: Number(f[3]) }; });
}

function getWeights(curso, periodo) {
  const f = filas_('Pesos').find(function (x) { return x[0] === curso && String(x[1]) === String(periodo); });
  const base = f
    ? { actividades: Number(f[2]), autoeval: Number(f[3]), coeval: Number(f[4]), final: Number(f[5]) }
    : Object.assign({}, PESO_DEFAULT);
  return Object.assign(base, { especiales: getSpecials(curso, periodo) });
}

function sumaPesos_(w) {
  const esp = w.especiales.reduce(function (s, e) { return s + e.peso; }, 0);
  return Math.round((w.actividades + w.autoeval + w.coeval + w.final + esp) * 10) / 10;
}

function guardarPesosBase_(curso, periodo, base) {
  const sh = libro_().getSheetByName('Pesos');
  const datos = sh.getDataRange().getValues();
  for (let i = 1; i < datos.length; i++) {
    if (datos[i][0] === curso && String(datos[i][1]) === String(periodo)) {
      sh.getRange(i + 1, 3, 1, 4).setValues([[base.actividades, base.autoeval, base.coeval, base.final]]);
      return;
    }
  }
  sh.appendRow([curso, periodo, base.actividades, base.autoeval, base.coeval, base.final]);
}

// Guarda los pesos base. Con las especiales existentes, el total debe quedar en 100.
function saveWeights(curso, periodo, w) {
  const base = {
    actividades: Number(w.actividades), autoeval: Number(w.autoeval),
    coeval: Number(w.coeval), final: Number(w.final)
  };
  const valores = [base.actividades, base.autoeval, base.coeval, base.final];
  if (valores.some(function (v) { return isNaN(v) || v < 0 || v > 100; })) return { error: 'peso_invalido' };
  const total = sumaPesos_(Object.assign({ especiales: getSpecials(curso, periodo) }, base));
  if (Math.abs(total - 100) > 0.05) return { error: 'suma_no_100', total: total };
  guardarPesosBase_(curso, periodo, base);
  registrar_('pesos', curso, 'periodo ' + periodo);
  return { ok: true };
}

// Agrega una actividad especial. Su peso sale primero de actividades y luego del final.
function addSpecial(curso, periodo, nombre, peso) {
  const n = String(nombre || '').replace(/\s+/g, ' ').trim();
  const p = Number(peso);
  if (!n) return { error: 'nombre_vacio' };
  if (isNaN(p) || p <= 0 || p > 100) return { error: 'peso_invalido' };
  const w = getWeights(curso, periodo);
  if (w.especiales.some(function (e) { return e.nombre.toLowerCase() === n.toLowerCase(); })) return { error: 'nombre_repetido' };
  let resto = p;
  const desdeAct = Math.min(resto, w.actividades); w.actividades = Math.round((w.actividades - desdeAct) * 10) / 10; resto -= desdeAct;
  const desdeFin = Math.min(resto, w.final);       w.final = Math.round((w.final - desdeFin) * 10) / 10;     resto -= desdeFin;
  if (resto > 0.05) return { error: 'peso_excede_total' };
  libro_().getSheetByName('Especiales').appendRow([curso, periodo, n, p]);
  guardarPesosBase_(curso, periodo, { actividades: w.actividades, autoeval: w.autoeval, coeval: w.coeval, final: w.final });
  registrar_('especial_agregada', curso, n + ' (' + p + '%)');
  return { ok: true };
}

// Quita una especial, borra sus notas y devuelve su peso a actividades.
function removeSpecial(curso, periodo, nombre) {
  const sh = libro_().getSheetByName('Especiales');
  const datos = sh.getDataRange().getValues();
  let peso = null;
  for (let i = datos.length - 1; i >= 1; i--) {
    if (datos[i][0] === curso && String(datos[i][1]) === String(periodo) && datos[i][2] === nombre) {
      peso = Number(datos[i][3]);
      sh.deleteRow(i + 1);
      break;
    }
  }
  if (peso === null) return { error: 'no_encontrado' };
  const nh = libro_().getSheetByName('Notas');
  const notas = nh.getDataRange().getValues();
  for (let i = notas.length - 1; i >= 1; i--) {
    if (notas[i][0] === curso && String(notas[i][1]) === String(periodo) && notas[i][3] === PREFIJO_ESPECIAL + nombre) {
      nh.deleteRow(i + 1);
    }
  }
  const w = getWeights(curso, periodo);
  w.actividades = Math.round((w.actividades + peso) * 10) / 10;
  guardarPesosBase_(curso, periodo, { actividades: w.actividades, autoeval: w.autoeval, coeval: w.coeval, final: w.final });
  registrar_('especial_eliminada', curso, nombre);
  return { ok: true };
}

// Notas de un curso y periodo: una fila por estudiante y actividad.
function getGrades(curso, periodo) {
  return filas_('Notas')
    .filter(function (f) { return f[0] === curso && String(f[1]) === String(periodo); })
    .map(function (f) { return { estudianteId: f[2], actividad: f[3], valor: f[4] }; });
}

// Una sola marca por estudiante y fecha: si existe, se reemplaza.
function markAttendance(curso, fecha, estudianteId, estado) {
  if (ESTADOS_ASISTENCIA.indexOf(estado) === -1) return { error: 'estado_invalido' };
  const sh = libro_().getSheetByName('Asistencia');
  const datos = sh.getDataRange().getValues();
  for (let i = 1; i < datos.length; i++) {
    if (datos[i][0] === curso && fechaTexto_(datos[i][1]) === fecha && datos[i][2] === estudianteId) {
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

// Lecturas y escrituras van por POST: la contraseña viaja en el cuerpo, no en la URL.
// doGet solo responde para comprobar que la Web App está activa.
function doGet(e) {
  return responder_({ ok: true, app: 'HBMol' });
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return responder_({ error: 'json' }); }
  const estado = autenticado_(body.pwd);
  if (estado !== 'ok') return responder_({ error: estado });
  try {
    switch (body.action) {
      case 'getStudents':      return responder_(getStudents(body.curso));
      case 'getAttendance':    return responder_(getAttendance(body.curso, body.fecha));
      case 'getAttendanceCurso': return responder_(getAttendanceCurso(body.curso));
      case 'getGrades':        return responder_(getGrades(body.curso, body.periodo));
      case 'getWeights':       return responder_(getWeights(body.curso, body.periodo));
      case 'saveWeights':      return responder_(saveWeights(body.curso, body.periodo, body.pesos || {}));
      case 'addSpecial':       return responder_(addSpecial(body.curso, body.periodo, body.nombre, body.peso));
      case 'removeSpecial':    return responder_(removeSpecial(body.curso, body.periodo, body.nombre));
      case 'addStudent':       return responder_(addStudent(body.curso, body.nombre));
      case 'previewImport':    return responder_(previewImport(body.curso, body.texto));
      case 'importStudents':   return responder_(importStudents(body.curso, body.nombres));
      case 'setStudentActive': return responder_(setStudentActive(body.id, body.activo));
      case 'markAttendance':   return responder_(markAttendance(body.curso, body.fecha, body.estudianteId, body.estado));
      case 'saveGrade':        return responder_(saveGrade(body.curso, body.periodo, body.estudianteId, body.actividad, body.valor));
      default:                 return responder_({ error: 'accion_desconocida' });
    }
  } catch (err) {
    return responder_({ error: 'servidor', detalle: String(err) });
  }
}
