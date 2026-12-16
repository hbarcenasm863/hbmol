// ═══════════════════════════════════════════════════════════
// HBMol · Consulta de notas (proyecto de Apps Script APARTE)
//
// Página para estudiantes y acudientes: entran con el código de 6 caracteres
// del estudiante y ven, en vivo, sus notas por periodo (con la fecha y hora en
// que se calificó cada actividad), el acumulado y la asistencia. Se inserta en
// la página de Google Sites del docente. Es de SOLO LECTURA: no cambia notas,
// asistencia ni estudiantes (solo escribe en el Log si bloquea intentos).
//
// La app del docente (Code.gs) no tiene ninguna acción pública: solo responde
// con la contraseña. Esta consulta es otro proyecto, como Consulta.gs en
// GestiónQM.
//
// Cómo instalarla (una sola vez):
//   1. En script.google.com → Nuevo proyecto → nómbralo «HBMol Consulta».
//      Hazlo con la MISMA cuenta de Google dueña del libro «HBMol <año>».
//   2. Borra el contenido de Código.gs y pega este archivo completo. Guarda.
//   3. Implementar → Nueva implementación → Aplicación web.
//      Ejecutar como: yo. Quién tiene acceso: cualquier usuario.
//      Autoriza el acceso a Drive y Sheets cuando lo pida.
//   4. Copia la URL que termina en /exec y, en Google Sites:
//      Insertar → Insertar (incorporar) → Por URL → pega la URL.
//   Tras cada cambio de este archivo: Gestionar implementaciones → editar →
//   Versión nueva (la URL no cambia).
//
// El libro del año se busca solo en Drive por su nombre («HBMol 2027»).
// Si hubiera dos con ese nombre, escribe su ID en Configuración del proyecto →
// Propiedades del script → LIBRO_<año> (p. ej. LIBRO_2027). El ID no va en el
// repositorio.
//
// El cálculo es el mismo de Code.gs (resumenGrupo_): un decimal truncado, NE
// cuenta 0, la nivelación reemplaza la nota del periodo, parágrafo 1 del
// Art. 28.5 y acumulado ponderado por el peso de cada periodo. Si cambia allá,
// hay que cambiarlo aquí (backend/pruebas/prueba.js compara los dos).
// ═══════════════════════════════════════════════════════════

const ZONA = 'America/Bogota';
const PREFIJO_NOMBRE_LIBRO = 'HBMol ';
const NIVELACION = '§nivelacion';
const CODIGO_VALIDO = /^[2-9A-HJ-NP-Z]{6}$/;
// 30 códigos fallidos en 10 minutos bloquean la consulta 10 minutos; durante
// el bloqueo responde lo mismo que a un código inexistente (PLAN_2027 §13.3).
const CONS_MAX_FALLOS = 30;
const CONS_VENTANA_S = 600;
const CONS_BLOQUEO_S = 600;
const URL_LOGO = 'https://hbarcenasm863.github.io/hbmol/icon-192.png';

// ═══ PÁGINA ═══════════════════════════════════════════════════

function doGet() {
  return HtmlService.createHtmlOutput(PAGINA_HTML)
    .setTitle('Consulta de notas · HBMol')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);   // para Google Sites
}

// La llama la página con google.script.run. Nunca devuelve IDs internos ni el
// nombre completo; ante cualquier error responde sin detalles.
function consultar(codigo) {
  try { return consultar_(codigo); }
  catch (e) { return { error: 'servidor' }; }
}

// ═══ LIBRO DEL AÑO (solo lectura) ═════════════════════════════

function anioActual_() { return Utilities.formatDate(new Date(), ZONA, 'yyyy'); }

