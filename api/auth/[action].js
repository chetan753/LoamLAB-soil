const { run } = require('../_vercel');

// Handles /api/auth/signup, /api/auth/login, /api/auth/logout and /api/auth/me
module.exports = (req, res) => run(req, res, 'auth/' + String(req.query.action || ''));
