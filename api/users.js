const { currentUser, kvReady, users, listDbUsers, createDbUser, setDbPassword, setDbRole, deleteDbUser } = require('./_lib');

const NAME = /^[a-zA-Z0-9._-]{3,32}$/;

module.exports = async (req, res) => {
  const me = currentUser(req);
  if (!me) return res.status(401).json({ error: 'Não autenticado' });
  if (me.role !== 'admin') return res.status(403).json({ error: 'Sem permissão' });
  if (!kvReady()) return res.status(503).json({ error: 'Banco de dados não configurado (DATABASE_URL).' });

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  const builtin = users().map((u) => u.username.toLowerCase());
  try {
    if (req.method === 'GET') {
      const fixed = users().map((u) => ({ username: u.username, role: u.role, builtin: true }));
      const rows = (await listDbUsers()).map((u) => ({ ...u, builtin: false }));
      return res.status(200).json({ users: [...fixed, ...rows] });
    }
    if (req.method === 'POST') {
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const role = body.role === 'admin' ? 'admin' : 'public';
      if (!NAME.test(username)) return res.status(400).json({ error: 'Usuário: 3 a 32 caracteres (letras, números, ponto, hífen ou _).' });
      if (password.length < 8) return res.status(400).json({ error: 'A senha precisa ter ao menos 8 caracteres.' });
      if (builtin.includes(username.toLowerCase())) return res.status(409).json({ error: 'Esse usuário já existe.' });
      try { await createDbUser(username, password, role); }
      catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'Esse usuário já existe.' }); throw e; }
      return res.status(201).json({ ok: true });
    }
    if (req.method === 'PUT') {
      const username = String(body.username || '');
      if (builtin.includes(username.toLowerCase())) return res.status(400).json({ error: 'Essa conta é definida na Vercel (variáveis de ambiente).' });
      if (body.role !== undefined) {
        if (!['admin', 'public'].includes(body.role)) return res.status(400).json({ error: 'Perfil inválido.' });
        if (username.toLowerCase() === String(me.sub).toLowerCase()) return res.status(400).json({ error: 'Você não pode alterar o próprio perfil.' });
        const n = await setDbRole(username, body.role);
        return n ? res.status(200).json({ ok: true }) : res.status(404).json({ error: 'Usuário não encontrado.' });
      }
      const password = String(body.password || '');
      if (password.length < 8) return res.status(400).json({ error: 'A senha precisa ter ao menos 8 caracteres.' });
      const n = await setDbPassword(username, password);
      return n ? res.status(200).json({ ok: true }) : res.status(404).json({ error: 'Usuário não encontrado.' });
    }
    if (req.method === 'DELETE') {
      const username = String(req.query.username || body.username || '');
      if (builtin.includes(username.toLowerCase())) return res.status(400).json({ error: 'Essa conta é definida na Vercel e não pode ser excluída aqui.' });
      if (username.toLowerCase() === String(me.sub).toLowerCase()) return res.status(400).json({ error: 'Você não pode excluir o próprio usuário.' });
      const n = await deleteDbUser(username);
      return n ? res.status(200).json({ ok: true }) : res.status(404).json({ error: 'Usuário não encontrado.' });
    }
    res.status(405).json({ error: 'Método não permitido' });
  } catch (e) {
    res.status(500).json({ error: 'Falha interna' });
  }
};
