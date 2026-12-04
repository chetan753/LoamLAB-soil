const { neon } = require('@neondatabase/serverless');

// Neon on Vercel may add a prefix (e.g. STORAGE_DATABASE_URL), so accept several names.
function findDatabaseUrl() {
  const env = process.env;
  const preferred = ['DATABASE_URL', 'POSTGRES_URL', 'STORAGE_DATABASE_URL', 'STORAGE_URL', 'NEON_DATABASE_URL'];
  for (const name of preferred) {
    if (env[name] && /^postgres(ql)?:\/\//.test(env[name])) return env[name];
  }
  const names = Object.keys(env).filter(name =>
    /(DATABASE|POSTGRES)_URL$/.test(name) && !/UNPOOLED|NON_POOLING/.test(name) && /^postgres(ql)?:\/\//.test(env[name] || ''));
  if (names.length) return env[names[0]];
  const fallback = Object.keys(env).find(name => /^postgres(ql)?:\/\//.test(env[name] || ''));
  return fallback ? env[fallback] : '';
}

function getSql(res) {
  const url = findDatabaseUrl();
  if (!url) {
    res.status(503).json({ error: 'Database is not configured. Connect Neon on Vercel and provide DATABASE_URL.' });
    return null;
  }
  return neon(url);
}

async function ensureSchema(sql) {
  await sql`CREATE TABLE IF NOT EXISTS loamlab_jobs (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
}

module.exports = { getSql, ensureSchema };
