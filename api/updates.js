const { currentUser, kvReady, loadUpdates, saveUpdates } = require('./_lib');

const clean = (x) => ({
  id: String(x.id || 'u-' + Date.now() + Math.random().toString(36).slice(2, 6)),
  status: x.status === 'draft' ? 'draft' : 'published',
  featured: Boolean(x.featured),
  section: x.section === 'bugs' ? 'bugs' : 'melhorias',
  area: x.area === 'risco' ? 'risco' : 'logistico',
  month: /^\d{4}-\d{2}$/.test(x.month) ? x.month : '',
  title: String(x.title || '').slice(0, 200),
  summary: String(x.summary || '').slice(0, 1000),
  ref: String(x.ref || '').slice(0, 200),
  tags: (Array.isArray(x.tags) ? x.tags : []).map((t) => String(t).slice(0, 40)).slice(0, 12),
  details: (Array.isArray(x.details) ? x.details : []).map((t) => String(t).slice(0, 400)).slice(0, 30),
});

module.exports = async (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Não autenticado' });
  try {
    if (req.method === 'GET') {
      const all = await loadUpdates();
      const items = user.role === 'admin' ? all : all.filter((u) => u.status === 'published');
      return res.status(200).json({ items, writable: kvReady() });
    }
    if (req.method === 'PUT') {
      if (user.role !== 'admin') return res.status(403).json({ error: 'Sem permissão' });
      if (!kvReady()) {
        return res.status(503).json({ error: 'Armazenamento não configurado. Defina a variável DATABASE_URL (PostgreSQL) no projeto da Vercel.' });
      }
      const body = typeof req.body === 'object' && req.body ? req.body : {};
      if (!Array.isArray(body.items)) return res.status(400).json({ error: 'Formato inválido' });
      const items = body.items.map(clean);
      if (items.some((i) => !i.title || !i.month)) return res.status(400).json({ error: 'Título e mês são obrigatórios' });
      await saveUpdates(items);
      return res.status(200).json({ items });
    }
    res.status(405).json({ error: 'Método não permitido' });
  } catch (e) {
    res.status(500).json({ error: 'Falha interna' });
  }
};
