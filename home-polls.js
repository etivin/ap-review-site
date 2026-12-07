/* ─────────────────────────────────────────────────────────────
   home-polls.js  Polls Mr. Tivin makes on class-stats.html > Polls (poll-maker.js).

   index.html loads /api/class-stats/polls.js (window.TEACHER_POLLS: the live polls, newest
   first) and then this file, right after the news section and before the carousel script,
   so each poll becomes a slide at the front of the Breaking history carousel.
   A vote goes to the class-stats Worker (POST /vote; one vote per browser, changeable); once
   this browser has voted, the class's percentages show as bars and refresh every 15 s while
   the slide is showing. The pick is kept in localStorage poll_<id>. Off the live site the poll
   still works, without class totals. Styles reuse the Thanksgiving poll's (.tg-opts).
   ───────────────────────────────────────────────────────────── */
(function () {
  var polls = window.TEACHER_POLLS;
  var wrap = document.querySelector('#news .slides');
  if (!polls || !polls.length || !wrap) return;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function base() {
    if (window.CLASS_STATS_URL) return window.CLASS_STATS_URL;
    var h = location.hostname;
    if (/(^|\.)tivinteaches\.com$/.test(h)) return '/api/class-stats';
    if (/ap-review-site\.(pages\.dev|elitivin\.workers\.dev)$/.test(h)) return 'https://tivinteaches.com/api/class-stats';
    return null;
  }
  function who() {
    var id = null;
    try { id = localStorage.getItem('classStatsId'); } catch (e) {}
    if (id && /^[a-z0-9-]{16,40}$/.test(id)) return id;
    id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 14);
    try { localStorage.setItem('classStatsId', id); } catch (e) {}
    return id;
  }
  function refit() { try { window.dispatchEvent(new Event('resize')); } catch (e) {} }

  var st = document.createElement('style');
  st.textContent =
    '.hp-poll .tg-reply{margin-top:12px;min-height:3em;font-size:calc(.82rem*var(--fit,1));font-weight:400;color:#dce3fa}' +
    '.hp-poll .tg-count{margin-top:4px;min-height:1.4em;font-size:calc(.72rem*var(--fit,1));color:var(--lime);font-weight:700;letter-spacing:.02em}' +
    '.hp-poll .hp-q{font-weight:700}';
  document.head.appendChild(st);

  var L = 'ABCDEF';
  var first = wrap.firstElementChild;
  polls.slice().reverse().forEach(function (p) {
    if (!p || !p.id || !p.choices) return;
    var art = document.createElement('article');
    art.className = 'slide tg-slide';
    art.setAttribute('data-poll', p.id);
    var left = p.head || p.msg
      ? '<div class="tg-msg">' + (p.head ? '<h2>' + esc(p.head) + '</h2>' : '') +
        (p.msg ? String(p.msg).split(/\n+/).map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') : '') + '</div>'
      : '<div class="tg-msg"><h2>' + esc(p.q) + '</h2></div>';
    art.innerHTML = left +
      '<aside class="lens hp-poll" aria-label="Class poll">' +
        '<b>' + esc(p.kicker || 'Quick poll') + '</b>' +
        (p.head || p.msg ? '<p class="hp-q">' + esc(p.q) + '</p>' : '') +
        '<div class="tg-opts">' + p.choices.map(function (c, i) {
          return '<button type="button" data-pick="' + esc(c.k) + '" aria-pressed="false"><i>' + L.charAt(i) + '</i><span class="tg-lab">' + esc(c.label) + '</span><span class="tg-pct"></span></button>';
        }).join('') + '</div>' +
        '<p class="tg-reply" aria-live="polite">Tap an answer to vote and see how the class voted. You can change your vote anytime.</p>' +
        '<p class="tg-count"></p>' +
      '</aside>';
    wrap.insertBefore(art, wrap.firstElementChild);
    wire(art, p);
  });
  // the newest poll opens the carousel
  [].forEach.call(wrap.querySelectorAll('.slide.active'), function (s) { s.classList.remove('active'); });
  if (wrap.firstElementChild) wrap.firstElementChild.classList.add('active');
  if (first && first !== wrap.firstElementChild) first.classList.remove('active');

  function wire(art, p) {
    var KEY = 'poll_' + p.id;
    var btns = [].slice.call(art.querySelectorAll('[data-pick]'));
    var reply = art.querySelector('.tg-reply'), count = art.querySelector('.tg-count');
    var replies = {};
    p.choices.forEach(function (c) { replies[c.k] = c.reply || ''; });
    var mine = null, counts = null;
    try { mine = localStorage.getItem(KEY); } catch (e) {}
    if (!(mine in replies)) mine = null;
    function draw() {
      btns.forEach(function (b) {
        var k = b.getAttribute('data-pick'), on = k === mine;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        var pct = b.querySelector('.tg-pct');
        if (mine && counts && counts.n) {
          var v = Math.round(100 * (counts.counts[k] || 0) / counts.n);
          b.style.setProperty('--pct', v + '%'); b.classList.add('shown'); pct.textContent = v + '%';
        } else {
          b.style.removeProperty('--pct'); b.classList.remove('shown'); pct.textContent = '';
        }
      });
      if (mine) reply.textContent = replies[mine] || 'Thanks for voting! You can change your vote anytime.';
      count.textContent = mine && counts && counts.n ? 'Class results: ' + counts.n + (counts.n === 1 ? ' vote' : ' votes') + ' so far, updating live.' : '';
    }
    function got(d) { if (d && d.counts && typeof d.n === 'number') { counts = d; draw(); refit(); } }
    function load() {
      var b = base(); if (!b || !mine) return;
      fetch(b + '/poll?poll=' + encodeURIComponent(p.id), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; }).then(got).catch(function () {});
    }
    function send(pick) {
      var b = base(); if (!b) return;
      fetch(b + '/vote', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ poll: p.id, who: who(), pick: pick }) })
        .then(function (r) { return r.ok ? r.json() : null; }).then(got).catch(function () {});
    }
    draw(); load();
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        var pick = b.getAttribute('data-pick');
        if (pick === mine) return;
        mine = pick;
        try { localStorage.setItem(KEY, pick); } catch (e) {}
        draw(); send(pick); refit();
      });
    });
    setInterval(function () {
      if (document.visibilityState === 'visible' && art.classList.contains('active')) load();
    }, 15000);
  }
})();
