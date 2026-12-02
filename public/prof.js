import {
  $, $$, esc, api, store, now, syncClock, hhmm, dayLong, cap, bothTimes, duration, icon, houseFlag, toast, confirmModal,
  LETTER_NAMES,
} from './common.js';

const app = $('#app');
const P = { token: null, profesor: '', overview: null, cache: {} };

function loadSession() {
  try {
    const s = JSON.parse(store.get('timo_prof') || 'null');
    if (s && s.exp > Date.now()) { P.token = s.token; P.profesor = s.profesor || ''; return true; }
  } catch { /* sesión corrupta */ }
  store.del('timo_prof');
  return false;
}

async function call(path, opts = {}) {
  try {
    return await api(path, { ...opts, token: P.token });
  } catch (e) {
    if (e.status === 401) { logout(); throw e; }
    throw e;
  }
}

function logout() {
  store.del('timo_prof');
  P.token = null;
  P.overview = null;
  P.cache = {};
  goHome();
}

function goHome() {
  if (!location.hash || location.hash === '#/') render();
  else location.hash = '#/';
}

function letterOf(total) {
  if (total >= 90) return 'E';
  if (total >= 75) return 'S';
  if (total >= 60) return 'A';
  if (total >= 40) return 'I';
  if (total >= 20) return 'D';
  return 'T';
}

function bar({ back, backLabel, kicker, title, sub, extra = '' }) {
  return `<div class="bar">
    <div class="between" style="align-items:center">
      ${back ? `<a class="back" href="${back}">${icon('left', 16)} ${esc(backLabel)}</a>` : `<span class="kicker">${esc(kicker || 'Sala de Profesores')}</span>`}
      <button type="button" class="back" id="salir" style="justify-content:flex-end">Salir</button>
    </div>
    ${back && kicker ? `<div class="kicker">${esc(kicker)}</div>` : ''}
    <h1>${esc(title)}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}${extra}
  </div>`;
}

function bindCommon() {
  const s = $('#salir', app);
  if (s) s.addEventListener('click', logout);
}

function loading() {
  app.innerHTML = '<div class="spinner" role="status" aria-label="Cargando"></div>';
}

function fail(e) {
  app.innerHTML = `${bar({ title: 'Ups' })}<div class="body"><div class="alert err">${icon('warn', 18)}<span>${esc(e.message)}</span></div>
    <a class="btn" href="#/">Volver</a></div>`;
  bindCommon();
}

// ---------- vistas ----------

function renderLogin(error = '') {
  app.innerHTML = `
  <header class="night" style="padding:52px 24px 34px">
    <span style="color:var(--gold)">${icon('key', 60)}</span>
    <div class="kicker">Tribunal de Exámenes Mágicos</div>
    <h1 class="title" style="font-size:38px">Sala de Profesores</h1>
    <div class="subtitle">Solo personal docente de Hogwarts</div>
  </header>
  <form class="body" style="padding-top:28px" novalidate>
    <div class="field"><label class="lbl" for="pw">Contraseña de profesor</label>
      <div class="row" style="gap:0;border:1px solid var(--line2);border-radius:8px;background:#FFFDF7;padding-right:4px">
        <input class="input" style="border:0;background:transparent" id="pw" type="password" autocomplete="current-password" placeholder="Escribe tu contraseña">
        <button type="button" class="radio" id="ver" aria-label="Mostrar contraseña" style="color:var(--muted)">${icon('eye')}</button>
      </div></div>
    ${error ? `<div class="alert err" role="alert">${icon('warn', 18)}<span>${esc(error)}</span></div>` : ''}
    <button class="btn primary" type="submit">Entrar</button>
    <div class="alert info">${icon('info', 18)}<span>Tu contraseña abre las asignaturas que impartes. Si das más de una, las verás todas al entrar.</span></div>
    <a class="push center-text" href="/">¿Eres alumno? Volver a los TIMOs</a>
  </form>`;
  const pw = $('#pw', app);
  $('#ver', app).addEventListener('click', () => { pw.type = pw.type === 'password' ? 'text' : 'password'; });
  $('form', app).addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/prof/login', { method: 'POST', body: { password: pw.value } });
      P.token = r.token; P.profesor = r.profesor;
      store.set('timo_prof', JSON.stringify({ token: r.token, profesor: r.profesor, exp: Date.now() + 11 * 3600 * 1000 }));
      goHome();
    } catch (err) { renderLogin(err.message); }
  });
  pw.focus();
}

async function getOverview() {
  const o = await call('/api/prof/overview');
  syncClock(o.now);
  P.overview = o;
  return o;
}

function statusChip(s) {
  if (s.fase === 'preparar') {
    const ready = s.preguntas === 10 && s.caso;
    return ready ? `<span class="chip ok">${icon('check', 12)} Listo</span>` : '<span class="chip todo">Incompleto</span>';
  }
  if (s.fase === 'en_curso') return '<span class="chip live">EN CURSO</span>';
  return s.alumnos && s.corregidos === s.alumnos ? `<span class="chip ok">${icon('check', 12)} Corregido</span>` : `<span class="chip warn">Por corregir</span>`;
}

