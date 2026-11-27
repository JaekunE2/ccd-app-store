#!/usr/bin/env node
'use strict';
// For trying apps before they are published: write catalog.local.json (gitignored) that points the registry's
// entries at local app repositories.
//   node scripts/local-catalog.js <folder holding app repos> [out file] [--all]
// Every subfolder with app.json becomes an entry (repo = its file:// URL); metadata (tagline, category, featured)
// comes from docs/catalog.json when the id is registered there. Hub: Apps → App Store → Sources → add the file path.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const src = path.resolve(process.argv[2] || '.');
const outFile = path.resolve(process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : path.join(__dirname, '..', 'catalog.local.json'));
const reg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'catalog.json'), 'utf8'));
const apps = [];
for (const d of fs.readdirSync(src, { withFileTypes: true })) {
  if (!d.isDirectory()) continue;
  const dir = path.join(src, d.name);
  let m;
  try { m = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')); } catch { continue; }
  const r = reg.apps.find((a) => a.id === m.id);
  if (!r && !process.argv.includes('--all')) continue;   // only apps this registry lists (private ones stay out)
  apps.push({
    id: m.id, name: r.name || m.name, author: r.author || '', tagline: r.tagline || m.store?.tagline || '',
    description: r.description || m.description, category: r.category || m.store?.category || '', tags: r.tags || [],
    featured: Boolean(r.featured), added: r.added || '', repo: pathToFileURL(dir).href,
    requires: m.requires || r.requires || null,
  });
}
fs.writeFileSync(outFile, JSON.stringify({ registry: { ...reg.registry, name: `${reg.registry.name} (local)` }, apps }, null, 2) + '\n');
console.log(`${apps.length} apps → ${outFile}`);
