/* ─────────────────────────────────────────────────────────────
   Seasonal themes. Loaded in <head> right after bedtime.js on every page
   that loads bedtime.js (not inside map iframes).

   Thanksgiving break 2026 (Nov 21 to Nov 29, Eastern dates):
     1. Harvest colors: remaps the shared page tokens (pumpkin, cranberry,
        harvest gold, roast brown, pie-crust paper). Dark mode turns to deep
        roast browns (no pie crust) with the same harvest accents.
     2. Pie-crust maple leaves drifting behind the page content (off under
        reduced motion). The daily gratitude gate was removed 2026-11-23 (Eli).

   Christmas 2026 (Dec 8 to Jan 1, Eastern dates):
     1. Christmas colors: holly red, evergreen, gold on snowy paper. Dark mode
        turns to a deep evergreen night.
     2. Snowflakes falling behind the page content, and a small snowman
        sitting on the top corner of the main boxes (cards, heroes, tiles).
        Both off on the full-window game pages; snowflakes off under reduced
        motion.

   window.SEASON = {id, on(id), today}; daily-tivin.js reads it for the turkey
   dive. Preview before the dates: add ?season=thanksgiving (or
   ?season=christmas) to any page URL
   (kept for this tab only; ?season=off ends the preview). The real dates
   cannot be turned off from the URL.
   ───────────────────────────────────────────────────────────── */