async function renderOverview() {
  loading();
  let o;
  try { o = await getOverview(); } catch (e) { return fail(e); }
  if (o.subjects.length === 1) { location.replace('#/s/' + o.subjects[0].id); return; }
  const profs = [...new Set(o.subjects.map((s) => s.profesor))];
  const prep = o.subjects.filter((s) => s.fase === 'preparar');
  const limit = prep.length ? Math.min(...prep.map((s) => s.editableUntil)) : null;
  app.innerHTML = `${bar({ title: profs.length === 1 ? 'Prof. ' + profs[0] : 'Todas las asignaturas', sub: `Imparte ${o.subjects.length} asignaturas` })}
  <div class="body">
    ${limit && prep.some((s) => s.preguntas < 10 || !s.caso) ? `<div class="alert err">${icon('hourglass', 18)}<span>Tienes hasta el <strong>${esc(dayLong(limit))} a las ${esc(hhmm(limit))}</strong> (hora del castillo) para preparar tus exámenes. Quedan ${esc(duration(limit - now()))}.</span></div>` : ''}
    <h2 style="font-size:18px;font-weight:600">Tus TIMOs</h2>
    ${o.subjects.map((s) => `<a class="card stack" href="#/s/${s.id}" style="text-decoration:none;color:inherit">
      <div class="row" style="gap:12px">
        <span style="flex:none;display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;background:var(--plum);color:var(--gold2)">${icon(s.icono)}</span>
        <div style="flex:1;min-width:0"><div style="font-size:19px;font-weight:700">${esc(s.nombre)}</div>
          <div class="small muted">${esc(cap(dayLong(s.opens)))} · ${hhmm(s.opens)}${o.subjects.length > 2 ? ' · Prof. ' + esc(s.profesor) : ''}</div></div>
        ${statusChip(s)}
      </div>
      <div class="grid2 small">
        ${s.fase === 'preparar'
          ? `<div class="card soft" style="padding:8px 10px"><div class="muted">Preguntas</div><b>${s.preguntas} de 10</b></div>
             <div class="card soft" style="padding:8px 10px"><div class="muted">Caso práctico</div><b style="color:${s.caso ? 'inherit' : 'var(--wax)'}">${s.caso ? 'Escrito' : 'Sin escribir'}</b></div>`
          : `<div class="card soft" style="padding:8px 10px"><div class="muted">Alumnos</div><b>${s.alumnos}</b></div>
             <div class="card soft" style="padding:8px 10px"><div class="muted">Corregidos</div><b>${s.corregidos} de ${s.alumnos}</b></div>`}
      </div>
      ${s.justificados ? `<div class="small muted">Supletorio: ${s.justificados} justificado${s.justificados === 1 ? '' : 's'} · ${s.supPreguntas} de 10 preguntas${s.supCaso ? ' · caso escrito' : ''}</div>` : ''}
      </a>`).join('')}
    <p class="small muted center-text push" style="margin:0">Después de cada examen, aquí mismo aparecerán los alumnos por corregir.</p>
  </div>`;
  bindCommon();
}

async function loadSubject(id) {
  const d = await call('/api/prof/subject/' + id);
  P.cache[id] = d;
  return d;
}

function subjectBar(st, extra = '') {
  const multi = P.overview ? P.overview.subjects.length > 1 : true;
  return bar({
    back: multi ? '#/' : null, backLabel: 'Mis asignaturas', title: st.nombre,
    sub: `TIMO · ${esc(dayLong(st.opens))} · ${hhmm(st.opens)} a ${hhmm(st.closes)}`, extra,
  });
}

