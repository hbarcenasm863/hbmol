// ═══════════════════════════════════════════════════════════
// HBMol — backend unificado (Google Apps Script)
//
// Un solo proyecto, un solo router y un libro de Google Sheets por año escolar.
//
// Modelo:
//   · Estudiantes pertenecen a un CURSO (p. ej. 1004). Lista única, ID único.
//   · Un GRUPO es un curso dictado en una asignatura (p. ej. 1004 · Química).
//     La asistencia, las categorías y las notas pertenecen al GRUPO, así que
//     en un mismo curso cada asignatura tiene sus propias marcas y notas.
//     En las hojas, la columna «Curso» guarda el ID del grupo.
//
// Despliegue: Implementar → Aplicación web → Ejecutar como: yo,
// Acceso: cualquiera con el enlace. Tras cada cambio, publicar una NUEVA VERSIÓN.
//
// Propiedades del script (Configuración del proyecto → Propiedades del script):
//   PASSWORD     contraseña del docente (obligatoria; sin ella todo responde 'auth')
//   PLANTILLA    ID de un libro VACÍO (sirve de base para cada año)
//   LIBRO_<año>  ID del libro de cada año (lo crea el script al primer uso del año)
//   ESQUEMA_<año> versión de hojas ya aplicada a ese libro (automática)
// ═══════════════════════════════════════════════════════════

const ZONA = 'America/Bogota';
const PREFIJO_LIBRO = 'LIBRO_';
const PREFIJO_ESQUEMA = 'ESQUEMA_';
const VERSION_ESQUEMA = '5';   // súbelo si cambian las hojas o sus encabezados

const HOJAS = {
  Grupos:       ['ID', 'Curso', 'Asignatura', 'Color', 'Activo'],
  Estudiantes:  ['ID', 'Curso', 'Nombre', 'Código', 'Activo'],
  Asistencia:   ['Curso', 'Fecha', 'EstudianteID', 'Estado'],          // Curso = ID del grupo
  Notas:        ['Curso', 'Periodo', 'EstudianteID', 'Actividad', 'Valor'],
  Categorias:   ['Curso', 'Periodo', 'Nombre', 'Peso'],
  Actividades:  ['Curso', 'Periodo', 'Categoria', 'Actividad'],
  Periodos:     ['Periodo', 'Nombre', 'Desde', 'Hasta'],                 // del año: cantidad y fechas
  Matriculas:   ['EstudianteID', 'CursoAnterior', 'CursoNuevo', 'Fecha', 'Detalle'],  // cambios de curso
  Cierres:      ['Curso', 'Periodo', 'Fecha'],
  Config:       ['Clave', 'Valor'],                                    // datos para informes (colegio, docente…)                          // periodos cerrados por grupo (no se editan)
  Log:          ['Fecha', 'Acción', 'Curso', 'Detalle']
};
// Los mismos de GestiónQM: presente, ausente, retardo (tardanza), justificada, evasión
const ESTADOS_ASISTENCIA = ['P', 'A', 'T', 'J', 'E'];

// ═══ LIBRO DEL AÑO ═══════════════════════════════════════════

function anioActual_() {
  return Utilities.formatDate(new Date(), ZONA, 'yyyy');
}

var _libro = null;

function libro_() {
  if (_libro) return _libro;
  const props = PropertiesService.getScriptProperties();
  const anio = anioActual_();
  let id = props.getProperty(PREFIJO_LIBRO + anio);
  if (!id) {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      id = props.getProperty(PREFIJO_LIBRO + anio);
      if (!id) id = crearLibroAnio_(anio);
    } finally { lock.releaseLock(); }
  }
  _libro = SpreadsheetApp.openById(id);
  // Revisar hojas solo cuando cambia el esquema (evita varias llamadas lentas por petición).
  if (props.getProperty(PREFIJO_ESQUEMA + anio) !== VERSION_ESQUEMA) {
    asegurarHojas_(_libro);
    props.setProperty(PREFIJO_ESQUEMA + anio, VERSION_ESQUEMA);
  }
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
  props.setProperty(PREFIJO_ESQUEMA + anio, VERSION_ESQUEMA);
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

// Sheets también convierte '1004' o '12345678' en números. Todas las comparaciones
// de IDs, cursos, periodos y actividades se hacen como texto.
function same_(a, b) {
  return String(a) === String(b);
}

function filas_(hoja) {
  const sh = libro_().getSheetByName(hoja);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HOJAS[hoja].length).getValues();
}

function registrar_(accion, curso, detalle) {
  libro_().getSheetByName('Log').appendRow([new Date(), accion, curso || '', detalle || '']);
}

// ID con una letra al inicio: nunca se guarda como número en Sheets.
function uid_() {
  return 'u' + Utilities.getUuid().replace(/-/g, '').slice(0, 9);
}

