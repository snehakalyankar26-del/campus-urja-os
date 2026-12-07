/**
 * @fileoverview Production build script using esbuild.
 * Bundles and minifies JS & CSS with content-hashed filenames into dist/,
 * rewrites index.html & sw.js asset references, and copies static PWA files.
 */

import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
mkdirSync(path.join(DIST, 'src', 'assets'), { recursive: true });

const jsResult = await build({
  entryPoints: [path.join(ROOT, 'src', 'js', 'app.mjs')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['es2022'],
  write: false,
});

const cssResult = await build({
  entryPoints: [path.join(ROOT, 'src', 'css', 'styles.css')],
  bundle: true,
  minify: true,
  write: false,
});

const jsCode = jsResult.outputFiles[0].contents;
const cssCode = cssResult.outputFiles[0].contents;

const jsHash = createHash('sha256').update(jsCode).digest('hex').slice(0, 8);
const cssHash = createHash('sha256').update(cssCode).digest('hex').slice(0, 8);

const jsFile = `app.${jsHash}.min.js`;
const cssFile = `styles.${cssHash}.min.css`;

writeFileSync(path.join(DIST, jsFile), jsCode);
writeFileSync(path.join(DIST, cssFile), cssCode);

const rawHtml = readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace(
    './src/css/styles.css',
    `./${cssFile}" />\n    <link rel="modulepreload" href="./${jsFile}`
  )
  .replace('./src/js/app.mjs', `./${jsFile}`);
writeFileSync(path.join(DIST, 'index.html'), rawHtml);

const rawOffline = readFileSync(path.join(ROOT, 'offline.html'), 'utf8').replace(
  './src/css/styles.css',
  `./${cssFile}`
);
writeFileSync(path.join(DIST, 'offline.html'), rawOffline);

const distShellAssets = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  `./${cssFile}`,
  `./${jsFile}`,
  './src/assets/icon-192.svg',
  './src/assets/icon-512.svg',
];

const swSource = readFileSync(path.join(ROOT, 'sw.js'), 'utf8').replace(
  /const SHELL_ASSETS = \[[\s\S]*?\];/,
  `const SHELL_ASSETS = ${JSON.stringify(distShellAssets, null, 2)};`
);
writeFileSync(path.join(DIST, 'sw.js'), swSource);

cpSync(path.join(ROOT, 'manifest.webmanifest'), path.join(DIST, 'manifest.webmanifest'));
cpSync(path.join(ROOT, '_redirects'), path.join(DIST, '_redirects'));
cpSync(path.join(ROOT, 'src', 'assets'), path.join(DIST, 'src', 'assets'), { recursive: true });

process.stdout.write(`Built dist/ (${jsFile}, ${cssFile})\n`);
