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

// Ícones do layout (o banco guarda só o conteúdo; ícone vem do tipo ou da lista abaixo)
const SEED_ICONS = {"seed-1":"🤖","seed-2":"👤","seed-3":"🗺️","seed-4":"🌡️","seed-5":"🚚","seed-6":"🔌","seed-7":"📍","seed-8":"📡","seed-9":"🛡️","seed-10":"✅","seed-11":"📊","seed-12":"🔄","seed-13":"📏","seed-14":"📋","seed-15":"🧭","seed-16":"⏱️","seed-17":"🎥","seed-18":"📣","seed-19":"🔧"};
const iconOf = (u) => SEED_ICONS[u.id] || (u.section === 'melhorias' ? '✨' : '🛠️');

// ===== Avisos e diálogos do próprio site (sem alert/confirm/prompt do navegador) =====
function toast(msg, type = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.innerHTML = `<span class="ti">${type === 'err' ? '!' : '✓'}</span><span class="tm">${esc(msg)}</span>`;
  box.appendChild(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, 3400);
}

// dialog({title,text,input:{label,type},okText,danger}) -> Promise<false | true | string>
function dialog({ title, text = '', input = null, okText = 'Confirmar', danger = false }) {
  return new Promise((resolve) => {
    const bg = document.createElement('div');
    bg.className = 'dlgBg';
    bg.innerHTML = `<form class="dlg" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}
      ${input ? `<label class="loginField">${esc(input.label)}<input name="v" type="${input.type || 'text'}" autocomplete="new-password" required></label>` : ''}
      <div class="dlgActs"><button type="button" class="cancelBtn" data-c>Cancelar</button>
      <button class="${danger ? 'dangerBtn' : 'primaryBtn'}">${esc(okText)}</button></div></form>`;
    document.body.appendChild(bg);
    requestAnimationFrame(() => bg.classList.add('in'));
    const f = bg.querySelector('form');
    const done = (v) => { bg.classList.remove('in'); document.removeEventListener('keydown', key); setTimeout(() => bg.remove(), 200); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') done(false); };
    document.addEventListener('keydown', key);
    f.addEventListener('submit', (e) => { e.preventDefault(); done(input ? f.v.value : true); });
    bg.querySelector('[data-c]').onclick = () => done(false);
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) done(false); });
    (f.v || f.querySelector('.primaryBtn,.dangerBtn')).focus();
  });
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  ta.remove(); return ok;
}
