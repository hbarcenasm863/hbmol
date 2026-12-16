/* ═══════════════════════════════════════════════════════════════
   HBMol — Informes, archivos de dirección de grupo y exportes.
   Usa las variables y funciones de index.html (post, escribir, grupos,
   gid, periodos, escapar, estadoGuardado…). Todos los números salen con
   un decimal truncado, igual que en GestiónQM. Los textos de análisis son
   plantillas con reglas fijas, no IA (PLAN_2027 §13.4).
═══════════════════════════════════════════════════════════════ */

// Librerías externas con verificación de integridad (PLAN_2027 §13.5).
const LIBS = {
  pdf: { src: 'https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js', sri: 'sha384-Yv5O+t3uE3hunW8uyrbpPW3iw6/5/Y7HitWJBLgqfMoA36NogMmy+8wWZMpn3HWc' },
  zip: { src: 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', sri: 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG' },
  qr:  { src: 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js', sri: 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k' }
};
const _libs = {};
function cargarLib(k) {
  if (_libs[k]) return _libs[k];
  _libs[k] = new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = LIBS[k].src; s.integrity = LIBS[k].sri; s.crossOrigin = 'anonymous';
    s.onload = ok; s.onerror = () => { delete _libs[k]; mal(new Error('lib')); };
    document.head.appendChild(s);
  });
  return _libs[k];
}

// Enlaces de los stickers: herramienta del grado (por los dos primeros dígitos del curso) y HarveyLab.
const ENLACES_STICKER = {
  '10': { nombre: 'IONOM', desc: 'Herramienta de 10°', url: 'https://hbarcenasm863.github.io/ionom' },
  '11': { nombre: 'CHROMANOM', desc: 'Herramienta de 11°', url: 'https://hbarcenasm863.github.io/chromanom' },
  sitio: { nombre: 'HarveyLab', desc: 'Guías y actividades', url: 'https://sites.google.com/view/harveylab' }
};

