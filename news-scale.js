/* news-scale.js: agree/disagree scale polls on the home page news slides.
   Markup: <div class="lk-poll" data-poll="id"><p class="lk-q">statement</p></div>
   The script draws a line with 7 stops (Strongly disagree to Strongly agree). A tap places
   "You" on the line and sends the vote to the class-stats Worker (POST /vote, keys "1" to "7";
   the id must be listed in the Worker's POLLS). Once the student has voted, the class average
   shows as a marker on the same line, with a small bar over each stop for how many picked it,
   refreshed every 15 s while the slide is showing. Pick kept in localStorage scale_<id>.
   Off the live site (or if the Worker fails) the line still works, without the class average. */
(function () {
  var LABELS = ['Strongly disagree', 'Disagree', 'Somewhat disagree', 'Neutral', 'Somewhat agree', 'Agree', 'Strongly agree'];

  var css = '' +
    '.lk-poll{margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,.18)}' +
    '.lk-poll .norm{display:inline-block;background:var(--lime,#d8ff3d);color:var(--navy,#0b1130);font-weight:700;font-size:calc(.58rem*var(--fit,1));letter-spacing:.05em;text-transform:uppercase;padding:1px 7px;margin-right:6px;vertical-align:baseline}' +
    '.lk-poll .lk-q{margin:0;color:#fff;font-size:calc(.86rem*var(--fit,1));font-weight:700;line-height:1.45}' +
    '.lk-wrap{position:relative;margin:30px 10px 0;height:calc(66px*var(--fit,1))}' +
    '.lk-track{position:absolute;left:0;right:0;top:calc(40px*var(--fit,1));height:4px;background:linear-gradient(90deg,#ff684c,#8a93b8 50%,#7aa2ff);border-radius:2px}' +
    '.lk-stop{position:absolute;top:calc(42px*var(--fit,1));width:30px;height:30px;margin:-15px 0 0 -15px;padding:0;border-radius:50%;' +
      'border:2px solid rgba(255,255,255,.75);background:var(--navy,#0b1130);cursor:pointer;transition:transform .15s,background .2s,border-color .2s}' +
    '.lk-stop::after{content:"";position:absolute;inset:7px;border-radius:50%;background:rgba(255,255,255,.35)}' +
    '.lk-stop:hover{transform:scale(1.15);border-color:var(--lime,#d8ff3d)}' +
    '.lk-stop:focus-visible{outline:2px solid var(--lime,#d8ff3d);outline-offset:3px}' +
    '.lk-stop.on{background:var(--lime,#d8ff3d);border-color:var(--lime,#d8ff3d);transform:scale(1.2)}' +
    '.lk-stop.on::after{background:var(--navy,#0b1130);inset:9px}' +
    '.lk-bar{position:absolute;bottom:calc(100% - 23px*var(--fit,1));width:14px;margin-left:-7px;height:0;background:rgba(255,255,255,.28);transition:height .6s ease}' +
    '.lk-you{position:absolute;top:calc(-14px*var(--fit,1));transform:translateX(-50%);font:900 calc(.62rem*var(--fit,1)) Lato,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--lime,#d8ff3d);white-space:nowrap;pointer-events:none}' +
    '.lk-avg{position:absolute;top:calc(24px*var(--fit,1));height:calc(36px*var(--fit,1));width:0;border-left:3px solid #fff;transform:translateX(-1.5px);transition:left .7s cubic-bezier(.22,.61,.36,1);pointer-events:none;box-shadow:0 0 0 1px rgba(11,17,48,.6)}' +
    '.lk-avg span{position:absolute;top:100%;left:0;transform:translateX(-50%);margin-top:3px;font:900 calc(.6rem*var(--fit,1)) Lato,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff;white-space:nowrap;background:rgba(11,17,48,.85);padding:1px 5px}' +
    '.lk-ends{display:flex;justify-content:space-between;gap:10px;margin:16px 0 0;font-size:calc(.6rem*var(--fit,1));letter-spacing:.06em;text-transform:uppercase;color:#b8c2ea}' +
    '.lk-ends span:nth-child(2){color:#8a93b8;text-align:center}.lk-ends span:last-child{text-align:right}' +
    '.lk-note{margin:8px 0 0;min-height:2.9em;font-size:calc(.74rem*var(--fit,1));line-height:1.45;color:#dce3fa}' +
    '.lk-note b{color:var(--lime,#d8ff3d);font-size:inherit;text-transform:none;letter-spacing:0}' +
    '@media(prefers-reduced-motion:reduce){.lk-stop,.lk-bar,.lk-avg{transition:none}}';
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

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
  function pos(v) { return ((v - 1) / 6 * 100) + '%'; }
  function refit() { try { window.dispatchEvent(new Event('resize')); } catch (e) {} }

  function mount(el) {
    var id = el.getAttribute('data-poll');
    var q = el.querySelector('.lk-q');
    var key = 'scale_' + id, mine = null, counts = null;
    try { mine = parseInt(localStorage.getItem(key), 10) || null; } catch (e) {}
    if (!(mine >= 1 && mine <= 7)) mine = null;

    var wrap = document.createElement('div');
    wrap.className = 'lk-wrap';
    wrap.setAttribute('role', 'radiogroup');
    wrap.setAttribute('aria-label', (q ? q.textContent.replace(/^Normative\s*/, '') : 'Poll') + ' Pick a point from strongly disagree to strongly agree.');
    wrap.innerHTML = '<div class="lk-track"></div>';
    var bars = [], stops = [];
    for (var v = 1; v <= 7; v++) {
      var bar = document.createElement('i');
      bar.className = 'lk-bar';
      bar.style.left = pos(v);
      wrap.appendChild(bar); bars.push(bar);
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'lk-stop';
      b.style.left = pos(v);
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', LABELS[v - 1]);
      b.title = LABELS[v - 1];
      b.setAttribute('data-v', v);
      wrap.appendChild(b); stops.push(b);
    }
    var you = document.createElement('span');
    you.className = 'lk-you'; you.textContent = 'You';
    var avg = document.createElement('div');
    avg.className = 'lk-avg'; avg.innerHTML = '<span>Class avg</span>';
    wrap.appendChild(you); wrap.appendChild(avg);
    var ends = document.createElement('div');
    ends.className = 'lk-ends';
    ends.innerHTML = '<span>Strongly disagree</span><span>Neutral</span><span>Strongly agree</span>';
    var note = document.createElement('p');
    note.className = 'lk-note';
    note.setAttribute('aria-live', 'polite');
    el.appendChild(wrap); el.appendChild(ends); el.appendChild(note);

    function draw() {
      stops.forEach(function (b, k) {
        var on = mine === k + 1;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.tabIndex = (on || (!mine && k === 3)) ? 0 : -1;
      });
      you.style.display = mine ? '' : 'none';
      if (mine) you.style.left = pos(mine);
      var n = counts ? counts.n : 0, sum = 0, max = 0;
      if (mine && n) {
        for (var v = 1; v <= 7; v++) {
          var c = counts.counts[String(v)] || 0;
          sum += c * v; if (c > max) max = c;
        }
        bars.forEach(function (bar, k) {
          var c = counts.counts[String(k + 1)] || 0;
          bar.style.height = max ? (Math.round(18 * c / max)) + 'px' : '0';
        });
        var a = sum / n;
        avg.style.display = '';
        avg.style.left = pos(a);
        note.innerHTML = 'You: <b>' + LABELS[mine - 1] + '</b>. Class average: <b>' + a.toFixed(1) + ' of 7</b> (' +
          LABELS[Math.round(a) - 1].toLowerCase() + ') from ' + n + (n === 1 ? ' vote' : ' votes') + ', updating live.';
      } else {
        avg.style.display = 'none';
        bars.forEach(function (bar) { bar.style.height = '0'; });
        note.innerHTML = mine
          ? 'You: <b>' + LABELS[mine - 1] + '</b>. ' + (base() ? 'Loading the class average&hellip;' : 'The class average shows on tivinteaches.com.')
          : 'Tap a point on the line to place yourself, then see where the class lands on average. You can move anytime.';
      }
    }
    function got(d) { if (d && d.counts && typeof d.n === 'number') { counts = d; draw(); } }
    function load() {
      var u = base(); if (!u || !mine) return;
      fetch(u + '/poll?poll=' + encodeURIComponent(id), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; }).then(got).catch(function () {});
    }
    function send(v) {
      var u = base(); if (!u) return;
      fetch(u + '/vote', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ poll: id, who: who(), pick: String(v) }) })
        .then(function (r) { return r.ok ? r.json() : null; }).then(got).catch(function () {});
    }
    function pick(v) {
      if (v === mine) return;
      mine = v;
      try { localStorage.setItem(key, String(v)); } catch (e) {}
      draw(); send(v); refit();
    }
    stops.forEach(function (b) {
      b.addEventListener('click', function () { pick(+b.getAttribute('data-v')); });
    });
    wrap.addEventListener('keydown', function (e) {
      var d = (e.key === 'ArrowRight' || e.key === 'ArrowUp') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowDown') ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      var v = Math.min(7, Math.max(1, (mine || 4) + (mine ? d : 0)));
      pick(v); stops[v - 1].focus();
    });
    draw(); load();
    setInterval(function () {
      var s = el.closest('.slide');
      if (document.visibilityState === 'visible' && (!s || s.classList.contains('active'))) load();
    }, 15000);
  }

  [].forEach.call(document.querySelectorAll('.lk-poll[data-poll]'), mount);
})();
