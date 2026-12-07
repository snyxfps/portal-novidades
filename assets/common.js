const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const monthLabel = (m) => { const [y, mo] = (m || '').split('-'); return MESES[+mo - 1] ? `${MESES[+mo - 1]} ${y}` : m; };
const AREA = { logistico: 'Logístico', risco: 'Gerenciamento de Risco' };
const SECAO = { melhorias: 'Melhoria', bugs: 'Correção' };

async function api(path, opts = {}) {
  const r = await fetch('/api/' + path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Erro inesperado'), { status: r.status });
  return data;
}

// Garante sessão; redireciona para o login se não houver ou se o perfil não servir.
async function guard(role) {
  try {
    const me = await api('me');
    if (role && me.role !== role) { location.replace(me.role === 'admin' ? '/admin' : '/portal'); return null; }
    return me;
  } catch {
    location.replace('/');
    return null;
  }
}

async function logout() {
  await api('me', { method: 'DELETE' }).catch(() => {});
  location.replace('/');
}
