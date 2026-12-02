import {
  $, $$, esc, api, store, syncClock, hhmm, dayLong, cap, icon, houseFlag, toast, confirmModal, cartaHtml, cartaDetailHtml,
} from './common.js';

const app = $('#app');
app.classList.add('wide');
const A = { token: null, summary: null };

function session() {
  try {
    const s = JSON.parse(store.get('timo_admin') || 'null');
    if (s && s.exp > Date.now()) { A.token = s.token; return true; }
  } catch { /* nada */ }
  return false;
}

async function call(path, opts = {}) {
  try {
    return await api(path, { ...opts, token: A.token });
  } catch (e) {
    if (e.status === 401) { store.del('timo_admin'); A.token = null; render(); }
    throw e;
  }
}

const TABS = [['resumen', 'Resumen'], ['alumnos', 'Alumnos'], ['examenes', 'Exámenes'], ['carta', 'Ver una carta']];

function frame(tab, inner) {
  app.innerHTML = `<div class="bar">
    <div class="between" style="align-items:center"><span class="kicker">Despacho del desarrollador</span><button type="button" class="back" id="salir">Salir</button></div>
    <h1>TIMOs · panel de control</h1>
    <nav class="row" style="flex-wrap:wrap;gap:6px;margin-top:8px">${TABS.map(([k, l]) => `<a href="#/${k}" class="chip" style="font-size:14px;padding:6px 12px;text-decoration:none;${k === tab ? 'background:var(--gold);color:var(--plum)' : 'color:var(--cream2);border:1px solid var(--plum3)'}">${l}</a>`).join('')}
      <a href="#" id="asprof" class="chip" style="font-size:14px;padding:6px 12px;text-decoration:none;color:var(--cream2);border:1px solid var(--plum3)">Sala de Profesores (todas) ↗</a></nav>
  </div><div class="body">${inner}</div>`;
  $('#salir', app).addEventListener('click', () => { store.del('timo_admin'); A.token = null; render(); });
  $('#asprof', app).addEventListener('click', (e) => {
    e.preventDefault();
    store.set('timo_prof', JSON.stringify({ token: A.token, profesor: 'Desarrollador', exp: Date.now() + 11 * 3600 * 1000 }));
    window.open('/profesores.html', '_blank');
  });
}

function renderLogin(error = '') {
  app.classList.remove('wide');
  app.innerHTML = `<header class="night" style="padding:48px 24px 30px"><span style="color:var(--gold)">${icon('lock', 52)}</span>
    <div class="kicker">Ministerio de Magia</div><h1 class="title" style="font-size:36px">Despacho del desarrollador</h1></header>
  <form class="body" novalidate>
    <div class="field"><label class="lbl" for="pw">Contraseña</label><input class="input" id="pw" type="password" autocomplete="current-password"></div>
    ${error ? `<div class="alert err">${icon('warn', 18)}<span>${esc(error)}</span></div>` : ''}
    <button class="btn primary" type="submit">Entrar</button>
  </form>`;
  $('form', app).addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/admin/login', { method: 'POST', body: { password: $('#pw', app).value } });
      A.token = r.token;
      store.set('timo_admin', JSON.stringify({ token: r.token, exp: Date.now() + 11 * 3600 * 1000 }));
      app.classList.add('wide');
      render();
    } catch (err) { renderLogin(err.message); }
  });
}

async function getSummary() {
  A.summary = await call('/api/admin/summary');
  syncClock(A.summary.now);
  return A.summary;
}

const FASE = { preparar: 'Preparando', en_curso: 'En curso', corregir: 'Corrección' };