function limpiarTexto_(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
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

// ═══ GRUPOS (curso + asignatura) ═════════════════════════════

// Si aún no hay grupos guardados, se devuelve un grupo por cada curso que tenga
// estudiantes, con el curso como ID. Así los datos anteriores siguen vinculados.
function getGrupos() {
  const filas = filas_('Grupos').filter(function (f) { return f[0] !== '' && f[0] != null; });
  if (!filas.length) {
    const cursos = {};
    filas_('Estudiantes').forEach(function (f) { if (f[1] !== '') cursos[String(f[1])] = true; });
    return Object.keys(cursos).sort().map(function (c) {
      return { id: c, curso: c, asignatura: '', color: '', activo: true };
    });
  }
  return filas.map(function (f) {
    return {
      id: String(f[0]), curso: String(f[1]), asignatura: String(f[2] || ''),
      color: String(f[3] || ''), activo: f[4] !== false && f[4] !== 'NO'
    };
  });
}

// Reemplaza la lista de grupos. Los grupos quitados no borran sus datos: solo se
// ocultan (Activo = no). Un mismo curso no puede repetir la misma asignatura.
function saveGrupos(lista) {
  if (!Array.isArray(lista)) return { error: 'grupos_invalidos' };
  const ids = {}, pares = {}, filas = [];
  for (let i = 0; i < lista.length; i++) {
    const g = lista[i] || {};
    const curso = limpiarTexto_(g.curso);
    const asignatura = limpiarTexto_(g.asignatura);
    if (!curso) return { error: 'curso_vacio' };
    const par = (curso + '|' + asignatura).toLowerCase();
    if (pares[par]) return { error: 'grupo_repetido' };
    pares[par] = true;
    let id = limpiarTexto_(g.id) || uid_();
    if (ids[id]) return { error: 'grupo_repetido' };
    ids[id] = true;
    filas.push([id, curso, asignatura, limpiarTexto_(g.color), g.activo !== false]);
  }
  // Un curso con dos o más asignaturas: cada grupo debe decir cuál es, para diferenciarlos.
  const porCurso = {};
  filas.forEach(function (f) { (porCurso[f[1].toLowerCase()] = porCurso[f[1].toLowerCase()] || []).push(f); });
  for (const c in porCurso) {
    if (porCurso[c].length > 1 && porCurso[c].some(function (f) { return !f[2]; })) {
      return { error: 'asignatura_requerida', curso: porCurso[c][0][1] };
    }
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = libro_().getSheetByName('Grupos');
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 5).clearContent();
    if (filas.length) {
      sh.getRange(2, 1, filas.length, 1).setNumberFormat('@');   // IDs como texto
      sh.getRange(2, 1, filas.length, 5).setValues(filas);
    }
    registrar_('grupos_guardados', '', filas.length + ' grupos');
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// ═══ OPERACIONES: ESTUDIANTES ═══════════════════════════════

function getStudents(curso) {
  return filas_('Estudiantes')
    .filter(function (f) { return same_(f[1], curso); })
    .map(function (f) { return { id: String(f[0]), nombre: f[2], codigo: String(f[3]), activo: f[4] !== false && f[4] !== 'NO' }; });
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
  const n = limpiarTexto_(nombre);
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
    if (same_(datos[i][0], id)) {
      sh.getRange(i + 1, 5).setValue(!!activo);
      registrar_(activo ? 'reactiva_estudiante' : 'inactiva_estudiante', String(datos[i][1]), datos[i][2]);
      return { ok: true };
    }
  }
  return { error: 'no_encontrado' };
}

// ═══ OPERACIONES: ASISTENCIA (por grupo) ════════════════════

function getAttendance(grupo, fecha) {
  return filas_('Asistencia')
    .filter(function (f) { return same_(f[0], grupo) && fechaTexto_(f[1]) === fecha; })
    .map(function (f) { return { estudianteId: String(f[2]), estado: f[3] }; });
}

// Toda la asistencia del grupo (para la tabla histórica).
function getAttendanceCurso(grupo) {
  return filas_('Asistencia')
    .filter(function (f) { return same_(f[0], grupo); })
    .map(function (f) { return { fecha: fechaTexto_(f[1]), estudianteId: String(f[2]), estado: f[3] }; });
}

// Una sola marca por grupo, estudiante y fecha: si existe, se reemplaza.
function markAttendance(grupo, fecha, estudianteId, estado) {
  if (ESTADOS_ASISTENCIA.indexOf(estado) === -1) return { error: 'estado_invalido' };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = libro_().getSheetByName('Asistencia');
    const datos = sh.getDataRange().getValues();
    for (let i = 1; i < datos.length; i++) {
      if (same_(datos[i][0], grupo) && fechaTexto_(datos[i][1]) === fecha && same_(datos[i][2], estudianteId)) {
        sh.getRange(i + 1, 4).setValue(estado);
        return { ok: true };
      }
    }
    sh.appendRow([grupo, fecha, estudianteId, estado]);
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// ═══ CATEGORÍAS Y ACTIVIDADES (por grupo y periodo) ═════════
// Como en planificadoruniversaldocente: cada periodo tiene categorías con un
// porcentaje (suman 100). Cada categoría agrupa actividades y cada actividad
// recibe una nota por estudiante. La nota de una categoría es el promedio simple
// de sus notas; la del periodo es el promedio de las categorías ponderado por su
// porcentaje, sin contar las categorías que aún no tienen notas (eso se calcula
// en la interfaz).

function getCategorias(grupo, periodo) {
  const cats = filas_('Categorias')
    .filter(function (f) { return same_(f[0], grupo) && same_(f[1], periodo); })
    .map(function (f) { return { nombre: String(f[2]), peso: Number(f[3]), actividades: [] }; });
  const porNombre = {};
  cats.forEach(function (c) { porNombre[c.nombre] = c; });
  filas_('Actividades')
    .filter(function (f) { return same_(f[0], grupo) && same_(f[1], periodo); })
    .forEach(function (f) {
      const c = porNombre[String(f[2])];
      if (c) c.actividades.push(String(f[3]));
    });
  return cats;
}

// Valida y reemplaza todas las categorías de un periodo. Si una actividad deja de
// existir, se borran sus notas (como en planificadoruniversaldocente al borrar).
function saveCategorias(grupo, periodo, cats) {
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
  if (periodoCerrado_(grupo, periodo)) return { error: 'periodo_cerrado' };

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const anteriores = getCategorias(grupo, periodo).reduce(function (acc, c) { return acc.concat(c.actividades); }, []);
    const quitadas = {};
    anteriores.forEach(function (a) { if (!nombresAct[a.toLowerCase()]) quitadas[a] = true; });

    borrarFilasPeriodo_('Categorias', grupo, periodo);
    borrarFilasPeriodo_('Actividades', grupo, periodo);
    const hc = libro_().getSheetByName('Categorias');
    const ha = libro_().getSheetByName('Actividades');
    limpias.forEach(function (c) {
      hc.appendRow([grupo, periodo, c.nombre, c.peso]);
      c.actividades.forEach(function (a) { ha.appendRow([grupo, periodo, c.nombre, a]); });
    });

    let borradas = 0;
    const hn = libro_().getSheetByName('Notas');
    const notas = hn.getDataRange().getValues();
    for (let i = notas.length - 1; i >= 1; i--) {
      if (same_(notas[i][0], grupo) && same_(notas[i][1], periodo) && quitadas[String(notas[i][3])]) {
        hn.deleteRow(i + 1);
        borradas++;
      }
    }
    registrar_('categorias_guardadas', grupo, 'periodo ' + periodo + ' · notas borradas: ' + borradas);
    return { ok: true, notasBorradas: borradas };
  } finally {
    lock.releaseLock();
  }
}

// Borra las filas de un grupo y periodo en una hoja (de abajo hacia arriba).
function borrarFilasPeriodo_(hoja, grupo, periodo) {
  const sh = libro_().getSheetByName(hoja);
  const datos = sh.getDataRange().getValues();
  for (let i = datos.length - 1; i >= 1; i--) {
    if (same_(datos[i][0], grupo) && same_(datos[i][1], periodo)) sh.deleteRow(i + 1);
  }
}

function existeActividad_(grupo, periodo, actividad) {
  return filas_('Actividades').some(function (f) {
    return same_(f[0], grupo) && same_(f[1], periodo) && same_(f[3], actividad);
  });
}

// Notas de un grupo y periodo: una fila por estudiante y actividad.
function getGrades(grupo, periodo) {
  return filas_('Notas')
    .filter(function (f) { return same_(f[0], grupo) && same_(f[1], periodo); })
    .map(function (f) { return { estudianteId: String(f[2]), actividad: String(f[3]), valor: valorNota_(f[4]) }; });
}

function valorNota_(v) { return String(v).trim().toUpperCase() === 'NE' ? 'NE' : Number(v); }
function numNota_(v) { return v === 'NE' ? 0 : v; }

// ═══ CIERRE DE PERIODOS (por grupo) ═══════════════════════════
// Un periodo cerrado no acepta notas ni cambios de categorías, para no editar
// por error notas ya entregadas (como el candado de GestiónQM).
function periodoCerrado_(grupo, periodo) {
  return filas_('Cierres').some(function (f) { return same_(f[0], grupo) && same_(f[1], periodo); });
}
function getCierres(grupo) {
  return filas_('Cierres').filter(function (f) { return same_(f[0], grupo); }).map(function (f) { return String(f[1]); });
}
function setCierre(grupo, periodo, cerrado) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = libro_().getSheetByName('Cierres');
    const datos = sh.getDataRange().getValues();
    for (let i = datos.length - 1; i >= 1; i--) {
      if (same_(datos[i][0], grupo) && same_(datos[i][1], periodo)) sh.deleteRow(i + 1);
    }
    if (cerrado) sh.appendRow([grupo, String(periodo), Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd')]);
    registrar_(cerrado ? 'cierra_periodo' : 'abre_periodo', grupo, 'periodo ' + periodo);
    return { ok: true, cerrados: getCierres(grupo) };
  } finally { lock.releaseLock(); }
}

// ═══ CÁLCULO DE NOTAS (una sola regla para app, portal e informes) ═══
// Por periodo: cada categoría promedia sus actividades con nota (NE cuenta 0);
// la definitiva pondera las categorías con notas por su porcentaje. Los
// intermedios no se redondean; el resultado se trunca a un decimal.
// La nota que cuenta es la de nivelación, si existe. Parágrafo 1 del Art. 28.5:
// un periodo en Bajo (< 3.0) seguido de uno en Alto o Superior (>= 4.0) queda
// en 3.0. El acumulado promedia los periodos con nota (igual peso) y se trunca.
function resumenGrupo_(grupoId, periodos, soloEstudiante) {
  const cats = filas_('Categorias').filter(function (f) { return same_(f[0], grupoId); });
  const acts = filas_('Actividades').filter(function (f) { return same_(f[0], grupoId); });
  const notas = filas_('Notas').filter(function (f) { return same_(f[0], grupoId) && (!soloEstudiante || same_(f[2], soloEstudiante)); });
  const porEst = {};
  notas.forEach(function (f) {
    const id = String(f[2]), p = String(f[1]);
    ((porEst[id] = porEst[id] || {})[p] = porEst[id][p] || {})[String(f[3])] = valorNota_(f[4]);
  });
  if (soloEstudiante && !porEst[soloEstudiante]) porEst[soloEstudiante] = {};   // sin notas: igual se muestra la estructura
  const estructura = {};
  periodos.forEach(function (per) {
    estructura[per.periodo] = cats.filter(function (f) { return same_(f[1], per.periodo); }).map(function (f) {
      return { nombre: String(f[2]), peso: Number(f[3]),
        actividades: acts.filter(function (a) { return same_(a[1], per.periodo) && same_(a[2], f[2]); }).map(function (a) { return String(a[3]); }) };
    });
  });
  const res = {};
  Object.keys(porEst).forEach(function (id) {
    const filasP = periodos.map(function (per) {
      const valor = porEst[id][per.periodo] || {};
      let suma = 0, peso = 0;
      const categorias = estructura[per.periodo].map(function (c) {
        const actividades = c.actividades.map(function (a) { return { nombre: a, nota: a in valor ? valor[a] : null }; });
        const vals = actividades.filter(function (a) { return a.nota !== null; }).map(function (a) { return numNota_(a.nota); });
        const prom = vals.length ? vals.reduce(function (x, y) { return x + y; }, 0) / vals.length : null;
        if (prom !== null) { suma += prom * c.peso; peso += c.peso; }
        return { nombre: c.nombre, peso: c.peso, promedio: prom === null ? null : unDecimal_(prom), actividades: actividades };
      });
      const calc = peso > 0 ? unDecimal_(suma / peso) : null;
      const niv = NIVELACION in valor && valor[NIVELACION] !== 'NE' ? valor[NIVELACION] : null;
      return { periodo: per.periodo, categorias: categorias, calculada: calc, nivelacion: niv,
               efectiva: niv !== null ? niv : calc, ajustada: false, original: null };
    });
    for (let i = 0; i < filasP.length - 1; i++) {
      const v = filasP[i].efectiva, sig = filasP[i + 1].efectiva;
      if (v !== null && v < 3.0 && sig !== null && sig >= 4.0) { filasP[i].original = v; filasP[i].efectiva = 3.0; filasP[i].ajustada = true; }
    }
    const con = filasP.filter(function (x) { return x.efectiva !== null; }).map(function (x) { return x.efectiva; });
    res[id] = { periodos: filasP, acumulado: con.length ? unDecimal_(con.reduce(function (x, y) { return x + y; }, 0) / con.length) : null };
  });
  return res;
}

function periodosAnio_() {
  const p = leerPeriodos_(libro_());
  return p.length ? p : ['1', '2', '3'].map(function (n) { return { periodo: n, nombre: 'Periodo ' + n, desde: '', hasta: '' }; });
}

// Acumulado del grupo para la vista de Notas: por estudiante, cada periodo
// (calculada, nivelación, la que cuenta y si subió por el Art. 28.5) y el acumulado.
function getAcumulado(grupoId) {
  const periodos = periodosAnio_();
  const r = resumenGrupo_(grupoId, periodos, null);
  return {
    periodos: periodos,
    estudiantes: Object.keys(r).map(function (id) {
      return { estudianteId: id, acumulado: r[id].acumulado,
        periodos: r[id].periodos.map(function (p) { return { periodo: p.periodo, calculada: p.calculada, nivelacion: p.nivelacion, efectiva: p.efectiva, ajustada: p.ajustada, original: p.original }; }) };
    })
  };
}

// Nota especial de nivelación del periodo: se guarda como una actividad interna.
// Si existe, reemplaza la definitiva calculada del periodo (como en GestiónQM).
const NIVELACION = '§nivelacion';

// Valor a un decimal sin aproximar (como en la versión anterior). 'NE' (no
// entregó) se guarda tal cual y cuenta como 0 en los promedios. Un valor vacío
// borra la nota.
function saveGrade(grupo, periodo, estudianteId, actividad, valor) {
  const esNiv = actividad === NIVELACION;
  const texto = String(valor == null ? '' : valor).trim().toUpperCase();
  let vDecimal;
  if (texto === '') vDecimal = '';
  else if (texto === 'NE' && !esNiv) vDecimal = 'NE';
  else {
    const v = Number(texto.replace(',', '.'));
    if (isNaN(v) || v < 0 || v > 5) return { error: 'valor_invalido' };
    vDecimal = Math.floor(v * 10 + 1e-7) / 10;
  }
  if (!esNiv && !existeActividad_(grupo, periodo, actividad)) return { error: 'actividad_no_existe' };
  if (periodoCerrado_(grupo, periodo)) return { error: 'periodo_cerrado' };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = libro_().getSheetByName('Notas');
    const datos = sh.getDataRange().getValues();
    for (let i = 1; i < datos.length; i++) {
      if (same_(datos[i][0], grupo) && same_(datos[i][1], periodo) &&
          same_(datos[i][2], estudianteId) && same_(datos[i][3], actividad)) {
        if (vDecimal === '') sh.deleteRow(i + 1); else sh.getRange(i + 1, 5).setValue(vDecimal);
        return { ok: true };
      }
    }
    if (vDecimal !== '') sh.appendRow([grupo, periodo, estudianteId, actividad, vDecimal]);
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// ═══ PERIODOS DEL AÑO ════════════════════════════════════════
// Cada año el docente propone cuántos periodos tiene y sus fechas. Si el libro
// del año aún no los tiene, se proponen los del año anterior corridos un año
// (o tres periodos sin fechas). La propuesta no se guarda hasta confirmarla.
const ISO_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PERIODOS = 6;

function leerPeriodos_(ss) {
  const sh = ss.getSheetByName('Periodos');
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues()
    .filter(function (f) { return f[0] !== '' && f[0] != null; })
    .map(function (f) {
      return { periodo: String(f[0]), nombre: String(f[1] || ('Periodo ' + f[0])), desde: fechaTexto_(f[2]), hasta: fechaTexto_(f[3]) };
    })
    .sort(function (a, b) { return Number(a.periodo) - Number(b.periodo); });
}

function correrUnAnio_(iso) {
  if (!ISO_FECHA.test(iso)) return '';
  const a = Number(iso.slice(0, 4)) + 1;
  let md = iso.slice(5);
  if (md === '02-29') md = '02-28';
  return a + '-' + md;
}

// Rango con el que se cuenta la asistencia de cada periodo, aunque falten fechas:
// · inicio: la fecha «desde», o el día siguiente al fin del periodo anterior
//   (el primer periodo empieza el 1 de enero);
// · fin: la fecha «hasta», o el día anterior al inicio del siguiente.
// El primer periodo sin fin es el periodo «en curso» y cuenta hasta hoy.
// Los periodos posteriores todavía no tienen rango.
function sumarDias_(iso, n) {
  const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function hoyISO_() { return Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd'); }
function periodosEfectivos_(periodos) {
  const res = [];
  let finAnterior = null, hayEnCurso = false;
  periodos.forEach(function (p, k) {
    let inicio = p.desde || (finAnterior ? sumarDias_(finAnterior, 1) : (k === 0 ? anioActual_() + '-01-01' : ''));
    const sig = periodos[k + 1];
    let fin = p.hasta || (sig && sig.desde ? sumarDias_(sig.desde, -1) : '');
    let enCurso = false;
    if (inicio && !fin && !hayEnCurso) { fin = '9999-12-31'; enCurso = true; hayEnCurso = true; }
    if (!fin) inicio = '';          // sin fin y no es el periodo en curso: todavía sin rango
    if (!inicio) fin = '';
    res.push({ periodo: p.periodo, nombre: p.nombre, desde: p.desde, hasta: p.hasta, inicio: inicio, fin: fin, enCurso: enCurso });
    finAnterior = enCurso ? null : (fin || null);
  });
  return res;
}

// «Fin de periodo»: marca hoy como último día del periodo. Si no tenía inicio,
// se completa con el calculado; el periodo siguiente empieza mañana si no tenía fecha.
function finPeriodo(periodo) {
  let lista = leerPeriodos_(libro_());
  if (!lista.length) lista = periodosAnio_();
  const k = lista.findIndex(function (p) { return same_(p.periodo, periodo); });
  if (k < 0) return { error: 'periodo_no_existe' };
  const hoy = hoyISO_();
  const ef = periodosEfectivos_(lista)[k];
  const p = lista[k];
  if (!p.desde && ef.inicio) p.desde = ef.inicio;
  if (p.desde && p.desde > hoy) return { error: 'periodo_no_ha_empezado' };
  p.hasta = hoy;
  for (let j = k + 1; j < lista.length; j++) if (lista[j].hasta && lista[j].hasta <= hoy) return { error: 'periodos_cruzados', periodo: j + 1 };
  if (lista[k + 1] && !lista[k + 1].desde) lista[k + 1].desde = sumarDias_(hoy, 1);
  const r = savePeriodos(lista);
  if (r.ok) registrar_('fin_periodo', '', 'periodo ' + periodo + ' hasta ' + hoy);
  return r;
}

function getPeriodos() {
  const actuales = leerPeriodos_(libro_());
  if (actuales.length) return { periodos: actuales, propuesta: false, efectivos: periodosEfectivos_(actuales) };
  const anterior = String(Number(anioActual_()) - 1);
  const idAnterior = PropertiesService.getScriptProperties().getProperty(PREFIJO_LIBRO + anterior);
  if (idAnterior) {
    const previos = leerPeriodos_(SpreadsheetApp.openById(idAnterior));
    if (previos.length) {
      return {
        propuesta: true, desdeAnio: anterior,
        periodos: previos.map(function (p) { return { periodo: p.periodo, nombre: p.nombre, desde: correrUnAnio_(p.desde), hasta: correrUnAnio_(p.hasta) }; })
      };
    }
  }
  return { propuesta: true, periodos: ['1', '2', '3'].map(function (n) { return { periodo: n, nombre: 'Periodo ' + n, desde: '', hasta: '' }; }) };
}

// Guarda los periodos del año: entre 1 y 6. Las fechas son opcionales: si
// faltan, se usa el botón «Fin de periodo» (finPeriodo). Las que estén deben ir
// en orden y sin cruzarse. No deja quitar un periodo que ya tenga notas.
function savePeriodos(lista) {
  if (!Array.isArray(lista) || !lista.length || lista.length > MAX_PERIODOS) return { error: 'periodos_cantidad' };
  const filas = [];
  let ultima = '';            // última fecha escrita (para revisar el orden)
  for (let i = 0; i < lista.length; i++) {
    const p = lista[i] || {};
    const desde = String(p.desde || ''), hasta = String(p.hasta || '');
    if ((desde && !ISO_FECHA.test(desde)) || (hasta && !ISO_FECHA.test(hasta))) return { error: 'periodo_fecha_invalida', periodo: i + 1 };
    if (desde && hasta && desde > hasta) return { error: 'periodo_fechas_invertidas', periodo: i + 1 };
    if (desde && ultima && desde <= ultima) return { error: 'periodos_cruzados', periodo: i + 1 };
    if (hasta && ultima && hasta <= ultima && !desde) return { error: 'periodos_cruzados', periodo: i + 1 };
    if (hasta) ultima = hasta; else if (desde) ultima = desde;
    filas.push([String(i + 1), limpiarTexto_(p.nombre) || ('Periodo ' + (i + 1)), desde, hasta]);
  }
  const conNotas = {};
  filas_('Notas').forEach(function (f) { if (Number(f[1]) > filas.length) conNotas[String(f[1])] = true; });
  if (Object.keys(conNotas).length) return { error: 'periodo_con_notas', periodos: Object.keys(conNotas).sort() };

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = libro_().getSheetByName('Periodos');
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 4).clearContent();
    sh.getRange(2, 1, filas.length, 4).setNumberFormat('@');   // fechas como texto yyyy-MM-dd
    sh.getRange(2, 1, filas.length, 4).setValues(filas);
    registrar_('periodos_guardados', '', filas.length + ' periodos');
    return { ok: true, periodos: leerPeriodos_(libro_()) };
  } finally { lock.releaseLock(); }
}

// ═══ CAMBIO DE CURSO ═════════════════════════════════════════
// El docente revisa nota por nota qué pasa al curso nuevo (a qué actividad del
// mismo periodo) y qué se queda en el curso anterior. La asistencia se queda
// siempre en el curso donde se tomó. Cada cambio queda en la hoja Matriculas.

function claveAsignatura_(a) { return claveNombre_(a || ''); }

function filaEstudiante_(id) {
  const datos = libro_().getSheetByName('Estudiantes').getDataRange().getValues();
  for (let i = 1; i < datos.length; i++) if (same_(datos[i][0], id)) return { i: i, f: datos[i] };
  return null;
}

// Empareja cada grupo del curso de origen con el grupo de la misma asignatura en
// el curso de destino. Si cada curso tiene un solo grupo, se emparejan entre sí.
function emparejarGrupos_(origen, destino) {
  return origen.map(function (g) {
    let d = destino.find(function (x) { return claveAsignatura_(x.asignatura) === claveAsignatura_(g.asignatura); }) || null;
    if (!d && origen.length === 1 && destino.length === 1) d = destino[0];
    return { origen: g, destino: d };
  });
}

function nombreGrupo_(g) { return g.asignatura ? g.curso + ' · ' + g.asignatura : g.curso; }

function previewTransfer(estudianteId, cursoDestino) {
  const est = filaEstudiante_(estudianteId);
  if (!est) return { error: 'no_encontrado' };
  const cursoOrigen = String(est.f[1]);
  cursoDestino = limpiarTexto_(cursoDestino);
  if (!cursoDestino) return { error: 'curso_vacio' };
  if (same_(cursoOrigen, cursoDestino)) return { error: 'mismo_curso' };
  const grupos = getGrupos();
  const gOrigen = grupos.filter(function (g) { return same_(g.curso, cursoOrigen); });
  const gDestino = grupos.filter(function (g) { return same_(g.curso, cursoDestino) && g.activo; });
  if (!gDestino.length) return { error: 'curso_destino_sin_grupos' };

  const notas = filas_('Notas');
  const actividades = filas_('Actividades');
  const pares = emparejarGrupos_(gOrigen, gDestino);
  const asignaturas = pares.map(function (par) {
    const go = par.origen, gd = par.destino;
    const catDe = {};
    actividades.forEach(function (f) { if (same_(f[0], go.id)) catDe[f[1] + '|' + f[3]] = String(f[2]); });
    const propias = notas
      .filter(function (f) { return same_(f[0], go.id) && same_(f[2], estudianteId); })
      .map(function (f) { return { periodo: String(f[1]), actividad: String(f[3]), categoria: catDe[f[1] + '|' + f[3]] || '', valor: Number(f[4]) }; })
      .sort(function (a, b) { return Number(a.periodo) - Number(b.periodo) || a.actividad.localeCompare(b.actividad); });
    const destinoPorPeriodo = {};
    if (gd) {
      const valorDestino = {};
      notas.forEach(function (f) { if (same_(f[0], gd.id) && same_(f[2], estudianteId)) valorDestino[f[1] + '|' + f[3]] = Number(f[4]); });
      actividades.filter(function (f) { return same_(f[0], gd.id); }).forEach(function (f) {
        const k = String(f[1]);
        (destinoPorPeriodo[k] = destinoPorPeriodo[k] || []).push({
          actividad: String(f[3]), categoria: String(f[2]),
          valorActual: (f[1] + '|' + f[3]) in valorDestino ? valorDestino[f[1] + '|' + f[3]] : null
        });
      });
    }
    return {
      grupoOrigen: { id: go.id, nombre: nombreGrupo_(go), asignatura: go.asignatura },
      grupoDestino: gd ? { id: gd.id, nombre: nombreGrupo_(gd), asignatura: gd.asignatura } : null,
      notas: propias, destino: destinoPorPeriodo
    };
  });
  return {
    estudiante: { id: String(est.f[0]), nombre: String(est.f[2]), curso: cursoOrigen },
    cursoDestino: cursoDestino, asignaturas: asignaturas
  };
}

// movimientos: [{ grupoOrigen, periodo, actividad, grupoDestino, actividadDestino }]
// Las notas que no aparecen en movimientos se quedan en el curso anterior.
function transferStudent(estudianteId, cursoDestino, fecha, movimientos) {
  if (!ISO_FECHA.test(String(fecha || ''))) return { error: 'fecha_invalida' };
  if (!Array.isArray(movimientos)) movimientos = [];
  const previa = previewTransfer(estudianteId, cursoDestino);
  if (previa.error) return previa;
  cursoDestino = previa.cursoDestino;
  const parDe = {};
  previa.asignaturas.forEach(function (a) { parDe[a.grupoOrigen.id] = a; });

  const destinosUsados = {};
  for (let k = 0; k < movimientos.length; k++) {
    const m = movimientos[k] || {};
    const a = parDe[String(m.grupoOrigen)];
    if (!a || !a.grupoDestino || !same_(a.grupoDestino.id, m.grupoDestino)) return { error: 'movimiento_invalido', indice: k };
    if (!a.notas.some(function (n) { return same_(n.periodo, m.periodo) && same_(n.actividad, m.actividad); })) return { error: 'nota_no_existe', indice: k };
    if (!existeActividad_(m.grupoDestino, m.periodo, m.actividadDestino)) return { error: 'actividad_no_existe', indice: k };
    const clave = m.grupoDestino + '|' + m.periodo + '|' + String(m.actividadDestino).toLowerCase();
    if (destinosUsados[clave]) return { error: 'destino_repetido', indice: k };
    destinosUsados[clave] = true;
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const hn = libro_().getSheetByName('Notas');
    const datos = hn.getDataRange().getValues();
    const borrar = [];
    movimientos.forEach(function (m) {
      let valor = null;
      for (let i = 1; i < datos.length; i++) {
        if (same_(datos[i][0], m.grupoOrigen) && same_(datos[i][1], m.periodo) &&
            same_(datos[i][2], estudianteId) && same_(datos[i][3], m.actividad)) { valor = datos[i][4]; borrar.push(i); break; }
      }
      let escrita = false;
      for (let i = 1; i < datos.length; i++) {
        if (same_(datos[i][0], m.grupoDestino) && same_(datos[i][1], m.periodo) &&
            same_(datos[i][2], estudianteId) && same_(datos[i][3], m.actividadDestino)) {
          hn.getRange(i + 1, 5).setValue(valor); datos[i][4] = valor; escrita = true; break;
        }
      }
      if (!escrita) hn.appendRow([m.grupoDestino, String(m.periodo), estudianteId, m.actividadDestino, valor]);
    });
    borrar.sort(function (a, b) { return b - a; }).forEach(function (i) { hn.deleteRow(i + 1); });

    const est = filaEstudiante_(estudianteId);
    libro_().getSheetByName('Estudiantes').getRange(est.i + 1, 2).setValue(cursoDestino);
    const total = previa.asignaturas.reduce(function (s, a) { return s + a.notas.length; }, 0);
    const detalle = 'notas que pasan: ' + movimientos.length + ' · se quedan: ' + (total - movimientos.length);
    libro_().getSheetByName('Matriculas').appendRow([estudianteId, previa.estudiante.curso, cursoDestino, fecha, detalle]);
    registrar_('cambio_curso', previa.estudiante.curso + ' → ' + cursoDestino, previa.estudiante.nombre + ' · ' + detalle);
    return { ok: true, movidas: movimientos.length, quedan: total - movimientos.length };
  } finally { lock.releaseLock(); }
}

// ═══ PORTAL DE CONSULTA (estudiantes y acudientes) ═══════════
// Público, sin contraseña: se entra con el código de 6 caracteres. Para que
// nadie pueda probar códigos al azar: 30 consultas fallidas en 10 minutos
// bloquean el portal 10 minutos, y "código inexistente" y "portal bloqueado"
// responden lo mismo (PLAN_2027 §13.3). Solo devuelve datos del propio
// estudiante, con el nombre abreviado. Los datos se leen en vivo del libro.
const CONS_MAX_FALLOS = 30;
const CONS_VENTANA_S = 600;
const CONS_BLOQUEO_S = 600;
const CODIGO_VALIDO = /^[2-9A-HJ-NP-Z]{6}$/;

function nombreAbreviado_(nombre) {
  const n = limpiarTexto_(nombre);
  if (n.indexOf(',') >= 0) {                       // "APELLIDOS, Nombres"
    const partes = n.split(',');
    const ap = limpiarTexto_(partes[0]);
    return limpiarTexto_(partes[1]) + (ap ? ' ' + ap.charAt(0).toUpperCase() + '.' : '');
  }
  const p = n.split(' ');
  return p.length > 1 ? p[0] + ' ' + p[p.length - 1].charAt(0).toUpperCase() + '.' : n;
}

function unDecimal_(x) { return Math.floor(x * 10 + 1e-7) / 10; }

function consultarCodigo(codigo) {
  const cache = CacheService.getScriptCache();
  const noEncontrado = { error: 'no_encontrado' };
  if (cache.get('cons_bloqueo')) return noEncontrado;
  const c = String(codigo || '').toUpperCase().replace(/[\s-]/g, '');
  const est = CODIGO_VALIDO.test(c) ? filas_('Estudiantes').find(function (f) {
    return String(f[3]).toUpperCase() === c && f[4] !== false && f[4] !== 'NO';
  }) : null;
  if (!est) {
    const fallos = Number(cache.get('cons_fallos') || 0) + 1;
    if (fallos >= CONS_MAX_FALLOS) {
      cache.put('cons_bloqueo', '1', CONS_BLOQUEO_S);
      cache.remove('cons_fallos');
      registrar_('consulta_bloqueada', '', fallos + ' códigos fallidos en ' + (CONS_VENTANA_S / 60) + ' min');
    } else {
      cache.put('cons_fallos', String(fallos), CONS_VENTANA_S);
    }
    return noEncontrado;
  }
  const idEst = String(est[0]), cursoEst = String(est[1]);
  const periodos = leerPeriodos_(libro_());
  const listaPer = periodos.length ? periodos : ['1', '2', '3'].map(function (n) { return { periodo: n, nombre: 'Periodo ' + n, desde: '', hasta: '' }; });
  const grupos = getGrupos().filter(function (g) { return same_(g.curso, cursoEst) && g.activo; });
  const asis = filas_('Asistencia').filter(function (f) { return same_(f[2], idEst); });
  const efectivos = periodosEfectivos_(listaPer);
  const asignaturas = grupos.map(function (g) {
    const r = resumenGrupo_(g.id, listaPer, idEst)[idEst];
    const porPeriodo = r.periodos.map(function (pr, k) {
      const per = efectivos[k];
      const cuenta = { clases: 0, asistencias: 0, inasistencias: 0, retardos: 0, justificadas: 0, evasiones: 0 };
      const conFechas = !!per.inicio;
      asis.forEach(function (f) {
        if (!same_(f[0], g.id)) return;
        const fecha = fechaTexto_(f[1]);
        if (conFechas ? (fecha < per.inicio || fecha > per.fin) : listaPer.length > 1) return;
        cuenta.clases++;
        const e = String(f[3]);
        if (e === 'P') cuenta.asistencias++; else if (e === 'A') cuenta.inasistencias++;
        else if (e === 'T') cuenta.retardos++; else if (e === 'J') cuenta.justificadas++; else if (e === 'E') cuenta.evasiones++;
      });
      return { periodo: pr.periodo, categorias: pr.categorias, definitiva: pr.efectiva, calculada: pr.calculada,
               nivelado: pr.nivelacion !== null, ajustada: pr.ajustada,
               asistencia: conFechas || listaPer.length === 1 ? cuenta : null };
    });
    return { asignatura: g.asignatura || 'Asignatura', periodos: porPeriodo, promedio: r.acumulado };
  });
  return {
    ok: true,
    estudiante: { nombre: nombreAbreviado_(est[2]), curso: cursoEst },
    anio: anioActual_(), periodos: listaPer, asignaturas: asignaturas,
    consultado: Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH:mm')
  };
}

// ═══ DATOS INSTITUCIONALES DEL AÑO ═══════════════════════════
// Colegio, docente, área, ciudad y logo del colegio. Se guardan en el libro de
// cada año (hoja Config) y salen en informes y boletines. El logo lo sube el
// docente (imagen pequeña, guardada como dato). Si el año aún no los tiene, se
// proponen los del año anterior.
const CLAVES_CONFIG = ['institucion', 'docente', 'area', 'ciudad', 'logo'];
const MAX_LOGO = 45000;   // caracteres: una celda de Sheets admite 50.000

function leerConfig_(ss) {
  const sh = ss.getSheetByName('Config');
  const c = {};
  if (!sh || sh.getLastRow() < 2) return c;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (f) {
    if (CLAVES_CONFIG.indexOf(String(f[0])) >= 0 && String(f[1]) !== '') c[String(f[0])] = String(f[1]);
  });
  return c;
}
function getConfig() {
  const base = { institucion: '', docente: '', area: 'Ciencias Naturales', ciudad: 'Bogotá D.C.', logo: '', propuesta: false };
  const actual = leerConfig_(libro_());
  if (Object.keys(actual).length) return Object.assign(base, actual);
  const idAnterior = PropertiesService.getScriptProperties().getProperty(PREFIJO_LIBRO + (Number(anioActual_()) - 1));
  if (idAnterior) {
    const previa = leerConfig_(SpreadsheetApp.openById(idAnterior));
    if (Object.keys(previa).length) return Object.assign(base, previa, { propuesta: true });
  }
  return base;
}
function saveConfig(cfg) {
  cfg = cfg || {};
  const logo = String(cfg.logo || '');
  if (logo && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(logo) || logo.length > MAX_LOGO)) return { error: 'logo_invalido' };
  const filas = CLAVES_CONFIG.map(function (k) { return [k, k === 'logo' ? logo : limpiarTexto_(cfg[k]).slice(0, 120)]; });
  const sh = libro_().getSheetByName('Config');
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).clearContent();
  sh.getRange(2, 1, filas.length, 2).setNumberFormat('@');
  sh.getRange(2, 1, filas.length, 2).setValues(filas);
  registrar_('config_guardada', '', '');
  return { ok: true, config: getConfig() };
}