function libro_() {
  const anio = anioActual_();
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('LIBRO_' + anio);
  if (id) return SpreadsheetApp.openById(id);
  const cache = CacheService.getScriptCache();
  const enCache = cache.get('libro_' + anio);
  if (enCache) return SpreadsheetApp.openById(enCache);
  const it = DriveApp.getFilesByName(PREFIJO_NOMBRE_LIBRO + anio);
  while (it.hasNext()) {
    const f = it.next();
    if (f.isTrashed()) continue;
    cache.put('libro_' + anio, f.getId(), 21600);
    return SpreadsheetApp.openById(f.getId());
  }
  return null;   // el año aún no tiene libro: nadie aparece
}

function datos_(ss, hoja) {
  const sh = ss.getSheetByName(hoja);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getDataRange().getValues().slice(1);
}

function same_(a, b) { return String(a) === String(b); }
function limpiarTexto_(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
function fechaTexto_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, ZONA, 'yyyy-MM-dd');
  return v == null ? '' : String(v);
}
function fechaHora_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, ZONA, 'yyyy-MM-dd HH:mm');
  return v == null ? '' : String(v);
}
function unDecimal_(x) { return Math.floor(x * 10 + 1e-7) / 10; }
function valorNota_(v) { return String(v).trim().toUpperCase() === 'NE' ? 'NE' : Number(v); }
function numNota_(v) { return v === 'NE' ? 0 : v; }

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

// ═══ PERIODOS (igual que en Code.gs) ══════════════════════════

function leerPeriodos_(ss) {
  const lista = datos_(ss, 'Periodos')
    .filter(function (f) { return f[0] !== '' && f[0] != null; })
    .map(function (f) {
      const peso = f[4] === '' || f[4] == null ? null : Number(f[4]);
      return { periodo: String(f[0]), nombre: String(f[1] || ('Periodo ' + f[0])), desde: fechaTexto_(f[2]), hasta: fechaTexto_(f[3]),
               peso: peso !== null && !isNaN(peso) && peso > 0 ? peso : null };
    })
    .sort(function (a, b) { return Number(a.periodo) - Number(b.periodo); });
  return lista.length ? lista : ['1', '2', '3'].map(function (n) { return { periodo: n, nombre: 'Periodo ' + n, desde: '', hasta: '', peso: null }; });
}

