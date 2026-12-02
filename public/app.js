import {
  $, $$, esc, api, store, now, syncClock, hhmm, dayLong, dayKey, weekdayLetter, dayNum, cap, localTz, localTzName,
  sameAsCastle, bothTimes, duration, clock, icon, SEAL, NIGHT_SKY, candle, houseFlag, toast, confirmModal,
  cartaHtml, cartaDetailHtml, cartaImage,
} from './common.js';

const app = $('#app');
const S = {
  schedule: null,
  day: null,
  exam: null,       // examen en curso
  step: 0,
  dirty: false,
  saving: false,
  offline: false,
  submitting: false,
  timers: [],
};

const ENCOURAGE = ['¡Tú puedes!', 'Buen comienzo', '¡Vas muy bien!', 'Sigue así', '¡Ya casi!', '¡Última!'];
const EXAM_STEPS = 11; // 10 preguntas + caso práctico

// ---------- arranque ----------

function clearTimers() {
  S.timers.forEach(clearInterval);
  S.timers = [];
}
function every(ms, fn) {
  S.timers.push(setInterval(fn, ms));
}

async function loadSchedule() {
  const data = await api('/api/schedule');
  syncClock(data.now);
  S.schedule = data;
}

async function boot() {
  try {
    await loadSchedule();
  } catch (e) {
    app.innerHTML = `<div class="body center"><p>${esc(e.message)}</p><button class="btn primary" onclick="location.reload()">Reintentar</button></div>`;
    return;
  }
  const token = store.get('timo_token');
  if (token) {
    try {
      const exam = await api('/api/exam/resume?token=' + encodeURIComponent(token));
      startExam(exam);
      return;
    } catch {
      store.del('timo_token');
    }
  }
  window.addEventListener('hashchange', route);
  route();
}