// ═══ DATOS PARA INFORMES ═════════════════════════════════════
// Todo lo que necesitan los informes de un grupo en una sola petición:
// estudiantes del curso, notas resumidas por periodo (misma regla que la app),
// acumulado y conteos de asistencia por periodo y del año.
function conteoVacio_() { return { clases: 0, asistencias: 0, inasistencias: 0, retardos: 0, justificadas: 0, evasiones: 0 }; }
function sumarEstado_(c, e) {
  c.clases++;
  if (e === 'P') c.asistencias++; else if (e === 'A') c.inasistencias++;
  else if (e === 'T') c.retardos++; else if (e === 'J') c.justificadas++; else if (e === 'E') c.evasiones++;
}
function getDatosInforme(grupoId) {
  const g = getGrupos().find(function (x) { return same_(x.id, grupoId); });
  if (!g) return { error: 'grupo_no_existe' };
  const periodos = periodosAnio_();
  const efectivos = periodosEfectivos_(periodos);
  const conFechas = efectivos.some(function (p) { return p.inicio; });
  const estudiantes = getStudents(g.curso);
  const resumen = resumenGrupo_(g.id, periodos, null);
  const asis = {};
  filas_('Asistencia').forEach(function (f) {
    if (!same_(f[0], g.id)) return;
    const id = String(f[2]), fecha = fechaTexto_(f[1]), e = String(f[3]);
    const a = (asis[id] = asis[id] || { anio: conteoVacio_(), periodos: {} });
    sumarEstado_(a.anio, e);
    efectivos.forEach(function (p) {
      if (p.inicio && fecha >= p.inicio && fecha <= p.fin) sumarEstado_(a.periodos[p.periodo] = a.periodos[p.periodo] || conteoVacio_(), e);
    });
  });
  const estructura = {};
  periodos.forEach(function (p) { estructura[p.periodo] = getCategorias(g.id, p.periodo); });
  return {
    grupo: { id: g.id, curso: g.curso, asignatura: g.asignatura, nombre: nombreGrupo_(g) },
    periodos: efectivos, asistenciaPorPeriodo: conFechas, estructura: estructura, cierres: getCierres(g.id),
    config: getConfig(), anio: anioActual_(),
    estudiantes: estudiantes.map(function (e) {
      const r = resumen[e.id] || { periodos: periodos.map(function (p) { return { periodo: p.periodo, categorias: [], calculada: null, nivelacion: null, efectiva: null, ajustada: false, original: null }; }), acumulado: null };
      const a = asis[e.id] || { anio: conteoVacio_(), periodos: {} };
      return { id: e.id, nombre: e.nombre, codigo: e.codigo, activo: e.activo,
        periodos: r.periodos, acumulado: r.acumulado,
        asistencia: { anio: a.anio, periodos: efectivos.map(function (p) { return p.inicio ? (a.periodos[p.periodo] || conteoVacio_()) : null; }) } };
    })
  };
}