async function renderPanel(id, tab) {
  loading();
  let d;
  try {
    if (!P.overview) await getOverview();
    d = await loadSubject(id);
  } catch (e) { return fail(e); }
  const st = d.status;
  const canGrade = st.fase === 'corregir';
  if (tab === 'corregir' && !canGrade) tab = 'preparar';
  if (!tab) tab = canGrade ? 'corregir' : 'preparar';
  const tabs = `<div class="ptabs" role="tablist" style="grid-template-columns:repeat(3,minmax(0,1fr))">
    <button type="button" role="tab" data-tab="preparar" aria-selected="${tab === 'preparar'}">Preparar</button>
    <button type="button" role="tab" data-tab="supletorio" aria-selected="${tab === 'supletorio'}">Supletorio</button>
    <button type="button" role="tab" data-tab="corregir" aria-selected="${tab === 'corregir'}" ${canGrade ? '' : 'disabled'}>Corregir${canGrade ? '' : '<br><span class="tiny">tras el examen</span>'}</button>
  </div>`;
  if (tab === 'preparar') {
    const filled = d.questions.filter(Boolean).length;
    let blocked = [];
    try { blocked = (await call('/api/prof/blocked/' + id)).blocked; } catch (e) { return fail(e); }
    app.innerHTML = `${subjectBar(st)}${tabs}
    <div class="body">
      ${st.editable
        ? `<div class="alert info">${icon('hourglass', 18)}<span>Puedes editar hasta el <strong>${esc(dayLong(st.editableUntil))} a las ${esc(hhmm(st.editableUntil))}</strong> (hora del castillo).</span></div>`
        : `<div class="alert warn">${icon('lock', 18)}<span>El plazo para preparar este examen terminó. Si necesitas cambiar algo, habla con el profesor Spencer.</span></div>`}
      <div class="between"><h2 style="font-size:18px;font-weight:600">Preguntas teóricas</h2><span class="small muted">${filled} de 10 · 6 pts cada una</span></div>
      <ol style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px">
        ${d.questions.map((q, i) => `<li>${q
          ? `<a class="slot" href="#/s/${id}/p/${i + 1}" style="text-decoration:none;color:inherit"><span class="n">${i + 1}</span><span class="t">${esc(q.text)}</span><span style="color:var(--ok)">${icon('check', 16)}</span></a>`
          : `<a class="slot empty" href="#/s/${id}/p/${i + 1}" style="text-decoration:none"><span class="n">${i + 1}</span><span class="t" style="font-style:italic">Sin escribir</span>${st.editable ? `<span class="row small" style="gap:4px;font-weight:700;color:var(--plum)">${icon('plus', 14)} Escribir</span>` : ''}</a>`}</li>`).join('')}
      </ol>
      <div class="between" style="margin-top:6px"><h2 style="font-size:18px;font-weight:600">Caso práctico</h2><span class="small muted">40 pts</span></div>
      <a class="card row" href="#/s/${id}/caso" style="text-decoration:none;color:inherit;${d.practical ? '' : 'border:1.5px dashed var(--wax);background:var(--paper2)'}">
        <span style="color:${d.practical ? 'var(--ok)' : 'var(--wax)'}">${icon('quill', 26)}</span>
        <span style="flex:1;min-width:0">${d.practical
          ? `<span style="display:block;font-weight:700">Escrito</span><span class="small muted" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(d.practical.scenario)}</span>`
          : '<span style="display:block;font-weight:700">Aún no lo has escrito</span><span class="small muted">Una situación en la que el alumno cuente qué haría</span>'}</span>
        ${icon('right', 18)}
      </a>
      <div class="between" style="margin-top:6px"><h2 style="font-size:18px;font-weight:600">Sin derecho a examen</h2><span class="small muted">${blocked.length} alumno${blocked.length === 1 ? '' : 's'}</span></div>
      <p class="small muted" style="margin:0">Alumnos que no entregaron los trabajos pendientes. No podrán entrar a tu TIMO y en su carta aparecerá «Sin derecho a examen».</p>
      ${blocked.length ? `<div class="stack" style="gap:6px">${blocked.map((b) => `<div class="listrow"><span style="flex:1;font-weight:600">${esc(b.name)}</span>
        <button type="button" class="btn small" data-unblock="${esc(b.key)}" aria-label="Quitar a ${esc(b.name)}">Quitar</button></div>`).join('')}</div>` : ''}
      <form class="card stack" id="blk" novalidate style="gap:8px">
        <div class="grid2">
          <div class="field"><label class="lbl small" for="bfirst">Nombre</label><input class="input" id="bfirst" autocomplete="off" maxlength="30"></div>
          <div class="field"><label class="lbl small" for="blast">Apellido</label><input class="input" id="blast" autocomplete="off" maxlength="30"></div>
        </div>
        <button class="btn small primary" type="submit">${icon('plus', 16)} Añadir alumno</button>
      </form>
      <a class="btn push" href="#/s/${id}/vista">${icon('eye', 20)} Ver como lo verá un alumno</a>
    </div>`;
    $('#blk', app).addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await call('/api/prof/blocked/' + id, { method: 'POST', body: { firstName: $('#bfirst', app).value, lastName: $('#blast', app).value } });
        toast('Alumno añadido');
        renderPanel(id, 'preparar');
      } catch (err) { toast(err.message, 4000); }
    });
    $$('[data-unblock]', app).forEach((b) => b.addEventListener('click', async () => {
      try { await call('/api/prof/unblock/' + id, { method: 'POST', body: { key: b.dataset.unblock } }); toast('Alumno quitado'); renderPanel(id, 'preparar'); }
      catch (err) { toast(err.message, 4000); }
    }));
  } else if (tab === 'supletorio') {
    const r = R(id, 1);
    const filled = d.supQuestions.filter(Boolean).length;
    app.innerHTML = `${subjectBar(st)}${tabs}
    <div class="body">
      <div class="alert info">${icon('info', 18)}<span>El supletorio es el <strong>${esc(dayLong(st.supOpens))} a las ${esc(hhmm(st.supOpens))}</strong> (hora del castillo). Solo pueden entrar los alumnos que justifiques aquí.</span></div>
      <div class="between"><h2 style="font-size:18px;font-weight:600">Ausencias justificadas</h2><span class="small muted">${d.excused.length} alumno${d.excused.length === 1 ? '' : 's'}</span></div>
      <p class="small muted" style="margin:0">Alumnos que te avisaron con tiempo de que no podrán hacer el TIMO.</p>
      ${d.excused.length ? `<div class="stack" style="gap:6px">${d.excused.map((b) => `<div class="listrow"><span style="flex:1;font-weight:600">${esc(b.name)}</span>
        <button type="button" class="btn small" data-unexcuse="${esc(b.key)}" aria-label="Quitar a ${esc(b.name)}">Quitar</button></div>`).join('')}</div>` : ''}
      <form class="card stack" id="exc" novalidate style="gap:8px">
        <div class="grid2">
          <div class="field"><label class="lbl small" for="efirst">Nombre</label><input class="input" id="efirst" autocomplete="off" maxlength="30"></div>
          <div class="field"><label class="lbl small" for="elast">Apellido</label><input class="input" id="elast" autocomplete="off" maxlength="30"></div>
        </div>
        <button class="btn small primary" type="submit">${icon('plus', 16)} Justificar ausencia</button>
      </form>
      ${d.excused.length ? '' : `<p class="small muted" style="margin:0">Si nadie justifica su ausencia, no hace falta preparar el supletorio.</p>`}
      ${st.supEditable
        ? `<div class="alert info">${icon('hourglass', 18)}<span>Puedes preparar el supletorio hasta el <strong>${esc(dayLong(st.supEditableUntil))} a las ${esc(hhmm(st.supEditableUntil))}</strong>.</span></div>`
        : `<div class="alert warn">${icon('lock', 18)}<span>El plazo para preparar el supletorio terminó.</span></div>`}
      <div class="between"><h2 style="font-size:18px;font-weight:600">Preguntas del supletorio</h2><span class="small muted">${filled} de 10</span></div>
      <ol style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px">
        ${d.supQuestions.map((q, i) => `<li>${q
          ? `<a class="slot" href="${r.q}${i + 1}" style="text-decoration:none;color:inherit"><span class="n">${i + 1}</span><span class="t">${esc(q.text)}</span><span style="color:var(--ok)">${icon('check', 16)}</span></a>`
          : `<a class="slot empty" href="${r.q}${i + 1}" style="text-decoration:none"><span class="n">${i + 1}</span><span class="t" style="font-style:italic">Sin escribir</span>${st.supEditable ? `<span class="row small" style="gap:4px;font-weight:700;color:var(--plum)">${icon('plus', 14)} Escribir</span>` : ''}</a>`}</li>`).join('')}
      </ol>
      <div class="between" style="margin-top:6px"><h2 style="font-size:18px;font-weight:600">Caso práctico del supletorio</h2><span class="small muted">40 pts</span></div>
      <a class="card row" href="${r.caso}" style="text-decoration:none;color:inherit;${d.supPractical ? '' : 'border:1.5px dashed var(--line3);background:var(--paper2)'}">
        <span style="color:${d.supPractical ? 'var(--ok)' : 'var(--muted)'}">${icon('quill', 26)}</span>
        <span style="flex:1;min-width:0">${d.supPractical
          ? `<span style="display:block;font-weight:700">Escrito</span><span class="small muted" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(d.supPractical.scenario)}</span>`
          : '<span style="display:block;font-weight:700">Aún no lo has escrito</span><span class="small muted">Una situación distinta a la del TIMO</span>'}</span>
        ${icon('right', 18)}
      </a>
      <a class="btn push" href="${r.vista}">${icon('eye', 20)} Ver como lo verá un alumno</a>
    </div>`;
    $('#exc', app).addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await call('/api/prof/excused/' + id, { method: 'POST', body: { firstName: $('#efirst', app).value, lastName: $('#elast', app).value } });
        toast('Ausencia justificada');
        renderPanel(id, 'supletorio');
      } catch (err) { toast(err.message, 4000); }
    });
    $$('[data-unexcuse]', app).forEach((b) => b.addEventListener('click', async () => {
      try { await call('/api/prof/unexcuse/' + id, { method: 'POST', body: { key: b.dataset.unexcuse } }); toast('Justificación quitada'); renderPanel(id, 'supletorio'); }
      catch (err) { toast(err.message, 4000); }
    }));
  } else {
    let g;
    try { g = await call('/api/prof/attempts/' + id); } catch (e) { return fail(e); }
    P.cache[id + ':g'] = g;
    const done = g.attempts.filter((a) => a.graded || a.annulled).length;
    const total = g.attempts.length;
    const left = g.gradeBy - now();
    app.innerHTML = `${subjectBar(st, `<div class="between small" style="color:#D8CBB4;margin-top:6px"><span>${done} de ${total} corregidos</span><span>Plazo: ${esc(dayLong(g.gradeBy))} ${hhmm(g.gradeBy)}${left > 0 ? ' · quedan ' + esc(duration(left)) : ' · ¡vencido!'}</span></div>
      <div class="progress"><i style="width:${total ? Math.round((done / total) * 100) : 0}%"></i></div>`)}${tabs}
    <div class="body">
      ${total === 0 ? '<div class="alert info">' + icon('info', 18) + '<span>Nadie hizo este examen.</span></div>' : ''}
      ${g.supEnCurso ? `<div class="alert info">${icon('hourglass', 18)}<span>${g.supEnCurso} alumno${g.supEnCurso === 1 ? ' está' : 's están'} haciendo el supletorio. Aparecerán aquí cuando termine.</span></div>`
        : st.justificados && now() < g.supCloses ? `<div class="alert info">${icon('info', 18)}<span>Los supletorios aparecerán aquí después del ${esc(dayLong(g.supOpens))}.</span></div>` : ''}
      <div class="stack" style="gap:8px">${g.attempts.map((a) => {
        const sc = a.scores ? Object.values(a.scores).reduce((x, y) => x + y, 0) : null;
        const L = a.graded ? letterOf(a.theory + sc) : null;
        return `<a class="listrow" href="#/s/${id}/c/${a.id}" style="text-decoration:none;color:inherit">
          ${houseFlag(a.house)}
          <span style="flex:1;min-width:0"><span style="display:block;font-weight:600">${esc(a.name)}${a.round ? ' <span class="chip plain" style="font-size:11px;padding:1px 7px">Supletorio</span>' : ''}</span>
          <span class="small muted">Teoría ${a.theory}/60${a.pastes.length ? ' · pegó texto' : ''}${a.parecido ? ' · ' + a.parecido.porcentaje + '% parecido' : ''}</span></span>
          ${a.pastes.length || a.parecido ? `<span style="color:var(--wax)" title="Revisar avisos">${icon('warn', 18)}</span>` : ''}
          ${a.annulled ? '<span class="chip todo">Anulado</span>' : a.graded ? `<span class="chip ok">${L}</span>` : '<span class="chip warn">Corregir</span>'}
        </a>`;
      }).join('')}</div>
      ${g.absent.length ? `<h2 style="font-size:18px;font-weight:600;margin-top:8px">No se presentaron</h2>
        <p class="small muted" style="margin:0">Si alguien te avisó con un buen motivo, márcalo como justificado: así podrá hacer el supletorio.</p>
        <div class="stack" style="gap:6px">${g.absent.map((s) => `<div class="listrow">${houseFlag(s.house)}<span style="flex:1">${esc(s.name)}</span>
          <span class="small muted">Justificado</span>
          <button type="button" class="switch" role="switch" aria-checked="${!!s.justified}" aria-label="Justificar a ${esc(s.name)}" data-just="${esc(s.code)}"><span></span></button></div>`).join('')}</div>` : ''}
    </div>`;
    $$('[data-just]', app).forEach((b) => b.addEventListener('click', async () => {
      const val = b.getAttribute('aria-checked') !== 'true';
      b.setAttribute('aria-checked', String(val));
      try { await call('/api/prof/justify', { method: 'PUT', body: { subject: id, code: b.dataset.just, justified: val } }); toast(val ? 'Ausencia justificada' : 'Justificación quitada'); }
      catch (e) { b.setAttribute('aria-checked', String(!val)); toast(e.message); }
    }));
  }
  $$('[data-tab]', app).forEach((b) => b.addEventListener('click', () => { location.hash = `#/s/${id}/${b.dataset.tab}`; }));
  bindCommon();
}

