#!/usr/bin/env node
/**
 * Rebuilds self-contained `ui/bar.html` from `src/bar-entry.mjs`.
 * Note: A prebuilt `ui/bar.html` is already committed to the repository,
 * so end users who clone the plugin do NOT need to run `npm install`.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmpOut = join(root, 'dist_tmp_bundle.js');
mkdirSync(join(root, 'ui'), { recursive: true });

execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/bar-entry.mjs'),
  '--bundle',
  '--minify',
  '--format=iife',
  `--outfile=${tmpOut}`,
]);

const js = readFileSync(tmpOut, 'utf-8').replace(/<\/script>/gi, '<\\/script>');
rmSync(tmpOut, { force: true });

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    overflow-x: hidden;
    background: transparent;
    color: var(--color-text-primary, #1f2328);
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif);
    font-size: 13px;
  }
  #file-list { display: flex; flex-direction: column; gap: 6px; padding: 4px 0; width: 100%; min-width: 0; }
  .file-row {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    width: 100%; min-width: 0; overflow: hidden;
    padding: 6px 10px; border-radius: 8px;
    background: var(--color-background-secondary, rgba(128, 128, 128, 0.07));
    border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.2));
  }
  .file-main {
    display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center;
    column-gap: 7px; row-gap: 1px; min-width: 0; max-width: 100%; flex: 1 1 0%; overflow: hidden;
    padding: 0; border: none; background: transparent; color: inherit;
    font: inherit; text-align: left; cursor: pointer;
  }
  .file-main:hover .fname { text-decoration: underline; color: var(--color-text-info, #2563eb); }
  .ico { grid-column: 1; grid-row: 1 / -1; font-size: 14px; line-height: 1; }
  .fname {
    grid-column: 2; display: block; min-width: 0; max-width: 100%;
    font-weight: 600; line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .fmeta {
    grid-column: 2; display: block; min-width: 0; max-width: 100%;
    font-size: 11.5px; line-height: 1.3; color: var(--color-text-secondary, #656d76);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
  @media (max-width: 380px) {
    .file-row { flex-wrap: wrap; gap: 6px 10px; }
    .file-main { flex: 1 1 100%; }
    .actions { width: 100%; justify-content: flex-end; }
  }
  .btn { padding: 4px 9px; border-radius: 6px; font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap; transition: opacity 0.15s; }
  .btn:hover { opacity: 0.88; }
  .btn:disabled { opacity: 0.65; cursor: default; }
  .btn-primary {
    background: var(--color-background-info, rgba(37, 99, 235, 0.14));
    color: var(--color-text-info, #1d4ed8);
    border: 1px solid var(--color-border-info, rgba(37, 99, 235, 0.32));
  }
  .btn-ghost {
    background: transparent;
    color: var(--color-text-secondary, #57606a);
    border: 1px solid var(--color-border-primary, rgba(128, 128, 128, 0.25));
  }
  .empty { font-size: 12px; color: var(--color-text-secondary, #656d76); padding: 4px 2px; }
</style>
</head>
<body>
  <div id="file-list"></div>
  <script>${js}</script>
</body>
</html>`;

writeFileSync(join(root, 'ui/bar.html'), html);
console.log('Rebuilt ui/bar.html:', html.length, 'bytes');
