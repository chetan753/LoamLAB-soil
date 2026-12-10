const { run } = require('../_vercel');

module.exports = (req, res) => run(req, res, 'jobs/' + String(req.query.id || ''));
