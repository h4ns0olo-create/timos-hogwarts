// La web crea y actualiza sus tablas sola al arrancar, así no hace falta ejecutar migraciones a mano.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS students (code TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE, house TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS questions (subject TEXT NOT NULL, idx INTEGER NOT NULL, text TEXT NOT NULL, options TEXT NOT NULL, correct INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (subject, idx))`,
  `CREATE TABLE IF NOT EXISTS practicals (subject TEXT PRIMARY KEY, scenario TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', shuffle INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL)`,
  // Preguntas y caso práctico del supletorio (distintos de los del TIMO)
  `CREATE TABLE IF NOT EXISTS sup_questions (subject TEXT NOT NULL, idx INTEGER NOT NULL, text TEXT NOT NULL, options TEXT NOT NULL, correct INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (subject, idx))`,
  `CREATE TABLE IF NOT EXISTS sup_practicals (subject TEXT PRIMARY KEY, scenario TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', shuffle INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, code TEXT NOT NULL, subject TEXT NOT NULL, started_at INTEGER NOT NULL, deadline INTEGER NOT NULL, submitted_at INTEGER, answers TEXT NOT NULL DEFAULT '[]', perms TEXT NOT NULL, practical TEXT NOT NULL DEFAULT '', pastes TEXT NOT NULL DEFAULT '[]', theory INTEGER, scores TEXT, comment TEXT NOT NULL DEFAULT '', graded_at INTEGER, UNIQUE (code, subject))`,
  `CREATE INDEX IF NOT EXISTS attempts_subject ON attempts (subject)`,
  // Versión antigua de las ausencias justificadas (por código); se copia a "excused" al arrancar
  `CREATE TABLE IF NOT EXISTS justified (code TEXT NOT NULL, subject TEXT NOT NULL, PRIMARY KEY (code, subject))`,
  // Ausencias justificadas, por nombre: dan derecho al supletorio
  `CREATE TABLE IF NOT EXISTS excused (subject TEXT NOT NULL, name_key TEXT NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (subject, name_key))`,
  // Alumnos sin derecho a examen
  `CREATE TABLE IF NOT EXISTS blocked (subject TEXT NOT NULL, name_key TEXT NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (subject, name_key))`,
  // Cambios de horario (simulacros); el supletorio usa la clave "<asignatura>#sup"
  `CREATE TABLE IF NOT EXISTS overrides (subject TEXT PRIMARY KEY, opens_at INTEGER NOT NULL, duration_min INTEGER NOT NULL)`,
];

// Columnas añadidas después de la primera versión (ALTER TABLE no admite IF NOT EXISTS).
const COLUMNS = {
  attempts: [
    ['annulled', "INTEGER NOT NULL DEFAULT 0"],
    ['annul_reason', "TEXT NOT NULL DEFAULT ''"],
    ['round', "INTEGER NOT NULL DEFAULT 0"], // 0 = TIMO, 1 = supletorio
  ],
};

async function migrate(db) {
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const { results } = await db.prepare(`PRAGMA table_info(${table})`).all();
    const have = new Set(results.map((r) => r.name));
    for (const [name, def] of cols) {
      if (!have.has(name)) await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`).run();
    }
  }
  await db.prepare(
    'INSERT OR IGNORE INTO excused (subject, name_key, name, created_at) ' +
    'SELECT j.subject, st.name_key, st.name, st.created_at FROM justified j JOIN students st ON st.code = j.code'
  ).run();
}

let ready = null;

export function ensureSchema(db) {
  if (!ready) {
    ready = migrate(db).catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}
