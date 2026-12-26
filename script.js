/* =========================================================
   РАБОТА — script.js (журнал, v31)
   ========================================================= */

(function () {
  'use strict';

  const STORAGE_JOURNAL = 'mini_todo_journal_v1';
  const JOURNAL_NAME_KEY = 'mini_todo_journal_name';
  const USER_KEY = 'mini_todo_user';
  const TOKEN_KEY = 'mini_todo_gh_token';
  const UPDATES_SEEN_KEY = 'mini_todo_updates_seen';
  const UPDATES_TS_KEY = 'mini_todo_updates_ts';
  const SORT_KEY = 'mini_todo_sort';
  const SORT_DATE_KEY = 'mini_todo_sort_date';
  const THEME_KEY = 'mini_todo_theme';
  const APP_VERSION = '3.1';

  const GH_OWNER = 'file-sudo';
  const GH_REPO = 'Rabota';
  const GH_BRANCH = 'main';

  let journalRecords = [];
  let view = 'cards';
  let searchQuery = '';
  let currentUser = localStorage.getItem(USER_KEY) || '';
  let ghToken = localStorage.getItem(TOKEN_KEY) || '';
  let viewingOther = null;
  let sortDir = localStorage.getItem(SORT_KEY) || '';
  let sortDate = localStorage.getItem(SORT_DATE_KEY) || '';
  let filterMonth = '';
  let filterQuick = ''; // '' | 'soon' | 'overdue'
  let theme = localStorage.getItem(THEME_KEY) || 'default';

  let listCache = null;
  let listCacheKey = '';

  const $ = (sel, root = document) => root.querySelector(sel);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const ROWS_PER_PAGE = 17;

  function debounce(fn, ms) {
    let t;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  function esc(str) {
    if (str == null) return '';
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  function todayStr() {
    const d = new Date();
    return String(d.getDate()).padStart(2,'0') + '.' + String(d.getMonth()+1).padStart(2,'0') + '.' + d.getFullYear();
  }
  function fmt(d) {
    return String(d.getDate()).padStart(2,'0') + '.' + String(d.getMonth()+1).padStart(2,'0') + '.' + d.getFullYear();
  }
  function parseDMY(s) {
    if (!s) return null;
    const m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(String(s).trim());
    if (!m) return null;
    let y = +m[3]; if (y < 100) y += 2000;
    return new Date(y, +m[2]-1, +m[1]);
  }
  function daysFromToday(s) {
    const d = parseDMY(s);
    if (!d) return null;
    const t = new Date(); t.setHours(0,0,0,0);
    return Math.round((d - t) / 86400000);
  }
  function addMonthsDays(d, months, days) {
    const res = new Date(d.getTime());
    res.setMonth(res.getMonth() + months);
    res.setDate(res.getDate() + days);
    return res;
  }

  // --- Ввод даты в месяц: "25" / "25.05" / "25.05.2026" ---
  function parseMonthInput(val, monthIdx) {
    const s = String(val || '').trim();
    if (!s) return null;
    // полная дата
    let m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(s);
    if (m) {
      let y = +m[3]; if (y < 100) y += 2000;
      return new Date(y, +m[2]-1, +m[1]);
    }
    // день.месяц
    m = /^(\d{1,2})\.(\d{1,2})$/.exec(s);
    if (m) {
      const y = new Date().getFullYear();
      return new Date(y, +m[2]-1, +m[1]);
    }
    // только день
    m = /^(\d{1,2})$/.exec(s);
    if (m) {
      const y = new Date().getFullYear();
      return new Date(y, monthIdx, +m[1]);
    }
    return null;
  }

  // Авторасчёт ожидаемого отёла: берём самую позднюю (по дате) заполненную ячейку месяца
  function calcExpectedFromMonths(mObj) {
    let latest = null;
    for (let i = 0; i < MONTHS.length; i++) {
      const d = parseMonthInput(mObj[MONTHS[i]], i);
      if (d && (!latest || d > latest)) latest = d;
    }
    if (!latest) return '';
    return fmt(addMonthsDays(latest, 9, 7));
  }

  // ---------- Тема ----------
  function applyTheme() {
    if (theme === 'default') document.body.removeAttribute('data-theme');
    else document.body.setAttribute('data-theme', theme);
  }
  function setTheme(t) {
    theme = t;
    localStorage.setItem(THEME_KEY, t);
    applyTheme();
  }

  // ---------- Хранилище ----------
  function createEmptyRecord(num) {
    return {
      num: String(num), reg: '', year: '', calving: '',
      lastCount: '', lastDate: '', lastBull: '',
      planMain: '', planSub: '',
      m: { jan:'', feb:'', mar:'', apr:'', may:'', jun:'', jul:'', aug:'', sep:'', oct:'', nov:'', dec:'' },
      service: '', expect: '', fact: '', ease: '', apts: '',
      dup: false
    };
  }
  function loadJournal() {
    try {
      const raw = localStorage.getItem(STORAGE_JOURNAL);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) { journalRecords = arr; return; }
      }
    } catch (e) {}
    journalRecords = [];
    for (let i = 1; i <= ROWS_PER_PAGE; i++) journalRecords.push(createEmptyRecord(i));
  }
  const saveJournalDebounced = debounce(() => {
    try { localStorage.setItem(STORAGE_JOURNAL, JSON.stringify(journalRecords)); } catch (e) {}
  }, 300);
  function saveJournal() {
    saveJournalDebounced();
    invalidateListCache();
  }
  function getJournalName() {
    return localStorage.getItem(JOURNAL_NAME_KEY) || 'Журнал осеменения';
  }

  function parseNum(n) {
    const m = String(n == null ? '' : n).replace(',', '.').match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }
  function applySort() {
    if (sortDir) {
      const dir = sortDir === 'desc' ? -1 : 1;
      journalRecords.sort((a, b) => {
        const na = parseNum(a.num), nb = parseNum(b.num);
        if (na == null && nb == null) return 0;
        if (na == null) return 1;
        if (nb == null) return -1;
        return (na - nb) * dir;
      });
    } else if (sortDate) {
      const field = sortDate;
      journalRecords.sort((a, b) => {
        const da = parseDMY(a[field]), db = parseDMY(b[field]);
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return da - db;
      });
    }
  }

  // ---------- GitHub ----------
  function ghHeaders() {
    return {
      'Authorization': 'Bearer ' + ghToken,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json'
    };
  }
  function filePath(name) { return `journals/${encodeURIComponent(name)}.json`; }
  async function ghGetFile(name) {
    if (!ghToken) throw new Error('Нет цифрового ключа');
    const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${filePath(name)}?ref=${GH_BRANCH}`;
    const res = await fetch(url, { headers: ghHeaders() });
    if (res.status === 404) return { exists: false, sha: null, data: null };
    if (!res.ok) throw new Error('GitHub: ' + res.status);
    const meta = await res.json();
    const content = atob(meta.content.replace(/\n/g, ''));
    let data = null;
    try { data = JSON.parse(decodeURIComponent(escape(content))); } catch (e) {}
    return { exists: true, sha: meta.sha, data };
  }
  async function ghSaveFile(name, data) {
    if (!ghToken) throw new Error('Нет цифрового ключа');
    const meta = await ghGetFile(name);
    const content = btoa(unescape(encodeURIComponent(JSON.stringify(data, null, 2))));
    const body = { message: `update ${name}`, content, branch: GH_BRANCH };
    if (meta.exists && meta.sha) body.sha = meta.sha;
    const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/${filePath(name)}`;
    const res = await fetch(url, { method: 'PUT', headers: ghHeaders(), body: JSON.stringify(body) });
    if (!res.ok) throw new Error('GitHub save: ' + res.status);
    return true;
  }
  const syncToGithubDebounced = debounce(async () => {
    if (!ghToken || !currentUser || viewingOther) return;
    try { await ghSaveFile(currentUser, journalRecords); } catch (e) {}
  }, 1500);
  function syncToGithub() { syncToGithubDebounced(); }

  async function ghGetUsersList() {
    if (!ghToken) throw new Error('Нет цифрового ключа');
    const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/journals?ref=${GH_BRANCH}`;
    const res = await fetch(url, { headers: ghHeaders() });
    if (!res.ok) throw new Error('GitHub: ' + res.status);
    const arr = await res.json();
    return arr
      .filter(x => x.type === 'file' && x.name.endsWith('.json'))
      .map(x => x.name.replace(/\.json$/i, ''))
      .filter(n => n.toLowerCase() !== 'feedback')
      .sort((a, b) => a.localeCompare(b, 'ru'));
  }
  async function ghGetUpdatesText() {
    try {
      if (!ghToken) throw new Error('no token');
      const url = `https://api.github.com/repos/${GH_OWNER}/${GH_REPO}/contents/journals/updates.txt?ref=${GH_BRANCH}`;
      const res = await fetch(url, { headers: ghHeaders() });
      if (!res.ok) throw new Error('GitHub: ' + res.status);
      const meta = await res.json();
      const content = atob(meta.content.replace(/\n/g, ''));
      return decodeURIComponent(escape(content));
    } catch (e) {
      return 'Список обновлений недоступен (нужен цифровой ключ / интернет).';
    }
  }
  async function ghAddFeedback(text) {
    if (!ghToken) throw new Error('Нет цифрового ключа');
    const meta = await ghGetFile('feedback');
    let arr = [];
    if (meta.exists && Array.isArray(meta.data)) arr = meta.data;
    arr.push({ user: currentUser || 'неизвестно', date: todayStr(), text: String(text || '').trim() });
    await ghSaveFile('feedback', arr);
  }

  // ---------- Модалки ----------
  let modalSubmitHandler = null;
  function openModal(html, onSubmit) {
    const backdrop = $('#modalBackdrop');
    const content = $('#modalContent');
    content.innerHTML = html;
    backdrop.style.display = 'flex';
    modalSubmitHandler = onSubmit;
    const first = content.querySelector('input, textarea, select');
    if (first) setTimeout(() => first.focus(), 50);
  }
  function closeModal() {
    $('#modalBackdrop').style.display = 'none';
    $('#modalContent').innerHTML = '';
    modalSubmitHandler = null;
  }

  // ---------- Синхронизация ----------
  async function syncJournalNow() {
    if (!currentUser || !ghToken) { alert('Введите фамилию и цифровой ключ'); return; }
    try {
      const meta = await ghGetFile(currentUser);
      if (meta.exists && Array.isArray(meta.data)) {
        journalRecords = meta.data;
        saveJournal(); applySort(); invalidateListCache(); render();
      } else {
        await ghSaveFile(currentUser, journalRecords);
      }
    } catch (e) { alert('Ошибка синхронизации: ' + e.message); }
  }

  async function loadOtherJournal(name) {
    try {
      const meta = await ghGetFile(name);
      if (!meta.exists) { alert('Журнал пользователя «' + name + '» не найден'); return; }
      viewingOther = { name, records: meta.data || [] };
      view = 'cards';
      filterQuick = ''; filterMonth = '';
      invalidateListCache();
      render();
    } catch (e) { alert('Ошибка: ' + e.message); }
  }

  // ---------- Фильтр / поиск / кэш ----------
  function invalidateListCache() { listCache = null; listCacheKey = ''; }

  function isOverdue(r) {
    if (r.fact && String(r.fact).trim()) return false;
    const d = daysFromToday(r.expect);
    return d != null && d < 0;
  }
  function isSoon(r) {
    if (r.fact && String(r.fact).trim()) return false;
    const d = daysFromToday(r.expect);
    return d != null && d >= 0 && d <= 30;
  }
  function monthHasDate(r, monthKey) {
    return r.m && String(r.m[monthKey] || '').trim() !== '';
  }
  function getFilteredJournalList() {
    const key = [searchQuery, filterMonth, filterQuick, viewingOther ? viewingOther.name : '', journalRecords.length].join('|');
    if (listCache && listCacheKey === key) return listCache;

    const q = searchQuery.trim().toLowerCase();
    const list = viewingOther ? viewingOther.records : journalRecords;
    const result = list.map((r, idx) => ({ r, idx })).filter(({ r }) => {
      if (filterQuick === 'soon' && !isSoon(r)) return false;
      if (filterQuick === 'overdue' && !isOverdue(r)) return false;
      if (filterMonth && !monthHasDate(r, filterMonth)) return false;
      if (!q) return true;
      return String(r.num || '').toLowerCase().includes(q)
          || String(r.reg || '').toLowerCase().includes(q);
    });
    listCache = result;
    listCacheKey = key;
    return result;
  }

  function buildSummary(list) {
    let total = list.length, withService = 0, overdue = 0, soon = 0;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (String(r.service || '').trim() !== '') withService++;
      if (isOverdue(r)) overdue++;
      if (isSoon(r)) soon++;
    }
    return { total, withService, overdue, soon };
  }

  // ---------- CSV ----------
  function exportMonthCSV(monthKey) {
    const list = (viewingOther ? viewingOther.records : journalRecords)
      .filter(r => !monthKey || monthHasDate(r, monthKey));
    if (!list.length) { alert('Нет записей для экспорта'); return; }
    const headers = ['№','Рег.номер/кличка','Год рожд.','Дата посл. отёла','Какое по счёту','Дата(прошл.)','№ быка(прошл.)','№ быка осн.','№ быка зам.','Месяц осеменения','Сервис','Ожидаемый отёл','Фактический отёл','Лёгкость','AITS(24)'];
    const rows = list.map(r => {
      const months = MONTHS.map(k => r.m && r.m[k]).filter(Boolean).join('; ');
      return [r.num, r.reg, r.year, r.calving, r.lastCount, r.lastDate, r.lastBull, r.planMain, r.planSub, months, r.service, r.expect, r.fact, r.ease, r.apts];
    });
    const csv = [headers, ...rows].map(row =>
      row.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')
    ).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const mName = monthKey ? ('-' + monthKey) : '';
    a.href = url;
    a.download = `journal${mName}-${todayStr().replace(/\./g,'-')}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- Список карточек / таблицы ----------
  function updateJournalListContainer() {
    const filtered = getFilteredJournalList();
    const cardsContainer = $('#journalCardsList');
    if (cardsContainer) {
      if (filtered.length === 0) { cardsContainer.innerHTML = `<div class="empty">Нет записей</div>`; return; }
      const frag = document.createDocumentFragment();
      const tmp = document.createElement('div');
      tmp.innerHTML = filtered.map(({ r, idx }) => `
        <div class="card item-card ${isOverdue(r) ? 'overdue' : ''}" data-jidx="${idx}">
          <div class="item-body">
            <div class="item-title">${r.dup ? '<span class="dup-star">★</span>' : ''}№ ${esc(r.num)} · ${esc(r.reg) || '—'}</div>
            <div class="item-sub">Отёл: ${esc(r.calving)||'—'} · Сервис: ${esc(r.service)||'—'} дн.${r.expect ? ' · Ожид.: ' + esc(r.expect) : ''}</div>
          </div>
          <div class="actions">
            ${viewingOther ? `<button class="btn btn-icon btn-ghost" data-jview="${idx}">👁</button>` : `<button class="btn btn-icon btn-ghost" data-jedit="${idx}">✎</button>`}
          </div>
        </div>`).join('');
      while (tmp.firstChild) frag.appendChild(tmp.firstChild);
      cardsContainer.innerHTML = '';
      cardsContainer.appendChild(frag);
      return;
    }
    const tableBody = $('#journalTableBody');
    if (tableBody) {
      const tmp = document.createElement('div');
      tmp.innerHTML = `<table><tbody>${filtered.map(({ r }) => `<tr>
        <td class="num">${r.dup ? '<span class="dup-star">★</span>' : ''}${esc(r.num)}</td>
        <td class="c2">${esc(r.reg)}</td>
        <td class="c3">${esc(r.year)}</td>
        <td class="c4">${esc(r.calving)}</td>
        <td class="c5">${esc(r.lastCount)}</td>
        <td class="c6">${esc(r.lastDate)}</td>
        <td class="c7">${esc(r.lastBull)}</td>
        <td class="c8">${esc(r.planMain)}</td>
        <td class="c9">${esc(r.planSub)}</td>
        ${MONTHS.map(k=>`<td class="month">${esc(r.m && r.m[k])}</td>`).join('')}
        <td class="c20">${esc(r.service)}</td>
        <td class="c21">${esc(r.expect)}</td>
        <td class="c22">${esc(r.fact)}</td>
        <td class="c23">${esc(r.ease)}</td>
        <td class="c24">${esc(r.apts)}</td>
      </tr>`).join('')}</tbody></table>`;
      const newBody = tmp.querySelector('tbody');
      tableBody.innerHTML = '';
      while (newBody.firstChild) tableBody.appendChild(newBody.firstChild);
    }
  }

  function renderJournalCards(app) {
    if (!currentUser || !ghToken) { renderLoginBox(app); return; }
    const allList = viewingOther ? viewingOther.records : journalRecords;
    const sum = buildSummary(allList);
    const monthNames = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
    const monthOpts = MONTHS.map((k, i) =>
      `<option value="${k}" ${filterMonth===k?'selected':''}>${monthNames[i]}</option>`
    ).join('');

    let html = `
      <div class="topbar">
        <div class="title">${esc(viewingOther ? ('Журнал: ' + viewingOther.name) : getJournalName())}</div>
        <button class="btn btn-icon btn-ghost" id="btnSync" title="Синхронизировать">🔄</button>
      </div>
    `;
    if (viewingOther) {
      html += `<div class="sync-notice">
        <span>Чужой журнал (только чтение)</span>
        <button class="btn btn-ghost" id="btnReturnOwn">Вернуться</button>
      </div>`;
    }
    html += `
      <div class="summary">
        <div class="box ${filterQuick===''?'active-filter':''}" data-quick="">
          <div class="v">${sum.total}</div><div class="l">Записей</div>
        </div>
        <div class="box ok ${filterQuick==='soon'?'active-filter':''}" data-quick="soon">
          <div class="v">${sum.soon}</div><div class="l">Скоро (30 дн.)</div>
        </div>
        <div class="box ${sum.overdue?'warn':''} ${filterQuick==='overdue'?'active-filter':''}" data-quick="overdue">
          <div class="v">${sum.overdue}</div><div class="l">Просрочено</div>
        </div>
      </div>
      <div class="journal-search">
        <input type="search" id="searchInput" placeholder="Поиск: номер или кличка..." value="${esc(searchQuery)}" inputmode="text" autocomplete="off">
      </div>
      <div class="journal-tools">
        <button class="btn btn-ghost ${sortDir==='asc'?'active':''}" id="btnSortNumAsc">№ ↑</button>
        <button class="btn btn-ghost ${sortDir==='desc'?'active':''}" id="btnSortNumDesc">№ ↓</button>
        <button class="btn btn-ghost ${sortDate==='calving'?'active':''}" id="btnSortDateCalv">Отёл ↑</button>
        <button class="btn btn-ghost ${sortDate==='expect'?'active':''}" id="btnSortDateExp">Ожид. ↑</button>
      </div>
      <div class="journal-tools">
        <select id="filterMonth" class="btn btn-ghost" style="flex:1;">
          <option value="">Все месяцы</option>
          ${monthOpts}
        </select>
        <button class="btn btn-ghost" id="btnCSV">CSV</button>
      </div>
      <div id="journalCardsList"></div>
      <button class="fab" id="fabAdd">+</button>
    `;
    app.innerHTML = html;
    updateJournalListContainer();
  }

  function renderLoginBox(app) {
    app.innerHTML = `
      <div class="topbar"><div class="title">Вход в журнал</div></div>
      <div class="login-box">
        <h3>Регистрация / Вход</h3>
        <div class="hint">Введите фамилию (логин) и цифровой ключ.</div>
        <form id="loginForm">
          <div class="field"><label>Фамилия</label><input type="text" id="loginUser" required placeholder="Иванов" autocomplete="off"></div>
          <div class="field"><label>Цифровой ключ</label><input type="text" id="loginToken" required placeholder="ghp_..." inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
          <div class="modal-actions"><button type="submit" class="btn btn-accent">Войти</button></div>
        </form>
      </div>
    `;
    const form = $('#loginForm');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const u = ($('#loginUser').value || '').trim();
        const t = ($('#loginToken').value || '').trim();
        if (!u || !t) return;
        currentUser = u; ghToken = t;
        localStorage.setItem(USER_KEY, currentUser);
        localStorage.setItem(TOKEN_KEY, ghToken);
        try {
          const meta = await ghGetFile(currentUser);
          if (meta.exists && Array.isArray(meta.data)) {
            journalRecords = meta.data; saveJournal();
          }
        } catch (err) { alert('Ошибка входа: ' + err.message); }
        invalidateListCache();
        render();
      };
    }
  }

  // ---------- Редактор / просмотр записи ----------
  function openJournalEditor(idx, readOnly) {
    const source = viewingOther ? viewingOther.records : journalRecords;
    const rec = source[idx]; if (!rec) return;
    const ro = !!readOnly || !!viewingOther;

    const months = ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
    const monthFields = months.map((name, i) => {
      const key = MONTHS[i];
      const v = esc(rec.m && rec.m[key]);
      return `<div class="field"><label>${name}</label><input data-m="${key}" value="${v}" ${ro?'readonly':''}></div>`;
    }).join('');
    const dis = ro ? 'readonly' : '';

    openModal(`
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <button type="button" class="btn btn-icon btn-ghost" id="j_prev">←</button>
        <h3 style="margin:0;">${ro ? 'Просмотр' : 'Запись'} № ${esc(rec.num)}</h3>
        <button type="button" class="btn btn-icon btn-ghost" id="j_next">→</button>
        ${ro ? '' : `<button type="button" class="btn btn-icon btn-ghost" id="j_delete" title="Удалить" style="color:var(--danger);">🗑</button>`}
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div class="field"><label>№ п/п</label><input id="j_num" value="${esc(rec.num)}" ${dis}></div>
        <div class="field"><label>Рег. номер AITS, кличка</label><input id="j_reg" value="${esc(rec.reg)}" ${dis}></div>
        <div class="field"><label>Год рождения</label><input id="j_year" value="${esc(rec.year)}" ${dis}></div>
        <div class="field"><label>Дата последнего отёла</label><input id="j_calving" value="${esc(rec.calving)}" ${dis}></div>
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div class="field"><label>Какое по счёту (прошлый год)</label><input id="j_lastCount" value="${esc(rec.lastCount)}" ${dis}></div>
        <div class="field"><label>Дата (прошлый год)</label><input id="j_lastDate" value="${esc(rec.lastDate)}" ${dis}></div>
        <div class="field"><label>№ быка (прошлый год)</label><input id="j_lastBull" value="${esc(rec.lastBull)}" ${dis}></div>
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div class="field"><label>№ быка основной</label><input id="j_planMain" value="${esc(rec.planMain)}" ${dis}></div>
        <div class="field"><label>№ быка замена</label><input id="j_planSub" value="${esc(rec.planSub)}" ${dis}></div>
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div class="field"><label>Сервис-период, дней</label><input id="j_service" value="${esc(rec.service)}" ${dis}></div>
        <div class="field"><label>Ожидаемый отёл</label><input id="j_expect" value="${esc(rec.expect)}" ${dis}></div>
        <div class="field"><label>Фактический отёл (аборт)</label><input id="j_fact" value="${esc(rec.fact)}" ${dis}></div>
        <div class="field"><label>Лёгкость, пол приплода</label><input id="j_ease" value="${esc(rec.ease)}" ${dis}></div>
        <div class="field"><label>Рег. номер в AITS (24)</label><input id="j_apts" value="${esc(rec.apts)}" ${dis}></div>
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div style="font-size:13px;font-weight:700;color:var(--accent);margin-bottom:8px;">Дата осеменения по месяцам</div>
        <div class="months" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">${monthFields}</div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-modal-cancel>${ro ? 'Закрыть' : 'Отмена'}</button>
        ${ro ? '' : `<button type="button" class="btn btn-accent" id="j_save">Сохранить</button>`}
      </div>
    `, () => {});

    $('#j_prev').onclick = () => { if (idx > 0) { closeModal(); setTimeout(() => openJournalEditor(idx - 1, ro), 50); } };
    $('#j_next').onclick = () => { if (idx < source.length - 1) { closeModal(); setTimeout(() => openJournalEditor(idx + 1, ro), 50); } };

    // Авторасчёт ожидаемого отёла при вводе даты в месяц
    if (!ro) {
      const monthInputs = document.querySelectorAll('[data-m]');
      const recalc = () => {
        const mObj = {};
        monthInputs.forEach(inp => mObj[inp.dataset.m] = inp.value);
        const exp = calcExpectedFromMonths(mObj);
        const expInput = $('#j_expect');
        if (expInput) expInput.value = exp;
      };
      monthInputs.forEach(inp => inp.addEventListener('input', recalc));

      $('#j_delete').onclick = async () => {
        if (!confirm(`Удалить запись № ${rec.num}?`)) return;
        journalRecords.splice(idx, 1);
        saveJournal(); closeModal(); render(); syncToGithub();
      };

      $('#j_save').onclick = () => {
        const newRec = {
          num: ($('#j_num').value||'').trim(),
          reg: ($('#j_reg').value||'').trim(),
          year: ($('#j_year').value||'').trim(),
          calving: ($('#j_calving').value||'').trim(),
          lastCount: ($('#j_lastCount').value||'').trim(),
          lastDate: ($('#j_lastDate').value||'').trim(),
          lastBull: ($('#j_lastBull').value||'').trim(),
          planMain: ($('#j_planMain').value||'').trim(),
          planSub: ($('#j_planSub').value||'').trim(),
          service: ($('#j_service').value||'').trim(),
          expect: ($('#j_expect').value||'').trim(),
          fact: ($('#j_fact').value||'').trim(),
          ease: ($('#j_ease').value||'').trim(),
          apts: ($('#j_apts').value||'').trim(),
          m: {},
          dup: rec.dup || false
        };
        document.querySelectorAll('[data-m]').forEach(inp => newRec.m[inp.dataset.m] = inp.value);

        // Авторасчёт, если ожидаемый отёл пуст
        if (!newRec.expect) {
          const exp = calcExpectedFromMonths(newRec.m);
          if (exp) newRec.expect = exp;
        }

        const dupIdx = findDuplicate(newRec, idx);
        if (dupIdx !== -1) showDuplicateDialog(newRec, idx, dupIdx);
        else {
          journalRecords[idx] = newRec;
          saveJournal(); closeModal(); render(); syncToGithub();
        }
      };
    }
  }

  function findDuplicate(rec, ignoreIndex) {
    const num = String(rec.num||'').trim().toLowerCase();
    const reg = String(rec.reg||'').trim().toLowerCase();
    return journalRecords.findIndex((r, i) => {
      if (i === ignoreIndex) return false;
      if (num && String(r.num||'').trim().toLowerCase() === num) return true;
      if (reg && String(r.reg||'').trim().toLowerCase() === reg) return true;
      return false;
    });
  }

  function showDuplicateDialog(newRec, currentIdx, dupIdx) {
    const existing = journalRecords[dupIdx];
    openModal(`
      <h3>⚠ Найдено совпадение</h3>
      <div style="font-size:14px;margin-bottom:10px;color:var(--text-dim);">В журнале уже есть запись:</div>
      <div class="card" style="margin-bottom:12px;">
        <div><b>№ ${esc(existing.num)}</b> · ${esc(existing.reg)}</div>
        <div style="font-size:13px;color:var(--text-dim);">Отёл: ${esc(existing.calving)||'—'}</div>
      </div>
      <div class="modal-actions" style="flex-direction:column;">
        <button type="button" class="btn btn-accent" id="dupSave">Сохранить дубль (★)</button>
        <button type="button" class="btn btn-ghost" id="dupUpdate">Обновить существующую</button>
        <button type="button" class="btn btn-danger" id="dupDelete">Удалить существующую и сохранить новую</button>
        <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
      </div>
    `, () => {});

    $('#dupSave').onclick = () => {
      newRec.dup = true;
      journalRecords.splice(currentIdx + 1, 0, newRec);
      saveJournal(); closeModal(); render(); syncToGithub();
    };
    $('#dupUpdate').onclick = () => {
      if (!confirm('Все данные существующей записи будут перезаписаны. Продолжить?')) return;
      journalRecords[dupIdx] = newRec;
      saveJournal(); closeModal(); render(); syncToGithub();
    };
    $('#dupDelete').onclick = () => {
      journalRecords.splice(dupIdx, 1);
      journalRecords.splice(dupIdx, 0, newRec);
      saveJournal(); closeModal(); render(); syncToGithub();
    };
  }

  // ---------- Журнал: таблица ----------
  function renderJournalTable(app) {
    if (!currentUser || !ghToken) { renderLoginBox(app); return; }
    let html = `
      <div class="topbar">
        <button class="btn btn-icon btn-ghost" id="btnBackCards">←</button>
        <div class="title">${esc(viewingOther ? ('Журнал: ' + viewingOther.name) : getJournalName())}</div>
        <button class="btn btn-icon btn-ghost" id="btnSync" title="Синхронизировать">🔄</button>
      </div>
    `;
    if (viewingOther) {
      html += `<div class="sync-notice">
        <span>Просмотр чужого журнала (только чтение)</span>
        <button class="btn btn-ghost" id="btnReturnOwn">К своему</button>
      </div>`;
    }
    html += `
      <div class="journal-search">
        <input type="search" id="searchInput" placeholder="Поиск: номер или кличка..." value="${esc(searchQuery)}" inputmode="text" autocomplete="off">
      </div>
      <div class="journal-wrap">
        <table class="journal-table">
          <thead>
            <tr>
              <th rowspan="3">№ п/п<span class="n">1</span></th>
              <th rowspan="3">Рег. номер AITS, кличка<span class="n">2</span></th>
              <th rowspan="3">Год рожд.<span class="n">3</span></th>
              <th rowspan="3">Дата посл. отёла<span class="n">4</span></th>
              <th colspan="3">Последнее осеменение (прошлый год)</th>
              <th colspan="2">Намечено осеменить</th>
              <th colspan="12">Дата осеменения — месяц</th>
              <th rowspan="3" class="vhead">Сервис-период, дней<span class="n">20</span></th>
              <th colspan="2">Дата</th>
              <th rowspan="3">Лёгкость, пол приплода<span class="n">23</span></th>
              <th rowspan="3">Рег. номер AITS<span class="n">24</span></th>
            </tr>
            <tr>
              <th rowspan="2">Какое по счёту<span class="n">5</span></th>
              <th rowspan="2">Дата<span class="n">6</span></th>
              <th rowspan="2">№ быка<span class="n">7</span></th>
              <th rowspan="2">№ быка осн.<span class="n">8</span></th>
              <th rowspan="2">№ быка зам.<span class="n">9</span></th>
              ${['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
                .map((m,i)=>`<th class="vhead">${m}<span class="n">${10+i}</span></th>`).join('')}
              <th rowspan="2">Ожидаемого отёла<span class="n">21</span></th>
              <th rowspan="2">Фактического отёла<span class="n">22</span></th>
            </tr>
          </thead>
          <tbody id="journalTableBody"></tbody>
        </table>
      </div>
    `;
    app.innerHTML = html;
    updateJournalListContainer();
  }

  // ---------- Пользователи ----------
  async function renderUsersView(app) {
    if (!currentUser || !ghToken) { renderLoginBox(app); return; }
    app.innerHTML = `
      <div class="topbar">
        <button class="btn btn-icon btn-ghost" id="btnBackCards">←</button>
        <div class="title">Пользователи</div>
      </div>
      <div id="usersList"><div class="empty">Загрузка...</div></div>
    `;
    try {
      const users = await ghGetUsersList();
      if (!users.length) { $('#usersList').innerHTML = `<div class="empty">Пользователи не найдены</div>`; return; }
      $('#usersList').innerHTML = users.map(u => `
        <div class="card item-card" data-open-user="${esc(u)}">
          <div class="item-body"><div class="item-title">${esc(u)}</div></div>
          <div class="actions"><span class="badge">Открыть</span></div>
        </div>
      `).join('');
    } catch (e) {
      $('#usersList').innerHTML = `<div class="empty">Ошибка: ${esc(e.message)}</div>`;
    }
  }

  // ---------- Рендер ----------
  let renderScheduled = false;
  function render() {
    if (renderScheduled) return;
    renderScheduled = true;
    requestAnimationFrame(() => {
      renderScheduled = false;
      const app = $('#app');
      if (view === 'table') renderJournalTable(app);
      else if (view === 'users') renderUsersView(app);
      else renderJournalCards(app);
      bindEvents();
      updateBottomNav();
    });
  }

  // ---------- Нижняя панель ----------
  let bottomNavEl = null;
  function ensureBottomNav() {
    if (bottomNavEl) return bottomNavEl;
    bottomNavEl = document.getElementById('bottomNav');
    if (!bottomNavEl) {
      bottomNavEl = document.createElement('nav');
      bottomNavEl.id = 'bottomNav';
      bottomNavEl.className = 'bottom-nav';
      document.body.appendChild(bottomNavEl);
    }
    return bottomNavEl;
  }
  function updateBottomNav() {
    const navEl = ensureBottomNav();
    if (!navEl.dataset.built) {
      navEl.innerHTML = `
        <button class="nav-item" data-bn="cards"><span class="ic">📋</span>Журнал</button>
        <button class="nav-item" data-bn="table"><span class="ic">▦</span>Таблица</button>
        <button class="nav-item" data-bn="users"><span class="ic">👥</span>Люди</button>
        <button class="nav-item" data-bn="settings"><span class="ic">⚙️</span>Настройки</button>
      `;
      navEl.dataset.built = '1';
      navEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-bn]');
        if (!b) return;
        const bn = b.dataset.bn;
        if (bn === 'cards') { view = 'cards'; invalidateListCache(); render(); }
        else if (bn === 'table') { view = 'table'; invalidateListCache(); render(); }
        else if (bn === 'users') { view = 'users'; render(); }
        else if (bn === 'settings') { openSettingsModal(); }
      });
    }
    navEl.querySelectorAll('[data-bn]').forEach(b => {
      b.classList.toggle('active', b.dataset.bn === view);
    });
  }

  // ---------- Настройки ----------
  function openSettingsModal() {
    openModal(`
      <h3>Настройки</h3>
      <div class="field"><label>Тема приложения</label></div>
      <div class="modal-actions" style="flex-direction:column;">
        <button type="button" class="btn ${theme==='default'?'btn-accent':'btn-ghost'}" data-theme-set="default">Ночь + фиолетовый</button>
        <button type="button" class="btn ${theme==='blue'?'btn-accent':'btn-ghost'}" data-theme-set="blue">Синий / голубой</button>
        <button type="button" class="btn ${theme==='crimson'?'btn-accent':'btn-ghost'}" data-theme-set="crimson">Тёмный + красный</button>
      </div>
      <div style="height:1px;background:var(--border);margin:14px 0;"></div>
      <div class="modal-actions" style="flex-direction:column;">
        <button type="button" class="btn btn-ghost" id="setUpdates">Обновления</button>
        <button type="button" class="btn btn-ghost" id="setBug">Сообщить о баге</button>
        <button type="button" class="btn btn-ghost" id="setExport">Экспорт данных</button>
        <button type="button" class="btn btn-ghost" id="setImport">Импорт данных</button>
        <button type="button" class="btn btn-ghost" id="setClearCache">Очистить кэш</button>
        <button type="button" class="btn btn-danger" id="setLogout">Сменить пользователя</button>
      </div>
      <div style="text-align:center;color:var(--text-dim);font-size:12px;margin-top:14px;">Версия приложения: ${APP_VERSION}</div>
      <div class="modal-actions"><button type="button" class="btn btn-accent" data-modal-cancel>Закрыть</button></div>
    `, () => {});

    document.querySelectorAll('[data-theme-set]').forEach(b => {
      b.onclick = () => { setTheme(b.dataset.themeSet); closeModal(); render(); };
    });
    $('#setUpdates').onclick = () => { closeModal(); openUpdatesModal(); };
    $('#setBug').onclick = () => { closeModal(); openBugModal(); };
    $('#setExport').onclick = () => { closeModal(); exportData(); };
    $('#setImport').onclick = () => { closeModal(); importData(); };
    $('#setClearCache').onclick = async () => {
      if (!confirm('Очистить кэш приложения? Данные журнала останутся в localStorage.')) return;
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        }
        alert('Кэш очищен. Перезагрузите страницу.');
      } catch (e) { alert('Ошибка: ' + e.message); }
    };
    $('#setLogout').onclick = () => {
      if (!confirm('Выйти из журнала?')) return;
      currentUser = ''; ghToken = '';
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem(TOKEN_KEY);
      viewingOther = null;
      closeModal(); render();
    };
  }

  // ---------- Экспорт / Импорт ----------
  function exportData() {
    const dataStr = JSON.stringify({ journal: journalRecords, user: currentUser }, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `journal-backup-${todayStr().replace(/\./g,'-')}.json`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function importData() {
    openModal(`
      <h3>Импорт данных</h3>
      <form>
        <div class="field"><label>Выберите файл JSON</label><input type="file" name="file" accept="application/json,.json" required></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Загрузить</button>
        </div>
      </form>`, (d) => {
        const file = d.file; if (!file || !file.name) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            const p = JSON.parse(ev.target.result);
            const arr = Array.isArray(p) ? p : (p.journal || null);
            if (!Array.isArray(arr)) { alert('Некорректный файл'); return; }
            journalRecords = arr;
            saveJournal(); closeModal(); invalidateListCache(); render();
          } catch(err) { alert('Ошибка: ' + err.message); }
        };
        reader.readAsText(file);
      });
  }

  // ---------- Обновления / Баги ----------
  async function openUpdatesModal() {
    const text = await ghGetUpdatesText();
    openModal(`
      <h3>Обновления</h3>
      <div style="white-space:pre-wrap;font-size:14px;line-height:1.5;max-height:50vh;overflow:auto;margin-bottom:14px;">${esc(text)}</div>
      <div class="modal-actions"><button type="button" class="btn btn-accent" data-modal-cancel>Закрыть</button></div>
    `, () => {});
    localStorage.setItem(UPDATES_SEEN_KEY, text.slice(0, 200));
    localStorage.setItem(UPDATES_TS_KEY, String(Date.now()));
  }
  function openBugModal() {
    openModal(`
      <h3>Сообщение о баге / комментарий</h3>
      <form>
        <div class="field"><label>Опишите проблему</label><textarea name="text" required placeholder="Что случилось?"></textarea></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Отправить</button>
        </div>
      </form>
    `, async (d) => {
      const text = (d.text || '').trim();
      if (!text) return;
      try {
        await ghAddFeedback(text);
        closeModal();
        openModal(`<h3>Спасибо!</h3><div style="font-size:14px;margin-bottom:14px;">Сообщение отправлено.</div><div class="modal-actions"><button type="button" class="btn btn-accent" data-modal-cancel>ОК</button></div>`, () => {});
      } catch (e) {
        alert('Не удалось отправить: ' + e.message);
      }
    });
  }

  // ---------- Глобальные обработчики ----------
  function setupGlobalHandlers() {
    $('#modalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modalBackdrop') closeModal();
    });
    document.addEventListener('click', (e) => {
      const cancelBtn = e.target.closest('[data-modal-cancel]');
      if (cancelBtn) { e.preventDefault(); closeModal(); return; }
      const submitBtn = e.target.closest('[data-modal-submit]');
      if (submitBtn) {
        e.preventDefault();
        const form = submitBtn.closest('form') || $('#modalContent form');
        if (form && modalSubmitHandler) {
          const fd = new FormData(form);
          const obj = {};
          for (const [k, v] of fd.entries()) obj[k] = v;
          modalSubmitHandler(obj);
        }
      }
    });
  }

  // ---------- Делегирование кликов по #app ----------
  let appClickBound = false;
  function bindAppClick() {
    if (appClickBound) return;
    appClickBound = true;
    const app = $('#app');
    app.addEventListener('click', (e) => {
      const t = e.target;
      const jEdit = t.closest('[data-jedit]');
      if (jEdit) { openJournalEditor(Number(jEdit.dataset.jedit), false); return; }
      const jView = t.closest('[data-jview]');
      if (jView) { openJournalEditor(Number(jView.dataset.jview), true); return; }
      const jCard = t.closest('[data-jidx]');
      if (jCard && !t.closest('button')) {
        const idx = Number(jCard.dataset.jidx);
        openJournalEditor(idx, !!viewingOther);
        return;
      }
      const openUser = t.closest('[data-open-user]');
      if (openUser) { loadOtherJournal(openUser.dataset.openUser); return; }
      const quick = t.closest('[data-quick]');
      if (quick) {
        const q = quick.dataset.quick;
        filterQuick = (filterQuick === q) ? '' : q;
        invalidateListCache();
        render();
        return;
      }
    });
  }

  // ---------- Поиск ----------
  const onSearchInputDebounced = debounce((val) => {
    searchQuery = val;
    invalidateListCache();
    updateJournalListContainer();
  }, 200);

  function bindEvents() {
    const app = $('#app');
    if (!app) return;

    const btnBackCards = $('#btnBackCards');
    if (btnBackCards) btnBackCards.onclick = () => { view = 'cards'; invalidateListCache(); render(); };

    const btnSync = $('#btnSync');
    if (btnSync) btnSync.onclick = syncJournalNow;
    const btnReturnOwn = $('#btnReturnOwn');
    if (btnReturnOwn) btnReturnOwn.onclick = () => { viewingOther = null; filterQuick = ''; filterMonth = ''; invalidateListCache(); render(); };

    const btnSortNumAsc = $('#btnSortNumAsc');
    if (btnSortNumAsc) btnSortNumAsc.onclick = () => {
      sortDir = 'asc'; sortDate = '';
      localStorage.setItem(SORT_KEY, sortDir);
      localStorage.setItem(SORT_DATE_KEY, '');
      applySort(); saveJournal(); invalidateListCache(); render();
    };
    const btnSortNumDesc = $('#btnSortNumDesc');
    if (btnSortNumDesc) btnSortNumDesc.onclick = () => {
      sortDir = 'desc'; sortDate = '';
      localStorage.setItem(SORT_KEY, sortDir);
      localStorage.setItem(SORT_DATE_KEY, '');
      applySort(); saveJournal(); invalidateListCache(); render();
    };
    const btnSortDateCalv = $('#btnSortDateCalv');
    if (btnSortDateCalv) btnSortDateCalv.onclick = () => {
      sortDir = ''; sortDate = 'calving';
      localStorage.setItem(SORT_KEY, '');
      localStorage.setItem(SORT_DATE_KEY, sortDate);
      applySort(); saveJournal(); invalidateListCache(); render();
    };
    const btnSortDateExp = $('#btnSortDateExp');
    if (btnSortDateExp) btnSortDateExp.onclick = () => {
      sortDir = ''; sortDate = 'expect';
      localStorage.setItem(SORT_KEY, '');
      localStorage.setItem(SORT_DATE_KEY, sortDate);
      applySort(); saveJournal(); invalidateListCache(); render();
    };

    const filterMonthEl = $('#filterMonth');
    if (filterMonthEl) filterMonthEl.onchange = (e) => {
      filterMonth = e.target.value;
      invalidateListCache();
      render();
    };
    const btnCSV = $('#btnCSV');
    if (btnCSV) btnCSV.onclick = () => exportMonthCSV(filterMonth);

    const searchInput = $('#searchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => onSearchInputDebounced(e.target.value));
    }

    const fabAdd = $('#fabAdd');
    if (fabAdd) {
      fabAdd.onclick = () => {
        const startNum = journalRecords.length + 1;
        journalRecords.push(createEmptyRecord(startNum));
        saveJournal(); render(); syncToGithub();
      };
    }
  }

  // ---------- Уведомление о новой версии ----------
  async function checkUpdatesOnStart() {
    const last = Number(localStorage.getItem(UPDATES_TS_KEY) || 0);
    if (Date.now() - last < 10 * 60 * 1000) return;
    const text = await ghGetUpdatesText();
    const seen = localStorage.getItem(UPDATES_SEEN_KEY);
    const sig = text.slice(0, 200);
    if (seen !== sig) {
      openModal(`
        <h3>Появились обновления!</h3>
        <div style="font-size:14px;line-height:1.5;margin-bottom:14px;">
          В приложении появились новые функции и исправления.
        </div>
        <div class="modal-actions" style="flex-direction:column;">
          <button type="button" class="btn btn-accent" id="btnGoUpdates">Посмотреть обновления</button>
          <button type="button" class="btn btn-ghost" data-modal-cancel>Позже</button>
        </div>
      `, () => {});
      $('#btnGoUpdates').onclick = () => {
        localStorage.setItem(UPDATES_SEEN_KEY, sig);
        localStorage.setItem(UPDATES_TS_KEY, String(Date.now()));
        closeModal();
        openUpdatesModal();
      };
    }
  }

  // ---------- Старт ----------
  loadJournal();
  applyTheme();
  setupGlobalHandlers();
  bindAppClick();
  render();
  setTimeout(checkUpdatesOnStart, 800);

})();
