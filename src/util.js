export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'Petición no válida');
  }
}

const B64 = {
  enc(bytes) {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec(str) {
    const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  },
};

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signToken(payload, secret) {
  const body = B64.enc(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(body));
  return body + '.' + B64.enc(new Uint8Array(sig));
}

export async function verifyToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), B64.dec(sig), new TextEncoder().encode(body));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(B64.dec(body)));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function randomId(len = 16) {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

const WORDS = [
  'LECHUZA', 'MANDRAGORA', 'GRIFO', 'SNITCH', 'FENIX', 'DRAGON', 'HIPOGRIFO', 'UNICORNIO', 'BASILISCO', 'SIRENA',
  'CENTAURO', 'DUENDE', 'GIGANTE', 'BOGGART', 'NIFFLER', 'THESTRAL', 'QUAFFLE', 'BLUDGER', 'CALDERO', 'VARITA',
  'ESCOBA', 'PERGAMINO', 'PLUMA', 'GRIMORIO', 'AMULETO', 'CRISTAL', 'RUNA', 'POCION', 'BEZOAR', 'COMETA',
  'ESTRELLA', 'LUNA', 'ECLIPSE', 'NEBULOSA', 'SAUCE', 'ACEBO', 'ROBLE', 'TEJO', 'SERPIENTE', 'LEON',
  'AGUILA', 'TEJON', 'CUERVO', 'GARGOLA', 'ESFINGE', 'KELPIE', 'PATRONUS', 'TRASLADOR', 'GALEON', 'SICKLE',
];

export function makeCode() {
  const b = crypto.getRandomValues(new Uint8Array(4));
  const word = WORDS[((b[0] << 8) | b[1]) % WORDS.length];
  const digits = '23456789';
  const num = digits[b[2] % 8] + digits[b[3] % 8] + digits[(b[2] ^ b[3]) % 8];
  return word + '-' + num;
}

export function normalizeCode(s) {
  return String(s || '').trim().toUpperCase().replace(/\s+/g, '').replace(/_/g, '-');
}

export function nameKey(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function shuffledIdentity(n) {
  const a = Array.from({ length: n }, (_, i) => i);
  const r = crypto.getRandomValues(new Uint32Array(n));
  for (let i = n - 1; i > 0; i--) {
    const j = r[i] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function trigrams(text) {
  const t = ' ' + nameKey(text) + ' ';
  const set = new Set();
  for (let i = 0; i < t.length - 2; i++) set.add(t.slice(i, i + 3));
  return set;
}

// Parecido entre dos textos (0 a 1), por trigramas de caracteres.
export function similarity(a, b) {
  const A = trigrams(a);
  const B = trigrams(b);
  if (A.size < 20 || B.size < 20) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function letterOf(total) {
  if (total >= 90) return 'E';
  if (total >= 75) return 'S';
  if (total >= 60) return 'A';
  if (total >= 40) return 'I';
  if (total >= 20) return 'D';
  return 'T';
}
