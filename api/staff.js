const { run } = require('./_vercel');

// Lab staff list and access changes (lab accounts only)
module.exports = (req, res) => run(req, res, 'staff');