function sumarDias_(iso, n) {
  const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function periodosEfectivos_(periodos) {
  const res = [];
  let finAnterior = null, hayEnCurso = false;
  periodos.forEach(function (p, k) {
    let inicio = p.desde || (finAnterior ? sumarDias_(finAnterior, 1) : (k === 0 ? anioActual_() + '-01-01' : ''));
    const sig = periodos[k + 1];
    let fin = p.hasta || (sig && sig.desde ? sumarDias_(sig.desde, -1) : '');
    let enCurso = false;
    if (inicio && !fin && !hayEnCurso) { fin = '9999-12-31'; enCurso = true; hayEnCurso = true; }
    if (!fin) inicio = '';
    if (!inicio) fin = '';
    res.push({ inicio: inicio, fin: fin, enCurso: enCurso });
    finAnterior = enCurso ? null : (fin || null);
  });
  return res;
}

// ═══ CÁLCULO (igual que resumenGrupo_ de Code.gs, más la fecha de cada nota) ═══

function resumenEstudiante_(cats, acts, notas, periodos) {
  const valor = {}, fecha = {};
  notas.forEach(function (f) {
    const p = String(f[1]), a = String(f[3]);
    (valor[p] = valor[p] || {})[a] = valorNota_(f[4]);
    (fecha[p] = fecha[p] || {})[a] = fechaHora_(f[5]);
  });
  const filasP = periodos.map(function (per) {
    const v = valor[per.periodo] || {}, fe = fecha[per.periodo] || {};
    let suma = 0, peso = 0;
    const categorias = cats.filter(function (f) { return same_(f[1], per.periodo); }).map(function (c) {
      const actividades = acts.filter(function (a) { return same_(a[1], per.periodo) && same_(a[2], c[2]); }).map(function (a) {
        const n = String(a[3]);
        return { nombre: n, nota: n in v ? v[n] : null, calificada: n in v ? (fe[n] || '') : '' };
      });
      const vals = actividades.filter(function (a) { return a.nota !== null; }).map(function (a) { return numNota_(a.nota); });
      const prom = vals.length ? vals.reduce(function (x, y) { return x + y; }, 0) / vals.length : null;
      if (prom !== null) { suma += prom * Number(c[3]); peso += Number(c[3]); }
      return { nombre: String(c[2]), peso: Number(c[3]), promedio: prom === null ? null : unDecimal_(prom), actividades: actividades };
    });
    const calc = peso > 0 ? unDecimal_(suma / peso) : null;
    const niv = NIVELACION in v && v[NIVELACION] !== 'NE' ? v[NIVELACION] : null;
    return { periodo: per.periodo, categorias: categorias, calculada: calc, nivelacion: niv,
             nivelacionFecha: niv !== null ? (fe[NIVELACION] || '') : '',
             efectiva: niv !== null ? niv : calc, ajustada: false };
  });
  for (let i = 0; i < filasP.length - 1; i++) {
    const x = filasP[i].efectiva, sig = filasP[i + 1].efectiva;
    if (x !== null && x < 3.0 && sig !== null && sig >= 4.0) { filasP[i].efectiva = 3.0; filasP[i].ajustada = true; }
  }
  let s = 0, w = 0;
  filasP.forEach(function (x, k) {
    if (x.efectiva === null) return;
    const pw = periodos[k].peso || 1;
    s += x.efectiva * pw; w += pw;
  });
  return { periodos: filasP, acumulado: w > 0 ? unDecimal_(s / w) : null };
}

// ═══ CONSULTA ═════════════════════════════════════════════════

function consultar_(codigo) {
  const cache = CacheService.getScriptCache();
  const noEncontrado = { error: 'no_encontrado' };
  if (cache.get('cons_bloqueo')) return noEncontrado;
  const c = String(codigo || '').toUpperCase().replace(/[\s-]/g, '');
  const ss = CODIGO_VALIDO.test(c) ? libro_() : null;
  const est = ss ? datos_(ss, 'Estudiantes').find(function (f) {
    return String(f[3]).toUpperCase() === c && f[4] !== false && f[4] !== 'NO';
  }) : null;
  if (!est) {
    const fallos = Number(cache.get('cons_fallos') || 0) + 1;
    if (fallos >= CONS_MAX_FALLOS) {
      cache.put('cons_bloqueo', '1', CONS_BLOQUEO_S);
      cache.remove('cons_fallos');
      if (ss) {
        const log = ss.getSheetByName('Log');
        if (log) log.appendRow([new Date(), 'consulta_bloqueada', '', fallos + ' códigos fallidos en ' + (CONS_VENTANA_S / 60) + ' min']);
      }
    } else {
      cache.put('cons_fallos', String(fallos), CONS_VENTANA_S);
    }
    return noEncontrado;
  }

  const idEst = String(est[0]), cursoEst = String(est[1]);
  const periodos = leerPeriodos_(ss);
  const efectivos = periodosEfectivos_(periodos);
  let grupos = datos_(ss, 'Grupos').filter(function (f) { return f[0] !== '' && f[0] != null; })
    .map(function (f) { return { id: String(f[0]), curso: String(f[1]), asignatura: String(f[2] || ''), activo: f[4] !== false && f[4] !== 'NO' }; });
  if (!grupos.length) grupos = [{ id: cursoEst, curso: cursoEst, asignatura: '', activo: true }];
  grupos = grupos.filter(function (g) { return same_(g.curso, cursoEst) && g.activo; });

  const cats = datos_(ss, 'Categorias'), acts = datos_(ss, 'Actividades');
  const notas = datos_(ss, 'Notas').filter(function (f) { return same_(f[2], idEst); });
  const asis = datos_(ss, 'Asistencia').filter(function (f) { return same_(f[2], idEst); });
  let ultima = '';

  const asignaturas = grupos.map(function (g) {
    const notasG = notas.filter(function (f) { return same_(f[0], g.id); });
    notasG.forEach(function (f) { const t = fechaHora_(f[5]); if (t > ultima) ultima = t; });
    const r = resumenEstudiante_(
      cats.filter(function (f) { return same_(f[0], g.id); }),
      acts.filter(function (f) { return same_(f[0], g.id); }),
      notasG, periodos);
    const porPeriodo = r.periodos.map(function (pr, k) {
      const per = efectivos[k];
      const cuenta = { clases: 0, asistencias: 0, inasistencias: 0, retardos: 0, justificadas: 0, evasiones: 0 };
      const conFechas = !!per.inicio;
      asis.forEach(function (f) {
        if (!same_(f[0], g.id)) return;
        const fecha = fechaTexto_(f[1]);
        if (conFechas ? (fecha < per.inicio || fecha > per.fin) : periodos.length > 1) return;
        cuenta.clases++;
        const e = String(f[3]);
        if (e === 'P') cuenta.asistencias++; else if (e === 'A') cuenta.inasistencias++;
        else if (e === 'T') cuenta.retardos++; else if (e === 'J') cuenta.justificadas++; else if (e === 'E') cuenta.evasiones++;
      });
      return { periodo: pr.periodo, categorias: pr.categorias, definitiva: pr.efectiva, calculada: pr.calculada,
               nivelacion: pr.nivelacion, nivelacionFecha: pr.nivelacionFecha, ajustada: pr.ajustada,
               asistencia: conFechas || periodos.length === 1 ? cuenta : null };
    });
    let ultimaG = '';
    notasG.forEach(function (f) { const t = fechaHora_(f[5]); if (t > ultimaG) ultimaG = t; });
    return { asignatura: g.asignatura || 'Asignatura', periodos: porPeriodo, acumulado: r.acumulado, ultimaCalificacion: ultimaG };
  });

  return {
    ok: true,
    estudiante: { nombre: nombreAbreviado_(est[2]), curso: cursoEst },
    anio: anioActual_(),
    periodos: periodos.map(function (p, k) {
      return { periodo: p.periodo, nombre: p.nombre, peso: p.peso, inicio: efectivos[k].inicio, fin: efectivos[k].enCurso ? '' : efectivos[k].fin, enCurso: efectivos[k].enCurso };
    }),
    asignaturas: asignaturas,
    ultimaCalificacion: ultima,
    consultado: Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH:mm')
  };
}

// ═══ HTML DE LA PÁGINA ════════════════════════════════════════
// (sin comillas invertidas ni ${ } dentro, para que quepa en este texto)
const PAGINA_HTML = `<!DOCTYPE html>
<html lang="es"><head><base target="_top"><meta charset="UTF-8">
<meta name="robots" content="noindex">
<style>
:root{--navy:#1a2e5a;--cyan:#22d3ee;--bg:#f4f6fb;--bord:#e2e8f2;--txt:#1e293b;--mut:#5a6a85;--ok:#16a34a;--warn:#c2410c;--err:#b91c1c;--vio:#6d28d9;--eva:#0e7490}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--txt);font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
button,input{font:inherit}
.hidden{display:none!important}
header{background:var(--navy);color:#fff;padding:10px 16px;display:flex;align-items:center;gap:12px}
header img{width:36px;height:36px;border-radius:9px}
header b{display:block;font-size:1rem}
header small{color:var(--cyan);font-size:.76rem}
main{max-width:860px;margin:0 auto;padding:14px 14px 28px}
.card{background:#fff;border:1px solid var(--bord);border-radius:14px;padding:16px;margin-bottom:14px}
h1{font-size:1.15rem;color:var(--navy);margin:0 0 6px}
.muted{color:var(--mut);font-size:.86rem}
.buscar{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.buscar input{flex:1;min-width:170px;border:1px solid var(--bord);border-radius:10px;padding:11px 14px;font-size:1.25rem;letter-spacing:.2em;text-transform:uppercase;font-family:ui-monospace,Consolas,monospace}
.btn{background:var(--navy);color:#fff;border:0;border-radius:10px;padding:10px 18px;cursor:pointer;min-height:44px;font-weight:600}
.btn.sec{background:#fff;color:var(--navy);border:1px solid var(--bord)}
.btn:disabled{opacity:.6;cursor:default}
.msg{min-height:1.2em;margin-top:10px;font-size:.92rem}
.msg.err{color:var(--err)}
.est{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.est .nom{font-size:1.12rem;font-weight:700;color:var(--navy)}
.est .acc{margin-left:auto;display:flex;gap:8px}
.asig h2{margin:0;font-size:1.05rem;color:var(--navy);display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.chip{display:inline-block;border-radius:999px;padding:3px 12px;font-weight:700;font-variant-numeric:tabular-nums;font-size:.95rem}
.n-alta{background:#dcfce7;color:#166534}.n-media{background:#dbeafe;color:#1e40af}.n-basica{background:#fef9c3;color:#713f12}.n-baja{background:#fee2e2;color:#991b1b}.n-nd{background:#f1f5f9;color:var(--mut)}
.seg{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}
.seg button{border:1px solid var(--bord);background:#fff;color:var(--navy);border-radius:999px;padding:7px 14px;cursor:pointer;min-height:38px}
.seg button.on{background:var(--navy);color:#fff;border-color:var(--navy)}
table{width:100%;border-collapse:collapse;font-size:.9rem}
th,td{padding:7px 9px;border-bottom:1px solid var(--bord);text-align:left;vertical-align:top}
th{font-size:.72rem;text-transform:uppercase;letter-spacing:.05em;color:var(--mut);font-weight:600}
td.v,th.v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
td.v{font-weight:700}
td.f{color:var(--mut);font-size:.8rem;white-space:nowrap}
tr.cat td{background:#f8fafc;font-weight:600;color:var(--navy)}
tr.tot td{font-weight:700;color:var(--navy);background:#f8fafc}
td.vacia{color:var(--mut);font-weight:400}
.def{display:flex;justify-content:space-between;align-items:center;padding:12px 9px 4px;font-weight:700;color:var(--navy)}
.asis{display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:8px;margin-top:12px}
.asis div{border:1px solid var(--bord);border-radius:10px;padding:8px;text-align:center}
.asis b{display:block;font-size:1.25rem;font-variant-numeric:tabular-nums}
.asis span{font-size:.7rem;color:var(--mut);text-transform:uppercase;letter-spacing:.04em}
.asis .ok b{color:var(--ok)}.asis .err b{color:var(--err)}.asis .warn b{color:var(--warn)}.asis .eva b{color:var(--eva)}.asis .vio b{color:var(--vio)}
.nota-p{margin:6px 9px 0}
footer{max-width:860px;margin:0 auto;padding:0 16px 20px;color:var(--mut);font-size:.76rem;line-height:1.5}
:focus-visible{outline:3px solid var(--cyan);outline-offset:2px}
.fm{display:none;color:var(--mut);font-size:.76rem;font-weight:400}
@media (max-width:560px){td.f,th.f{display:none}.fm{display:block}}
</style></head>
<body>
<header><img src="${URL_LOGO}" alt="HBMol"><div><b>Consulta de notas</b><small>Para estudiantes y acudientes</small></div></header>
<main>
  <section class="card" id="vBuscar">
    <h1>Consulta tus notas y tu asistencia</h1>
    <p class="muted" style="margin:0">Escribe el código de 6 caracteres que te entregó tu docente (está en el sticker del cuaderno). Las notas se muestran tal como están guardadas en este momento, con la fecha en que se calificó cada actividad.</p>
    <form class="buscar" onsubmit="event.preventDefault();consultar()">
      <label for="codigo" class="hidden">Código del estudiante</label>
      <input id="codigo" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Q7K4M2">
      <button class="btn" id="btnBuscar" type="submit">Consultar</button>
    </form>
    <div class="msg" id="msg" role="status"></div>
  </section>
  <section id="vResultado" class="hidden"></section>
</main>
<footer>Esta consulta muestra solo los datos del estudiante dueño del código. No compartas tu código.
Los datos personales se tratan según la Ley 1581 de 2012. Si ves algo que no corresponde, habla con tu docente.</footer>
<script>
var datos = null, codigoActual = '', sel = {};
var MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function nota(n) { return n === null || n === undefined ? '—' : n === 'NE' ? 'NE' : (Math.floor(n * 10 + 1e-7) / 10).toFixed(1); }
function clase(n) { return n === null || n === undefined ? 'n-nd' : n === 'NE' ? 'n-baja' : n >= 4.6 ? 'n-alta' : n >= 4.0 ? 'n-media' : n >= 3.0 ? 'n-basica' : 'n-baja'; }
function nivel(n) { return n === null || n === undefined ? 'Sin notas' : n >= 4.6 ? 'Superior' : n >= 4.0 ? 'Alto' : n >= 3.0 ? 'Básico' : 'Bajo'; }
function fecha(iso) { if (!iso) return ''; var p = iso.slice(0, 10).split('-'); return Number(p[2]) + ' ' + MESES[Number(p[1]) - 1]; }
function fechaHora(t) {
  if (!t) return '';
  var h = t.slice(11, 16);
  if (!h) return fecha(t);
  var hh = Number(h.slice(0, 2)), mm = h.slice(3, 5);
  return fecha(t) + ', ' + ((hh % 12) || 12) + ':' + mm + (hh < 12 ? ' a. m.' : ' p. m.');
}
function msg(t, err) { var m = document.getElementById('msg'); m.textContent = t; m.className = 'msg' + (err ? ' err' : ''); }

function consultar(codigo) {
  codigo = (codigo || document.getElementById('codigo').value).toUpperCase().replace(/[\\s-]/g, '');
  if (codigo.length !== 6) { msg('El código tiene 6 caracteres.', true); return; }
  var btn = document.getElementById('btnBuscar'); btn.disabled = true;
  msg('Consultando…');
  google.script.run
    .withSuccessHandler(function (r) {
      btn.disabled = false;
      if (!r || r.error) {
        msg(r && r.error === 'no_encontrado'
          ? 'No encontramos ese código. Revísalo letra por letra; si estás seguro de que es correcto, intenta de nuevo en unos minutos.'
          : 'No se pudo consultar en este momento. Intenta más tarde.', true);
        return;
      }
      datos = r; codigoActual = codigo; msg(''); pintar();
    })
    .withFailureHandler(function () { btn.disabled = false; msg('No hay conexión. Revisa tu internet e intenta de nuevo.', true); })
    .consultar(codigo);
}

function selInicial(a) {
  var enCurso = datos.periodos.filter(function (p) { return p.enCurso; })[0];
  var conNotas = a.periodos.filter(function (p) { return p.definitiva !== null; }).map(function (p) { return p.periodo; });
  if (enCurso && (conNotas.indexOf(enCurso.periodo) >= 0 || !conNotas.length)) return enCurso.periodo;
  return conNotas.length ? conNotas[conNotas.length - 1] : datos.periodos[0].periodo;
}

function pintar() {
  document.getElementById('vBuscar').classList.add('hidden');
  var v = document.getElementById('vResultado');
  v.classList.remove('hidden');
  var e = datos.estudiante;
  v.innerHTML = '<div class="card est"><div><div class="nom">' + esc(e.nombre) + '</div><div class="muted">Curso ' + esc(e.curso) + ' · ' + esc(datos.anio) +
    (datos.ultimaCalificacion ? ' · última nota registrada: ' + esc(fechaHora(datos.ultimaCalificacion)) : '') + '</div></div>' +
    '<div class="acc"><button class="btn sec" onclick="actualizar()">Actualizar</button><button class="btn sec" onclick="salir()">Salir</button></div></div>' +
    (datos.asignaturas.length ? datos.asignaturas.map(pintarAsignatura).join('')
      : '<div class="card muted">Aún no hay asignaturas con notas para este curso.</div>');
}

function pintarAsignatura(a, i) {
  if (!sel[i]) sel[i] = selInicial(a);
  var tabs = datos.periodos.map(function (x) {
    return '<button role="tab" class="' + (x.periodo === sel[i] ? 'on' : '') + '" onclick="elegir(' + i + ',\\'' + x.periodo + '\\')">' + esc(x.nombre) + '</button>';
  }).join('') + '<button role="tab" class="' + (sel[i] === 'acum' ? 'on' : '') + '" onclick="elegir(' + i + ',\\'acum\\')">Acumulado</button>';
  var cuerpo = sel[i] === 'acum' ? pintarAcumulado(a) : pintarPeriodo(a, sel[i]);
  return '<section class="card asig"><h2>' + esc(a.asignatura) + ' <span class="chip ' + clase(a.acumulado) + '">' + nota(a.acumulado) + '</span>' +
    '<span class="muted" style="font-weight:400">acumulado</span></h2>' +
    (a.ultimaCalificacion ? '<div class="muted" style="margin-top:4px">Última nota registrada: ' + esc(fechaHora(a.ultimaCalificacion)) + '</div>' : '') +
    '<div class="seg" role="tablist">' + tabs + '</div>' + cuerpo + '</section>';
}

function pintarPeriodo(a, periodo) {
  var p = a.periodos.filter(function (x) { return x.periodo === periodo; })[0] || a.periodos[0];
  var info = datos.periodos.filter(function (x) { return x.periodo === p.periodo; })[0] || {};
  var rango = info.inicio ? '<div class="muted" style="margin-bottom:8px">' + fecha(info.inicio) + (info.enCurso ? ' – hoy (en curso)' : ' – ' + fecha(info.fin)) +
    (info.peso ? ' · pesa ' + info.peso + '% en el acumulado' : '') + '</div>' : '';
  var filas = p.categorias.map(function (c) {
    return '<tr class="cat"><td>' + esc(c.nombre) + ' <span class="muted">(' + c.peso + '%)</span></td><td class="f"></td><td class="v">' + nota(c.promedio) + '</td></tr>' +
      c.actividades.map(function (act) {
        var cuando = act.calificada ? esc(fechaHora(act.calificada)) : '';
        return '<tr><td style="padding-left:20px">' + esc(act.nombre) + (cuando ? '<span class="fm">Calificada: ' + cuando + '</span>' : '') + '</td><td class="f">' + cuando + '</td>' +
          '<td class="v' + (act.nota === null ? ' vacia' : '') + '">' + (act.nota === null ? 'Sin nota' : act.nota === 'NE' ? 'No entregó' : nota(act.nota)) + '</td></tr>';
      }).join('');
  }).join('');
  var as = p.asistencia;
  // La nota del periodo es la calculada o la de la nivelación; el ajuste del
  // Art. 28.5 solo cambia lo que cuenta en el acumulado.
  var np = p.nivelacion !== null ? p.nivelacion : p.calculada;
  return rango + (p.categorias.length
    ? '<table><thead><tr><th>Actividad</th><th class="f">Calificada</th><th class="v">Nota</th></tr></thead><tbody>' + filas + '</tbody></table>' +
      '<div class="def"><span>Nota del periodo · ' + nivel(np) + '</span><span class="chip ' + clase(np) + '">' + nota(np) + '</span></div>' +
      (p.nivelacion !== null ? '<p class="muted nota-p">Periodo nivelado: la nota calculada era ' + nota(p.calculada) + ' y cuenta la de la nivelación (' + nota(p.nivelacion) + (p.nivelacionFecha ? ', calificada el ' + esc(fechaHora(p.nivelacionFecha)) : '') + ').</p>' : '') +
      (p.ajustada ? '<p class="muted nota-p">En el acumulado este periodo cuenta 3.0 por el parágrafo 1 del Art. 28.5 (mejoró en el periodo siguiente).</p>' : '')
    : '<p class="muted">Este periodo aún no tiene actividades.</p>') +
    (as ? '<div class="asis" aria-label="Asistencia del periodo"><div class="ok"><b>' + as.asistencias + '</b><span>Asistencias</span></div>' +
      '<div class="err"><b>' + as.inasistencias + '</b><span>Inasistencias</span></div><div class="warn"><b>' + as.retardos + '</b><span>Retardos</span></div>' +
      '<div class="eva"><b>' + as.evasiones + '</b><span>Evasiones</span></div><div class="vio"><b>' + as.justificadas + '</b><span>Justificadas</span></div></div>'
      : '<p class="muted">La asistencia de este periodo aparece cuando el periodo empieza.</p>');
}

function pintarAcumulado(a) {
  var conPeso = datos.periodos.some(function (p) { return p.peso; });
  var filas = a.periodos.map(function (p, k) {
    var info = datos.periodos[k];
    return '<tr><td>' + esc(info.nombre) + '</td>' + (conPeso ? '<td class="v" style="font-weight:400">' + info.peso + '%</td>' : '') +
      '<td class="v" style="font-weight:400">' + nota(p.calculada) + '</td><td class="v" style="font-weight:400">' + (p.nivelacion !== null ? nota(p.nivelacion) : '') + '</td>' +
      '<td class="v"><span class="chip ' + clase(p.definitiva) + '">' + nota(p.definitiva) + (p.ajustada ? '*' : '') + '</span></td></tr>';
  }).join('');
  return '<table><thead><tr><th>Periodo</th>' + (conPeso ? '<th class="v">Peso</th>' : '') + '<th class="v">Calculada</th><th class="v">Nivelación</th><th class="v">Cuenta</th></tr></thead><tbody>' + filas +
    '<tr class="tot"><td colspan="' + (conPeso ? 4 : 3) + '">Acumulado · ' + nivel(a.acumulado) + '</td><td class="v"><span class="chip ' + clase(a.acumulado) + '">' + nota(a.acumulado) + '</span></td></tr></tbody></table>' +
    '<p class="muted nota-p">' + (conPeso ? 'El acumulado pondera cada periodo con su porcentaje' : 'El acumulado promedia los periodos con nota, todos con el mismo peso') +
    '; mientras falten periodos, el peso se reparte entre los que ya tienen nota. Se trunca a un decimal. Si hay nivelación, cuenta la nota de la nivelación.' +
    (a.periodos.some(function (p) { return p.ajustada; }) ? ' * Sube a 3.0 por el parágrafo 1 del Art. 28.5.' : '') +
    (a.acumulado !== null && a.acumulado < 3 ? ' Con acumulado menor a 3.0 se presenta sustentación (Art. 28.15).' : '') + '</p>';
}

function elegir(i, p) { sel[i] = p; pintar(); }
function actualizar() { sel = {}; consultar(codigoActual); }
function salir() {
  datos = null; sel = {}; codigoActual = '';
  document.getElementById('vResultado').classList.add('hidden');
  document.getElementById('vBuscar').classList.remove('hidden');
  document.getElementById('codigo').value = '';
  msg('');
}
</script>
</body></html>`;
