const { sign, users, same, cookie } = require('./_lib');

module.exports = (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });
  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  const user = users().find((u) => same(u.username, username) && same(u.password, password));
  if (!user) return res.status(401).json({ error: 'Usuário ou senha inválidos' });
  res.setHeader('Set-Cookie', cookie(sign({ sub: user.username, role: user.role }), 60 * 60 * 8));
  res.status(200).json({ role: user.role, username: user.username });
};
