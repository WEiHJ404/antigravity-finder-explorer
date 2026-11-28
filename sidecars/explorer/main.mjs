/**
 * Finder Explorer sidecar backend for Google Antigravity 2.0.
 * Provides workspace directory listing and native OS file reveal / open / terminal launch,
 * strictly scoped to the active conversation's authorized workspace roots.
 */
import { execFile } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { platform } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp, Response } from 'sidecar_sdk';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = new SidecarApp();

const STATIC = {
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'application/javascript; charset=utf-8'],
};

function uriToPath(uri) {
  if (!uri || typeof uri !== 'string') return null;
  try {
    if (uri.startsWith('file://')) return fileURLToPath(uri);
    if (uri.startsWith('/')) return uri;
  } catch {
    return null;
  }
  return null;
}

const wsCache = new Map();
function getAllowedRoots(convId, clientUris) {
  const roots = new Set();
  if (Array.isArray(clientUris)) {
    for (const u of clientUris) {
      const p = uriToPath(u);
      if (p && existsSync(p)) roots.add(resolve(p));
    }
  }
  const cid = convId || app.config.conversationId || '';
  if (cid && !roots.size) {
    const cached = wsCache.get(cid);
    if (cached && Date.now() - cached.ts < 15000) {
      for (const r of cached.roots) roots.add(r);
    } else {
      try {
        const md = app.getConversationMetadata(cid);
        const uris = md?.response?.conversationMetadata?.metadata?.workspaceUris || [];
        const resolved = [];
        for (const u of uris) {
          const p = uriToPath(u);
          if (p && existsSync(p)) {
            const rp = resolve(p);
            roots.add(rp);
            resolved.push(rp);
          }
        }
        wsCache.set(cid, { ts: Date.now(), roots: resolved });
      } catch {
        // Ignore metadata lookup errors
      }
    }
  }
  return [...roots];
}

function isAllowedPath(targetPath, allowedRoots) {
  if (!targetPath || typeof targetPath !== 'string' || !allowedRoots.length) return false;
  const abs = resolve(targetPath);
  for (const root of allowedRoots) {
    const rootPrefix = root.endsWith(sep) ? root : root + sep;
    if (abs === root || abs.startsWith(rootPrefix)) return true;
    try {
      const realRoot = realpathSync(root);
      const realRootPrefix = realRoot.endsWith(sep) ? realRoot : realRoot + sep;
      const realTarget = realpathSync(abs);
      if (realTarget === realRoot || realTarget.startsWith(realRootPrefix)) return true;
    } catch {
      // ignore broken symlink
    }
  }
  return false;
}

function listDirEntries(dirPath, showHidden = false) {
  const names = readdirSync(dirPath);
  const items = [];
  for (const name of names) {
    if (name === '.DS_Store') continue;
    if (!showHidden && name.startsWith('.')) continue;
    const full = join(dirPath, name);
    try {
      const lst = lstatSync(full);
      let isDir = lst.isDirectory();
      const isSymlink = lst.isSymbolicLink();
      let size = lst.size;
      let mtime = lst.mtimeMs;
      if (isSymlink) {
        try {
          const st = statSync(full);
          isDir = st.isDirectory();
          size = st.size;
          mtime = st.mtimeMs;
        } catch {
          // broken symlink
        }
      }
      items.push({ name, path: full, isDir, isSymlink, size, mtime });
    } catch {
      // skip unreadable entry
    }
  }
  items.sort((a, b) => {
    const aPin = a.name.startsWith('00_') ? 0 : 1;
    const bPin = b.name.startsWith('00_') ? 0 : 1;
    if (aPin !== bPin) return aPin - bPin;
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
  });
  return items;
}

function runOsAction(kind, targetPath) {
  const os = platform();
  return new Promise((res) => {
    if (os === 'darwin') {
      if (kind === 'reveal') {
        execFile('/usr/bin/open', ['-R', targetPath], { timeout: 5000 }, (err) => res(!err));
      } else if (kind === 'open') {
        execFile('/usr/bin/open', [targetPath], { timeout: 5000 }, (err) => res(!err));
      } else if (kind === 'terminal') {
        const dir = statSync(targetPath).isDirectory() ? targetPath : dirname(targetPath);
        execFile('/usr/bin/open', ['-a', 'Terminal', dir], { timeout: 5000 }, (err) => res(!err));
      } else {
        res(false);
      }
    } else if (os === 'win32') {
      if (kind === 'reveal') {
        execFile('explorer.exe', [`/select,${targetPath}`], { timeout: 5000 }, () => res(true));
      } else if (kind === 'open') {
        execFile('explorer.exe', [targetPath], { timeout: 5000 }, () => res(true));
      } else {
        res(false);
      }
    } else {
      const openPath = kind === 'reveal' && !statSync(targetPath).isDirectory()
        ? dirname(targetPath)
        : targetPath;
      execFile('xdg-open', [openPath], { timeout: 5000 }, (err) => res(!err));
    }
  });
}

app.page('/', () => readFileSync(join(__dirname, 'index.html'), 'utf-8'));

for (const [route, [file, type]] of Object.entries(STATIC)) {
  app.api(route, () => new Response(readFileSync(join(__dirname, file), 'utf-8'), { contentType: type }), 'GET');
}

app.api('/api/roots', (data) => {
  const uris = data?.workspaceUris ? String(data.workspaceUris).split('|').filter(Boolean) : [];
  const roots = getAllowedRoots(data?.conversationId, uris);
  return { roots: roots.map((r) => ({ name: basename(r), path: r })) };
}, 'GET');

app.api('/api/list', (data) => {
  const uris = Array.isArray(data?.workspaceUris) ? data.workspaceUris : [];
  const roots = getAllowedRoots(data?.conversationId, uris);
  const dir = typeof data?.dir === 'string' && data.dir ? resolve(data.dir) : roots[0];
  if (!dir || !isAllowedPath(dir, roots) || !existsSync(dir)) {
    return { error: 'Directory not accessible', entries: [] };
  }
  return { dir, entries: listDirEntries(dir, Boolean(data?.showHidden)) };
}, 'POST');

app.api('/api/action', async (data) => {
  const uris = Array.isArray(data?.workspaceUris) ? data.workspaceUris : [];
  const roots = getAllowedRoots(data?.conversationId, uris);
  const target = typeof data?.path === 'string' ? resolve(data.path) : '';
  const kind = String(data?.action || 'reveal');
  if (!target || !isAllowedPath(target, roots) || !existsSync(target)) {
    return { ok: false, error: 'Invalid or out-of-workspace path' };
  }
  let finalTarget = target;
  if (kind === 'reveal') {
    try {
      if (!lstatSync(target).isSymbolicLink()) {
        finalTarget = realpathSync(target);
      }
    } catch {
      finalTarget = target;
    }
  }
  const ok = await runOsAction(kind, finalTarget);
  return { ok, target: finalTarget };
}, 'POST');

app.run();
