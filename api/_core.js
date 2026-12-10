// LoamLab request logic shared by the Vercel functions and the local server.
// It talks to a "store" (Postgres on Vercel, SQLite locally), so both behave the same.
const A = require('./_auth');

const MAX_FAILS = 5;
const LOCK_MS = 10 * 60 * 1000;
const MAX_JOBS_PER_CUSTOMER = 50;
const ID_RE = /^[A-Za-z0-9._-]{3,60}$/;
const reply = (status, json, cookie) => ({ status, json, cookie });

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Keep only known fields, with sane types and lengths.
function cleanJob(raw) {
  const job = {
    id: str(raw.id, 60), name: str(raw.name), email: A.normEmail(raw.email).slice(0, 254), phone: str(raw.phone, 40),
    farm: str(raw.farm), crop: str(raw.crop, 60), location: str(raw.location), area: str(String(raw.area ?? ''), 20),
    panel: str(raw.panel, 80), date: str(raw.date, 20),
    status: Math.min(4, Math.max(0, parseInt(raw.status, 10) || 0)), readings: null
  };
  if (raw.readings && typeof raw.readings === 'object') {
    const readings = {};
    for (const [key, value] of Object.entries(raw.readings).slice(0, 12)) {
      const n = Number(value);
      if (Number.isFinite(n) && key.length <= 40) readings[key] = n;
    }
    if (Object.keys(readings).length) job.readings = readings;
  }
  return job;
}

const publicUser = u => ({ email: u.email, name: u.name, role: u.role });