(function () {
  "use strict";

  var SEASONS = [
    { id: 'thanksgiving', from: '2026-11-21', to: '2026-11-29' },
    { id: 'christmas', from: '2026-12-08', to: '2027-01-01' }
  ];
  var NO_LEAVES = /class-stats(\.html)?$/; // teacher page: colors only

  function easternYmd() {
    try {
      var p = {};
      new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day;
    } catch (e) {
      var d = new Date();
      return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }
  }
  function sget(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sset(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) {} }

  var today = easternYmd();
  var active = null, preview = false;
  SEASONS.forEach(function (s) { if (today >= s.from && today <= s.to) active = s; });

  // Preview switch (this tab only). Only turns a season ON outside its dates.
  try {
    var q = new URLSearchParams(location.search).get('season');
    if (q === 'off') sset('seasonPreview', null);
    else if (q) sset('seasonPreview', q);
  } catch (e) {}
  if (!active) {
    var pv = sget('seasonPreview');
    SEASONS.forEach(function (s) { if (s.id === pv) { active = s; preview = true; } });
  }

  window.SEASON = {
    id: active ? active.id : null,
    preview: preview,
    today: today,
    on: function (id) { return !!active && active.id === id; }
  };
  if (!active) return;
  if (/\/timer(\.html)?$/.test(location.pathname)) return; // the timer has its own dark design

  var root = document.documentElement;
  root.setAttribute('data-season', active.id);
  var inFrame = window.self !== window.top;

  /* ---------- 1. Harvest colors ---------- */
  var L = 'html[data-season="thanksgiving"]:not([data-theme="dark"])';
  var LM = 'html[data-season="thanksgiving"][data-mc="on"]:not([data-theme="dark"])';
  var A = 'html[data-season="thanksgiving"][data-mc]';
  var css = ''
    + L + ',' + LM + '{'
    + '--cream:#fbf3e4;--bg:#fbf3e4;--white:#fffdf8;--paper:#f6e9d2;'
    + '--border:#ead7b5;--border2:#d9b98a;--line:#e6d2ae;'
    + '--ink:#3b2416;--mid:#5e4330;--muted:#86684f;--sky:#fbf0dd;'
    + '--red:#b4501a;--red-d:#8e3c12;--red-bg:#fcefe2;'
    + '--gold:#a8730f;--gold-bg:#fdf4dc;--gold-b:#e8c679;'
    + '--blue:#8e2c2c;--blue-bg:#fbecea;'
    + '--navy:#3b2416;--coral:#c2571a;--lime:#e8a83a;}'
    + 'html[data-season="thanksgiving"]:not([data-theme="dark"]) body{background-color:var(--cream)}'
    /* dark mode: deep roast browns instead of the gray-navy darks, no pie crust */
    + A + '[data-theme="dark"],html[data-season="thanksgiving"][data-theme="dark"]{'
    + '--cream:#1a120c;--bg:#1a120c;--white:#24180f;--paper:#2c1e13;'
    + '--border:#47331f;--border2:#5c4329;--line:#3d2b1a;'
    + '--ink:#140d08;--mid:#d9c3a8;--muted:#a88d70;--sky:#2a1c11;'
    + '--red:#d9692a;--red-d:#b4501a;--red-bg:rgba(217,105,42,.12);'
    + '--gold-bg:rgba(232,168,58,.10);--blue-bg:rgba(224,128,107,.10);--green-bg:rgba(120,160,70,.10);'
    + '--coral:#d9692a;--lime:#e8a83a;--navy:#21150c;--gold:#e0a526;--blue:#e0806b;}'
    + 'html[data-season="thanksgiving"][data-theme="dark"] body{background:#1a120c}'
    + 'html[data-season="thanksgiving"][data-theme="dark"] .sidebar{background:#140d08}'
    + 'html[data-season="thanksgiving"][data-theme="dark"] .hero::before{background:linear-gradient(rgba(26,18,12,.8),rgba(20,13,8,.93))!important}'
    /* home page (index.html) and Daily Tivin hard-code navy panels in dark mode */
    + 'html[data-season="thanksgiving"][data-theme="dark"]{--dt-ink:#f3e2c7;--dt-mut:#c4ab8e;--dt-bg:#1a120c;--dt-panel:#24180f;--dt-line:#47331f;--dt-sky:#2c1e13;--dt-miss:#5c4632}'
    + (function () {
      var D = 'html[data-season="thanksgiving"][data-theme="dark"] ';
      var panel = ['.hs-box', '.path', '.about', '.syl', '.unit-picker select', '.wm-custom input', '.dt-card', '.unit-card'];
      return panel.map(function (s) { return D + s; }).join(',') + '{background:#24180f!important;border-color:#47331f!important}'
        + D + '.about-quotes,' + D + '.p-skill .path-h{background:#1a120c!important;border-color:#47331f!important}';
    })()
    + 'html[data-season="thanksgiving"] #mc-bar,html[data-season="thanksgiving"] .tr-hello{background:var(--navy)!important}'
    + 'html[data-season="thanksgiving"] .nav-item.active{background:rgba(232,168,58,.16)!important}'
    + 'html[data-season="thanksgiving"] #mc-bar nav a.here,html[data-season="thanksgiving"] #mc-bar .dd.has-here .dd-t{color:#3b2416!important}';
  if (active.id === 'christmas') css = christmasCss();
  var st = document.createElement('style');
  st.id = 'season-styles';
  st.textContent = css;
  (document.head || root).appendChild(st);

  var GAME_PAGE = /unit\d-(minecart|rails|tank|sputnik|freight|racer|voyage|fleet|crown|urban|empire|hexweb)(\.html)?$/;
  if (active.id === 'christmas') {
    if (!inFrame && !NO_LEAVES.test(location.pathname) && !GAME_PAGE.test(location.pathname)) {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', christmasDecor);
      else christmasDecor();
    }
    return;
  }

  /* ---------- Christmas colors ---------- */
  function christmasCss() {
    var S = 'html[data-season="christmas"]';
    var L = S + ':not([data-theme="dark"])', LM = S + '[data-mc="on"]:not([data-theme="dark"])';
    var D = S + '[data-theme="dark"]';
    var dk = S + '[data-theme="dark"] ';
    var panel = ['.hs-box', '.path', '.about', '.syl', '.unit-picker select', '.wm-custom input', '.dt-card', '.unit-card'];
    return ''
      + L + ',' + LM + '{'
      + '--cream:#f5f7f4;--bg:#f5f7f4;--white:#ffffff;--paper:#eaf1ec;'
      + '--border:#d3e0d7;--border2:#a9c2b1;--line:#d9e5dc;'
      + '--ink:#1b2a22;--mid:#3a4d42;--muted:#62756a;--sky:#eef4f0;'
      + '--red:#b3202a;--red-d:#8c141d;--red-bg:#fbeaea;'
      + '--gold:#a87b0c;--gold-bg:#fdf5dc;--gold-b:#e3c46a;'
      + '--blue:#1f6b3a;--blue-bg:#e6f2ea;'
      + '--navy:#14402c;--coral:#c62f36;--lime:#e9bf4c;}'
      + L + ' body{background-color:var(--cream)}'
      /* dark mode: a deep evergreen night */
      + D + '{'
      + '--cream:#0d1913;--bg:#0d1913;--white:#13241b;--paper:#182d22;'
      + '--border:#284434;--border2:#36584a;--line:#20392c;'
      + '--ink:#08120d;--mid:#d3e2d8;--muted:#9bb3a5;--sky:#162a1f;'
      + '--red:#e0474f;--red-d:#b3202a;--red-bg:rgba(224,71,79,.12);'
      + '--gold-bg:rgba(233,191,76,.10);--blue-bg:rgba(93,176,120,.12);--green-bg:rgba(93,176,120,.10);'
      + '--coral:#e0474f;--lime:#e9bf4c;--navy:#0f2219;--gold:#e9bf4c;--blue:#6cc08a;}'
      + D + ' body{background:#0d1913}'
      + D + ' .sidebar{background:#08120d}'
      + D + ' .hero::before{background:linear-gradient(rgba(13,25,19,.8),rgba(8,18,13,.93))!important}'
      + D + '{--dt-ink:#eaf3ed;--dt-mut:#a9c0b2;--dt-bg:#0d1913;--dt-panel:#13241b;--dt-line:#284434;--dt-sky:#182d22;--dt-miss:#3d5548}'
      + panel.map(function (s) { return dk + s; }).join(',') + '{background:#13241b!important;border-color:#284434!important}'
      + dk + '.about-quotes,' + dk + '.p-skill .path-h{background:#0d1913!important;border-color:#284434!important}'
      /* top bar: evergreen with a thin red and gold candy stripe under it */
      + S + ' #mc-bar,' + S + ' .tr-hello{background:var(--navy)!important}'
      + S + ' #mc-bar{box-shadow:0 3px 0 #c62f36,0 5px 0 #e9bf4c}'
      + S + ' .nav-item.active{background:rgba(233,191,76,.16)!important}'
      + S + ' #mc-bar nav a.here,' + S + ' #mc-bar .dd.has-here .dd-t{color:#14402c!important}'
      /* snowmen */
      + '.xm-snowman{position:absolute;width:36px;height:46px;cursor:pointer;z-index:3;'
      + 'filter:drop-shadow(0 1px 1px rgba(0,0,0,.18));transform-origin:50% 100%;animation:xmBob 4.5s ease-in-out infinite}'
      + '.xm-snowman.xm-out{top:-38px}'
      + '.xm-snowman.xm-in{top:4px;width:28px;height:36px;opacity:.95}'
      + '.xm-snowman.xm-r{right:12px}.xm-snowman.xm-l{left:12px;animation-delay:-2.2s}'
      + '.xm-snowman svg{display:block;width:100%;height:100%}'
      + '@keyframes xmBob{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}'
      /* click a snowman: he melts into a puddle, and a new one pops up on another box */
      + '.xm-snowman.xm-pop{animation:xmPop .55s cubic-bezier(.3,1.5,.5,1),xmBob 4.5s ease-in-out .55s infinite}'
      + '@keyframes xmPop{0%{transform:scale(0)}100%{transform:scale(1)}}'
      + '.xm-snowman.xm-melt{animation:none;cursor:default;pointer-events:none}'
      + '.xm-snowman.xm-melt svg{transform-origin:50% 100%;animation:xmMelt 1.1s ease-in forwards}'
      + '@keyframes xmMelt{0%{transform:none;opacity:1}35%{transform:scale(1.08,.8)}100%{transform:scale(1.5,.06);opacity:.2}}'
      + '.xm-puddle{position:absolute;left:50%;bottom:6px;width:34px;height:7px;margin-left:-17px;border-radius:50%;'
      + 'background:radial-gradient(#e9f3f8,#b7d3e2);opacity:0;animation:xmPuddle 1.9s ease-out forwards}'
      + '@keyframes xmPuddle{0%{opacity:0;transform:scale(.3)}40%{opacity:.95;transform:scale(1)}100%{opacity:0;transform:scale(1.25)}}'
      + '@media (prefers-reduced-motion: reduce){.xm-snowman,.xm-snowman.xm-pop,.xm-snowman.xm-melt svg,.xm-puddle{animation:none}}'
      /* snow piles on top of some boxes */
      + '.xm-pile{position:absolute;top:-10px;width:56px;height:13px;pointer-events:none;z-index:3}'
      + '.xm-pile.xm-pr{right:22%}.xm-pile.xm-pl{left:14%}'
      + '.xm-pile svg{display:block;width:100%;height:100%}'
      /* the tiny igloo and snowball fight under the bottom of the page */
      + '#xm-foot{display:flex;justify-content:center;padding:4px 0 6px;margin:0 auto;clear:both;pointer-events:none}'
      + '#xm-foot svg{width:190px;height:38px;display:block}'
      + '@media print{.xm-snowman,.xm-pile,#xm-snow,#xm-foot{display:none!important}}';
  }

  /* ---------- Christmas decorations ----------
     1. Snowflakes falling behind the page content (fixed canvas, z-index -1).
     2. A small snowman on the top corner of the main boxes. It sits on the
        box's top edge, or just inside the corner when the box clips its
        overflow. Boxes added later (tabs, mounted modules) get one too. */
  function christmasDecor() {
    var BOXES = ['.unit-card', '.dt-card', '.path', '.hs-box', '.about', '.syl', '.news',
      '.video-card', '.igame', '.us-theme', '.cum-units-wrap', '.mt-card', '.faq-item',
      '.card', '.panel', '.box', '.tile'].join(',');
    var SNOWMAN = '<svg viewBox="0 0 30 38" aria-hidden="true">'
      + '<circle cx="15" cy="28.5" r="8.6" fill="#fff" stroke="#b7c7cf" stroke-width=".8"/>'
      + '<circle cx="15" cy="15.5" r="6.2" fill="#fff" stroke="#b7c7cf" stroke-width=".8"/>'
      + '<rect x="9.5" y="1.5" width="11" height="8" rx="1" fill="#1c1c1c"/>'
      + '<rect x="9.5" y="6.6" width="11" height="1.8" fill="#c62f36"/>'
      + '<rect x="7" y="8.8" width="16" height="2.2" rx="1" fill="#1c1c1c"/>'
      + '<circle cx="12.8" cy="14.4" r=".95" fill="#1c1c1c"/><circle cx="17.2" cy="14.4" r=".95" fill="#1c1c1c"/>'
      + '<path d="M15 16.2 L20.5 17.2 L15 18.1 Z" fill="#e8742a"/>'
      + '<rect x="8.6" y="20.2" width="12.8" height="2.6" rx="1.2" fill="#c62f36"/>'
      + '<rect x="17" y="21.4" width="2.6" height="6" rx="1" fill="#a3242b"/>'
      + '<circle cx="15" cy="26.5" r="1" fill="#1c1c1c"/><circle cx="15" cy="30.2" r="1" fill="#1c1c1c"/>'
      + '<path d="M7 25 L2.5 21.5 M3.6 22.4 L2.4 24" stroke="#6b4a2b" stroke-width="1.1" stroke-linecap="round" fill="none"/>'
      + '<path d="M23 25 L27.5 21.5 M26.4 22.4 L27.6 24" stroke="#6b4a2b" stroke-width="1.1" stroke-linecap="round" fill="none"/>'
      + '</svg>';
    var PILE = '<svg viewBox="0 0 56 13" aria-hidden="true">'
      + '<path d="M0 13 C3 8 8 6 12 8 C15 3 24 1 29 5 C34 2 43 3 46 8 C50 6 54 9 56 13 Z" fill="#fff" stroke="#b7c7cf" stroke-width=".7"/>'
      + '<path d="M15 6.5 C19 4.5 22 4.5 25 5.5" stroke="#e6eef2" stroke-width="1" fill="none" stroke-linecap="round"/>'
      + '</svg>';
    var SNOWMEN_MAX = 3, count = 0, men = 0;
    function dress(box) {
      if (box.__xm) return;
      if (box.closest('#se-shell, .mx-full, [inert]')) return;
      if (box.offsetWidth < 170 || box.offsetHeight < 60) return; // too small, or not showing yet
      box.__xm = 1;
      var n = count++, kind = null;
      if (n % 5 === 0 && men < SNOWMEN_MAX) kind = 'man';
      else if (n % 5 === 2 || n % 5 === 4) kind = 'pile';
      if (!kind) return;
      var cs = getComputedStyle(box);
      var clips = cs.overflow !== 'visible' || cs.overflowX !== 'visible' || cs.overflowY !== 'visible';
      if (kind === 'pile' && clips) return; // a pile only sits on top of a box
      if (cs.position === 'static') box.style.position = 'relative';
      var s = document.createElement('span');
      s.setAttribute('aria-hidden', 'true');
      if (kind === 'man') {
        men++;
        addSnowman(box, false);
        return;
      }
      s.className = 'xm-pile ' + (n % 2 ? 'xm-pl' : 'xm-pr');
      s.innerHTML = PILE;
      box.appendChild(s);
    }
    var side = 0;
    function addSnowman(box, pop) {
      var cs = getComputedStyle(box);
      var clips = cs.overflow !== 'visible' || cs.overflowX !== 'visible' || cs.overflowY !== 'visible';
      if (cs.position === 'static') box.style.position = 'relative';
      var s = document.createElement('span');
      s.setAttribute('aria-hidden', 'true');
      s.title = 'Click to melt me';
      s.className = 'xm-snowman ' + (clips ? 'xm-in' : 'xm-out') + ' ' + (side++ % 2 ? 'xm-l' : 'xm-r') + (pop ? ' xm-pop' : '');
      s.innerHTML = SNOWMAN;
      s.addEventListener('click', melt);
      box.__xmMan = s;
      box.appendChild(s);
    }
    function showing(el) {
      var r = el.getBoundingClientRect();
      return r.width >= 170 && r.height >= 60 && !el.closest('#se-shell, .mx-full, [inert]');
    }
    function melt(e) {
      e.preventDefault(); e.stopPropagation(); // a snowman on a link or a button melts instead of opening it
      var s = e.currentTarget, from = s.parentElement;
      if (s.classList.contains('xm-melt')) return;
      s.classList.add('xm-melt');
      var p = document.createElement('span');
      p.className = 'xm-puddle';
      s.appendChild(p);
      // the new one goes on a box without a snowman, one on screen if there is any
      var all = [].filter.call(document.querySelectorAll(BOXES), function (b) { return b !== from && !b.__xmMan && showing(b); });
      var seen = all.filter(function (b) { var r = b.getBoundingClientRect(); return r.bottom > 60 && r.top < innerHeight - 40; });
      var pool = seen.length ? seen : all, to = pool.length ? pool[Math.floor(Math.random() * pool.length)] : from;
      setTimeout(function () {
        if (from.__xmMan === s) from.__xmMan = null;
        s.remove();
        addSnowman(to, true);
      }, 1200);
    }
    var timer = 0;
    function scan() {
      timer = 0;
      var list = document.querySelectorAll(BOXES);
      for (var i = 0; i < list.length; i++) dress(list[i]);
    }
    function later() { if (!timer) timer = setTimeout(scan, 400); }
    scan();
    addEventListener('load', later);
    document.addEventListener('unit:tab', later);
    addEventListener('resize', later);
    try {
      new MutationObserver(function (ms) {
        for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { later(); return; }
      }).observe(document.body, { childList: true, subtree: true });
    } catch (e) {}

    /* tiny igloo and snowball fight, under the last line of the page */
    function footScene() {
      if (document.getElementById('xm-foot')) return;
      var still = false;
      try { still = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
      var D = 'dur="3.2s" repeatCount="indefinite"';
      function anim(s) { return still ? '' : s; }
      function kid(x, dir, coat, hat, armAnim) {
        return '<g>'
          + '<path d="M' + (x - 2) + ' 38 L' + (x - 3) + ' 44 M' + (x + 2) + ' 38 L' + (x + 3) + ' 44" stroke="#33415c" stroke-width="2" stroke-linecap="round"/>'
          + '<line x1="' + x + '" y1="31.5" x2="' + (x - 4 * dir) + '" y2="36" stroke="' + coat + '" stroke-width="1.8" stroke-linecap="round"/>'
          + '<rect x="' + (x - 4) + '" y="30" width="8" height="9" rx="2" fill="' + coat + '"/>'
          + '<circle cx="' + x + '" cy="26.5" r="3.4" fill="#f1c9a5"/>'
          + '<path d="M' + (x - 3.6) + ' 26 A3.6 3.6 0 0 1 ' + (x + 3.6) + ' 26 Z" fill="' + hat + '"/>'
          + '<circle cx="' + x + '" cy="22.3" r="1.2" fill="#fff"/>'
          + '<rect x="' + (x - 3.6) + '" y="29.4" width="7.2" height="1.6" rx=".8" fill="' + hat + '"/>'
          + '<g><line x1="' + x + '" y1="31.5" x2="' + (x + 5 * dir) + '" y2="35" stroke="' + coat + '" stroke-width="1.8" stroke-linecap="round"/>'
          + anim(armAnim) + '</g></g>';
      }
      function rot(x, vals, times) {
        return '<animateTransform attributeName="transform" type="rotate" ' + D
          + ' values="' + vals.split(';').map(function (v) { return v + ' ' + x + ' 31.5'; }).join(';') + '" keyTimes="' + times + '"/>';
      }
      function puff(x) {
        return anim('<g fill="none" stroke="#b7c7cf" stroke-width=".8" opacity="0">'
          + '<circle cx="' + x + '" cy="25" r="3"/><circle cx="' + (x - 3) + '" cy="22" r="1.2"/><circle cx="' + (x + 3) + '" cy="22.5" r="1.2"/>'
          + '<animate attributeName="opacity" ' + D + ' values="0;0;.9;0;0" keyTimes="' + (x < 176 ? '0;0.89;0.9;1;1' : '0;0.39;0.4;0.5;1') + '"/></g>');
      }
      var svg = '<svg viewBox="0 0 250 50" role="img" aria-label="An igloo and two kids having a snowball fight">'
        + '<path d="M0 44 Q30 41 60 44 T125 44 T190 44 T250 44 V50 H0 Z" fill="#fff" stroke="#b7c7cf" stroke-width=".7"/>'
        /* igloo */
        + '<path d="M8 44 A27 25 0 0 1 62 44 Z" fill="#fff" stroke="#9fb8c8" stroke-width=".8"/>'
        + '<path d="M10.5 36H59.5 M14.5 29H55.5 M21.5 23H48.5 M18 36V29 M31 36V29 M44 36V29 M27 29V23 M39 29V23 M24 44V36 M36 44V36" stroke="#c9d7df" stroke-width=".7" fill="none"/>'
        + '<path d="M45 44 V38 A4.5 4.5 0 0 1 54 38 V44 Z" fill="#34495e"/>'
        /* a little pine and a pile of snowballs */
        + '<path d="M92 44 V39.5" stroke="#6b4a2b" stroke-width="1.4"/><path d="M92 22 L86 32 H89 L84.5 40 H99.5 L95 32 H98 Z" fill="#1f6b3a"/><circle cx="92" cy="22" r="1.1" fill="#e9bf4c"/>'
        + '<circle cx="113" cy="43" r="1.6" fill="#fff" stroke="#b7c7cf" stroke-width=".5"/><circle cx="116.4" cy="43" r="1.6" fill="#fff" stroke="#b7c7cf" stroke-width=".5"/><circle cx="114.7" cy="40.4" r="1.6" fill="#fff" stroke="#b7c7cf" stroke-width=".5"/>'
        /* the kids */
        + kid(130, 1, '#c62f36', '#1f6b3a', rot(130, '-150;-40;0;0;-150;-150', '0;0.06;0.15;0.85;0.98;1'))
        + kid(222, -1, '#1f6b3a', '#c62f36', rot(222, '0;0;150;150;40;0;0', '0;0.36;0.47;0.5;0.56;0.65;1'))
        + puff(222) + puff(130)
        /* the snowball */
        + (still ? '' : '<circle r="1.7" fill="#fff" stroke="#9fb8c8" stroke-width=".6">'
          + '<animateMotion ' + D + ' path="M133 24 Q176 2 219 24" keyPoints="0;1;1;0;0" keyTimes="0;0.4;0.5;0.9;1" calcMode="linear"/>'
          + '<animate attributeName="opacity" ' + D + ' values="1;0;1;0" keyTimes="0;0.4;0.5;0.9" calcMode="discrete"/></circle>')
        + '</svg>';
      var box = document.createElement('div');
      box.id = 'xm-foot';
      box.innerHTML = svg;
      var foot = document.querySelector('p.foot'), wrap = document.querySelector('.main-wrap');
      if (foot) foot.parentNode.insertBefore(box, foot.nextSibling);
      else if (wrap) wrap.appendChild(box);
      else if (document.querySelector('main')) document.querySelector('main').appendChild(box);
      else document.body.appendChild(box);
    }
    footScene();

    /* snowfall: click a flake you can see and it melts into a drop, then a
       new flake grows somewhere else on the screen */
    try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) {}
    if (document.getElementById('xm-snow')) return;
    var cv = document.createElement('canvas');
    cv.id = 'xm-snow';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:-1;pointer-events:none';
    document.body.insertBefore(cv, document.body.firstChild);
    var c = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1), Wd = 0, Hd = 0;
    function size() { Wd = innerWidth; Hd = innerHeight; cv.width = Wd * dpr; cv.height = Hd * dpr; }
    size(); addEventListener('resize', size);
    // 25% fewer flakes than before (Eli, 2026-12-13): was max(34, min(80, width / 20)).
    var N = Math.max(26, Math.min(60, Math.round(innerWidth / 27))), flakes = [];
    function make(top) {
      var big = Math.random() < 0.28;
      return { x: Math.random() * Wd, y: top ? -16 - Math.random() * 40 : Math.random() * Hd,
        r: big ? 7 + Math.random() * 5 : 1.8 + Math.random() * 2.6, big: big,
        vy: 0.35 + Math.random() * 0.7, sway: 0.4 + Math.random(), ph: Math.random() * 6.28,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.015, dx: 0, born: 1, melt: 0 };
    }
    for (var i = 0; i < N; i++) flakes.push(make(false));
    function star(x, y, f, r) { // six-armed snowflake
      c.save(); c.translate(x, y); c.rotate(f.rot);
      c.beginPath();
      for (var a = 0; a < 6; a++) {
        c.rotate(Math.PI / 3);
        c.moveTo(0, 0); c.lineTo(0, -r);
        c.moveTo(0, -r * 0.55); c.lineTo(r * 0.3, -r * 0.8);
        c.moveTo(0, -r * 0.55); c.lineTo(-r * 0.3, -r * 0.8);
      }
      c.stroke(); c.restore();
    }
    function drop(x, y, s) { // a little water drop
      c.beginPath(); c.moveTo(x, y - 3.2 * s);
      c.quadraticCurveTo(x + 2.3 * s, y, x, y + 1.6 * s);
      c.quadraticCurveTo(x - 2.3 * s, y, x, y - 3.2 * s); c.fill();
    }
    var raf = 0, last = 0;
    function frame(t) {
      raf = requestAnimationFrame(frame);
      if (t - last < 30) return;
      var dt = last ? Math.min(3, (t - last) / 33) : 1; last = t;
      var dark = root.getAttribute('data-theme') === 'dark';
      var col = dark ? '#ffffff' : '#9fb8c8'; // pale blue-gray shows on snowy paper
      var alpha = dark ? 0.6 : 0.8;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, Wd, Hd);
      c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'round';
      flakes.forEach(function (f, n) {
        if (f.born < 1) f.born = Math.min(1, f.born + 0.04 * dt);
        if (f.melt) {
          f.melt += 0.035 * dt;
          if (f.melt >= 1) { flakes[n] = reborn(); return; }
        } else {
          f.y += f.vy * dt * (f.big ? 0.8 : 1); f.ph += 0.01 * dt; f.rot += f.vr * dt;
          if (f.y > Hd + 16) { flakes[n] = make(true); return; }
        }
        f.dx = f.x + Math.sin(f.ph) * 18 * f.sway;
        var k = f.melt ? Math.max(0, 1 - f.melt * 1.6) : f.born;
        c.globalAlpha = alpha * (f.melt ? 1 - f.melt * 0.5 : f.born);
        c.lineWidth = f.big ? 1.6 : 1.1;
        if (k > 0) {
          if (f.big) star(f.dx, f.y, f, f.r * k);
          else { c.beginPath(); c.arc(f.dx, f.y, f.r * k, 0, 6.283); c.fill(); }
        }
        if (f.melt) { // the drop falls and fades
          c.globalAlpha = alpha * (1 - f.melt);
          drop(f.dx, f.y + f.melt * 26, f.big ? 1.5 : 1.1);
        }
      });
    }
    function reborn() { // a new flake grows somewhere else
      var f = make(false);
      f.y = 30 + Math.random() * Hd * 0.6; f.born = 0;
      return f;
    }
    raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
    });

    /* a flake is clickable only where it shows: not under a box, a picture or a control */
    var CONTROL = 'a,button,input,select,textarea,label,summary,video,iframe,canvas,img,svg,[role=button],[onclick],[contenteditable],[tabindex]';
    function covered(el) {
      for (; el && el !== document.body && el !== root; el = el.parentElement) {
        if (el.id === 'xm-snow') return false;
        if (el.matches && el.matches(CONTROL)) return true;
        var cs = getComputedStyle(el), m = cs.backgroundColor.match(/[\d.]+/g);
        if (cs.backgroundImage !== 'none' || (m && (m.length < 4 || +m[3] > 0.3))) return true;
      }
      return false;
    }
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || (getSelection && String(getSelection()).length)) return;
      if (covered(e.target)) return;
      var best = null, bd = 1e9;
      flakes.forEach(function (f) {
        if (f.melt || f.born < 1) return;
        var d = Math.hypot(f.dx - e.clientX, f.y - e.clientY), reach = Math.max(14, f.r + 8);
        if (d < reach && d < bd) { best = f; bd = d; }
      });
      if (best) best.melt = 0.001;
    });
  }

  if (inFrame || NO_LEAVES.test(location.pathname)) return;

  /* ---------- Background leaves ----------
     A few pie-crust colored maple leaves drift down behind the page content
     (a fixed canvas at z-index -1, so cards and text cover it). Not on the
     full-window game pages, not under reduced motion; pauses in hidden tabs. */
  function bgLeaves() {
    if (GAME_PAGE.test(location.pathname)) return;
    try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) {}
    if (!window.Path2D || document.getElementById('tg-bgleaves')) return;
    var cv = document.createElement('canvas');
    cv.id = 'tg-bgleaves';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:-1;pointer-events:none';
    document.body.insertBefore(cv, document.body.firstChild);
    var c = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1), Wd = 0, Hd = 0;
    var LEAF = new Path2D('M12 2c1 2 2 3 4 3-1 1-1 2 0 3 2 0 3-1 4-1-1 2-1 3 0 5-2 0-3 1-3 2 1 1 2 2 2 3-2 0-4-1-5-1v6h-2v-6c-1 0-3 1-5 1 0-1 1-2 2-3 0-1-1-2-3-2 1-2 1-3 0-5 1 0 2 1 4 1 1-1 1-2 0-3 2 0 3-1 4-3z');
    var LIGHT = ['#e6c99a', '#dcb980', '#ecd5ac', '#d9b077'], DARK = ['#f6e7c8', '#ead2a4', '#e3c28c'];
    function size() { Wd = innerWidth; Hd = innerHeight; cv.width = Wd * dpr; cv.height = Hd * dpr; }
    size(); addEventListener('resize', size);
    var N = Math.max(10, Math.min(22, Math.round(innerWidth / 70))), leaves = [];
    function make(top) {
      return { x: Math.random() * Wd, y: top ? -40 - Math.random() * Hd * 0.3 : Math.random() * Hd, s: 0.7 + Math.random() * 1.1,
        vy: 0.25 + Math.random() * 0.45, sway: 0.6 + Math.random() * 1.2, ph: Math.random() * 6.28, rot: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 0.02, k: Math.floor(Math.random() * 4) };
    }
    for (var i = 0; i < N; i++) leaves.push(make(false));
    var raf = 0, last = 0;
    function frame(t) {
      raf = requestAnimationFrame(frame);
      if (t - last < 30) return; // about 30 fps is plenty for drifting leaves
      var dt = last ? Math.min(3, (t - last) / 33) : 1; last = t;
      var dark = root.getAttribute('data-theme') === 'dark', pal = dark ? DARK : LIGHT;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, Wd, Hd);
      c.globalAlpha = dark ? 0.2 : 0.6;
      leaves.forEach(function (l, n) {
        l.y += l.vy * dt; l.ph += 0.012 * dt; l.rot += l.vr * dt;
        var x = l.x + Math.sin(l.ph) * 30 * l.sway;
        if (l.y > Hd + 40) leaves[n] = make(true);
        c.save();
        c.translate(x, l.y); c.rotate(l.rot + Math.sin(l.ph * 1.3) * 0.4); c.scale(l.s, l.s); c.translate(-12, -12);
        c.fillStyle = pal[l.k % pal.length];
        c.fill(LEAF);
        c.restore();
      });
    }
    raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bgLeaves);
  else bgLeaves();

})();
