import {
  SUBJECTS, CASAS, DURACION_MIN, LIMITE_PREGUNTAS, SUPLETORIO_DIAS, LIMITE_SUPLETORIO, CORRECCION_HASTA,
  CARTA_RELEASE, CASTLE_TZ, PREGUNTAS_POR_EXAMEN, PUNTOS_POR_PREGUNTA, PAUTA, castleToMs, subjectById,
} from './config.js';
import {
  HttpError, json, readJson, signToken, verifyToken, randomId, makeCode, normalizeCode, nameKey,
  shuffledIdentity, similarity, letterOf,
} from './util.js';
import { ensureSchema } from './schema.js';

const GRACE_MS = 45 * 1000;           // margen para envíos que llegan justo al acabar
const SESSION_MS = 12 * 3600 * 1000;  // duración de la sesión de profesor/admin
const SIMILAR_WARN = 0.5;
const DAY_MS = 86400000;
const SUP = '#sup';                   // sufijo de los cambios de horario del supletorio

// Ronda 0 = TIMO, ronda 1 = supletorio. Cada una tiene sus propias preguntas y caso práctico.
const ROUNDS = [
  { q: 'questions', p: 'practicals' },
  { q: 'sup_questions', p: 'sup_practicals' },
];
const roundOf = (v) => (Number(v) === 1 ? 1 : 0);
const cleanName = (v) => String(v || '').trim().replace(/\s+/g, ' ');

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      await ensureSchema(env.DB);
      return await route(request, env, url);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Error interno del Ministerio. Inténtalo de nuevo.' }, 500);
    }
  },
};

// ---------- enrutado ----------

const ROUTES = [];
function on(method, pattern, handler) {
  ROUTES.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler });
}

async function route(request, env, url) {
  for (const r of ROUTES) {
    if (r.method !== request.method) continue;
    const m = url.pathname.match(r.re);
    if (m) return r.handler({ request, env, url, params: m.groups || {} });
  }
  throw new HttpError(404, 'No encontrado');
}

// ---------- tiempos ----------

async function loadOverrides(env) {
  const { results } = await env.DB.prepare('SELECT subject, opens_at, duration_min FROM overrides').all();
  const map = {};
  for (const r of results) map[r.subject] = r;
  return map;
}

function timing(subject, overrides) {
  const base = castleToMs(subject.inicio);
  const o = overrides[subject.id];
  const os = overrides[subject.id + SUP];
  const opens = o ? o.opens_at : base;
  const closes = opens + (o ? o.duration_min : DURACION_MIN) * 60000;
  const supOpens = os ? os.opens_at : base + SUPLETORIO_DIAS * DAY_MS;
  const supCloses = supOpens + (os ? os.duration_min : DURACION_MIN) * 60000;
  return {
    opens, closes, supOpens, supCloses,
    editableUntil: Math.min(castleToMs(LIMITE_PREGUNTAS), opens),
    supEditableUntil: Math.min(castleToMs(LIMITE_SUPLETORIO), supOpens),
    gradeBy: castleToMs(CORRECCION_HASTA),
    override: !!o, supOverride: !!os,
  };
}
const windowClose = (t, round) => (round ? t.supCloses : t.closes);

function publicSubject(s, t) {
  return {
    id: s.id, nombre: s.nombre, profesor: s.profesor, icono: s.icono,
    opens: t.opens, closes: t.closes, supOpens: t.supOpens, supCloses: t.supCloses,
  };
}

// ---------- sesiones ----------

async function auth(request, env, role) {
  const h = request.headers.get('authorization') || '';
  const p = await verifyToken(h.replace(/^Bearer\s+/i, ''), env.SESSION_SECRET);
  if (!p) throw new HttpError(401, 'Tu sesión ha caducado. Vuelve a entrar.');
  if (role === 'admin' && p.role !== 'admin') throw new HttpError(403, 'Acceso restringido');
  return p;
}

function canSubject(session, subjectId) {
  return session.role === 'admin' || (session.subjects || []).includes(subjectId);
}

function profKeys(env) {
  try {
    return JSON.parse(env.PROF_KEYS || '{}');
  } catch {
    return {};
  }
}

function requireSubject(session, id) {
  const s = subjectById(id);
  if (!s) throw new HttpError(404, 'Asignatura desconocida');
  if (!canSubject(session, id)) throw new HttpError(403, 'Esta asignatura no es tuya');
  return s;
}

// ---------- utilidades de exámenes ----------

async function getQuestions(env, subjectId, round = 0) {
  const { results } = await env.DB.prepare(`SELECT idx, text, options, correct FROM ${ROUNDS[round].q} WHERE subject = ? ORDER BY idx`).bind(subjectId).all();
  return results.map((r) => ({ idx: r.idx, text: r.text, options: JSON.parse(r.options), correct: r.correct }));
}

async function getPractical(env, subjectId, round = 0) {
  return env.DB.prepare(`SELECT scenario, notes, shuffle FROM ${ROUNDS[round].p} WHERE subject = ?`).bind(subjectId).first();
}