/* ── Utilidades ── */
// Cómo se calcula la nota final, según los pesos de los periodos del año
function textoPesos(periodos) {
  const con = (periodos || []).filter(p => p.peso);
  return con.length ? 'promedio ponderado de los periodos: ' + con.map(p => p.nombre + ' ' + p.peso + '%').join(', ')
    : 'promedio de los periodos con notas, todos con el mismo peso';
}
function d1(x) { return x === null || x === undefined ? '—' : x === 'NE' ? 'NE' : (Math.floor(Number(x) * 10 + 1e-7) / 10).toFixed(1); }
function nivelDe(n) {
  if (n === null || n === undefined) return { t: 'Sin notas', c: '#64748b', bg: '#f1f5f9' };
  if (n >= 4.6) return { t: 'Superior', c: '#166534', bg: '#dcfce7' };
  if (n >= 4.0) return { t: 'Alto', c: '#1e40af', bg: '#dbeafe' };
  if (n >= 3.0) return { t: 'Básico', c: '#713f12', bg: '#fef9c3' };
  return { t: 'Bajo', c: '#991b1b', bg: '#fee2e2' };
}
// Nota del periodo (calculada o nivelación). El parágrafo 1 del Art. 28.5 solo
// cambia el acumulado, no la nota que se reporta en cada periodo (como en GestiónQM).
function notaPeriodo(p) { return p.ajustada ? p.original : p.efectiva; }
function chip(n) { const v = nivelDe(n); return `<span class="chip" style="background:${v.bg};color:${v.c}">${d1(n)}</span>`; }
function fechaHoy() { return new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }); }
function csvCampo(v) { const t = String(v == null ? '' : v); return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }
function descargar(nombre, contenido, tipo) {
  const blob = contenido instanceof Blob ? contenido : new Blob(['﻿' + contenido], { type: tipo || 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function msgInf(t, err) { const m = document.getElementById('msgInf'); if (m) { m.textContent = t; m.className = 'msg' + (err ? ' err' : ''); } }

/* ── Datos ── */
let infDatos = {};       // cache por grupo
let infCfg = null;
async function datosGrupo(id, refrescar) {
  if (!refrescar && infDatos[id]) return infDatos[id];
  const r = await post({ action: 'getDatosInforme', grupo: id });
  if (r.error) throw new Error(r.error);
  infDatos[id] = r; infCfg = r.config;
  return r;
}
function activosDe(d) { return d.estudiantes.filter(e => e.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')); }
function idxPeriodo(d, p) { return d.periodos.findIndex(x => x.periodo === String(p)); }

/* ── Encabezado, pie y firmas de los documentos ── */
function encabezado(d, titulo, badge) {
  const c = d.config || {};
  const logo = c.logo || 'icon-192.png';   // logo del colegio que subió el docente para este año
  return `<div class="cab"><img src="${logo}" alt="">
    <div class="cab-t"><b>${escapar(c.institucion || 'Informe académico')}</b>
      <span>${escapar(c.area || '')}${c.area ? ' — ' : ''}${escapar(d.grupo.asignatura || '')} · ${escapar(titulo)}</span>
      <small>Generado el ${fechaHoy()}${c.ciudad ? ' · ' + escapar(c.ciudad) : ''}</small></div>
    ${badge || ''}</div>`;
}
function badge(n, etiqueta) { const v = nivelDe(n); return `<div class="badge" style="background:${v.c}"><b>${d1(n)}</b><span>${escapar(etiqueta)}</span></div>`; }
function ficha(pares) { return '<div class="ficha">' + pares.map(([l, v]) => `<div><span>${escapar(l)}</span><b>${escapar(v)}</b></div>`).join('') + '</div>'; }
function firmas(izq, der) {
  const nm = x => x ? escapar(x) : '&nbsp;';
  return `<div class="firmas"><div><div class="nm">${nm(izq.nombre)}</div><div class="ln"></div><span>${escapar(izq.rol)}</span></div>
    <div><div class="nm">${nm(der.nombre)}</div><div class="ln"></div><span>${escapar(der.rol)}</span></div></div>`;
}
function pie() { return '<div class="pie">Informe generado automáticamente con reglas predefinidas y revisado por el docente. HBMol.</div>'; }
function conteoHtml(a) {
  if (!a) return '<p class="nota-p">La asistencia de este periodo aparece cuando el periodo empieza (con fechas o al marcar el fin del anterior).</p>';
  return `<div class="conteo"><div><b>${a.clases}</b><span>Clases</span></div><div class="ok"><b>${a.asistencias}</b><span>Asistencias</span></div>
    <div class="mal"><b>${a.inasistencias}</b><span>Inasistencias</span></div><div class="ret"><b>${a.retardos}</b><span>Retardos</span></div>
    <div class="eva"><b>${a.evasiones}</b><span>Evasiones</span></div><div class="jus"><b>${a.justificadas}</b><span>Justificadas</span></div></div>`;
}
const CSS_DOC = `
.hoja{background:#fff;color:#1e293b;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;font-size:12.5px;line-height:1.45;padding:22px 26px;max-width:820px;margin:0 auto 18px;border:1px solid #e2e8f2;border-radius:10px}
.hoja .cab{display:grid;grid-template-columns:auto 1fr auto;gap:14px;align-items:center;border-bottom:3px solid #1a2e5a;padding-bottom:10px;margin-bottom:12px}
.hoja .cab img{height:46px;max-width:110px;object-fit:contain}
.hoja .cab-t b{display:block;color:#1a2e5a;font-size:15px}.hoja .cab-t span{display:block;color:#475569}.hoja .cab-t small{color:#94a3b8}
.hoja .badge{border-radius:8px;padding:6px 12px;text-align:center;color:#fff;min-width:74px}.hoja .badge b{display:block;font-size:22px}.hoja .badge span{font-size:10px;text-transform:uppercase;letter-spacing:.04em}
.hoja .ficha{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));border:1px solid #e2e8f2;border-radius:8px;margin-bottom:12px;overflow:hidden}
.hoja .ficha div{padding:6px 10px;border-right:1px solid #e2e8f2}.hoja .ficha span{display:block;font-size:10px;text-transform:uppercase;color:#64748b}.hoja .ficha b{font-size:12.5px}
.hoja h4{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#1a2e5a;border-bottom:2px solid #1a2e5a;padding-bottom:3px;margin:16px 0 8px}
.hoja table{width:100%;border-collapse:collapse;margin-bottom:6px}
.hoja th{background:#1a2e5a;color:#fff;font-size:10.5px;text-transform:uppercase;padding:5px 7px;text-align:left}
.hoja td{padding:5px 7px;border-bottom:1px solid #e2e8f2;vertical-align:top}
.hoja td.n,.hoja th.n{text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap}
.hoja tr.cat td{background:#f1f5f9;font-weight:600}
.hoja tr.tot td{background:#1a2e5a;color:#fff;font-weight:700}
.hoja tr.alerta td{background:#fff5f5}
.hoja .chip{display:inline-block;border-radius:4px;padding:1px 7px;font-weight:700;min-width:34px;text-align:center}
.hoja td.niv{background:#faf5ff}.hoja th.sub{font-size:9.5px;padding:3px 5px;background:#243870}
.hoja .conteo{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin:6px 0}
.hoja .conteo div{border:1px solid #e2e8f2;border-radius:7px;text-align:center;padding:5px}
.hoja .conteo b{display:block;font-size:16px}.hoja .conteo span{font-size:9.5px;text-transform:uppercase;color:#64748b}
.hoja .conteo .ok b{color:#166534}.hoja .conteo .mal b{color:#991b1b}.hoja .conteo .ret b{color:#c2410c}.hoja .conteo .eva b{color:#0e7490}.hoja .conteo .jus b{color:#6d28d9}
.hoja .analisis{background:#f8fafc;border-left:4px solid #1a2e5a;border-radius:0 8px 8px 0;padding:8px 12px}
.hoja .analisis p{margin:0 0 5px}
.hoja .obs{border:1px solid #e2e8f2;border-radius:8px;min-height:56px;padding:8px 12px;color:#475569;font-style:italic}
.hoja .firmas{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:26px}
.hoja .firmas div{text-align:center}.hoja .firmas .nm{font-weight:700;font-size:11.5px;margin-bottom:26px}.hoja .firmas .ln{border-top:1.5px solid #1e293b;margin:0 14px 3px}.hoja .firmas span{font-size:10px;text-transform:uppercase;color:#64748b}
.hoja .pie{text-align:center;font-size:10px;color:#94a3b8;margin-top:14px;border-top:1px solid #e2e8f2;padding-top:6px}
.hoja .nota-p{font-size:11px;color:#64748b;margin:4px 0}
.hoja td.firma{min-width:170px}
.citas{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.cita{border:1px dashed #94a3b8;border-radius:8px;padding:10px;break-inside:avoid;font-size:11.5px}
.cita b.t{color:#1a2e5a}.cita .qrs{display:flex;gap:10px;margin-top:6px}.cita .qr{width:64px;height:64px}.cita .qr svg{width:100%;height:100%}
@media print{.hoja{border:0;border-radius:0;margin:0;padding:0;max-width:none;page-break-after:always}.hoja:last-child{page-break-after:auto}}
`;

/* ── Vista previa con «Revisado por el docente» ── */
let docActual = null;   // {titulo, html}
function mostrarDocumento(titulo, html) {
  docActual = { titulo, html };
  document.getElementById('infPanel').classList.add('hidden');
  const v = document.getElementById('infVista');
  v.classList.remove('hidden');
  v.innerHTML = `<div class="card row inf-barra">
      <button class="btn sec" onclick="cerrarDocumento()">← Volver</button>
      <label class="muted"><input type="checkbox" id="chkRevisado" onchange="document.getElementById('btnImprimir').disabled=!this.checked"> Revisé este documento</label>
      <button class="btn" id="btnImprimir" disabled onclick="imprimirDocumento()">🖨 Imprimir o guardar PDF</button>
    </div><div id="infDoc">${html}</div>`;
  window.scrollTo(0, 0);
}
function cerrarDocumento() {
  document.getElementById('infVista').classList.add('hidden');
  document.getElementById('infPanel').classList.remove('hidden');
}
// Las imágenes van incrustadas: la ventana de impresión no siempre alcanza a cargarlas por URL.
const _img64 = {};
async function imagenComoDato(src) {
  if (_img64[src]) return _img64[src];
  const b = await (await fetch(src)).blob();
  _img64[src] = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(src); fr.readAsDataURL(b); });
  return _img64[src];
}
async function incrustarImagenes(html) {
  for (const src of ['icon-192.png']) {
    if (!html.includes(`src="${src}"`)) continue;
    try { html = html.split(`src="${src}"`).join(`src="${await imagenComoDato(src)}"`); } catch (e) { /* queda la URL */ }
  }
  return html;
}
async function imprimirDocumento() {
  const w = window.open('', '_blank');   // se abre ya, dentro del clic, para que el navegador no la bloquee
  if (!w) return estadoGuardado('err', 'Permite las ventanas emergentes para imprimir');
  w.document.write('<p style="font-family:sans-serif;padding:20px">Preparando…</p>');
  const html = await incrustarImagenes(docActual.html);
  w.document.open();
  w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>${escapar(docActual.titulo)}</title>
    <style>@page{size:letter;margin:1.2cm}body{margin:0}${CSS_DOC}</style></head>
    <body onload="setTimeout(function(){print()},400)">${html}</body></html>`);
  w.document.close();
}

/* ═══ INFORMES PARA PADRES ═══ */
function analisisPeriodo(e, k, d) {
  const p = e.periodos[k], frases = [];
  const np = notaPeriodo(p);
  if (np === null) return '<p>Aún no hay notas registradas en este periodo.</p>';
  const nv = nivelDe(np).t;
  frases.push(`En ${escapar(d.periodos[k].nombre)} obtuvo <b>${d1(np)}</b>, desempeño <b>${nv}</b>.` +
    (np < 3 ? ' No alcanza el mínimo de 3.0: necesita un plan de mejoramiento.' : ''));
  const bajas = p.categorias.filter(c => c.promedio !== null && c.promedio < 3);
  if (bajas.length) frases.push('Debe reforzar: ' + bajas.map(c => `${escapar(c.nombre)} (${d1(c.promedio)})`).join(', ') + '.');
  const altas = p.categorias.filter(c => c.promedio !== null && c.promedio >= 4);
  if (altas.length) frases.push('Se destaca en: ' + altas.map(c => escapar(c.nombre)).join(', ') + '.');
  const ne = p.categorias.flatMap(c => c.actividades.filter(a => a.nota === 'NE').map(a => a.nombre));
  if (ne.length) frases.push(`No entregó ${ne.length} actividad${ne.length !== 1 ? 'es' : ''}: ${ne.map(escapar).join(', ')}. Cada una cuenta como 0.`);
  if (p.nivelacion !== null) frases.push(`Presentó nivelación: la nota del periodo pasó de ${d1(p.calculada)} a ${d1(p.nivelacion)}.`);
  const a = e.asistencia.periodos[k];
  if (a && (a.inasistencias || a.evasiones)) frases.push(`Registra ${a.inasistencias} inasistencia${a.inasistencias !== 1 ? 's' : ''}` + (a.evasiones ? ` y ${a.evasiones} evasi${a.evasiones !== 1 ? 'ones' : 'ón'}` : '') + ' en el periodo.');
  return frases.map(f => `<p>${f}</p>`).join('');
}

function hojaPeriodo(d, e, k, obs) {
  const p = e.periodos[k], per = d.periodos[k], c = d.config || {};
  const filas = p.categorias.map(cat => `<tr class="cat"><td>${escapar(cat.nombre)} (${cat.peso}%)</td><td class="n">${d1(cat.promedio)}</td></tr>` +
    cat.actividades.map(a => `<tr><td style="padding-left:20px">${escapar(a.nombre)}</td><td class="n">${a.nota === null ? '—' : a.nota === 'NE' ? 'No entregó' : d1(a.nota)}</td></tr>`).join('')).join('');
  return `<div class="hoja">${encabezado(d, 'Informe del ' + per.nombre, badge(notaPeriodo(p), 'Nota del periodo'))}
    ${ficha([['Estudiante', e.nombre], ['Código', e.codigo || '—'], ['Curso', d.grupo.curso], ['Periodo', per.nombre], ['Docente', c.docente || '—']])}
    <h4>1. Notas del periodo</h4>
    ${p.categorias.length ? `<table><thead><tr><th>Categoría y actividad</th><th class="n">Nota</th></tr></thead><tbody>${filas}
      <tr class="tot"><td>Definitiva calculada</td><td class="n">${d1(p.calculada)}</td></tr>
      ${p.nivelacion !== null ? `<tr class="tot"><td>Nivelación (es la nota que cuenta)</td><td class="n">${d1(p.nivelacion)}</td></tr>` : ''}
      </tbody></table><p class="nota-p">Cada categoría promedia sus actividades (NE cuenta como 0). La definitiva pondera las categorías por su porcentaje y se trunca a un decimal.</p>`
      : '<p class="nota-p">Este periodo aún no tiene actividades.</p>'}
    <h4>2. Asistencia del periodo</h4>${conteoHtml(e.asistencia.periodos[k])}
    <h4>3. Seguimiento</h4><div class="analisis">${analisisPeriodo(e, k, d)}</div>
    <h4>4. Observaciones del docente</h4><div class="obs">${obs ? escapar(obs) : 'Sin observaciones.'}</div>
    ${firmas({ nombre: e.nombre, rol: 'Estudiante / acudiente' }, { nombre: c.docente, rol: 'Docente' })}${pie()}</div>`;
}

function textoResultadoAnio(e, d) {
  const a = e.acumulado, fr = [];
  if (a === null) return '<p>Aún no hay notas registradas.</p>';
  fr.push(a >= 3
    ? `Con una nota final de <b>${d1(a)}</b> (desempeño ${nivelDe(a).t}), <b>logró los mínimos necesarios para la aprobación de la asignatura</b>.`
    : `Con una nota final de <b>${d1(a)}</b> (menor a 3.0), <b>no logró los mínimos necesarios para la aprobación de la asignatura</b> y debe presentarse a la <b>sustentación final</b>. Si la aprueba, obtendrá una nota de 3.0 (Art. 28.15).`);
  const niv = e.periodos.map((p, k) => p.nivelacion !== null ? `${d.periodos[k].nombre} (de ${d1(p.calculada)} a ${d1(p.nivelacion)})` : null).filter(Boolean);
  if (niv.length) fr.push('Presentó nivelación en ' + niv.map(escapar).join(', ') + '.');
  const aj = e.periodos.map((p, k) => p.ajustada ? d.periodos[k].nombre : null).filter(Boolean);
  if (aj.length) fr.push('* En ' + aj.map(escapar).join(' y ') + ' la nota queda en 3.0 porque a un periodo en Bajo le siguió uno en Alto o Superior (parágrafo 1 del Art. 28.5).');
  const sin = e.periodos.filter(p => p.efectiva === null).length;
  if (sin) fr.push(`${sin} periodo${sin !== 1 ? 's' : ''} sin notas: la nota final promedia solo los periodos registrados.`);
  const t = e.asistencia.anio;
  if (t.inasistencias || t.evasiones) fr.push(`En el año registra ${t.inasistencias} inasistencia${t.inasistencias !== 1 ? 's' : ''}` + (t.evasiones ? ` y ${t.evasiones} evasi${t.evasiones !== 1 ? 'ones' : 'ón'}` : '') + '.');
  return fr.map(f => `<p>${f}</p>`).join('');
}
// Nota que cuenta, sin tachados: la marca N (nivelación) o * (Art. 28.5) dice de dónde sale.
function celdaEfectiva(p) {
  if (p.efectiva === null) return '—';
  return chip(p.efectiva) + (p.ajustada ? '<sup>*</sup>' : p.nivelacion !== null ? '<sup>N</sup>' : '');
}
// Cada periodo en dos casillas: la nota real (calculada) y la nivelada.
// «Nivelada» lleva la nota de nivelación (N) o el 3.0 del Art. 28.5 (*); vacía si no aplica.
// anual = false: en un informe del periodo no se aplica el Art. 28.5.
function celdasRealNivelada(p, anual) {
  const real = p.calculada === null ? '—' : chip(p.calculada);
  let niv = '';
  if (anual && p.ajustada) niv = chip(3) + '<sup>*</sup>';
  else if (p.nivelacion !== null) niv = chip(p.nivelacion) + '<sup>N</sup>';
  return `<td class="n">${real}</td><td class="n niv">${niv}</td>`;
}
function cabeceraRealNivelada(periodos) {
  return {
    fila1: periodos.map(p => `<th class="n" colspan="2">${escapar(p.nombre)}</th>`).join(''),
    fila2: periodos.map(() => '<th class="n sub">Real</th><th class="n sub">Nivelada</th>').join('')
  };
}
function hojaFinal(d, e, obs) {
  const c = d.config || {};
  const filas = e.periodos.map((p, k) => `<tr><td><b>${escapar(d.periodos[k].nombre)}</b></td><td class="n">${d1(p.calculada)}</td>
    <td class="n">${p.nivelacion === null ? (p.calculada === null ? '—' : 'No aplica') : d1(p.nivelacion)}</td><td class="n">${celdaEfectiva(p)}</td><td>${p.efectiva === null ? 'Sin notas' : nivelDe(p.efectiva).t}</td></tr>`).join('');
  const asis = e.asistencia.periodos.map((a, k) => a ? `<tr><td>${escapar(d.periodos[k].nombre)}</td><td class="n">${a.clases}</td><td class="n">${a.asistencias}</td><td class="n">${a.inasistencias}</td><td class="n">${a.retardos}</td><td class="n">${a.evasiones}</td><td class="n">${a.justificadas}</td></tr>` : '').join('');
  const t = e.asistencia.anio;
  return `<div class="hoja">${encabezado(d, 'Informe final de año ' + d.anio, badge(e.acumulado, 'Nota final'))}
    ${ficha([['Estudiante', e.nombre], ['Código', e.codigo || '—'], ['Curso', d.grupo.curso], ['Año', d.anio], ['Docente', c.docente || '—']])}
    <h4>1. Resultados por periodo</h4>
    <table><thead><tr><th>Periodo</th><th class="n">Nota del periodo</th><th class="n">Nivelación</th><th class="n">Nota que cuenta</th><th>Desempeño</th></tr></thead>
      <tbody>${filas}<tr class="tot"><td colspan="3">NOTA FINAL DEL AÑO (${textoPesos(d.periodos)})</td><td class="n">${d1(e.acumulado)}</td><td>${nivelDe(e.acumulado).t}</td></tr></tbody></table>
    <h4>2. Asistencia del año</h4>
    <table><thead><tr><th>Periodo</th><th class="n">Clases</th><th class="n">Asistencias</th><th class="n">Inasistencias</th><th class="n">Retardos</th><th class="n">Evasiones</th><th class="n">Justificadas</th></tr></thead>
      <tbody>${asis}<tr class="tot"><td>Total del año</td><td class="n">${t.clases}</td><td class="n">${t.asistencias}</td><td class="n">${t.inasistencias}</td><td class="n">${t.retardos}</td><td class="n">${t.evasiones}</td><td class="n">${t.justificadas}</td></tr></tbody></table>
    <h4>3. Resultado del año</h4><div class="analisis">${textoResultadoAnio(e, d)}</div>
    <h4>4. Observaciones del docente</h4><div class="obs">${obs ? escapar(obs) : 'Sin observaciones.'}</div>
    ${firmas({ nombre: e.nombre, rol: 'Estudiante / acudiente' }, { nombre: c.docente, rol: 'Docente' })}${pie()}</div>`;
}

/* ═══ DIRECCIÓN DE GRUPO ═══ */
function resumenNotas(vals) {
  const con = vals.filter(v => v !== null);
  const prom = con.length ? con.reduce((a, b) => a + b, 0) / con.length : null;
  const niveles = { Superior: 0, Alto: 0, 'Básico': 0, Bajo: 0 };
  con.forEach(v => niveles[nivelDe(v).t]++);
  return { con: con.length, prom, aprob: con.filter(v => v >= 3).length, reprob: con.filter(v => v < 3).length, niveles };
}
function tablaNiveles(r) {
  return `<table><thead><tr><th>Desempeño</th><th class="n">Estudiantes</th></tr></thead><tbody>${Object.keys(r.niveles).map(k => {
    const v = nivelDe(k === 'Superior' ? 5 : k === 'Alto' ? 4.2 : k === 'Básico' ? 3.5 : 1);
    return `<tr><td><span class="chip" style="background:${v.bg};color:${v.c}">${k}</span></td><td class="n">${r.niveles[k]}</td></tr>`;
  }).join('')}</tbody></table>`;
}
function hojaGrupoPeriodo(d, k) {
  const c = d.config || {}, est = activosDe(d), per = d.periodos[k];
  const r = resumenNotas(est.map(e => notaPeriodo(e.periodos[k])));
  const filas = est.map((e, i) => {
    const p = e.periodos[k], a = e.asistencia.periodos[k];
    const np = notaPeriodo(p);
    return `<tr class="${np !== null && np < 3 ? 'alerta' : ''}"><td class="n">${i + 1}</td><td>${escapar(e.nombre)}</td>${celdasRealNivelada(p, false)}<td>${np === null ? '—' : nivelDe(np).t}</td>
      <td class="n">${a ? a.asistencias : '—'}</td><td class="n">${a ? a.inasistencias : '—'}</td><td class="n">${a ? a.retardos : '—'}</td><td class="n">${a ? a.evasiones : '—'}</td></tr>`;
  }).join('');
  return `<div class="hoja">${encabezado(d, 'Informe de grupo · ' + per.nombre, badge(r.prom === null ? null : Math.floor(r.prom * 10 + 1e-7) / 10, 'Promedio'))}
    ${ficha([['Curso', d.grupo.nombre], ['Periodo', per.nombre], ['Estudiantes', est.length], ['Aprobando', r.aprob + ' de ' + r.con], ['Docente', c.docente || '—']])}
    <h4>1. Distribución por desempeño</h4>${tablaNiveles(r)}
    <h4>2. Detalle por estudiante</h4>
    <table><thead><tr><th class="n">#</th><th>Estudiante</th><th class="n">Real</th><th class="n">Nivelada</th><th>Desempeño</th><th class="n">Asis.</th><th class="n">Inas.</th><th class="n">Ret.</th><th class="n">Eva.</th></tr></thead><tbody>${filas}</tbody></table>
    <p class="nota-p">Real = nota calculada del periodo. Nivelada = nota de la nivelación (N), que es la que cuenta. Filas resaltadas: nota del periodo menor a 3.0. Asis./Inas./Ret./Eva. = asistencias, inasistencias, retardos y evasiones del periodo.</p>
    <h4>3. Observaciones del director de grupo</h4><div class="obs">&nbsp;</div>
    ${firmas({ nombre: '', rol: 'Director de grupo' }, { nombre: c.docente, rol: 'Docente' })}${pie()}</div>`;
}
function hojaFinalCurso(d) {
  const c = d.config || {}, est = activosDe(d);
  const r = resumenNotas(est.map(e => e.acumulado));
  const filas = est.map((e, i) => {
    const t = e.asistencia.anio;
    return `<tr class="${e.acumulado !== null && e.acumulado < 3 ? 'alerta' : ''}"><td class="n">${i + 1}</td><td>${escapar(e.nombre)}</td>${e.periodos.map(p => celdasRealNivelada(p, true)).join('')}
      <td class="n"><b>${d1(e.acumulado)}</b></td><td class="n">${t.inasistencias}</td><td class="n">${t.evasiones}</td>
      <td>${e.acumulado === null ? '—' : e.acumulado >= 3 ? 'Aprobó' : 'Debe sustentar'}</td></tr>`;
  }).join('');
  return `<div class="hoja">${encabezado(d, 'Informe final del curso ' + d.anio, badge(r.prom === null ? null : Math.floor(r.prom * 10 + 1e-7) / 10, 'Promedio'))}
    ${ficha([['Curso', d.grupo.nombre], ['Año', d.anio], ['Estudiantes', est.length], ['Aprobaron', r.aprob + ' de ' + r.con], ['Deben sustentar', r.reprob]])}
    <h4>1. Distribución por desempeño final</h4>${tablaNiveles(r)}
    <h4>2. Resultados por estudiante</h4>
    <table><thead><tr><th class="n" rowspan="2">#</th><th rowspan="2">Estudiante</th>${cabeceraRealNivelada(d.periodos).fila1}<th class="n" rowspan="2">Final</th><th class="n" rowspan="2">Inas.</th><th class="n" rowspan="2">Eva.</th><th rowspan="2">Resultado</th></tr><tr>${cabeceraRealNivelada(d.periodos).fila2}</tr></thead><tbody>${filas}</tbody></table>
    <p class="nota-p">Real = nota calculada. Nivelada: N = nota de la nivelación; * = sube a 3.0 por el parágrafo 1 del Art. 28.5. Cuando hay nota nivelada, es la que cuenta. Final = ${textoPesos(d.periodos)}, truncado a un decimal. Inas./Eva. = inasistencias y evasiones del año.</p>
    <h4>3. Observaciones de la comisión de evaluación</h4><div class="obs">&nbsp;</div>
    ${firmas({ nombre: '', rol: 'Director de grupo' }, { nombre: c.docente, rol: 'Docente' })}${pie()}</div>`;
}
function hojaSustentacion(d) {
  const c = d.config || {};
  const deben = activosDe(d).filter(e => e.acumulado !== null && e.acumulado < 3);
  const filas = deben.map((e, i) => `<tr><td class="n">${i + 1}</td><td>${escapar(e.nombre)}</td>${e.periodos.map(p => celdasRealNivelada(p, true)).join('')}<td class="n"><b>${d1(e.acumulado)}</b></td></tr>`).join('');
  return `<div class="hoja">${encabezado(d, 'Sustentación final ' + d.anio, '')}
    ${ficha([['Curso', d.grupo.nombre], ['Deben sustentar', deben.length], ['Docente', c.docente || '—']])}
    <h4>1. Estudiantes que deben presentar sustentación final</h4>
    ${deben.length ? `<table><thead><tr><th class="n" rowspan="2">#</th><th rowspan="2">Estudiante</th>${cabeceraRealNivelada(d.periodos).fila1}<th class="n" rowspan="2">Acumulado</th></tr><tr>${cabeceraRealNivelada(d.periodos).fila2}</tr></thead><tbody>${filas}</tbody></table>
      <p class="nota-p">Real = nota calculada. Nivelada: N = nivelación; * = 3.0 por el parágrafo 1 del Art. 28.5.</p>` : '<p>Ningún estudiante debe presentar sustentación.</p>'}
    <h4>2. Regla</h4><div class="analisis"><p>Quien tenga <b>nota acumulada menor a 3.0</b> (${textoPesos(d.periodos)}) no logró los mínimos necesarios para la aprobación de la asignatura y debe presentarse a la <b>sustentación final</b>. Quien la apruebe obtendrá una nota de <b>3.0</b> (Art. 28.15).</p></div>
    ${firmas({ nombre: '', rol: 'Coordinación académica' }, { nombre: c.docente, rol: 'Docente' })}${pie()}</div>`;
}
function svgQr(url) { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 2, margin: 0, scalable: true }); }
async function hojaCitaciones(d) {
  const deben = activosDe(d).filter(e => e.acumulado !== null && e.acumulado < 3);
  if (!deben.length) return null;
  let qrs = '';
  try {
    await cargarLib('qr');
    const herr = ENLACES_STICKER[String(d.grupo.curso).slice(0, 2)];
    qrs = '<div class="qrs">' + [ENLACES_STICKER.sitio, herr].filter(Boolean).map(l => `<div><div class="qr">${svgQr(l.url)}</div><small>${escapar(l.nombre)}</small></div>`).join('') + '</div>';
  } catch (e) { /* sin QR si no carga la librería */ }
  return `<div class="hoja">${encabezado(d, 'Citaciones a sustentación final', '')}<div class="citas">` + deben.map(e => `
    <div class="cita"><b class="t">Citación a sustentación final · ${escapar(d.grupo.nombre)}</b>
      <p><b>${escapar(e.nombre)}</b><br>Nota acumulada: <b>${d1(e.acumulado)}</b></p>
      <p>Tu nota acumulada es menor a 3.0: no lograste los mínimos necesarios para la aprobación de la asignatura y debes presentarte a la sustentación final. Si la apruebas, tu nota será 3.0. Prepárate con el material de repaso.</p>
      <p>Fecha: ________________ &nbsp; Firma del acudiente: ____________________</p>${qrs}</div>`).join('') + '</div></div>';
}
function hojaActa(d) {
  const c = d.config || {}, est = activosDe(d);
  const filas = est.map((e, i) => `<tr><td class="n">${i + 1}</td><td>${escapar(e.nombre)}</td><td class="n">${escapar(e.codigo || '')}</td>${e.periodos.map(p => `<td class="n">${d1(p.calculada)}</td><td class="n niv">${p.ajustada ? '3.0*' : p.nivelacion !== null ? d1(p.nivelacion) + 'N' : ''}</td>`).join('')}
    <td class="n"><b>${d1(e.acumulado)}</b></td><td>${e.acumulado === null ? '—' : e.acumulado >= 3 ? 'Aprobó' : 'Sustentación'}</td><td class="firma"></td></tr>`).join('');
  return `<div class="hoja">${encabezado(d, 'Acta de notas ' + d.anio, '')}
    ${ficha([['Curso', d.grupo.nombre], ['Año', d.anio], ['Estudiantes', est.length], ['Docente', c.docente || '—']])}
    <table><thead><tr><th class="n" rowspan="2">#</th><th rowspan="2">Estudiante</th><th class="n" rowspan="2">Código</th>${cabeceraRealNivelada(d.periodos).fila1}<th class="n" rowspan="2">Final</th><th rowspan="2">Resultado</th><th rowspan="2">Firma del estudiante</th></tr><tr>${cabeceraRealNivelada(d.periodos).fila2}</tr></thead><tbody>${filas}</tbody></table>
    <p class="nota-p">Notas con un decimal, truncadas. Real = nota calculada. Nivelada: N = nivelación; * = 3.0 por el parágrafo 1 del Art. 28.5. Si hay nota nivelada, es la que cuenta.</p>
    ${firmas({ nombre: '', rol: 'Director de grupo' }, { nombre: c.docente, rol: 'Docente' })}${pie()}</div>`;
}
function hojaConsolidado(d, k) {
  const est = activosDe(d), titulo = k < 0 ? 'Consolidado de asistencia del año' : 'Consolidado de asistencia · ' + d.periodos[k].nombre;
  const filas = est.map((e, i) => {
    const a = k < 0 ? e.asistencia.anio : e.asistencia.periodos[k];
    if (!a) return `<tr><td class="n">${i + 1}</td><td>${escapar(e.nombre)}</td><td colspan="6" class="n">Sin fechas del periodo</td></tr>`;
    return `<tr class="${a.inasistencias >= 5 ? 'alerta' : ''}"><td class="n">${i + 1}</td><td>${escapar(e.nombre)}</td><td class="n">${a.clases}</td><td class="n">${a.asistencias}</td><td class="n">${a.inasistencias}</td><td class="n">${a.retardos}</td><td class="n">${a.evasiones}</td><td class="n">${a.justificadas}</td></tr>`;
  }).join('');
  return `<div class="hoja">${encabezado(d, titulo, '')}
    <table><thead><tr><th class="n">#</th><th>Estudiante</th><th class="n">Clases</th><th class="n">Asistencias</th><th class="n">Inasistencias</th><th class="n">Retardos</th><th class="n">Evasiones</th><th class="n">Justificadas</th></tr></thead><tbody>${filas}</tbody></table>
    <p class="nota-p">Filas resaltadas: 5 o más inasistencias.</p>${pie()}</div>`;
}
function hojaStickers(d, lista) {
  const herr = ENLACES_STICKER[String(d.grupo.curso).slice(0, 2)], sitio = ENLACES_STICKER.sitio;
  const bloque = l => `<div class="lk"><div class="qr">${svgQr(l.url)}</div><div><b>${escapar(l.nombre)}</b><br><span>${escapar(l.desc)}</span><br><span class="u">${escapar(l.url.replace(/^https:\/\//, ''))}</span></div></div>`;
  const qrH = herr ? bloque(herr) : '', qrS = bloque(sitio);
  return `<style>.st-grid{display:grid;grid-template-columns:repeat(2,9.7cm);grid-auto-rows:5cm;gap:.15cm;justify-content:center}
    .st{border:1px dashed #9aa6bd;border-radius:3mm;padding:2.5mm 3mm;display:flex;flex-direction:column;gap:1.2mm;break-inside:avoid;overflow:hidden;font-family:system-ui,sans-serif;color:#1e293b;background:#fff}
    .st .hd{display:flex;align-items:center;gap:2mm;font-size:7.5pt;color:#1a2e5a}.st .hd img{width:6mm;height:6mm;border-radius:1.5mm}.st .hd b{margin-left:auto}
    .st .nm{font-size:11pt;font-weight:700;line-height:1.15;max-height:2.4em;overflow:hidden}.st .cd{font-size:9pt}.st .cd b{font-family:'Courier New',monospace;font-size:13pt;letter-spacing:1pt}
    .st .lks{display:flex;gap:3mm;margin-top:auto}.st .lk{flex:1;display:flex;gap:1.8mm;align-items:center;min-width:0;font-size:6.5pt;line-height:1.25}
    .st .qr{width:16mm;height:16mm;flex:none}.st .qr svg{width:100%;height:100%}.st .u{color:#55657f;overflow-wrap:anywhere}
    @media print{@page{size:letter;margin:1cm}}</style>
    <div class="st-grid">${lista.map(e => `<div class="st"><div class="hd"><img src="icon-192.png" alt=""><span>HBMol · ${escapar(d.grupo.asignatura || '')} ${escapar(d.anio)}</span><b>Curso ${escapar(d.grupo.curso)}</b></div>
      <div class="nm">${escapar(e.nombre)}</div><div class="cd">Código: <b>${escapar(e.codigo || '—')}</b></div><div class="lks">${qrH}${qrS}</div></div>`).join('')}</div>`;
}

/* ═══ EXPORTES ═══ */
function textoSistematizadora(d, k) {
  return activosDe(d).map(e => e.nombre + '\t' + (notaPeriodo(e.periodos[k]) === null ? '0.0' : d1(notaPeriodo(e.periodos[k])))).join('\n');
}
function csvNotasPeriodo(d, k) {
  const cats = d.estructura[d.periodos[k].periodo] || [];
  const cols = cats.flatMap(c => c.actividades.map(a => ({ c, a })));
  let csv = ['Código', 'Estudiante', ...cols.map(x => x.a), ...cats.map(c => 'Prom. ' + c.nombre + ' (' + c.peso + '%)'), 'Definitiva', 'Nivelación', 'Nota que cuenta'].map(csvCampo).join(',') + '\n';
  activosDe(d).forEach(e => {
    const p = e.periodos[k];
    const val = {}; p.categorias.forEach(c => c.actividades.forEach(a => val[a.nombre] = a.nota));
    const proms = cats.map(c => { const pc = p.categorias.find(x => x.nombre === c.nombre); return pc ? d1(pc.promedio) : '—'; });
    csv += [e.codigo, e.nombre, ...cols.map(x => val[x.a] === undefined || val[x.a] === null ? '' : d1(val[x.a])), ...proms, d1(p.calculada), p.nivelacion === null ? '' : d1(p.nivelacion), d1(notaPeriodo(p))].map(csvCampo).join(',') + '\n';
  });
  return csv;
}

/* ═══ PANEL DEL MÓDULO ═══ */
function renderInformes() {
  const g = grupoActual();
  const p = document.getElementById('infPanel');
  if (!g) { p.innerHTML = '<div class="card muted">Primero crea un curso en «Cursos».</div>'; return; }
  const est = ordenar(activos());
  const perOpts = periodos.map(x => `<option value="${x.periodo}" ${x.periodo === periodo ? 'selected' : ''}>${escapar(x.nombre)}</option>`).join('');
  p.innerHTML = `
    <div class="card" id="infAlertas"><h3 class="inf-t">Alertas del curso</h3><p class="muted">Cargando…</p></div>
    <div class="card">
      <h3 class="inf-t">Para padres · un estudiante</h3>
      <div class="row"><select id="infEst" aria-label="Estudiante" style="flex:1;min-width:200px"><option value="">— Elige un estudiante —</option>${est.map(e => `<option value="${e.id}">${escapar(e.nombre)}</option>`).join('')}</select>
        <select id="infPer" aria-label="Periodo" onchange="pintarAlertas()">${perOpts}</select></div>
      <textarea id="infObs" rows="2" style="width:100%;margin-top:8px" placeholder="Observaciones del docente (opcional)"></textarea>
      <div class="inf-btns">
        <button class="btn" onclick="infIndividual('periodo')">📄 Informe del periodo</button>
        <button class="btn sec" onclick="infIndividual('final')">🎓 Informe final de año</button>
        <button class="btn sec" onclick="infStickers(true)">🏷 Sticker de este estudiante</button>
      </div>
    </div>
    <div class="card">
      <h3 class="inf-t">Curso ${escapar(nombreGrupo(g))} · dirección de grupo</h3>
      <div class="inf-btns">
        <button class="btn sec" onclick="infCurso('grupo')">📊 Informe de grupo del periodo</button>
        <button class="btn sec" onclick="infCurso('final')">🎓 Informe final del curso</button>
        <button class="btn sec" onclick="infCurso('sustentacion')">⚠ Sustentación final</button>
        <button class="btn sec" onclick="infCurso('citaciones')">✉ Citaciones a sustentación</button>
        <button class="btn sec" onclick="infCurso('acta')">✍ Acta de notas y firmas</button>
        <button class="btn sec" onclick="infCurso('consolidado')">📋 Consolidado de asistencia</button>
        <button class="btn sec" onclick="infStickers(false)">🏷 Stickers del curso</button>
      </div>
      <p class="muted" style="margin:10px 0 6px">Boletines en PDF para todo el curso (un archivo por estudiante, en un ZIP):</p>
      <label class="muted"><input type="checkbox" id="chkBoletines"> Revisé las notas y la asistencia del curso</label>
      <div class="inf-btns">
        <button class="btn sec" onclick="infBoletines('periodo')">📦 Boletines del periodo</button>
        <button class="btn sec" onclick="infBoletines('final')">📦 Boletines finales</button>
      </div>
      <p class="muted" style="margin:8px 0 0">El periodo es el que elijas arriba. Consolidado: con «Año completo» abajo sale el del año.</p>
      <label class="muted"><input type="checkbox" id="chkAnioAsis"> Consolidado del año completo</label>
    </div>
    <div class="card">
      <h3 class="inf-t">Exportar</h3>
      <div class="inf-btns">
        <button class="btn sec" onclick="infSistematizadora()">📤 Sistematizadora (un decimal)</button>
        <button class="btn sec" onclick="infCsvNotas()">⬇ Notas del periodo (CSV)</button>
        <button class="btn sec" onclick="infCsvConsolidado()">⬇ Asistencia (CSV)</button>
        <button class="btn sec" onclick="infBackup()">💾 Copia de seguridad (CSV)</button>
      </div>
      <div id="infSist" class="hidden" style="margin-top:10px">
        <p class="muted" style="margin:0 0 6px">Nombre y nota del periodo con un decimal (truncado), en orden alfabético. Cópialo y pégalo en la sistematizadora.</p>
        <textarea id="infSistTxt" rows="8" style="width:100%;font-family:ui-monospace,Consolas,monospace" readonly></textarea>
        <div class="row" style="margin-top:6px"><button class="btn" onclick="copiarSist()">📋 Copiar</button><button class="btn sec" onclick="descargarSist()">⬇ Descargar CSV</button></div>
      </div>
    </div>
    <div class="card">
      <h3 class="inf-t">Todos los cursos</h3>
      <div class="inf-btns">
        <button class="btn sec" onclick="infTodos('nivelar')">📝 Lista para nivelar (periodo)</button>
        <button class="btn sec" onclick="infTodos('sustentar')">⚠ Deben sustentar (año)</button>
      </div>
    </div>
    <div class="msg" id="msgInf"></div>`;
  pintarAlertas();
}
function periodoInf() { return document.getElementById('infPer').value; }

/* ── Alertas tempranas: lo que conviene atender antes de que sea tarde ── */
async function pintarAlertas() {
  const caja = document.getElementById('infAlertas');
  if (!caja) return;
  let d;
  try { d = await datosGrupo(gid, true); } catch (e) { caja.innerHTML = '<h3 class="inf-t">Alertas del curso</h3><p class="muted">No se pudieron cargar.</p>'; return; }
  const per = document.getElementById('infPer') ? periodoInf() : periodo;
  const k = Math.max(0, idxPeriodo(d, per));
  const lista = [];
  activosDe(d).forEach(e => {
    const p = e.periodos[k], np = notaPeriodo(p), motivos = [];
    if (np !== null && np < 3) motivos.push(`nota de ${escapar(d.periodos[k].nombre)} ${d1(np)}`);
    const ne = p.categorias.reduce((a, c) => a + c.actividades.filter(x => x.nota === 'NE').length, 0);
    if (ne >= 2) motivos.push(`${ne} actividades sin entregar`);
    const t = e.asistencia.anio;
    if (t.inasistencias >= 3) motivos.push(`${t.inasistencias} inasistencias en el año`);
    if (t.evasiones >= 1) motivos.push(`${t.evasiones} evasi${t.evasiones !== 1 ? 'ones' : 'ón'}`);
    if (e.acumulado !== null && e.acumulado < 3) motivos.push(`acumulado ${d1(e.acumulado)}`);
    if (motivos.length) lista.push({ e, motivos });
  });
  caja.innerHTML = '<h3 class="inf-t">Alertas del curso</h3>' + (lista.length
    ? `<p class="muted" style="margin:0 0 6px">${lista.length} estudiante${lista.length !== 1 ? 's' : ''} para atender (periodo: ${escapar(d.periodos[k].nombre)}).</p>` +
      lista.map(x => `<div class="fila-e"><span class="nom">${escapar(x.e.nombre)}</span><span class="muted" style="text-align:right">${x.motivos.join(' · ')}</span></div>`).join('')
    : '<p class="muted" style="margin:0">Ningún estudiante con alertas: sin notas bajas, sin 3 o más inasistencias, sin evasiones y sin varias actividades sin entregar.</p>');
}
async function conDatos(fn) {
  msgInf('Preparando…');
  try { const d = await datosGrupo(gid, true); msgInf(''); return await fn(d); }
  catch (e) { msgInf('No se pudieron cargar los datos: ' + (e.message || 'revisa la conexión'), true); }
}
function infIndividual(tipo) {
  const id = document.getElementById('infEst').value;
  if (!id) return msgInf('Elige un estudiante', true);
  const obs = document.getElementById('infObs').value.trim(), per = periodoInf();
  conDatos(d => {
    const e = d.estudiantes.find(x => x.id === id);
    if (!e) return msgInf('No se encontró el estudiante', true);
    const k = idxPeriodo(d, per);
    mostrarDocumento(tipo === 'final' ? 'Informe final ' + e.nombre : 'Informe ' + e.nombre, tipo === 'final' ? hojaFinal(d, e, obs) : hojaPeriodo(d, e, k, obs));
  });
}
function infCurso(tipo) {
  const per = periodoInf();
  conDatos(async d => {
    const k = idxPeriodo(d, per);
    if (tipo === 'grupo') return mostrarDocumento('Informe de grupo ' + d.grupo.nombre, hojaGrupoPeriodo(d, k));
    if (tipo === 'final') return mostrarDocumento('Informe final ' + d.grupo.nombre, hojaFinalCurso(d));
    if (tipo === 'sustentacion') return mostrarDocumento('Sustentación ' + d.grupo.nombre, hojaSustentacion(d));
    if (tipo === 'acta') return mostrarDocumento('Acta de notas ' + d.grupo.nombre, hojaActa(d));
    if (tipo === 'consolidado') return mostrarDocumento('Consolidado ' + d.grupo.nombre, hojaConsolidado(d, document.getElementById('chkAnioAsis').checked ? -1 : k));
    if (tipo === 'citaciones') {
      const h = await hojaCitaciones(d);
      if (!h) return msgInf('Ningún estudiante debe presentar sustentación', false);
      return mostrarDocumento('Citaciones ' + d.grupo.nombre, h);
    }
  });
}
async function infStickers(uno) {
  const id = document.getElementById('infEst').value;
  if (uno && !id) return msgInf('Elige un estudiante', true);
  conDatos(async d => {
    try { await cargarLib('qr'); } catch (e) { return msgInf('No se pudo cargar el generador de QR (revisa la conexión)', true); }
    const lista = uno ? d.estudiantes.filter(e => e.id === id) : activosDe(d);
    mostrarDocumento('Stickers ' + d.grupo.nombre, hojaStickers(d, lista));
  });
}
async function infBoletines(tipo) {
  if (!document.getElementById('chkBoletines').checked) return msgInf('Marca «Revisé las notas y la asistencia del curso» antes de generar los boletines', true);
  const per = periodoInf();
  conDatos(async d => {
    try { await cargarLib('pdf'); await cargarLib('zip'); } catch (e) { return msgInf('No se pudieron cargar las librerías de PDF (revisa la conexión)', true); }
    const k = idxPeriodo(d, per), est = activosDe(d), zip = new JSZip();
    const caja = document.createElement('div'); caja.style.cssText = 'position:fixed;left:-10000px;top:0;width:820px';
    caja.innerHTML = '<style>' + CSS_DOC + '</style><div id="bolHoja"></div>';
    document.body.appendChild(caja);
    let n = 0;
    for (const e of est) {
      msgInf(`Generando boletín ${n + 1} de ${est.length}…`);
      caja.querySelector('#bolHoja').innerHTML = tipo === 'final' ? hojaFinal(d, e, '') : hojaPeriodo(d, e, k, '');
      try {
        const pdf = await html2pdf().set({ margin: 8, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'letter', orientation: 'portrait' } })
          .from(caja.querySelector('.hoja')).outputPdf('blob');
        zip.file(`${tipo === 'final' ? 'Final' : 'P' + d.periodos[k].periodo}_${d.grupo.curso}_${e.nombre.replace(/[\\/:*?"<>|]/g, '_')}.pdf`, pdf);
        n++;
      } catch (err) { console.error('boletín', err && err.message || err); }
    }
    caja.remove();
    if (!n) return msgInf('No se pudo generar ningún boletín', true);
    descargar(`Boletines_${tipo === 'final' ? 'finales_' + d.anio : 'P' + d.periodos[k].periodo}_${d.grupo.curso}.zip`, await zip.generateAsync({ type: 'blob' }));
    msgInf(`✓ ${n} boletines generados`);
  });
}
function infSistematizadora() {
  const per = periodoInf();
  conDatos(d => {
    const k = idxPeriodo(d, per);
    window._sist = { d, k };
    document.getElementById('infSistTxt').value = textoSistematizadora(d, k);
    document.getElementById('infSist').classList.remove('hidden');
    msgInf(`Sistematizadora: ${d.grupo.nombre} · ${d.periodos[k].nombre} · ${activosDe(d).length} estudiantes`);
  });
}
function copiarSist() {
  const t = document.getElementById('infSistTxt');
  (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => msgInf('¡Copiado! Pégalo en la sistematizadora'))
    .catch(() => { t.select(); document.execCommand('copy'); msgInf('Copiado'); });
}
function descargarSist() {
  const { d, k } = window._sist || {};
  if (!d) return;
  descargar(`sistematizadora_${d.grupo.curso}_P${d.periodos[k].periodo}.csv`, 'Estudiante,Nota\n' + activosDe(d).map(e => csvCampo(e.nombre) + ',' + (notaPeriodo(e.periodos[k]) === null ? '0.0' : d1(notaPeriodo(e.periodos[k])))).join('\n'));
}
function infCsvNotas() {
  const per = periodoInf();
  conDatos(d => { const k = idxPeriodo(d, per); descargar(`notas_${d.grupo.curso}_P${d.periodos[k].periodo}.csv`, csvNotasPeriodo(d, k)); msgInf('✓ CSV descargado'); });
}
function infCsvConsolidado() {
  const per = periodoInf(), anio = document.getElementById('chkAnioAsis').checked;
  conDatos(d => {
    const k = anio ? -1 : idxPeriodo(d, per);
    let csv = 'Código,Estudiante,Clases,Asistencias,Inasistencias,Retardos,Evasiones,Justificadas\n';
    activosDe(d).forEach(e => { const a = k < 0 ? e.asistencia.anio : e.asistencia.periodos[k]; csv += [e.codigo, e.nombre, ...(a ? [a.clases, a.asistencias, a.inasistencias, a.retardos, a.evasiones, a.justificadas] : ['', '', '', '', '', ''])].map(csvCampo).join(',') + '\n'; });
    descargar(`asistencia_${d.grupo.curso}_${k < 0 ? 'anio' : 'P' + d.periodos[k].periodo}.csv`, csv);
    msgInf('✓ CSV descargado');
  });
}
async function infBackup() {
  msgInf('Preparando la copia…');
  try { const r = await post({ action: 'backupCSV' }); if (r.error) throw new Error(r.error); descargar(`HBMol_respaldo_${r.anio}_${hoy()}.csv`, r.csv); msgInf('✓ Copia de seguridad descargada'); }
  catch (e) { msgInf('No se pudo descargar la copia', true); }
}
async function infTodos(tipo) {
  const per = periodoInf();
  msgInf('Cargando todos los cursos…');
  const filas = []; let ref = null;
  for (const g of gruposActivos()) {
    let d;
    try { d = await datosGrupo(g.id, true); } catch (e) { continue; }
    ref = ref || d;
    const k = idxPeriodo(d, per);
    activosDe(d).forEach(e => {
      if (tipo === 'nivelar') { const p = e.periodos[k]; const calc = p ? p.calculada : null; if (calc !== null && calc < 3) filas.push({ g: d.grupo.nombre, e, nota: calc, niv: p.nivelacion }); }
      else if (e.acumulado !== null && e.acumulado < 3) filas.push({ g: d.grupo.nombre, e, nota: e.acumulado });
    });
  }
  if (!ref) return msgInf('No se pudieron cargar los cursos', true);
  msgInf('');
  const k = idxPeriodo(ref, per);
  const titulo = tipo === 'nivelar' ? 'Estudiantes para nivelar · ' + ref.periodos[k].nombre : 'Estudiantes que deben presentar sustentación final';
  window._todos = { tipo, filas };
  const tabla = filas.length ? `<table><thead><tr><th class="n">#</th><th>Curso</th><th>Estudiante</th><th class="n">${tipo === 'nivelar' ? 'Nota calculada' : 'Acumulado'}</th>${tipo === 'nivelar' ? '<th class="n">Nivelación</th>' : ''}</tr></thead>
    <tbody>${filas.map((f, i) => `<tr><td class="n">${i + 1}</td><td>${escapar(f.g)}</td><td>${escapar(f.e.nombre)}</td><td class="n">${chip(f.nota)}</td>${tipo === 'nivelar' ? `<td class="n">${f.niv === null ? '' : d1(f.niv)}</td>` : ''}</tr>`).join('')}</tbody></table>`
    : '<p>Ningún estudiante en esta lista.</p>';
  mostrarDocumento(titulo, `<div class="hoja">${encabezado(Object.assign({}, ref, { grupo: { asignatura: 'Todos los cursos' } }), titulo, '')}${tabla}
    <p class="nota-p">${filas.length} estudiante${filas.length !== 1 ? 's' : ''}. Notas con un decimal, truncadas.</p>${pie()}</div>
    ${filas.length ? '<div class="row" style="justify-content:center"><button class="btn sec" onclick="csvTodos()">⬇ Descargar CSV</button></div>' : ''}`);
}
function csvTodos() {
  const t = window._todos; if (!t) return;
  descargar(`${t.tipo === 'nivelar' ? 'para_nivelar' : 'deben_sustentar'}_${hoy()}.csv`, 'Curso,Código,Estudiante,Nota\n' + t.filas.map(f => [f.g, f.e.codigo, f.e.nombre, d1(f.nota)].map(csvCampo).join(',')).join('\n'));
}

/* ═══ DATOS DEL COLEGIO Y DEL DOCENTE (módulo Cursos) ═══ */
let cfgLogo = '';
function pintarLogoPrev() {
  document.getElementById('cfgLogoPrev').innerHTML = cfgLogo ? `<img src="${cfgLogo}" alt="Logo del colegio">` : '<span class="muted">Sin logo</span>';
}
async function abrirConfigInformes() {
  try { const r = await post({ action: 'getConfig' }); if (!r.error) infCfg = r; } catch (e) {}
  const c = infCfg || {};
  document.getElementById('cfgInstitucion').value = c.institucion || '';
  document.getElementById('cfgDocente').value = c.docente || '';
  document.getElementById('cfgArea').value = c.area || '';
  document.getElementById('cfgCiudad').value = c.ciudad || '';
  cfgLogo = c.logo || '';
  pintarLogoPrev();
  document.getElementById('avisoCfg').innerHTML = c.propuesta
    ? '<div class="aviso">Propuesta tomada del año anterior: revísala y toca «Guardar datos» para dejarla en este año.</div>' : '';
}
// Reduce la imagen a máximo 400 × 160 px en JPEG para que quepa en una celda (≤ 45.000 caracteres).
function cargarLogoColegio(input) {
  const f = input.files && input.files[0];
  const m = document.getElementById('msgCfg');
  if (!f) return;
  const img = new Image();
  img.onload = () => {
    let esc = Math.min(1, 400 / img.width, 160 / img.height), dato = '';
    for (let intento = 0; intento < 6; intento++) {
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.width * esc)); cv.height = Math.max(1, Math.round(img.height * esc));
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
      dato = cv.toDataURL('image/jpeg', 0.85 - intento * 0.1);
      if (dato.length <= 45000) break;
      esc *= 0.8;
    }
    URL.revokeObjectURL(img.src);
    if (dato.length > 45000) { m.textContent = 'La imagen es demasiado grande; prueba con otra más sencilla'; m.className = 'msg err'; return; }
    cfgLogo = dato; pintarLogoPrev();
    m.textContent = 'Logo listo. Toca «Guardar datos» para guardarlo en este año.'; m.className = 'msg';
  };
  img.onerror = () => { m.textContent = 'No se pudo leer la imagen'; m.className = 'msg err'; };
  img.src = URL.createObjectURL(f);
  input.value = '';
}
function quitarLogoColegio() { cfgLogo = ''; pintarLogoPrev(); }
async function guardarConfigInformes() {
  const config = {
    institucion: document.getElementById('cfgInstitucion').value, docente: document.getElementById('cfgDocente').value,
    area: document.getElementById('cfgArea').value, ciudad: document.getElementById('cfgCiudad').value, logo: cfgLogo
  };
  const m = document.getElementById('msgCfg');
  try { const r = await escribir({ action: 'saveConfig', config }); infCfg = r.config; infDatos = {}; m.textContent = 'Datos guardados para este año'; m.className = 'msg'; document.getElementById('avisoCfg').innerHTML = ''; }
  catch (e) { m.textContent = e.message === 'logo_invalido' ? 'El logo no es válido o es muy grande' : 'No se guardaron los datos'; m.className = 'msg err'; }
}
