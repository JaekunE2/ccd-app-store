// CCD App Store site: browse docs/catalog.json (featured banner, category rows, search), app pages (screenshots with a
// lightbox), "register your app" (checks the repo in the browser, then opens a prefilled GitHub issue; the registry's
// Action validates again and opens the pull request), install instructions. Motion: transform / opacity, View
// Transitions between a card and its app page when available; prefers-reduced-motion turns it off.
'use strict';
(() => {
  const EN = {
    '둘러보기': 'Browse', '앱 등록': 'Register', '설치 방법': 'How to install', '검색': 'Search apps, authors, tags', '전체': 'All',
    '추천': 'Featured', '자세히 보기': 'Details', '새로 등록된 앱': 'New', '많이 설치된 앱': 'Most installed', '검증됨': 'Verified',
    '출시 준비 중': 'Not released yet', '허브에서 설치': 'Install from your hub', '저장소': 'Repository', '버전': 'Version',
    '카테고리': 'Category', '스크린샷': 'Screenshots', '업데이트': 'Updated', '앱이 없습니다': 'No apps match', '앱': 'apps',
    '연구·자동화': 'Research & automation', '3D·디지털트윈': '3D & digital twins', '연동·서버': 'Integrations & servers', '생산성·관리': 'Productivity',
    '이전': 'Previous', '다음': 'Next', '닫기': 'Close', '불러오지 못했습니다': 'Could not load the catalog',
  };
  let lang = (() => { try { return localStorage.getItem('lang'); } catch { return null; } })() || (navigator.language.startsWith('ko') ? 'ko' : 'en');
  const t = (k) => (lang === 'en' ? EN[k] || k : k);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (s, el = document) => el.querySelector(s);
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hue = (s) => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.codePointAt(0)) % 360; return h; };
  const SVG = {
    search: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    l: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
    r: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
    empty: '<svg viewBox="0 0 140 110" aria-hidden="true"><rect x="22" y="30" width="96" height="64" rx="14" fill="currentColor" opacity=".12"/><circle cx="64" cy="60" r="18" fill="none" stroke="currentColor" stroke-width="6" opacity=".6"/><path d="m78 74 16 16" stroke="currentColor" stroke-width="7" stroke-linecap="round" opacity=".6"/></svg>',
  };
  let cat = { registry: {}, apps: [] }, q = '', chip = '', heroOff = null, loaded = false;

  const icon = (a, cls = '', attrs = '') => (a.icon ? `<span class="icon ${cls}" ${attrs}><img src="${esc(a.icon)}" alt="" loading="lazy" decoding="async"></span>`
    : `<span class="icon ph ${cls}" style="--h:${hue(a.name)}" aria-hidden="true" ${attrs}>${esc((a.name || '?')[0])}</span>`);
  const card = (a, i = 0) => `<a class="card" href="#/app/${encodeURIComponent(a.id)}" data-id="${esc(a.id)}" style="--i:${i}">${icon(a)}<span class="t"><strong>${esc(a.name)}</strong>
    <span class="tag">${esc(a.tagline || a.description)}</span><span class="meta">${esc([a.author, t(a.category)].filter(Boolean).join(' · '))}
    ${a.verified ? ` <span class="badge ok">${t('검증됨')}</span>` : a.draft ? ` <span class="badge warn">${t('출시 준비 중')}</span>` : ''}</span></span></a>`;
  const row = (title, list, h) => (list.length ? `<section class="row" ${h !== undefined ? `style="--h:${h}"` : ''}><div class="row-head">${h !== undefined ? '<span class="cdot"></span>' : ''}<h3>${esc(title)}</h3><span class="muted">${list.length}</span></div>
    <div class="rail"><button class="arrow prev" aria-label="${t('이전')}" tabindex="-1">${SVG.l}</button><div class="scroller stagger" role="list">${list.map((a, i) => `<div role="listitem" style="--i:${Math.min(i, 8)}">${card(a)}</div>`).join('')}</div><button class="arrow next" aria-label="${t('다음')}" tabindex="-1">${SVG.r}</button></div></section>` : '');
  const skeleton = () => `<div class="skel hero"></div>${[0, 1].map(() => `<div class="row"><div class="skel line" style="width:160px;height:16px;margin-bottom:14px"></div><div class="grid">${[0, 1, 2, 3].map(() => '<div class="skel-card"><div class="skel ic"></div><div style="flex:1"><div class="skel line" style="width:60%"></div><div class="skel line" style="width:90%"></div><div class="skel line" style="width:40%"></div></div></div>').join('')}</div></div>`).join('')}`;

  function settle(root) {
    for (const img of root.querySelectorAll('.icon img, .shot img, .art img')) {
      const ok = () => img.classList.add('ok');
      if (img.complete && img.naturalWidth) ok(); else { img.addEventListener('load', ok, { once: true }); img.addEventListener('error', () => { img.closest('.icon')?.classList.add('ph'); ok(); }, { once: true }); }
    }
    for (const rail of root.querySelectorAll('.rail')) {
      const sc = rail.querySelector('.scroller, .shots'), p = rail.querySelector('.prev'), n = rail.querySelector('.next');
      if (!sc || !p) continue;
      let raf = 0;
      const up = () => { raf = 0; p.disabled = sc.scrollLeft < 4; n.disabled = sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 4; };
      sc.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(up); }, { passive: true });
      p.onclick = () => sc.scrollBy({ left: -sc.clientWidth * 0.9, behavior: reduce() ? 'auto' : 'smooth' });
      n.onclick = () => sc.scrollBy({ left: sc.clientWidth * 0.9, behavior: reduce() ? 'auto' : 'smooth' });
      up();
    }
  }

  function home(main) {
    const ql = q.toLowerCase();
    const cats = [...new Set(cat.apps.map((a) => a.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    main.innerHTML = `<div class="search">${SVG.search}<input type="search" id="q" value="${esc(q)}" placeholder="${t('검색')}" aria-label="${t('검색')}" autocomplete="off"></div>
      <div class="chips" role="group" aria-label="${t('카테고리')}"><button class="chip" data-c="" aria-pressed="${!chip}">${t('전체')}</button>${cats.map((c) => `<button class="chip" data-c="${esc(c)}" aria-pressed="${chip === c}">${esc(t(c))}</button>`).join('')}</div>
      <div id="body"></div>`;
    const body = $('#body', main);
    const paint = () => {
      if (heroOff) { heroOff(); heroOff = null; }
      const qq = q.toLowerCase();
      const hits = cat.apps.filter((a) => (!chip || a.category === chip) && (!qq || [a.name, a.tagline, a.description, a.author, ...(a.tags || [])].join(' ').toLowerCase().includes(qq)));
      if (q || chip) {
        body.innerHTML = `${chip && !q ? `<div class="cat-banner" data-h style="--h:${hue(chip)}"><span class="kicker">${t('카테고리')}</span><h2>${esc(t(chip))}</h2><span class="muted">${hits.length} ${t('앱')}</span></div>` : ''}
          ${hits.length ? `<div class="grid stagger">${hits.map((a, i) => card(a, Math.min(i, 10))).join('')}</div>` : `<div class="empty">${SVG.empty}<p>${t('앱이 없습니다')}</p></div>`}`;
      } else {
        const featured = cat.apps.filter((a) => a.featured).slice(0, 5);
        body.innerHTML = `${featured.length ? `<section class="hero" aria-roledescription="carousel" aria-label="${t('추천')}">${featured.map((a, i) => `<article class="slide${i ? '' : ' on'}" data-h style="--h:${hue(a.category || a.name)}" ${i ? 'aria-hidden="true"' : ''}>
            ${a.screenshots?.[0] ? `<div class="art"><img src="${esc(a.screenshots[0])}" alt="" decoding="async" ${i ? 'loading="lazy"' : ''}></div>` : ''}
            <div class="txt">${icon(a, 'lg')}<div><span class="kicker">${t('추천')}</span><h2>${esc(a.name)}</h2><p>${esc(a.tagline)}</p>
            <a class="btn primary" href="#/app/${encodeURIComponent(a.id)}" data-id="${esc(a.id)}" ${i ? 'tabindex="-1"' : ''}>${t('자세히 보기')}</a></div></div></article>`).join('')}
            ${featured.length > 1 ? `<div class="dots">${featured.map((a, i) => `<button class="dot${i ? '' : ' on'}" data-s="${i}" aria-label="${esc(a.name)}" aria-current="${!i}"><span></span></button>`).join('')}</div>` : ''}</section>` : ''}
          ${row(t('새로 등록된 앱'), [...cat.apps].sort((a, b) => String(b.added).localeCompare(String(a.added))).slice(0, 12))}
          ${row(t('많이 설치된 앱'), cat.apps.filter((a) => Number.isInteger(a.installs)).sort((a, b) => b.installs - a.installs))}
          ${cats.map((c) => row(t(c), cat.apps.filter((a) => a.category === c), hue(c))).join('')}`;
        heroOff = hero(body);
      }
      settle(body);
    };
    paint();
    const qi = $('#q', main);
    let tm = null;
    qi.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { q = qi.value; paint(); }, 120); };
    main.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => { chip = b.dataset.c; main.querySelectorAll('[data-c]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); paint(); }; });
    void ql;
  }
  function hero(root) {
    const h = root.querySelector('.hero');
    if (!h) return null;
    const slides = [...h.querySelectorAll('.slide')], dots = [...h.querySelectorAll('.dot')];
    if (slides.length < 2) return null;
    let i = 0;
    const show = (n) => {
      const k = (n + slides.length) % slides.length;
      if (k === i) return;
      const old = slides[i];
      old.classList.remove('on'); old.classList.add('off'); old.setAttribute('aria-hidden', 'true'); setTimeout(() => old.classList.remove('off'), 650);
      i = k; slides[i].classList.add('on'); slides[i].removeAttribute('aria-hidden');
      slides.forEach((s, j) => s.querySelectorAll('a').forEach((a) => (j === i ? a.removeAttribute('tabindex') : a.setAttribute('tabindex', '-1'))));
      dots.forEach((d, j) => { d.classList.toggle('on', j === i); d.setAttribute('aria-current', String(j === i)); });
    };
    const end = (e) => { if (e.animationName === 'progress') show(i + 1); };
    h.addEventListener('animationend', end);
    dots.forEach((d) => { d.onclick = () => show(+d.dataset.s); });
    let x0 = null;
    h.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') x0 = e.clientX; });
    h.addEventListener('pointerup', (e) => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) show(i + (dx < 0 ? 1 : -1)); });
    return () => h.removeEventListener('animationend', end);
  }

  function lightbox(list, start, thumbs) {
    let i = start;
    const w = document.createElement('div');
    w.className = 'lightbox'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
    w.innerHTML = `<img alt=""><button class="x" aria-label="${t('닫기')}">×</button>${list.length > 1 ? `<button class="p" aria-label="${t('이전')}">‹</button><button class="n" aria-label="${t('다음')}">›</button>` : ''}`;
    const img = $('img', w), back = document.activeElement;
    const flip = (from, rev) => {
      if (reduce() || !from) return null;
      const a = from.getBoundingClientRect(), b = img.getBoundingClientRect();
      if (!b.width) return null;
      return img.animate([{ transform: `translate(${a.left - b.left + (a.width - b.width) / 2}px, ${a.top - b.top + (a.height - b.height) / 2}px) scale(${a.width / b.width})`, opacity: .6 }, { transform: 'none', opacity: 1 }],
        { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)', direction: rev ? 'reverse' : 'normal', fill: 'both' });
    };
    const show = (n) => { i = (n + list.length) % list.length; img.src = list[i]; };
    const close = async () => { document.removeEventListener('keydown', key, true); w.classList.add('out'); const a = flip(thumbs[i], true); if (a) await a.finished.catch(() => {}); else await new Promise((r) => setTimeout(r, 140)); w.remove(); back?.focus?.(); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'ArrowRight') show(i + 1); else if (e.key === 'ArrowLeft') show(i - 1); };
    w.onclick = (e) => { if (e.target.closest('.p')) return show(i - 1); if (e.target.closest('.n')) return show(i + 1); if (e.target === w || e.target.closest('.x')) close(); };
    document.addEventListener('keydown', key, true);
    show(i); document.body.appendChild(w); $('.x', w).focus();
    if (img.complete) flip(thumbs[i], false); else img.addEventListener('load', () => flip(thumbs[i], false), { once: true });
  }

  function app(main, id) {
    const a = cat.apps.find((x) => x.id === id);
    if (!a) { main.innerHTML = `<div class="empty">${SVG.empty}<p>${t('앱이 없습니다')}</p></div>`; return; }
    const registry = new URL('catalog.json', location.href).href;
    main.innerHTML = `<a class="back" href="#/">${SVG.l} ${t('둘러보기')}</a>
      <header class="head" data-h style="--h:${hue(a.category || a.name)}">${icon(a, 'xl', 'style="view-transition-name: app-icon"')}<div><h1 style="view-transition-name: app-title">${esc(a.name)}</h1><p class="muted">${esc(a.tagline)}</p>
        <p class="muted">${esc([a.author, t(a.category)].filter(Boolean).join(' · '))} ${a.verified ? `<span class="badge ok">${t('검증됨')}</span>` : ''}
        ${a.draft ? `<span class="badge warn">${t('출시 준비 중')}</span>` : ''}</p></div>
        <div class="cta"><a class="btn primary" href="#/how" ${a.draft ? 'aria-disabled="true"' : ''}>${t('허브에서 설치')}</a></div></header>
      ${a.screenshots?.length ? `<section aria-label="${t('스크린샷')}"><div class="rail"><button class="arrow prev" aria-label="${t('이전')}" tabindex="-1">${SVG.l}</button><div class="shots">${a.screenshots.map((s, i) => `<button class="shot" data-shot="${i}" aria-label="${t('스크린샷')} ${i + 1}"><img src="${esc(s)}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div><button class="arrow next" aria-label="${t('다음')}" tabindex="-1">${SVG.r}</button></div></section>` : ''}
      <div class="cols"><div><p>${esc(a.description)}</p>
        <div class="box"><h3>${t('허브에서 설치')}</h3><pre>ccd apps source add ${esc(registry)}
ccd apps install "${esc(a.name)}"</pre><p class="muted" style="font-size:.88rem">${lang === 'en' ? 'or in the hub: Apps → 앱 스토어 → ' : '또는 허브에서: Apps → 앱 스토어 → '}${esc(a.name)} → ${lang === 'en' ? 'Install' : '설치'}${a.requires?.ccd ? ` · ${lang === 'en' ? 'requires' : '필요'} CCD ${esc(a.requires.ccd)}${(a.requires.plugins || []).length ? ` + ${a.requires.plugins.map(esc).join(', ')}` : ''}` : ''}</p>
        <p class="muted" style="font-size:.88rem">${lang === 'en' ? 'Before installing, the hub shows the source repository, version, SHA-256, settings, and everything the app will install or run.' : '설치 전에 허브가 출처 저장소·버전·SHA-256·설정, 그리고 앱이 설치하거나 실행하는 것을 모두 보여줍니다.'}</p></div></div>
        <aside><div class="box"><dl><dt>${t('저장소')}</dt><dd><a href="${esc(a.repo)}" target="_blank" rel="noopener">${esc(a.repo.replace('https://github.com/', ''))}</a></dd>
          <dt>${t('버전')}</dt><dd>${esc(a.ref || '-')}</dd><dt>SHA-256</dt><dd><code>${esc((a.sha256 || '-').slice(0, 16))}</code></dd>
          <dt>${t('카테고리')}</dt><dd>${esc(t(a.category))}</dd>${a.updated ? `<dt>${t('업데이트')}</dt><dd>${esc(a.updated.slice(0, 10))}</dd>` : ''}</dl></div></aside></div>`;
    settle(main);
    main.querySelectorAll('[data-shot]').forEach((b) => { b.onclick = () => lightbox(a.screenshots, +b.dataset.shot, [...main.querySelectorAll('.shot img')]); });
  }

  function register(main) {
    const submit = cat.registry.submitUrl || '';
    main.innerHTML = `<div class="console"><h1>${t('앱 등록')}</h1>
      <p class="muted">${lang === 'en' ? 'Your app stays in your own GitHub repository: app.json at the top and a release with <id>.zip. Check it here, then submit; the registry check runs again and opens a pull request.' : '앱은 내 GitHub 저장소에 둡니다(최상위 app.json, 릴리스에 <id>.zip). 여기서 검사한 뒤 제출하면 레지스트리 검사가 다시 돌고 풀 리퀘스트가 열립니다.'}</p>
      <form id="f" class="field"><input id="repo" required placeholder="https://github.com/owner/my-app" aria-label="${t('저장소')}" spellcheck="false" autocomplete="off"><button class="btn primary">${lang === 'en' ? 'Check' : '검사'}</button></form>
      <div id="out" aria-live="polite"></div>
      <h3>app.json</h3><pre>{
  "id": "my-app", "name": "My App", "version": "1.0.0", "description": "…",
  "requires": { "ccd": ">=1.0.0" },
  "type": "url | report | command", "entryUrl": "http://127.0.0.1:{{PORT}}/",
  "store": { "tagline": "…", "category": "생산성·관리", "icon": "icon.svg", "screenshots": ["screenshots/1.png"] },
  "settings": [{ "key": "PORT", "label": "Port", "type": "number", "default": "8080" }],
  "actions": [{ "id": "start", "label": "Start", "kind": "command", "cmd": "powershell -File start.ps1" }],
  "hubPlugin": "plugin"
}</pre></div>`;
    const out = $('#out', main), input = $('#repo', main);
    $('#f', main).onsubmit = async (e) => {
      e.preventDefault();
      const repo = input.value.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\.git$|\/$/g, '');
      const checks = [], ok = (l, p, d = '') => checks.push(`<li class="${p ? 'ok' : 'bad'}" style="--i:${checks.length}">${esc(l)} <span class="muted">${esc(d)}</span></li>`);
      out.innerHTML = '<div class="skel line" style="width:40%"></div><div class="skel line" style="width:55%"></div><div class="skel line" style="width:30%"></div>';
      let m = null, rel = null;
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) ok(t('저장소'), false, 'owner/repository');
      else {
        rel = await fetch(`https://api.github.com/repos/${repo}/releases/latest`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        ok('release', rel, rel ? rel.tag_name : 'no release');
        m = await fetch(`https://raw.githubusercontent.com/${repo}/${rel?.tag_name || 'HEAD'}/app.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        ok('app.json', m);
        if (m) {
          ok('id', /^[a-z0-9][a-z0-9_-]{1,47}$/.test(m.id || ''), m.id);
          ok('name / description', m.name && m.description, m.name);
          ok('requires.ccd', m.requires?.ccd, m.requires?.ccd || '');
          ok('category', ['연구·자동화', '3D·디지털트윈', '연동·서버', '생산성·관리'].includes(m.store?.category), m.store?.category || '');
          const zip = (rel?.assets || []).find((x) => x.name === `${m.id}.zip`);
          ok(`${m.id}.zip`, zip, zip?.digest || '');
        }
      }
      const pass = !checks.some((c) => c.includes('class="bad"'));
      const params = m ? new URLSearchParams({ title: `Register app: ${m.name}`, repo: `https://github.com/${repo}`, 'app-id': m.id, category: m.store?.category || '', tagline: m.store?.tagline || '' }) : null;
      out.innerHTML = `<ul class="checks">${checks.join('')}</ul>
        ${m ? `<div style="max-width:380px;margin-bottom:12px">${card({ ...m, tagline: m.store?.tagline, category: m.store?.category, author: repo.split('/')[0], icon: m.store?.icon ? `https://raw.githubusercontent.com/${repo}/${rel?.tag_name || 'HEAD'}/${m.store.icon}` : '' })}</div>` : ''}
        <a class="btn primary" ${pass && params && submit ? `href="${esc(submit + (submit.includes('?') ? '&' : '?') + params)}" target="_blank" rel="noopener"` : 'aria-disabled="true"'}>${lang === 'en' ? 'Submit (GitHub issue)' : '제출 (GitHub 이슈)'}</a>`;
      settle(out);
    };
  }

  function how(main) {
    const registry = new URL('catalog.json', location.href).href;
    main.innerHTML = `<div class="console"><h1>${t('설치 방법')}</h1>
      <p class="muted">${lang === 'en' ? 'Every app here is an add-on for the CCD hub (Agent CLI Hub): install CCD first.' : '이곳의 앱은 모두 CCD 허브(Agent CLI Hub)의 애드온입니다. CCD를 먼저 설치하세요.'}</p>
      <pre>ccd apps source add ${esc(registry)}
ccd apps search &lt;text&gt;
ccd apps info "&lt;app&gt;"
ccd apps install "&lt;app&gt;" --set KEY=VALUE
ccd apps ls | update &lt;app&gt; | remove &lt;app&gt; | open &lt;app&gt;</pre><ol>
      <li>${lang === 'en' ? 'Or in the hub' : '또는 허브에서'}: <b>Apps</b> → <b>앱 스토어</b> → <b>소스</b>: <code>${esc(registry)}</code></li>
      <li>${lang === 'en' ? 'Open an app, check the source, version and what it installs, fill in its settings, Install.' : '앱을 열어 출처·버전·설치 내용을 확인하고 설정을 입력한 뒤 설치합니다.'}</li>
      <li>${lang === 'en' ? 'Apps that add a hub plugin take effect after the hub restarts.' : '허브 플러그인을 추가하는 앱은 허브를 다시 시작하면 켜집니다.'}</li></ol>
      <h3>${lang === 'en' ? 'Safety' : '안전'}</h3><ul>
      <li>${lang === 'en' ? 'Nothing runs until you press Install; setup runs inside the app folder.' : '설치를 누르기 전에는 아무것도 실행되지 않으며, 설정 스크립트는 앱 폴더 안에서 실행됩니다.'}</li>
      <li>${lang === 'en' ? 'The hub checks the release ZIP against its SHA-256 (and the registry\'s, when listed).' : '허브는 릴리스 ZIP을 SHA-256으로 확인합니다(레지스트리에 값이 있으면 그것과도).'}</li>
      <li>${lang === 'en' ? '"Verified" means the registry check passed — not a code review. Read what an app runs before installing.' : '"검증됨"은 레지스트리 자동 검사 통과를 뜻하며 코드 검토가 아닙니다. 설치 전에 실행 내용을 확인하세요.'}</li></ul></div>`;
  }

  // ---------- routing with View Transitions (shared icon / title between a card and its page) ----------
  let lastClick = null;
  document.addEventListener('click', (e) => { const c = e.target.closest('[data-id]'); lastClick = c ? c.closest('.card, .slide') : null; }, true);
  function paintRoute() {
    const main = $('#main');
    const [, page = '', arg = ''] = location.hash.split('/');
    const tabs = document.querySelectorAll('[data-nav]');
    tabs.forEach((a) => (a.dataset.nav === (page || 'home') || (page === 'app' && a.dataset.nav === 'home') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    const cur = document.querySelector('[data-nav][aria-current]');
    const ink = $('.ink');
    if (ink && cur) ink.style.transform = `translateX(${cur.offsetLeft - 3}px) scaleX(${cur.offsetWidth / 100})`;
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = el.dataset.t === 'foot' ? (lang === 'en' ? 'Each app lives in its author\'s GitHub repository. This site only lists them.' : '각 앱은 작성자의 GitHub 저장소에 있습니다. 이 사이트는 목록만 보여줍니다.') : t(el.dataset.t); });
    $('#lang').textContent = lang === 'en' ? '한' : 'EN';
    document.documentElement.lang = lang;
    if (heroOff) { heroOff(); heroOff = null; }
    main.classList.remove('page-in');
    if (!loaded) { main.innerHTML = skeleton(); return; }
    if (page === 'app') app(main, decodeURIComponent(arg));
    else if (page === 'register') register(main);
    else if (page === 'how') how(main);
    else home(main);
    window.scrollTo({ top: 0 });
  }
  function route() {
    const from = lastClick; lastClick = null;
    if (document.startViewTransition && !reduce() && loaded) {
      const ic = from?.querySelector('.icon'), ti = from?.querySelector('strong, h2');
      if (ic) ic.style.viewTransitionName = 'app-icon';
      if (ti) ti.style.viewTransitionName = 'app-title';
      document.startViewTransition(() => paintRoute());
    } else { paintRoute(); $('#main').classList.add('page-in'); }
  }
  $('#lang').onclick = () => { lang = lang === 'en' ? 'ko' : 'en'; try { localStorage.setItem('lang', lang); } catch {} paintRoute(); };
  $('#theme').onclick = () => {
    const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  };
  addEventListener('hashchange', route);
  addEventListener('resize', () => { const cur = document.querySelector('[data-nav][aria-current]'), ink = $('.ink'); if (ink && cur) ink.style.transform = `translateX(${cur.offsetLeft - 3}px) scaleX(${cur.offsetWidth / 100})`; });
  paintRoute();
  fetch('catalog.json').then((r) => r.json()).then((c) => { cat = c; loaded = true; paintRoute(); $('#main').classList.add('page-in'); })
    .catch((e) => { $('#main').innerHTML = `<div class="empty">${SVG.empty}<p>${t('불러오지 못했습니다')}<br><span class="muted">${esc(e.message)}</span></p></div>`; });
})();
