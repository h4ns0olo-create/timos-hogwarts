// Utilidades compartidas por alumnos, profesores y desarrollador.

export const CASTLE_TZ = 'America/Lima';
export const LETTER_NAMES = { E: 'Extraordinario', S: 'Supera las Expectativas', A: 'Aceptable', I: 'Insatisfactorio', D: 'Desastroso', T: 'Troll' };
export const HOUSE_COLORS = {
  Gryffindor: ['#7A1F1F', '#D4A93F'],
  Hufflepuff: ['#3A2E12', '#E0AE2A'],
  Ravenclaw: ['#1F3866', '#B07C45'],
  Slytherin: ['#1E4D33', '#A3ABB0'],
};

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ } },
};

let clockOffset = 0; // servidor - cliente
export function syncClock(serverNow) { if (serverNow) clockOffset = serverNow - Date.now(); }
export function now() { return Date.now() + clockOffset; }

export async function api(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), keepalive: method !== 'GET' });
  } catch {
    const e = new Error('No hay conexión. Revisa tu internet e inténtalo de nuevo.');
    e.status = 0;
    throw e;
  }
  let data = null;
  try { data = await res.json(); } catch { /* respuesta vacía */ }
  if (!res.ok) {
    const e = new Error((data && data.error) || 'Algo salió mal. Inténtalo de nuevo.');
    e.status = res.status;
    throw e;
  }
  return data;
}

// ---------- fechas ----------

const fmtCache = {};
function fmt(opts, tz) {
  const key = JSON.stringify(opts) + tz;
  fmtCache[key] = fmtCache[key] || new Intl.DateTimeFormat('es', { ...opts, timeZone: tz });
  return fmtCache[key];
}
export const localTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || CASTLE_TZ; } catch { return CASTLE_TZ; } })();
export function hhmm(ms, tz = CASTLE_TZ) { return fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, tz).format(ms); }
export function dayLong(ms, tz = CASTLE_TZ) { return fmt({ weekday: 'long', day: 'numeric', month: 'long' }, tz).format(ms); }
export function dayKey(ms, tz = CASTLE_TZ) { return fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }, tz).format(ms); }
export function weekdayLetter(ms) {
  const w = fmt({ weekday: 'short' }, CASTLE_TZ).format(ms).toLowerCase();
  return { lun: 'L', mar: 'M', mié: 'X', mie: 'X', jue: 'J', vie: 'V', sáb: 'S', sab: 'S', dom: 'D' }[w.replace('.', '')] || w[0].toUpperCase();
}
export function dayNum(ms) { return fmt({ day: 'numeric' }, CASTLE_TZ).format(ms); }
export function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

const TZ_NAMES = {
  'Europe/Madrid': 'España', 'Atlantic/Canary': 'Canarias', 'America/Mexico_City': 'México', 'America/Monterrey': 'México',
  'America/Merida': 'México', 'America/Cancun': 'Cancún', 'America/Tijuana': 'Tijuana', 'America/Puerto_Rico': 'Puerto Rico',
  'America/Santiago': 'Chile', 'America/Asuncion': 'Paraguay', 'America/Montevideo': 'Uruguay', 'America/Lima': 'Perú',
  'America/Bogota': 'Colombia', 'America/Caracas': 'Venezuela', 'America/Guayaquil': 'Ecuador', 'America/La_Paz': 'Bolivia',
  'America/Santo_Domingo': 'Rep. Dominicana', 'America/Guatemala': 'Guatemala', 'America/Costa_Rica': 'Costa Rica',
  'America/El_Salvador': 'El Salvador', 'America/Tegucigalpa': 'Honduras', 'America/Managua': 'Nicaragua', 'America/Panama': 'Panamá',
  'America/New_York': 'Nueva York', 'America/Los_Angeles': 'Los Ángeles', 'America/Chicago': 'Chicago',
};
export function localTzName() {
  if (localTz.startsWith('America/Argentina') || localTz === 'America/Buenos_Aires') return 'Argentina';
  return TZ_NAMES[localTz] || '';
}
export function sameAsCastle() { return hhmm(Date.now(), localTz) === hhmm(Date.now(), CASTLE_TZ); }
export function bothTimes(ms) {
  if (sameAsCastle()) return hhmm(ms) + ' (hora del castillo)';
  return hhmm(ms) + ' castillo · ' + hhmm(ms, localTz) + ' tu hora';
}

