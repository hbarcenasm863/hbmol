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
  Categorias:   ['Curso', 'Periodo', 'Nombre', 'Peso'],
  Actividades:  ['Curso', 'Periodo', 'Categoria', 'Actividad'],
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
  asegurarHojas_(_libro);  // añade hojas nuevas (p. ej. Categorias) a libros de años anteriores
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

// ═══ CATEGORÍAS Y ACTIVIDADES ═════════════════════════════
// Como en planificadoruniversaldocente: cada periodo tiene categorías con un
// porcentaje (suman 100). Cada categoría agrupa actividades y cada actividad
// recibe una nota por estudiante. La nota de una categoría es el promedio simple
// de sus notas; la del periodo es el promedio de las categorías ponderado por su
// porcentaje, sin contar las categorías que aún no tienen notas (eso se calcula
// en la interfaz).

function limpiarTexto_(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
}

function getCategorias(curso, periodo) {
  const cats = filas_('Categorias')
    .filter(function (f) { return f[0] === curso && String(f[1]) === String(periodo); })
    .map(function (f) { return { nombre: String(f[2]), peso: Number(f[3]), actividades: [] }; });
  const porNombre = {};
  cats.forEach(function (c) { porNombre[c.nombre] = c; });
  filas_('Actividades')
    .filter(function (f) { return f[0] === curso && String(f[1]) === String(periodo); })
    .forEach(function (f) {
      const c = porNombre[String(f[2])];
      if (c) c.actividades.push(String(f[3]));
    });
  return cats;
}

// Valida y reemplaza todas las categorías de un periodo. Si una actividad deja de
// existir, se borran sus notas (como en planificadoruniversaldocente al borrar).
function saveCategorias(curso, periodo, cats) {
  if (!Array.isArray(cats)) return { error: 'categorias_invalidas' };
  const nombresCat = {}, nombresAct = {};
  const limpias = [];
  let total = 0;
  for (let i = 0; i < cats.length; i++) {
    const c = cats[i] || {};
    const nombre = limpiarTexto_(c.nombre);
    const peso = Number(c.peso);
    if (!nombre) return { error: 'nombre_vacio' };
    if (isNaN(peso) || peso < 0 || peso > 100) return { error: 'peso_invalido' };
    const kc = nombre.toLowerCase();
    if (nombresCat[kc]) return { error: 'categoria_repetida' };
    nombresCat[kc] = true;
    const acts = [];
    const lista = Array.isArray(c.actividades) ? c.actividades : [];
    for (let j = 0; j < lista.length; j++) {
      const a = limpiarTexto_(lista[j]);
      if (!a) continue;
      const ka = a.toLowerCase();
      if (nombresAct[ka]) return { error: 'actividad_repetida' };
      nombresAct[ka] = true;
      acts.push(a);
    }
    total += peso;
    limpias.push({ nombre: nombre, peso: peso, actividades: acts });
  }
  if (Math.abs(total - 100) > 0.05) return { error: 'suma_no_100', total: Math.round(total * 10) / 10 };

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const anteriores = getCategorias(curso, periodo).reduce(function (acc, c) { return acc.concat(c.actividades); }, []);
    const nuevas = {};
    Object.keys(nombresAct).forEach(function (k) { nuevas[k] = true; });
    const quitadas = {};
    anteriores.forEach(function (a) { if (!nuevas[a.toLowerCase()]) quitadas[a] = true; });

    borrarFilasPeriodo_('Categorias', curso, periodo);
    borrarFilasPeriodo_('Actividades', curso, periodo);
    const hc = libro_().getSheetByName('Categorias');
    const ha = libro_().getSheetByName('Actividades');
    limpias.forEach(function (c) {
      hc.appendRow([curso, periodo, c.nombre, c.peso]);
      c.actividades.forEach(function (a) { ha.appendRow([curso, periodo, c.nombre, a]); });
    });

    let borradas = 0;
    const hn = libro_().getSheetByName('Notas');
    const notas = hn.getDataRange().getValues();
    for (let i = notas.length - 1; i >= 1; i--) {
      if (notas[i][0] === curso && String(notas[i][1]) === String(periodo) && quitadas[String(notas[i][3])]) {
        hn.deleteRow(i + 1);
        borradas++;
      }
    }
    registrar_('categorias_guardadas', curso, 'periodo ' + periodo + ' · notas borradas: ' + borradas);
    return { ok: true, notasBorradas: borradas };
  } finally {
    lock.releaseLock();
  }
}

// Borra las filas de un curso y periodo en una hoja (de abajo hacia arriba).
function borrarFilasPeriodo_(hoja, curso, periodo) {
  const sh = libro_().getSheetByName(hoja);
  const datos = sh.getDataRange().getValues();
  for (let i = datos.length - 1; i >= 1; i--) {
    if (datos[i][0] === curso && String(datos[i][1]) === String(periodo)) sh.deleteRow(i + 1);
  }
}

function existeActividad_(curso, periodo, actividad) {
  return filas_('Actividades').some(function (f) {
    return f[0] === curso && String(f[1]) === String(periodo) && String(f[3]) === actividad;
  });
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
  if (!existeActividad_(curso, periodo, String(actividad))) return { error: 'actividad_no_existe' };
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
      case 'getCategorias':    return responder_(getCategorias(body.curso, body.periodo));
      case 'saveCategorias':   return responder_(saveCategorias(body.curso, body.periodo, body.categorias));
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