// Rutas y datos de cada ronda: 0 = TIMO, 1 = supletorio
function R(id, round) {
  return round
    ? { q: `#/s/${id}/sp/`, caso: `#/s/${id}/scaso`, vista: `#/s/${id}/svista`, home: `#/s/${id}/supletorio`, qs: '?round=1', label: ' · Supletorio' }
    : { q: `#/s/${id}/p/`, caso: `#/s/${id}/caso`, vista: `#/s/${id}/vista`, home: `#/s/${id}/preparar`, qs: '', label: '' };
}
const qsOf = (d, round) => (round ? d.supQuestions : d.questions);
const prOf = (d, round) => (round ? d.supPractical : d.practical);
const editableOf = (st, round) => (round ? st.supEditable : st.editable);

async function renderQuestion(id, n, round = 0) {
  loading();
  let d;
  try { d = P.cache[id] || (await loadSubject(id)); } catch (e) { return fail(e); }
  const st = d.status;
  const r = R(id, round);
  const list = qsOf(d, round);
  const q = list[n - 1] || { text: '', options: ['', '', '', ''], correct: null };
  const form = { text: q.text, options: [...q.options], correct: q.correct };
  const ro = !editableOf(st, round);
  const draw = (error = '') => {
    app.innerHTML = `${bar({ back: r.home, backLabel: st.nombre, title: `Pregunta ${n} de 10${r.label}`, sub: '6 puntos' })}
    <form class="body" novalidate>
      ${ro ? `<div class="alert warn">${icon('lock', 18)}<span>Solo lectura: el plazo para editar terminó.</span></div>` : ''}
      ${round ? `<div class="alert info">${icon('info', 18)}<span>Usa preguntas distintas a las del TIMO: quienes hagan el supletorio podrían conocerlas.</span></div>` : ''}
      <div class="field"><label class="lbl" for="enun">Enunciado</label>
        <textarea class="textarea" id="enun" rows="3" maxlength="600" ${ro ? 'readonly' : ''} placeholder="Escribe la pregunta…">${esc(form.text)}</textarea></div>
      <fieldset style="margin:0;padding:0;border:0" class="stack">
        <legend class="lbl" style="padding:0;margin-bottom:4px">Opciones</legend>
        <p class="small muted" style="margin:0">Toca el círculo para marcar la respuesta correcta.</p>
        ${form.options.map((o, j) => `<div class="optrow ${form.correct === j ? 'correct' : ''}">
          <button type="button" class="radio" role="radio" aria-checked="${form.correct === j}" aria-label="Marcar la opción ${'ABCD'[j]} como correcta" data-correct="${j}" ${ro ? 'disabled' : ''}><span>${form.correct === j ? `<span style="color:#fff;display:flex">${icon('check', 14)}</span>` : ''}</span></button>
          <span class="display" style="width:18px;font-size:18px">${'ABCD'[j]}</span>
          <input class="input" style="min-height:44px;font-size:17px" aria-label="Texto de la opción ${'ABCD'[j]}" data-opt="${j}" maxlength="200" value="${esc(o)}" ${ro ? 'readonly' : ''}>
        </div>`).join('')}
      </fieldset>
      ${error ? `<div class="alert err" role="alert">${icon('warn', 18)}<span>${esc(error)}</span></div>` : ''}
      <div class="push stack">
        <div class="grid2">
          <a class="btn" href="${n > 1 ? r.q + (n - 1) : r.home}">${n > 1 ? 'Anterior' : 'Volver'}</a>
          ${ro ? `<a class="btn primary" href="${n < 10 ? r.q + (n + 1) : r.home}">${n < 10 ? 'Siguiente' : 'Terminar'}</a>`
               : `<button class="btn primary" type="submit">${n < 10 ? 'Guardar y seguir' : 'Guardar'}</button>`}
        </div>
        <p class="small muted center-text" style="margin:0">El orden de las opciones se puede mezclar para cada alumno (se activa en el caso práctico).</p>
      </div>
    </form>`;
    bindCommon();
    $('#enun', app).addEventListener('input', (e) => { form.text = e.target.value; });
    $$('[data-opt]', app).forEach((inp) => inp.addEventListener('input', () => { form.options[Number(inp.dataset.opt)] = inp.value; }));
    $$('[data-correct]', app).forEach((b) => b.addEventListener('click', () => { form.correct = Number(b.dataset.correct); draw(); }));
    $('form', app).addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.text.trim()) return draw('Escribe el enunciado.');
      if (form.options.some((o) => !o.trim())) return draw('Rellena las 4 opciones.');
      if (form.correct === null || form.correct === undefined) return draw('Marca cuál es la respuesta correcta.');
      try {
        await call(`/api/prof/question/${id}/${n}${r.qs}`, { method: 'PUT', body: { text: form.text, options: form.options, correct: form.correct } });
        list[n - 1] = { idx: n, text: form.text.trim(), options: form.options.map((o) => o.trim()), correct: form.correct };
        toast('Pregunta guardada');
        const next = list.findIndex((x, i) => !x && i > n - 1);
        location.hash = n < 10 ? r.q + (next !== -1 ? next + 1 : n + 1) : r.home;
      } catch (err) { draw(err.message); }
    });
  };
  draw();
}