export function duration(ms) {
  ms = Math.max(0, ms);
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min`;
  return `${s} s`;
}
export function clock(ms) {
  ms = Math.max(0, ms);
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

// ---------- iconos ----------

const P = (d, extra = '') => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
export const ICONS = {
  scroll: P('<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2H8a2 2 0 0 1-2-2V4z"/><path d="M6 4a2 2 0 0 0-2 2v2h2M10 9h6M10 13h6"/>'),
  flask: P('<path d="M10 3h4M11 3v5l-5 9a2 2 0 0 0 1.8 3h8.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M8 14h8"/>'),
  wand: P('<path d="M4 20L16 8"/><path d="M18 3l.7 2.3L21 6l-2.3.7L18 9l-.7-2.3L15 6l2.3-.7z"/>'),
  sparkle: P('<path d="M4 20L15 9M14 4l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/><path d="M19 13l.5 1.5L21 15l-1.5.5L19 17l-.5-1.5L17 15l1.5-.5z"/>'),
  duck: P('<path d="M7 9a4 4 0 1 1 7.5 2H18c1.5 0 2.5 1 2.5 2.5C20.5 17 17 20 12 20s-8-2.5-8-6c0-2 1.3-3.3 3-3.5"/><path d="M7 9L3.5 10l3.5 1"/><circle cx="10" cy="8" r=".6" fill="currentColor"/>'),
  cat: P('<path d="M5 20v-9l-1-6 4 3h8l4-3-1 6v9"/><path d="M9 13h.01M15 13h.01M10.5 16.5L12 17.5l1.5-1"/>'),
  shield: P('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
  swirl: P('<path d="M12 12a2 2 0 1 0 2 2 4 4 0 1 0-4-4 6 6 0 1 0 6 6 8 8 0 1 0-8-8"/>'),
  leaf: P('<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15"/><path d="M5 19L13 11"/>'),
  star: P('<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>'),
  eye: P('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  cauldron: P('<path d="M4 9h16M5 9c0 5 2.5 9 7 9s7-4 7-9"/><path d="M7 20l1-2M17 20l-1-2M9 5c0-1 1-1 1-2M13 6c0-1 1-1.5 1-2.5"/>'),
  broom: P('<path d="M20 4L11 13"/><path d="M11 13c-2-1-4.5-.5-6 1.5L3 20l5.5-2c2-1.5 2.5-4 1.5-6"/><path d="M6 15l2 2"/>'),
  paw: P('<circle cx="7" cy="10" r="1.6"/><circle cx="10.5" cy="6.5" r="1.6"/><circle cx="14.5" cy="6.5" r="1.6"/><circle cx="18" cy="10" r="1.6"/><path d="M8.5 17c0-2.5 1.8-5 3.5-5s3.5 2.5 3.5 5c0 1.5-1.5 2-3.5 2s-3.5-.5-3.5-2z"/>'),
  hourglass: P('<path d="M7 3h10M7 21h10M8 3v3a4 4 0 0 0 1.5 3.1L12 12l-2.5 2.9A4 4 0 0 0 8 18v3M16 3v3a4 4 0 0 1-1.5 3.1L12 12l2.5 2.9A4 4 0 0 1 16 18v3"/>'),
  right: P('<path d="M9 6l6 6-6 6"/>', 'stroke-width="2"'),
  left: P('<path d="M15 6l-6 6 6 6"/>', 'stroke-width="2"'),
  check: P('<path d="M5 12l5 5 9-10"/>', 'stroke-width="2.6"'),
  copy: P('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>', 'stroke-width="2"'),
  lock: P('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  warn: P('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>', 'stroke-width="2"'),
  info: P('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  envelope: P('<rect x="3" y="6" width="18" height="13" rx="1.5"/><path d="M3 7l9 6 9-6"/>'),
  key: P('<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2"/>'),
  quill: P('<path d="M20 3c-6 1-11 6-13 13l-2 5M20 3c0 5-3 9-8 11M9 14l-3-3"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>', 'stroke-width="2.4"'),
  share: P('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>'),
  download: P('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>'),
  copies: P('<rect x="3" y="7" width="11" height="13" rx="1.5"/><path d="M10 4h9a1.5 1.5 0 0 1 1.5 1.5V17"/>', 'stroke-width="2"'),
};
export function icon(name, size) {
  const s = ICONS[name] || '';
  return size ? s.replace('width="22" height="22"', `width="${size}" height="${size}"`) : s;
}

export const SEAL = (size = 54) => `<svg width="${size}" height="${size}" viewBox="-2 -2 60 60" aria-hidden="true">
<circle cx="28" cy="28" r="25" fill="#8E1F1F"/>${[[52, 28], [45, 45], [28, 52], [11, 45], [4, 28], [11, 11], [28, 4], [45, 11]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="#8E1F1F"/>`).join('')}
<circle cx="28" cy="28" r="19" fill="none" stroke="#D98A80" stroke-width="1"/>
<text x="28" y="33" text-anchor="middle" font-family="IM Fell English SC, serif" font-size="15" fill="#F6E9E4">TEM</text></svg>`;

export const NIGHT_SKY = `<svg class="sky" viewBox="0 0 390 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
${[[30, 40, 1.6, 2.6, 0], [80, 110, 1.2, 3.1, 0.4], [120, 30, 1, 2.2, 1], [270, 24, 1.4, 2.8, 0.2], [330, 90, 1.8, 3.4, 0.8], [360, 30, 1, 2.4, 1.4], [300, 150, 1.2, 2.9, 0.6], [60, 180, 1.4, 3.2, 1.2], [200, 60, 1.1, 2.5, 1.8], [180, 200, 1.3, 3, 0.9]]
    .map(([x, y, r, d, del]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#F0D78C" style="animation: twinkle ${d}s infinite ${del}s"/>`).join('')}
</svg>`;

export function candle(style, size = 1, delay = 0) {
  const w = 22 * size;
  const h = 56 * size;
  return `<svg class="candle" width="${w}" height="${h}" viewBox="0 0 22 56" aria-hidden="true" style="${style}; animation-delay: ${delay}s">
<path class="flame" d="M11 2c3 5 4 8 4 11a4 4 0 0 1-8 0c0-3 1-6 4-11z" fill="#F0B84A" style="animation-delay: ${delay / 2}s"/>
<rect x="6" y="18" width="10" height="36" rx="2" fill="#F6EEDC"/></svg>`;
}

export function houseFlag(house) {
  const [a, b] = HOUSE_COLORS[house] || ['#2E1A33', '#D9B45A'];
  return `<span class="flag" aria-hidden="true"><i style="background:${a}"></i><i style="background:${b}"></i></span>`;
}

export function toast(msg, ms = 2600) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function confirmModal({ title, text, ok = 'Aceptar', cancel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mt">
      <h2 id="mt" class="display" style="font-size:26px">${esc(title)}</h2>
      <p style="margin:0">${esc(text)}</p>
      <div class="grid2"><button class="btn" data-a="0">${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="1">${esc(ok)}</button></div>
    </div>`;
    document.body.appendChild(back);
    const done = (v) => { back.remove(); resolve(v); };
    back.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (b) done(b.dataset.a === '1');
      else if (e.target === back) done(false);
    });
    back.querySelector('[data-a="1"]').focus();
  });
}