async function handle(req, store, cfg) {
  try {
    if (!cfg.secret || cfg.secret.length < 16) {
      return reply(503, { error: 'Sign-in is not configured. Add a SESSION_SECRET (at least 16 characters) in the server settings.' });
    }
    const method = req.method;
    // Block cross-site writes.
    if (method !== 'GET' && req.origin) {
      let host = '';
      try { host = new URL(req.origin).host; } catch { /* ignore */ }
      if (host !== req.host) return reply(403, { error: 'Cross-site request blocked.' });
    }
    await store.init();

    const sessionFor = user => A.sessionCookie(A.signSession(user.id, cfg.secret), cfg.https);

    if (req.path === 'auth/signup' && method === 'POST') {
      const body = req.body || {};
      const email = A.normEmail(body.email), password = body.password;
      let name = str(body.name, 80);
      if (!A.validEmail(email)) return reply(400, { error: 'Enter a valid email address, like you@example.com.' });
      if (!A.validPassword(password)) return reply(400, { error: 'Choose a password with at least 8 characters.' });
      if (cfg.adminEmail && email === A.normEmail(cfg.adminEmail)) return reply(400, { error: 'This email is reserved. Use a different email.' });
      if (!name) name = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      const user = await store.createUser({ id: A.newId(), email, name, hash: await A.hashPassword(password), role: 'customer' });
      if (!user) return reply(409, { error: 'An account with this email already exists. Try signing in.' });
      return reply(201, { user: publicUser(user) }, sessionFor(user));
    }

    if (req.path === 'auth/login' && method === 'POST') {
      const body = req.body || {};
      const email = A.normEmail(body.email), password = typeof body.password === 'string' ? body.password : '';
      if (!A.validEmail(email) || !password) return reply(400, { error: 'Enter your email and password.' });
      let user = await store.userByEmail(email);
      const isLabSeed = !user && cfg.adminEmail && cfg.adminPassword && email === A.normEmail(cfg.adminEmail) && A.safeEqual(password, cfg.adminPassword);
      if (isLabSeed) {
        // First lab login: the account is created from the server settings, and stored with a hashed password.
        user = await store.createUser({ id: A.newId(), email, name: 'Lab', hash: await A.hashPassword(password), role: 'admin' }) || await store.userByEmail(email);
      } else {
        if (user && user.lockedUntil > Date.now()) return reply(429, { error: 'Too many failed attempts. Please wait a few minutes and try again.' });
        const ok = await A.verifyPassword(password, user ? user.hash : null);
        if (!user || !ok) {
          if (user) {
            const fails = (user.failed || 0) + 1;
            await store.setFailures(user.id, fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? Date.now() + LOCK_MS : 0);
          }
          return reply(401, { error: 'Incorrect email or password.' });
        }
        if (user.failed || user.lockedUntil) await store.setFailures(user.id, 0, 0);
      }
      return reply(200, { user: publicUser(user) }, sessionFor(user));
    }

    if (req.path === 'auth/logout' && method === 'POST') return reply(200, { ok: true }, A.clearCookie(cfg.https));

    // Everything below needs a signed-in user.
    const session = A.verifySession(A.readCookie(req.cookie, A.COOKIE), cfg.secret);
    const user = session ? await store.userById(session.u) : null;
    if (!user) return reply(401, { error: 'Please sign in.' }, req.cookie ? A.clearCookie(cfg.https) : undefined);

    if (req.path === 'auth/me' && method === 'GET') return reply(200, { user: publicUser(user) });

    if (req.path === 'jobs' && method === 'GET') {
      return reply(200, await store.listJobs(user.role === 'admin' ? null : user.email));
    }

    if (req.path === 'jobs' && method === 'PUT') {
      const list = req.body;
      if (!Array.isArray(list) || list.length > 100) return reply(400, { error: 'Expected a list of soil test records.' });
      const jobs = list.map(raw => (raw && typeof raw === 'object' ? cleanJob(raw) : null));
      if (jobs.some(j => !j || !ID_RE.test(j.id))) return reply(400, { error: 'Expected soil test records with IDs.' });
      const toSave = [];
      let ownCount = null;
      for (const job of jobs) {
        if (user.role === 'admin') { toSave.push(job); continue; }
        const existing = await store.getJob(job.id);
        if (existing) {
          if (A.normEmail(existing.email) !== user.email) return reply(403, { error: 'You can only change your own requests.' });
          continue; // customers cannot change an existing request
        }
        if (ownCount === null) ownCount = (await store.listJobs(user.email)).length;
        if (ownCount + toSave.length >= MAX_JOBS_PER_CUSTOMER) return reply(400, { error: 'You have reached the limit of open requests.' });
        toSave.push({ ...job, email: user.email, status: 0, readings: null });
      }
      for (const job of toSave) await store.upsertJob(job);
      return reply(200, { saved: toSave.length });
    }

    if (req.path.startsWith('jobs/') && method === 'DELETE') {
      const id = req.path.slice(5);
      const existing = ID_RE.test(id) ? await store.getJob(id) : null;
      if (!existing) return reply(200, { deleted: id });
      if (user.role !== 'admin') {
        if (A.normEmail(existing.email) !== user.email) return reply(403, { error: 'You can only cancel your own requests.' });
        if (Number(existing.status) !== 0) return reply(403, { error: 'Only requests that are still "Requested" can be cancelled.' });
      }
      await store.removeJob(id);
      return reply(200, { deleted: id });
    }

    if (req.path === 'staff') {
      if (user.role !== 'admin') return reply(403, { error: 'Only lab staff can manage staff.' });
      const owner = A.normEmail(cfg.adminEmail || '');
      if (method === 'GET') {
        const staff = await store.listStaff();
        return reply(200, staff.map(u => ({ email: u.email, name: u.name, you: u.id === user.id, owner: u.email === owner })));
      }
      if (method === 'POST') {
        const body = req.body || {};
        const email = A.normEmail(body.email);
        const makeStaff = body.role !== 'customer';
        if (!A.validEmail(email)) return reply(400, { error: 'Enter a valid email address.' });
        const target = await store.userByEmail(email);
        if (!target) return reply(404, { error: 'No account with that email yet. Ask them to choose "Create account" first, then add them here.' });
        if (makeStaff) {
          if (target.role !== 'admin') await store.setRole(target.id, 'admin');
          return reply(200, { ok: true });
        }
        if (target.id === user.id) return reply(400, { error: 'You cannot remove your own lab access.' });
        if (email === owner) return reply(400, { error: 'The main lab account cannot be removed here.' });
        if (target.role === 'admin') await store.setRole(target.id, 'customer');
        return reply(200, { ok: true });
      }
    }

    return reply(404, { error: 'Not found.' });
  } catch (error) {
    console.error('LoamLab API error:', error);
    return reply(500, { error: 'Something went wrong on the server. Please try again.' });
  }
}

module.exports = { handle };
