const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const root = path.join(__dirname, 'public');
const db = new DatabaseSync(path.join(__dirname, 'loamlab.sqlite'));
db.exec(`CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);
const allJobs = db.prepare('SELECT data FROM jobs ORDER BY rowid');
const replaceJobs = db.prepare('INSERT INTO jobs(id,data,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=CURRENT_TIMESTAMP');
const removeJob = db.prepare('DELETE FROM jobs WHERE id=?');

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 2_000_000) reject(new Error('Request too large')); });
    req.on('end', () => { try { resolve(JSON.parse(body || '[]')); } catch { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/jobs' && req.method === 'GET') {
    return send(res, 200, allJobs.all().map(row => JSON.parse(row.data)));
  }
  if (url.pathname === '/api/jobs' && req.method === 'PUT') {
    try {
      const jobs = await readBody(req);
      if (!Array.isArray(jobs) || jobs.some(j => !j || typeof j.id !== 'string')) return send(res, 400, { error: 'Expected a list of soil test records with IDs.' });
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const job of jobs) replaceJobs.run(job.id, JSON.stringify(job));
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
      return send(res, 200, { saved: jobs.length });
    } catch (error) { return send(res, 400, { error: error.message }); }
  }
  if (url.pathname.startsWith('/api/jobs/') && req.method === 'DELETE') {
    const id = decodeURIComponent(url.pathname.slice('/api/jobs/'.length));
    removeJob.run(id);
    return send(res, 200, { deleted: id });
  }
  const pathname = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const file = path.resolve(root, '.' + pathname);
  if (!file.startsWith(root + path.sep) && file !== path.join(root, 'index.html')) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (error, data) => {
    if (error) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    const ext = path.extname(file).toLowerCase();
    const types = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2' };
    send(res, 200, data, types[ext] || 'application/octet-stream');
  });
});

const port = Number(process.env.PORT || 5501);
server.listen(port, '127.0.0.1', () => console.log(`LoamLab running at http://127.0.0.1:${port}/`));
