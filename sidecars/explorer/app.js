(() => {
  const $ = (id) => document.getElementById(id);
  const f = window.sidecar?.fetch ? window.sidecar.fetch.bind(window.sidecar) : fetch;
  const convId = () => window.sidecar?.conversationId || new URLSearchParams(window.location.search).get('conversationId') || '';

  const state = {
    workspaceUris: [],
    roots: [],
    expanded: new Set(),
    childrenCache: new Map(), // dirPath -> entries[]
    selectedPath: '',
    ctxTarget: null,
    showHidden: false,
    filter: '',
  };

  function pathToFileUri(p) {
    return 'file://' + p.split('/').map((seg, i) => (i === 0 ? seg : encodeURIComponent(seg))).join('/');
  }

  function iconFor(entry) {
    if (entry.isDir) return entry.name.startsWith('00_') ? '⭐' : '📁';
    const low = entry.name.toLowerCase();
    if (low.endsWith('.pdf')) return '📕';
    if (low.endsWith('.docx') || low.endsWith('.doc')) return '📘';
    if (low.endsWith('.xlsx') || low.endsWith('.csv')) return '📊';
    if (low.endsWith('.png') || low.endsWith('.jpg') || low.endsWith('.svg')) return '🖼️';
    if (low.endsWith('.py') || low.endsWith('.tex') || low.endsWith('.sh')) return '📄';
    if (low.endsWith('.app')) return '🚀';
    return '📄';
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('status-toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  async function apiPost(url, body) {
    const res = await f(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId: convId(),
        workspaceUris: state.workspaceUris,
        ...body,
      }),
    });
    return res.json();
  }

  async function loadDir(dirPath, force = false) {
    if (!force && state.childrenCache.has(dirPath)) {
      return state.childrenCache.get(dirPath);
    }
    const data = await apiPost('/api/list', { dir: dirPath, showHidden: state.showHidden });
    const entries = Array.isArray(data?.entries) ? data.entries : [];
    state.childrenCache.set(dirPath, entries);
    return entries;
  }

  async function initRoots() {
    if (window.sidecar?.getWorkspaceUris) {
      try {
        state.workspaceUris = await window.sidecar.getWorkspaceUris();
      } catch {
        state.workspaceUris = [];
      }
    }
    const qs = new URLSearchParams({
      conversationId: convId(),
      workspaceUris: state.workspaceUris.join('|'),
    });
    const res = await f(`/api/roots?${qs.toString()}`);
    const data = await res.json();
    state.roots = Array.isArray(data?.roots) ? data.roots : [];
    for (const r of state.roots) {
      state.expanded.add(r.path);
      const topEntries = await loadDir(r.path, true);
      // Auto-expand pinned 00_最新投稿包* folder on first load for immediate convenience!
      for (const e of topEntries) {
        if (e.isDir && e.name.startsWith('00_') && !e.name.endsWith('.app')) {
          state.expanded.add(e.path);
          await loadDir(e.path, true);
        }
      }
    }
    renderTree();
  }

  async function doAction(act, entry) {
    if (!entry) return;
    if (act === 'preview') {
      if (entry.isDir) {
        await toggleFolder(entry.path);
      } else if (window.sidecar?.ui?.toggleAuxPane) {
        window.sidecar.ui.toggleAuxPane({ tabType: 'fileView', uri: pathToFileUri(entry.path) });
      }
      return;
    }
    if (act === 'copy') {
      try {
        await navigator.clipboard.writeText(entry.path);
        showToast(`✓ 已复制路径：${entry.name}`);
      } catch {
        showToast(entry.path);
      }
      return;
    }
    const resp = await apiPost('/api/action', { action: act, path: entry.path });
    if (resp?.ok) {
      if (act === 'reveal') showToast(`📍 已在 Finder 高亮显示：${entry.name}`);
      else if (act === 'open') showToast(`🚀 已用系统默认应用打开：${entry.name}`);
      else if (act === 'terminal') showToast(`💻 已在终端打开目录`);
    } else {
      showToast(`⚠️ 操作未成功：${resp?.error || 'unknown'}`);
    }
  }

  async function toggleFolder(dirPath) {
    if (state.expanded.has(dirPath)) {
      state.expanded.delete(dirPath);
      renderTree();
    } else {
      state.expanded.add(dirPath);
      await loadDir(dirPath);
      renderTree();
    }
  }

  function matchesFilter(entry) {
    if (!state.filter) return true;
    const q = state.filter.toLowerCase();
    if (entry.name.toLowerCase().includes(q)) return true;
    if (entry.isDir && state.childrenCache.has(entry.path)) {
      return state.childrenCache.get(entry.path).some((c) => matchesFilter(c));
    }
    return false;
  }

  function renderNodes(container, entries, depth) {
    for (const entry of entries) {
      if (!matchesFilter(entry)) continue;
      const isOpen = entry.isDir && (state.expanded.has(entry.path) || Boolean(state.filter));
      const row = document.createElement('div');
      row.className = 'tree-row' + (state.selectedPath === entry.path ? ' selected' : '');
      row.style.paddingLeft = `${8 + depth * 15}px`;
      row.title = `${entry.path}\n• 右键：打开菜单 (Reveal in Finder)\n• 双击：直接在 Finder 中定位`;

      const caret = document.createElement('span');
      caret.className = 'caret';
      caret.textContent = entry.isDir && !entry.name.endsWith('.app') ? (isOpen ? '▾' : '▸') : '';

      const ico = document.createElement('span');
      ico.className = 'ico';
      ico.textContent = iconFor(entry);

      const lbl = document.createElement('span');
      lbl.className = 'lbl' + (entry.name.startsWith('00_') ? ' pinned' : '');
      lbl.textContent = entry.name;

      const quickBtn = document.createElement('button');
      quickBtn.type = 'button';
      quickBtn.className = 'reveal-pill';
      quickBtn.textContent = 'Finder';
      quickBtn.title = 'Reveal in Finder (在访达中显示)';
      quickBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        doAction('reveal', entry);
      });

      row.append(caret, ico, lbl, quickBtn);

      let clickTimer = null;
      row.addEventListener('click', (ev) => {
        ev.stopPropagation();
        hideMenu();
        state.selectedPath = entry.path;
        if (entry.isDir && !entry.name.endsWith('.app')) {
          toggleFolder(entry.path);
        } else {
          // Delay single-click slightly so double-click cleanly triggers Reveal in Finder
          clearTimeout(clickTimer);
          clickTimer = setTimeout(() => {
            doAction('preview', entry);
          }, 210);
        }
        renderTree();
      });

      row.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        clearTimeout(clickTimer);
        doAction('reveal', entry);
      });

      row.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        state.selectedPath = entry.path;
        state.ctxTarget = entry;
        renderTree();
        openMenuAt(ev.clientX, ev.clientY);
      });

      container.appendChild(row);

      if (isOpen && state.childrenCache.has(entry.path)) {
        renderNodes(container, state.childrenCache.get(entry.path), depth + 1);
      }
    }
  }

  function renderTree() {
    const rootEl = $('tree-root');
    rootEl.innerHTML = '';
    if (!state.roots.length) {
      rootEl.innerHTML = '<div class="empty-msg">未检测到已打开的工作区目录</div>';
      return;
    }
    for (const r of state.roots) {
      const rootEntry = { name: r.name, path: r.path, isDir: true };
      renderNodes(rootEl, [rootEntry], 0);
    }
  }

  function openMenuAt(x, y) {
    const menu = $('ctx-menu');
    menu.classList.remove('hidden');
    const mw = menu.offsetWidth || 235;
    const mh = menu.offsetHeight || 175;
    const left = Math.min(x, window.innerWidth - mw - 6);
    const top = Math.min(y, window.innerHeight - mh - 6);
    menu.style.left = `${Math.max(4, left)}px`;
    menu.style.top = `${Math.max(4, top)}px`;
  }

  function hideMenu() {
    $('ctx-menu').classList.add('hidden');
  }

  document.addEventListener('click', hideMenu);
  window.addEventListener('blur', hideMenu);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideMenu();
  });

  $('ctx-menu').addEventListener('click', (ev) => {
    const btn = ev.target.closest('.ctx-item');
    if (!btn) return;
    ev.stopPropagation();
    const act = btn.getAttribute('data-act');
    const target = state.ctxTarget;
    hideMenu();
    doAction(act, target);
  });

  $('filter-input').addEventListener('input', (ev) => {
    state.filter = ev.target.value.trim();
    renderTree();
  });

  $('btn-hidden').addEventListener('click', async () => {
    state.showHidden = !state.showHidden;
    $('btn-hidden').classList.toggle('active', state.showHidden);
    state.childrenCache.clear();
    for (const dir of state.expanded) {
      await loadDir(dir, true);
    }
    renderTree();
  });

  $('btn-refresh').addEventListener('click', async () => {
    state.childrenCache.clear();
    for (const dir of state.expanded) {
      await loadDir(dir, true);
    }
    renderTree();
    showToast('✓ 目录树已刷新');
  });

  if (window.sidecar?.onWorkspaceChange) {
    window.sidecar.onWorkspaceChange(async (uris) => {
      state.workspaceUris = uris || [];
      state.childrenCache.clear();
      await initRoots();
    });
  }

  initRoots();
})();
