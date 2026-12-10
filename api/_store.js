// Database access for users and soil test records on Postgres (Neon).
// `sql` is the tagged-template function from @neondatabase/serverless.
let ready = false;

function pgStore(sql) {
  const toUser = r => r && ({
    id: r.id, email: r.email, name: r.name, hash: r.password_hash, role: r.role,
    failed: r.failed_attempts || 0, lockedUntil: r.locked_until ? new Date(r.locked_until).getTime() : 0
  });
  return {
    async init() {
      if (ready) return;
      await sql`CREATE TABLE IF NOT EXISTS loamlab_jobs (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      await sql`CREATE TABLE IF NOT EXISTS loamlab_users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'customer',
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      ready = true;
    },
    async userByEmail(email) { return toUser((await sql`SELECT * FROM loamlab_users WHERE email = ${email}`)[0]); },
    async userById(id) { return toUser((await sql`SELECT * FROM loamlab_users WHERE id = ${id}`)[0]); },
    async createUser(u) {
      const rows = await sql`INSERT INTO loamlab_users (id, email, name, password_hash, role)
        VALUES (${u.id}, ${u.email}, ${u.name}, ${u.hash}, ${u.role})
        ON CONFLICT (email) DO NOTHING RETURNING *`;
      return toUser(rows[0]) || null;
    },
    async listStaff() { return (await sql`SELECT * FROM loamlab_users WHERE role = 'admin' ORDER BY created_at, email`).map(toUser); },
    async setRole(id, role) { await sql`UPDATE loamlab_users SET role = ${role} WHERE id = ${id}`; },
    async setFailures(id, count, lockedUntilMs) {
      const until = lockedUntilMs ? new Date(lockedUntilMs).toISOString() : null;
      await sql`UPDATE loamlab_users SET failed_attempts = ${count}, locked_until = ${until}::timestamptz WHERE id = ${id}`;
    },
    async listJobs(email) {
      const rows = email
        ? await sql`SELECT data FROM loamlab_jobs WHERE lower(data->>'email') = ${email} ORDER BY created_at, id`
        : await sql`SELECT data FROM loamlab_jobs ORDER BY created_at, id`;
      return rows.map(r => r.data);
    },
    async getJob(id) { return ((await sql`SELECT data FROM loamlab_jobs WHERE id = ${id}`)[0] || {}).data || null; },
    async upsertJob(job) {
      await sql`INSERT INTO loamlab_jobs (id, data) VALUES (${job.id}, ${JSON.stringify(job)}::jsonb)
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
    },
    async removeJob(id) { await sql`DELETE FROM loamlab_jobs WHERE id = ${id}`; }
  };
}

module.exports = { pgStore };