async function renderCaso(id, round = 0) {
  loading();
  let d;
  try { d = P.cache[id] || (await loadSubject(id)); } catch (e) { return fail(e); }
  const st = d.status;
  const r = R(id, round);
  const pr = prOf(d, round);
  const ro = !editableOf(st, round);
  const form = { scenario: pr ? pr.scenario : '', notes: pr ? pr.notes : '', shuffle: pr ? !!pr.shuffle : true };
  const draw = (error = '') => {
    app.innerHTML = `${bar({ back: r.home, backLabel: st.nombre, title: 'Caso práctico' + r.label, sub: '40 puntos' })}
    <form class="body" novalidate>
      ${ro ? `<div class="alert warn">${icon('lock', 18)}<span>Solo lectura: el plazo para editar terminó.</span></div>` : ''}
      ${round ? `<div class="alert info">${icon('info', 18)}<span>Plantea una situación distinta a la del TIMO.</span></div>` : ''}
      <div class="field"><label class="lbl" for="sit">Situación que verán los alumnos</label>
        <textarea class="textarea" id="sit" rows="6" maxlength="2000" ${ro ? 'readonly' : ''} placeholder="Describe una situación…">${esc(form.scenario)}</textarea>
        <span class="small muted">Termina con una pregunta: «¿Qué haces?», «¿Cómo lo resolverías?»…</span></div>
      <div class="field"><label class="lbl row" for="notas" style="gap:6px">${icon('lock', 16)} Notas privadas para corregir</label>
        <textarea class="textarea" id="notas" rows="4" maxlength="2000" style="background:var(--paper3)" ${ro ? 'readonly' : ''} placeholder="Qué esperas que respondan (opcional)">${esc(form.notes)}</textarea>
        <span class="small muted">Solo tú las ves, junto a cada respuesta al corregir.</span></div>
      <div class="card soft between" style="align-items:center">
        <div><div style="font-weight:600;font-size:15.5px">Mezclar el orden de las opciones</div><div class="small muted">Cada alumno verá las opciones de las preguntas en otro orden</div></div>
        <button type="button" class="switch" role="switch" id="mezclar" aria-checked="${form.shuffle}" aria-label="Mezclar el orden de las opciones" ${ro ? 'disabled' : ''}><span></span></button>
      </div>
      <div class="card">
        <div style="font-weight:600;font-size:15.5px;margin-bottom:6px">Pauta de corrección <span class="muted" style="font-weight:400">(igual en todas las asignaturas)</span></div>
        ${d.pauta.map((p) => `<div class="between"><span>${esc(p.label)}</span><b class="mono">${p.max}</b></div>`).join('')}
      </div>
      ${error ? `<div class="alert err" role="alert">${icon('warn', 18)}<span>${esc(error)}</span></div>` : ''}
      <div class="grid2 push">
        <a class="btn" href="${r.vista}">Vista previa</a>
        ${ro ? `<a class="btn primary" href="${r.home}">Volver</a>` : '<button class="btn primary" type="submit">Guardar</button>'}
      </div>
    </form>`;
    bindCommon();
    $('#sit', app).addEventListener('input', (e) => { form.scenario = e.target.value; });
    $('#notas', app).addEventListener('input', (e) => { form.notes = e.target.value; });
    $('#mezclar', app).addEventListener('click', () => { form.shuffle = !form.shuffle; $('#mezclar', app).setAttribute('aria-checked', String(form.shuffle)); });
    $('form', app).addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await call(`/api/prof/practical/${id}${r.qs}`, { method: 'PUT', body: form });
        const saved = { scenario: form.scenario.trim(), notes: form.notes.trim(), shuffle: form.shuffle ? 1 : 0 };
        if (round) d.supPractical = saved; else d.practical = saved;
        toast('Caso práctico guardado');
        location.hash = r.home;
      } catch (err) { draw(err.message); }
    });
  };
  draw();
}

