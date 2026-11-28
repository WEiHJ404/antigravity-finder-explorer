import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';

const app = new App({ name: 'FinderFileBar', version: '1.0.0' }, {});
let currentFiles = [];

function pathToFileUri(p) {
  return 'file://' + String(p).split('/').map((seg, i) => (i === 0 ? seg : encodeURIComponent(seg))).join('/');
}

function iconFor(f) {
  if (f.isDir) return '📁';
  const low = String(f.label || f.path || '').toLowerCase();
  if (low.endsWith('.pdf')) return '📕';
  if (low.endsWith('.docx') || low.endsWith('.doc')) return '📘';
  if (low.endsWith('.xlsx') || low.endsWith('.csv')) return '📊';
  if (low.endsWith('.png') || low.endsWith('.jpg') || low.endsWith('.svg')) return '🖼️';
  return '📄';
}

async function previewInTab(path) {
  try {
    await app.request(
      {
        method: 'com.google.antigravity/toggle-aux-pane',
        params: { tabType: 'fileView', uri: pathToFileUri(path) },
      },
      z.object({ isError: z.boolean().optional() }).passthrough()
    );
  } catch {
    await triggerServerAction(path, 'open');
  }
}

async function triggerServerAction(path, action, btnEl) {
  const orig = btnEl ? btnEl.textContent : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = action === 'reveal' ? '定位中…' : '打开中…';
  }
  try {
    const res = await app.callServerTool({
      name: 'file_action',
      arguments: { path, action },
    });
    const ok = !res?.isError;
    if (btnEl) {
      btnEl.textContent = ok ? (action === 'reveal' ? '✓ 已在 Finder 显示' : '✓ 已打开') : '⚠️ 未找到';
      setTimeout(() => {
        btnEl.disabled = false;
        btnEl.textContent = orig;
      }, 1600);
    }
  } catch {
    if (btnEl) {
      btnEl.textContent = '⚠️ 失败';
      setTimeout(() => {
        btnEl.disabled = false;
        btnEl.textContent = orig;
      }, 1600);
    }
  }
}

function renderList(files) {
  currentFiles = Array.isArray(files) ? files : [];
  const root = document.getElementById('file-list');
  root.innerHTML = '';
  if (!currentFiles.length) {
    root.innerHTML = '<div class="empty">Loading files…</div>';
    return;
  }
  for (const f of currentFiles) {
    const row = document.createElement('div');
    row.className = 'file-row';

    const left = document.createElement('button');
    left.type = 'button';
    left.className = 'file-main';
    left.title = `${f.path}\nClick: Preview in tab · Double-click: Reveal in Finder`;

    const ico = document.createElement('span');
    ico.className = 'ico';
    ico.textContent = iconFor(f);

    const name = document.createElement('span');
    name.className = 'fname';
    name.textContent = f.label || f.path.split('/').pop();

    left.append(ico, name);

    const metaTxt = [f.note, f.sizeStr].filter(Boolean).join(' · ');
    if (metaTxt) {
      const badge = document.createElement('span');
      badge.className = 'fmeta';
      badge.textContent = metaTxt;
      left.appendChild(badge);
    }

    let clickTimer = null;
    left.addEventListener('click', () => {
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => previewInTab(f.path), 200);
    });
    left.addEventListener('dblclick', () => {
      clearTimeout(clickTimer);
      triggerServerAction(f.path, 'reveal', btnReveal);
    });

    const actions = document.createElement('div');
    actions.className = 'actions';

    const btnReveal = document.createElement('button');
    btnReveal.type = 'button';
    btnReveal.className = 'btn btn-primary';
    btnReveal.textContent = '📍 在 Finder 中显示';
    btnReveal.title = f.path;
    btnReveal.addEventListener('click', () => triggerServerAction(f.path, 'reveal', btnReveal));

    const btnOpen = document.createElement('button');
    btnOpen.type = 'button';
    btnOpen.className = 'btn btn-ghost';
    btnOpen.textContent = '打开';
    btnOpen.title = 'Open in default application (Preview / Word / etc.)';
    btnOpen.addEventListener('click', () => triggerServerAction(f.path, 'open', btnOpen));

    actions.append(btnReveal, btnOpen);
    row.append(left, actions);
    root.appendChild(row);
  }
}

app.ontoolinput = ({ arguments: args }) => {
  if (Array.isArray(args?.files)) renderList(args.files);
};

app.ontoolresult = (result) => {
  if (Array.isArray(result?.structuredContent?.files)) {
    renderList(result.structuredContent.files);
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

(async () => {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
})();