function route() {
  if (S.exam) return;
  clearTimers();
  delete app.dataset.house;
  window.scrollTo(0, 0);
  const h = location.hash;
  const m = h.match(/^#\/examen\/([\w-]+)/);
  if (m) return renderIdent(m[1]);
  if (h.startsWith('#/carta')) return renderCarta();
  return renderHome();
}

function subjectStatus(s) {
  const t = now();
  if (t < s.opens) return 'proximo';
  if (t < s.closes) return 'abierto';
  return 'cerrado';
}

const timoEnd = () => Math.max(...S.schedule.subjects.map((s) => s.closes));
const supEnd = () => Math.max(...S.schedule.subjects.map((s) => s.supCloses));
const asSup = (s) => ({ ...s, opens: s.supOpens, closes: s.supCloses, sup: true });

// Exámenes de la portada: la semana de TIMOs y, cuando termina, la de supletorios.
// Un supletorio abierto antes de tiempo (simulacro) también aparece.
function entries() {
  const t = now();
  const subs = S.schedule.subjects;
  if (t >= timoEnd()) return subs.map(asSup);
  const list = subs.map((s) => ({ ...s, sup: false }));
  for (const s of subs) if (t >= s.supOpens && t < s.supCloses) list.push(asSup(s));
  return list;
}

// Qué examen toca ahora para una asignatura: el TIMO o su supletorio.
function windowFor(s) {
  const t = now();
  if (t >= s.supOpens && t < s.supCloses) return asSup(s);
  if (t < s.closes) return { ...s, sup: false };
  return asSup(s);
}

// ---------- portada ----------

function groupDays(list) {
  const days = [];
  for (const s of list) {
    const k = dayKey(s.opens);
    let d = days.find((x) => x.key === k);
    if (!d) { d = { key: k, ms: s.opens, subjects: [] }; days.push(d); }
    d.subjects.push(s);
  }
  days.sort((a, b) => a.ms - b.ms);
  days.forEach((d) => d.subjects.sort((a, b) => a.opens - b.opens));
  return days;
}

function pickDay(days) {
  const today = dayKey(now());
  const t = days.find((d) => d.key === today);
  if (t) return t.key;
  const next = days.find((d) => d.subjects.some((s) => s.closes > now()));
  return (next || days[days.length - 1]).key;
}

function examCard(s) {
  const st = subjectStatus(s);
  if (st === 'abierto') {
    return `<div class="exam-open">
      <div class="row" style="gap:12px">
        <div class="icon">${icon(s.icono, 24)}</div>
        <div style="flex:1;min-width:0"><div class="name">${esc(s.nombre)}</div><div class="small muted">${hhmm(s.opens)} · Prof. ${esc(s.profesor)}</div></div>
        <span class="chip live">EN CURSO</span>
      </div>
      ${s.sup ? '<div class="small center-text" style="color:var(--ink2)">Supletorio · solo con ausencia justificada</div>' : ''}
      <div class="countdown"><span class="small" style="color:var(--ink2)">Cierra en</span><span class="big" data-count="${s.closes}">${clock(s.closes - now())}</span></div>
      <a class="btn primary" href="#/examen/${esc(s.id)}">${icon('sparkle', 18)} ${s.sup ? 'Entrar al supletorio' : 'Entrar al examen'}</a>
    </div>`;
  }
  const right = st === 'proximo' ? `en <span data-dur="${s.opens}">${duration(s.opens - now())}</span>` : 'Cerrado';
  return `<div class="exam ${st === 'cerrado' ? 'closed' : ''}">
    <div class="icon">${icon(s.icono)}</div>
    <div style="flex:1;min-width:0"><div class="name">${esc(s.nombre)}</div>
      <div class="meta">${sameAsCastle() ? hhmm(s.opens) : `${hhmm(s.opens)} · ${hhmm(s.opens, localTz)} tu hora`} · Prof. ${esc(s.profesor)}</div>
      ${s.sup ? '<div class="meta" style="font-style:italic">Supletorio · solo con ausencia justificada</div>' : ''}</div>
    <div class="state">${right}</div>
  </div>`;
}

function renderHome() {
  const draw = () => {
    const days = groupDays(entries());
    if (!S.day || !days.some((d) => d.key === S.day)) S.day = pickDay(days);
    const first = Math.min(...S.schedule.subjects.map((s) => s.opens));
    const supWeek = now() >= timoEnd();
    const day = days.find((d) => d.key === S.day);
    const before = now() < first - 3600000 && dayKey(now()) !== days[0].key;
    app.innerHTML = `
    <header class="night">
      ${NIGHT_SKY}
      ${candle('left:30px;top:56px', 1, 0)}${candle('right:36px;top:38px', 1, 0.8)}${candle('right:76px;top:126px', 0.8, 1.6)}
      ${SEAL(54)}
      <div class="kicker">Ministerio de Magia</div>
      <h1 class="title">TIMOs</h1>
      <div class="subtitle">Títulos Indispensables de Magia Ordinaria</div>
      <nav class="days" aria-label="Días de exámenes">
        ${days.map((d) => `<button type="button" class="day" data-day="${d.key}" aria-pressed="${d.key === S.day}" aria-label="${esc(cap(dayLong(d.ms)))}"><b>${weekdayLetter(d.ms)}</b><span>${dayNum(d.ms)}</span></button>`).join('')}
      </nav>
    </header>
    <div class="body">
      <div class="row small" style="justify-content:center;flex-wrap:wrap;gap:6px 10px;color:var(--ink2)">
        <span>Castillo <strong class="mono" data-clock="castle">${hhmm(now())}</strong></span>
        ${sameAsCastle() ? '' : `<span aria-hidden="true">·</span><span>Tu hora${localTzName() ? ' (' + esc(localTzName()) + ')' : ''} <strong class="mono" data-clock="local">${hhmm(now(), localTz)}</strong></span>`}
      </div>
      ${before ? `<div class="card soft center-text"><div class="small muted">Los TIMOs empiezan el ${esc(dayLong(first))}</div>
        <div class="display" style="font-size:26px">Faltan <span data-dur="${first}">${duration(first - now())}</span></div></div>` : ''}
      ${supWeek && now() < supEnd() ? '<div class="alert info">' + icon('info', 18) + '<span>La semana de TIMOs ha terminado. Esta semana son los <strong>supletorios</strong>, solo para alumnos con ausencia justificada.</span></div>' : ''}
      ${now() >= supEnd() ? '<div class="alert info">' + icon('info', 18) + '<span>Los TIMOs han terminado. ¡Espera tu carta del Ministerio!</span></div>' : ''}
      <h2 style="font-size:19px;font-weight:600">${esc(cap(dayLong(day.ms)))}</h2>
      <div class="stack">${day.subjects.map(examCard).join('')}</div>
      <a class="cartalink push" href="#/carta">
        <span style="color:var(--gold)">${icon('envelope', 30)}</span>
        <span style="flex:1"><span style="display:block;font-weight:600">Tu carta del Ministerio</span>
        <span class="small" style="color:#D8CBB4">La lechuza llega el ${esc(dayLong(S.schedule.cartaRelease))}</span></span>
        <span style="color:var(--gold)">${icon('right', 18)}</span>
      </a>
      <p class="tiny center-text muted" style="margin:0"><a href="/profesores.html">Sala de Profesores</a></p>
    </div>`;
    $$('.day', app).forEach((b) => b.addEventListener('click', () => { S.day = b.dataset.day; draw(); }));
  };

  const statusSig = () => entries().map((s) => s.id + subjectStatus(s)).join();
  let sig = statusSig();
  draw();
  every(1000, () => {
    const ns = statusSig();
    if (ns !== sig) { sig = ns; draw(); return; } // abrió o cerró algún examen
    $$('[data-count]', app).forEach((el) => { el.textContent = clock(Number(el.dataset.count) - now()); });
    $$('[data-dur]', app).forEach((el) => { el.textContent = duration(Number(el.dataset.dur) - now()); });
    const c = $('[data-clock="castle"]', app); if (c) c.textContent = hhmm(now());
    const l = $('[data-clock="local"]', app); if (l) l.textContent = hhmm(now(), localTz);
  });
  // refresca horarios por si cambió algo (simulacro)
  every(60000, async () => { try { await loadSchedule(); } catch { /* sin conexión */ } });
}

// ---------- identificación ----------

function renderIdent(id) {
  const subj = S.schedule.subjects.find((x) => x.id === id);
  if (!subj) { location.hash = '#/'; return; }
  let s = windowFor(subj);
  const savedCode = store.get('timo_code') || '';
  const st = { tab: savedCode ? 'codigo' : 'nuevo', house: null, first: '', last: '', code: savedCode, busy: false, error: '' };

  const draw = () => {
    s = windowFor(subj);
    const status = subjectStatus(s);
    if (st.house) app.dataset.house = st.house; else delete app.dataset.house;
    app.innerHTML = `
    <div class="bar"><a class="back" href="#/">${icon('left', 16)} Volver</a>
      <div class="kicker">${s.sup ? 'Supletorio' : 'TIMO'} de ${esc(s.nombre)} · Prof. ${esc(s.profesor)}</div>
      <h1>Identificación del examinando</h1></div>
    <form class="body" novalidate>
      ${status !== 'abierto' ? `<div class="alert info">${icon('info', 18)}<span>${status === 'proximo'
        ? `${s.sup ? 'El supletorio' : 'Este examen'} abre el ${esc(dayLong(s.opens))} a las ${esc(bothTimes(s.opens))}.`
        : 'Este examen ya ha terminado.'}</span></div>` : ''}
      ${s.sup && status !== 'cerrado' ? `<div class="alert warn">${icon('info', 18)}<span>El supletorio es solo para alumnos cuya ausencia justificó su profesor.</span></div>` : ''}
      <div class="tabs" role="tablist">
        <button type="button" role="tab" data-tab="nuevo" aria-selected="${st.tab === 'nuevo'}">Es mi primer TIMO</button>
        <button type="button" role="tab" data-tab="codigo" aria-selected="${st.tab === 'codigo'}">Ya tengo código</button>
      </div>
      ${st.tab === 'nuevo' ? `
        <div class="grid2">
          <div class="field"><label class="lbl" for="nombre">Nombre</label>
            <input class="input" id="nombre" autocomplete="off" maxlength="30" value="${esc(st.first)}" placeholder="Elara"></div>
          <div class="field"><label class="lbl" for="apellido">Apellido</label>
            <input class="input" id="apellido" autocomplete="off" maxlength="30" value="${esc(st.last)}" placeholder="Vance"></div>
        </div>
        <div class="field"><div class="lbl" id="casa-l">Tu casa</div>
          <div class="houses" role="group" aria-labelledby="casa-l">
            ${S.schedule.houses.map((h) => `<button type="button" class="housebtn" data-house="${h}" aria-pressed="${st.house === h}">${houseFlag(h)}<span style="flex:1">${h}</span>${st.house === h ? `<span style="color:var(--h1)">${icon('check', 18)}</span>` : ''}</button>`).join('')}
          </div></div>
        <p class="small muted" style="margin:0">Al entregar recibirás tu <strong style="color:var(--ink)">código de examinando</strong>. Lo usarás en los demás TIMOs y para ver tu carta.</p>`
      : `
        <div class="field"><label class="lbl" for="codigo">Código de examinando</label>
          <input class="input code" id="codigo" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="LECHUZA-482" value="${esc(st.code)}"></div>
        <p class="small muted" style="margin:0">Lo recibiste al terminar tu primer TIMO. ¿Lo perdiste? Escríbele al profesor Spencer con tu nombre y apellido.</p>`}
      ${st.error ? `<div class="alert err" role="alert">${icon('warn', 18)}<span>${esc(st.error)}</span></div>` : ''}
      <div class="push stack">
        <div class="row small" style="color:var(--wax);align-items:flex-start">${icon('hourglass', 18)}<span>El examen dura ${S.schedule.durationMin} minutos y cierra a las ${esc(bothTimes(s.closes))} para todos, entres cuando entres.</span></div>
        <button class="btn ${st.house || st.tab === 'codigo' ? 'house' : 'primary'}" type="submit" ${status !== 'abierto' || st.busy ? 'disabled' : ''}>${st.busy ? 'Abriendo el examen…' : 'Comenzar examen'}</button>
      </div>
    </form>`;

    $$('[data-tab]', app).forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.tab; st.error = ''; draw(); }));
    $$('.housebtn', app).forEach((b) => b.addEventListener('click', () => { st.house = b.dataset.house; draw(); }));
    const n = $('#nombre', app); if (n) n.addEventListener('input', () => { st.first = n.value; });
    const ap = $('#apellido', app); if (ap) ap.addEventListener('input', () => { st.last = ap.value; });
    const c = $('#codigo', app); if (c) c.addEventListener('input', () => { st.code = c.value; });
    $('form', app).addEventListener('submit', async (e) => {
      e.preventDefault();
      if (st.busy) return;
      st.error = '';
      const body = { subject: s.id };
      if (st.tab === 'nuevo') {
        if (st.first.trim().length < 2) { st.error = 'Escribe tu nombre.'; return draw(); }
        if (st.last.trim().length < 2) { st.error = 'Escribe tu apellido.'; return draw(); }
        if (!st.house) { st.error = 'Elige tu casa.'; return draw(); }
        body.firstName = st.first.trim(); body.lastName = st.last.trim(); body.house = st.house;
      } else {
        if (!st.code.trim()) { st.error = 'Escribe tu código.'; return draw(); }
        body.code = st.code.trim();
      }
      st.busy = true; draw();
      try {
        const exam = await api('/api/exam/start', { method: 'POST', body });
        if (!exam.isNew && body.code) store.set('timo_code', body.code.trim().toUpperCase());
        startExam(exam);
      } catch (err) {
        st.busy = false; st.error = err.message; draw();
      }
    });
  };
  draw();
  let last = subjectStatus(windowFor(subj)) + windowFor(subj).sup;
  every(2000, () => {
    const cur = subjectStatus(windowFor(subj)) + windowFor(subj).sup;
    if (cur !== last && !st.busy) { last = cur; draw(); }
  });
}

