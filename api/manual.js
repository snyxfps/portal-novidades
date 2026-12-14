const { currentUser, kvReady, db } = require('./_lib');

// Arquivos do Manual de Espelhamento enviados pelo admin (um PDF e um Word, o mais recente de cada).
// Ficam no PostgreSQL (tabela manual_files). Limite de 3 MB por arquivo: o corpo de uma requisição
// na Vercel vai até 4,5 MB e o arquivo viaja em base64 (~33% maior).
const MAX = 3 * 1024 * 1024;
const KINDS = {
  pdf: { mime: 'application/pdf', magic: '%PDF-', ext: /\.pdf$/i },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: 'PK', ext: /\.docx$/i },
};

let ready;
function init() {
  if (!ready) {
    ready = db().query(`CREATE TABLE IF NOT EXISTS manual_files (
      kind text PRIMARY KEY, name text NOT NULL, size int NOT NULL, data bytea NOT NULL,
      uploaded_by text NOT NULL DEFAULT '', uploaded_at timestamptz NOT NULL DEFAULT now())`)
      .catch((e) => { ready = null; throw e; });
  }
  return ready;
}

module.exports = async (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Não autenticado' });
  const kind = req.query && req.query.file;
  try {
    if (req.method === 'GET') {
      if (!kvReady()) return res.status(200).json({ writable: false, files: [] });
      await init();
      if (!kind) {
        const r = await db().query('SELECT kind, name, size, uploaded_at FROM manual_files ORDER BY kind');
        return res.status(200).json({ writable: true, files: r.rows });
      }
      if (!KINDS[kind]) return res.status(400).json({ error: 'Formato inválido' });
      const r = await db().query('SELECT name, data FROM manual_files WHERE kind = $1', [kind]);
      if (!r.rows[0]) return res.status(404).json({ error: 'Arquivo não encontrado' });
      const inline = kind === 'pdf' && !req.query.download;
      res.setHeader('Content-Type', KINDS[kind].mime);
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(r.rows[0].name)}`);
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).end(r.rows[0].data);
    }

    if (user.role !== 'admin') return res.status(403).json({ error: 'Sem permissão' });
    if (!kvReady()) return res.status(503).json({ error: 'Armazenamento não configurado. Defina a variável DATABASE_URL (PostgreSQL) no projeto da Vercel.' });
    await init();

    if (req.method === 'POST') {
      const b = typeof req.body === 'object' && req.body ? req.body : {};
      const k = KINDS[b.kind];
      if (!k) return res.status(400).json({ error: 'Formato inválido' });
      const name = String(b.name || '').replace(/[\\/\r\n]/g, '').slice(0, 200);
      if (!k.ext.test(name)) return res.status(400).json({ error: `O arquivo precisa ser .${b.kind}` });
      const data = Buffer.from(String(b.file || ''), 'base64');
      if (!data.length) return res.status(400).json({ error: 'Arquivo vazio' });
      if (data.length > MAX) return res.status(413).json({ error: 'Arquivo acima de 3 MB. Reduza o tamanho e tente de novo.' });
      if (data.subarray(0, k.magic.length).toString('latin1') !== k.magic) return res.status(400).json({ error: `O conteúdo não é um arquivo .${b.kind} válido` });
      await db().query(
        `INSERT INTO manual_files (kind, name, size, data, uploaded_by) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (kind) DO UPDATE SET name = $2, size = $3, data = $4, uploaded_by = $5, uploaded_at = now()`,
        [b.kind, name, data.length, data, String(user.sub || '')]);
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'DELETE') {
      if (!KINDS[kind]) return res.status(400).json({ error: 'Formato inválido' });
      await db().query('DELETE FROM manual_files WHERE kind = $1', [kind]);
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Método não permitido' });
  } catch (e) {
    console.error('manual:', e.message);
    res.status(500).json({ error: 'Falha interna' });
  }
};
