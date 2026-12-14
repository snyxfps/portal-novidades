const crypto = require('crypto');

const SECRET = process.env.JWT_SECRET || 'troque-este-segredo-no-vercel';
const TTL = 60 * 60 * 8; // 8h
const COOKIE = 'pn_token';

const b64 = (v) => Buffer.from(v).toString('base64url');
const hmac = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

function sign(payload) {
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + TTL }));
  return `${head}.${body}.${hmac(head + '.' + body)}`;
}

function verify(token) {
  if (!token) return null;
  const [h, b, s] = token.split('.');
  if (!h || !b || !s) return null;
  const expected = Buffer.from(hmac(h + '.' + b));
  const given = Buffer.from(s);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  try {
    const p = JSON.parse(Buffer.from(b, 'base64url').toString());
    return p.exp > Date.now() / 1000 ? p : null;
  } catch {
    return null;
  }
}

function users() {
  return [
    { username: process.env.ADMIN_USER || 'admin', password: process.env.ADMIN_PASSWORD || 'admin123', role: 'admin' },
    { username: process.env.PUBLIC_USER || 'usuario', password: process.env.PUBLIC_PASSWORD || 'apisul123', role: 'public' },
  ];
}

function same(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

function readCookie(req) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|; )' + COOKIE + '=([^;]+)'));
  return m ? m[1] : null;
}

function currentUser(req) {
  const auth = req.headers.authorization || '';
  return verify(readCookie(req) || (auth.startsWith('Bearer ') ? auth.slice(7) : null));
}

function cookie(value, maxAge) {
  return `${COOKIE}=${value}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAge}${process.env.VERCEL ? '; Secure' : ''}`;
}

// Persistência: PostgreSQL (Neon, Supabase ou qualquer outro) via DATABASE_URL.
// Sem DATABASE_URL, o portal fica em modo leitura com data/updates.json.
const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const kvReady = () => Boolean(DB_URL);

let pool;
let ready;
function db() {
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: DB_URL, ssl: { rejectUnauthorized: false }, max: 3 });
  }
  return pool;
}

const COLS = ['id', 'status', 'featured', 'section', 'area', 'month', 'title', 'summary', 'ref', 'tags', 'details'];

async function insertAll(c, list) {
  for (let i = 0; i < list.length; i++) {
    const u = list[i];
    await c.query(
      `INSERT INTO updates (${COLS.join(',')}, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [u.id, u.status, u.featured, u.section, u.area, u.month, u.title, u.summary, u.ref, JSON.stringify(u.tags), JSON.stringify(u.details), i]
    );
  }
}

// Cria a tabela e carrega o conteúdo inicial apenas na primeira vez.
function init() {
  if (!ready) {
    ready = (async () => {
      const exists = (await db().query("SELECT to_regclass('public.updates') AS t")).rows[0].t;
      if (exists) return;
      const c = await db().connect();
      try {
        await c.query('BEGIN');
        await c.query(`CREATE TABLE updates (
          id text PRIMARY KEY, status text NOT NULL, featured boolean NOT NULL DEFAULT false,
          section text NOT NULL, area text NOT NULL, month text NOT NULL, title text NOT NULL,
          summary text NOT NULL DEFAULT '', ref text NOT NULL DEFAULT '',
          tags jsonb NOT NULL DEFAULT '[]', details jsonb NOT NULL DEFAULT '[]', position int NOT NULL DEFAULT 0)`);
        await insertAll(c, require('../data/updates.json'));
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      } finally {
        c.release();
      }
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

async function loadUpdates() {
  if (!kvReady()) return require('../data/updates.json');
  await init();
  return (await db().query(`SELECT ${COLS.join(',')} FROM updates ORDER BY position`)).rows;
}

async function saveUpdates(list) {
  await init();
  const c = await db().connect();
  try {
    await c.query('BEGIN');
    await c.query('DELETE FROM updates');
    await insertAll(c, list);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

// ===== Usuários (tabela app_users) =====
// Na primeira vez, as contas das variáveis ADMIN_* e PUBLIC_* são copiadas para o banco
// (uma única vez, marcada em app_meta). Depois disso o banco é a fonte e tudo pode ser editado no painel.
let usersReady;
function initUsers() {
  if (!usersReady) {
    usersReady = (async () => {
      const q = (t, p) => db().query(t, p);
      await q(`CREATE TABLE IF NOT EXISTS app_users (
        username text PRIMARY KEY, password_hash text NOT NULL, role text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now())`);
      await q('CREATE UNIQUE INDEX IF NOT EXISTS app_users_lower_idx ON app_users (lower(username))');
      await q('CREATE TABLE IF NOT EXISTS app_meta (key text PRIMARY KEY, value text)');
      const done = await q("SELECT 1 FROM app_meta WHERE key = 'users_seeded'");
      if (!done.rowCount) {
        for (const u of users()) {
          await q('INSERT INTO app_users (username, password_hash, role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
            [u.username, hashPassword(u.password), u.role]);
        }
        await q("INSERT INTO app_meta (key, value) VALUES ('users_seeded', 'ok') ON CONFLICT DO NOTHING");
      }
    })().catch((e) => { usersReady = null; throw e; });
  }
  return usersReady;
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function findDbUser(username, password) {
  if (!kvReady()) return null;
  await initUsers();
  const r = await db().query('SELECT username, password_hash, role FROM app_users WHERE lower(username) = lower($1)', [username]);
  const u = r.rows[0];
  return u && checkPassword(password, u.password_hash) ? { username: u.username, role: u.role } : null;
}
async function listDbUsers() {
  await initUsers();
  return (await db().query('SELECT username, role, created_at FROM app_users ORDER BY created_at')).rows;
}
async function createDbUser(username, password, role) {
  await initUsers();
  await db().query('INSERT INTO app_users (username, password_hash, role) VALUES ($1,$2,$3)', [username, hashPassword(password), role]);
}
async function setDbPassword(username, password) {
  await initUsers();
  return (await db().query('UPDATE app_users SET password_hash = $2 WHERE lower(username) = lower($1)', [username, hashPassword(password)])).rowCount;
}
async function setDbRole(username, role) {
  await initUsers();
  return (await db().query('UPDATE app_users SET role = $2 WHERE lower(username) = lower($1)', [username, role])).rowCount;
}
async function countAdmins() {
  await initUsers();
  return +(await db().query("SELECT count(*) AS n FROM app_users WHERE role = 'admin'")).rows[0].n;
}
async function getDbRole(username) {
  await initUsers();
  const r = await db().query('SELECT role FROM app_users WHERE lower(username) = lower($1)', [username]);
  return r.rows[0] ? r.rows[0].role : null;
}
async function deleteDbUser(username) {
  await initUsers();
  return (await db().query('DELETE FROM app_users WHERE lower(username) = lower($1)', [username])).rowCount;
}

module.exports = { db, sign, verify, users, same, currentUser, cookie, kvReady, loadUpdates, saveUpdates, findDbUser, listDbUsers, createDbUser, setDbPassword, setDbRole, countAdmins, getDbRole, deleteDbUser };