// ---------- examen ----------

function startExam(exam) {
  window.removeEventListener('hashchange', route);
  clearTimers();
  syncClock(exam.now);
  S.exam = exam;
  S.exam.pastes = [];
  S.dirty = false;
  const firstEmpty = exam.answers.findIndex((a) => a === null);
  S.step = firstEmpty === -1 ? (exam.practical ? 10 : 10) : firstEmpty;
  store.set('timo_token', exam.token);
  app.dataset.house = exam.student.house;
  renderExam();
  every(1000, tickExam);
  every(15000, () => save());
}

window.addEventListener('beforeunload', (e) => {
  if (S.exam && !S.submitting) { save(true); e.preventDefault(); e.returnValue = ''; }
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && S.exam) save(true); });

function payload() {
  return { token: S.exam.token, answers: S.exam.answers, practical: S.exam.practical, pastes: S.exam.pastes };
}

async function save(force = false) {
  if (!S.exam || S.submitting || S.saving || (!S.dirty && !force)) return;
  S.saving = true;
  S.dirty = false;
  try {
    const r = await api('/api/exam/save', { method: 'POST', body: payload() });
    syncClock(r.now);
    if (S.offline) { S.offline = false; updateNet(); }
  } catch (e) {
    if (e.status === 0) { S.dirty = true; S.offline = true; updateNet(); }
    else if (e.status === 409) { submit(true); }
  } finally {
    S.saving = false;
  }
}

