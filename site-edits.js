/* ─────────────────────────────────────────────────────────────
   site-edits.js  Applies the edits Mr. Tivin publishes from the site editor
   (class-stats.html > Edit the site, site-editor.js).

   Loaded in <head> right after /api/class-stats/edits.js, which sets
   window.SITE_EDITS = {pages: {"*": {...}, "index": {...}, "unit4": {...}}}
   ("*" is the whole site: colors and fonts only). If the Worker is missing nothing happens.

   One page's edits:
     { els:  { key: {fp, ot?, h?, s?:{c,bg,ff,fs,fw,fi,ta,mt,mb}, hide?:1} },
       adds: [ {id, kind:"h2"|"h3"|"p"|"note", after:key, h} ],
       moves:[ {k, to, before|null} ],
       vars: {red, ink, mid, muted, cream, white, paper, border}, fontBody, fontHead }
   A key is the element's address in the page as it was built, before any edit:
   "#id>div:2>p:1" (tag and place among siblings of that tag, from the nearest ancestor
   with an id) or "@id" for a block the editor added. Every address is looked up before
   anything changes, so edits never shift one another. fp (tag and first class) and ot
   (a hash of the original words) must still match or the edit is skipped: a page change
   can make an edit stop showing, but never land on the wrong element.

   Text is cleaned here (only b i u em strong a br span small sub sup mark code survive),
   style values are checked against fixed patterns, and custom (hex) colors show in light
   mode only; theme colors (var(--red) etc.) show in both modes.
   ───────────────────────────────────────────────────────────── */
