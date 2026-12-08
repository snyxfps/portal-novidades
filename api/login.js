const { sign, users, same, cookie, findDbUser } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });
  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  // 1) contas definidas nas variáveis de ambiente; 2) usuários criados no painel
  let user = users().find((u) => same(u.username, username) && same(u.password, password));
  if (!user && username && password) {
    try { user = await findDbUser(username, password); } catch { user = null; }
  }
  if (!user) return res.status(401).json({ error: 'Usuário ou senha inválidos' });
  res.setHeader('Set-Cookie', cookie(sign({ sub: user.username, role: user.role }), 60 * 60 * 8));
  res.status(200).json({ role: user.role, username: user.username });
};