async function renderPreview(id, round = 0) {
  loading();
  let d;
  try { d = P.cache[id] || (await loadSubject(id)); } catch (e) { return fail(e); }
  const st = d.status;
  const r = R(id, round);
  const pr = prOf(d, round);
  app.innerHTML = `${bar({ back: r.home, backLabel: st.nombre, title: 'Vista previa' + r.label, sub: 'Así lo verán tus alumnos (sin marcar la correcta)' })}
  <div class="body">
    ${qsOf(d, round).map((q, i) => q ? `<div class="qcard" style="margin-top:10px"><div class="ribbon">Pregunta ${i + 1}</div><p style="font-size:19px">${esc(q.text)}</p></div>
      <div class="options">${q.options.map((o, j) => `<div class="option"><span class="display" style="width:24px">${'ABCD'[j]}</span><span class="txt">${esc(o)}</span></div>`).join('')}</div>`
      : `<div class="slot empty"><span class="n">${i + 1}</span><span class="t">Sin escribir</span></div>`).join('')}
    <h2 style="font-size:18px;font-weight:600;margin-top:10px">Caso práctico</h2>
    ${pr ? `<div class="scenario"><div class="who">Situación planteada por el Prof. ${esc(st.profesor)}</div><p>${esc(pr.scenario)}</p></div>` : '<div class="slot empty"><span class="t">Sin escribir</span></div>'}
  </div>`;
  bindCommon();
}