// ---------- carta del Ministerio ----------

export function badge(row) {
  if (row.estado === 'nota') return `<span class="badge ${'ESA'.includes(row.letra) ? 'pass' : 'fail'}" title="${esc(LETTER_NAMES[row.letra])}">${row.letra}</span>`;
  if (row.estado === 'np') return '<span class="badge np" title="No presentado">NP</span>';
  if (row.estado === 'justificado') return '<span class="badge j" title="Justificado">JUS</span>';
  if (row.estado === 'sin_derecho') return '<span class="badge np" title="Sin derecho a examen">SD</span>';
  if (row.estado === 'anulado') return '<span class="badge fail" style="font-size:11px" title="Anulado">ANU</span>';
  if (row.estado === 'sin_corregir') return '<span class="badge pend" title="Sin corregir">…</span>';
  return '<span class="badge pend">—</span>';
}

export function tallies(rows) {
  let ap = 0, su = 0, np = 0;
  for (const r of rows) {
    if (r.estado === 'nota') ('ESA'.includes(r.letra) ? ap++ : su++);
    else if (r.estado === 'np') np++;
  }
  return { ap, su, np };
}

export function cartaHtml(c) {
  const t = tallies(c.rows);
  return `<article class="carta" data-house="${esc(c.student.house)}" aria-label="Carta del Ministerio">
  <div class="frame">
    <header class="row" style="gap:12px">${SEAL(50)}
      <div><div class="display" style="font-size:22px;line-height:1.05">Ministerio de Magia</div>
      <div class="small" style="font-style:italic;color:var(--ink2)">Tribunal de Exámenes Mágicos</div>
      <div class="small" style="color:var(--ink2)">Resultados de los TIMOs</div></div>
    </header>
    <div style="height:1px;background:var(--line2)"></div>
    <div class="between" style="align-items:flex-end">
      <div><div class="tiny muted" style="letter-spacing:.06em">EXAMINANDO</div>
        <div style="font-size:19px;font-weight:700;line-height:1.15">${esc(c.student.name)}</div>
        <div class="row small" style="gap:6px">${houseFlag(c.student.house)} Casa ${esc(c.student.house)}</div></div>
      <div style="text-align:right"><div class="tiny muted" style="letter-spacing:.06em">CÓDIGO</div>
        <div class="mono" style="font-weight:700">${esc(c.student.code)}</div></div>
    </div>
    <table>
      <thead><tr><th>ASIGNATURA</th><th>TEORÍA /60</th><th>PRÁCTICA /40</th><th>NOTA</th></tr></thead>
      <tbody>${c.rows.map((r) => `<tr><td>${esc(r.nombre)}${r.supletorio ? ' <span class="tiny muted">(supletorio)</span>' : ''}</td>
        <td class="num">${r.estado === 'nota' || r.estado === 'sin_corregir' ? r.teoria : '—'}</td>
        <td class="num">${r.estado === 'nota' ? r.practica : '—'}</td><td>${badge(r)}</td></tr>`).join('')}</tbody>
    </table>
    <div class="tally">
      <div><b style="color:var(--h1)">${t.ap}</b><span class="tiny">aprobados</span></div>
      <div><b style="color:var(--wax)">${t.su}</b><span class="tiny">suspensos</span></div>
      <div><b>${t.np}</b><span class="tiny">no presentados</span></div>
    </div>
    <p class="tiny center-text" style="margin:0;color:var(--ink2)"><strong>Aprobado:</strong> E Extraordinario · S Supera las Expectativas · A Aceptable<br>
    <strong>Suspenso:</strong> I Insatisfactorio · D Desastroso · T Troll<br>
    NP No presentado · JUS Justificado · SD Sin derecho a examen · ANU Anulado</p>
  </div></article>`;
}

