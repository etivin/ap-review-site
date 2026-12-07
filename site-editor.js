/* ─────────────────────────────────────────────────────────────
   site-editor.js  "Edit the site" tab on class-stats.html (teacher only).

   Opens a full-window editor with the real page in a frame. In Edit mode, click anything to
   select it; double-click words to type; drag the grip to move a block (or Move up / down);
   change its font, size, weight, alignment, colors and spacing; add a heading, paragraph or
   note box below it; remove it. Page and whole-site colors and fonts sit in the side panel.
   Browse mode lets clicks through, to open tabs or go to another page.

   Changes are a draft in this browser (localStorage siteEditDraft_v1) until Publish, which
   sends each changed page to the class-stats Worker (POST /edits/save). Students' pages load
   /api/class-stats/edits.js and site-edits.js applies them. Every publish is kept
   (Versions: restore one as a draft). The frame talks to this file through
   window.SITE_EDITOR (site-edits.js calls dataFor and ready); data format: site-edits.js.
   Parts built from data files (MCQs, flashcards, study guide...) are styled and moved as a
   whole only: their words come from the data files.
   ───────────────────────────────────────────────────────────── */
(function () {
  var PAGES = [
    ['index', 'Home page'],
    ['unit1', 'Unit 1: The Global Tapestry'], ['unit2', 'Unit 2: Networks of Exchange'],
    ['unit3', 'Unit 3: Land-Based Empires'], ['unit4', 'Unit 4: Transoceanic Interconnections'],
    ['unit5', 'Unit 5: Revolutions'], ['unit6', 'Unit 6: Consequences of Industrialization'],
    ['unit7', 'Unit 7: Global Conflict'], ['unit8', 'Unit 8: Cold War & Decolonization'], ['unit9', 'Unit 9: Globalization'],
    ['cumulative', 'Cumulative Review'], ['flashcards', 'Flashcard Hub'], ['sbmcq', 'Attack the Stimulus MCQ'],
    ['writing-guide', 'Writing guide'], ['brain-sculptor', 'How to study'], ['resources', 'Resources'],
    ['fullcourse', 'Course narrative'], ['timer', 'Study timer'], ['faq', 'FAQ']
  ];
  var FONT_NAMES = [['', 'Page default'], ['lato', 'Lato (site font)'], ['nunito', 'Nunito'], ['source', 'Source Sans'],
    ['oswald', 'Oswald'], ['system', 'System sans'], ['georgia', 'Georgia'], ['playfair', 'Playfair Display'],
    ['merri', 'Merriweather'], ['baskerville', 'Libre Baskerville'], ['slab', 'Roboto Slab'], ['courier', 'Courier Prime']];
  var SWATCH = [['var(--red)', 'Accent'], ['var(--ink)', 'Ink'], ['var(--mid)', 'Mid gray'], ['var(--muted)', 'Muted'],
    ['var(--white)', 'White'], ['var(--paper)', 'Paper'], ['var(--cream)', 'Cream']];
  var VARS = [['red', 'Accent'], ['ink', 'Text'], ['cream', 'Page background'], ['white', 'Cards'], ['paper', 'Panels'], ['border', 'Borders']];
  var INLINE = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1, A: 1, SPAN: 1, SMALL: 1, SUB: 1, SUP: 1, MARK: 1, CODE: 1 };
  var NO_TYPE = { IMG: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1, IFRAME: 1, VIDEO: 1, CANVAS: 1, SVG: 1, svg: 1, HR: 1, BODY: 1, HTML: 1 };
  var DKEY = 'siteEditDraft_v1';

  var published = {}, drafts = {}, loaded = false;
  var cur = null, win = null, doc = null, api = null, refs = {};
  var sel = null, editing = null, mode = 'edit', ui = {}, hist = [], redo = [];
  var shell, frame, pendingScroll = null, readyThisLoad = false;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function base() { return (window.CLASS_STATS && CLASS_STATS.base()) || window.SITE_EDIT_URL || 'https://tivinteaches.com/api/class-stats'; }
  function api2(path, body) {
    var code = $('code') ? $('code').value.trim() : '';
    var o = { headers: { 'X-Teacher-Code': code } };
    if (body) { o.method = 'POST'; o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    return fetch(base() + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(r.status === 403 ? 'That code did not work.' : (j.error || ('Server said ' + r.status)));
        return j;
      });
    });
  }
  function pageName(k) { if (k === '*') return 'Whole site'; for (var i = 0; i < PAGES.length; i++) if (PAGES[i][0] === k) return PAGES[i][1]; return k; }

  /* ---------- drafts ---------- */
  function readDrafts() { try { drafts = JSON.parse(localStorage.getItem(DKEY) || '{}') || {}; } catch (e) { drafts = {}; } }
  function saveDrafts() {
    Object.keys(drafts).forEach(function (k) {
      if (JSON.stringify(tidy(drafts[k])) === JSON.stringify(tidy(published[k] || {}))) delete drafts[k];
    });
    try { localStorage.setItem(DKEY, JSON.stringify(drafts)); } catch (e) { toast('This browser could not save the draft (storage full?).', true); }
    status();
  }
  function tidy(d) {
    var o = {};
    if (d.vars && Object.keys(d.vars).length) o.vars = d.vars;
    if (d.fontBody) o.fontBody = d.fontBody;
    if (d.fontHead) o.fontHead = d.fontHead;
    if (d.els && Object.keys(d.els).length) o.els = d.els;
    if (d.adds && d.adds.length) o.adds = d.adds;
    if (d.moves && d.moves.length) o.moves = d.moves;
    return o;
  }
  function dataFor(k) { return drafts[k] || published[k] || null; }
  function draft(k) {
    if (!drafts[k]) drafts[k] = JSON.parse(JSON.stringify(published[k] || {}));
    var d = drafts[k];
    if (k !== '*') { d.els = d.els || {}; d.adds = d.adds || []; d.moves = d.moves || []; }
    return d;
  }
  function snapshot() {
    hist.push(JSON.stringify({ k: cur, p: drafts[cur] || null, s: drafts['*'] || null }));
    if (hist.length > 80) hist.shift();
    redo = [];
  }
  function restore(from, to) {
    var s = from.pop(); if (!s) return;
    to.push(JSON.stringify({ k: cur, p: drafts[cur] || null, s: drafts['*'] || null }));
    s = JSON.parse(s);
    if (s.k !== cur) { toast('That change was on another page.'); }
    if (s.p) drafts[s.k] = s.p; else delete drafts[s.k];
    if (s.s) drafts['*'] = s.s; else delete drafts['*'];
    saveDrafts(); reload();
  }

  /* ---------- shell ---------- */
  function css() {
    var s = document.createElement('style');
    s.textContent =
      '#se-shell{position:fixed;inset:0;z-index:2147483000;background:#e9e4d8;display:flex;flex-direction:column;font-family:Lato,system-ui,sans-serif;color:#1a1a12}' +
      '#se-shell.off{display:none}' +
      '#se-shell button{font:inherit;font-weight:700;font-size:.66rem;letter-spacing:.08em;text-transform:uppercase;padding:7px 10px;border:1px solid #1a1a12;background:#1a1a12;color:#fff;cursor:pointer;border-radius:0}' +
      '#se-shell button:hover{background:var(--red);border-color:var(--red)}' +
      '#se-shell button.g{background:#fff;color:#48483a;border-color:#ddd0b8}' +
      '#se-shell button.g:hover{color:var(--red);border-color:var(--red)}' +
      '#se-shell button.on{background:var(--red);border-color:var(--red);color:#fff}' +
      '#se-shell button:disabled{opacity:.4;cursor:default}' +
      '#se-shell select,#se-shell input[type=text]{font:inherit;font-size:.84rem;padding:5px 7px;border:1px solid #b8a478;background:#fff;color:#1a1a12}' +
      '.se-top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 12px;background:#fff;border-bottom:1px solid #ddd0b8}' +
      '.se-top b{font-weight:900;font-size:.95rem;margin-right:6px}' +
      '.se-seg{display:inline-flex}.se-seg button+button{border-left:none}' +
      '.se-status{font-size:.8rem;color:#48483a;margin-left:auto}' +
      '.se-status.d{color:var(--red);font-weight:700}' +
      '.se-body{flex:1;display:flex;min-height:0}' +
      '.se-stage{flex:1;display:flex;justify-content:center;overflow:auto;padding:10px}' +
      '#se-frame{width:100%;height:100%;border:1px solid #b8a478;background:#fff;box-shadow:0 4px 18px rgba(0,0,0,.12)}' +
      '#se-frame.phone{width:390px;flex:none}' +
      '.se-side{width:310px;flex:none;overflow:auto;background:#fff;border-left:1px solid #ddd0b8;padding:12px 14px 40px;font-size:.86rem}' +
      '.se-side h3{font-size:.62rem;font-weight:900;letter-spacing:.2em;text-transform:uppercase;color:var(--red);margin:16px 0 8px}' +
      '.se-side h3:first-child{margin-top:0}' +
      '.se-side .r{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}' +
      '.se-side .r>span.l{width:100%;font-size:.7rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#7a7860}' +
      '.se-side .tip{font-size:.8rem;color:#48483a;line-height:1.45;margin-bottom:8px}' +
      '.se-side .warn{font-size:.8rem;color:#850015;background:#fdf1f3;padding:6px 8px;margin-bottom:8px}' +
      '.se-what{font-weight:900;font-size:.95rem;margin-bottom:2px}' +
      '.se-sw{width:24px;height:24px;border:1px solid #b8a478;cursor:pointer;padding:0!important}' +
      '.se-sw.on{outline:2px solid #1a1a12;outline-offset:1px}' +
      '.se-side input[type=color]{width:34px;height:26px;border:1px solid #b8a478;padding:0;background:#fff;cursor:pointer}' +
      '.se-vars{display:grid;grid-template-columns:1fr auto auto;gap:5px 6px;align-items:center;font-size:.8rem}' +
      '.se-sec{border-top:1px solid #ddd0b8;margin-top:14px;padding-top:2px}' +
      '#se-toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#1a1a12;color:#fff;padding:9px 16px;font-size:.86rem;z-index:2147483002;max-width:80vw;display:none}' +
      '#se-toast.bad{background:#850015}' +
      '#se-modal{position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:2147483001;display:none;align-items:center;justify-content:center}' +
      '#se-modal .box{background:#fff;padding:18px 20px;max-width:520px;width:92vw;max-height:80vh;overflow:auto}' +
      '#se-modal .box.wide{max-width:980px;max-height:88vh}' +
      '#se-modal table{width:100%;border-collapse:collapse;font-size:.86rem}#se-modal td{padding:6px 4px;border-top:1px solid #ddd0b8}' +
      '.se-open{margin:6px 0 18px}' +
      '@media(max-width:860px){.se-side{width:250px}}';
    document.head.appendChild(s);
  }

  function opt(list, v) { return list.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }

  function build() {
    shell = document.createElement('div');
    shell.id = 'se-shell'; shell.className = 'off';
    shell.innerHTML =
      '<div class="se-top">' +
        '<b>Site editor</b>' +
        '<select id="se-page" aria-label="Page">' + opt(PAGES, 'index') + '</select>' +
        '<span class="se-seg"><button type="button" id="se-m-edit" class="on">Edit</button><button type="button" id="se-m-browse" class="g">Browse</button></span>' +
        '<button type="button" class="g" id="se-undo" title="Ctrl+Z">Undo</button>' +
        '<button type="button" class="g" id="se-redo" title="Ctrl+Y">Redo</button>' +
        '<button type="button" class="g" id="se-phone">Phone size</button>' +
        '<span class="se-status" id="se-status"></span>' +
        '<button type="button" class="g" id="se-versions">Versions</button>' +
        '<button type="button" class="g" id="se-discard">Discard draft</button>' +
        '<button type="button" id="se-publish">Publish</button>' +
        '<button type="button" class="g" id="se-close">Close</button>' +
      '</div>' +
      '<div class="se-body"><div class="se-stage"><iframe id="se-frame" title="Page being edited"></iframe></div>' +
      '<aside class="se-side" id="se-side"></aside></div>' +
      '<div id="se-toast" role="status"></div>' +
      '<div id="se-modal"><div class="box" id="se-modal-box"></div></div>';
    document.body.appendChild(shell);
    frame = $('se-frame');
    frame.addEventListener('load', function () {
      if (!readyThisLoad) { cur = null; win = null; sel = null; side(); status(); }
      readyThisLoad = false;
    });
    $('se-page').addEventListener('change', function () { go($('se-page').value); });
    $('se-m-edit').addEventListener('click', function () { setMode('edit'); });
    $('se-m-browse').addEventListener('click', function () { setMode('browse'); });
    $('se-undo').addEventListener('click', function () { restore(hist, redo); });
    $('se-redo').addEventListener('click', function () { restore(redo, hist); });
    $('se-phone').addEventListener('click', function () { frame.classList.toggle('phone'); $('se-phone').classList.toggle('on'); });
    $('se-publish').addEventListener('click', publish);
    $('se-discard').addEventListener('click', discard);
    $('se-versions').addEventListener('click', versions);
    $('se-close').addEventListener('click', close);
    $('se-modal').addEventListener('click', function (e) { if (e.target.id === 'se-modal') modal(null); });
    $('se-side').addEventListener('click', onSide);
    $('se-side').addEventListener('change', onSideChange);
    $('se-side').addEventListener('input', onSideInput);
    document.addEventListener('keydown', onKey);
  }

  function toast(t, bad) {
    var el = $('se-toast'); if (!el) return;
    el.textContent = t; el.className = bad ? 'bad' : ''; el.style.display = 'block';
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.style.display = 'none'; }, bad ? 6000 : 3200);
  }
  function modal(html) {
    $('se-modal').style.display = html ? 'flex' : 'none';
    $('se-modal-box').classList.remove('wide');
    if (html) $('se-modal-box').innerHTML = html;
  }

  function status() {
    var ks = Object.keys(drafts);
    var el = $('se-status'); if (!el) return;
    el.className = 'se-status' + (ks.length ? ' d' : '');
    el.textContent = ks.length ? 'Draft, not published: ' + ks.map(pageName).join(', ') : (cur ? 'Everything is published' : 'This page cannot be edited');
    $('se-publish').disabled = !ks.length;
    $('se-discard').disabled = !(cur && (drafts[cur] || drafts['*']));
    $('se-undo').disabled = !hist.length;
    $('se-redo').disabled = !redo.length;
    $('se-versions').disabled = !cur;
  }

  function setMode(m) {
    mode = m;
    finishEdit();
    $('se-m-edit').className = m === 'edit' ? 'on' : 'g';
    $('se-m-browse').className = m === 'browse' ? 'on' : 'g';
    if (m === 'browse') select(null);
    hover(null);
  }

  /* ---------- open / navigate ---------- */
  function open() {
    shell.classList.remove('off');
    document.documentElement.style.overflow = 'hidden';
    readDrafts();
    api2('/edits/list').then(function (d) {
      published = {};
      Object.keys(d.pages || {}).forEach(function (k) { published[k] = d.pages[k].data; });
      loaded = true; saveDrafts();
      go($('se-page').value);
    }).catch(function (e) {
      loaded = false;
      toast('Could not load the published edits: ' + e.message + ' You can still make a draft.', true);
      go($('se-page').value);
    });
  }
  function close() {
    finishEdit();
    if (Object.keys(drafts).length) toast('Your draft is saved in this browser. It is not live until you publish.');
    shell.classList.add('off');
    document.documentElement.style.overflow = '';
  }
  function go(k) {
    finishEdit(); sel = null;
    frame.src = k + '.html';
  }
  function reload() {
    finishEdit();
    if (!win) return;
    try { pendingScroll = { y: win.scrollY, sel: sel && keyOf(sel) }; win.location.reload(); } catch (e) { go(cur); }
  }

  // Called by site-edits.js inside the frame once the page is built.
  function ready(w, a, key, r) {
    readyThisLoad = true;
    win = w; doc = w.document; api = a; refs = r || {}; cur = key; sel = null; editing = null;
    if (PAGES.some(function (p) { return p[0] === key; })) $('se-page').value = key;
    wireFrame();
    if (pendingScroll) {
      var ps = pendingScroll; pendingScroll = null;
      setTimeout(function () {
        try { win.scrollTo({ top: ps.y, behavior: 'instant' }); } catch (e) {}
        if (ps.sel) { var el = refs[ps.sel] || find(ps.sel); if (el) select(el); }
      }, 60);
    }
    side(); status();
  }
  function find(k) {
    if (!doc) return null;
    if (k.charAt(0) === '@') return doc.querySelector('[data-se-add="' + k.slice(1) + '"]');
    var all = doc.body.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) if (all[i].__sep === k) return all[i];
    return null;
  }

  /* ---------- the frame ---------- */
  function mk(tag, cssText) {
    var el = doc.createElement(tag);
    el.setAttribute('data-se-ui', '');
    el.style.cssText = 'position:fixed;z-index:2147483000;pointer-events:none;box-sizing:border-box;' + cssText;
    doc.body.appendChild(el);
    return el;
  }
  function wireFrame() {
    ui = {
      hover: mk('div', 'border:1px dashed #2a6fdb;display:none'),
      sel: mk('div', 'border:2px solid #2a6fdb;display:none;box-shadow:0 0 0 9999px rgba(0,0,0,0)'),
      tag: mk('div', 'background:#2a6fdb;color:#fff;font:700 11px/1 Lato,sans-serif;padding:4px 6px;display:none;letter-spacing:.04em'),
      grip: mk('div', 'background:#2a6fdb;color:#fff;font:700 14px/1 sans-serif;padding:5px 7px;display:none;pointer-events:auto;cursor:grab;touch-action:none;user-select:none'),
      line: mk('div', 'background:#e0115f;height:4px;display:none'),
      size: mk('div', 'width:16px;height:16px;background:#fff;border:3px solid #2a6fdb;display:none;pointer-events:auto;cursor:nwse-resize;touch-action:none'),
      dims: mk('div', 'background:#1a1a12;color:#fff;font:700 11px/1 Lato,sans-serif;padding:4px 6px;display:none')
    };
    ui.size.title = 'Drag to resize';
    ui.grip.textContent = '✥ drag';
    ui.grip.title = 'Drag to move this block';
    var st = doc.createElement('style'); st.setAttribute('data-se-ui', '');
    st.textContent = '[contenteditable="true"]{outline:2px solid #e0115f!important;outline-offset:2px;cursor:text}' +
      'html[data-se-editmode] body *{cursor:default}';
    doc.head.appendChild(st);
    doc.documentElement.setAttribute('data-se-editmode', '');
    var stop = function (e) {
      if (mode !== 'edit' || isUi(e.target)) return;
      if (editing && editing.contains(e.target)) return;
      if (e.type !== 'submit' && opener(e.target)) return;      // buttons, tabs and menus still work
      e.preventDefault(); e.stopPropagation();
    };
    doc.addEventListener('click', function (e) {
      if (mode !== 'edit' || isUi(e.target)) return;
      if (editing && editing.contains(e.target)) { e.preventDefault(); e.stopPropagation(); return; }   // typing: no actions
      finishEdit();
      var ctl = opener(e.target);
      select(pick(e.target));
      if (ctl) return;                                           // one click opens it and selects it
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      var a = e.target.closest && e.target.closest('a[href]');
      if (a && !isUi(a)) toast('Links to other pages open from the side panel (Open this link).');
    }, true);
    ['mousedown', 'mouseup', 'submit', 'auxclick', 'pointerup'].forEach(function (t) { doc.addEventListener(t, stop, true); });
    doc.addEventListener('dblclick', function (e) {
      if (mode !== 'edit' || isUi(e.target)) return;
      if (editing && editing.contains(e.target)) return;
      e.preventDefault(); e.stopPropagation();
      var t = pick(e.target); if (!t) return;
      select(t); startEdit();
    }, true);
    doc.addEventListener('mousemove', function (e) {
      if (mode !== 'edit' || drag) return;
      hover(isUi(e.target) ? null : pick(e.target));
    }, true);
    doc.addEventListener('mouseleave', function () { hover(null); });
    doc.addEventListener('keydown', function (e) {
      // while typing, keep the page's own shortcuts (search on "/", tours, breaks) out of the way
      if (editing && editing.contains(e.target)) { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); finishEdit(); } return; }
      onKey(e);
    }, true);
    ui.grip.addEventListener('pointerdown', dragStart);
    ui.size.addEventListener('pointerdown', sizeStart);
    (function loop() {
      if (!win || win.closed || doc !== win.document) return;
      place(ui.sel, sel, true);
      win.requestAnimationFrame(loop);
    })();
  }
  function isUi(el) { return el && el.closest && !!el.closest('[data-se-ui]'); }
  // A control that opens something on this page (tab, section, menu, Show button). Links to
  // other pages are left out: they open from the side panel, so a double-click can edit their words.
  var OPENERS = 'button,summary,[data-tab],[role="tab"],[role="button"],[aria-expanded],[aria-controls],[onclick],' +
    'label,input[type="checkbox"],input[type="radio"],select,.tab,.fold-btn,a[href^="#"]';
  function opener(el) {
    var c = el && el.closest && el.closest(OPENERS);
    if (!c || isUi(c)) return null;
    // a link to another page inside a button-like wrapper still does not leave the page
    if (c.tagName !== 'A' && linkOf(el) && c.contains(linkOf(el))) return null;
    return c;
  }
  function linkOf(el) {
    var a = el && el.closest && el.closest('a[href]');
    if (!a) return null;
    var h = a.getAttribute('href') || '';
    if (/^(#|javascript:|mailto:)/i.test(h)) return null;
    return a;
  }
  function keyOf(el) {
    if (!el) return null;
    if (el === doc.body) return 'body';
    if (el.dataset && el.dataset.seAdd) return '@' + el.dataset.seAdd;
    return el.__sep || null;
  }
  function dataRoot(el) {
    var r = el.closest && el.closest(api.DATA_SEL);
    while (r && r.parentElement && r.parentElement.closest(api.DATA_SEL)) r = r.parentElement.closest(api.DATA_SEL);
    return r;
  }
  // The element a click means: the whole data-built part, or the nearest element the page was built with.
  function pick(el) {
    if (!el || el.nodeType !== 1) return null;
    var r = dataRoot(el);
    if (r && keyOf(r)) return r;
    while (el && el !== doc.body && !keyOf(el)) el = el.parentElement;
    if (!el || el === doc.body || el === doc.documentElement) return null;
    return el;
  }
  function place(box, el, withTools) {
    if (!box) return;
    if (!el || !el.isConnected) { box.style.display = 'none'; if (withTools) { ui.tag.style.display = 'none'; ui.grip.style.display = 'none'; ui.size.style.display = 'none'; } return; }
    var r = el.getBoundingClientRect();
    box.style.display = 'block';
    box.style.left = (r.left - 3) + 'px'; box.style.top = (r.top - 3) + 'px';
    box.style.width = (r.width + 6) + 'px'; box.style.height = (r.height + 6) + 'px';
    if (withTools) {
      ui.tag.textContent = what(el);
      ui.tag.style.display = 'block';
      var top = r.top - 24 < 0 ? r.bottom + 4 : r.top - 24;
      ui.tag.style.left = Math.max(0, r.left - 3) + 'px'; ui.tag.style.top = top + 'px';
      ui.grip.style.display = editing ? 'none' : 'block';
      ui.grip.style.left = Math.max(0, r.right - 70) + 'px'; ui.grip.style.top = top + 'px';
      ui.size.style.display = editing || drag ? 'none' : 'block';
      if (!sizing) { ui.size.style.left = (r.right - 5) + 'px'; ui.size.style.top = (r.bottom - 5) + 'px'; }
    }
  }
  function hover(el) { if (ui.hover) place(ui.hover, el && el !== sel ? el : null); }
  function what(el) {
    if (dataRoot(el) === el) return 'Built from data (style and move only)';
    if (el.dataset && el.dataset.seAdd) return 'Your added block';
    var t = el.tagName, n = {
      H1: 'Big heading', H2: 'Heading', H3: 'Subheading', H4: 'Small heading', H5: 'Small heading', H6: 'Small heading',
      P: 'Paragraph', A: 'Link', BUTTON: 'Button', IMG: 'Picture', LI: 'List item', UL: 'List', OL: 'List',
      TABLE: 'Table', TD: 'Table cell', TH: 'Table heading', SPAN: 'Words', B: 'Bold words', STRONG: 'Bold words',
      SECTION: 'Section', NAV: 'Menu', HEADER: 'Header', FOOTER: 'Footer', LABEL: 'Label', IFRAME: 'Embedded page'
    }[t];
    return n || 'Box';
  }
  function canType(el) {
    if (!el || NO_TYPE[el.tagName] || dataRoot(el)) return false;
    if (!el.textContent.trim()) return false;
    var all = el.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) if (!INLINE[all[i].tagName]) return false;
    return true;
  }

  /* ---------- selection and editing ---------- */
  function select(el) {
    if (el === sel) return;
    finishEdit();
    sel = el || null;
    if (sel) refs[keyOf(sel)] = sel;
    hover(null); side();
  }
  function startEdit() {
    if (!sel) return;
    if (!canType(sel)) {
      toast(dataRoot(sel) ? 'These words come from the data files (questions, flashcards, study guide). You can still change the style or move it.' :
        'This block holds other blocks. Click the words themselves to type.');
      return;
    }
    var k = keyOf(sel);
    if (k.charAt(0) !== '@' && sel.__seot == null) sel.__seot = api.hash(sel.textContent);
    editing = sel;
    editing.__seBefore = editing.innerHTML;
    editing.setAttribute('contenteditable', 'true');
    editing.focus();
    try {
      var r = doc.createRange(); r.selectNodeContents(editing); r.collapse(false);
      var s = win.getSelection(); s.removeAllRanges(); s.addRange(r);
    } catch (e) {}
    side();
  }
  function finishEdit() {
    if (!editing) return;
    var el = editing; editing = null;
    el.removeAttribute('contenteditable');
    var before = el.__seBefore, raw = el.innerHTML;
    var dashes = raw.indexOf(String.fromCharCode(8212)) >= 0;
    var h = api.sanitize(raw);
    el.innerHTML = h;
    if (h !== before) {
      snapshot();
      var k = keyOf(el), d = draft(cur);
      if (k.charAt(0) === '@') {
        d.adds.forEach(function (a) { if ('@' + a.id === k) a.h = h; });
      } else {
        var e = entry(el);
        e.ot = el.__seot;
        e.h = h;
      }
      saveDrafts();
      if (dashes) toast('Em dashes were changed to en dashes (site rule).');
    }
    side();
  }
  function entry(el) {
    var d = draft(cur), k = keyOf(el);
    refs[k] = el;
    if (!d.els[k]) d.els[k] = k.charAt(0) === '@' ? {} : { fp: api.fp(el) };
    return d.els[k];
  }
  function setStyle(prop, val, extra) {
    if (!sel) return;
    snapshot();
    var e = entry(sel);
    e.s = e.s || {};
    if (val == null || val === '') delete e.s[prop]; else e.s[prop] = val;
    if (extra) Object.keys(extra).forEach(function (k) { if (extra[k] == null) delete e.s[k]; else e.s[k] = extra[k]; });
    if (!Object.keys(e.s).length) delete e.s;
    cleanEntry(keyOf(sel));
    saveDrafts(); restyle(); side();
  }
  function cleanEntry(k) {
    var d = draft(cur), e = d.els[k];
    if (e && e.h == null && !e.s && !e.hide) delete d.els[k];
  }
  function restyle() { if (api) api.restyle(dataFor('*') || {}, dataFor(cur) || {}, refs); }

  // Where the element now sits, as a move: its parent and the next sibling the page can name.
  function recordMove(el) {
    var p = el.parentElement, pk = keyOf(p);
    if (!pk) { toast('That spot cannot be saved. Try another place.', true); return false; }
    var n = el.nextElementSibling, nk = null;
    while (n) { if (!isUi(n)) { nk = keyOf(n); if (nk) break; } n = n.nextElementSibling; }
    draft(cur).moves.push({ k: keyOf(el), to: pk, before: nk });
    return true;
  }
  function moveTo(el, parent, before) {
    if (!el || !parent || el === parent || el.contains(parent)) return;
    snapshot();
    parent.insertBefore(el, before);
    if (!recordMove(el)) { hist.pop(); reload(); return; }
    saveDrafts(); side();
  }
  function sib(el, dir) {
    var s = dir < 0 ? el.previousElementSibling : el.nextElementSibling;
    while (s && (isUi(s) || !keyOf(s) || s.tagName === 'SCRIPT' || s.tagName === 'STYLE' || s.offsetParent === null && win.getComputedStyle(s).position !== 'fixed')) s = dir < 0 ? s.previousElementSibling : s.nextElementSibling;
    return s;
  }
  function moveStep(dir) {
    if (!sel) return;
    var s = sib(sel, dir);
    if (!s) { toast(dir < 0 ? 'Already at the top of its box. Use the drag grip to move it elsewhere.' : 'Already at the bottom of its box. Use the drag grip to move it elsewhere.'); return; }
    moveTo(sel, sel.parentElement, dir < 0 ? s : s.nextSibling);
  }

  function addBlock(kind) {
    if (!sel) return;
    var k = keyOf(sel);
    var id = Math.random().toString(36).slice(2, 10);
    var a = { id: id, kind: kind, after: k, h: { h2: 'New heading', h3: 'New subheading', p: 'New paragraph. Double-click to type.', note: 'New note. Double-click to type.' }[kind] };
    snapshot();
    var d = draft(cur);
    d.adds.push(a);
    api.addCss();
    var el = api.makeAdd(a);
    sel.parentNode.insertBefore(el, sel.nextSibling);
    refs['@' + id] = el;
    recordMove(el);                       // keeps it beside the block even if that block moves later
    saveDrafts();
    select(el); startEdit();
  }
  function removeBlock() {
    if (!sel) return;
    var k = keyOf(sel), d = draft(cur);
    snapshot();
    if (k.charAt(0) === '@') {
      var id = k.slice(1), gone = d.adds.filter(function (a) { return a.id === id; })[0];
      d.adds = d.adds.filter(function (a) { return a.id !== id; });
      d.adds.forEach(function (a) { if (a.after === k) a.after = gone ? gone.after : a.after; });
      d.moves = d.moves.filter(function (m) { return m.k !== k && m.to !== k && m.before !== k; });
      delete d.els[k];
      sel.remove(); sel = null;
      saveDrafts(); side();
      return;
    }
    entry(sel).hide = 1;
    saveDrafts(); restyle();
    sel = null; side();
    toast('Removed. It is still listed under "Removed blocks" if you want it back.');
  }
  function unhide(k) {
    var d = draft(cur); if (!d.els[k]) return;
    snapshot();
    delete d.els[k].hide; cleanEntry(k);
    saveDrafts(); restyle(); side();
  }
  function resetEl() {
    if (!sel) return;
    var k = keyOf(sel), d = draft(cur), e = d.els[k];
    if (!e) return;
    snapshot();
    var hadText = e.h != null;
    delete e.s; delete e.hide;
    if (k.charAt(0) !== '@') delete e.h;
    cleanEntry(k);
    saveDrafts();
    if (hadText && k.charAt(0) !== '@') reload(); else { restyle(); side(); }
  }

  /* ---------- flashcards (card-maker.js) ---------- */
  function cardInfo() {
    if (!sel || !doc) return null;
    var m = sel.closest('.ufc-mount') || (sel.querySelector && sel.querySelector('.ufc-mount'));
    var hub = cur === 'flashcards' && (sel.closest('#sv-card,#br-body,#deck-list,#study') || sel.querySelector('#sv-card'));
    if (!m && !hub) return null;
    var tEl = m ? m.querySelector('.ufc-term') : doc.querySelector('#sv-card .term');
    var term = tEl ? tEl.textContent.trim() : '';
    var u = m ? +m.getAttribute('data-unit') : 0;
    if (!u && term && win.FC_DATA) Object.keys(win.FC_DATA).forEach(function (k) { if ((win.FC_DATA[k] || []).some(function (r) { return r[1] === term; })) u = +k; });
    return { unit: u || window.CLASS_UNIT || 1, term: term };
  }
  function cardBox() {
    var c = cardInfo(); if (!c || !window.CARDMAKER) return '';
    return '<div class="se-sec" style="margin-top:4px"><h3>Flashcards (Unit ' + c.unit + ')</h3>' +
      (c.term ? '<p class="tip">Card showing: <b>' + esc(c.term) + '</b></p>' : '') +
      '<div class="r">' + (c.term ? '<button type="button" data-act="card-edit" data-u="' + c.unit + '" data-term="' + esc(c.term) + '">Edit this card</button>' : '') +
      '<button type="button" class="g" data-act="card-add" data-u="' + c.unit + '">Add a new card</button>' +
      '<button type="button" class="g" data-act="card-all" data-u="' + c.unit + '">All Unit ' + c.unit + ' cards</button></div>' +
      '<p class="tip">Card changes go live right away (they are not part of the page draft) and show for students within a minute.</p></div>';
  }
  function cardModal(a, u, term) {
    modal('<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><h3 style="margin:0">Flashcards</h3>' +
      '<button type="button" class="g" id="se-cm-close">Close</button></div><div id="se-cm"></div>');
    $('se-modal-box').classList.add('wide');
    $('se-modal-box').onclick = function (e) { if (e.target.id === 'se-cm-close') { $('se-modal-box').classList.remove('wide'); modal(null); } };
    CARDMAKER.render($('se-cm'), { unit: +u, edit: a === 'card-edit' ? term : null, add: a === 'card-add',
      onSaved: function (t) { toast(t + ' Reload the page in a minute to see it here.'); } });
  }

  /* ---------- resizing (corner handle) ---------- */
  var sizing = null;
  var MEDIA = { IMG: 1, VIDEO: 1, CANVAS: 1, SVG: 1, svg: 1, PICTURE: 1 };
  var TEXTY = { P: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, LI: 1, SPAN: 1, A: 1, LABEL: 1, B: 1, STRONG: 1, EM: 1, I: 1 };
  function sizeStart(e) {
    if (!sel || editing) return;
    e.preventDefault(); e.stopPropagation();
    ui.size.setPointerCapture(e.pointerId);
    var r = sel.getBoundingClientRect(), el = sel;
    var kind = MEDIA[el.tagName] ? 'media' : el.tagName === 'IFRAME' ? 'frame' : (TEXTY[el.tagName] || canType(el)) ? 'text' : 'box';
    sizing = { el: el, x: e.clientX, y: e.clientY, w: r.width, h: r.height, kind: kind, nw: null, nh: null };
    var move = function (ev) {
      var s = sizing; if (!s) return;
      var w = Math.max(24, Math.round(s.w + ev.clientX - s.x));
      var pw = s.el.parentElement ? s.el.parentElement.clientWidth : w;
      if (pw && w > pw) w = pw;
      s.nw = w;
      s.el.style.setProperty('width', w + 'px', 'important');
      s.el.style.setProperty('max-width', '100%', 'important');
      if (s.kind === 'media') s.el.style.setProperty('height', 'auto', 'important');
      else if (s.kind !== 'text') {
        var h = Math.max(20, Math.round(s.h + ev.clientY - s.y));
        s.nh = h;
        s.el.style.setProperty(s.kind === 'frame' ? 'height' : 'min-height', h + 'px', 'important');
      }
      ui.size.style.left = (ev.clientX - 8) + 'px'; ui.size.style.top = (ev.clientY - 8) + 'px';
      ui.dims.style.display = 'block';
      ui.dims.style.left = (ev.clientX + 14) + 'px'; ui.dims.style.top = (ev.clientY + 10) + 'px';
      ui.dims.textContent = w + (s.nh ? ' x ' + s.nh : '') + ' px';
    };
    var up = function () {
      ui.size.removeEventListener('pointermove', move);
      ui.size.removeEventListener('pointerup', up);
      ui.size.removeEventListener('pointercancel', up);
      ui.dims.style.display = 'none';
      var s = sizing; sizing = null;
      ['width', 'max-width', 'height', 'min-height'].forEach(function (p) { s.el.style.removeProperty(p); });
      if (s.nw == null) return;
      var extra = { w: s.nw + 'px' };
      if (s.kind === 'media') extra.h = 'auto';
      if (s.kind === 'frame' && s.nh) extra.h = s.nh + 'px';
      if (s.kind === 'box' && s.nh && Math.abs(s.nh - s.h) > 4) extra.mh = s.nh + 'px';
      setStyle('w', extra.w, extra);
    };
    ui.size.addEventListener('pointermove', move);
    ui.size.addEventListener('pointerup', up);
    ui.size.addEventListener('pointercancel', up);
  }

  /* ---------- dragging ---------- */
  var drag = null;
  function dragStart(e) {
    if (!sel || editing) return;
    e.preventDefault(); e.stopPropagation();
    ui.grip.setPointerCapture(e.pointerId);
    drag = { el: sel, target: null, after: false };
    ui.grip.style.cursor = 'grabbing';
    sel.style.opacity = '.45';
    var move = function (ev) {
      ui.grip.style.left = (ev.clientX - 30) + 'px'; ui.grip.style.top = (ev.clientY - 12) + 'px';
      ui.grip.style.pointerEvents = 'none';
      var under = doc.elementFromPoint(ev.clientX, ev.clientY);
      ui.grip.style.pointerEvents = 'auto';
      var t = under && !isUi(under) ? pick(under) : null;
      if (t && (t === drag.el || drag.el.contains(t) || !keyOf(t.parentElement))) t = null;
      drag.target = t;
      if (!t) { ui.line.style.display = 'none'; return; }
      var r = t.getBoundingClientRect();
      drag.after = ev.clientY > r.top + r.height / 2;
      ui.line.style.display = 'block';
      ui.line.style.left = r.left + 'px'; ui.line.style.width = r.width + 'px';
      ui.line.style.top = ((drag.after ? r.bottom : r.top) - 2) + 'px';
      // scroll near the edges
      var vh = win.innerHeight;
      if (ev.clientY < 40) win.scrollBy(0, -18); else if (ev.clientY > vh - 40) win.scrollBy(0, 18);
    };
    var up = function () {
      ui.grip.removeEventListener('pointermove', move);
      ui.grip.removeEventListener('pointerup', up);
      ui.grip.removeEventListener('pointercancel', up);
      ui.grip.style.cursor = 'grab';
      ui.line.style.display = 'none';
      var d = drag; drag = null;
      d.el.style.opacity = '';
      if (d.target) moveTo(d.el, d.target.parentElement, d.after ? d.target.nextSibling : d.target);
    };
    ui.grip.addEventListener('pointermove', move);
    ui.grip.addEventListener('pointerup', up);
    ui.grip.addEventListener('pointercancel', up);
  }

  /* ---------- side panel ---------- */
  function swatches(prop, v) {
    var hex = /^#/.test(v || '') ? v : '#b0001c';
    return SWATCH.map(function (s) {
      return '<button type="button" class="se-sw' + (v === s[0] ? ' on' : '') + '" title="' + s[1] + '" data-act="sw" data-prop="' + prop + '" data-v="' + s[0] + '" style="background:' + s[0] + '"></button>';
    }).join('') +
      '<input type="color" data-prop="' + prop + '" value="' + hex + '" title="Custom color (light mode only)"' + (/^#/.test(v || '') ? ' class="on"' : '') + '>' +
      '<button type="button" class="g" data-act="sw" data-prop="' + prop + '" data-v="">None</button>';
  }
  function themeBox(k, label) {
    var d = dataFor(k) || {}, v = d.vars || {};
    var h = '<div class="se-sec"><h3>' + label + '</h3><div class="se-vars">';
    VARS.forEach(function (x) {
      var cv = v[x[0]] || (doc ? win.getComputedStyle(doc.documentElement).getPropertyValue('--' + x[0]).trim() : '') || '#ffffff';
      if (!/^#[0-9a-f]{6}$/i.test(cv)) cv = '#ffffff';
      h += '<span>' + x[1] + (v[x[0]] ? ' *' : '') + '</span><input type="color" data-var="' + x[0] + '" data-scope="' + k + '" value="' + cv + '">' +
        '<button type="button" class="g" data-act="unvar" data-var="' + x[0] + '" data-scope="' + k + '"' + (v[x[0]] ? '' : ' disabled') + '>Reset</button>';
    });
    h += '</div><div class="r" style="margin-top:8px"><span class="l">Body font</span><select data-font="fontBody" data-scope="' + k + '">' + opt(FONT_NAMES, d.fontBody || '') + '</select></div>' +
      '<div class="r"><span class="l">Heading font</span><select data-font="fontHead" data-scope="' + k + '">' + opt(FONT_NAMES, d.fontHead || '') + '</select></div>' +
      '<p class="tip">Colors other than Accent show in light mode only; dark mode keeps its own colors.</p></div>';
    return h;
  }
  function side() {
    var el = $('se-side'); if (!el) return;
    if (!cur) {
      el.innerHTML = '<h3>Site editor</h3><p class="tip">This page cannot be edited here (games and teacher pages are left out). Pick a page from the list at the top.</p>';
      return;
    }
    var h = '';
    if (mode === 'browse') {
      h += '<h3>Browse mode</h3><p class="tip">Clicks work like the real site: open a tab, a menu or another page. Switch back to <b>Edit</b> to change what you see.</p>';
    } else if (!sel) {
      h += '<h3>How it works</h3><p class="tip"><b>Click</b> anything on the page to select it.<br><b>Double-click</b> words to type.<br><b>Drag</b> the blue grip to move a block, or use Move up / down.<br>Use <b>Browse</b> to open another tab or page first.</p>' +
        '<p class="tip">Nothing is live until you press <b>Publish</b>.</p>';
    } else {
      var d = dataFor(cur) || {}, k = keyOf(sel), e = (d.els || {})[k] || {}, s = e.s || {};
      var isData = dataRoot(sel) === sel, typable = canType(sel);
      var px = Math.round(parseFloat(win.getComputedStyle(sel).fontSize) || 16);
      h += '<h3>Selected</h3><div class="se-what">' + esc(what(sel)) + '</div>' +
        '<p class="tip">' + esc((sel.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70)) + '</p>';
      if (isData) h += '<p class="warn">Its words come from the data files, so you can change its style or move it here, not retype it.</p>';
      if (editing) {
        h += '<div class="r"><span class="l">Typing</span>' +
          '<button type="button" class="g" data-act="cmd" data-v="bold"><b>B</b></button>' +
          '<button type="button" class="g" data-act="cmd" data-v="italic"><i>I</i></button>' +
          '<button type="button" class="g" data-act="link">Link</button>' +
          '<button type="button" class="g" data-act="cmd" data-v="removeFormat">Plain</button>' +
          '<button type="button" data-act="done">Done</button></div>' +
          '<p class="tip">Enter makes a new line. Esc or Done finishes.</p>';
      } else {
        h += '<div class="r">' + (typable ? '<button type="button" data-act="type">Edit words</button>' : '') +
          '<button type="button" class="g" data-act="parent">Select the box around it</button></div>';
      }
      var lk = linkOf(sel);
      if (lk) h += '<div class="r"><span class="l">Link to ' + esc((lk.getAttribute('href') || '').slice(0, 40)) + '</span>' +
        '<button type="button" class="g" data-act="openlink">Open this link</button></div>';
      h += cardBox();
      var bw = Math.round(sel.getBoundingClientRect().width);
      h += '<div class="r"><span class="l">Block size (' + bw + ' px wide' + (s.w ? ', set by you' : '') + ')</span>' +
          '<button type="button" class="g" data-act="wfull">Full width</button>' +
          (s.w || s.h || s.mh ? '<button type="button" class="g" data-act="wreset">Reset size</button>' : '') +
          '<span class="tip" style="width:100%;margin:0">Or drag the square handle at its bottom-right corner.</span></div>';
      h += '<div class="r"><span class="l">Font</span><select data-style="ff">' + opt(FONT_NAMES, s.ff || '') + '</select></div>' +
        '<div class="r"><span class="l">Text size (' + px + ' px now)</span>' +
          '<button type="button" class="g" data-act="size" data-v="-2">A-</button><button type="button" class="g" data-act="size" data-v="2">A+</button>' +
          (s.fs ? '<button type="button" class="g" data-act="size" data-v="0">Reset</button>' : '') + '</div>' +
        '<div class="r"><span class="l">Weight and style</span><select data-style="fw">' + opt([['', 'Default'], ['400', 'Normal'], ['700', 'Bold'], ['900', 'Extra bold']], s.fw || '') + '</select>' +
          '<button type="button" class="' + (s.fi === 'italic' ? 'on' : 'g') + '" data-act="italic"><i>Italic</i></button></div>' +
        '<div class="r"><span class="l">Align</span>' +
          ['left', 'center', 'right'].map(function (a) { return '<button type="button" class="' + (s.ta === a ? 'on' : 'g') + '" data-act="align" data-v="' + a + '">' + a + '</button>'; }).join('') + '</div>' +
        '<div class="r"><span class="l">Text color</span>' + swatches('c', s.c) + '</div>' +
        '<div class="r"><span class="l">Background</span>' + swatches('bg', s.bg) + '</div>' +
        '<div class="r"><span class="l">Space above / below</span>' +
          '<select data-style="mt">' + opt([['', 'Default'], ['0px', 'None'], ['8px', 'Small'], ['16px', 'Medium'], ['32px', 'Large'], ['56px', 'Extra large']], s.mt || '') + '</select>' +
          '<select data-style="mb">' + opt([['', 'Default'], ['0px', 'None'], ['8px', 'Small'], ['16px', 'Medium'], ['32px', 'Large'], ['56px', 'Extra large']], s.mb || '') + '</select></div>' +
        '<div class="r"><span class="l">Move</span><button type="button" class="g" data-act="up">Move up</button><button type="button" class="g" data-act="down">Move down</button></div>' +
        '<div class="r"><span class="l">Add below it</span>' +
          '<button type="button" class="g" data-act="add" data-v="h2">Heading</button><button type="button" class="g" data-act="add" data-v="h3">Subheading</button>' +
          '<button type="button" class="g" data-act="add" data-v="p">Paragraph</button><button type="button" class="g" data-act="add" data-v="note">Note box</button></div>' +
        '<div class="r"><span class="l">Other</span><button type="button" class="g" data-act="remove">Remove</button>' +
          ((e.s || e.h != null) ? '<button type="button" class="g" data-act="reset">Reset words and style</button>' : '') + '</div>';
    }
    var dd = dataFor(cur) || {}, hidden = Object.keys(dd.els || {}).filter(function (k) { return dd.els[k].hide; });
    if (hidden.length) {
      h += '<div class="se-sec"><h3>Removed blocks</h3>' + hidden.map(function (k) {
        var el = refs[k] || find(k);
        return '<div class="r"><span style="flex:1">' + esc(el ? (what(el) + ': ' + el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)) : 'Block no longer on the page') + '</span>' +
          '<button type="button" class="g" data-act="unhide" data-k="' + esc(k) + '">Put back</button></div>';
      }).join('') + '</div>';
    }
    h += themeBox(cur, 'This page: colors and fonts') + themeBox('*', 'Whole site: colors and fonts');
    el.innerHTML = h;
  }

  function onSide(e) {
    var b = e.target.closest('button[data-act]'); if (!b) return;
    var a = b.dataset.act, v = b.dataset.v;
    if (a === 'type') startEdit();
    else if (a === 'done') finishEdit();
    else if (a === 'cmd') { if (editing) { editing.focus(); doc.execCommand(v, false, null); } }
    else if (a === 'link') {
      if (!editing) return;
      var u = prompt('Link address (for example https://... or unit4.html):');
      if (u) { editing.focus(); doc.execCommand('createLink', false, u.trim()); }
    }
    else if (a === 'parent') { var p = sel && sel.parentElement; while (p && p !== doc.body && !keyOf(p)) p = p.parentElement; if (p && p !== doc.body) select(p); }
    else if (a === 'size') {
      if (v === '0') return setStyle('fs', null);
      var px = Math.round(parseFloat(win.getComputedStyle(sel).fontSize) || 16) + (+v);
      setStyle('fs', Math.max(8, Math.min(120, px)) + 'px');
    }
    else if (a === 'italic') { var e2 = ((dataFor(cur) || {}).els || {})[keyOf(sel)] || {}; setStyle('fi', e2.s && e2.s.fi === 'italic' ? null : 'italic'); }
    else if (a === 'align') { var e3 = ((dataFor(cur) || {}).els || {})[keyOf(sel)] || {}; setStyle('ta', e3.s && e3.s.ta === v ? null : v); }
    else if (a === 'sw') setColor(b.dataset.prop, v);
    else if (a === 'up') moveStep(-1);
    else if (a === 'down') moveStep(1);
    else if (a === 'add') addBlock(v);
    else if (a === 'remove') removeBlock();
    else if (a === 'reset') resetEl();
    else if (a === 'unhide') unhide(b.dataset.k);
    else if (a === 'unvar') setTheme(b.dataset.scope, 'var', b.dataset.var, null);
    else if (a === 'wfull') setStyle('w', '100%', { h: null, mh: null });
    else if (a === 'wreset') setStyle('w', null, { h: null, mh: null });
    else if (a === 'openlink') {
      var lk = linkOf(sel); if (!lk) return;
      var url; try { url = new URL(lk.getAttribute('href'), win.location.href); } catch (er) { return; }
      if (url.origin !== location.origin) { window.open(url.href, '_blank', 'noopener'); return; }
      finishEdit(); sel = null; frame.src = url.pathname.replace(/^\//, '') + url.search + url.hash || 'index.html';
    }
    else if (a === 'card-edit' || a === 'card-add' || a === 'card-all') cardModal(a, b.dataset.u, b.dataset.term);
  }
  function setColor(prop, v) {
    var extra = null;
    if (prop === 'c') extra = { cAll: v && dataRoot(sel) === sel ? true : null };
    setStyle(prop, v || null, extra);
  }
  var inputTimer = null;
  function onSideInput(e) {
    var t = e.target;
    if (t.type !== 'color') return;
    // live preview while dragging the color picker; saved on change
    clearTimeout(inputTimer);
    inputTimer = setTimeout(function () {
      if (t.dataset.var) previewVar(t.dataset.var, t.value);
    }, 30);
  }
  function previewVar(k, v) {
    if (!doc) return;
    doc.documentElement.style.setProperty('--' + k, v);
  }
  function onSideChange(e) {
    var t = e.target;
    if (t.dataset.style) setStyle(t.dataset.style, t.value || null);
    else if (t.type === 'color' && t.dataset.prop) setColor(t.dataset.prop, t.value);
    else if (t.type === 'color' && t.dataset.var) { doc && doc.documentElement.style.removeProperty('--' + t.dataset.var); setTheme(t.dataset.scope, 'var', t.dataset.var, t.value); }
    else if (t.dataset.font) setTheme(t.dataset.scope, 'font', t.dataset.font, t.value || null);
  }
  function setTheme(scope, kind, k, v) {
    snapshot();
    var d = draft(scope);
    if (kind === 'var') {
      d.vars = d.vars || {};
      if (v) d.vars[k] = v; else delete d.vars[k];
      if (!Object.keys(d.vars).length) delete d.vars;
    } else { if (v) d[k] = v; else delete d[k]; }
    saveDrafts(); restyle(); side();
  }

  function onKey(e) {
    if (shell.classList.contains('off')) return;
    if (e.key === 'Escape') { if (editing) { finishEdit(); e.preventDefault(); } else if ($('se-modal').style.display === 'flex') modal(null); else select(null); return; }
    if (editing) return;
    var tag = (e.target && e.target.tagName) || '';
    if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) restore(redo, hist); else restore(hist, redo); }
    else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); restore(redo, hist); }
    else if (e.key === 'Enter' && sel && mode === 'edit' && e.target.ownerDocument === doc) { e.preventDefault(); startEdit(); }
  }

  /* ---------- publish, discard, versions ---------- */
  function publish() {
    finishEdit();
    var ks = Object.keys(drafts);
    if (!ks.length) return;
    if (!confirm('Publish your changes to: ' + ks.map(pageName).join(', ') + '?\n\nStudents will see them within about a minute.')) return;
    $('se-publish').disabled = true;
    var i = 0, done = [];
    (function next() {
      if (i >= ks.length) { saveDrafts(); toast('Published: ' + done.map(pageName).join(', ') + '.'); return; }
      var k = ks[i++];
      api2('/edits/save', { page: k, data: tidy(drafts[k]) }).then(function (r) {
        published[k] = r.data; delete drafts[k]; done.push(k); next();
      }).catch(function (err) {
        saveDrafts();
        toast('Could not publish ' + pageName(k) + ': ' + err.message + ' Your draft is kept.', true);
      });
    })();
  }
  function discard() {
    if (!cur) return;
    var ks = [cur, '*'].filter(function (k) { return drafts[k]; });
    if (!ks.length) return;
    if (!confirm('Throw away your unpublished changes to: ' + ks.map(pageName).join(', ') + '? The published version stays.')) return;
    snapshot();
    ks.forEach(function (k) { delete drafts[k]; });
    saveDrafts(); reload();
  }
  function versions() {
    if (!cur) return;
    modal('<p class="tip">Loading...</p>');
    var pages = [cur, '*'];
    Promise.all(pages.map(function (k) { return api2('/edits/history?page=' + encodeURIComponent(k)).catch(function () { return { versions: [] }; }); }))
      .then(function (res) {
        var h = '<h3 style="margin-bottom:8px">Published versions</h3><p class="tip">Restoring puts that version in your draft. Press Publish to make it live again.</p>';
        res.forEach(function (r, j) {
          var k = pages[j], v = r.versions || [];
          h += '<h3 style="margin-top:12px">' + esc(pageName(k)) + '</h3>';
          if (!v.length) { h += '<p class="tip">Nothing published yet.</p>'; return; }
          h += '<table>' + v.map(function (x, i) {
            var n = (x.data.els ? Object.keys(x.data.els).length : 0) + (x.data.adds ? x.data.adds.length : 0) + (x.data.moves ? x.data.moves.length : 0);
            return '<tr><td>' + new Date(x.ts).toLocaleString() + (i === 0 ? ' (live now)' : '') + '</td><td>' + n + ' edits</td>' +
              '<td><button type="button" class="g" data-vk="' + esc(k) + '" data-vi="' + i + '">Restore</button></td></tr>';
          }).join('') + '</table>';
          versions.cache = versions.cache || {}; versions.cache[k] = v;
        });
        h += '<p style="margin-top:12px"><button type="button" class="g" data-vclose="1">Close</button> ' +
          '<button type="button" class="g" data-vblank="1">Start this page from the original</button></p>';
        modal(h);
        $('se-modal-box').onclick = function (e) {
          var b = e.target.closest('button'); if (!b) return;
          if (b.dataset.vclose) return modal(null);
          snapshot();
          if (b.dataset.vblank) { drafts[cur] = {}; }
          else { var x = versions.cache[b.dataset.vk][+b.dataset.vi]; drafts[b.dataset.vk] = JSON.parse(JSON.stringify(x.data)); }
          modal(null); saveDrafts(); reload();
          if (b.dataset.vblank && !published[cur]) delete drafts[cur];
        };
      });
  }

  /* ---------- the tab ---------- */
  function initTab() {
    var tabs = document.querySelector('.tabs');
    if (!tabs || $('tab-site')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'tab'; b.dataset.tab = 'tab-site'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', 'false');
    b.textContent = 'Edit the site';
    tabs.appendChild(b);
    var pane = document.createElement('div');
    pane.id = 'tab-site'; pane.className = 'hidden';
    pane.innerHTML = '<div class="panel"><h2 style="margin-top:0">Edit the site</h2>' +
      '<p class="lead" style="margin-bottom:10px">Change words, colors and fonts, add headings, paragraphs and note boxes, and drag blocks to reorganize any page. Changes stay a draft in this browser until you press Publish; then every student sees them within about a minute. Every publish is saved, so you can go back.</p>' +
      '<p class="note">Questions, flashcards, study guide sections and the other parts built from data can be restyled and moved here; their words are changed in their own places (questions: Make a question).</p>' +
      '<p class="se-open"><button type="button" id="se-open">Open the site editor</button> <span class="note" id="se-draftnote"></span></p></div>';
    var board = $('tab-board');
    board.parentNode.insertBefore(pane, board.nextSibling);
    // the page's own tab switcher was wired before this tab existed
    b.addEventListener('click', function () {
      document.querySelectorAll('.tabs .tab').forEach(function (x) {
        var on = x === b;
        x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false');
        var p = $(x.dataset.tab); if (p) p.classList.toggle('hidden', !on);
      });
    });
    document.querySelectorAll('.tabs .tab').forEach(function (x) {
      if (x !== b) x.addEventListener('click', function () { pane.classList.add('hidden'); b.classList.remove('on'); b.setAttribute('aria-selected', 'false'); });
    });
    $('se-open').addEventListener('click', open);
    readDrafts();
    var n = Object.keys(drafts).length;
    $('se-draftnote').textContent = n ? 'You have an unpublished draft on ' + n + ' page' + (n > 1 ? 's' : '') + '.' : '';
  }

  function init() { css(); build(); initTab(); }
  window.SITE_EDITOR = { dataFor: dataFor, ready: ready, open: open };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