function updateNet() {
  const el = $('#net', app);
  if (el) el.classList.toggle('hidden', !S.offline);
}

function tickExam() {
  if (!S.exam) return;
  const left = S.exam.deadline - now();
  const el = $('#timer', app);
  if (el) {
    $('#timer-t', el).textContent = clock(left);
    el.classList.toggle('low', left < 5 * 60000);
    el.setAttribute('aria-label', 'Tiempo restante ' + clock(left));
  }
  if (left <= 0 && !S.submitting) submit(true);
}

function shield() {
  return `<svg width="38" height="44" viewBox="0 0 40 46" aria-hidden="true" style="flex:none">
    <path d="M20 2l16 6v14c0 11-7 18-16 22C11 40 4 33 4 22V8z" fill="var(--h2)"/>
    <path d="M20 6l12 4.5v11.5c0 8.5-5.2 14-12 17.3C13.2 36 8 30.5 8 22V10.5z" fill="var(--h1)"/>
    <path d="M14 18h12M20 14v18M15 26l5 6 5-6" fill="none" stroke="var(--h2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function starSvg(fill, stroke) {
  return `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5L2.5 9.3l6.6-.8z" fill="${fill}" stroke="${stroke}" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
}

function renderExam() {
  const e = S.exam;
  const left = e.deadline - now();
  const answered = e.answers.filter((a) => a !== null).length;
  const head = `
  <div class="houseband">
    ${shield()}
    <div class="info"><div class="subj">${e.supletorio ? 'Supletorio' : 'TIMO'} de ${esc(e.subject.nombre)}</div><div class="who">${esc(e.student.name)} · ${esc(e.student.house)}</div></div>
    <div class="timer ${left < 300000 ? 'low' : ''}" id="timer" role="timer" aria-label="Tiempo restante ${clock(left)}">${icon('hourglass', 18)}<span id="timer-t">${clock(left)}</span></div>
  </div><div class="stripe"></div>
  <div id="net" class="alert warn hidden" style="border-radius:0">${icon('warn', 18)}<span>Sin conexión. Tus respuestas se guardarán cuando vuelva internet.</span></div>`;

  const stars = `<div class="stars" role="group" aria-label="Preguntas">${e.questions.map((_, i) => {
    const done = e.answers[i] !== null;
    const cur = i === S.step;
    return `<button type="button" data-go="${i}" aria-label="Pregunta ${i + 1}${done ? ', respondida' : ''}" ${cur ? 'aria-current="step"' : ''}>${starSvg(done ? 'var(--h2)' : cur ? 'var(--ht)' : 'transparent', done || cur ? 'var(--h1)' : '#B9A57E')}</button>`;
  }).join('')}</div>`;

  let body;
  if (S.step < 10) {
    const q = e.questions[S.step];
    const enc = ENCOURAGE[Math.min(ENCOURAGE.length - 1, Math.floor(answered / 2))];
    body = `
    <div class="stack" style="gap:6px">
      <div class="between"><span style="font-weight:600">Pregunta ${S.step + 1} de 10</span><span class="small muted" style="font-style:italic">${enc}</span></div>
      ${stars}
    </div>
    <div class="qcard">
      <svg class="corner" style="left:6px;top:6px" viewBox="0 0 22 22" aria-hidden="true"><path d="M2 20V8a6 6 0 0 1 6-6h12M6 20v-9a5 5 0 0 1 5-5h9" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>
      <svg class="corner" style="right:6px;bottom:6px;transform:rotate(180deg)" viewBox="0 0 22 22" aria-hidden="true"><path d="M2 20V8a6 6 0 0 1 6-6h12M6 20v-9a5 5 0 0 1 5-5h9" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>
      <div class="ribbon">Pregunta ${S.step + 1}</div>
      <p>${esc(q.text)}</p>
    </div>
    <div class="options" role="radiogroup" aria-label="Opciones">
      ${q.options.map((o, j) => {
        const sel = e.answers[S.step] === j;
        return `<button type="button" class="option" role="radio" aria-checked="${sel}" data-opt="${j}">
          <svg class="seal" width="34" height="34" viewBox="-2 -2 40 40" aria-hidden="true"><circle cx="18" cy="18" r="16" fill="${sel ? 'var(--h1)' : '#F4ECDB'}" stroke="${sel ? 'var(--h2)' : '#B9A57E'}" stroke-width="1.4"/><text x="18" y="23.5" text-anchor="middle" font-family="IM Fell English SC, serif" font-size="17" fill="${sel ? '#fff' : '#2B2118'}">${'ABCD'[j]}</text></svg>
          <span class="txt">${esc(o)}</span>
          ${sel ? '<svg class="spark" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" fill="var(--h2)"/></svg>' : ''}
        </button>`;
      }).join('')}
    </div>
    <div class="grid2 push">
      <button type="button" class="btn" data-nav="-1" ${S.step === 0 ? 'disabled' : ''}>Anterior</button>
      <button type="button" class="btn house" data-nav="1">${S.step === 9 ? 'Caso práctico' : 'Siguiente'} ${icon('right', 16)}</button>
    </div>`;
  } else {
    body = `
    <div class="stack" style="gap:6px">
      <div class="between"><span style="font-weight:600">Caso práctico · 40 puntos</span><span class="small muted">Teoría: ${answered} de 10</span></div>
      ${stars}
    </div>
    <div class="scenario"><div class="who">Situación planteada por el Prof. ${esc(e.subject.profesor)}</div><p>${esc(e.scenario)}</p></div>
    <div class="field">
      <div class="between"><label class="lbl" for="resp">¿Qué harías tú?</label><span class="small muted" id="count">${e.practical.length} caracteres</span></div>
      <textarea class="textarea" id="resp" rows="9" maxlength="6000" placeholder="Cuenta paso a paso qué harías…">${esc(e.practical)}</textarea>
    </div>
    <p class="small" style="margin:0;color:var(--ink2)"><strong>Se valorará:</strong> comprensión de la situación · uso de lo aprendido en clase · creatividad.</p>
    <div class="row small muted" style="align-items:flex-start">${icon('quill', 20)}<span>Escribe con tus propias palabras: el Ministerio valora la creatividad y la honestidad. Si pegas texto, tu examinador lo verá.</span></div>
    <div class="grid2 push">
      <button type="button" class="btn" data-go="${Math.max(0, e.answers.findIndex((a) => a === null))}">Revisar teoría</button>
      <button type="button" class="btn house" id="entregar">Entregar examen</button>
    </div>`;
  }
  app.innerHTML = head + `<div class="body">${body}</div>`;
  updateNet();

  $$('[data-go]', app).forEach((b) => b.addEventListener('click', () => { S.step = Number(b.dataset.go); renderExam(); window.scrollTo(0, 0); }));
  $$('[data-opt]', app).forEach((b) => b.addEventListener('click', () => {
    e.answers[S.step] = Number(b.dataset.opt);
    S.dirty = true;
    renderExam();
  }));
  $$('[data-nav]', app).forEach((b) => b.addEventListener('click', () => {
    S.step = Math.max(0, Math.min(EXAM_STEPS - 1, S.step + Number(b.dataset.nav)));
    save();
    renderExam();
    window.scrollTo(0, 0);
  }));
  const ta = $('#resp', app);
  if (ta) {
    ta.addEventListener('input', () => { e.practical = ta.value; S.dirty = true; $('#count', app).textContent = ta.value.length + ' caracteres'; });
    ta.addEventListener('paste', (ev) => {
      const txt = (ev.clipboardData || window.clipboardData)?.getData('text') || '';
      if (txt.length >= 20) e.pastes.push({ chars: txt.length, at: now() });
    });
  }
  const ent = $('#entregar', app);
  if (ent) ent.addEventListener('click', async () => {
    const missing = e.answers.filter((a) => a === null).length;
    const empty = e.practical.trim().length === 0;
    const parts = [];
    if (missing) parts.push(`te faltan ${missing} pregunta${missing > 1 ? 's' : ''} por responder`);
    if (empty) parts.push('el caso práctico está vacío');
    const ok = await confirmModal({
      title: '¿Entregar el examen?',
      text: parts.length ? `Ojo: ${parts.join(' y ')}. Después de entregar no podrás cambiar nada.` : 'Después de entregar no podrás cambiar nada.',
      ok: 'Entregar', cancel: 'Seguir revisando',
    });
    if (ok) submit(false);
  });
}