(function () {
  var ED = null;
  try { if (window.parent !== window && window.parent.SITE_EDITOR) ED = window.parent.SITE_EDITOR; } catch (e) {}

  var X = 'html:not(#se-x)';                       // id specificity beats the theme's !important rules
  var LIGHT = X + ':not([data-theme="dark"])';
  var FONTS = {
    lato: ["'Lato',sans-serif", 'Lato:wght@400;700;900'],
    nunito: ["'Nunito',sans-serif", 'Nunito:wght@400;700;900'],
    source: ["'Source Sans 3',sans-serif", 'Source+Sans+3:wght@400;700;900'],
    oswald: ["'Oswald',sans-serif", 'Oswald:wght@400;700'],
    system: ['system-ui,-apple-system,"Segoe UI",sans-serif', ''],
    georgia: ['Georgia,"Times New Roman",serif', ''],
    playfair: ["'Playfair Display',serif", 'Playfair+Display:wght@400;700;900'],
    merri: ["'Merriweather',serif", 'Merriweather:wght@400;700;900'],
    baskerville: ["'Libre Baskerville',serif", 'Libre+Baskerville:wght@400;700'],
    slab: ["'Roboto Slab',serif", 'Roboto+Slab:wght@400;700;900'],
    courier: ["'Courier Prime',monospace", 'Courier+Prime:wght@400;700']
  };
  var TOKENS = ['ink', 'mid', 'muted', 'red', 'white', 'paper', 'border', 'border2', 'cream'];
  var HEX = /^#[0-9a-f]{6}$/i;
  var TOK = /^var\(--(ink|mid|muted|red|white|paper|border|border2|cream)\)$/;
  var SIZE = /^[0-9]{1,3}([.][0-9]{1,2})?(px|rem|em)$/;
  var WIDTH = /^[0-9]{1,4}(px|%)$/, HEIGHT = /^([0-9]{1,4}px|auto)$/;
  var SAFE_TAGS = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1, A: 1, SPAN: 1, SMALL: 1, SUB: 1, SUP: 1, MARK: 1, CODE: 1 };
  var DROP_TAGS = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, LINK: 1, META: 1, svg: 1, SVG: 1, TEMPLATE: 1, FORM: 1, INPUT: 1, TEXTAREA: 1, SELECT: 1, BUTTON: 1 };
  // Parts of the page that scripts build from data files: style and move them as a whole only.
  var DATA_SEL = '#mcq-root,.wd-mount,.ufc-mount,.sg-mount,.bd-mount,.vs-mount,.sp-mount,.spice-mount,.gl-mount,' +
    '#review-games,#tl-list,#daily-tivin,#sb-nav-items,.walk-mount,#walk-root,#cum-root,#fc-app,.tg-poll,.hp-poll,' +
    '#deck-list,#br-body,#sv-card,#cs-topics';

  function pageKey(path) {
    var p = (path || location.pathname).replace(/^\/+/, '').replace(/\.html$/, '').replace(/\/+$/, '');
    return p || 'index';
  }

  function hash(s) {
    s = String(s || '').replace(/\s+/g, ' ').trim().slice(0, 400);
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function isUi(el) { return el.hasAttribute && el.hasAttribute('data-se-ui'); }

  function fp(el) {
    var c = (el.getAttribute('class') || '').trim().split(/\s+/)[0] || '';
    return el.tagName.toLowerCase() + (c ? '.' + c : '');
  }

  // Address of an element in the current page (used while the editor stamps the page).
  function pathOf(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.dataset && el.dataset.seAdd) return '@' + el.dataset.seAdd;
    var segs = [];
    while (el && el !== document.body && el !== document.documentElement) {
      if (el.id && !/^se-/.test(el.id) && document.getElementById(el.id) === el) { segs.unshift('#' + el.id); return segs.join('>'); }
      var p = el.parentElement; if (!p) return null;
      var n = 0;
      for (var c = p.firstElementChild; c; c = c.nextElementSibling) {
        if (c.tagName === el.tagName && !isUi(c)) n++;
        if (c === el) break;
      }
      segs.unshift(el.tagName.toLowerCase() + ':' + n);
      el = p;
    }
    segs.unshift('body');
    return segs.join('>');
  }

  function resolve(key, added) {
    if (!key) return null;
    if (key.charAt(0) === '@') return (added && added[key.slice(1)]) || null;
    var segs = key.split('>'), el;
    var first = segs.shift();
    if (first === 'body') el = document.body;
    else if (first.charAt(0) === '#') el = document.getElementById(first.slice(1));
    else return null;
    for (var i = 0; el && i < segs.length; i++) {
      var m = /^([a-z0-9-]+):(\d+)$/.exec(segs[i]); if (!m) return null;
      var tag = m[1].toUpperCase(), want = +m[2], n = 0, hit = null;
      for (var c = el.firstElementChild; c; c = c.nextElementSibling) {
        if (c.tagName.toUpperCase() === tag && !isUi(c) && ++n === want) { hit = c; break; }
      }
      el = hit;
    }
    return el || null;
  }

  function sanitize(html) {
    var t = document.createElement('template');
    t.innerHTML = String(html || '').split(String.fromCharCode(8212)).join(String.fromCharCode(8211));
    (function clean(node) {
      var kids = Array.prototype.slice.call(node.childNodes);
      kids.forEach(function (k) {
        if (k.nodeType === 3) return;
        if (k.nodeType !== 1) { k.remove(); return; }
        if (DROP_TAGS[k.tagName]) { k.remove(); return; }
        clean(k);
        if (!SAFE_TAGS[k.tagName]) {
          // a block tag (div, p) from typing Enter becomes a line break
          var block = /^(DIV|P|LI|H\d)$/.test(k.tagName);
          while (k.firstChild) node.insertBefore(k.firstChild, k);
          if (block && k.previousSibling) node.insertBefore(document.createElement('br'), k);
          k.remove(); return;
        }
        Array.prototype.slice.call(k.attributes).forEach(function (a) {
          var keep = k.tagName === 'A' && (a.name === 'href' || a.name === 'target');
          if (keep && a.name === 'href' && !/^(https?:\/\/|mailto:|#|\/|[\w.-]+\.html)/i.test(a.value.trim())) keep = false;
          if (keep && a.name === 'target' && a.value !== '_blank') keep = false;
          if (!keep) k.removeAttribute(a.name);
        });
        if (k.tagName === 'A' && k.getAttribute('target')) k.setAttribute('rel', 'noopener');
      });
    })(t.content);
    var d = document.createElement('div');
    d.appendChild(t.content);
    return d.innerHTML;
  }

  function color(v) { return HEX.test(v || '') || TOK.test(v || '') ? v : null; }

  // CSS for one element's style edits
  function elCss(sel, s) {
    var both = [], light = [], out = '';
    var c = color(s.c), bg = color(s.bg);
    if (c) (HEX.test(c) ? light : both).push('color:' + c + '!important');
    if (bg) (HEX.test(bg) ? light : both).push('background:' + bg + '!important');
    if (s.fs && SIZE.test(s.fs)) both.push('font-size:' + s.fs + '!important');
    if (/^(400|700|900)$/.test(s.fw || '')) both.push('font-weight:' + s.fw + '!important');
    if (/^(italic|normal)$/.test(s.fi || '')) both.push('font-style:' + s.fi + '!important');
    if (/^(left|center|right)$/.test(s.ta || '')) both.push('text-align:' + s.ta + '!important');
    if (s.mt && SIZE.test(s.mt)) both.push('margin-top:' + s.mt + '!important');
    if (s.mb && SIZE.test(s.mb)) both.push('margin-bottom:' + s.mb + '!important');
    // size from the editor's corner handle: never wider than the space it sits in
    if (s.w && WIDTH.test(s.w)) both.push('width:' + s.w + '!important;max-width:100%!important;box-sizing:border-box!important');
    if (s.h && HEIGHT.test(s.h)) both.push('height:' + s.h + '!important');
    if (s.mh && HEIGHT.test(s.mh) && s.mh !== 'auto') both.push('min-height:' + s.mh + '!important');
    if (both.length) out += X + ' ' + sel + '{' + both.join(';') + '}';
    if (light.length) out += LIGHT + ' ' + sel + '{' + light.join(';') + '}';
    if (s.ff && FONTS[s.ff]) out += X + ' ' + sel + ',' + X + ' ' + sel + ' *{font-family:' + FONTS[s.ff][0] + '!important}';
    if (c && (s.cAll)) out += (HEX.test(c) ? LIGHT : X) + ' ' + sel + ' *{color:' + c + '!important}';
    return out;
  }

  function themeCss(d) {
    var out = '', light = [], both = [];
    var v = d.vars || {};
    TOKENS.forEach(function (k) {
      if (!HEX.test(v[k] || '')) return;
      (k === 'red' ? both : light).push('--' + k + ':' + v[k]);
    });
    if (both.length) out += X + '{' + both.join(';') + '}';
    if (light.length) out += LIGHT + '{' + light.join(';') + '}';
    if (HEX.test(v.cream || '')) out += LIGHT + ' body{background-color:' + v.cream + '}';
    if (d.fontBody && FONTS[d.fontBody]) out += X + ' body,' + X + ' body *{font-family:' + FONTS[d.fontBody][0] + '!important}';
    if (d.fontHead && FONTS[d.fontHead]) out += X + ' body :is(h1,h2,h3,h4){font-family:' + FONTS[d.fontHead][0] + '!important}';
    return out;
  }

  function usedFonts(list) {
    var seen = {};
    list.forEach(function (d) {
      if (!d) return;
      [d.fontBody, d.fontHead].forEach(function (f) { if (f) seen[f] = 1; });
      Object.keys(d.els || {}).forEach(function (k) { var s = d.els[k].s; if (s && s.ff) seen[s.ff] = 1; });
    });
    return Object.keys(seen).filter(function (f) { return FONTS[f] && FONTS[f][1]; });
  }

  function loadFonts(list) {
    var fams = usedFonts(list);
    var old = document.getElementById('se-fonts');
    if (!fams.length) { if (old) old.remove(); return; }
    var href = 'https://fonts.googleapis.com/css2?' + fams.map(function (f) { return 'family=' + FONTS[f][1]; }).join('&') + '&display=swap';
    if (old && old.getAttribute('href') === href) return;
    if (old) old.remove();
    var l = document.createElement('link');
    l.id = 'se-fonts'; l.rel = 'stylesheet'; l.href = href; l.setAttribute('data-se-ui', '');
    document.head.appendChild(l);
  }

  function styleTag(id) {
    var s = document.getElementById(id);
    if (!s) { s = document.createElement('style'); s.id = id; s.setAttribute('data-se-ui', ''); }
    // keep it last in the page so it wins ties
    (document.body || document.head).appendChild(s);
    return s;
  }

  var seq = 0;
  // Rebuilds the page's edit stylesheet. refs: key -> element.
  function restyle(site, page, refs) {
    var css = themeCss(site || {}) + themeCss(page || {});
    var els = (page && page.els) || {};
    Object.keys(els).forEach(function (k) {
      var e = els[k], el = refs[k];
      if (!el) return;
      if (!el.getAttribute('data-se')) el.setAttribute('data-se', 'e' + (++seq));
      var sel = '[data-se="' + el.getAttribute('data-se') + '"]';
      if (e.s) css += elCss(sel, e.s);
      if (e.hide) css += X + ' ' + sel + '{display:none!important}';
    });
    styleTag('se-style').textContent = css;
    loadFonts([site, page]);
  }

  function makeAdd(a) {
    var kind = /^(h2|h3|p|note)$/.test(a.kind) ? a.kind : 'p';
    var el = document.createElement(kind === 'note' ? 'div' : kind);
    el.className = 'se-add se-add-' + kind;
    el.dataset.seAdd = a.id;
    el.innerHTML = sanitize(a.h);
    return el;
  }

  function addCss() {
    styleTag('se-base').textContent =
      '.se-add-note{border-left:4px solid var(--red);background:var(--paper,#f3ece0);padding:12px 16px;margin:12px 0;color:var(--ink)}' +
      '.se-add-p{margin:10px 0}.se-add-h2,.se-add-h3{margin:16px 0 8px}';
  }

  // Applies one page's edits. Returns refs (key -> element) for the editor.
  function apply(site, page) {
    var refs = {}, added = {};
    page = page || {};
    var els = page.els || {}, adds = page.adds || [], moves = page.moves || [];
    // 1. look up every address before anything changes
    var keys = Object.keys(els);
    adds.forEach(function (a) { keys.push(a.after); });
    moves.forEach(function (m) { keys.push(m.k, m.to); if (m.before) keys.push(m.before); });
    keys.forEach(function (k) {
      if (!k || k.charAt(0) === '@' || refs[k] !== undefined) return;
      var el = resolve(k);
      var e = els[k];
      if (el && e && e.fp && fp(el) !== e.fp) el = null;
      refs[k] = el || null;
    });
    // 2. added blocks
    if (adds.length) addCss();
    adds.forEach(function (a) {
      if (!a || !/^[a-z0-9]{1,16}$/.test(a.id || '')) return;
      var anchor = a.after && a.after.charAt(0) === '@' ? added[a.after.slice(1)] : refs[a.after];
      if (!anchor || !anchor.parentNode) return;
      var el = makeAdd(a);
      anchor.parentNode.insertBefore(el, anchor.nextSibling);
      added[a.id] = el; refs['@' + a.id] = el;
    });
    // 3. words
    keys.forEach(function (k) {
      if (k && k.charAt(0) === '@' && refs[k] === undefined) refs[k] = added[k.slice(1)] || null;
    });
    Object.keys(els).forEach(function (k) {
      var e = els[k], el = refs[k];
      if (!el || typeof e.h !== 'string' || k.charAt(0) === '@') return;
      if (e.ot && hash(el.textContent) !== e.ot) { refs[k] = null; return; }
      el.innerHTML = sanitize(e.h);
      el.__seot = e.ot;
    });
    // 4. moves, in the order they were made
    moves.forEach(function (m) {
      var el = refs[m.k], to = refs[m.to], before = m.before ? refs[m.before] : null;
      if (!el || !to || el === to || el.contains(to)) return;
      if (m.before && (!before || before.parentNode !== to)) return;
      to.insertBefore(el, before);
    });
    // 5. styles and hidden blocks
    restyle(site, page, refs);
    return refs;
  }

  // Edit mode: remember every element's address before edits change the page.
  function stamp() {
    (function walk(node, prefix) {
      var counts = {};
      for (var c = node.firstElementChild; c; c = c.nextElementSibling) {
        if (isUi(c) || c.tagName === 'SCRIPT' || c.tagName === 'STYLE') {
          if (!isUi(c)) counts[c.tagName] = (counts[c.tagName] || 0) + 1;
          continue;
        }
        counts[c.tagName] = (counts[c.tagName] || 0) + 1;
        var p = c.id && document.getElementById(c.id) === c ? '#' + c.id : prefix + '>' + c.tagName.toLowerCase() + ':' + counts[c.tagName];
        c.__sep = p;
        walk(c, p);
      }
    })(document.body, 'body');
  }

  var API = {
    pageKey: pageKey, pathOf: pathOf, resolve: resolve, sanitize: sanitize, hash: hash, fp: fp,
    apply: apply, restyle: restyle, makeAdd: makeAdd, addCss: addCss, FONTS: FONTS, DATA_SEL: DATA_SEL
  };
  window.SITE_EDITS_API = API;

  var all = (window.SITE_EDITS && window.SITE_EDITS.pages) || {};
  var key = pageKey();
  if (ED) {
    document.addEventListener('DOMContentLoaded', function () {
      stamp();
      var d = ED.dataFor(key) || {};
      var refs = apply(ED.dataFor('*') || {}, d);
      ED.ready(window, API, key, refs);
    });
    return;
  }

  var site = all['*'], page = all[key];
  if (!site && !page) return;
  var cloak = null;
  if (page) {
    cloak = document.createElement('style');
    cloak.textContent = 'body{opacity:0!important}';
    document.head.appendChild(cloak);
    setTimeout(function () { if (cloak) cloak.remove(); }, 2500);   // never leave the page blank
  }
  document.addEventListener('DOMContentLoaded', function () {
    try { apply(site, page); } catch (e) {}
    if (cloak) { cloak.remove(); cloak = null; }
  });
})();
