const { currentUser, kvReady, listDbUsers, createDbUser, setDbPassword, setDbRole, countAdmins, getDbRole, deleteDbUser } = require('./_lib');

const NAME = /^[a-zA-Z0-9._-]{3,32}$/;
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

module.exports = async (req, res) => {
  const me = currentUser(req);
  if (!me) return res.status(401).json({ error: 'Não autenticado' });
  if (me.role !== 'admin') return res.status(403).json({ error: 'Sem permissão' });
  if (!kvReady()) return res.status(503).json({ error: 'Banco de dados não configurado (DATABASE_URL).' });

  const body = typeof req.body === 'object' && req.body ? req.body : {};
  try {
    if (req.method === 'GET') {
      return res.status(200).json({ users: await listDbUsers(), me: me.sub });
    }
    if (req.method === 'POST') {
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const role = body.role === 'admin' ? 'admin' : 'public';
      if (!NAME.test(username)) return res.status(400).json({ error: 'Usuário: 3 a 32 caracteres (letras, números, ponto, hífen ou _).' });
      if (password.length < 8) return res.status(400).json({ error: 'A senha precisa ter ao menos 8 caracteres.' });
      try { await createDbUser(username, password, role); }
      catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'Esse usuário já existe.' }); throw e; }
      return res.status(201).json({ ok: true });
    }
    if (req.method === 'PUT') {
      const username = String(body.username || '');
      if (body.role !== undefined) {
        if (!['admin', 'public'].includes(body.role)) return res.status(400).json({ error: 'Perfil inválido.' });
        if (same(username, me.sub)) return res.status(400).json({ error: 'Você não pode alterar o próprio perfil.' });
        if (body.role !== 'admin' && (await getDbRole(username)) === 'admin' && (await countAdmins()) <= 1) {
          return res.status(400).json({ error: 'É preciso manter ao menos um administrador.' });
        }
        const n = await setDbRole(username, body.role);
        return n ? res.status(200).json({ ok: true }) : res.status(404).json({ error: 'Usuário não encontrado.' });
      }
      const password = String(body.password || '');
      if (password.length < 8) return res.status(400).json({ error: 'A senha precisa ter ao menos 8 caracteres.' });
      const n = await setDbPassword(username, password);
      return n ? res.status(200).json({ ok: true }) : res.status(404).json({ error: 'Usuário não encontrado.' });
    }
    if (req.method === 'DELETE') {
      const username = String((req.query && req.query.username) || body.username || '');
      if (same(username, me.sub)) return res.status(400).json({ error: 'Você não pode excluir o próprio usuário.' });
      if ((await getDbRole(username)) === 'admin' && (await countAdmins()) <= 1) {
        return res.status(400).json({ error: 'É preciso manter ao menos um administrador.' });
      }
      const n = await deleteDbUser(username);
      return n ? res.status(200).json({ ok: true }) : res.status(404).json({ error: 'Usuário não encontrado.' });
    }
    res.status(405).json({ error: 'Método não permitido' });
  } catch (e) {
    res.status(500).json({ error: 'Falha interna' });
  }
};