async function submit(auto) {
  if (!S.exam || S.submitting) return;
  S.submitting = true;
  const e = S.exam;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await api('/api/exam/submit', { method: 'POST', body: payload() });
      finishExam({ code: r.code, late: !!r.late || auto, subject: e.subject, sup: e.supletorio, isNew: !store.get('timo_code') });
      return;
    } catch (err) {
      if (err.status === 409 && /entregado/.test(err.message)) {
        finishExam({ code: store.get('timo_code'), late: auto, subject: e.subject, sup: e.supletorio });
        return;
      }
      if (err.status !== 0 || i === 3) {
        S.submitting = false;
        toast(err.message, 4000);
        return;
      }
      await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
    }
  }
}

function finishExam(info) {
  clearTimers();
  store.del('timo_token');
  if (info.code) store.set('timo_code', info.code);
  S.exam = null;
  S.submitting = false;
  renderEntrega(info);
  window.addEventListener('hashchange', route);
}

const OWL = `<svg width="170" height="150" viewBox="0 0 170 150" aria-hidden="true">
  <g class="wing" style="transform-origin:62px 60px"><path d="M62 60C40 30 14 22 2 26c10 8 18 20 22 34 12-6 26-6 38 0z" fill="#C9B79A" stroke="#F6EEDC" stroke-width="1.5"/></g>
  <g class="wing" style="transform-origin:108px 60px"><path d="M108 60c22-30 48-38 60-34-10 8-18 20-22 34-12-6-26-6-38 0z" fill="#C9B79A" stroke="#F6EEDC" stroke-width="1.5"/></g>
  <path d="M60 48c0-14 11-24 25-24s25 10 25 24v26c0 16-11 28-25 28S60 90 60 74z" fill="#E6D8BE" stroke="#F6EEDC" stroke-width="1.5"/>
  <path d="M66 30l-4-10 10 6M104 30l4-10-10 6" fill="#E6D8BE" stroke="#F6EEDC" stroke-width="1.5" stroke-linejoin="round"/>
  <circle cx="76" cy="46" r="8" fill="#FFFBF1"/><circle cx="94" cy="46" r="8" fill="#FFFBF1"/>
  <circle cx="77" cy="47" r="3.6" fill="#2E1A33"/><circle cx="93" cy="47" r="3.6" fill="#2E1A33"/>
  <path d="M82 54l3 6 3-6z" fill="#D9A24A"/>
  <path d="M72 70c4 3 8 4 13 4s9-1 13-4M74 80c3 2 7 3 11 3s8-1 11-3" fill="none" stroke="#B5A07E" stroke-width="1.5" stroke-linecap="round"/>
  <g transform="translate(70 104) rotate(-6)"><rect x="0" y="0" width="34" height="24" rx="2" fill="#FBF6EA" stroke="#B9A57E"/><path d="M0 1l17 12 17-12" fill="none" stroke="#B9A57E" stroke-width="1.2"/><circle cx="17" cy="14" r="4.5" fill="#8E1F1F"/></g>
  <path d="M80 102l-2 6M90 102l2 6" stroke="#D9A24A" stroke-width="2" stroke-linecap="round"/></svg>`;