async function renderGrade(id, attemptId) {
  loading();
  let g;
  let d;
  try {
    d = P.cache[id] || (await loadSubject(id));
    g = await call('/api/prof/attempts/' + id);
  } catch (e) { return fail(e); }
  const a = g.attempts.find((x) => x.id === attemptId);
  if (!a) { location.hash = `#/s/${id}/corregir`; return; }
  const scores = a.scores ? { ...a.scores } : Object.fromEntries(g.pauta.map((p) => [p.key, 0]));
  let comment = a.comment || '';
  const done = g.attempts.filter((x) => x.graded || x.annulled).length;
  const nextUrl = () => {
    const next = g.attempts.find((x) => !x.graded && !x.annulled && x.id !== a.id);
    return next ? `#/s/${id}/c/${next.id}` : `#/s/${id}/corregir`;
  };
  const draw = () => {
    const practica = g.pauta.reduce((s, p) => s + scores[p.key], 0);
    const total = a.theory + practica;
    const L = letterOf(total);
    const minute = (t) => Math.max(0, Math.round((t - a.startedAt) / 60000));
    app.innerHTML = `${bar({ back: `#/s/${id}/corregir`, backLabel: 'Lista de alumnos', title: d.status.nombre + ' · Corrección',
      extra: `<div class="between small" style="color:#D8CBB4;margin-top:4px"><span>${done} de ${g.attempts.length} corregidos</span><span>Plazo: ${esc(dayLong(g.gradeBy))} ${hhmm(g.gradeBy)}</span></div>
        <div class="progress"><i style="width:${Math.round((done / g.attempts.length) * 100)}%"></i></div>` })}
    <div class="body">
      <div class="row" style="gap:12px">${houseFlag(a.house)}
        <div style="flex:1"><div style="font-size:20px;font-weight:700;line-height:1.1">${esc(a.name)}</div><div class="small muted">${esc(a.house)} · ${esc(a.code)}</div></div>
        <div style="text-align:right"><div class="tiny muted">TEORÍA</div><div class="mono" style="font-size:18px;font-weight:700">${a.theory}/60</div>
          <div class="tiny muted">${a.falladas.length ? 'falló ' + a.falladas.join(', ') : 'todo bien'}</div></div>
      </div>
      ${a.pastes.map((p) => `<div class="alert err">${icon('warn', 18)}<span><strong>Pegó ${p.chars} caracteres</strong> de golpe en el minuto ${minute(p.at)}.</span></div>`).join('')}
      ${a.parecido ? `<div class="alert warn">${icon('copies', 18)}<span>Se parece un <strong>${a.parecido.porcentaje}%</strong> a la respuesta de ${esc(a.parecido.con)}.</span></div>` : ''}
      <div class="card"><div class="tiny muted" style="letter-spacing:.06em;margin-bottom:6px">SU RESPUESTA</div>
        <p style="margin:0;white-space:pre-wrap">${a.practical ? esc(a.practical) : '<em class="muted">No escribió nada.</em>'}</p></div>
      ${a.round ? `<div class="alert info">${icon('info', 18)}<span>Este alumno hizo el <strong>supletorio</strong>.</span></div>` : ''}
      ${(a.round ? g.supNotes : g.notes) ? `<details class="subj"><summary><span class="row" style="gap:6px">${icon('lock', 16)} Tus notas privadas</span>${icon('right', 16)}</summary><div class="content"><div class="quote">${esc(a.round ? g.supNotes : g.notes)}</div></div></details>` : ''}
      ${a.annulled ? `<div class="alert err" style="flex-direction:column;gap:6px"><strong>Has anulado este TIMO.</strong><span>Motivo: ${esc(a.annulReason)}</span></div>
        <button type="button" class="btn" id="desanular">Quitar la anulación</button>` : `
      <div class="stack" style="gap:0">
        <div style="font-weight:600;margin-bottom:2px">Caso práctico</div>
        ${g.pauta.map((p) => `<div class="stepper"><span class="l">${esc(p.label)}</span>
          <button type="button" data-dec="${p.key}" aria-label="Restar un punto a ${esc(p.label)}">−</button>
          <span class="v">${scores[p.key]}/${p.max}</span>
          <button type="button" data-inc="${p.key}" aria-label="Sumar un punto a ${esc(p.label)}">+</button></div>`).join('')}
      </div>
      <div class="result"><div style="flex:1"><div class="small" style="color:#D8CBB4">Práctica ${practica}/40 · Total ${total}/100</div>
        <div style="font-size:18px;font-weight:600">${LETTER_NAMES[L]}</div></div><div class="letter">${L}</div></div>
      <div class="field"><label class="lbl" for="com">Comentario para el alumno <span class="muted" style="font-weight:400">(sale en su carta)</span></label>
        <textarea class="textarea" id="com" rows="3" maxlength="500" placeholder="Opcional">${esc(comment)}</textarea></div>
      <button type="button" class="btn primary push" id="guardar">${a.graded ? 'Guardar cambios' : 'Guardar y siguiente alumno'}</button>
      <button type="button" class="linkbtn small" id="anular" style="align-self:center;color:var(--wax)">Anular este TIMO</button>`}
    </div>`;
    bindCommon();
    const des = $('#desanular', app);
    if (des) {
      des.addEventListener('click', async () => {
        try { await call(`/api/prof/annul/${a.id}`, { method: 'PUT', body: { annulled: false } }); toast('Anulación quitada'); a.annulled = false; a.annulReason = ''; draw(); }
        catch (e) { toast(e.message, 4000); }
      });
      return;
    }
    $('#anular', app).addEventListener('click', async () => {
      const reason = await annulModal(a.name);
      if (!reason) return;
      try {
        await call(`/api/prof/annul/${a.id}`, { method: 'PUT', body: { annulled: true, reason } });
        toast(`TIMO de ${a.name} anulado`);
        location.hash = nextUrl();
      } catch (e) { toast(e.message, 4000); }
    });
    $('#com', app).addEventListener('input', (e) => { comment = e.target.value; });
    $$('[data-dec]', app).forEach((b) => b.addEventListener('click', () => { scores[b.dataset.dec] = Math.max(0, scores[b.dataset.dec] - 1); draw(); }));
    $$('[data-inc]', app).forEach((b) => b.addEventListener('click', () => {
      const p = g.pauta.find((x) => x.key === b.dataset.inc);
      scores[p.key] = Math.min(p.max, scores[p.key] + 1); draw();
    }));
    $('#guardar', app).addEventListener('click', async () => {
      try {
        await call(`/api/prof/grade/${a.id}`, { method: 'PUT', body: { scores, comment } });
        toast(`${a.name}: ${L} guardado`);
        location.hash = nextUrl();
      } catch (e) { toast(e.message, 4000); }
    });
  };
  draw();
}

function annulModal(name) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<form class="modal" role="dialog" aria-modal="true" aria-labelledby="at" novalidate>
      <h2 id="at" class="display" style="font-size:26px">Anular el TIMO de ${esc(name)}</h2>
      <p style="margin:0">El alumno verá en su carta que lo anulaste y el motivo que escribas. Puedes deshacerlo después.</p>
      <div class="field"><label class="lbl" for="motivo">Motivo de la anulación</label>
        <textarea class="textarea" id="motivo" rows="4" maxlength="500" placeholder="Por ejemplo: entró con otro nombre para saltarse la prohibición de examen."></textarea></div>
      <p class="small" id="merr" style="margin:0;color:var(--wax)"></p>
      <div class="grid2"><button type="button" class="btn" data-a="0">Cancelar</button><button type="submit" class="btn danger">Anular</button></div>
    </form>`;
    document.body.appendChild(back);
    const finish = (v) => { back.remove(); resolve(v); };
    back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-a="0"]')) finish(null); });
    $('form', back).addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#motivo', back).value.trim();
      if (v.length < 10) { $('#merr', back).textContent = 'Explica el motivo (mínimo 10 caracteres).'; return; }
      finish(v);
    });
    $('#motivo', back).focus();
  });
}