// Copia de seguridad: todas las hojas del libro del año en un solo texto CSV.
function backupCSV() {
  const partes = [];
  Object.keys(HOJAS).forEach(function (n) {
    const sh = libro_().getSheetByName(n);
    if (!sh) return;
    partes.push('### ' + n);
    sh.getDataRange().getValues().forEach(function (f) {
      partes.push(f.map(function (v) {
        const t = v instanceof Date ? fechaTexto_(v) : String(v);
        return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
      }).join(','));
    });
  });
  registrar_('backup_descargado', '', '');
  return { csv: partes.join('\n'), anio: anioActual_() };
}

// ═══ COPIAR LA ESTRUCTURA DE NOTAS ═══════════════════════════
// Copia las categorías y actividades de un grupo y periodo a otros grupos o
// periodos. Solo llena destinos vacíos (sin categorías) y abiertos, para no
// borrar notas por error. Devuelve qué se copió y qué se omitió y por qué.
function copyCategorias(grupoOrigen, periodoOrigen, destinos) {
  const cats = getCategorias(grupoOrigen, periodoOrigen);
  if (!cats.length) return { error: 'origen_vacio' };
  if (!Array.isArray(destinos) || !destinos.length) return { error: 'sin_destinos' };
  const grupos = getGrupos();
  const copiados = [], omitidos = [];
  destinos.forEach(function (dst) {
    const g = String(dst && dst.grupo || ''), p = String(dst && dst.periodo || '');
    if (!grupos.some(function (x) { return same_(x.id, g); }) || !p) { omitidos.push({ grupo: g, periodo: p, motivo: 'no_existe' }); return; }
    if (same_(g, grupoOrigen) && same_(p, periodoOrigen)) return;
    if (getCategorias(g, p).length) { omitidos.push({ grupo: g, periodo: p, motivo: 'ya_tiene_categorias' }); return; }
    const r = saveCategorias(g, p, cats);
    if (r.error) omitidos.push({ grupo: g, periodo: p, motivo: r.error });
    else copiados.push({ grupo: g, periodo: p });
  });
  registrar_('copia_estructura', grupoOrigen, 'P' + periodoOrigen + ' → ' + copiados.length + ' destinos');
  return { ok: true, copiados: copiados, omitidos: omitidos };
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
  // Única acción pública: la consulta por código del estudiante (no usa la contraseña).
  if (body.action === 'consultar') {
    try { return responder_(consultarCodigo(body.codigo)); }
    catch (err) { return responder_({ error: 'servidor' }); }
  }
  const estado = autenticado_(body.pwd);
  if (estado !== 'ok') return responder_({ error: estado });
  try {
    switch (body.action) {
      case 'verificar':        return responder_({ ok: true });          // solo valida la clave (rápido)
      case 'getGrupos':        return responder_(getGrupos());
      case 'saveGrupos':       return responder_(saveGrupos(body.grupos));
      case 'getStudents':      return responder_(getStudents(body.curso));
      case 'addStudent':       return responder_(addStudent(body.curso, body.nombre));
      case 'previewImport':    return responder_(previewImport(body.curso, body.texto));
      case 'importStudents':   return responder_(importStudents(body.curso, body.nombres));
      case 'setStudentActive': return responder_(setStudentActive(body.id, body.activo));
      case 'getAttendance':    return responder_(getAttendance(body.grupo, body.fecha));
      case 'getAttendanceCurso': return responder_(getAttendanceCurso(body.grupo));
      case 'markAttendance':   return responder_(markAttendance(body.grupo, body.fecha, body.estudianteId, body.estado));
      case 'getCategorias':    return responder_(getCategorias(body.grupo, body.periodo));
      case 'saveCategorias':   return responder_(saveCategorias(body.grupo, body.periodo, body.categorias));
      case 'getGrades':        return responder_(getGrades(body.grupo, body.periodo));
      case 'copyCategorias':   return responder_(copyCategorias(body.grupo, body.periodo, body.destinos));
      case 'getConfig':        return responder_(getConfig());
      case 'saveConfig':       return responder_(saveConfig(body.config));
      case 'getDatosInforme':  return responder_(getDatosInforme(body.grupo));
      case 'backupCSV':        return responder_(backupCSV());
      case 'getCierres':       return responder_(getCierres(body.grupo));
      case 'setCierre':
        // Cerrar o abrir un periodo exige escribir de nuevo la contraseña (no basta un clic).
        if (!body.confirmacion || body.confirmacion !== PropertiesService.getScriptProperties().getProperty('PASSWORD')) return responder_({ error: 'confirmacion_incorrecta' });
        return responder_(setCierre(body.grupo, body.periodo, body.cerrado));
      case 'getAcumulado':     return responder_(getAcumulado(body.grupo));
      case 'finPeriodo':       return responder_(finPeriodo(body.periodo));
      case 'getPeriodos':      return responder_(getPeriodos());
      case 'savePeriodos':     return responder_(savePeriodos(body.periodos));
      case 'previewTransfer':  return responder_(previewTransfer(body.estudianteId, body.cursoDestino));
      case 'transferStudent':  return responder_(transferStudent(body.estudianteId, body.cursoDestino, body.fecha, body.movimientos));
      case 'saveGrade':        return responder_(saveGrade(body.grupo, body.periodo, body.estudianteId, body.actividad, body.valor));
      default:                 return responder_({ error: 'accion_desconocida' });
    }
  } catch (err) {
    return responder_({ error: 'servidor', detalle: String(err) });
  }
}
