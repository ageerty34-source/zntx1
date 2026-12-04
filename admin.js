(() => {
  'use strict';
  // Shared with the public site via api-config.js.
  const API_BASE = String(window.ZYNTORIX_API_BASE || '').replace(/\/+$/, '');
  const TOKEN_KEY = 'zyntorix.admin.session';
  const $ = (selector) => document.querySelector(selector);
  const loginView = $('#loginView');
  const dashboardView = $('#dashboardView');
  let content = { programs: [], posts: [], heroTitle: '', heroSubtitle: '' };
  let toastTimer;

  function toast(message) {
    const node = $('#toast'); node.textContent = message; node.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => node.classList.remove('show'), 3000);
  }
  function apiUrl(path) { return `${API_BASE.replace(/\/$/, '')}${path}`; }
  async function request(path, options = {}) {
    if (!API_BASE) throw new Error('عنوان API غير مضبوط. أضف العنوان في api-config.js ثم ارفع الملف مع الموقع ولوحة الإدارة.');
    const headers = new Headers(options.headers || {});
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    let response;
    try { response = await fetch(apiUrl(path), { ...options, headers }); }
    catch { throw new Error('تعذر الاتصال بالخادم. راجع عنوان API وCORS.'); }
    if (response.status === 401 || response.status === 403) {
      if (path !== '/api/auth/login') showLogin();
      throw new Error('انتهت الجلسة أو لا تملك صلاحية لهذا الإجراء.');
    }
    const text = await response.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { message: text }; }
    if (!response.ok) throw new Error(data.message || data.error || `خطأ من الخادم (${response.status})`);
    return data;
  }
  function normalize(data) {
    const value = data.content || data;
    return {
      heroTitle: value.heroTitle ?? value.hero?.title ?? '',
      heroSubtitle: value.heroSubtitle ?? value.hero?.subtitle ?? '',
      programs: Array.isArray(value.programs) ? value.programs : [],
      posts: Array.isArray(value.posts) ? value.posts : []
    };
  }
  function showLogin() {
    sessionStorage.removeItem(TOKEN_KEY);
    dashboardView.hidden = true; loginView.hidden = false; $('#logoutButton').hidden = true;
  }
  function showDashboard() {
    loginView.hidden = true; dashboardView.hidden = false; $('#logoutButton').hidden = false;
  }
  async function loadContent() {
    const data = await request('/api/content');
    content = normalize(data);
    $('#heroTitle').value = content.heroTitle;
    $('#heroSubtitle').value = content.heroSubtitle;
    renderLists();
  }
  function make(tag, className, text) {
    const node = document.createElement(tag); if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text ?? ''); return node;
  }
  function renderList(root, items, type) {
    root.replaceChildren();
    if (!items.length) { root.append(make('div', 'empty-list', 'لا يوجد محتوى حالياً.')); return; }
    items.forEach(item => {
      const row = make('div', 'managed-row'); const info = document.createElement('div');
      info.append(make('strong', '', item.name || item.title || 'بدون عنوان'));
      info.append(make('small', '', item.category || (type === 'program' ? 'برنامج' : 'منشور')));
      const button = make('button', 'delete-button', 'حذف'); button.type = 'button';
      button.addEventListener('click', async () => {
        if (!window.confirm(`حذف «${item.name || item.title || 'هذا المحتوى'}» نهائياً؟`)) return;
        try { await request(`/api/${type === 'program' ? 'programs' : 'posts'}/${encodeURIComponent(item.id)}`, { method: 'DELETE' }); await loadContent(); toast('تم الحذف بنجاح'); }
        catch (error) { toast(error.message); }
      });
      row.append(info, button); root.append(row);
    });
  }
  function renderLists() {
    renderList($('#programList'), content.programs, 'program');
    renderList($('#postList'), content.posts, 'post');
  }

  $('#loginForm').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      const result = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: $('#loginUsername').value.trim(), password: $('#loginPassword').value }) });
      const token = result.accessToken || result.access_token || result.token;
      if (!token) throw new Error('استجابة تسجيل الدخول لا تحتوي على accessToken.');
      sessionStorage.setItem(TOKEN_KEY, token); await loadContent(); showDashboard(); toast('تم تسجيل الدخول');
    } catch (error) { toast(error.message); }
  });
  $('#logoutButton').addEventListener('click', showLogin);
  $('#refreshButton').addEventListener('click', async () => { try { await loadContent(); toast('تم تحديث القائمة'); } catch (error) { toast(error.message); } });

  $('#heroForm').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await request('/api/content/home', { method: 'PATCH', body: JSON.stringify({ heroTitle: $('#heroTitle').value.trim(), heroSubtitle: $('#heroSubtitle').value.trim() }) });
      await loadContent(); toast('تم حفظ الصفحة الرئيسية');
    } catch (error) { toast(error.message); }
  });
  $('#programForm').addEventListener('submit', async event => {
    event.preventDefault(); const file = $('#programFile').files[0]; const url = $('#programUrl').value.trim();
    if (!file && !url) { toast('ارفع ملف البرنامج أو أدخل رابط تنزيل.'); return; }
    try {
      let body;
      if (file) {
        body = new FormData(); body.append('file', file); body.append('name', $('#programName').value.trim());
        body.append('description', $('#programDescription').value.trim()); body.append('category', $('#programCategory').value.trim() || 'برنامج');
      } else {
        body = JSON.stringify({ name: $('#programName').value.trim(), description: $('#programDescription').value.trim(), category: $('#programCategory').value.trim() || 'برنامج', url });
      }
      await request('/api/programs', { method: 'POST', body }); event.target.reset(); await loadContent(); toast('تمت إضافة البرنامج');
    } catch (error) { toast(error.message); }
  });
  $('#postForm').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await request('/api/posts', { method: 'POST', body: JSON.stringify({ title: $('#postTitle').value.trim(), body: $('#postBody').value.trim(), category: $('#postCategory').value.trim() || 'تحديث' }) });
      event.target.reset(); await loadContent(); toast('تم نشر المنشور');
    } catch (error) { toast(error.message); }
  });

  // On refresh, an existing session is checked against the protected API.
  if (sessionStorage.getItem(TOKEN_KEY)) {
    loadContent().then(showDashboard).catch(error => { showLogin(); toast(error.message); });
  }
})();