function renderEntrega(info) {
  window.scrollTo(0, 0);
  const release = S.schedule.cartaRelease;
  app.innerHTML = `
  <div class="flight">${NIGHT_SKY}<div class="owl">${OWL}</div><div class="stamp">ENVIADO</div></div>
  <div class="body center rise">
    <div class="stack" style="gap:4px">
      <h1 class="display" style="font-size:30px;line-height:1.1">¡Tu examen va volando al Ministerio!</h1>
      <p class="muted" style="margin:0">${info.sup ? 'Supletorio' : 'TIMO'} de ${esc(info.subject.nombre)}${info.late ? ' · se acabó el tiempo y se entregó lo que tenías' : ''}</p>
    </div>
    ${info.code ? `<div class="codecard">
      <div style="position:relative;font-size:15px;opacity:.92">Tu código de examinando</div>
      <div class="code">${esc(info.code)}</div>
      <button type="button" class="btn pill" id="copiar">${icon('copy', 18)} Copiar código</button>
    </div>
    <p style="margin:0;color:var(--ink2)">Guárdalo bien: lo usarás en tus próximos TIMOs y para abrir tu carta el <strong>${esc(dayLong(release))}</strong>. Haz una captura de esta pantalla por si acaso.</p>` : ''}
    <button type="button" class="btn push" style="width:100%" id="inicio">Volver al inicio</button>
  </div>`;
  $('#inicio', app).addEventListener('click', () => { if (location.hash === '#/' || !location.hash) route(); else location.hash = '#/'; });
  const b = $('#copiar', app);
  if (b) b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(info.code); toast('Código copiado'); } catch { toast('Mantén pulsado el código para copiarlo'); }
  });
  if (location.hash !== '#/') history.replaceState(null, '', '#/');
}