async function renderResumen() {
  let s;
  try { s = await getSummary(); } catch (e) { return frame('resumen', `<div class="alert err">${esc(e.message)}</div>`); }
  frame('resumen', `
    <h2 style="font-size:20px">Notas por casa</h2>
    <p class="small muted" style="margin:0">Cuántas notas de cada tipo ha sacado cada casa, para que apliques los puntos. «NP» = no presentados sin justificar, «SD» = sin derecho a examen, «ANU» = TIMO anulado.</p>
    <div class="table-wrap"><table class="data"><thead><tr><th>Casa</th><th class="c">Alumnos</th>${['E', 'S', 'A', 'I', 'D', 'T', 'NP', 'J', 'SD', 'ANU'].map((k) => `<th class="c">${k === 'J' ? 'JUS' : k}</th>`).join('')}</tr></thead>
    <tbody>${Object.entries(s.houses).map(([h, v]) => `<tr><td><span class="row" style="gap:8px">${houseFlag(h)} ${h}</span></td><td class="c">${v.alumnos}</td>${['E', 'S', 'A', 'I', 'D', 'T', 'NP', 'J', 'SD', 'ANU'].map((k) => `<td class="c">${v[k] || ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <h2 style="font-size:20px;margin-top:8px">Estado de cada examen</h2>
    <div class="table-wrap"><table class="data"><thead><tr><th>Asignatura</th><th>Profesor</th><th>Examen</th><th class="c">Preguntas</th><th class="c">Caso</th><th class="c">Alumnos</th><th class="c">Corregidos</th><th>Fase</th><th>Supletorio</th></tr></thead>
    <tbody>${s.subjects.map((x) => `<tr><td>${esc(x.nombre)}</td><td>${esc(x.profesor)}</td><td>${esc(cap(dayLong(x.opens)))} ${hhmm(x.opens)}${x.override ? ' <span class="chip warn">cambiado</span>' : ''}</td>
      <td class="c" style="color:${x.preguntas < 10 ? 'var(--wax)' : 'inherit'}">${x.preguntas}/10</td><td class="c">${x.caso ? '✓' : '<span style="color:var(--wax)">falta</span>'}</td>
      <td class="c">${x.alumnos}</td><td class="c">${x.corregidos}</td><td>${FASE[x.fase]}</td>
      <td>${x.justificados ? `${x.justificados} just. · <span style="color:${x.supPreguntas < 10 ? 'var(--wax)' : 'inherit'}">${x.supPreguntas}/10</span>${x.supCaso ? ' · caso' : ' · <span style="color:var(--wax)">sin caso</span>'}` : '—'}</td></tr>`).join('')}</tbody></table></div>`);
}

async function renderAlumnos() {
  let s;
  try { s = await getSummary(); } catch (e) { return frame('alumnos', `<div class="alert err">${esc(e.message)}</div>`); }
  const subjects = s.subjects;
  const draw = (q = '') => {
    const k = q.trim().toLowerCase();
    const rows = s.students.filter((x) => !k || x.name.toLowerCase().includes(k) || x.code.toLowerCase().includes(k));
    $('#tabla', app).innerHTML = rows.length ? `<table class="data"><thead><tr><th>Personaje</th><th>Casa</th><th>Código</th>${subjects.map((x) => `<th class="c" title="${esc(x.nombre)}">${esc(x.nombre.slice(0, 4))}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${houseFlag(x.house)}</td><td><button type="button" class="linkbtn mono" data-copy="${esc(x.code)}">${esc(x.code)}</button></td>
        ${subjects.map((sub) => `<td class="c">${esc(x.notas[sub.id] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      : '<p class="muted" style="padding:12px;margin:0">Nadie todavía.</p>';
    $$('[data-copy]', app).forEach((b) => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Código copiado'); } catch { /* nada */ } }));
  };
  frame('alumnos', `<p class="small muted" style="margin:0">${s.students.length} alumnos. Toca un código para copiarlo. «?» = sin corregir, «…» = haciendo el examen, «NP» = no presentado, «J» = justificado, «SD» = sin derecho a examen, «ANU» = anulado, «*» = nota del supletorio.</p>
    <input class="input" id="q" placeholder="Buscar por nombre o código" autocomplete="off">
    <div class="table-wrap" id="tabla"></div>`);
  draw();
  $('#q', app).addEventListener('input', (e) => draw(e.target.value));
}

async function renderExamenes() {
  let s;
  try { s = await getSummary(); } catch (e) { return frame('examenes', `<div class="alert err">${esc(e.message)}</div>`); }
  frame('examenes', `
    <div class="alert info">${icon('info', 18)}<span><strong>Simulacro:</strong> «Abrir ahora» abre ese examen (o su supletorio) en este momento durante los minutos que pongas. Después, «Volver al horario» lo deja como estaba y «Borrar exámenes» elimina lo que hicieron los alumnos en esa asignatura.</span></div>
    <div class="table-wrap"><table class="data"><thead><tr><th>Asignatura</th><th>Horario</th><th>Alumnos</th><th>Acciones</th><th>Supletorio</th></tr></thead>
    <tbody>${s.subjects.map((x) => `<tr><td>${esc(x.nombre)}</td>
      <td>${esc(cap(dayLong(x.opens)))} ${hhmm(x.opens)}–${hhmm(x.closes)}${x.override ? ' <span class="chip warn">cambiado</span>' : ''}</td>
      <td class="c">${x.alumnos}</td>
      <td><div class="row" style="gap:6px">
        <input class="input" style="width:70px;min-height:38px;font-size:15px" type="number" min="1" max="240" value="30" aria-label="Minutos" data-min="${x.id}">
        <button type="button" class="btn small primary" data-open="${x.id}">Abrir ahora</button>
        ${x.override ? `<button type="button" class="btn small" data-clear="${x.id}">Volver al horario</button>` : ''}
        <button type="button" class="btn small danger" data-reset="${x.id}" ${x.alumnos ? '' : 'disabled'}>Borrar exámenes</button>
      </div></td>
      <td><div class="row" style="gap:6px">${esc(cap(dayLong(x.supOpens)))} ${hhmm(x.supOpens)}${x.supOverride ? ' <span class="chip warn">cambiado</span>' : ''}
        <button type="button" class="btn small" data-opensup="${x.id}">Abrir ahora</button>
        ${x.supOverride ? `<button type="button" class="btn small" data-clearsup="${x.id}">Volver al horario</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>
    <h2 style="font-size:20px;margin-top:8px">Dar tiempo extra</h2>
    <p class="small muted" style="margin:0">Para alguien que tuvo problemas de conexión a mitad de examen. Tiene que haberlo empezado.</p>
    <form class="row" id="extra" style="flex-wrap:wrap;gap:8px" novalidate>
      <input class="input code" style="max-width:240px;min-height:48px;font-size:18px" id="xcode" placeholder="CÓDIGO-123" autocomplete="off">
      <select class="input" style="max-width:260px" id="xsub">${s.subjects.map((x) => `<option value="${x.id}">${esc(x.nombre)}</option>`).join('')}</select>
      <input class="input" style="width:90px" id="xmin" type="number" min="1" max="60" value="5" aria-label="Minutos extra">
      <button class="btn primary" type="submit">Dar minutos</button>
    </form>`);
  const reload = () => renderExamenes();
  $$('[data-open]', app).forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.open;
    const mins = Number($(`[data-min="${id}"]`, app).value) || 30;
    if (!(await confirmModal({ title: 'Abrir examen ahora', text: `El examen se abrirá ya durante ${mins} minutos para todos los alumnos.`, ok: 'Abrir' }))) return;
    try { await call('/api/admin/override', { method: 'POST', body: { subject: id, durationMin: mins } }); toast('Examen abierto'); reload(); } catch (e) { toast(e.message); }
  }));
  $$('[data-opensup]', app).forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.opensup;
    const mins = Number($(`[data-min="${id}"]`, app).value) || 30;
    if (!(await confirmModal({ title: 'Abrir supletorio ahora', text: `El supletorio se abrirá ya durante ${mins} minutos, solo para los alumnos justificados.`, ok: 'Abrir' }))) return;
    try { await call('/api/admin/override', { method: 'POST', body: { subject: id, round: 1, durationMin: mins } }); toast('Supletorio abierto'); reload(); } catch (e) { toast(e.message); }
  }));
  $$('[data-clearsup]', app).forEach((b) => b.addEventListener('click', async () => {
    try { await call('/api/admin/override', { method: 'POST', body: { subject: b.dataset.clearsup, round: 1, clear: true } }); toast('Horario del supletorio restaurado'); reload(); } catch (e) { toast(e.message); }
  }));
  $$('[data-clear]', app).forEach((b) => b.addEventListener('click', async () => {
    try { await call('/api/admin/override', { method: 'POST', body: { subject: b.dataset.clear, clear: true } }); toast('Horario original restaurado'); reload(); } catch (e) { toast(e.message); }
  }));
  $$('[data-reset]', app).forEach((b) => b.addEventListener('click', async () => {
    const ok = await confirmModal({ title: '¿Borrar exámenes?', text: 'Se borrarán todas las respuestas y correcciones de esta asignatura. No se puede deshacer.', ok: 'Borrar', danger: true });
    if (!ok) return;
    try { await call('/api/admin/reset', { method: 'POST', body: { subject: b.dataset.reset } }); toast('Exámenes borrados'); reload(); } catch (e) { toast(e.message); }
  }));
  $('#extra', app).addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await call('/api/admin/extra-time', { method: 'POST', body: { code: $('#xcode', app).value, subject: $('#xsub', app).value, minutes: Number($('#xmin', app).value) } });
      toast('Tiempo extra concedido');
    } catch (err) { toast(err.message, 4000); }
  });
}

function renderCartaAdmin() {
  frame('carta', `<form class="row" id="f" style="flex-wrap:wrap;gap:8px" novalidate>
      <input class="input code" style="max-width:280px" id="code" placeholder="CÓDIGO-123" autocomplete="off">
      <button class="btn primary" type="submit">Ver carta</button></form>
    <p class="small muted" style="margin:0">Aquí la ves aunque todavía no sea el día de entrega o falten correcciones.</p>
    <div id="out" style="max-width:480px" class="stack"></div>`);
  $('#f', app).addEventListener('submit', async (e) => {
    e.preventDefault();
    const out = $('#out', app);
    try {
      const c = await call('/api/admin/carta?code=' + encodeURIComponent($('#code', app).value));
      out.innerHTML = `${c.faltan.length ? `<div class="alert warn">${icon('warn', 18)}<span>Falta corregir: ${c.faltan.map((f) => esc(f.nombre)).join(', ')}</span></div>` : ''}${cartaHtml(c)}${cartaDetailHtml(c)}`;
    } catch (err) { out.innerHTML = `<div class="alert err">${icon('warn', 18)}<span>${esc(err.message)}</span></div>`; }
  });
}

function render() {
  window.scrollTo(0, 0);
  if (!A.token && !session()) return renderLogin();
  const tab = (location.hash.match(/^#\/(\w+)/) || [])[1] || 'resumen';
  if (tab === 'alumnos') return renderAlumnos();
  if (tab === 'examenes') return renderExamenes();
  if (tab === 'carta') return renderCartaAdmin();
  return renderResumen();
}

window.addEventListener('hashchange', render);
render();
