/* ─────────────────────────────────────────────────────────────
   poll-maker.js  "Polls" tab on class-stats.html (teacher only).

   Make a poll (a small label, the question, 2 to 6 choices each with an optional reply shown
   after a student picks it, and an optional heading and message for the left half of the
   slide), put it on the home page or take it off, see the class's votes, delete it.
   Saved in the class-stats Worker (GET /polls/list, POST /polls/save, /polls/delete); live
   polls reach the home page as /api/class-stats/polls.js, shown by home-polls.js as the
   first slides of the news carousel (cached up to a minute). Choice keys (c1, c2...) never
   change once made, so editing a choice's words keeps its votes.
   ───────────────────────────────────────────────────────────── */
(function () {
  var polls = [], root, form = null;
  var L = 'ABCDEF';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function base() { return (window.CLASS_STATS && CLASS_STATS.base()) || 'https://tivinteaches.com/api/class-stats'; }
  function api(path, body) {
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
  function fixDash(s) { return String(s || '').split(String.fromCharCode(8212)).join(String.fromCharCode(8211)); }

  function css() {
    var s = document.createElement('style');
    s.textContent =
      '.pm-card{background:var(--white,#fff);border:1px solid var(--border,#ddd0b8);padding:12px 14px;margin-bottom:12px}' +
      '.pm-card.live{border-left:4px solid #1a6825}' +
      '.pm-card h3{font-size:1rem;font-weight:900;margin:2px 0 8px}' +
      '.pm-kick{font-size:.62rem;font-weight:900;letter-spacing:.16em;text-transform:uppercase;color:var(--muted,#7a7860)}' +
      '.pm-badge{display:inline-block;font-size:.6rem;font-weight:900;letter-spacing:.08em;text-transform:uppercase;padding:2px 7px;margin-left:8px;background:var(--paper,#f3ece0);color:var(--mid,#48483a)}' +
      '.pm-badge.on{background:#e6f2e8;color:#1a6825}' +
      '.pm-bar{display:grid;grid-template-columns:1fr 150px;gap:10px;align-items:center;font-size:.86rem;padding:3px 0}' +
      '.pm-bar span.m{display:block;height:8px;background:var(--border,#ddd0b8)}.pm-bar span.m i{display:block;height:100%;background:var(--red,#b0001c)}' +
      '.pm-card .row{margin-top:10px}.pm-card button{font-size:.6rem;padding:6px 10px}' +
      '.pm-form{background:var(--white,#fff);border:2px solid var(--red,#b0001c);padding:14px 16px;margin-bottom:16px}' +
      '.pm-form input[type=text],.pm-form textarea{width:100%;font:inherit;font-size:.92rem;padding:8px 10px;border:1px solid var(--border2,#b8a478);margin:4px 0 10px;background:var(--white,#fff);color:var(--ink,#1a1a12)}' +
      '.pm-form textarea{min-height:70px}' +
      '.pm-ch{display:grid;grid-template-columns:24px 1fr 1.3fr auto;gap:8px;align-items:center;margin-bottom:6px}' +
      '.pm-ch input{margin:0!important}' +
      '.pm-ch b{color:var(--red,#b0001c)}' +
      '@media(max-width:640px){.pm-ch{grid-template-columns:20px 1fr}.pm-ch .r,.pm-ch button{grid-column:2}}';
    document.head.appendChild(s);
  }

  function draw() {
    var h = '<p class="note">Live polls are the first slides of the news carousel on the home page. Students see the class\'s percentages after they vote, and can change their vote. Changes show within a minute.</p>' +
      '<div class="row" style="margin-bottom:12px"><button type="button" data-pm="new">Make a poll</button></div>';
    if (form) h += formHtml();
    if (!polls.length) h += '<p class="note">No polls yet.</p>';
    polls.forEach(function (p, i) {
      var c = p.counts || { n: 0, counts: {} }, d = p.data;
      h += '<div class="pm-card' + (p.live ? ' live' : '') + '"><div class="pm-kick">' + esc(d.kicker || 'Quick poll') +
        '<span class="pm-badge' + (p.live ? ' on' : '') + '">' + (p.live ? 'On the home page' : 'Not showing') + '</span></div>' +
        '<h3>' + esc(d.q) + '</h3>' +
        d.choices.map(function (ch, j) {
          var n = c.counts[ch.k] || 0, pct = c.n ? Math.round(100 * n / c.n) : 0;
          return '<div class="pm-bar"><span><b>' + L.charAt(j) + '</b> ' + esc(ch.label) + '</span><span><span class="m"><i style="width:' + pct + '%"></i></span>' + pct + '% (' + n + ')</span></div>';
        }).join('') +
        '<p class="note" style="margin:6px 0 0">' + c.n + (c.n === 1 ? ' vote' : ' votes') + ' &middot; made ' + new Date(p.made).toLocaleDateString() + '</p>' +
        '<div class="row"><button type="button" class="ghost" data-act="edit" data-i="' + i + '">Edit</button>' +
        '<button type="button" class="ghost" data-act="live" data-i="' + i + '">' + (p.live ? 'Take off the home page' : 'Put on the home page') + '</button>' +
        '<button type="button" class="ghost" data-act="del" data-i="' + i + '">Delete</button></div></div>';
    });
    root.innerHTML = h;
  }

  function formHtml() {
    var f = form;
    return '<div class="pm-form"><h3 style="margin:0 0 10px;font-size:1rem">' + (f.id ? 'Edit poll' : 'New poll') + '</h3>' +
      '<label>Small label above the question</label><input type="text" data-f="kicker" maxlength="80" value="' + esc(f.kicker) + '" placeholder="Quick poll">' +
      '<label>Question</label><input type="text" data-f="q" maxlength="300" value="' + esc(f.q) + '">' +
      '<label>Choices (2 to 6). The reply is optional: it shows after a student picks that choice.</label>' +
      f.choices.map(function (c, j) {
        return '<div class="pm-ch"><b>' + L.charAt(j) + '</b><input type="text" data-c="' + j + '" data-k="label" maxlength="120" placeholder="Choice" value="' + esc(c.label) + '">' +
          '<input class="r" type="text" data-c="' + j + '" data-k="reply" maxlength="400" placeholder="Reply after picking it (optional)" value="' + esc(c.reply) + '">' +
          '<button type="button" class="ghost" data-pm="rm" data-j="' + j + '"' + (f.choices.length <= 2 ? ' disabled' : '') + '>Remove</button></div>';
      }).join('') +
      (f.choices.length < 6 ? '<button type="button" class="ghost" data-pm="addch">Add a choice</button>' : '') +
      '<p class="note" style="margin-top:12px">Optional: a heading and message for the left half of the slide. Leave them empty and the question shows there instead.</p>' +
      '<label>Heading</label><input type="text" data-f="head" maxlength="200" value="' + esc(f.head) + '">' +
      '<label>Message</label><textarea data-f="msg" maxlength="1500">' + esc(f.msg) + '</textarea>' +
      '<label style="text-transform:none;letter-spacing:0;font-size:.9rem"><input type="checkbox" data-f="live"' + (f.live ? ' checked' : '') + '> Show it on the home page</label>' +
      '<div class="row" style="margin-top:12px"><button type="button" data-pm="save">Save poll</button><button type="button" class="ghost" data-pm="cancel">Cancel</button></div>' +
      '<p class="msg" id="pm-msg"></p></div>';
  }

  function nextKey() {
    var used = {}; form.choices.forEach(function (c) { used[c.k] = 1; });
    (form.keys || []).forEach(function (k) { used[k] = 1; });
    for (var n = 1; n < 100; n++) if (!used['c' + n]) return 'c' + n;
  }
  function open(p) {
    if (p) {
      var d = p.data;
      form = { id: p.id, kicker: d.kicker, q: d.q, head: d.head, msg: d.msg, live: p.live,
        choices: d.choices.map(function (c) { return { k: c.k, label: c.label, reply: c.reply || '' }; }),
        keys: d.choices.map(function (c) { return c.k; }) };
    } else {
      form = { id: null, kicker: 'Quick poll', q: '', head: '', msg: '', live: true,
        choices: [{ k: 'c1', label: '', reply: '' }, { k: 'c2', label: '', reply: '' }], keys: [] };
    }
    draw();
    var el = root.querySelector('.pm-form'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    var q = root.querySelector('[data-f="q"]'); if (q) q.focus();
  }
  function msg(t, bad) { var m = $('pm-msg'); if (m) { m.className = 'msg' + (bad ? ' bad' : ''); m.textContent = t; } }
  function save(btn) {
    var f = form;
    var data = { kicker: fixDash(f.kicker).trim(), q: fixDash(f.q).trim(), head: fixDash(f.head).trim(), msg: fixDash(f.msg).trim(),
      choices: f.choices.map(function (c) { return { k: c.k, label: fixDash(c.label).trim(), reply: fixDash(c.reply).trim() }; }) };
    if (!data.q) return msg('Type the question.', true);
    if (data.choices.some(function (c) { return !c.label; })) return msg('Every choice needs words (or remove the empty one).', true);
    if (/</.test(JSON.stringify(data))) return msg('Please leave out the < character.', true);
    btn.disabled = true; msg('Saving...');
    api('/polls/save', { id: f.id, data: data, live: !!f.live }).then(function () { form = null; return load(); })
      .catch(function (e) { btn.disabled = false; msg(e.message, true); });
  }
  function load() {
    return api('/polls/list').then(function (d) { polls = d.polls || []; draw(); })
      .catch(function (e) { root.innerHTML = '<p class="msg bad">Could not load polls: ' + esc(e.message) + '</p>'; });
  }

  function wire() {
    root.addEventListener('input', function (e) {
      var t = e.target; if (!form) return;
      if (t.dataset.f && t.type !== 'checkbox') form[t.dataset.f] = t.value;
      if (t.dataset.c != null) form.choices[+t.dataset.c][t.dataset.k] = t.value;
    });
    root.addEventListener('change', function (e) {
      var t = e.target; if (form && t.dataset.f === 'live') form.live = t.checked;
    });
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var a = b.dataset.pm;
      if (a === 'new') return open(null);
      if (a === 'cancel') { form = null; return draw(); }
      if (a === 'addch') { form.choices.push({ k: nextKey(), label: '', reply: '' }); return draw(); }
      if (a === 'rm') { form.choices.splice(+b.dataset.j, 1); return draw(); }
      if (a === 'save') return save(b);
      var p = polls[+b.dataset.i]; if (!p) return;
      if (b.dataset.act === 'edit') return open(p);
      if (b.dataset.act === 'live') {
        b.disabled = true;
        api('/polls/save', { id: p.id, data: p.data, live: !p.live }).then(load).catch(function (err) { b.disabled = false; b.textContent = err.message; });
      }
      if (b.dataset.act === 'del') {
        if (!confirm('Delete this poll and all of its votes? This cannot be undone. (To keep the votes, use "Take off the home page" instead.)')) return;
        b.disabled = true;
        api('/polls/delete', { id: p.id }).then(load).catch(function (err) { b.disabled = false; b.textContent = err.message; });
      }
    });
  }

  function initTab() {
    var tabs = document.querySelector('.tabs');
    if (!tabs || $('tab-polls')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'tab'; b.dataset.tab = 'tab-polls'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', 'false');
    b.textContent = 'Polls';
    tabs.appendChild(b);
    root = document.createElement('div');
    root.id = 'tab-polls'; root.className = 'hidden';
    var board = $('tab-board');
    board.parentNode.insertBefore(root, board.nextSibling);
    wire();
    b.addEventListener('click', function () {
      document.querySelectorAll('.tabs .tab').forEach(function (x) {
        var on = x === b;
        x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false');
        var pn = $(x.dataset.tab); if (pn) pn.classList.toggle('hidden', !on);
      });
      root.innerHTML = '<p class="note">Loading...</p>';
      load();
    });
  }

  function init() { css(); initTab(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