function gradeTheory(questions, perms, answers) {
  let score = 0;
  const wrong = [];
  questions.forEach((q, i) => {
    const shown = answers[i];
    const original = shown === null || shown === undefined ? null : perms[i][shown];
    if (original === q.correct) score += PUNTOS_POR_PREGUNTA;
    else wrong.push({ n: i + 1, original });
  });
  return { score, wrong };
}

// Cierra los intentos cuyo tiempo ya terminó y no se entregaron.
async function finalizeExpired(env, subjectId) {
  const now = Date.now();
  const sql = 'SELECT id, subject, round, answers, perms, deadline FROM attempts WHERE submitted_at IS NULL AND deadline < ?' + (subjectId ? ' AND subject = ?' : '');
  const stmt = subjectId ? env.DB.prepare(sql).bind(now - GRACE_MS, subjectId) : env.DB.prepare(sql).bind(now - GRACE_MS);
  const { results } = await stmt.all();
  if (!results.length) return;
  const cache = {};
  const updates = [];
  for (const a of results) {
    const key = a.subject + '|' + a.round;
    cache[key] = cache[key] || (await getQuestions(env, a.subject, roundOf(a.round)));
    const { score } = gradeTheory(cache[key], JSON.parse(a.perms), JSON.parse(a.answers));
    updates.push(env.DB.prepare('UPDATE attempts SET submitted_at = ?, theory = ? WHERE id = ? AND submitted_at IS NULL').bind(a.deadline, score, a.id));
  }
  await env.DB.batch(updates);
}

function examPayload(attempt, student, subject, questions, practical) {
  const perms = JSON.parse(attempt.perms);
  return {
    token: attempt.token,
    subject: { id: subject.id, nombre: subject.nombre, profesor: subject.profesor, icono: subject.icono },
    student: { name: student.name, house: student.house },
    supletorio: roundOf(attempt.round) === 1,
    deadline: attempt.deadline,
    now: Date.now(),
    questions: questions.map((q, i) => ({ text: q.text, options: perms[i].map((o) => q.options[o]) })),
    scenario: practical.scenario,
    answers: JSON.parse(attempt.answers),
    practical: attempt.practical,
    submitted: !!attempt.submitted_at,
  };
}

function cleanAnswers(raw) {
  const out = [];
  for (let i = 0; i < PREGUNTAS_POR_EXAMEN; i++) {
    const v = Array.isArray(raw) ? raw[i] : null;
    out.push(Number.isInteger(v) && v >= 0 && v <= 3 ? v : null);
  }
  return out;
}

function cleanPastes(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).map((p) => ({
    chars: Math.max(0, Math.min(100000, Number(p && p.chars) || 0)),
    at: Math.max(0, Number(p && p.at) || 0),
  }));
}

async function attemptByToken(env, token) {
  if (!token || typeof token !== 'string') throw new HttpError(400, 'Falta el examen');
  const a = await env.DB.prepare('SELECT * FROM attempts WHERE token = ?').bind(token).first();
  if (!a) throw new HttpError(404, 'No encontramos tu examen');
  return a;
}

async function nameList(env, table, subjectId) {
  const { results } = await env.DB.prepare(`SELECT name, name_key AS key FROM ${table} WHERE subject = ? ORDER BY name`).bind(subjectId).all();
  return results;
}

function readFullName(body) {
  const first = cleanName(body.firstName);
  const last = cleanName(body.lastName);
  if (first.length < 2 || last.length < 2) throw new HttpError(400, 'Escribe el nombre y el apellido del alumno.');
  return first + ' ' + last;
}

// ---------- API pública ----------

on('GET', '/api/schedule', async ({ env }) => {
  const overrides = await loadOverrides(env);
  return json({
    now: Date.now(),
    castleTz: CASTLE_TZ,
    durationMin: DURACION_MIN,
    cartaRelease: castleToMs(CARTA_RELEASE),
    correccionHasta: castleToMs(CORRECCION_HASTA),
    houses: CASAS,
    subjects: SUBJECTS.map((s) => publicSubject(s, timing(s, overrides))),
  });
});

