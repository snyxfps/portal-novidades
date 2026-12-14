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

// Ícone do card: traço fino, por frente (sem emojis)
const ICONS = {
  logistico: '<svg class="ico" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 6h13v10H1z"/><path d="M14 9h4l3 3v4h-7z"/><circle cx="5.5" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/></svg>',
  risco: '<svg class="ico" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/></svg>',
};
const iconOf = (u) => ICONS[u.area] || ICONS.logistico;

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

// ===== Menus suspensos próprios (substituem o <select> e o <input type="month"> nativos) =====
const CS_CHEV = '<svg class="cs-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const CS_CHECK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
const csOpen = new Set();
const csCloseAll = (except) => csOpen.forEach((c) => c !== except && c());
document.addEventListener('mousedown', (e) => { if (!e.target.closest('.cs')) csCloseAll(); });

function csShell(native) {
  const wrap = document.createElement('div');
  wrap.className = 'cs';
  native.parentNode.insertBefore(wrap, native);
  wrap.appendChild(native);
  native.classList.add('cs-native'); native.tabIndex = -1; native.setAttribute('aria-hidden', 'true');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'cs-btn'; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('div');
  panel.hidden = true;
  wrap.append(btn, panel);
  const close = () => { if (panel.hidden) return; panel.hidden = true; wrap.classList.remove('open', 'up'); btn.setAttribute('aria-expanded', 'false'); csOpen.delete(close); };
  const open = () => {
    csCloseAll(close); panel.hidden = false; wrap.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); csOpen.add(close);
    const r = panel.getBoundingClientRect();
    if (r.bottom > innerHeight - 8 && wrap.getBoundingClientRect().top > r.height + 16) wrap.classList.add('up');
  };
  // clicar dentro do painel não pode "reclicar" o botão quando o campo está dentro de um <label>
  panel.addEventListener('click', (e) => e.preventDefault());
  panel.addEventListener('mousedown', (e) => e.preventDefault());
  return { wrap, btn, panel, open, close };
}

function enhanceSelect(sel) {
  if (sel.dataset.cs) return; sel.dataset.cs = '1';
  const { btn, panel, open, close } = csShell(sel);
  panel.className = 'cs-panel'; panel.setAttribute('role', 'listbox');
  let act = -1;
  const label = () => { const o = sel.options[sel.selectedIndex]; btn.innerHTML = `<span class="cs-txt">${esc(o ? o.textContent : '')}</span>${CS_CHEV}`; };
  const build = () => {
    panel.innerHTML = [...sel.options].map((o, i) => `<div role="option" class="cs-opt ${i === sel.selectedIndex ? 'sel' : ''}" data-i="${i}" aria-selected="${i === sel.selectedIndex}"><span>${esc(o.textContent)}</span>${i === sel.selectedIndex ? CS_CHECK : ''}</div>`).join('');
    label();
  };
  const mark = (i) => {
    const items = [...panel.children]; if (!items.length) return;
    act = Math.max(0, Math.min(items.length - 1, i));
    items.forEach((x, k) => x.classList.toggle('act', k === act));
    items[act].scrollIntoView({ block: 'nearest' });
  };
  const choose = (i) => { sel.selectedIndex = i; build(); close(); btn.focus(); sel.dispatchEvent(new Event('change', { bubbles: true })); };
  const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  Object.defineProperty(sel, 'value', { configurable: true, get() { return proto.get.call(sel); }, set(v) { proto.set.call(sel, v); build(); } });
  new MutationObserver(build).observe(sel, { childList: true });
  btn.addEventListener('click', () => { if (panel.hidden) { open(); mark(sel.selectedIndex); } else close(); });
  panel.addEventListener('click', (e) => { const o = e.target.closest('.cs-opt'); if (o) choose(+o.dataset.i); });
  btn.addEventListener('keydown', (e) => {
    const k = e.key;
    if (panel.hidden) { if (['ArrowDown', 'ArrowUp'].includes(k)) { e.preventDefault(); open(); mark(sel.selectedIndex); } return; }
    if (k === 'Escape') { e.preventDefault(); close(); }
    else if (k === 'Tab') close();
    else if (k === 'ArrowDown') { e.preventDefault(); mark(act + 1); }
    else if (k === 'ArrowUp') { e.preventDefault(); mark(act - 1); }
    else if (k === 'Home') { e.preventDefault(); mark(0); }
    else if (k === 'End') { e.preventDefault(); mark(1e6); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); if (act >= 0) choose(act); }
  });
  build();
}

function enhanceMonth(inp) {
  if (inp.dataset.cs) return; inp.dataset.cs = '1';
  const val = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  inp.type = 'hidden';
  const { btn, panel, open, close } = csShell(inp);
  panel.className = 'cs-panel cs-month';
  let year = new Date().getFullYear();
  const cur = () => val.get.call(inp);
  const label = () => { btn.innerHTML = `<span class="cs-txt ${cur() ? '' : 'ph'}">${cur() ? esc(monthLabel(cur())) : 'Selecione o mês'}</span>${CS_CHEV}`; };
  const build = () => {
    const [cy, cm] = (cur() || '').split('-').map(Number);
    panel.innerHTML = `<div class="cs-yr"><button type="button" data-y="-1" aria-label="Ano anterior">‹</button><strong>${year}</strong><button type="button" data-y="1" aria-label="Próximo ano">›</button></div>
      <div class="cs-grid">${MESES.map((m, i) => `<button type="button" class="${cy === year && cm === i + 1 ? 'sel' : ''}" data-m="${i + 1}">${m.slice(0, 3)}</button>`).join('')}</div>`;
  };
  Object.defineProperty(inp, 'value', { configurable: true, get() { return cur(); }, set(v) { val.set.call(inp, v); if (/^\d{4}-/.test(v)) year = +v.slice(0, 4); label(); } });
  btn.addEventListener('click', () => { if (panel.hidden) { year = /^\d{4}-/.test(cur()) ? +cur().slice(0, 4) : year; build(); open(); } else close(); });
  panel.addEventListener('click', (e) => {
    const y = e.target.closest('[data-y]'); if (y) { year += +y.dataset.y; build(); return; }
    const m = e.target.closest('[data-m]'); if (!m) return;
    val.set.call(inp, `${year}-${String(m.dataset.m).padStart(2, '0')}`); label(); close(); btn.focus();
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });
  btn.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  label();
}

document.querySelectorAll('select').forEach(enhanceSelect);
document.querySelectorAll('input[type=month]').forEach(enhanceMonth);
