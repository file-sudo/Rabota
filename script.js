/* =========================================================
   МИНИ-ПРИЛОЖЕНИЕ: КАТЕГОРИИ → ОБЪЕКТЫ → ЗАДАЧИ
   + Тестовая среда (Категория → Записи: номер, дата, комментарий)
   + Переключение сред долгим нажатием на пустое место
   + Подсказка при первом запуске
   ========================================================= */

(function () {
  'use strict';

  const STORAGE_MAIN = 'mini_todo_app_v1';
  const STORAGE_TEST = 'mini_todo_app_test_v1';
  const HINT_SHOWN_KEY = 'mini_todo_hint_shown';
  const MODE_KEY = 'mini_todo_mode';

  let mode = localStorage.getItem(MODE_KEY) === 'test' ? 'test' : 'main';

  let state = {
    categories: [],
    completed: []
  };

  let nav = { view: 'categories', catId: null, objId: null };
  let searchQuery = '';

  // ---------- Утилиты ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function esc(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayStr() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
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

  // ---------- Хранилище ----------
  function storageKey() {
    return mode === 'test' ? STORAGE_TEST : STORAGE_MAIN;
  }

  function load() {
    try {
      const raw = localStorage.getItem(storageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.categories)) {
          state.categories = parsed.categories;
          state.completed = Array.isArray(parsed.completed) ? parsed.completed : [];
          return;
        }
      }
    } catch (e) {
      console.warn('Ошибка загрузки:', e);
    }
    state = { categories: [], completed: [] };
  }

  function save() {
    try {
      localStorage.setItem(storageKey(), JSON.stringify(state));
    } catch (e) {
      alert('Не удалось сохранить данные: ' + e.message);
    }
  }

  // ---------- Среда ----------
  function applyModeUI() {
    document.body.classList.toggle('test-mode', mode === 'test');
  }

  function switchMode(newMode) {
    if (newMode === mode) return;
    save();
    mode = newMode;
    localStorage.setItem(MODE_KEY, mode);
    load();
    applyModeUI();
    goCategories();
  }

  function openModeMenu() {
    openModal(`
      <div class="hint-modal">
        <h3>Выбор среды</h3>
        <form>
          <div class="field">
            <label>Среда</label>
            <select name="mode">
              <option value="main" ${mode === 'main' ? 'selected' : ''}>Основная среда</option>
              <option value="test" ${mode === 'test' ? 'selected' : ''}>Тестовая среда</option>
            </select>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
            <button type="submit" class="btn btn-accent" data-modal-submit>Переключить</button>
          </div>
        </form>
      </div>
    `, (data) => {
      const newMode = data.mode === 'test' ? 'test' : 'main';
      closeModal();
      switchMode(newMode);
    });
  }

  // ---------- Подсказка при первом запуске ----------
  function showHintIfNeeded() {
    if (localStorage.getItem(HINT_SHOWN_KEY)) return;
    localStorage.setItem(HINT_SHOWN_KEY, '1');
    openModal(`
      <div class="hint-modal">
        <h3>Добро пожаловать!</h3>
        <div class="hint-text">
          Чтобы переключить среду (основная / тестовая), <strong>долго нажмите на пустое место</strong> на экране (около 0,6 сек).
          <br><br>
          В тестовой среде сверху появится <strong>красная полоска</strong>, и данные там хранятся отдельно.
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-accent" data-modal-cancel>Понятно</button>
        </div>
      </div>
    `, () => {});
  }

  // ---------- Навигация ----------
  function goCategories() {
    nav = { view: 'categories', catId: null, objId: null };
    searchQuery = '';
    render();
  }
  function goObjects(catId) {
    const cat = state.categories.find(c => c.id === catId);
    if (!cat) { goCategories(); return; }
    nav = { view: 'objects', catId, objId: null };
    searchQuery = '';
    render();
  }
  function goTasks(catId, objId) {
    const cat = state.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    if (!obj) { goObjects(catId); return; }
    nav = { view: 'tasks', catId, objId };
    searchQuery = '';
    render();
  }
  function goCompleted() {
    nav = { view: 'completed', catId: null, objId: null };
    searchQuery = '';
    render();
  }

  // ---------- Модальные окна ----------
  let modalSubmitHandler = null;

  function openModal(html, onSubmit) {
    const backdrop = $('#modalBackdrop');
    const content = $('#modalContent');
    content.innerHTML = html;
    backdrop.style.display = 'flex';
    modalSubmitHandler = onSubmit;
    const firstInput = content.querySelector('input, textarea, select');
    if (firstInput) setTimeout(() => firstInput.focus(), 50);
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
    if (cancelBtn) {
      e.preventDefault();
      closeModal();
      return;
    }
    const submitBtn = e.target.closest('[data-modal-submit]');
    if (submitBtn) {
      e.preventDefault();
      const form = submitBtn.closest('form') || $('#modalContent form');
      if (form && modalSubmitHandler) {
        const formData = new FormData(form);
        const obj = {};
        for (const [k, v] of formData.entries()) obj[k] = v;
        modalSubmitHandler(obj);
      }
    }
  });

  // ---------- CRUD: Категории ----------
  function addCategory() {
    openModal(`
      <h3>Новая категория</h3>
      <form>
        <div class="field">
          <label>Название</label>
          <input type="text" name="name" required placeholder="Например: Дом" autocomplete="off">
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Добавить</button>
        </div>
      </form>
    `, (data) => {
      const name = (data.name || '').trim();
      if (!name) return;
      state.categories.push({ id: uid(), name, objects: [] });
      save(); closeModal(); render();
    });
  }

  function editCategory(catId) {
    const cat = state.categories.find(c => c.id === catId);
    if (!cat) return;
    openModal(`
      <h3>Редактировать категорию</h3>
      <form>
        <div class="field">
          <label>Название</label>
          <input type="text" name="name" required value="${esc(cat.name)}" autocomplete="off">
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Сохранить</button>
        </div>
      </form>
    `, (data) => {
      const name = (data.name || '').trim();
      if (!name) return;
      cat.name = name; save(); closeModal(); render();
    });
  }

  function deleteCategory(catId) {
    const cat = state.categories.find(c => c.id === catId);
    if (!cat) return;
    if (!confirm(`Удалить категорию «${cat.name}»?`)) return;
    state.categories = state.categories.filter(c => c.id !== catId);
    save(); render();
  }

  // ---------- CRUD: Объекты ----------
  function addObject(catId) {
    openModal(`
      <h3>Новый объект</h3>
      <form>
        <div class="field">
          <label>Название</label>
          <input type="text" name="name" required placeholder="Например: Кухня" autocomplete="off">
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Добавить</button>
        </div>
      </form>
    `, (data) => {
      const name = (data.name || '').trim();
      if (!name) return;
      const cat = state.categories.find(c => c.id === catId);
      if (!cat) return;
      cat.objects.push({ id: uid(), name, tasks: [] });
      save(); closeModal(); render();
    });
  }

  function editObject(catId, objId) {
    const cat = state.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    if (!obj) return;
    openModal(`
      <h3>Редактировать объект</h3>
      <form>
        <div class="field">
          <label>Название</label>
          <input type="text" name="name" required value="${esc(obj.name)}" autocomplete="off">
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Сохранить</button>
        </div>
      </form>
    `, (data) => {
      const name = (data.name || '').trim();
      if (!name) return;
      obj.name = name; save(); closeModal(); render();
    });
  }

  function deleteObject(catId, objId) {
    const cat = state.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    if (!obj) return;
    if (!confirm(`Удалить объект «${obj.name}»?`)) return;
    cat.objects = cat.objects.filter(o => o.id !== objId);
    save(); render();
  }

  // ---------- CRUD: Задачи ----------
  function addTask(catId, objId) {
    const cat = state.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    if (!obj) return;
    openModal(`
      <h3>Новая задача</h3>
      <form>
        <div class="field">
          <label>Название</label>
          <input type="text" name="name" required placeholder="Что нужно сделать?" autocomplete="off">
        </div>
        <div class="field">
          <label>Дата</label>
          <input type="date" name="date" value="${formatDateForInput(todayStr())}">
        </div>
        <div class="field">
          <label>Заметка</label>
          <textarea name="note" placeholder="Дополнительно..."></textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Добавить</button>
        </div>
      </form>
    `, (data) => {
      const name = (data.name || '').trim();
      if (!name) return;
      obj.tasks.push({
        id: uid(), name,
        date: formatDateFromInput(data.date) || '',
        note: (data.note || '').trim(),
        done: false
      });
      save(); closeModal(); render();
    });
  }

  function editTask(catId, objId, taskId) {
    const cat = state.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    const task = obj && obj.tasks.find(t => t.id === taskId);
    if (!task) return;
    openModal(`
      <h3>Редактировать задачу</h3>
      <form>
        <div class="field">
          <label>Название</label>
          <input type="text" name="name" required value="${esc(task.name)}" autocomplete="off">
        </div>
        <div class="field">
          <label>Дата</label>
          <input type="date" name="date" value="${formatDateForInput(task.date)}">
        </div>
        <div class="field">
          <label>Заметка</label>
          <textarea name="note">${esc(task.note)}</textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Сохранить</button>
        </div>
      </form>
    `, (data) => {
      const name = (data.name || '').trim();
      if (!name) return;
      task.name = name;
      task.date = formatDateFromInput(data.date) || '';
      task.note = (data.note || '').trim();
      save(); closeModal(); render();
    });
  }

  function deleteTask(catId, objId, taskId) {
    const cat = state.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    if (!obj) return;
    obj.tasks = obj.tasks.filter(t => t.id !== taskId);
    save(); render();
  }

  // ---------- Выполненные ----------
  function toggleTaskDone(catId, objId, taskId) {
    const cat = state.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    const task = obj && obj.tasks.find(t => t.id === taskId);
    if (!task) return;
    if (!task.done) {
      obj.tasks = obj.tasks.filter(t => t.id !== taskId);
      state.completed.unshift({
        id: task.id, name: task.name, date: task.date, note: task.note,
        catId: cat.id, catName: cat.name, objId: obj.id, objName: obj.name,
        completedAt: todayStr()
      });
    }
    save(); render();
  }

  function restoreCompleted(completedId) {
    const idx = state.completed.findIndex(c => c.id === completedId);
    if (idx === -1) return;
    const c = state.completed[idx];
    const cat = state.categories.find(x => x.id === c.catId);
    const obj = cat && cat.objects.find(o => o.id === c.objId);
    if (cat && obj) {
      obj.tasks.push({ id: c.id, name: c.name, date: c.date, note: c.note, done: false });
    }
    state.completed.splice(idx, 1);
    save(); render();
  }

  function deleteCompleted(completedId) {
    state.completed = state.completed.filter(c => c.id !== completedId);
    save(); render();
  }

  // ---------- Экспорт / Импорт ----------
  function exportData() {
    const dataStr = JSON.stringify(state, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `todo-${mode}-backup-${todayStr().replace(/\./g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function importData() {
    openModal(`
      <h3>Импорт данных</h3>
      <form>
        <div class="field">
          <label>Выберите файл JSON</label>
          <input type="file" name="file" accept="application/json,.json" required>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Загрузить</button>
        </div>
      </form>
    `, (data) => {
      const file = data.file;
      if (!file || !file.name) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const parsed = JSON.parse(e.target.result);
          if (!parsed || !Array.isArray(parsed.categories)) {
            alert('Некорректный файл: нет поля categories');
            return;
          }
          state.categories = parsed.categories;
          state.completed = Array.isArray(parsed.completed) ? parsed.completed : [];
          save(); closeModal(); goCategories();
        } catch (err) {
          alert('Ошибка чтения файла: ' + err.message);
        }
      };
      reader.readAsText(file);
    });
  }

  // ---------- Печать ----------
  function printHtml(title, innerHtml) {
    const printArea = $('#printArea');
    printArea.innerHTML = `<div class="wrap"><div class="print-title">${esc(title)}</div>${innerHtml}</div>`;
    window.print();
    setTimeout(() => { printArea.innerHTML = ''; }, 500);
  }

  function printCategory(catId) {
    const cat = state.categories.find(c => c.id === catId);
    if (!cat) return;
    let html = '';
    if (mode === 'test') {
      if (!cat.records || cat.records.length === 0) {
        html += `<div class="empty">Нет записей</div>`;
      } else {
        html += `<div class="card">`;
        cat.records.forEach(r => {
          html += `<div class="record"><div class="body">
            <div class="num">${esc(r.number)}</div>
            <div class="rec-date"><span class="mono">${esc(r.date)}</span></div>
            ${r.note ? `<div class="rec-note">${esc(r.note)}</div>` : ''}
          </div></div>`;
        });
        html += `</div>`;
      }
    } else {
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
    }
    printHtml(`Категория: ${cat.name}`, html);
  }

  function printObject(catId, objId) {
    if (mode === 'test') return;
    const cat = state.categories.find(c => c.id === catId);
    const obj = cat && cat.objects.find(o => o.id === objId);
    if (!obj) return;
    let html = `<div class="card"><h3>${esc(obj.name)}</h3>`;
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

  function printCompleted() {
    if (mode === 'test') return;
    let html = '';
    if (state.completed.length === 0) html += `<div class="empty">Нет выполненных задач</div>`;
    else state.completed.forEach(c => {
      html += `<div class="card"><div class="task"><div class="body">
        <div class="name">${esc(c.name)}</div>
        <div class="note">${esc(c.catName)} → ${esc(c.objName)}${c.date ? ` · <span class="mono">${esc(c.date)}</span>` : ''}${c.note ? ` · ${esc(c.note)}` : ''}</div>
      </div></div></div>`;
    });
    printHtml('Выполненные задачи', html);
  }

  // ---------- Рендер ----------
  function render() {
    const app = $('#app');
    if (nav.view === 'categories') renderCategories(app);
    else if (nav.view === 'objects') renderObjects(app);
    else if (nav.view === 'tasks') renderTasks(app);
    else if (nav.view === 'completed') renderCompleted(app);
    bindEvents();
  }

  function renderCategories(app) {
    const filtered = state.categories.filter(c => matchesSearch(c.name));
    let html = `
      <div class="topbar">
        <div class="title">${mode === 'test' ? 'Тестовые категории' : 'Мои категории'}</div>
        <button class="btn btn-ghost" id="btnExport" title="Экспорт">⇩</button>
        <button class="btn btn-ghost" id="btnImport" title="Импорт">⇧</button>
        ${mode === 'test' ? '' : `<button class="btn btn-ghost" id="btnCompleted" title="Выполненные">✓</button>`}
      </div>
      <div class="search-wrap">
        <input type="search" id="searchInput" placeholder="Поиск категорий..." value="${esc(searchQuery)}">
      </div>
    `;
    if (filtered.length === 0) {
      html += `<div class="empty">${searchQuery ? 'Ничего не найдено' : 'Нет категорий. Нажмите +, чтобы добавить.'}</div>`;
    } else {
      filtered.forEach(cat => {
        let sub;
        if (mode === 'test') {
          sub = `${(cat.records || []).length} записей`;
        } else {
          const objCount = cat.objects.length;
          const taskCount = cat.objects.reduce((s, o) => s + o.tasks.length, 0);
          sub = `${objCount} объектов · ${taskCount} задач`;
        }
        html += `
          <div class="card item-card" data-cat-open="${cat.id}">
            <div class="item-body">
              <div class="item-title">${esc(cat.name)}</div>
              <div class="item-sub">${sub}</div>
            </div>
            <div class="actions">
              <button class="btn btn-icon btn-ghost" data-cat-edit="${cat.id}" title="Редактировать">✎</button>
              <button class="btn btn-icon btn-ghost" data-cat-delete="${cat.id}" title="Удалить">🗑</button>
            </div>
          </div>`;
      });
    }
    html += `<button class="fab" id="fabAdd" title="Добавить категорию">+</button>`;
    app.innerHTML = html;
  }

  function renderObjects(app) {
    if (mode === 'test') { renderTestCategory(app); return; }
    const cat = state.categories.find(c => c.id === nav.catId);
    if (!cat) { goCategories(); return; }
    const filtered = cat.objects.filter(o => matchesSearch(o.name));
    let html = `
      <div class="topbar">
        <button class="btn btn-icon btn-ghost" id="btnBack">←</button>
        <div class="title">${esc(cat.name)}</div>
        <button class="btn btn-ghost" id="btnPrintCat">Печать</button>
      </div>
      <div class="search-wrap">
        <input type="search" id="searchInput" placeholder="Поиск объектов..." value="${esc(searchQuery)}">
      </div>
    `;
    if (filtered.length === 0) {
      html += `<div class="empty">${searchQuery ? 'Ничего не найдено' : 'Нет объектов. Нажмите +, чтобы добавить.'}</div>`;
    } else {
      filtered.forEach(obj => {
        html += `
          <div class="card item-card" data-obj-open="${obj.id}">
            <div class="item-body">
              <div class="item-title">${esc(obj.name)}</div>
              <div class="item-sub">${obj.tasks.length} задач</div>
            </div>
            <div class="actions">
              <button class="btn btn-icon btn-ghost" data-obj-edit="${obj.id}" title="Редактировать">✎</button>
              <button class="btn btn-icon btn-ghost" data-obj-delete="${obj.id}" title="Удалить">🗑</button>
            </div>
          </div>`;
      });
    }
    html += `<button class="fab" id="fabAdd" title="Добавить объект">+</button>`;
    app.innerHTML = html;
  }

  function renderTestCategory(app) {
    const cat = state.categories.find(c => c.id === nav.catId);
    if (!cat) { goCategories(); return; }
    if (!cat.records) cat.records = [];
    const filtered = cat.records.filter(r =>
      matchesSearch(r.number) || matchesSearch(r.note) || matchesSearch(r.date)
    );
    let html = `
      <div class="topbar">
        <button class="btn btn-icon btn-ghost" id="btnBack">←</button>
        <div class="title">${esc(cat.name)}</div>
        <button class="btn btn-ghost" id="btnPrintCat">Печать</button>
      </div>
      <div class="search-wrap">
        <input type="search" id="searchInput" placeholder="Поиск записей..." value="${esc(searchQuery)}">
      </div>
    `;
    if (filtered.length === 0) {
      html += `<div class="empty">${searchQuery ? 'Ничего не найдено' : 'Нет записей. Нажмите +, чтобы добавить.'}</div>`;
    } else {
      html += `<div class="card">`;
      filtered.forEach(r => {
        html += `
          <div class="record">
            <div class="body">
              <div class="num">${esc(r.number)}</div>
              <div class="rec-date"><span class="mono">${esc(r.date)}</span></div>
              ${r.note ? `<div class="rec-note">${esc(r.note)}</div>` : ''}
            </div>
            <div class="task-actions">
              <button class="btn btn-icon btn-ghost" data-rec-edit="${r.id}" title="Редактировать">✎</button>
              <button class="btn btn-icon btn-ghost" data-rec-delete="${r.id}" title="Удалить">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;
    }
    html += `<button class="fab" id="fabAdd" title="Добавить запись">+</button>`;
    app.innerHTML = html;
  }

  function renderTasks(app) {
    if (mode === 'test') return;
    const cat = state.categories.find(c => c.id === nav.catId);
    const obj = cat && cat.objects.find(o => o.id === nav.objId);
    if (!obj) { goObjects(nav.catId); return; }
    const filtered = obj.tasks.filter(t =>
      matchesSearch(t.name) || matchesSearch(t.note) || matchesSearch(t.date)
    );
    let html = `
      <div class="topbar">
        <button class="btn btn-icon btn-ghost" id="btnBack">←</button>
        <div class="title">${esc(obj.name)}</div>
        <button class="btn btn-ghost" id="btnPrintObj">Печать</button>
      </div>
      <div class="search-wrap">
        <input type="search" id="searchInput" placeholder="Поиск задач..." value="${esc(searchQuery)}">
      </div>
    `;
    if (filtered.length === 0) {
      html += `<div class="empty">${searchQuery ? 'Ничего не найдено' : 'Нет задач. Нажмите +, чтобы добавить.'}</div>`;
    } else {
      html += `<div class="card">`;
      filtered.forEach(t => {
        html += `
          <div class="task ${t.done ? 'done' : ''}">
            <span class="check" data-task-toggle="${t.id}">${t.done ? '✓' : ''}</span>
            <div class="body">
              <div class="name">${esc(t.name)}</div>
              ${(t.date || t.note) ? `<div class="note">${t.date ? `<span class="mono">${esc(t.date)}</span>` : ''}${t.date && t.note ? ' · ' : ''}${t.note ? esc(t.note) : ''}</div>` : ''}
            </div>
            <div class="task-actions">
              <button class="btn btn-icon btn-ghost" data-task-edit="${t.id}" title="Редактировать">✎</button>
              <button class="btn btn-icon btn-ghost" data-task-delete="${t.id}" title="Удалить">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;
    }
    html += `<button class="fab" id="fabAdd" title="Добавить задачу">+</button>`;
    app.innerHTML = html;
  }

  function renderCompleted(app) {
    const filtered = state.completed.filter(c =>
      matchesSearch(c.name) || matchesSearch(c.note) || matchesSearch(c.catName) || matchesSearch(c.objName)
    );
    let html = `
      <div class="topbar">
        <button class="btn btn-icon btn-ghost" id="btnBack">←</button>
        <div class="title">Выполненные</div>
        <button class="btn btn-ghost" id="btnPrintCompleted">Печать</button>
      </div>
      <div class="search-wrap">
        <input type="search" id="searchInput" placeholder="Поиск выполненных..." value="${esc(searchQuery)}">
      </div>
    `;
    if (filtered.length === 0) {
      html += `<div class="empty">${searchQuery ? 'Ничего не найдено' : 'Нет выполненных задач'}</div>`;
    } else {
      html += `<div class="card">`;
      filtered.forEach(c => {
        html += `
          <div class="task done">
            <span class="check done">✓</span>
            <div class="body">
              <div class="name">${esc(c.name)}</div>
              <div class="note">${esc(c.catName)} → ${esc(c.objName)}${c.date ? ` · <span class="mono">${esc(c.date)}</span>` : ''}${c.note ? ` · ${esc(c.note)}` : ''}</div>
            </div>
            <div class="task-actions">
              <button class="btn btn-icon btn-ghost" data-completed-restore="${c.id}" title="Вернуть в работу">↺</button>
              <button class="btn btn-icon btn-ghost" data-completed-delete="${c.id}" title="Удалить">🗑</button>
            </div>
          </div>`;
      });
      html += `</div>`;
    }
    app.innerHTML = html;
  }

  function matchesSearch(text) {
    if (!searchQuery) return true;
    return String(text || '').toLowerCase().includes(searchQuery.toLowerCase());
  }

  // ---------- CRUD: Записи тестовой среды ----------
  function addRecord(catId) {
    const cat = state.categories.find(c => c.id === catId);
    if (!cat) return;
    if (!cat.records) cat.records = [];
    openModal(`
      <h3>Новая запись</h3>
      <form>
        <div class="field">
          <label>Номер</label>
          <input type="text" name="number" required placeholder="Например: 101" autocomplete="off">
        </div>
        <div class="field">
          <label>Дата</label>
          <input type="date" name="date" value="${formatDateForInput(todayStr())}">
        </div>
        <div class="field">
          <label>Комментарий</label>
          <textarea name="note" placeholder="Комментарий..."></textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Добавить</button>
        </div>
      </form>
    `, (data) => {
      const number = (data.number || '').trim();
      if (!number) return;
      cat.records.push({
        id: uid(),
        number,
        date: formatDateFromInput(data.date) || '',
        note: (data.note || '').trim()
      });
      save(); closeModal(); render();
    });
  }

  function editRecord(catId, recId) {
    const cat = state.categories.find(c => c.id === catId);
    const rec = cat && cat.records && cat.records.find(r => r.id === recId);
    if (!rec) return;
    openModal(`
      <h3>Редактировать запись</h3>
      <form>
        <div class="field">
          <label>Номер</label>
          <input type="text" name="number" required value="${esc(rec.number)}" autocomplete="off">
        </div>
        <div class="field">
          <label>Дата</label>
          <input type="date" name="date" value="${formatDateForInput(rec.date)}">
        </div>
        <div class="field">
          <label>Комментарий</label>
          <textarea name="note">${esc(rec.note)}</textarea>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-modal-cancel>Отмена</button>
          <button type="submit" class="btn btn-accent" data-modal-submit>Сохранить</button>
        </div>
      </form>
    `, (data) => {
      const number = (data.number || '').trim();
      if (!number) return;
      rec.number = number;
      rec.date = formatDateFromInput(data.date) || '';
      rec.note = (data.note || '').trim();
      save(); closeModal(); render();
    });
  }

  function deleteRecord(catId, recId) {
    const cat = state.categories.find(c => c.id === catId);
    if (!cat || !cat.records) return;
    cat.records = cat.records.filter(r => r.id !== recId);
    save(); render();
  }

  // ---------- Обработчики ----------
  function bindEvents() {
    const searchInput = $('#searchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        render();
        const newInput = $('#searchInput');
        if (newInput) {
          newInput.focus();
          newInput.setSelectionRange(searchQuery.length, searchQuery.length);
        }
      });
    }

    const btnBack = $('#btnBack');
    if (btnBack) {
      btnBack.addEventListener('click', () => {
        if (nav.view === 'objects' || nav.view === 'tasks' || nav.view === 'completed') {
          if (nav.view === 'tasks') goObjects(nav.catId);
          else goCategories();
        }
      });
    }

    const btnExport = $('#btnExport');
    if (btnExport) btnExport.addEventListener('click', exportData);
    const btnImport = $('#btnImport');
    if (btnImport) btnImport.addEventListener('click', importData);
    const btnCompleted = $('#btnCompleted');
    if (btnCompleted) btnCompleted.addEventListener('click', goCompleted);

    const btnPrintCat = $('#btnPrintCat');
    if (btnPrintCat) btnPrintCat.addEventListener('click', () => printCategory(nav.catId));
    const btnPrintObj = $('#btnPrintObj');
    if (btnPrintObj) btnPrintObj.addEventListener('click', () => printObject(nav.catId, nav.objId));
    const btnPrintCompleted = $('#btnPrintCompleted');
    if (btnPrintCompleted) btnPrintCompleted.addEventListener('click', printCompleted);

    const fabAdd = $('#fabAdd');
    if (fabAdd) {
      fabAdd.addEventListener('click', () => {
        if (nav.view === 'categories') addCategory();
        else if (nav.view === 'objects') {
          if (mode === 'test') addRecord(nav.catId);
          else addObject(nav.catId);
        }
        else if (nav.view === 'tasks') addTask(nav.catId, nav.objId);
      });
    }

    $('#app').onclick = (e) => {
      const target = e.target;

      const catOpen = target.closest('[data-cat-open]');
      if (catOpen && !target.closest('button')) {
        goObjects(catOpen.dataset.catOpen);
        return;
      }
      const catEdit = target.closest('[data-cat-edit]');
      if (catEdit) { e.stopPropagation(); editCategory(catEdit.dataset.catEdit); return; }
      const catDelete = target.closest('[data-cat-delete]');
      if (catDelete) { e.stopPropagation(); deleteCategory(catDelete.dataset.catDelete); return; }

      const objOpen = target.closest('[data-obj-open]');
      if (objOpen && !target.closest('button')) { goTasks(nav.catId, objOpen.dataset.objOpen); return; }
      const objEdit = target.closest('[data-obj-edit]');
      if (objEdit) { e.stopPropagation(); editObject(nav.catId, objEdit.dataset.objEdit); return; }
      const objDelete = target.closest('[data-obj-delete]');
      if (objDelete) { e.stopPropagation(); deleteObject(nav.catId, objDelete.dataset.objDelete); return; }

      const taskToggle = target.closest('[data-task-toggle]');
      if (taskToggle) { toggleTaskDone(nav.catId, nav.objId, taskToggle.dataset.taskToggle); return; }
      const taskEdit = target.closest('[data-task-edit]');
      if (taskEdit) { editTask(nav.catId, nav.objId, taskEdit.dataset.taskEdit); return; }
      const taskDelete = target.closest('[data-task-delete]');
      if (taskDelete) { deleteTask(nav.catId, nav.objId, taskDelete.dataset.taskDelete); return; }

      const recEdit = target.closest('[data-rec-edit]');
      if (recEdit) { editRecord(nav.catId, recEdit.dataset.recEdit); return; }
      const recDelete = target.closest('[data-rec-delete]');
      if (recDelete) { deleteRecord(nav.catId, recDelete.dataset.recDelete); return; }

      const compRestore = target.closest('[data-completed-restore]');
      if (compRestore) { restoreCompleted(compRestore.dataset.completedRestore); return; }
      const compDelete = target.closest('[data-completed-delete]');
      if (compDelete) { deleteCompleted(compDelete.dataset.completedDelete); return; }
    };
  }

  // ---------- Долгое нажатие ----------
  function setupLongPress() {
    let pressTimer = null;
    let startX = 0, startY = 0;
    const MOVE_TOLERANCE = 10;
    const DELAY = 600;

    function clearTimer() {
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    }

    function isInteractive(target) {
      return target.closest('button, a, input, textarea, select, .modal, .modal-backdrop, [role="button"], .task, .record, .item-card');
    }

    document.addEventListener('pointerdown', (e) => {
      if (isInteractive(e.target)) return;
      startX = e.clientX;
      startY = e.clientY;
      clearTimer();
      pressTimer = setTimeout(() => {
        pressTimer = null;
        openModeMenu();
      }, DELAY);
    });

    document.addEventListener('pointermove', (e) => {
      if (!pressTimer) return;
      if (Math.abs(e.clientX - startX) > MOVE_TOLERANCE || Math.abs(e.clientY - startY) > MOVE_TOLERANCE) {
        clearTimer();
      }
    });

    document.addEventListener('pointerup', clearTimer);
    document.addEventListener('pointercancel', clearTimer);
    document.addEventListener('pointerleave', clearTimer);
  }

  // ---------- Старт ----------
  load();
  applyModeUI();
  setupLongPress();
  render();
  setTimeout(showHintIfNeeded, 500);

})();
