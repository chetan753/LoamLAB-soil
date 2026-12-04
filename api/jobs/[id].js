const { getSql, ensureSchema } = require('../_db');

module.exports = async function handler(req, res) {
  if (req.method !== 'DELETE') {
    res.setHeader('Allow', 'DELETE');
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  const sql = getSql(res);
  if (!sql) return;
  try {
    await ensureSchema(sql);
    const id = String(req.query.id || '');
    await sql`DELETE FROM loamlab_jobs WHERE id = ${id}`;
    return res.status(200).json({ deleted: id });
  } catch (error) {
    console.error('LoamLab delete API failed:', error);
    return res.status(500).json({ error: 'Could not delete the soil test record.' });
  }
};
