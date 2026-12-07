const { currentUser, cookie } = require('./_lib');

module.exports = (req, res) => {
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', cookie('', 0));
    return res.status(200).json({ ok: true });
  }
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'Não autenticado' });
  res.status(200).json({ username: u.sub, role: u.role });
};