export function cartaDetailHtml(c) {
  const annulled = c.rows.filter((r) => r.estado === 'anulado').map((r) => `<details class="subj">
    <summary><span>${esc(r.nombre)}</span>${badge(r)}</summary>
    <div class="content"><div class="small" style="font-weight:600;color:var(--wax)">El Prof. ${esc(r.profesor)} anuló este TIMO.</div>
    <div class="quote">${esc(r.motivo)}</div></div></details>`).join('');
  return annulled + c.rows.filter((r) => r.estado === 'nota').map((r) => `<details class="subj">
    <summary><span>${esc(r.nombre)}</span><span class="row" style="gap:8px"><span class="small muted mono">${r.total}/100</span>${badge(r)}</span></summary>
    <div class="content">
      <div class="small muted">${r.supletorio ? 'Supletorio · ' : ''}Teoría ${r.teoria}/60 · Práctica ${r.practica}/40 · ${esc(LETTER_NAMES[r.letra])}</div>
      ${r.comentario ? `<div><div class="small" style="font-weight:600">Comentario del Prof. ${esc(r.profesor)}</div><div class="quote">${esc(r.comentario)}</div></div>` : ''}
      ${r.falladas.length ? `<div class="small" style="font-weight:600">Preguntas falladas</div>${r.falladas.map((f) => `<div class="card" style="padding:10px 12px">
        <div style="font-weight:600">${f.n}. ${esc(f.pregunta)}</div>
        <div class="small">Tu respuesta: ${f.tuya === null ? '<em>sin responder</em>' : esc(f.tuya)}</div>
        <div class="small" style="color:var(--ok)">Correcta: ${esc(f.correcta)}</div></div>`).join('')}` : '<div class="small" style="color:var(--ok)">¡Todas las preguntas teóricas bien!</div>'}
    </div></details>`).join('');
}

