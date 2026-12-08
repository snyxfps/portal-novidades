const JSZip = require('jszip');
const { currentUser } = require('./_lib');

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const PAGE = Symbol('page');

// Lê o document.xml e devolve a lista de linhas (texto) e marcadores de quebra de página, na ordem.
function readLines(xml) {
  const out = [];
  for (const p of xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []) {
    if (/<w:pageBreakBefore\b(?![^>]*w:val="(?:0|false)")/.test(p)) out.push(PAGE);
    let text = '';
    for (const m of p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br [^>]*w:type="page"[^>]*\/>/g)) {
      if (m[0].startsWith('<w:br')) { out.push(text); text = ''; out.push(PAGE); }
      else text += m[1] !== undefined ? unxml(m[1]) : ' ';
    }
    out.push(text);
  }
  return out.map((l) => (typeof l === 'string' ? l.replace(/\s+/g, ' ').trim() : l));
}

const LABEL = /^(tipo|frente|edicao|titulo|resumo|referencia|tags|destaque|principais entregas|entregas|detalhes)\s*:\s*(.*)$/;
const placeholder = (s) => /^\[.*\]$/.test(s.trim());
const clean = (s) => (placeholder(s) ? '' : s.trim());
const bullet = (s) => s.replace(/^[\s•·▪●○◦■□\-*–—]+/, '').replace(/^\d+[.)]\s+/, '').trim();

function parseMonth(s) {
  const n = norm(s);
  let m = n.match(/(\d{4})\s*[-/.]\s*(\d{1,2})/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${String(m[2]).padStart(2, '0')}`;
  m = n.match(/(\d{1,2})\s*[-/.]\s*(\d{4})/);
  if (m && +m[1] >= 1 && +m[1] <= 12) return `${m[2]}-${String(m[1]).padStart(2, '0')}`;
  const i = MESES.findIndex((x) => n.includes(x));
  const y = n.match(/\d{4}/);
  return i >= 0 && y ? `${y[0]}-${String(i + 1).padStart(2, '0')}` : '';
}

function toItem(c, label, warnings) {
  const has = Object.keys(c).some((k) => k !== 'details' && c[k]) || c.details.length;
  if (!has) return null; // página sem campos (ex.: instruções)
  if (!c.titulo) { warnings.push(`${label}: sem TÍTULO, ignorado.`); return null; }
  const month = parseMonth(c.edicao || '');
  if (!month) { warnings.push(`${label} ("${c.titulo}"): EDIÇÃO inválida ou vazia (use, por exemplo, Agosto 2026). Ignorado.`); return null; }
  const t = norm(c.tipo || '');
  const f = norm(c.frente || '');
  return {
    id: 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    status: 'draft',
    featured: /^(sim|s|yes|y|true|x)\b/.test(norm(c.destaque || '')),
    section: /corre|bug/.test(t) ? 'bugs' : 'melhorias',
    area: /risco/.test(f) ? 'risco' : 'logistico',
    month,
    title: c.titulo.slice(0, 200),
    summary: (c.resumo || '').slice(0, 1000),
    ref: (c.referencia || '').slice(0, 200),
    tags: (c.tags || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean).slice(0, 12),
    details: c.details.slice(0, 30),
  };
}

function parseDocument(xml) {
  const lines = readLines(xml);
  const items = [], warnings = [];
  let page = 1, cardNo = 0;
  let cur = null, field = null;
  const emptyCard = () => ({ details: [] });
  const flush = () => {
    if (cur) {
      cardNo++;
      const it = toItem(cur, `Página ${page}`, warnings);
      if (it) items.push(it);
    }
    cur = null; field = null;
  };
  for (const line of lines) {
    if (line === PAGE) { flush(); page++; continue; }
    if (!line) continue;
    const m = norm(line).match(LABEL);
    if (m) {
      const key = { 'principais entregas': 'entregas', detalhes: 'entregas' }[m[1]] || m[1];
      const value = clean(line.slice(line.indexOf(':') + 1));
      if (key === 'tipo' && cur && cur.tipo) flush(); // novo card sem quebra de página
      cur = cur || emptyCard();
      field = key;
      if (key === 'entregas') { const b = bullet(value); if (b) cur.details.push(b); }
      else cur[key] = value;
      continue;
    }
    if (!cur) continue;
    if (field === 'entregas') { const b = bullet(clean(line)); if (b) cur.details.push(b); }
    else if (field === 'resumo' || field === 'titulo') { const v = clean(line); if (v) cur[field] = (cur[field] ? cur[field] + ' ' : '') + v; }
  }
  flush();
  return { items, warnings };
}

module.exports = async (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Não autenticado' });
  if (user.role !== 'admin') return res.status(403).json({ error: 'Sem permissão' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' });
  const b64 = String((req.body && req.body.file) || '');
  if (!b64) return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
  try {
    const zip = await JSZip.loadAsync(Buffer.from(b64, 'base64'));
    const doc = zip.file('word/document.xml');
    if (!doc) throw new Error('no document');
    const { items, warnings } = parseDocument(await doc.async('string'));
    if (!items.length) warnings.push('Nenhum card válido encontrado. Confira se usou o modelo e preencheu TÍTULO e EDIÇÃO.');
    res.status(200).json({ items, warnings });
  } catch (e) {
    res.status(400).json({ error: 'Não foi possível ler o arquivo. Envie um documento Word (.docx) baseado no modelo.' });
  }
};

module.exports.parseDocument = parseDocument;
