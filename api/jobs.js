const { getSql, ensureSchema } = require('./_db');

module.exports = async function handler(req, res) {
  const sql = getSql(res);
  if (!sql) return;
  try {
    await ensureSchema(sql);
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      const rows = await sql`SELECT data FROM loamlab_jobs ORDER BY created_at, id`;
      return res.status(200).json(rows.map(row => row.data));
    }
    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'GET, PUT');
      return res.status(405).json({ error: 'Method not allowed.' });
    }
    const jobs = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!Array.isArray(jobs) || jobs.some(job => !job || typeof job.id !== 'string' || !job.id)) {
      return res.status(400).json({ error: 'Expected soil test records with IDs.' });
    }
    for (const job of jobs) {
      await sql`INSERT INTO loamlab_jobs (id, data) VALUES (${job.id}, ${JSON.stringify(job)}::jsonb)
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
    }
    return res.status(200).json({ saved: jobs.length });
  } catch (error) {
    console.error('LoamLab jobs API failed:', error);
    return res.status(500).json({ error: 'Could not read or save soil test records.' });
  }
};