on('POST', '/api/exam/start', async ({ request, env }) => {
  const body = await readJson(request);
  const subject = subjectById(body.subject);
  if (!subject) throw new HttpError(400, 'Asignatura desconocida');
  const now = Date.now();
  const t = timing(subject, await loadOverrides(env));
  let round;
  if (now >= t.opens && now < t.closes) round = 0;
  else if (now >= t.supOpens && now < t.supCloses) round = 1;
  else if (now < t.opens) throw new HttpError(409, 'Este examen todavía no ha empezado.');
  else throw new HttpError(409, 'Este examen ya ha terminado.');

  const questions = await getQuestions(env, subject.id, round);
  const practical = await getPractical(env, subject.id, round);
  if (questions.length < PREGUNTAS_POR_EXAMEN || !practical) {
    throw new HttpError(409, `El profesor aún no ha terminado de preparar este ${round ? 'supletorio' : 'examen'}. Avisa al profesor Spencer.`);
  }

  let student;
  let isNew = false;
  let newName = null;
  if (body.code) {
    student = await env.DB.prepare('SELECT * FROM students WHERE code = ?').bind(normalizeCode(body.code)).first();
    if (!student) throw new HttpError(404, 'Ese código no existe. Revísalo bien, letra por letra.');
  } else {
    const first = cleanName(body.firstName);
    const last = cleanName(body.lastName);
    if (first.length < 2) throw new HttpError(400, 'Escribe tu nombre.');
    if (last.length < 2) throw new HttpError(400, 'Escribe tu apellido.');
    if (first.length + last.length > 60) throw new HttpError(400, 'El nombre es demasiado largo.');
    if (!CASAS.includes(body.house)) throw new HttpError(400, 'Elige tu casa.');
    newName = first + ' ' + last;
    const existing = await env.DB.prepare('SELECT * FROM students WHERE name_key = ?').bind(nameKey(newName)).first();
    if (existing) {
      // Alumno nuevo que cerró la página a mitad de su primer examen: aún no tiene código, así que retoma con nombre y casa.
      const { results: prev } = await env.DB.prepare('SELECT subject, submitted_at FROM attempts WHERE code = ?').bind(existing.code).all();
      const resumable = existing.house === body.house &&
        (prev.length === 0 || (prev.length === 1 && prev[0].subject === subject.id && !prev[0].submitted_at));
      if (!resumable) throw new HttpError(409, 'Ya hay un alumno con ese nombre que hizo otro TIMO. Si eres tú, entra con tu código (pestaña «Ya tengo código»).');
      student = existing;
    }
  }
  const studentKey = student ? student.name_key : nameKey(newName);
  if (student && round === 1) {
    const prevAttempt = await env.DB.prepare('SELECT round FROM attempts WHERE code = ? AND subject = ?').bind(student.code, subject.id).first();
    if (prevAttempt && roundOf(prevAttempt.round) === 0) throw new HttpError(409, 'Ya hiciste este TIMO, así que no necesitas el supletorio.');
  }
  const blocked = await env.DB.prepare('SELECT 1 FROM blocked WHERE subject = ? AND name_key = ?').bind(subject.id, studentKey).first();
  if (blocked) {
    throw new HttpError(403, 'Tu profesor ha indicado que no tienes derecho a presentar este TIMO. Si crees que es un error, habla con él.');
  }
  if (round === 1) {
    const excused = await env.DB.prepare('SELECT name FROM excused WHERE subject = ? AND name_key = ?').bind(subject.id, studentKey).first();
    if (!excused) throw new HttpError(403, 'El supletorio es solo para alumnos con ausencia justificada. Si crees que es un error, habla con tu profesor.');
    if (newName) newName = excused.name; // se guarda el nombre tal como lo escribió el profesor
  }
  if (!student) {
    let code;
    for (let i = 0; i < 20; i++) {
      code = makeCode();
      const clash = await env.DB.prepare('SELECT 1 FROM students WHERE code = ?').bind(code).first();
      if (!clash) break;
    }
    student = { code, name: newName, name_key: studentKey, house: body.house, created_at: now };
    await env.DB.prepare('INSERT INTO students (code, name, name_key, house, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(student.code, student.name, student.name_key, student.house, now).run();
    isNew = true;
  }

  let attempt = await env.DB.prepare('SELECT * FROM attempts WHERE code = ? AND subject = ?').bind(student.code, subject.id).first();
  if (attempt && attempt.submitted_at) throw new HttpError(409, round ? 'Ya hiciste este TIMO, así que no necesitas el supletorio.' : 'Ya entregaste este examen.');
  if (attempt && roundOf(attempt.round) !== round) throw new HttpError(409, 'Ya hiciste este TIMO, así que no necesitas el supletorio.');
  if (!attempt) {
    const perms = questions.map(() => (practical.shuffle ? shuffledIdentity(4) : [0, 1, 2, 3]));
    attempt = {
      id: randomId(12), token: randomId(24), code: student.code, subject: subject.id, round, started_at: now,
      deadline: windowClose(t, round), submitted_at: null, answers: JSON.stringify(Array(PREGUNTAS_POR_EXAMEN).fill(null)),
      perms: JSON.stringify(perms), practical: '', pastes: '[]',
    };
    await env.DB.prepare('INSERT INTO attempts (id, token, code, subject, round, started_at, deadline, answers, perms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(attempt.id, attempt.token, attempt.code, attempt.subject, round, attempt.started_at, attempt.deadline, attempt.answers, attempt.perms).run();
  }
  return json({ ...examPayload(attempt, student, subject, questions, practical), isNew });
});

on('GET', '/api/exam/resume', async ({ env, url }) => {
  const a = await attemptByToken(env, url.searchParams.get('token'));
  if (a.submitted_at || Date.now() > a.deadline + GRACE_MS) throw new HttpError(409, 'Este examen ya terminó.');
  const subject = subjectById(a.subject);
  const round = roundOf(a.round);
  const student = await env.DB.prepare('SELECT * FROM students WHERE code = ?').bind(a.code).first();
  return json(examPayload(a, student, subject, await getQuestions(env, a.subject, round), await getPractical(env, a.subject, round)));
});

async function saveAttempt(env, body, submit) {
  const a = await attemptByToken(env, body.token);
  if (a.submitted_at) throw new HttpError(409, 'Este examen ya está entregado.');
  const now = Date.now();
  if (now > a.deadline + GRACE_MS) {
    await finalizeExpired(env, a.subject);
    if (submit) return { submitted: true, late: true, code: a.code, subject: a.subject };
    throw new HttpError(409, 'Se acabó el tiempo. Se ha entregado lo último que se guardó.');
  }
  const answers = cleanAnswers(body.answers);
  const practical = String(body.practical || '').slice(0, 6000);
  const pastes = cleanPastes(body.pastes);
  if (!submit) {
    await env.DB.prepare('UPDATE attempts SET answers = ?, practical = ?, pastes = ? WHERE id = ? AND submitted_at IS NULL')
      .bind(JSON.stringify(answers), practical, JSON.stringify(pastes), a.id).run();
    return { saved: true, now };
  }
  const { score } = gradeTheory(await getQuestions(env, a.subject, roundOf(a.round)), JSON.parse(a.perms), answers);
  await env.DB.prepare('UPDATE attempts SET answers = ?, practical = ?, pastes = ?, submitted_at = ?, theory = ? WHERE id = ? AND submitted_at IS NULL')
    .bind(JSON.stringify(answers), practical, JSON.stringify(pastes), now, score, a.id).run();
  return { submitted: true, code: a.code, at: now, subject: a.subject };
}

on('POST', '/api/exam/save', async ({ request, env }) => json(await saveAttempt(env, await readJson(request), false)));
on('POST', '/api/exam/submit', async ({ request, env }) => json(await saveAttempt(env, await readJson(request), true)));

// ---------- carta ----------

// Estado de un alumno en una asignatura en la que no tiene examen.
function absentState(now, t, blocked, excused) {
  if (now < t.closes) return 'pendiente';
  if (blocked) return 'sin_derecho';
  if (excused) return now < t.supCloses ? 'pendiente' : 'justificado';
  return 'np';
}

async function buildCarta(env, code, { ignoreRelease = false } = {}) {
  const student = await env.DB.prepare('SELECT code, name, name_key, house FROM students WHERE code = ?').bind(normalizeCode(code)).first();
  if (!student) throw new HttpError(404, 'Ese código no existe. Revísalo bien, letra por letra.');
  const now = Date.now();
  const release = castleToMs(CARTA_RELEASE);
  if (!ignoreRelease && now < release) return { estado: 'pronto', release, student: { name: student.name } };

  await finalizeExpired(env);
  const overrides = await loadOverrides(env);
  const { results: attempts } = await env.DB.prepare('SELECT * FROM attempts WHERE code = ?').bind(student.code).all();
  const { results: exc } = await env.DB.prepare('SELECT subject FROM excused WHERE name_key = ?').bind(student.name_key).all();
  const excusedSet = new Set(exc.map((j) => j.subject));
  const { results: blk } = await env.DB.prepare('SELECT subject FROM blocked WHERE name_key = ?').bind(student.name_key).all();
  const blockedSet = new Set(blk.map((b) => b.subject));
  const bySubject = Object.fromEntries(attempts.map((a) => [a.subject, a]));

  const rows = [];
  const faltan = [];
  for (const s of SUBJECTS) {
    const t = timing(s, overrides);
    const a = bySubject[s.id];
    if (!a) {
      rows.push({ id: s.id, nombre: s.nombre, estado: absentState(now, t, blockedSet.has(s.id), excusedSet.has(s.id)) });
      continue;
    }
    const round = roundOf(a.round);
    if (a.annulled) {
      rows.push({ id: s.id, nombre: s.nombre, profesor: s.profesor, estado: 'anulado', motivo: a.annul_reason, supletorio: round === 1 });
      continue;
    }
    if (!a.submitted_at) {
      rows.push({ id: s.id, nombre: s.nombre, estado: 'pendiente' });
      continue;
    }
    if (!a.graded_at) {
      faltan.push({ nombre: s.nombre, profesor: s.profesor });
      rows.push({ id: s.id, nombre: s.nombre, estado: 'sin_corregir', teoria: a.theory });
      continue;
    }
    const questions = await getQuestions(env, s.id, round);
    const { wrong } = gradeTheory(questions, JSON.parse(a.perms), JSON.parse(a.answers));
    const scores = JSON.parse(a.scores || '{}');
    const practica = PAUTA.reduce((sum, p) => sum + (scores[p.key] || 0), 0);
    const total = a.theory + practica;
    rows.push({
      id: s.id, nombre: s.nombre, profesor: s.profesor, estado: 'nota', teoria: a.theory, practica, total,
      letra: letterOf(total), comentario: a.comment, supletorio: round === 1,
      falladas: wrong.map((w) => {
        const q = questions[w.n - 1];
        return { n: w.n, pregunta: q.text, tuya: w.original === null ? null : q.options[w.original], correcta: q.options[q.correct] };
      }),
    });
  }
  const student_ = { name: student.name, house: student.house, code: student.code };
  if (faltan.length && !ignoreRelease) return { estado: 'retenida', faltan, student: student_ };
  return { estado: 'lista', student: student_, rows, faltan };
}

on('GET', '/api/carta', async ({ env, url }) => json(await buildCarta(env, url.searchParams.get('code'))));

// ---------- profesores ----------

on('POST', '/api/prof/login', async ({ request, env }) => {
  const body = await readJson(request);
  const keys = profKeys(env);
  const pw = String(body.password || '');
  const subjects = Object.prototype.hasOwnProperty.call(keys, pw) ? keys[pw].filter((id) => subjectById(id)) : null;
  if (!subjects || !subjects.length) throw new HttpError(401, 'Contraseña incorrecta.');
  const token = await signToken({ role: 'prof', subjects, exp: Date.now() + SESSION_MS }, env.SESSION_SECRET);
  return json({ token, profesor: subjectById(subjects[0]).profesor });
});

async function count(env, sql, ...args) {
  const r = await env.DB.prepare(sql).bind(...args).first();
  return (r && r.n) || 0;
}

async function subjectStatus(env, s, overrides, now) {
  const t = timing(s, overrides);
  const counts = await env.DB.prepare(
    'SELECT COUNT(*) AS total, SUM(CASE WHEN graded_at IS NOT NULL OR annulled = 1 THEN 1 ELSE 0 END) AS graded FROM attempts WHERE subject = ?'
  ).bind(s.id).first();
  const fase = (o, c) => (now < o ? 'preparar' : now < c ? 'en_curso' : 'corregir');
  return {
    id: s.id, nombre: s.nombre, profesor: s.profesor, icono: s.icono, ...t,
    fase: fase(t.opens, t.closes),
    supFase: fase(t.supOpens, t.supCloses),
    editable: now < t.editableUntil,
    supEditable: now < t.supEditableUntil,
    preguntas: await count(env, 'SELECT COUNT(*) AS n FROM questions WHERE subject = ?', s.id),
    caso: (await count(env, 'SELECT COUNT(*) AS n FROM practicals WHERE subject = ?', s.id)) > 0,
    supPreguntas: await count(env, 'SELECT COUNT(*) AS n FROM sup_questions WHERE subject = ?', s.id),
    supCaso: (await count(env, 'SELECT COUNT(*) AS n FROM sup_practicals WHERE subject = ?', s.id)) > 0,
    justificados: await count(env, 'SELECT COUNT(*) AS n FROM excused WHERE subject = ?', s.id),
    alumnos: counts.total || 0, corregidos: counts.graded || 0,
  };
}

on('GET', '/api/prof/overview', async ({ request, env }) => {
  const session = await auth(request, env);
  const overrides = await loadOverrides(env);
  const now = Date.now();
  await finalizeExpired(env);
  const ids = session.role === 'admin' ? SUBJECTS.map((s) => s.id) : session.subjects;
  const list = [];
  for (const id of ids) list.push(await subjectStatus(env, subjectById(id), overrides, now));
  return json({ now, subjects: list, pauta: PAUTA });
});

async function slots(env, subjectId, round) {
  const questions = await getQuestions(env, subjectId, round);
  return Array.from({ length: PREGUNTAS_POR_EXAMEN }, (_, i) => questions.find((q) => q.idx === i + 1) || null);
}

on('GET', '/api/prof/subject/:id', async ({ request, env, params }) => {
  const session = await auth(request, env);
  const s = requireSubject(session, params.id);
  const status = await subjectStatus(env, s, await loadOverrides(env), Date.now());
  return json({
    status, pauta: PAUTA,
    questions: await slots(env, s.id, 0),
    practical: (await getPractical(env, s.id, 0)) || null,
    supQuestions: await slots(env, s.id, 1),
    supPractical: (await getPractical(env, s.id, 1)) || null,
    excused: await nameList(env, 'excused', s.id),
  });
});

function assertEditable(session, s, overrides, round) {
  const t = timing(s, overrides);
  if (session.role !== 'admin' && Date.now() >= (round ? t.supEditableUntil : t.editableUntil)) {
    throw new HttpError(409, `El plazo para preparar ${round ? 'el supletorio' : 'este examen'} ya terminó. Habla con el profesor Spencer.`);
  }
}

on('PUT', '/api/prof/question/:id/:idx', async ({ request, env, params, url }) => {
  const session = await auth(request, env);
  const s = requireSubject(session, params.id);
  const round = roundOf(url.searchParams.get('round'));
  assertEditable(session, s, await loadOverrides(env), round);
  const idx = Number(params.idx);
  if (!Number.isInteger(idx) || idx < 1 || idx > PREGUNTAS_POR_EXAMEN) throw new HttpError(400, 'Número de pregunta no válido');
  const body = await readJson(request);
  const text = String(body.text || '').trim().slice(0, 600);
  const options = Array.isArray(body.options) ? body.options.slice(0, 4).map((o) => String(o || '').trim().slice(0, 200)) : [];
  const correct = Number(body.correct);
  if (!text) throw new HttpError(400, 'Escribe el enunciado.');
  if (options.length !== 4 || options.some((o) => !o)) throw new HttpError(400, 'Rellena las 4 opciones.');
  if (!Number.isInteger(correct) || correct < 0 || correct > 3) throw new HttpError(400, 'Marca cuál es la respuesta correcta.');
  await env.DB.prepare(
    `INSERT INTO ${ROUNDS[round].q} (subject, idx, text, options, correct, updated_at) VALUES (?, ?, ?, ?, ?, ?) ` +
    'ON CONFLICT(subject, idx) DO UPDATE SET text = excluded.text, options = excluded.options, correct = excluded.correct, updated_at = excluded.updated_at'
  ).bind(s.id, idx, text, JSON.stringify(options), correct, Date.now()).run();
  return json({ ok: true });
});

on('PUT', '/api/prof/practical/:id', async ({ request, env, params, url }) => {
  const session = await auth(request, env);
  const s = requireSubject(session, params.id);
  const round = roundOf(url.searchParams.get('round'));
  assertEditable(session, s, await loadOverrides(env), round);
  const body = await readJson(request);
  const scenario = String(body.scenario || '').trim().slice(0, 2000);
  if (scenario.length < 20) throw new HttpError(400, 'Describe la situación del caso práctico (mínimo 20 caracteres).');
  const notes = String(body.notes || '').trim().slice(0, 2000);
  const shuffle = body.shuffle === false ? 0 : 1;
  await env.DB.prepare(
    `INSERT INTO ${ROUNDS[round].p} (subject, scenario, notes, shuffle, updated_at) VALUES (?, ?, ?, ?, ?) ` +
    'ON CONFLICT(subject) DO UPDATE SET scenario = excluded.scenario, notes = excluded.notes, shuffle = excluded.shuffle, updated_at = excluded.updated_at'
  ).bind(s.id, scenario, notes, shuffle, Date.now()).run();
  return json({ ok: true });
});

on('GET', '/api/prof/attempts/:id', async ({ request, env, params }) => {
  const session = await auth(request, env);
  const s = requireSubject(session, params.id);
  const t = timing(s, await loadOverrides(env));
  const now = Date.now();
  if (now < t.closes) throw new HttpError(409, 'Podrás corregir cuando termine el examen.');
  await finalizeExpired(env, s.id);
  const qs = [await getQuestions(env, s.id, 0), await getQuestions(env, s.id, 1)];
  const pr = [await getPractical(env, s.id, 0), await getPractical(env, s.id, 1)];
  const { results } = await env.DB.prepare(
    'SELECT a.*, st.name, st.house FROM attempts a JOIN students st ON st.code = a.code WHERE a.subject = ? ORDER BY a.round, st.name'
  ).bind(s.id).all();
  // Los supletorios se ven cuando termina el supletorio
  const visible = results.filter((a) => now >= windowClose(t, roundOf(a.round)));
  const list = visible.map((a) => {
    const round = roundOf(a.round);
    const { wrong } = gradeTheory(qs[round], JSON.parse(a.perms), JSON.parse(a.answers));
    return {
      id: a.id, code: a.code, name: a.name, house: a.house, round, theory: a.theory, falladas: wrong.map((w) => w.n),
      practical: a.practical, pastes: JSON.parse(a.pastes), startedAt: a.started_at, submittedAt: a.submitted_at,
      scores: a.scores ? JSON.parse(a.scores) : null, comment: a.comment, graded: !!a.graded_at, parecido: null,
      annulled: !!a.annulled, annulReason: a.annul_reason,
    };
  });
  for (const a of list) {
    let best = null;
    for (const b of list) {
      if (a === b || a.round !== b.round) continue;
      const sim = similarity(a.practical, b.practical);
      if (sim >= SIMILAR_WARN && (!best || sim > best.sim)) best = { sim, name: b.name };
    }
    if (best) a.parecido = { porcentaje: Math.round(best.sim * 100), con: best.name };
  }
  const { results: absent } = await env.DB.prepare(
    'SELECT st.code, st.name, st.house, CASE WHEN e.name_key IS NULL THEN 0 ELSE 1 END AS justified FROM students st ' +
    'LEFT JOIN excused e ON e.name_key = st.name_key AND e.subject = ? ' +
    'WHERE st.code NOT IN (SELECT code FROM attempts WHERE subject = ?) ORDER BY st.name'
  ).bind(s.id, s.id).all();
  return json({
    gradeBy: t.gradeBy, supOpens: t.supOpens, supCloses: t.supCloses,
    supEnCurso: results.length - visible.length,
    notes: pr[0] ? pr[0].notes : '', supNotes: pr[1] ? pr[1].notes : '',
    attempts: list, absent, pauta: PAUTA,
  });
});

async function gradableAttempt(env, session, attemptId) {
  const a = await env.DB.prepare('SELECT id, subject, round, annulled FROM attempts WHERE id = ?').bind(attemptId).first();
  if (!a) throw new HttpError(404, 'Examen no encontrado');
  const s = requireSubject(session, a.subject);
  const t = timing(s, await loadOverrides(env));
  if (Date.now() < windowClose(t, roundOf(a.round))) throw new HttpError(409, 'Podrás corregir cuando termine el examen.');
  await finalizeExpired(env, s.id);
  return a;
}

on('PUT', '/api/prof/grade/:attemptId', async ({ request, env, params }) => {
  const session = await auth(request, env);
  const a = await gradableAttempt(env, session, params.attemptId);
  if (a.annulled) throw new HttpError(409, 'Este TIMO está anulado. Quita la anulación para corregirlo.');
  const body = await readJson(request);
  const scores = {};
  for (const p of PAUTA) {
    const v = Number(body.scores && body.scores[p.key]);
    if (!Number.isInteger(v) || v < 0 || v > p.max) throw new HttpError(400, `Puntuación no válida en «${p.label}».`);
    scores[p.key] = v;
  }
  const comment = String(body.comment || '').trim().slice(0, 500);
  await env.DB.prepare('UPDATE attempts SET scores = ?, comment = ?, graded_at = ? WHERE id = ?')
    .bind(JSON.stringify(scores), comment, Date.now(), a.id).run();
  return json({ ok: true });
});

on('PUT', '/api/prof/annul/:attemptId', async ({ request, env, params }) => {
  const session = await auth(request, env);
  const a = await gradableAttempt(env, session, params.attemptId);
  const body = await readJson(request);
  if (body.annulled) {
    const reason = String(body.reason || '').trim().slice(0, 500);
    if (reason.length < 10) throw new HttpError(400, 'Explica el motivo de la anulación (mínimo 10 caracteres).');
    await env.DB.prepare('UPDATE attempts SET annulled = 1, annul_reason = ? WHERE id = ?').bind(reason, a.id).run();
  } else {
    await env.DB.prepare("UPDATE attempts SET annulled = 0, annul_reason = '' WHERE id = ?").bind(a.id).run();
  }
  return json({ ok: true });
});

// Ausencias justificadas por nombre (dan derecho al supletorio)
on('POST', '/api/prof/excused/:id', async ({ request, env, params }) => {
  const session = await auth(request, env);
  const s = requireSubject(session, params.id);
  const name = readFullName(await readJson(request));
  await env.DB.prepare('INSERT OR IGNORE INTO excused (subject, name_key, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(s.id, nameKey(name), name, Date.now()).run();
  return json({ excused: await nameList(env, 'excused', s.id) });
});

on('POST', '/api/prof/unexcuse/:id', async ({ request, env, params }) => {
  const session = await auth(request, env);
  const s = requireSubject(session, params.id);
  const body = await readJson(request);
  await env.DB.prepare('DELETE FROM excused WHERE subject = ? AND name_key = ?').bind(s.id, String(body.key || '')).run();
  return json({ excused: await nameList(env, 'excused', s.id) });
});

// Justificar desde la lista de "No se presentaron" (alumnos que ya tienen código)
on('PUT', '/api/prof/justify', async ({ request, env }) => {
  const session = await auth(request, env);
  const body = await readJson(request);
  const s = requireSubject(session, body.subject);
  const st = await env.DB.prepare('SELECT name, name_key FROM students WHERE code = ?').bind(normalizeCode(body.code)).first();
  if (!st) throw new HttpError(404, 'Alumno no encontrado');
  if (body.justified) {
    await env.DB.prepare('INSERT OR IGNORE INTO excused (subject, name_key, name, created_at) VALUES (?, ?, ?, ?)').bind(s.id, st.name_key, st.name, Date.now()).run();
  } else {
    await env.DB.prepare('DELETE FROM excused WHERE subject = ? AND name_key = ?').bind(s.id, st.name_key).run();
  }
  return json({ ok: true });
});

// Sin derecho a examen
on('GET', '/api/prof/blocked/:id', async ({ request, env, params }) => {
  const session = await auth(request, env);
  const s = requireSubject(session, params.id);
  return json({ blocked: await nameList(env, 'blocked', s.id) });
});

on('POST', '/api/prof/blocked/:id', async ({ request, env, params }) => {
  const session = await auth(request, env);
  const s = requireSubject(session, params.id);
  const name = readFullName(await readJson(request));
  await env.DB.prepare('INSERT OR IGNORE INTO blocked (subject, name_key, name, created_at) VALUES (?, ?, ?, ?)')
    .bind(s.id, nameKey(name), name, Date.now()).run();
  return json({ blocked: await nameList(env, 'blocked', s.id) });
});

on('POST', '/api/prof/unblock/:id', async ({ request, env, params }) => {
  const session = await auth(request, env);
  const s = requireSubject(session, params.id);
  const body = await readJson(request);
  await env.DB.prepare('DELETE FROM blocked WHERE subject = ? AND name_key = ?').bind(s.id, String(body.key || '')).run();
  return json({ blocked: await nameList(env, 'blocked', s.id) });
});

// ---------- desarrollador (admin) ----------

on('POST', '/api/admin/login', async ({ request, env }) => {
  const body = await readJson(request);
  if (!env.ADMIN_PASSWORD || String(body.password || '') !== env.ADMIN_PASSWORD) throw new HttpError(401, 'Contraseña incorrecta.');
  const token = await signToken({ role: 'admin', exp: Date.now() + SESSION_MS }, env.SESSION_SECRET);
  return json({ token });
});

on('GET', '/api/admin/summary', async ({ request, env }) => {
  await auth(request, env, 'admin');
  await finalizeExpired(env);
  const now = Date.now();
  const overrides = await loadOverrides(env);
  const { results: students } = await env.DB.prepare('SELECT code, name, name_key, house FROM students ORDER BY name').all();
  const { results: attempts } = await env.DB.prepare('SELECT id, code, subject, round, theory, scores, graded_at, submitted_at, deadline, annulled FROM attempts').all();
  const { results: blk } = await env.DB.prepare('SELECT subject, name_key FROM blocked').all();
  const blockedSet = new Set(blk.map((b) => b.name_key + '|' + b.subject));
  const { results: exc } = await env.DB.prepare('SELECT subject, name_key FROM excused').all();
  const excusedSet = new Set(exc.map((j) => j.name_key + '|' + j.subject));
  const byKey = Object.fromEntries(attempts.map((a) => [a.code + '|' + a.subject, a]));
  const ABS = { pendiente: '', sin_derecho: 'SD', justificado: 'J', np: 'NP' };

  const houses = Object.fromEntries(CASAS.map((h) => [h, { E: 0, S: 0, A: 0, I: 0, D: 0, T: 0, NP: 0, J: 0, SD: 0, ANU: 0, alumnos: 0 }]));
  const rows = students.map((st) => {
    houses[st.house].alumnos++;
    const notas = {};
    for (const s of SUBJECTS) {
      const t = timing(s, overrides);
      const a = byKey[st.code + '|' + s.id];
      let v;
      if (!a) v = ABS[absentState(now, t, blockedSet.has(st.name_key + '|' + s.id), excusedSet.has(st.name_key + '|' + s.id))];
      else if (a.annulled) v = 'ANU';
      else if (!a.submitted_at) v = '…';
      else if (!a.graded_at) v = '?';
      else {
        const sc = JSON.parse(a.scores || '{}');
        v = letterOf(a.theory + PAUTA.reduce((sum, p) => sum + (sc[p.key] || 0), 0));
      }
      if (houses[st.house][v] !== undefined) houses[st.house][v]++;
      notas[s.id] = a && roundOf(a.round) === 1 && v ? v + '*' : v;
    }
    return { ...st, notas };
  });
  const subjects = [];
  for (const s of SUBJECTS) subjects.push(await subjectStatus(env, s, overrides, now));
  return json({ now, houses, students: rows, subjects });
});

on('POST', '/api/admin/override', async ({ request, env }) => {
  await auth(request, env, 'admin');
  const body = await readJson(request);
  const s = subjectById(body.subject);
  if (!s) throw new HttpError(400, 'Asignatura desconocida');
  const key = s.id + (roundOf(body.round) ? SUP : '');
  if (body.clear) {
    await env.DB.prepare('DELETE FROM overrides WHERE subject = ?').bind(key).run();
    return json({ ok: true });
  }
  const opens = body.opensAt ? Number(body.opensAt) : Date.now();
  const duration = Math.max(1, Math.min(240, Number(body.durationMin) || DURACION_MIN));
  await env.DB.prepare(
    'INSERT INTO overrides (subject, opens_at, duration_min) VALUES (?, ?, ?) ON CONFLICT(subject) DO UPDATE SET opens_at = excluded.opens_at, duration_min = excluded.duration_min'
  ).bind(key, opens, duration).run();
  return json({ ok: true });
});

on('POST', '/api/admin/reset', async ({ request, env }) => {
  await auth(request, env, 'admin');
  const body = await readJson(request);
  const s = subjectById(body.subject);
  if (!s) throw new HttpError(400, 'Asignatura desconocida');
  await env.DB.prepare('DELETE FROM attempts WHERE subject = ?').bind(s.id).run();
  return json({ ok: true });
});

on('POST', '/api/admin/extra-time', async ({ request, env }) => {
  await auth(request, env, 'admin');
  const body = await readJson(request);
  const code = normalizeCode(body.code);
  const s = subjectById(body.subject);
  const minutes = Math.max(1, Math.min(60, Number(body.minutes) || 5));
  if (!s) throw new HttpError(400, 'Asignatura desconocida');
  const a = await env.DB.prepare('SELECT id, deadline, submitted_at FROM attempts WHERE code = ? AND subject = ?').bind(code, s.id).first();
  if (!a) throw new HttpError(404, 'Ese alumno no ha empezado este examen.');
  if (a.submitted_at) throw new HttpError(409, 'Ese examen ya está entregado.');
  const base = Math.max(a.deadline, Date.now());
  await env.DB.prepare('UPDATE attempts SET deadline = ? WHERE id = ?').bind(base + minutes * 60000, a.id).run();
  return json({ ok: true, deadline: base + minutes * 60000 });
});

on('GET', '/api/admin/carta', async ({ request, env, url }) => {
  await auth(request, env, 'admin');
  return json(await buildCarta(env, url.searchParams.get('code'), { ignoreRelease: true }));
});
