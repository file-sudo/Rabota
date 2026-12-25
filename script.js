/* =========================================================
   РАБОТА — финальный script.js
   ========================================================= */

(function () {
  'use strict';

  const STORAGE_MAIN = 'mini_todo_app_v1';
  const STORAGE_JOURNAL = 'mini_todo_journal_v1';
  const MODE_KEY = 'mini_todo_mode';
  const JOURNAL_NAME_KEY = 'mini_todo_journal_name';
  const USER_KEY = 'mini_todo_user';
  const TOKEN_KEY = 'mini_todo_gh_token';
  const UPDATES_SEEN_KEY = 'mini_todo_updates_seen';
  const SORT_KEY = 'mini_todo_sort';

  const GH_OWNER = 'file-sudo';
  const GH_REPO = 'Rabota';
  const GH_BRANCH = 'main';

  let mode = localStorage.getItem(MODE_KEY) === 'test' ? 'test' : 'main';
  let mainState = { categories: [], completed: [] };
  let journalRecords = [];
  let nav = { view: 'categories', catId: null, objId: null };
  let searchQuery = '';
  let journalSearchMode = 'c2';
  let currentUser = localStorage.getItem(USER_KEY) || '';
  let ghToken = localStorage.getItem(TOKEN_KEY) || '';
  let viewingOther = null;
  let sortDir = localStorage.getItem(SORT_KEY) || ''; // '' | 'asc' | 'desc'
  let otherSortDir = null;
  const warnedEmpty = new Set();
  let syncing = false;

  const $ = (sel, root = document) => root.querySelector(sel);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const ROWS_PER_PAGE = 17;

  function esc(str) {
    if (str == null) return '';
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  function todayStr() {
    const d = new Date();
    return String(d.getDate()).padStart(2,'0') + '.' + String(d.getMonth()+1).padStart(2,'0') + '.' + d.getFullYear();
  }
  function formatDateForInput(ddmmyyyy) {
    if (!ddmmyyyy) return '';
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(ddmmyyyy.trim());
    return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
  }
  function formatDateFromInput(yyyymmdd) {
    if (!yyyymmdd) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyymmdd);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
  }

  // ---------- Расчёт ожидаемого отёла ----------
  // Берём самую позднюю дату из полей m (месяцы), игнорируя буквы (СТ и т.п.),
  // прибавляем 9 месяцев и 7 дней, возвращаем в формате ДД.ММ.ГГГГ.
  function calcExpectedFromMonths(m) {
    if (!m || typeof m !== 'object') return '';
    const now = new Date();
    const baseYear = now.getFullYear();
    let best = null; // { year, monthIndex (0..11), day }

    for (let mi = 0; mi < MONTHS.length; mi++) {
      const raw = String(m[MONTHS[mi]] || '');
      if (!raw) continue;
      // Все числа в поле (1, 15, 20 / 01 / 01 СТ и т.п.)
      const nums = raw.match(/\d+/g);
      if (!nums || !nums.length) continue;
      // Последнее число — обновлённая дата в этом месяце
      let day = parseInt(nums[nums.length - 1], 10);
      if (!day || day < 1) continue;
      // Ограничиваем число дней в месяце
      const maxDay = new Date(baseYear, mi + 1, 0).getDate();
      if (day > maxDay) day = maxDay;

      const candidate = { year: baseYear, monthIndex: mi, day };
      if (!best || (candidate.monthIndex > best.monthIndex) ||
          (candidate.monthIndex === best.monthIndex && candidate.day > best.day)) {
        best = candidate;
      }
    }

    if (!best) return '';

    // + 9 месяцев и + 7 дней
    const d = new Date(best.year, best.monthIndex, best.day);
    d.setDate(d.getDate() + 7);
    d.setMonth(d.getMonth() + 9);

    const dd = String(d.getDate()).padStart(2,'0');
    const mm = String(d.getMonth()+1).padStart(2,'0');
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  }

  // ---------- Тосты ----------
  let toastQueue = [];
  let toastBusy = false;
  function showToast(text) {
    toastQueue.push(text);
    if (!toastBusy) processToastQueue();
  }
  function processToastQueue() {
    if (toastQueue.length === 0) { toastBusy = false; return; }
    toastBusy = true;
    const text = toastQueue.shift();
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(processToastQueue, 200);
    }, 1500);
  }

  // ---------- Хранилище ----------
  function loadMain() {
    try {
      const raw = localStorage.getItem(STORAGE_MAIN);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && Array.isArray(p.categories)) {
          mainState.categories = p.categories;
          mainState.completed = Array.isArray(p.completed) ? p.completed : [];
          return;
        }
      }
    } catch (e) {}
    mainState = { categories: [], completed: [] };
  }
  function saveMain() {
    try { localStorage.setItem(STORAGE_MAIN, JSON.stringify(mainState)); } catch (e) {}
  }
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
  function saveJournal() {
    try { localStorage.setItem(STORAGE_JOURNAL, JSON.stringify(journalRecords)); } catch (e) {}
  }
  function getJournalName() {
    return localStorage.getItem(JOURNAL_NAME_KEY) || 'Журнал осеменения';
  }

  // ---------- Пустота / заполненность ----------
  function isRecordEmpty(r) {
    if (!r) return true;
    const fields = ['num','reg','year','calving','lastCount','lastDate','lastBull','planMain','planSub','service','expect','fact','ease','apts'];
    for (const f of fields) if (String(r[f] || '').trim() !== '') return false;
    if (r.m && typeof r.m === 'object') {
      for (const k of MONTHS) if (String(r.m[k] || '').trim() !== '') return false;
    }
    return true;
  }
  function hasAnyFilledCard() {
    const list = viewingOther ? viewingOther.records : journalRecords;
    return list.some(r => !isRecordEmpty(r));
  }

  // ---------- Сортировка по номеру ----------
  function parseNum(n) {
    const m = String(n == null ? '' : n).replace(',', '.').match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }
  function sortRecords(list, dirOverride) {
    const dirValue = dirOverride !== undefined ? dirOverride : (viewingOther ? otherSortDir : sortDir);
    if (!dirValue) return list.slice();
    const dir = dirValue === 'desc' ? -1 : 1;
    return list
      .map((r, i) => ({ r, i }))
      .sort((a, b) => {
        const ea = isRecordEmpty(a.r), eb = isRecordEmpty(b.r);
        if (ea && eb) return a.i - b.i;
        if (ea) return 1;
        if (eb) return -1;
        const na = parseNum(a.r.num), nb = parseNum(b.r.num);
        const va = na == null ? null : na, vb = nb == null ? null : nb;
        if (va == null && vb == null) return a.i - b.i;
        if (va == null) return 1;
        if (vb == null) return -1;
        if (va === vb) return a.i - b.i;
        return (va - vb) * dir;
      })
      .map(x => x.r);
  }
  function applySortIfNeeded() {
    if (viewingOther) return;
    if (!sortDir) return;
    journalRecords = sortRecords(journalRecords, sortDir);
  }

  // ---------- GitHub ----------
  function ghHeaders() {
    return {
      'Authorization': 'Bearer ' + ghToken,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json'
    };
  }
  function filePath(name) {
    return `journals/${encodeURIComponent(name)}.json`;
  }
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

  // ---------- Среда ----------
  function applyModeUI() {
    document.body.classList.toggle('test-mode', mode === 'test');
    document.body.classList.toggle('journal-blue', mode === 'test');
  }
  function switchMode(newMode) {
    if (newMode === mode) return;
    saveMain();
    mode = newMode;
    localStorage.setItem(MODE_KEY, mode);
    loadMain(); loadJournal();
    applyModeUI();
    nav = { view: 'categories', catId: null, objId: null };
    searchQuery = ''; viewingOther = null; otherSortDir = null;
    render();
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

  // ---------- Навигация ----------
  function goCategories() { nav = { view: 'categories', catId: null, objId: null }; searchQuery = ''; render(); }
  function goObjects(catId) {
    const cat = mainState.categories.find(c => c.id === catId);
    if (!cat) { goCategories(); return; }
    nav = { view: 'objects', catId, objId: null }; searchQuery = ''; render();
  }
  function goTasks(catId, objId) {
    const cat = mainState.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    if (!obj) { goObjects(catId); return; }
    nav = { view: 'tasks', catId, objId }; searchQuery = ''; render();
  }
  function goCompleted() { nav = { view: 'completed', catId: null, objId: null }; searchQuery = ''; render(); }

  function matchesSearch(text) {
    if (!searchQuery) return true;
    return String(text || '').toLowerCase().includes(searchQuery.toLowerCase());
  }

  // ---------- Печать ----------
  function printHtml(title, innerHtml) {
    const printArea = $('#printArea');
    printArea.innerHTML = `<div class="wrap"><div class="print-title">${esc(title)}</div>${innerHtml}</div>`;
    window.print();
    setTimeout(() => { printArea.innerHTML = ''; }, 500);
  }
  function printCategory(catId) {
    const cat = mainState.categories.find(c => c.id === catId); if (!cat) return;
    let html = '';
    if (cat.objects.length === 0) html += `<div class="empty">Нет объектов</div>`;
    cat.objects.forEach(obj => {
      html += `<div class="card"><h3>${esc(obj.name)}</h3>`;
      if (obj.tasks.length === 0) html += `<div class="sub">Нет задач</div>`;
      else obj.tasks.forEach(t => {
        html += `<div class="task"><div class="body"><div class="name">${esc(t.name)}</div>`;
        if (t.date || t.note) {
          html += `<div class="note">`;
          if (t.date) html += `<span class="mono">${esc(t.date)}</span>`;
          if (t.date && t.note) html += ` · `;
          if (t.note) html += esc(t.note);
          html += `</div>`;
        }
        html += `</div></div>`;
      });
      html += `</div>`;
    });
    printHtml(`Категория: ${cat.name}`, html);
  }
  function printObject(catId, objId) {
    const cat = mainState.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId); if (!obj) return;
    let html = `<div class="card"><h3>${esc(cat.name)} → ${esc(obj.name)}</h3>`;
    if (obj.tasks.length === 0) html += `<div class="sub">Нет задач</div>`;
    else obj.tasks.forEach(t => {
      html += `<div class="task"><div class="body"><div class="name">${esc(t.name)}</div>`;
      if (t.date || t.note) {
        html += `<div class="note">`;
        if (t.date) html += `<span class="mono">${esc(t.date)}</span>`;
        if (t.date && t.note) html += ` · `;
        if (t.note) html += esc(t.note);
        html += `</div>`;
      }
      html += `</div></div>`;
    });
    html += `</div>`;
    printHtml(`${cat.name} → ${obj.name}`, html);
  }

  // ---------- CRUD основной ----------
  function addCategory() {
    openModal(`
      <h3>Новая категория</h3>
      <form>
        <div class="field"><label>Название</label><input type="text" name="name" required placeholder="Например: Дом" autocomplete="off"></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Добавить</button>
        </div>
      </form>`, (d) => {
        const name = (d.name||'').trim(); if(!name) return;
        mainState.categories.push({ id: uid(), name, objects: [] });
        saveMain(); closeModal(); render();
      });
  }
  function editCategory(catId) {
    const cat = mainState.categories.find(c => c.id === catId); if(!cat) return;
    openModal(`
      <h3>Редактировать категорию</h3>
      <form>
        <div class="field"><label>Название</label><input type="text" name="name" required value="${esc(cat.name)}"></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Сохранить</button>
        </div>
      </form>`, (d) => {
        const name = (d.name||'').trim(); if(!name) return;
        cat.name = name; saveMain(); closeModal(); render();
      });
  }
  function deleteCategory(catId) {
    const cat = mainState.categories.find(c => c.id === catId); if(!cat) return;
    if (!confirm(`Удалить категорию «${cat.name}»?`)) return;
    mainState.categories = mainState.categories.filter(c => c.id !== catId);
    saveMain(); render();
  }
  function addObject(catId) {
    openModal(`
      <h3>Новый объект</h3>
      <form>
        <div class="field"><label>Название</label><input type="text" name="name" required placeholder="Например: Кухня"></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Добавить</button>
        </div>
      </form>`, (d) => {
        const name = (d.name||'').trim(); if(!name) return;
        const cat = mainState.categories.find(c => c.id === catId); if(!cat) return;
        cat.objects.push({ id: uid(), name, tasks: [] });
        saveMain(); closeModal(); render();
      });
  }
  function editObject(catId, objId) {
    const cat = mainState.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId); if(!obj) return;
    openModal(`
      <h3>Редактировать объект</h3>
      <form>
        <div class="field"><label>Название</label><input type="text" name="name" required value="${esc(obj.name)}"></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Сохранить</button>
        </div>
      </form>`, (d) => {
        const name = (d.name||'').trim(); if(!name) return;
        obj.name = name; saveMain(); closeModal(); render();
      });
  }
  function deleteObject(catId, objId) {
    const cat = mainState.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId); if(!obj) return;
    if (!confirm(`Удалить объект «${obj.name}»?`)) return;
    cat.objects = cat.objects.filter(o => o.id !== objId);
    saveMain(); render();
  }
  function addTask(catId, objId) {
    const cat = mainState.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId); if(!obj) return;
    openModal(`
      <h3>Новая задача</h3>
      <form>
        <div class="field"><label>Название</label><input type="text" name="name" required placeholder="Что сделать?"></div>
        <div class="field"><label>Дата</label><input type="date" name="date" value="${formatDateForInput(todayStr())}"></div>
        <div class="field"><label>Заметка</label><textarea name="note"></textarea></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Добавить</button>
        </div>
      </form>`, (d) => {
        const name = (d.name||'').trim(); if(!name) return;
        obj.tasks.push({ id: uid(), name, date: formatDateFromInput(d.date)||'', note:(d.note||'').trim(), done:false });
        saveMain(); closeModal(); render();
      });
  }
  function editTask(catId, objId, taskId) {
    const cat = mainState.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    const task = obj && obj.tasks.find(t => t.id === taskId); if(!task) return;
    openModal(`
      <h3>Редактировать задачу</h3>
      <form>
        <div class="field"><label>Название</label><input type="text" name="name" required value="${esc(task.name)}"></div>
        <div class="field"><label>Дата</label><input type="date" name="date" value="${formatDateForInput(task.date)}"></div>
        <div class="field"><label>Заметка</label><textarea name="note">${esc(task.note)}</textarea></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Сохранить</button>
        </div>
      </form>`, (d) => {
        const name = (d.name||'').trim(); if(!name) return;
        task.name = name; task.date = formatDateFromInput(d.date)||''; task.note = (d.note||'').trim();
        saveMain(); closeModal(); render();
      });
  }
  function deleteTask(catId, objId, taskId) {
    const cat = mainState.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId); if(!obj) return;
    obj.tasks = obj.tasks.filter(t => t.id !== taskId);
    saveMain(); render();
  }
  function toggleTaskDone(catId, objId, taskId) {
    const cat = mainState.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    const task = obj && obj.tasks.find(t => t.id === taskId); if(!task) return;
    if (!task.done) {
      obj.tasks = obj.tasks.filter(t => t.id !== taskId);
      mainState.completed.unshift({
        id: task.id, name: task.name, date: task.date, note: task.note,
        catId: cat.id, catName: cat.name, objId: obj.id, objName: obj.name
      });
    }
    saveMain(); render();
  }
  function restoreCompleted(id) {
    const idx = mainState.completed.findIndex(c => c.id === id); if(idx === -1) return;
    const c = mainState.completed[idx];
    const cat = mainState.categories.find(x => x.id === c.catId);
    const obj = cat && cat.objects.find(o => o.id === c.objId);
    if (cat && obj) obj.tasks.push({ id: c.id, name: c.name, date: c.date, note: c.note, done: false });
    mainState.completed.splice(idx, 1);
    saveMain(); render();
  }
  function deleteCompleted(id) {
    mainState.completed = mainState.completed.filter(c => c.id !== id);
    saveMain(); render();
  }

  function exportData() {
    const dataStr = JSON.stringify(mainState, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `todo-main-backup-${todayStr().replace(/\./g,'-')}.json`;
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
        const file = d.file; if(!file || !file.name) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            const p = JSON.parse(ev.target.result);
            if (!p || !Array.isArray(p.categories)) { alert('Некорректный файл'); return; }
            mainState.categories = p.categories;
            mainState.completed = Array.isArray(p.completed) ? p.completed : [];
            saveMain(); closeModal(); goCategories();
          } catch(err) { alert('Ошибка: ' + err.message); }
        };
        reader.readAsText(file);
      });
  }

  // ---------- Журнал ----------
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

  async function syncJournalNow() {
    if (syncing) return;
    if (!currentUser || !ghToken) { alert('Введите фамилию и цифровой ключ'); return; }
    syncing = true;
    const btn = $('#btnSync');
    if (btn) btn.classList.add('spin');
    try {
      const meta = await ghGetFile(currentUser);
      if (meta.exists && Array.isArray(meta.data)) {
        journalRecords = meta.data;
        saveJournal(); render();
      } else {
        await ghSaveFile(currentUser, journalRecords);
      }
    } catch (e) { alert('Ошибка синхронизации: ' + e.message); }
    finally {
      syncing = false;
      const b = $('#btnSync');
      if (b) b.classList.remove('spin');
    }
  }

  async function loadOtherJournal(name) {
    try {
      const meta = await ghGetFile(name);
      if (!meta.exists) { alert('Журнал пользователя «' + name + '» не найден'); return; }
      otherSortDir = sortDir || '';
      viewingOther = { name, records: meta.data || [] };
      nav.view = 'categories';
      render();
    } catch (e) { alert('Ошибка: ' + e.message); }
  }

  function getFilteredJournalList() {
    const q = searchQuery.trim().toLowerCase();
    const baseList = viewingOther ? viewingOther.records : journalRecords;

    let items = baseList.map((r, idx) => ({ r, idx }));

    if (viewingOther && otherSortDir) {
      const dir = otherSortDir === 'desc' ? -1 : 1;
      items.sort((a, b) => {
        const ea = isRecordEmpty(a.r), eb = isRecordEmpty(b.r);
        if (ea && eb) return a.idx - b.idx;
        if (ea) return 1;
        if (eb) return -1;
        const na = parseNum(a.r.num), nb = parseNum(b.r.num);
        const va = na == null ? null : na, vb = nb == null ? null : nb;
        if (va == null && vb == null) return a.idx - b.idx;
        if (va == null) return 1;
        if (vb == null) return -1;
        if (va === vb) return a.idx - b.idx;
        return (va - vb) * dir;
      });
    }

    return items.filter(({ r }) => {
      if (!q) return true;
      if (journalSearchMode === 'c24') return String(r.apts||'').toLowerCase().includes(q);
      return String(r.reg||'').toLowerCase().includes(q);
    });
  }

  function updateJournalListContainer() {
    const filtered = getFilteredJournalList();
    const cardsContainer = $('#journalCardsList');
    if (cardsContainer) {
      if (filtered.length === 0) cardsContainer.innerHTML = `<div class="empty">Нет записей</div>`;
      else {
        cardsContainer.innerHTML = filtered.map(({ r, idx }) => `
          <div class="card item-card" data-jidx="${idx}">
            <div class="item-body">
              <div class="item-title">${r.dup ? '<span class="dup-star">★</span>' : ''}№ ${esc(r.num)} · ${esc(r.reg) || '—'}</div>
              <div class="item-sub">Отёл: ${esc(r.calving)||'—'} · Сервис: ${esc(r.service)||'—'} дн.</div>
            </div>
            <div class="actions">
              ${viewingOther ? '' : `<button class="btn btn-icon btn-ghost" data-jedit="${idx}">✎</button>`}
            </div>
          </div>`).join('');
      }
      return;
    }
    const tableBody = $('#journalTableBody');
    if (tableBody) {
      tableBody.innerHTML = filtered.map(({ r, idx }) => `<tr data-jrow="${idx}">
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
      </tr>`).join('');
    }
  }

  // ---------- Журнал: карточки ----------
  function sortIcon() {
    const dir = viewingOther ? otherSortDir : sortDir;
    if (dir === 'asc') return '↑';
    if (dir === 'desc') return '↓';
    return '⇅';
  }

  function renderJournalCards(app) {
    if (!currentUser || !ghToken) { renderLoginBox(app); return; }
    const showSort = hasAnyFilledCard();
    let html = `
      <div class="topbar" id="swipeBar">
        <div class="title">${esc(viewingOther ? ('Журнал: ' + viewingOther.name) : getJournalName())}</div>
        <button class="btn btn-icon btn-ghost" id="btnOtherJournal" title="Чужой журнал">👥</button>
        ${showSort ? `<button class="btn btn-icon btn-ghost" id="btnSort" title="Сортировка по номеру">${sortIcon()}</button>` : ''}
        ${viewingOther ? '' : `<button class="btn btn-icon btn-ghost" id="btnSync" title="Синхронизировать">🔄</button>`}
        <button class="btn btn-icon btn-ghost" id="btnJournalTableView" title="Таблица">▦</button>
      </div>
    `;
    if (viewingOther) {
      html += `<div class="sync-notice">
        <span>Вы смотрите чужой журнал (только чтение)</span>
        <button class="btn btn-ghost" id="btnReturnOwn">Вернуться к своему</button>
      </div>`;
    }
    html += `
      <div class="journal-search-mode">
        <button class="btn ${journalSearchMode==='c2'?'active':'btn-ghost'}" data-smode="c2">AITS+кличка</button>
        <button class="btn ${journalSearchMode==='c24'?'active':'btn-ghost'}" data-smode="c24">AITS (24)</button>
      </div>
      <div class="journal-search">
        <input type="search" id="searchInput" placeholder="Поиск..." value="${esc(searchQuery)}" inputmode="text" autocomplete="off">
      </div>
      <div id="journalCardsList"></div>
    `;
    if (!viewingOther) html += `<button class="fab" id="fabAdd">+</button>`;
    app.innerHTML = html;
    updateJournalListContainer();
  }

  function renderLoginBox(app) {
    app.innerHTML = `
      <div class="topbar" id="swipeBar"><div class="title">Вход в журнал</div></div>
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
        render();
      };
    }
  }

  function openJournalEditor(idx, readonly) {
    const list = viewingOther ? viewingOther.records : journalRecords;
    const rec = list[idx]; if (!rec) return;
    const ro = !!readonly || !!viewingOther;
    const dis = ro ? 'disabled' : '';
    const months = ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
    const monthFields = months.map((name, i) => {
      const key = MONTHS[i];
      return `<div class="field"><label>${name}</label><input ${dis} data-m="${key}" value="${esc(rec.m && rec.m[key])}"></div>`;
    }).join('');
    const actions = ro
      ? `<div class="modal-actions"><button type="button" class="btn btn-accent" data-modal-cancel>Закрыть</button></div>`
      : `<div class="modal-actions">
           <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
           <button type="button" class="btn btn-accent" id="j_save">Сохранить</button>
         </div>`;
    openModal(`
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
        <h3 style="margin:0;">${ro ? 'Просмотр' : 'Редактирование'} — № ${esc(rec.num)}</h3>
        ${ro ? '' : `<button type="button" class="btn btn-icon btn-ghost" id="j_delete" title="Удалить запись" style="color:var(--danger);">🗑</button>`}
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div class="field"><label>№ п/п</label><input ${dis} id="j_num" value="${esc(rec.num)}"></div>
        <div class="field"><label>Рег. номер AITS, кличка</label><input ${dis} id="j_reg" value="${esc(rec.reg)}"></div>
        <div class="field"><label>Год рождения</label><input ${dis} id="j_year" value="${esc(rec.year)}"></div>
        <div class="field"><label>Дата последнего отёла</label><input ${dis} id="j_calving" value="${esc(rec.calving)}"></div>
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div class="field"><label>Какое по счёту (прошлый год)</label><input ${dis} id="j_lastCount" value="${esc(rec.lastCount)}"></div>
        <div class="field"><label>Дата (прошлый год)</label><input ${dis} id="j_lastDate" value="${esc(rec.lastDate)}"></div>
        <div class="field"><label>№ быка (прошлый год)</label><input ${dis} id="j_lastBull" value="${esc(rec.lastBull)}"></div>
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div class="field"><label>№ быка основной</label><input ${dis} id="j_planMain" value="${esc(rec.planMain)}"></div>
        <div class="field"><label>№ быка замена</label><input ${dis} id="j_planSub" value="${esc(rec.planSub)}"></div>
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div class="field"><label>Сервис-период, дней</label><input ${dis} id="j_service" value="${esc(rec.service)}"></div>
        <div class="field"><label>Ожидаемый отёл</label><input ${dis} id="j_expect" value="${esc(rec.expect)}"></div>
        <div class="field"><label>Фактический отёл (аборт)</label><input ${dis} id="j_fact" value="${esc(rec.fact)}"></div>
        <div class="field"><label>Лёгкость, пол приплода</label><input ${dis} id="j_ease" value="${esc(rec.ease)}"></div>
        <div class="field"><label>Рег. номер в AITS (24)</label><input ${dis} id="j_apts" value="${esc(rec.apts)}"></div>
      </div>
      <div style="border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">
        <div style="font-size:13px;font-weight:700;color:var(--accent);margin-bottom:8px;">Дата осеменения по месяцам</div>
        <div class="months" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">${monthFields}</div>
      </div>
      ${actions}
    `, () => {});
    if (ro) return;

    $('#j_delete').onclick = async () => {
      if (!confirm(`Удалить запись № ${rec.num}?`)) return;
      journalRecords.splice(idx, 1);
      saveJournal(); closeModal(); render();
      if (ghToken && currentUser) { try { await ghSaveFile(currentUser, journalRecords); } catch(e) {} }
    };

    $('#j_save').onclick = async () => {
      const oldNum = String(rec.num || '').trim();
      const wasEmpty = isRecordEmpty(rec);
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

      // Автоматический расчёт ожидаемого отёла по месяцам (9 мес + 7 дней)
      const autoExpect = calcExpectedFromMonths(newRec.m);
      if (autoExpect) newRec.expect = autoExpect;

      const dupIdx = findDuplicate(newRec, idx);
      if (dupIdx !== -1) {
        showDuplicateDialog(newRec, idx, dupIdx, oldNum, wasEmpty);
      } else {
        await saveEditedRecord(newRec, idx, oldNum, wasEmpty);
      }
    };
  }

  async function saveEditedRecord(newRec, idx, oldNum, wasEmpty) {
    const nowEmpty = isRecordEmpty(newRec);
    const numChanged = String(oldNum || '').trim() !== String(newRec.num || '').trim();
    journalRecords[idx] = newRec;
    if (sortDir && (numChanged || nowEmpty)) {
      journalRecords = sortRecords(journalRecords, sortDir);
      showToast(sortDir === 'desc' ? 'Отсортировано по убыванию' : 'Отсортировано по возрастанию');
    }
    if (nowEmpty && !wasEmpty && !warnedEmpty.has(idx)) {
      warnedEmpty.add(idx);
      showToast('Карточка пустая — перемещена в конец');
    }
    saveJournal(); closeModal(); render();
    if (ghToken && currentUser) { try { await ghSaveFile(currentUser, journalRecords); } catch(e) {} }
  }

  function showDuplicateDialog(newRec, currentIdx, dupIdx, oldNum, wasEmpty) {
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

    $('#dupSave').onclick = async () => {
      newRec.dup = true;
      journalRecords.splice(currentIdx + 1, 0, newRec);
      if (sortDir) {
        journalRecords = sortRecords(journalRecords, sortDir);
        showToast(sortDir === 'desc' ? 'Отсортировано по убыванию' : 'Отсортировано по возрастанию');
      }
      saveJournal(); closeModal(); render();
      if (ghToken && currentUser) { try { await ghSaveFile(currentUser, journalRecords); } catch(e) {} }
    };
    $('#dupUpdate').onclick = async () => {
      if (!confirm('Все данные существующей записи будут перезаписаны. Продолжить?')) return;
      journalRecords[dupIdx] = newRec;
      if (sortDir) {
        journalRecords = sortRecords(journalRecords, sortDir);
        showToast(sortDir === 'desc' ? 'Отсортировано по убыванию' : 'Отсортировано по возрастанию');
      }
      saveJournal(); closeModal(); render();
      if (ghToken && currentUser) { try { await ghSaveFile(currentUser, journalRecords); } catch(e) {} }
    };
    $('#dupDelete').onclick = async () => {
      journalRecords.splice(dupIdx, 1);
      journalRecords.splice(dupIdx, 0, newRec);
      if (sortDir) {
        journalRecords = sortRecords(journalRecords, sortDir);
        showToast(sortDir === 'desc' ? 'Отсортировано по убыванию' : 'Отсортировано по возрастанию');
      }
      saveJournal(); closeModal(); render();
      if (ghToken && currentUser) { try { await ghSaveFile(currentUser, journalRecords); } catch(e) {} }
    };
  }

  // ---------- Журнал: таблица ----------
  function renderJournalTable(app) {
    if (!currentUser || !ghToken) { renderLoginBox(app); return; }
    const showSort = hasAnyFilledCard();
    let html = `
      <div class="topbar" id="swipeBar">
        <div class="title">${esc(viewingOther ? ('Журнал: ' + viewingOther.name) : getJournalName())}</div>
        <button class="btn btn-icon btn-ghost" id="btnOtherJournal" title="Чужой журнал">👥</button>
        ${showSort ? `<button class="btn btn-icon btn-ghost" id="btnSort" title="Сортировка по номеру">${sortIcon()}</button>` : ''}
        ${viewingOther ? '' : `<button class="btn btn-icon btn-ghost" id="btnSync" title="Синхронизировать">🔄</button>`}
        <button class="btn btn-icon btn-ghost" id="btnJournalCardsView" title="Карточки">☰</button>
      </div>
    `;
    if (viewingOther) {
      html += `<div class="sync-notice">
        <span>Просмотр чужого журнала (только чтение)</span>
        <button class="btn btn-ghost" id="btnReturnOwn">К своему</button>
      </div>`;
    }
    html += `
      <div class="journal-search-mode">
        <button class="btn ${journalSearchMode==='c2'?'active':'btn-ghost'}" data-smode="c2">AITS+кличка</button>
        <button class="btn ${journalSearchMode==='c24'?'active':'btn-ghost'}" data-smode="c24">AITS (24)</button>
      </div>
      <div class="journal-search">
        <input type="search" id="searchInput" placeholder="Поиск..." value="${esc(searchQuery)}" inputmode="text" autocomplete="off">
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

  // ---------- Рендер ----------
  function render() {
    const app = $('#app');
    if (mode === 'test') {
      if (nav.view === 'journal_table') renderJournalTable(app);
      else renderJournalCards(app);
    } else {
      if (nav.view === 'categories') renderMainCategories(app);
      else if (nav.view === 'objects') renderMainObjects(app);
      else if (nav.view === 'tasks') renderMainTasks(app);
      else if (nav.view === 'completed') renderMainCompleted(app);
    }
    bindEvents();
  }

  // ---------- Основная среда ----------
  function renderMainCategories(app) {
    const filtered = mainState.categories.filter(c => matchesSearch(c.name));
    let html = `
      <div class="topbar" id="swipeBar">
        <div class="title">Мои категории</div>
        <button class="btn btn-icon btn-ghost" id="btnUpdates" title="Обновления и баги">ℹ️</button>
        <button class="btn btn-ghost" id="btnExport">⇩</button>
        <button class="btn btn-ghost" id="btnImport">⇧</button>
        <button class="btn btn-ghost" id="btnCompleted">✓</button>
      </div>
      <div class="search-wrap"><input type="search" id="searchInput" placeholder="Поиск категорий..." value="${esc(searchQuery)}"></div>
    `;
    if (filtered.length === 0) html += `<div class="empty">${searchQuery?'Ничего не найдено':'Нет категорий. Нажмите +, чтобы добавить.'}</div>`;
    else filtered.forEach(cat => {
      const objCount = cat.objects.length;
      const taskCount = cat.objects.reduce((s,o)=>s+o.tasks.length,0);
      html += `
        <div class="card item-card" data-cat-open="${cat.id}">
          <div class="item-body">
            <div class="item-title">${esc(cat.name)}</div>
            <div class="item-sub">${objCount} объектов · ${taskCount} задач</div>
          </div>
          <div class="actions">
            <button class="btn btn-icon btn-ghost" data-cat-edit="${cat.id}">✎</button>
            <button class="btn btn-icon btn-ghost" data-cat-delete="${cat.id}">🗑</button>
          </div>
        </div>`;
    });
    html += `<button class="fab" id="fabAdd">+</button>`;
    app.innerHTML = html;
  }
  function renderMainObjects(app) {
    const cat = mainState.categories.find(c => c.id === nav.catId);
    if (!cat) { goCategories(); return; }
    const filtered = cat.objects.filter(o => matchesSearch(o.name));
    let html = `
      <div class="topbar">
        <button class="btn btn-icon btn-ghost" id="btnBack">←</button>
        <div class="title">${esc(cat.name)}</div>
        <button class="btn btn-icon btn-ghost" id="btnPrintCat" title="Печать">🖨</button>
      </div>
      <div class="search-wrap"><input type="search" id="searchInput" placeholder="Поиск объектов..." value="${esc(searchQuery)}"></div>
    `;
    if (filtered.length === 0) html += `<div class="empty">${searchQuery?'Ничего не найдено':'Нет объектов. Нажмите +, чтобы добавить.'}</div>`;
    else filtered.forEach(obj => {
      html += `
        <div class="card item-card" data-obj-open="${obj.id}">
          <div class="item-body">
            <div class="item-title">${esc(obj.name)}</div>
            <div class="item-sub">${obj.tasks.length} задач</div>
          </div>
          <div class="actions">
            <button class="btn btn-icon btn-ghost" data-obj-edit="${obj.id}">✎</button>
            <button class="btn btn-icon btn-ghost" data-obj-delete="${obj.id}">🗑</button>
          </div>
        </div>`;
    });
    html += `<button class="fab" id="fabAdd">+</button>`;
    app.innerHTML = html;
  }
  function renderMainTasks(app) {
    const cat = mainState.categories.find(c => c.id === nav.catId);
    const obj = cat && cat.objects.find(o => o.id === nav.objId);
    if (!obj) { goObjects(nav.catId); return; }
    const filtered = obj.tasks.filter(t => matchesSearch(t.name)||matchesSearch(t.note)||matchesSearch(t.date));
    let html = `
      <div class="topbar">
        <button class="btn btn-icon btn-ghost" id="btnBack">←</button>
        <div class="title">${esc(obj.name)}</div>
        <button class="btn btn-icon btn-ghost" id="btnPrintObj" title="Печать">🖨</button>
      </div>
      <div class="search-wrap"><input type="search" id="searchInput" placeholder="Поиск задач..." value="${esc(searchQuery)}"></div>
    `;
    if (filtered.length === 0) html += `<div class="empty">${searchQuery?'Ничего не найдено':'Нет задач. Нажмите +, чтобы добавить.'}</div>`;
    else {
      html += `<div class="card">`;
      filtered.forEach(t => {
        html += `
          <div class="task">
            <span class="check" data-task-toggle="${t.id}">${t.done?'✓':''}</span>
            <div class="body">
              <div class="name">${esc(t.name)}</div>
              ${(t.date||t.note)?`<div class="note">${t.date?`<span class="mono">${esc(t.date)}</span>`:''}${t.date&&t.note?' · ':''}${t.note?esc(t.note):''}</div>`:''}
            </div>
            <div class="task-actions">
              <button class="btn btn-icon btn-ghost" data-task-edit="${t.id}">✎</button>
              <button class="btn btn-icon btn-ghost" data-task-delete="${t.id}">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;
    }
    html += `<button class="fab" id="fabAdd">+</button>`;
    app.innerHTML = html;
  }
  function renderMainCompleted(app) {
    const filtered = mainState.completed.filter(c => matchesSearch(c.name)||matchesSearch(c.note)||matchesSearch(c.catName)||matchesSearch(c.objName));
    let html = `
      <div class="topbar">
        <button class="btn btn-icon btn-ghost" id="btnBack">←</button>
        <div class="title">Выполненные</div>
      </div>
      <div class="search-wrap"><input type="search" id="searchInput" placeholder="Поиск..." value="${esc(searchQuery)}"></div>
    `;
    if (filtered.length === 0) html += `<div class="empty">${searchQuery?'Ничего не найдено':'Нет выполненных задач'}</div>`;
    else {
      html += `<div class="card">`;
      filtered.forEach(c => {
        html += `
          <div class="task done">
            <span class="check done">✓</span>
            <div class="body">
              <div class="name">${esc(c.name)}</div>
              <div class="note">${esc(c.catName)} → ${esc(c.objName)}${c.date?` · <span class="mono">${esc(c.date)}</span>`:''}</div>
            </div>
            <div class="task-actions">
              <button class="btn btn-icon btn-ghost" data-completed-restore="${c.id}">↺</button>
              <button class="btn btn-icon btn-ghost" data-completed-delete="${c.id}">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;
    }
    app.innerHTML = html;
  }

  // ---------- Обновления и баги ----------
  async function openUpdatesModal() {
    const text = await ghGetUpdatesText();
    openModal(`
      <h3>Обновления</h3>
      <div style="white-space:pre-wrap;font-size:14px;line-height:1.5;max-height:50vh;overflow:auto;margin-bottom:14px;">${esc(text)}</div>
      <div class="modal-actions"><button type="button" class="btn btn-accent" data-modal-cancel>Закрыть</button></div>
    `, () => {});
    localStorage.setItem(UPDATES_SEEN_KEY, text.slice(0, 200));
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

  function openInfoMenu() {
    openModal(`
      <h3>Информация</h3>
      <div class="modal-actions" style="flex-direction:column;">
        <button type="button" class="btn btn-accent" id="btnShowUpdates">Обновления</button>
        <button type="button" class="btn btn-ghost" id="btnReportBug">Сообщить о баге</button>
        <button type="button" class="btn btn-ghost" data-modal-cancel>Закрыть</button>
      </div>
    `, () => {});
    $('#btnShowUpdates').onclick = () => { closeModal(); openUpdatesModal(); };
    $('#btnReportBug').onclick = () => { closeModal(); openBugModal(); };
  }

  // ---------- Свайпы ----------
  function setupSwipes() {
    let touchStartX = 0, touchStartY = 0, touchTarget = null;

    document.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchTarget = e.target;
    }, { passive: true });

    document.addEventListener('touchend', (e) => {
      if (!touchTarget || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) < 60 || Math.abs(dy) > 60) { touchTarget = null; return; }

      if (touchTarget.closest('#swipeBar')) {
        if (dx < 0 && mode === 'main') switchMode('test');
        else if (dx > 0 && mode === 'test') switchMode('main');
        touchTarget = null;
        return;
      }

      if (mode === 'main') {
        if (nav.view === 'tasks') { goObjects(nav.catId); return; }
        if (nav.view === 'objects') { goCategories(); return; }
        if (nav.view === 'completed') { goCategories(); return; }
      }
      touchTarget = null;
    }, { passive: true });
  }

  // ---------- События ----------
  function bindEvents() {
    const app = $('#app');
    if (!app) return;

    document.querySelectorAll('[data-smode]').forEach(btn => {
      btn.onclick = () => { journalSearchMode = btn.dataset.smode; render(); };
    });

    const btnBack = $('#btnBack');
    if (btnBack) {
      btnBack.onclick = () => {
        if (nav.view === 'tasks') goObjects(nav.catId);
        else if (nav.view === 'objects' || nav.view === 'completed') goCategories();
      };
    }

    const btnSync = $('#btnSync');
    if (btnSync) btnSync.onclick = syncJournalNow;

    const btnReturnOwn = $('#btnReturnOwn');
    if (btnReturnOwn) btnReturnOwn.onclick = () => {
      viewingOther = null;
      otherSortDir = null;
      searchQuery = '';
      render();
    };

    const btnOther = $('#btnOtherJournal');
    if (btnOther) btnOther.onclick = () => {
      openModal(`
        <h3>Открыть чужой журнал</h3>
        <form>
          <div class="field"><label>Фамилия пользователя</label><input type="text" name="name" required placeholder="Например: Петров" autocomplete="off"></div>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
            <button type="submit" class="btn btn-accent" data-modal-submit>Открыть</button>
          </div>
        </form>`, async (d) => {
          const name = (d.name || '').trim(); if (!name) return;
          closeModal();
          await loadOtherJournal(name);
        });
    };

    const btnToTable = $('#btnJournalTableView');
    if (btnToTable) btnToTable.onclick = () => { nav.view = 'journal_table'; render(); };
    const btnToCards = $('#btnJournalCardsView');
    if (btnToCards) btnToCards.onclick = () => { nav.view = 'categories'; render(); };

    const btnSort = $('#btnSort');
    if (btnSort) btnSort.onclick = async () => {
      if (viewingOther) {
        if (!otherSortDir) otherSortDir = 'asc';
        else if (otherSortDir === 'asc') otherSortDir = 'desc';
        else otherSortDir = 'asc';
        render();
        return;
      }
      if (sortDir === '') sortDir = 'asc';
      else if (sortDir === 'asc') sortDir = 'desc';
      else sortDir = 'asc';
      localStorage.setItem(SORT_KEY, sortDir);
      applySortIfNeeded();
      saveJournal();
      render();
      showToast(sortDir === 'desc' ? 'Отсортировано по убыванию' : 'Отсортировано по возрастанию');
      if (ghToken && currentUser) { ghSaveFile(currentUser, journalRecords).catch(()=>{}); }
    };

    const btnUpdates = $('#btnUpdates');
    if (btnUpdates) btnUpdates.onclick = openInfoMenu;

    const btnPrintCat = $('#btnPrintCat');
    if (btnPrintCat) btnPrintCat.onclick = () => printCategory(nav.catId);
    const btnPrintObj = $('#btnPrintObj');
    if (btnPrintObj) btnPrintObj.onclick = () => printObject(nav.catId, nav.objId);

    const btnExport = $('#btnExport');
    if (btnExport) btnExport.onclick = exportData;
    const btnImport = $('#btnImport');
    if (btnImport) btnImport.onclick = importData;
    const btnCompleted = $('#btnCompleted');
    if (btnCompleted) btnCompleted.onclick = goCompleted;

    app.onclick = (e) => {
      const t = e.target;
      if (mode === 'main') {
        const catOpen = t.closest('[data-cat-open]');
        if (catOpen && !t.closest('button')) { goObjects(catOpen.dataset.catOpen); return; }
        const catEdit = t.closest('[data-cat-edit]');
        if (catEdit) { e.stopPropagation(); editCategory(catEdit.dataset.catEdit); return; }
        const catDelete = t.closest('[data-cat-delete]');
        if (catDelete) { e.stopPropagation(); deleteCategory(catDelete.dataset.catDelete); return; }
        const objOpen = t.closest('[data-obj-open]');
        if (objOpen && !t.closest('button')) { goTasks(nav.catId, objOpen.dataset.objOpen); return; }
        const objEdit = t.closest('[data-obj-edit]');
        if (objEdit) { e.stopPropagation(); editObject(nav.catId, objEdit.dataset.objEdit); return; }
        const objDelete = t.closest('[data-obj-delete]');
        if (objDelete) { e.stopPropagation(); deleteObject(nav.catId, objDelete.dataset.objDelete); return; }
        const taskToggle = t.closest('[data-task-toggle]');
        if (taskToggle) { toggleTaskDone(nav.catId, nav.objId, taskToggle.dataset.taskToggle); return; }
        const taskEdit = t.closest('[data-task-edit]');
        if (taskEdit) { editTask(nav.catId, nav.objId, taskEdit.dataset.taskEdit); return; }
        const taskDelete = t.closest('[data-task-delete]');
        if (taskDelete) { deleteTask(nav.catId, nav.objId, taskDelete.dataset.taskDelete); return; }
        const compRestore = t.closest('[data-completed-restore]');
        if (compRestore) { restoreCompleted(compRestore.dataset.completedRestore); return; }
        const compDelete = t.closest('[data-completed-delete]');
        if (compDelete) { deleteCompleted(compDelete.dataset.completedDelete); return; }
      } else {
        const jEdit = t.closest('[data-jedit]');
        if (jEdit) { openJournalEditor(Number(jEdit.dataset.jedit), false); return; }
        const jCard = t.closest('[data-jidx]');
        if (jCard && !t.closest('button')) {
          openJournalEditor(Number(jCard.dataset.jidx), !!viewingOther);
          return;
        }
        const jRow = t.closest('[data-jrow]');
        if (jRow) {
          const rowIdx = Number(jRow.dataset.jrow);
          openJournalEditor(rowIdx, !!viewingOther);
          return;
        }
      }
    };

    const fabAdd = $('#fabAdd');
    if (fabAdd) {
      fabAdd.onclick = async () => {
        if (mode === 'main') {
          if (nav.view === 'categories') addCategory();
          else if (nav.view === 'objects') addObject(nav.catId);
          else if (nav.view === 'tasks') addTask(nav.catId, nav.objId);
        } else {
          openModal(`
            <h3>Новая карточка</h3>
            <form>
              <div class="field"><label>№ п/п</label><input type="text" name="num" required autocomplete="off" inputmode="numeric" placeholder="Введите номер"></div>
              <div class="modal-actions">
                <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
                <button type="submit" class="btn btn-accent" data-modal-submit>Добавить</button>
              </div>
            </form>`, async (d) => {
            const num = (d.num || '').trim();
            if (!num) return;

            const rec = createEmptyRecord(num);
            const dupIdx = findDuplicate(rec, -1);

            if (dupIdx !== -1) {
              closeModal();
              showDuplicateDialog(rec, journalRecords.length, dupIdx, '', false);
              return;
            }

            journalRecords.push(rec);
            if (sortDir) {
              journalRecords = sortRecords(journalRecords, sortDir);
              showToast(sortDir === 'desc' ? 'Отсортировано по убыванию' : 'Отсортировано по возрастанию');
            }
            saveJournal(); closeModal(); render();
            if (ghToken && currentUser) { try { await ghSaveFile(currentUser, journalRecords); } catch(e) {} }
          });
        }
      };
    }

    const searchInput = $('#searchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        if (mode === 'test') {
          updateJournalListContainer();
        } else {
          render();
          const ni = $('#searchInput');
          if (ni) { ni.focus(); ni.setSelectionRange(searchQuery.length, searchQuery.length); }
        }
      });
    }
  }

  // ---------- Уведомление о новой версии ----------
  async function checkUpdatesOnStart() {
    const text = await ghGetUpdatesText();
    const seen = localStorage.getItem(UPDATES_SEEN_KEY);
    const sig = text.slice(0, 200);
    if (seen !== sig) {
      openModal(`
        <h3>Появились обновления!</h3>
        <div style="font-size:14px;line-height:1.5;margin-bottom:14px;">
          В приложении появились новые функции и исправления.<br><br>
          Также теперь можно отправлять <strong>сообщения о багах</strong> (иконка ℹ️ вверху).
        </div>
        <div class="modal-actions" style="flex-direction:column;">
          <button type="button" class="btn btn-accent" id="btnGoUpdates">Посмотреть обновления</button>
          <button type="button" class="btn btn-ghost" data-modal-cancel>Позже</button>
        </div>
      `, () => {});
      $('#btnGoUpdates').onclick = () => {
        localStorage.setItem(UPDATES_SEEN_KEY, sig);
        closeModal();
        openUpdatesModal();
      };
    }
  }

  // ---------- Старт ----------
  loadMain();
  loadJournal();
  applyModeUI();
  setupSwipes();
  render();
  setTimeout(checkUpdatesOnStart, 600);

})();
