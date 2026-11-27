#!/usr/bin/env node
'use strict';
// Check an app repository for the registry and print the catalog entry it would get.
//
//   node scripts/validate.js <https://github.com/owner/repo | owner/repo | local folder> [--category C] [--tagline T]
//
// GitHub: reads app.json at the latest release tag, requires one installable ZIP asset (the release's <id>.zip,
// or the only ZIP) with a SHA-256 digest, downloads it and checks the digest and that app.json is at its top.
// Local folder: checks app.json and the files it names (for trying a repo before publishing).
// Exit 0 = valid (entry JSON on stdout), 1 = invalid (problems on stderr). No dependencies (Node 20+).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ID_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;
const KEY_RE = /^[A-Z][A-Z0-9_]{1,63}$/;
const CATEGORIES = ['연구·자동화', '3D·디지털트윈', '연동·서버', '생산성·관리'];
const PRIVATE = [
  [/[A-Za-z]:[\\/]+U[s]ers[\\/]|\/home\/[a-z]/i, 'a user home path'],
  [/\b(?:ghp|gho|github_pat)_[A-Za-z0-9_]{20,}|\bsk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}/, 'something that looks like a token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
];

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : ''; };
const target = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const problems = [];
const bad = (m) => problems.push(m);
const H = { 'User-Agent': 'agent-cli-hub-registry', Accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };

function checkManifest(m, has, pluginManifest) {
  if (!m || typeof m !== 'object') return bad('app.json is missing or not JSON');
  if (!ID_RE.test(m.id || '')) bad('app.json id: 2-48 of a-z 0-9 - _');
  if (!m.name) bad('app.json name is empty');
  if (!m.description) bad('app.json description is empty');
  if (m.type && !['report', 'url', 'command'].includes(m.type)) bad('app.json type: report | url | command');
  if (m.cwd) bad('app.json must not set cwd (the hub decides where the app lives)');
  if (!m.requires || !m.requires.ccd) bad('app.json requires.ccd is missing: every app is an add-on for the CCD hub (e.g. ">=1.0.0")');
  if (m.env && Object.keys(m.env).length) bad('app.json env is ignored by the store; use "settings" for values the user fills in');
  for (const a of m.actions || []) if (!a.cmd && !a.prompt) bad(`action ${a.id || '?'} has no cmd or prompt`);
  const seen = new Set();
  for (const s of m.settings || []) {
    if (!KEY_RE.test(s.key || '') || seen.has(s.key)) bad(`setting key ${s.key}: UPPER_CASE, unique`);
    seen.add(s.key);
  }
  if (m.hubPlugin && !has(`${m.hubPlugin}/plugin.json`)) bad(`hubPlugin ${m.hubPlugin}/plugin.json not found`);
  if (m.hubPlugin && pluginManifest && pluginManifest.apiVersion === undefined) bad('the hub plugin must declare apiVersion (Plugin API v1)');
  if (m.store?.icon && !has(m.store.icon)) bad(`store.icon ${m.store.icon} not found`);
  for (const s of m.store?.screenshots || []) if (!has(s)) bad(`screenshot ${s} not found`);
  const text = JSON.stringify(m);
  for (const [re, what] of PRIVATE) if (re.test(text)) bad(`app.json contains ${what}`);
}

async function get(url, json = true) {
  const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return json ? r.json() : Buffer.from(await r.arrayBuffer());
}

(async () => {
  if (!target) { console.error('usage: validate.js <repo URL | owner/repo | folder>'); process.exit(2); }
  let manifest = null, entry = {};
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    const dir = path.resolve(target);
    try { manifest = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8').replace(/^﻿/, '')); } catch {}
    let pm = null;
    try { pm = manifest?.hubPlugin ? JSON.parse(fs.readFileSync(path.join(dir, manifest.hubPlugin, 'plugin.json'), 'utf8')) : null; } catch {}
    checkManifest(manifest, (f) => fs.existsSync(path.join(dir, f)), pm);
    entry = { repo: dir };
  } else {
    const repo = String(target).replace(/^https:\/\/github\.com\//i, '').replace(/\.git$|\/$/g, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { console.error(`not a GitHub repository: ${target}`); process.exit(1); }
    let rel;
    try { rel = await get(`https://api.github.com/repos/${repo}/releases/latest`); } catch (e) { bad(`no latest release (${e.message})`); }
    const raw = (f) => `https://raw.githubusercontent.com/${repo}/${rel?.tag_name || 'HEAD'}/${f}`;
    try { manifest = JSON.parse((await get(raw('app.json'), false)).toString('utf8').replace(/^﻿/, '')); } catch (e) { bad(`app.json: ${e.message}`); }
    const tree = new Set();
    try {
      const t = await get(`https://api.github.com/repos/${repo}/git/trees/${rel?.tag_name || 'HEAD'}?recursive=1`);
      for (const x of t.tree || []) tree.add(x.path);
    } catch {}
    let pm = null;
    if (manifest?.hubPlugin) { try { pm = JSON.parse((await get(raw(`${manifest.hubPlugin}/plugin.json`), false)).toString('utf8')); } catch {} }
    checkManifest(manifest, (f) => tree.has(f), pm);
    const zips = (rel?.assets || []).filter((a) => /\.zip$/i.test(a.name));
    const asset = zips.find((a) => a.name === `${manifest?.id}.zip`) || (zips.length === 1 ? zips[0] : null);
    if (rel && !asset) bad(`the release needs ${manifest?.id || '<id>'}.zip (found: ${zips.map((a) => a.name).join(', ') || 'no ZIP'})`);
    let sha = '';
    if (asset) {
      if (!/^sha256:[a-f\d]{64}$/.test(asset.digest || '')) bad('GitHub reports no SHA-256 digest for the ZIP');
      else {
        const zip = await get(asset.browser_download_url, false).catch((e) => { bad(`download: ${e.message}`); return null; });
        if (zip) {
          sha = crypto.createHash('sha256').update(zip).digest('hex');
          if ('sha256:' + sha !== asset.digest) bad('the ZIP does not match its SHA-256');
          if (zip.length > 50 * 1024 * 1024) bad('the ZIP is larger than 50 MB');
          if (manifest?.id && !zip.includes(Buffer.from(`${manifest.id}/app.json`)) && !zip.includes(Buffer.from('app.json'))) bad('app.json is not in the ZIP');
        }
      }
    }
    entry = {
      repo: `https://github.com/${repo}`, asset: asset?.name || '', ref: rel?.tag_name || '', sha256: sha,
      icon: manifest?.store?.icon ? raw(manifest.store.icon) : '',
      screenshots: (manifest?.store?.screenshots || []).slice(0, 6).map(raw),
      updated: rel?.published_at || '', author: repo.split('/')[0],
    };
  }
  const category = flag('category') || manifest?.store?.category || '';
  if (category && !CATEGORIES.includes(category)) bad(`category must be one of: ${CATEGORIES.join(', ')}`);
  const out = {
    id: manifest?.id, name: manifest?.name, tagline: flag('tagline') || manifest?.store?.tagline || '',
    description: manifest?.description || '', category, tags: [category].filter(Boolean),
    requires: manifest?.requires || null,
    ...entry, verified: problems.length === 0, added: new Date().toISOString().slice(0, 10),
  };
  if (problems.length) { console.error(problems.map((p) => `- ${p}`).join('\n')); console.log(JSON.stringify(out, null, 2)); process.exit(1); }
  console.log(JSON.stringify(out, null, 2));
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
