// Simulador mínimo de Apps Script para probar backend/Code.gs en Node.
const fs = require('fs');
const vm = require('vm');
const libros = {};         // id -> { hojas: { nombre: [[...], ...] } }
const props = {};
const cacheCompartida = (() => {
  const m = {};
  return { get: k => (k in m ? m[k] : null), put: (k, v) => { m[k] = String(v); }, remove: k => { delete m[k]; } };
})();
let nuevoId = 0;
function Hoja(datos) {
  const h = {
    datos,
    getLastRow: () => datos.length,
    getRange(r, c, nr, nc) {
      return {
        setValues(v) {
          for (let i = 0; i < v.length; i++) {
            const fila = datos[r - 1 + i] || (datos[r - 1 + i] = []);
            for (let j = 0; j < v[i].length; j++) fila[c - 1 + j] = v[i][j];
          }
          return this;
        },
        getValues() { return datos.slice(r - 1, r - 1 + nr).map(f => f.slice(c - 1, c - 1 + nc)); },
        setValue(v) { datos[r - 1][c - 1] = v; return this; },
        setNumberFormat() { return this; },
        clearContent() { for (let i = 0; i < nr; i++) { const f = datos[r - 1 + i]; if (f) for (let j = 0; j < nc; j++) f[c - 1 + j] = ''; } return this; }
      };
    },
    getDataRange() { return { getValues: () => datos.map(f => f.slice()) }; },
    appendRow(f) { datos.push(f.slice()); },
    deleteRow(n) { datos.splice(n - 1, 1); },
    setFrozenRows() {}
  };
  return h;
}
function Libro(id) {
  const hojas = libros[id].hojas;
  return {
    getId: () => id,
    getSheetByName: n => hojas[n] ? hojas[n] : null,
    insertSheet(n) { hojas[n] = Hoja([]); return hojas[n]; },
    getSheets: () => Object.values(hojas)
  };
}
const context = {
  console,
  Utilities: {
    formatDate: (d, tz, fmt) => {
      const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
      if (fmt === 'yyyy') return '2027';   // año fijo de la prueba
      if (fmt === 'yyyy-MM-dd HH:mm') return `${y}-${m}-${dd} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      return `${y}-${m}-${dd}`;
    },
    getUuid: () => require('crypto').randomUUID()
  },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => props[k] || null,
    setProperty: (k, v) => { props[k] = v; }
  }) },
  CacheService: { getScriptCache: () => cacheCompartida },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  SpreadsheetApp: { openById: id => Libro(id) },
  DriveApp: { getFileById: id => ({
    getParents: () => ({ hasNext: () => false }),
    makeCopy(nombre) {
      const nid = 'copia-' + nombre;
      libros[nid] = { hojas: {} };
      Object.entries(libros[id].hojas).forEach(([n, h]) => libros[nid].hojas[n] = Hoja(h.datos.map(f => f.slice())));
      return { getId: () => nid };
    }
  }), getRootFolder: () => ({}) },
  ContentService: {
    MimeType: { JSON: 'json' },
    createTextOutput(t) { return { setMimeType() { return { getContent: () => t }; } }; }
  },
  JSON, Math, Date, Number, String, Object, Array, Error, isNaN
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(require('path').join(__dirname, '..', 'Code.gs'), 'utf8'), context);
// Libro vacío de plantilla con las hojas del diseño
libros['plantilla'] = { hojas: {} };
['Config','Estudiantes','Asistencia','Notas','Pesos','Especiales','Log'].forEach(n => libros['plantilla'].hojas[n] = Hoja([]));
props['PLANTILLA'] = 'plantilla';
props['PASSWORD'] = 'clave-prueba';
// Segundo proyecto: backend/Consulta.gs (otro Apps Script, con sus propias
// propiedades y caché) que lee el mismo libro. Busca el libro por nombre en Drive.
function proyectoConsulta() {
  const propsC = {};
  const m = {};
  const c = Object.assign({}, context, {
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => propsC[k] || null, setProperty: (k, v) => { propsC[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in m ? m[k] : null), put: (k, v) => { m[k] = String(v); }, remove: k => { delete m[k]; } }) },
    DriveApp: { getFilesByName(n) {
      const ids = Object.keys(libros).filter(id => id === 'copia-' + n);
      let k = 0;
      return { hasNext: () => k < ids.length, next: () => { const id = ids[k++]; return { getId: () => id, isTrashed: () => false }; } };
    } },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createHtmlOutput(html) { const o = { html, titulo: '', xfo: '', setTitle(t) { o.titulo = t; return o; }, addMetaTag() { return o; }, setXFrameOptionsMode(x) { o.xfo = x; return o; } }; return o; }
    }
  });
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(require('path').join(__dirname, '..', 'Consulta.gs'), 'utf8'), c);
  return { run: code => vm.runInContext(code, c), props: propsC };
}
module.exports = { ctx: context, run: code => vm.runInContext(code, context), libros, props, proyectoConsulta };
