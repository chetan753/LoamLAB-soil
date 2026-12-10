// Connects a Vercel serverless request to the shared LoamLab logic.
const { getSql } = require('./_db');
const { pgStore } = require('./_store');
const { handle } = require('./_core');

async function run(req, res, path) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const sql = getSql(res);
  if (!sql) return;
  const env = process.env;
  const out = await handle({
    method: req.method,
    path,
    body: typeof req.body === 'string' ? safeParse(req.body) : req.body,
    cookie: req.headers.cookie || '',
    host: req.headers.host,
    origin: req.headers.origin
  }, pgStore(sql), {
    secret: env.SESSION_SECRET,
    adminEmail: env.LAB_ADMIN_EMAIL,
    adminPassword: env.LAB_ADMIN_PASSWORD,
    https: String(req.headers['x-forwarded-proto'] || '').includes('https')
  });
  if (out.cookie) res.setHeader('Set-Cookie', out.cookie);
  res.status(out.status).json(out.json);
}

function safeParse(text) { try { return JSON.parse(text); } catch { return null; } }

module.exports = { run };
