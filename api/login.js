const { sign, users, same, cookie, kvReady, findDbUser } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });
  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  let user = null;
  let dbDown = !kvReady();
  if (!dbDown) {
    // O banco é a fonte dos usuários (as contas das variáveis são copiadas para lá na primeira vez).
    try { user = await findDbUser(username, password); } catch { dbDown = true; }
  }
  // Sem banco configurado ou fora do ar: as contas das variáveis de ambiente continuam entrando.
  if (!user && dbDown) user = users().find((u) => same(u.username, username) && same(u.password, password)) || null;

  if (!user) return res.status(401).json({ error: 'Usuário ou senha inválidos' });
  res.setHeader('Set-Cookie', cookie(sign({ sub: user.username, role: user.role }), 60 * 60 * 8));
  res.status(200).json({ role: user.role, username: user.username });
};
