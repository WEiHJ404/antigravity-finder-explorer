#!/usr/bin/env node
/**
 * Zero-dependency Stdio MCP Server for Finder Explorer Inline App (SEP-1865).
 * Supports macOS Finder (`open -R`), Windows Explorer (`explorer /select,`), and Linux (`xdg-open`).
 */
import { execFile } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const UI_HTML_PATH = join(__dirname, '..', 'ui', 'bar.html');
const APP_URI = 'ui://finder-explorer/bar.html';
const HOME_DIR = resolve(homedir());
const HOME_PREFIX = HOME_DIR.endsWith(sep) ? HOME_DIR : HOME_DIR + sep;

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function enrichFiles(rawFiles) {
  if (!Array.isArray(rawFiles)) return [];
  return rawFiles
    .filter((f) => f && typeof f.path === 'string' && f.path.trim())
    .map((f) => {
      const p = resolve(f.path.trim());
      let exists = false;
      let isDir = false;
      let sizeStr = '';
      try {
        if (existsSync(p)) {
          exists = true;
          const st = statSync(p);
          isDir = st.isDirectory();
          if (!isDir) sizeStr = formatBytes(st.size);
        }
      } catch {
        exists = false;
      }
      return {
        path: p,
        label: typeof f.label === 'string' && f.label.trim() ? f.label.trim() : basename(p),
        note: typeof f.note === 'string' ? f.note.trim() : '',
        exists,
        isDir,
        sizeStr,
      };
    });
}

function execHostFileAction(targetPath, action) {
  const os = platform();
  return new Promise((res) => {
    if (os === 'darwin') {
      const args = action === 'reveal' ? ['-R', targetPath] : [targetPath];
      execFile('/usr/bin/open', args, { timeout: 5000 }, (err) => res(!err));
    } else if (os === 'win32') {
      const args = action === 'reveal' ? [`/select,${targetPath}`] : [targetPath];
      execFile('explorer.exe', args, { timeout: 5000 }, () => res(true));
    } else {
      const openTarget = action === 'reveal' && !statSync(targetPath).isDirectory()
        ? dirname(targetPath)
        : targetPath;
      execFile('xdg-open', [openTarget], { timeout: 5000 }, (err) => res(!err));
    }
  });
}

const TOOLS = [
  {
    name: 'present_files',
    title: 'File Links with Reveal in Finder',
    description:
      'Render a compact inline file list in the conversation where every file has a one-click "Reveal in Finder (在 Finder 中显示)" button and preview/open actions right next to it.',
    inputSchema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          description: 'Files or folders to display with inline Reveal in Finder buttons.',
          items: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'Absolute path to the file or directory.' },
              label: { type: 'string', description: 'Optional display name (defaults to basename).' },
              note: { type: 'string', description: 'Optional brief tag, e.g. "21 pages · EN PDF".' },
            },
            required: ['path'],
          },
        },
      },
      required: ['files'],
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
        visibility: ['model', 'app'],
      },
    },
  },
  {
    name: 'file_action',
    title: 'Reveal or Open Local File',
    description: 'Reveal a user file in Finder / Explorer or open it in the default application.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        action: { type: 'string', enum: ['reveal', 'open'] },
      },
      required: ['path'],
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

async function handleRequest(req) {
  const { id, method, params } = req;
  if (id === undefined || id === null) return;

  try {
    if (method === 'initialize') {
      return send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2025-03-26',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'finder-explorer-mcp', version: '1.0.0' },
        },
      });
    }

    if (method === 'ping') {
      return send({ jsonrpc: '2.0', id, result: {} });
    }

    if (method === 'tools/list') {
      return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    }

    if (method === 'resources/list') {
      return send({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: APP_URI,
              name: 'Inline Finder Action Bar',
              mimeType: 'text/html;profile=mcp-app',
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      });
    }

    if (method === 'resources/templates/list') {
      return send({ jsonrpc: '2.0', id, result: { resourceTemplates: [] } });
    }

    if (method === 'resources/read') {
      if (params?.uri !== APP_URI) {
        return send({
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown resource URI: ${params?.uri}` },
        });
      }
      const html = readFileSync(UI_HTML_PATH, 'utf-8');
      return send({
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri: APP_URI,
              mimeType: 'text/html;profile=mcp-app',
              text: html,
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      });
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const args = params?.arguments || {};

      if (toolName === 'present_files') {
        const items = enrichFiles(args.files);
        return send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: `Presented ${items.length} file(s) with inline "Reveal in Finder" buttons.`,
              },
            ],
            structuredContent: { files: items },
          },
        });
      }

      if (toolName === 'file_action') {
        const rawPath = typeof args.path === 'string' ? resolve(args.path) : '';
        const action = args.action === 'open' ? 'open' : 'reveal';
        if (!rawPath || (rawPath !== HOME_DIR && !rawPath.startsWith(HOME_PREFIX)) || !existsSync(rawPath)) {
          return send({
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: 'File not found or outside user home directory.' }],
              structuredContent: { ok: false, error: 'File not found or restricted' },
              isError: true,
            },
          });
        }
        let target = rawPath;
        if (action === 'reveal') {
          try {
            if (!lstatSync(rawPath).isSymbolicLink()) {
              target = realpathSync(rawPath);
            }
          } catch {
            target = rawPath;
          }
        }
        const ok = await execHostFileAction(target, action);
        return send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: ok ? `${action}: ${target}` : `Failed to ${action}` }],
            structuredContent: { ok, path: target },
          },
        });
      }

      return send({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      });
    }

    return send({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    return send({
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: String(err?.message || err) },
    });
  }
}

const rl = createInterface({ input: process.stdin, terminal: false });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    handleRequest(JSON.parse(trimmed));
  } catch {
    // Ignore malformed JSON lines
  }
});
