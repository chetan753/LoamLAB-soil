const { neon } = require('@neondatabase/serverless');

function getSql(res) {
  if (!process.env.DATABASE_URL) {
    res.status(503).json({ error: 'Database is not configured. Connect Neon on Vercel and provide DATABASE_URL.' });
    return null;
  }
  return neon(process.env.DATABASE_URL);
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
