(() => {
  'use strict';
  if (window.__grgRatioInstalled) return;
  window.__grgRatioInstalled = true;

  const STORE_KEY = 'GRG_RATIO_TRACKER_V1';
  const PHOTO_ID = /^[a-f0-9]{32}$/i;
  const CACHE_MS = 60000;
  const FAIL_BACKOFF_MS = 5 * 60000;
  const INSTALL_GRACE_MS = 60000;
  const nativeFetch = window.fetch;
  let imageDataKey = 'id';         // confirmed from the site's real request; auto-corrected from real requests
  let learned = null;              // { format: 'form'|'json', fields: {...}, idKey } copied from the site's real request
  let lastError = '';

  // ---------- local storage ----------
  const loadStore = () => {
    try { const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); if (s && s.records) return s; } catch (_) {}
    return { installTs: Date.now(), records: {} };
  };
  const store = loadStore();
  const saveStore = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (_) {} };
  saveStore();

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const fmtInt = n => Number(n).toLocaleString('en-US');
  const fmtDate = ts => new Date(ts).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const normImgUrl = u => String(u || '').replace(/^https?:\/\/[^/]+/i, '').replace(/\/unsafe\/\d+x\d+\//i, '/unsafe/').split('?')[0].toLowerCase();

  // ---------- API ----------
  const readToken = () => {
    const item = document.cookie.split(';').map(v => v.trim()).find(v => v.startsWith('gs_t='));
    if (!item) return '';
    const value = item.slice(5);
    try { return decodeURIComponent(value); } catch (_) { return value; }
  };
  const currentCache = new Map();
  const CANDIDATE_KEYS = ['id', 'image_id', 'photo_id', 'imageId', 'image'];
  const buildAttempts = uid => {
    const attempts = [];
    if (learned) {
      const fields = { ...learned.fields, [learned.idKey]: uid };
      attempts.push({ format: learned.format, fields, idKey: learned.idKey });
    }
    for (const k of [imageDataKey, ...CANDIDATE_KEYS]) {
      if (!attempts.some(a => a.idKey === k && a.format === 'form')) attempts.push({ format: 'form', fields: { [k]: uid }, idKey: k });
    }
    return attempts;
  };
  async function fetchImageStats(uid, force = false) {
    const cached = currentCache.get(uid);
    if (!force && cached && Date.now() - cached.ts < CACHE_MS) return cached;
    const token = readToken();
    if (!token) throw new Error('session token not found; reload the page and sign in');
    let lastProblem = '';
    for (const a of buildAttempts(uid)) {
      const isJson = a.format === 'json';
      let response, raw;
      try {
        response = await nativeFetch.call(window, 'https://api.gurushots.com/rest/get_image_data', {
          method: 'POST', credentials: 'omit',
          headers: { 'Accept': 'application/json, text/plain, */*', 'Content-Type': isJson ? 'application/json' : 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest', 'X-ENV': 'WEB', 'X-API-VERSION': '13', 'X-TOKEN': token },
          body: isJson ? JSON.stringify(a.fields) : new URLSearchParams(a.fields).toString()
        });
        raw = await response.text();
      } catch (e) { lastProblem = `${a.idKey}: ${e.message}`; continue; }
      let json = null; try { json = JSON.parse(raw); } catch (_) {}
      const d = json?.data;
      const views = Number(d?.views), votes = Number(d?.votes);
      if (response.ok && json?.success === true && String(d?.id || '').toLowerCase() === uid && Number.isFinite(views) && Number.isFinite(votes)) {
        imageDataKey = a.idKey;
        const rec = { ts: Date.now(), views, votes };
        currentCache.set(uid, rec);
        return rec;
      }
      lastProblem = `${a.format}/${a.idKey}: HTTP ${response.status} ${raw ? raw.slice(0, 160) : '(empty body)'}`;
    }
    throw new Error(`get_image_data failed with all request variants. Last response — ${lastProblem}`);
  }

  // ---------- snapshot queue (one at a time, with a pause) ----------
  const queue = [], inflight = new Set(), failUntil = new Map();
  let draining = false;
  function enqueue(key, base) {
    if (inflight.has(key) || (failUntil.get(key) || 0) > Date.now()) return;
    inflight.add(key); queue.push({ key, base }); drain();
  }
  async function drain() {
    if (draining) return;
    draining = true;
    while (queue.length) {
      const { key, base } = queue.shift();
      try {
        const s = await fetchImageStats(base.photoUid, true);
        store.records[key] = { ...base, ts: s.ts, views: s.views, votes: s.votes, active: true };
        lastError = ''; saveStore();
      } catch (e) {
        lastError = e.message; failUntil.set(key, Date.now() + FAIL_BACKOFF_MS);
        console.debug('GRG ratio: snapshot failed', key, e.message);
      } finally { inflight.delete(key); }
      await sleep(500);
    }
    draining = false;
  }

  // ---------- reading the data the site loads ----------
  const urlToPhoto = new Map();
  function walk(root, fn) {
    const stack = [root], seen = new WeakSet(); let n = 0;
    while (stack.length && n < 60000) {
      const x = stack.pop();
      if (!x || typeof x !== 'object' || seen.has(x)) continue;
      seen.add(x); n++; fn(x);
      if (Array.isArray(x)) for (const i of x) stack.push(i);
      else for (const k in x) stack.push(x[k]);
    }
  }
  function handleChallenge(challengeId, title, entries, ownerId) {
    const present = new Set();
    for (const e of entries) {
      const uid = String(e?.id || '').toLowerCase();
      if (!PHOTO_ID.test(uid) || String(e?.member_id || ownerId) !== ownerId) continue;
      const key = `${challengeId}:${uid}`;
      present.add(key);
      const rec = store.records[key];
      if (!rec || !rec.active) {
        enqueue(key, { challengeId, title: title || (rec?.title ?? ''), photoUid: uid, atInstall: Date.now() - store.installTs < INSTALL_GRACE_MS });
      }
    }
    let changed = false;
    for (const [key, rec] of Object.entries(store.records)) {
      if (rec.challengeId === challengeId && rec.active && !present.has(key)) { rec.active = false; changed = true; }
    }
    if (changed) saveStore();
  }
  function ingestJson(root) {
    walk(root, x => {
      const entries = x.member?.ranking?.entries;
      if (Array.isArray(entries) && /^\d+$/.test(String(x.id ?? ''))) {
        const ownerId = String(x.member.ranking.member?.id || entries.find(e => e?.member_id)?.member_id || '');
        if (ownerId) handleChallenge(String(x.id), String(x.title ?? x.name ?? '').trim(), entries, ownerId);
      }
      if (typeof x.id === 'string' && PHOTO_ID.test(x.id)) {
        for (const k in x) { const v = x[k]; if (typeof v === 'string' && v.includes('photos.gurushots.com')) { urlToPhoto.set(normImgUrl(v), x.id.toLowerCase()); } }
        if (urlToPhoto.size > 20000) urlToPhoto.delete(urlToPhoto.keys().next().value);
      }
    });
  }
  function ingestText(text) {
    if (!text || text.length > 8e6 || !(text.includes('"entries"') || text.includes('photos.gurushots.com'))) return;
    try { ingestJson(JSON.parse(text)); } catch (_) {}
  }
  function learnKey(body) {
    try {
      let s = typeof body === 'string' ? body : (body instanceof URLSearchParams ? body.toString() : '');
      if (!s) return;
      let format = 'form', fields = null;
      try { const j = JSON.parse(s); if (j && typeof j === 'object' && !Array.isArray(j)) { format = 'json'; fields = j; } } catch (_) {}
      if (!fields) { fields = {}; for (const [k, v] of new URLSearchParams(s)) fields[k] = v; }
      const idKey = Object.keys(fields).find(k => PHOTO_ID.test(String(fields[k])));
      if (idKey) { learned = { format, fields, idKey }; imageDataKey = idKey; }
    } catch (_) {}
  }

  window.fetch = async function (...args) {
    let url = '';
    try { url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || String(args[0] || '')); } catch (_) {}
    if (/rest\/get_image_data/i.test(url)) learnKey(args[1]?.body);
    const response = await nativeFetch.apply(this, args);
    try { if (/api\.gurushots\.com\/rest\//i.test(url) && response.ok) response.clone().text().then(ingestText).catch(() => {}); } catch (_) {}
    return response;
  };
  const XHR = window.XMLHttpRequest;
  if (XHR) {
    const open = XHR.prototype.open, send = XHR.prototype.send;
    XHR.prototype.open = function (method, url, ...rest) { this.__grgUrl = String(url || ''); return open.call(this, method, url, ...rest); };
    XHR.prototype.send = function (...args) {
      if (/rest\/get_image_data/i.test(this.__grgUrl || '')) learnKey(args[0]);
      this.addEventListener('loadend', function () {
        try {
          if (!/api\.gurushots\.com\/rest\//i.test(this.__grgUrl || '') || this.status < 200 || this.status >= 300) return;
          if (this.responseType === 'json') { if (this.response && typeof this.response === 'object') ingestJson(this.response); }
          else if (this.responseType === '' || this.responseType === 'text') ingestText(this.responseText);
        } catch (_) {}
      });
      return send.apply(this, args);
    };
  }

  // ---------- calculation ----------
  const calc = (rec, cur) => {
    const dv = cur.votes - rec.votes, dw = cur.views - rec.views;
    return { dv, dw, ratio: dw > 0 ? (dv / dw).toFixed(2) : null };
  };
  const activeRecords = uid => Object.values(store.records).filter(r => r.photoUid === uid && r.active);
  const label = rec => rec.title || `challenge ${rec.challengeId}`;
  const line = (rec, cur) => {
    const r = calc(rec, cur);
    return `${label(rec)}: ${r.ratio ?? '— (no new views yet)'} (+${fmtInt(r.dv)} votes / +${fmtInt(r.dw)} views)${r.dw > 0 && r.dw < 100 ? ' · low data' : ''}\n   since ${fmtDate(rec.ts)}${rec.atInstall ? ' (install time, not entry time)' : ''}`;
  };

  // ---------- UI: tooltip + draggable button + panel ----------
  const UI_KEY = 'GRG_RATIO_TRACKER_UI_V1';
  const box = 'font:12px/1.45 system-ui,sans-serif;color:#ffe4a8;border:1px solid #d6ad55;border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.45);';
  const IDLE_OPACITY = '0.35';
  let tip, btn, panel, panelBody, coffeeBar, hoverUid = '', hoverTimer = null, panelBusy = false, panelOpen = false;

  function photoUidFromElement(el) {
    if (!el || !el.closest) return '';
    const known = new Set(Object.values(store.records).filter(r => r.active).map(r => r.photoUid));
    if (!known.size) return '';
    const strings = [];
    const img = el.closest('img'); if (img) strings.push(img.currentSrc, img.src);
    const link = el.closest('a[href]'); if (link) strings.push(link.href);
    for (let n = el, d = 0; n && n.nodeType === 1 && d < 6; n = n.parentElement, d++) {
      for (const a of n.attributes || []) if (/^data-/.test(a.name)) strings.push(a.value);
      const bg = getComputedStyle(n).backgroundImage; if (bg && bg !== 'none') strings.push(bg);
    }
    for (const s of strings) for (const m of String(s || '').matchAll(/[a-f0-9]{32}/gi)) { const uid = m[0].toLowerCase(); if (known.has(uid)) return uid; }
    for (const s of strings) {
      const u = String(s || '').match(/https?:\/\/[^\s"')]+/i); if (!u) continue;
      const uid = urlToPhoto.get(normImgUrl(u[0])); if (uid && known.has(uid)) return uid;
    }
    return '';
  }
  const placeTip = (x, y) => {
    tip.style.left = `${Math.max(4, Math.min(x + 14, innerWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${Math.max(4, Math.min(y + 14, innerHeight - tip.offsetHeight - 8))}px`;
  };
  const hideTip = () => { clearTimeout(hoverTimer); hoverUid = ''; if (tip) tip.style.display = 'none'; };
  async function showTip(uid, x, y) {
    hoverUid = uid; tip.textContent = 'Calculating votes / views ratio…'; tip.style.display = 'block'; placeTip(x, y);
    try {
      const cur = await fetchImageStats(uid);
      if (hoverUid !== uid) return;
      const recs = activeRecords(uid).sort((a, b) => b.ts - a.ts).slice(0, 3);
      tip.textContent = recs.length ? `Votes / views ratio\n${recs.map(r => line(r, cur)).join('\n')}` : 'No saved data for this photo.';
    } catch (e) { if (hoverUid === uid) tip.textContent = `Ratio unavailable: ${e.message}`; }
    placeTip(x, y);
  }

  async function renderPanel() {
    if (panelBusy) return;
    panelBusy = true;
    try {
      const recs = Object.values(store.records).filter(r => r.active).sort((a, b) => b.ts - a.ts).slice(0, 16);
      const header = `RATIO TRACKER — ${recs.length} photo${recs.length === 1 ? '' : 's'} tracked in active challenges${lastError ? `\n⚠ Last error: ${lastError}` : ''}\n`;
      if (!recs.length) { panelBody.textContent = header + '\nNo photos tracked yet. Data appears once the site loads your active challenges (open your challenges page and wait a few seconds).'; positionPanel(); return; }
      const out = [];
      for (let i = 0; i < recs.length; i++) {
        panelBody.textContent = `${header}\nReading ${i + 1}/${recs.length}…\n\n${out.join('\n')}`; positionPanel();
        try { out.push(`${recs[i].photoUid.slice(0, 8)}… · ${line(recs[i], await fetchImageStats(recs[i].photoUid, true))}`); }
        catch (e) { out.push(`${recs[i].photoUid.slice(0, 8)}… · unavailable (${e.message})`); }
        if (i < recs.length - 1) await sleep(400);
      }
      panelBody.textContent = `${header}\n${out.join('\n')}`; positionPanel();
    } finally { panelBusy = false; }
  }

  // --- button position (draggable, remembered) ---
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  function loadUi() { try { const u = JSON.parse(localStorage.getItem(UI_KEY) || 'null'); if (u && Number.isFinite(u.x) && Number.isFinite(u.y)) return u; } catch (_) {} return null; }
  function saveUi() { try { localStorage.setItem(UI_KEY, JSON.stringify({ x: parseFloat(btn.style.left), y: parseFloat(btn.style.top) })); } catch (_) {} }
  function setBtnPos(x, y) {
    btn.style.left = `${clamp(x, 4, innerWidth - btn.offsetWidth - 4)}px`;
    btn.style.top = `${clamp(y, 4, innerHeight - btn.offsetHeight - 4)}px`;
    positionPanel();
  }
  function positionPanel() {
    if (!panelOpen) return;
    const bx = parseFloat(btn.style.left), by = parseFloat(btn.style.top);
    const pw = panel.offsetWidth, ph = panel.offsetHeight;
    const bh = coffeeBar.offsetHeight;
    const stackHeight = bh + 6 + ph;
    const below = by + btn.offsetHeight + 6 + stackHeight <= innerHeight - 4 && by < innerHeight / 2;
    const panelTop = clamp(
      below ? by + btn.offsetHeight + 6 + bh + 6 : by - ph - 6,
      bh + 10,
      innerHeight - ph - 4
    );

    panel.style.left = `${clamp(bx, 4, innerWidth - pw - 4)}px`;
    panel.style.top = `${panelTop}px`;

    coffeeBar.style.width = `${pw}px`;
    coffeeBar.style.left = panel.style.left;
    coffeeBar.style.top = `${panelTop - bh - 6}px`;
  }
  const refreshOpacity = () => { btn.style.opacity = (panelOpen || btn.matches(':hover') || btn.__dragging) ? '1' : IDLE_OPACITY; };
  function togglePanel() {
    panelOpen = !panelOpen;
    panel.style.display = panelOpen ? 'block' : 'none';
    coffeeBar.style.display = panelOpen ? 'block' : 'none';
    refreshOpacity();
    if (panelOpen) { positionPanel(); renderPanel(); }
  }

  function buildUi() {
    tip = document.createElement('div');
    tip.style.cssText = `position:fixed;z-index:2147483647;display:none;pointer-events:none;max-width:320px;padding:7px 10px;background:#171d26;white-space:pre-line;${box}`;

    btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = '📊'; btn.title = 'Votes / views ratio — drag to move, click to open';
    btn.style.cssText = `position:fixed;z-index:2147483646;width:38px;height:38px;padding:0;cursor:grab;font-size:18px;background:rgba(23,29,38,.55);touch-action:none;user-select:none;transition:opacity .15s;opacity:${IDLE_OPACITY};${box}`;

    panel = document.createElement('div');
    panel.style.cssText = `position:fixed;z-index:2147483646;display:none;width:420px;max-width:calc(100vw - 8px);max-height:60vh;overflow:auto;padding:10px 12px;background:rgba(23,29,38,.96);${box}`;

    coffeeBar = document.createElement('div');
    coffeeBar.style.cssText = `position:fixed;z-index:2147483646;display:none;box-sizing:border-box;padding:6px 10px;text-align:center;background:rgba(23,29,38,.96);${box}`;

    const coffeeLink = document.createElement('a');
    coffeeLink.href = 'https://ko-fi.com/grgautovoter';
    coffeeLink.target = '_blank';
    coffeeLink.rel = 'noopener noreferrer';
    coffeeLink.textContent = 'Buy a Coffee';
    coffeeLink.title = 'Support GuruShots Ratio Tracker';
    coffeeLink.style.cssText = 'display:inline-block;padding:4px 12px;border:1px solid #d6ad55;border-radius:6px;background:#232b38;color:#ffe4a8;text-decoration:none;font:12px/1.3 system-ui,sans-serif;';
    coffeeLink.addEventListener('mouseenter', () => { coffeeLink.style.background = '#343e4e'; });
    coffeeLink.addEventListener('mouseleave', () => { coffeeLink.style.background = '#232b38'; });
    coffeeBar.append(coffeeLink);
    panelBody = document.createElement('div'); panelBody.style.cssText = 'white-space:pre-line;';
    const footer = document.createElement('div'); footer.style.cssText = 'display:flex;gap:8px;margin-top:10px;';
    const mkBtn = (text, onClick) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.style.cssText = `padding:4px 10px;cursor:pointer;background:#232b38;${box}`; b.addEventListener('click', onClick); return b; };
    footer.append(
      mkBtn('Refresh', () => renderPanel()),
      mkBtn('Clear saved data', () => {
        if (!confirm('Delete all data saved by Ratio Tracker? Baselines will be lost.')) return;
        store.records = {}; store.installTs = Date.now(); saveStore(); currentCache.clear(); failUntil.clear(); renderPanel();
      })
    );
    panel.append(panelBody, footer);
    document.documentElement.append(tip, btn, panel, coffeeBar);

    const saved = loadUi();
    setBtnPos(saved ? saved.x : 12, saved ? saved.y : innerHeight - 50);

    // drag vs click
    let drag = null;
    btn.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      drag = { px: e.clientX, py: e.clientY, bx: parseFloat(btn.style.left), by: parseFloat(btn.style.top), moved: false };
      btn.setPointerCapture(e.pointerId);
    });
    btn.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.px, dy = e.clientY - drag.py;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true; btn.__dragging = true; btn.style.cursor = 'grabbing'; refreshOpacity();
      setBtnPos(drag.bx + dx, drag.by + dy);
    });
    const endDrag = e => {
      if (!drag) return;
      const wasDrag = drag.moved; drag = null; btn.__dragging = false; btn.style.cursor = 'grab';
      try { btn.releasePointerCapture(e.pointerId); } catch (_) {}
      if (wasDrag) saveUi(); else togglePanel();
      refreshOpacity();
    };
    btn.addEventListener('pointerup', endDrag);
    btn.addEventListener('pointercancel', endDrag);
    btn.addEventListener('mouseenter', refreshOpacity);
    btn.addEventListener('mouseleave', refreshOpacity);
    btn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePanel(); } });
    addEventListener('resize', () => setBtnPos(parseFloat(btn.style.left), parseFloat(btn.style.top)));

    document.addEventListener('mouseover', e => {
      if (e.target === btn || panel.contains(e.target)) return;
      clearTimeout(hoverTimer);
      const uid = photoUidFromElement(e.target);
      if (!uid) { if (hoverUid) hideTip(); return; }
      if (uid === hoverUid) return;
      hoverTimer = setTimeout(() => showTip(uid, e.clientX, e.clientY), 350);
    }, true);
    document.addEventListener('mousemove', e => { if (tip.style.display === 'block') placeTip(e.clientX, e.clientY); }, true);
    document.addEventListener('mouseout', e => { if (!e.relatedTarget || !photoUidFromElement(e.relatedTarget)) hideTip(); }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildUi); else buildUi();

  window.__grgRatio = { store, ingestJson, fetchImageStats, calc, get learned() { return learned; } }; // for debugging in the console
})();