// ---------- enrutado ----------

function render() {
  window.scrollTo(0, 0);
  if (!P.token && !loadSession()) return renderLogin();
  const h = location.hash.replace(/^#/, '') || '/';
  let m;
  if ((m = h.match(/^\/s\/([\w-]+)\/p\/(\d+)$/))) return renderQuestion(m[1], Number(m[2]));
  if ((m = h.match(/^\/s\/([\w-]+)\/sp\/(\d+)$/))) return renderQuestion(m[1], Number(m[2]), 1);
  if ((m = h.match(/^\/s\/([\w-]+)\/scaso$/))) return renderCaso(m[1], 1);
  if ((m = h.match(/^\/s\/([\w-]+)\/svista$/))) return renderPreview(m[1], 1);
  if ((m = h.match(/^\/s\/([\w-]+)\/caso$/))) return renderCaso(m[1]);
  if ((m = h.match(/^\/s\/([\w-]+)\/vista$/))) return renderPreview(m[1]);
  if ((m = h.match(/^\/s\/([\w-]+)\/c\/([\w-]+)$/))) return renderGrade(m[1], m[2]);
  if ((m = h.match(/^\/s\/([\w-]+)(?:\/(preparar|supletorio|corregir))?$/))) return renderPanel(m[1], m[2]);
  return renderOverview();
}

window.addEventListener('hashchange', render);
render();