// ---------- carta ----------

function renderCarta() {
  const st = { code: store.get('timo_code') || '', busy: false, error: '', data: null };
  const draw = () => {
    if (st.data && st.data.student && st.data.student.house) app.dataset.house = st.data.student.house;
    let result = '';
    const d = st.data;
    if (d && d.estado === 'pronto') {
      result = `<div class="card center-text stack" style="gap:6px">${icon('envelope', 34)}
        <div class="display" style="font-size:24px">La lechuza aún no ha salido</div>
        <div>Tu carta llega el <strong>${esc(dayLong(d.release))}</strong>, a las ${esc(bothTimes(d.release))}.</div>
        <div class="small muted">Faltan <span data-dur="${d.release}">${duration(d.release - now())}</span></div></div>`;
    } else if (d && d.estado === 'retenida') {
      result = `<div class="card stack">
        <div class="row" style="color:var(--wax)">${icon('warn', 22)}<strong>Carta retenida</strong></div>
        <p style="margin:0">El Ministerio de Magia lamenta informarle que su carta está retenida. Aún esperamos las calificaciones de:</p>
        <ul style="margin:0;padding-left:20px">${d.faltan.map((f) => `<li><strong>${esc(f.nombre)}</strong> (Prof. ${esc(f.profesor)})</li>`).join('')}</ul>
        <p class="small muted" style="margin:0">Vuelve a mirar más tarde.</p></div>`;
    } else if (d && d.estado === 'lista') {
      result = `${cartaHtml(d)}
        <div class="grid2"><button type="button" class="btn house" id="descargar">${icon('download', 18)} Guardar imagen</button>
        <button type="button" class="btn" id="compartir">${icon('share', 18)} Compartir</button></div>
        <h2 style="font-size:19px;font-weight:600;margin-top:6px">Detalle por asignatura</h2>
        <p class="small muted" style="margin:0">Toca una asignatura para ver los comentarios del profesor y las preguntas falladas.</p>
        <div class="stack">${cartaDetailHtml(d)}</div>`;
    }
    app.innerHTML = `
    <div class="bar"><a class="back" href="#/">${icon('left', 16)} Volver</a>
      <div class="kicker">Ministerio de Magia</div><h1>Carta del Ministerio</h1></div>
    <div class="body">
      <form class="stack" id="f" novalidate>
        <div class="field"><label class="lbl" for="codigo">Tu código de examinando</label>
          <input class="input code" id="codigo" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="LECHUZA-482" value="${esc(st.code)}"></div>
        ${st.error ? `<div class="alert err" role="alert">${icon('warn', 18)}<span>${esc(st.error)}</span></div>` : ''}
        <button class="btn primary" type="submit" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Buscando tu carta…' : 'Abrir mi carta'}</button>
      </form>
      ${result}
    </div>`;
    $('#codigo', app).addEventListener('input', (ev) => { st.code = ev.target.value; });
    $('#f', app).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (!st.code.trim()) { st.error = 'Escribe tu código.'; return draw(); }
      st.busy = true; st.error = ''; draw();
      try {
        st.data = await api('/api/carta?code=' + encodeURIComponent(st.code.trim()));
        store.set('timo_code', st.code.trim().toUpperCase());
      } catch (err) { st.error = err.message; st.data = null; }
      st.busy = false; draw();
    });
    const dl = $('#descargar', app);
    if (dl) dl.addEventListener('click', async () => {
      const blob = await cartaImage(d);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `carta-timos-${d.student.code}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
    const sh = $('#compartir', app);
    if (sh) sh.addEventListener('click', async () => {
      try {
        const blob = await cartaImage(d);
        const file = new File([blob], `carta-timos-${d.student.code}.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Mi carta de los TIMOs' });
        else toast('Tu móvil no permite compartir directamente. Usa «Guardar imagen».', 4000);
      } catch { /* cancelado */ }
    });
  };
  draw();
  every(1000, () => $$('[data-dur]', app).forEach((el) => { el.textContent = duration(Number(el.dataset.dur) - now()); }));
}

boot();
