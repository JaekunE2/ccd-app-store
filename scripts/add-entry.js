#!/usr/bin/env node
'use strict';
// Merge a validated entry (validate.js output) into docs/catalog.json: replaces the entry with the same id from the
// same repository, refuses an id that another repository already uses.
//   node scripts/add-entry.js entry.json
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'docs', 'catalog.json');
const entry = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
if (!entry.verified) { console.error('entry is not verified'); process.exit(1); }
const cat = JSON.parse(fs.readFileSync(file, 'utf8'));
const clash = cat.apps.find((a) => a.id === entry.id && a.repo.toLowerCase() !== entry.repo.toLowerCase());
if (clash) { console.error(`id ${entry.id} is already registered by ${clash.repo}`); process.exit(1); }
const old = cat.apps.find((a) => a.id === entry.id);
const merged = { ...(old || {}), ...entry, added: old?.added || entry.added, featured: old?.featured || false };
delete merged.draft;
cat.apps = [...cat.apps.filter((a) => a !== old), merged].sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync(file, JSON.stringify(cat, null, 2) + '\n');
console.log(`${old ? 'updated' : 'added'} ${entry.id} (${entry.repo} ${entry.ref})`);