async function loadFonts() {
  try {
    await Promise.all([
      document.fonts.load('400 40px "IM Fell English SC"'),
      document.fonts.load('400 30px "EB Garamond"'),
      document.fonts.load('700 30px "EB Garamond"'),
      document.fonts.load('italic 400 30px "EB Garamond"'),
      document.fonts.load('700 30px "Courier Prime"'),
    ]);
  } catch { /* se usan fuentes del sistema */ }
}

// Dibuja la carta en formato historia (1080x1920) y devuelve un Blob PNG.
export async function cartaImage(c) {
  await loadFonts();
  const W = 1080, H = 1920;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const [h1, h2] = HOUSE_COLORS[c.student.house] || ['#2E1A33', '#D9B45A'];
  const serif = '"EB Garamond", Georgia, serif', disp = '"IM Fell English SC", Georgia, serif', mono = '"Courier Prime", monospace';

  g.fillStyle = '#F7EFDD'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#A88D5F'; g.lineWidth = 4; g.strokeRect(40, 40, W - 80, H - 80); g.lineWidth = 2; g.strokeRect(54, 54, W - 108, H - 108);

  // sello
  g.fillStyle = '#8E1F1F';
  g.beginPath(); g.arc(W / 2, 190, 78, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.beginPath(); g.arc(W / 2 + Math.cos(a) * 74, 190 + Math.sin(a) * 74, 15, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = '#D98A80'; g.lineWidth = 3; g.beginPath(); g.arc(W / 2, 190, 58, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#F6E9E4'; g.font = `44px ${disp}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TEM', W / 2, 194);

  g.fillStyle = '#2B2118'; g.font = `68px ${disp}`; g.fillText('Ministerio de Magia', W / 2, 330);
  g.fillStyle = '#4A3B2A'; g.font = `italic 38px ${serif}`; g.fillText('Resultados de los TIMOs', W / 2, 392);
  g.fillStyle = '#B9A57E'; g.fillRect(140, 440, W - 280, 2);

  g.textAlign = 'left'; g.fillStyle = '#6B5A45'; g.font = `28px ${serif}`; g.fillText('EXAMINANDO', 110, 495);
  g.fillStyle = '#2B2118'; g.font = `700 50px ${serif}`; g.fillText(c.student.name.slice(0, 28), 110, 548);
  g.fillStyle = h1; g.fillRect(110, 584, 18, 18); g.fillStyle = h2; g.fillRect(110, 602, 18, 18);
  g.fillStyle = '#2B2118'; g.font = `36px ${serif}`; g.fillText('Casa ' + c.student.house, 142, 604);
  g.textAlign = 'right'; g.fillStyle = '#6B5A45'; g.font = `28px ${serif}`; g.fillText('CÓDIGO', W - 110, 495);
  g.fillStyle = '#2B2118'; g.font = `700 40px ${mono}`; g.fillText(c.student.code, W - 110, 548);

  let y = 690;
  const cols = { name: 110, te: 650, pr: 790, nota: 925 };
  g.font = `26px ${serif}`; g.fillStyle = '#6B5A45';
  g.textAlign = 'left'; g.fillText('ASIGNATURA', cols.name, y);
  g.textAlign = 'center'; g.fillText('TEORÍA', cols.te, y); g.fillText('PRÁCTICA', cols.pr, y); g.fillText('NOTA', cols.nota, y);
  y += 26; g.fillStyle = '#A88D5F'; g.fillRect(110, y, W - 220, 2);
  const rowH = 60;
  for (const r of c.rows) {
    y += rowH;
    g.textAlign = 'left'; g.fillStyle = '#2B2118'; g.font = `36px ${serif}`;
    let name = r.nombre;
    while (g.measureText(name).width > 470 && name.length > 4) name = name.slice(0, -2);
    if (name !== r.nombre) name = name.trim() + '…';
    g.fillText(name, cols.name, y);
    g.textAlign = 'center'; g.font = `34px ${mono}`;
    g.fillText(r.estado === 'nota' || r.estado === 'sin_corregir' ? String(r.teoria) : '—', cols.te, y);
    g.fillText(r.estado === 'nota' ? String(r.practica) : '—', cols.pr, y);
    const label = r.estado === 'nota' ? r.letra : { np: 'NP', justificado: 'JUS', sin_derecho: 'SD', anulado: 'ANU' }[r.estado] || '—';
    const pass = r.estado === 'nota' && 'ESA'.includes(r.letra);
    const fail = (r.estado === 'nota' && !pass) || r.estado === 'anulado';
    if (pass) { g.fillStyle = h1; g.fillRect(cols.nota - 34, y - 26, 68, 50); g.fillStyle = '#fff'; }
    else if (fail) { g.strokeStyle = '#8E1F1F'; g.lineWidth = 4; g.strokeRect(cols.nota - 32, y - 24, 64, 46); g.fillStyle = '#8E1F1F'; }
    else { g.fillStyle = r.estado === 'justificado' ? '#E4EDE2' : '#E2D5B8'; g.fillRect(cols.nota - 34, y - 26, 68, 50); g.fillStyle = '#3A2E20'; }
    g.font = label.length > 1 ? `700 24px ${serif}` : `700 38px ${serif}`;
    g.fillText(label, cols.nota, y + 1);
    g.fillStyle = '#CDBB94';
    for (let x = 110; x < W - 110; x += 10) g.fillRect(x, y + 30, 5, 2);
  }
  const t = tallies(c.rows);
  y += 110;
  const boxes = [[t.ap, 'aprobados', h1], [t.su, 'suspensos', '#8E1F1F'], [t.np, 'no presentados', '#4A3B2A']];
  const bw = (W - 220 - 40) / 3;
  boxes.forEach(([n, l, col], i) => {
    const x = 110 + i * (bw + 20);
    g.fillStyle = '#EFE4CB'; g.fillRect(x, y - 60, bw, 120);
    g.textAlign = 'center'; g.fillStyle = col; g.font = `700 56px ${serif}`; g.fillText(String(n), x + bw / 2, y - 12);
    g.fillStyle = '#4A3B2A'; g.font = `28px ${serif}`; g.fillText(l, x + bw / 2, y + 36);
  });
  g.fillStyle = '#4A3B2A'; g.font = `26px ${serif}`; g.textAlign = 'center';
  g.fillText('E Extraordinario · S Supera las Expectativas · A Aceptable', W / 2, H - 162);
  g.fillText('I Insatisfactorio · D Desastroso · T Troll · NP No presentado', W / 2, H - 126);
  g.font = `22px ${serif}`;
  g.fillText('JUS Justificado · SD Sin derecho a examen · ANU Anulado', W / 2, H - 94);
  g.fillStyle = '#6B5A45'; g.font = `italic 24px ${serif}`; g.fillText('Tribunal de Exámenes Mágicos', W / 2, H - 70);
  return new Promise((resolve) => cv.toBlob(resolve, 'image/png'));
}
