/* ─────────────────────────────────────────────────────────────
   card-maker.js  "Flashcards" tab on class-stats.html (teacher only), also opened from the
   site editor (site-editor.js: "Edit this card" on a unit's Flashcards tab).

   Lists a unit's cards (flashcard-data.js, which this page loads without cards.js, so it is
   the original deck) with Mr. Tivin's changes on top, from the class-stats Worker
   (GET /cards/list). Edit or remove an original card, add a new one, put a removed card back,
   or undo a change. Saves go live right away (POST /cards/save, /cards/undo); students' pages
   load /api/class-stats/cards.js right after flashcard-data.js (cached up to a minute).
   A card's review id comes from its term, so changing a term starts that card fresh.
   ───────────────────────────────────────────────────────────── */
(function () {
  var custom = [], loaded = false;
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
      '.cm .row{margin-bottom:10px}' +
      '.cm-list{width:100%;border-collapse:collapse;background:var(--white,#fff);border:1px solid var(--border,#ddd0b8);font-size:.86rem}' +
      '.cm-list td{padding:7px 9px;border-bottom:1px solid var(--border,#ddd0b8);vertical-align:top;text-align:left}' +
      '.cm-list td.t{white-space:nowrap;color:var(--muted,#7a7860);font-size:.76rem}' +
      '.cm-list td.term{font-weight:900;min-width:120px}' +
      '.cm-list td.b{white-space:nowrap;text-align:right}' +
      '.cm-list tr.off td{opacity:.5}' +
      '.cm-list button{font-size:.58rem;padding:5px 8px;margin-left:4px}' +
      '.cm-tag{display:inline-block;font-size:.6rem;font-weight:900;letter-spacing:.08em;text-transform:uppercase;padding:2px 6px;margin-left:6px;vertical-align:middle;background:var(--paper,#f3ece0);color:var(--mid,#48483a)}' +
      '.cm-tag.new{background:#e6f2e8;color:#1a6825}.cm-tag.chg{background:#fff4d6;color:#7a5600}.cm-tag.off{background:#fdf1f3;color:#850015}' +
      '.cm-form{background:var(--white,#fff);border:2px solid var(--red,#b0001c);padding:14px 16px;margin-bottom:14px}' +
      '.cm-form textarea,.cm-form input[type=text]{width:100%;font:inherit;font-size:.92rem;padding:8px 10px;border:1px solid var(--border2,#b8a478);margin:4px 0 10px;background:var(--white,#fff);color:var(--ink,#1a1a12)}' +
      '.cm-form textarea{min-height:90px}' +
      '.cm-orig{font-size:.82rem;color:var(--mid,#48483a);background:var(--paper,#f3ece0);padding:8px 10px;margin-bottom:10px}' +
      '.cm-count{font-size:.82rem;color:var(--muted,#7a7860)}';
    document.head.appendChild(s);
  }

  function topics(u) {
    var seen = {}, out = [];
    var m = window.APWH_MCQ && APWH_MCQ.units[u];
    (m ? m.topics : []).forEach(function (t) { if (/^\d\.\d+$/.test(t.id) && !seen[t.id]) { seen[t.id] = 1; out.push([t.id, t.id + ': ' + t.name]); } });
    ((window.FC_DATA || {})[u] || []).forEach(function (r) { if (!seen[r[0]]) { seen[r[0]] = 1; out.push([r[0], r[0]]); } });
    out.sort(function (a, b) { return parseFloat(a[0].split('.')[1]) - parseFloat(b[0].split('.')[1]); });
    return out;
  }

  // The deck as students see it: originals with changes, then new cards.
  function deck(u) {
    var mine = custom.filter(function (c) { return c.unit === u; });
    var byBase = {};
    mine.forEach(function (c) { if (c.data.b) byBase[c.data.b] = c; });
    var out = [];
    ((window.FC_DATA || {})[u] || []).forEach(function (r) {
      var c = byBase[r[1]];
      out.push({ orig: r, c: c, t: c ? c.data.t : r[0], term: c ? c.data.term : r[1], def: c ? c.data.def : r[2],
        off: !!(c && c.hidden), kind: c ? (c.hidden ? 'off' : 'chg') : '' });
    });
    mine.forEach(function (c) {
      if (c.data.b) return;
      out.push({ orig: null, c: c, t: c.data.t, term: c.data.term, def: c.data.def, off: c.hidden, kind: c.hidden ? 'off' : 'new' });
    });
    return out;
  }

  // One card panel: dashboard tab or the editor's pop-up. opts: {unit, edit (term), onSaved}
  function render(root, opts) {
    opts = opts || {};
    var st = { unit: opts.unit || 1, q: '', topic: '', showOff: false, form: null };
    root.classList.add('cm');
    root.innerHTML = '<p class="note">Loading cards...</p>';
    function draw() {
      var u = st.unit, list = deck(u);
      var shown = list.filter(function (x) {
        if (x.off && !st.showOff) return false;
        if (st.topic && x.t !== st.topic) return false;
        if (st.q) { var q = st.q.toLowerCase(); if ((x.term + ' ' + x.def).toLowerCase().indexOf(q) < 0) return false; }
        return true;
      });
      var units = Object.keys(window.FC_UNITS || {});
      var h = '<div class="row panel">' +
        '<label>Unit</label><select data-cm="unit">' + units.map(function (k) { return '<option value="' + k + '"' + (+k === u ? ' selected' : '') + '>Unit ' + k + ': ' + esc(FC_UNITS[k]) + '</option>'; }).join('') + '</select>' +
        '<label>Topic</label><select data-cm="topic"><option value="">All</option>' + topics(u).map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === st.topic ? ' selected' : '') + '>' + esc(t[1]) + '</option>'; }).join('') + '</select>' +
        '<input type="search" data-cm="q" placeholder="Search cards" value="' + esc(st.q) + '" style="flex:1;min-width:140px">' +
        '<button type="button" data-cm="add">Add a card</button></div>';
      if (st.form) h += formHtml(st.form);
      var live = list.filter(function (x) { return !x.off; }).length;
      h += '<p class="cm-count">' + live + ' cards in Unit ' + u + ' for students' +
        ' &middot; <label style="text-transform:none;letter-spacing:0;font-weight:400"><input type="checkbox" data-cm="off"' + (st.showOff ? ' checked' : '') + '> show removed cards</label></p>';
      h += '<table class="cm-list"><tbody>' + (shown.length ? shown.map(function (x) {
        var i = list.indexOf(x);
        return '<tr class="' + (x.off ? 'off' : '') + '"><td class="t">' + esc(x.t) + '</td><td class="term">' + esc(x.term) +
          (x.kind === 'new' ? '<span class="cm-tag new">Yours</span>' : x.kind === 'chg' ? '<span class="cm-tag chg">Changed</span>' : x.kind === 'off' ? '<span class="cm-tag off">Removed</span>' : '') +
          '</td><td>' + esc(x.def) + '</td><td class="b">' +
          (x.off ? '<button type="button" class="ghost" data-act="back" data-i="' + i + '">Put back</button>'
                 : '<button type="button" class="ghost" data-act="edit" data-i="' + i + '">Edit</button><button type="button" class="ghost" data-act="off" data-i="' + i + '">Remove</button>') +
          '</td></tr>';
      }).join('') : '<tr><td>No cards match.</td></tr>') + '</tbody></table>';
      root.innerHTML = h;
      root.__list = list;
      if (st.form && st.form.focus) { var f = root.querySelector('[data-f="term"]'); if (f) f.focus(); st.form.focus = false; }
    }
    function formHtml(f) {
      var x = f.x;
      return '<div class="cm-form"><h3 style="margin:0 0 8px;font-size:1rem">' + (x ? 'Edit card' : 'New card for Unit ' + st.unit) + '</h3>' +
        (x && x.orig ? '<div class="cm-orig"><b>Original:</b> ' + esc(x.orig[1]) + ': ' + esc(x.orig[2]) + '</div>' : '') +
        '<label>Topic</label><br><select data-f="t">' + topics(st.unit).map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === f.t ? ' selected' : '') + '>' + esc(t[1]) + '</option>'; }).join('') + '</select><br><br>' +
        '<label>Term</label><input type="text" data-f="term" maxlength="120" value="' + esc(f.term) + '">' +
        '<label>Definition</label><textarea data-f="def" maxlength="1200">' + esc(f.def) + '</textarea>' +
        (x && x.orig ? '<p class="note">Changing the term starts this card fresh for students (their past ratings stay under the old term).</p>' : '') +
        '<div class="row"><button type="button" data-cm="save">Save card</button><button type="button" class="ghost" data-cm="cancel">Cancel</button>' +
        (x && x.orig && x.c ? '<button type="button" class="ghost" data-cm="undo">Go back to the original</button>' : '') +
        '</div><p class="msg" data-cm="msg"></p></div>';
    }
    function openForm(x) {
      var ts = topics(st.unit);
      st.form = x ? { x: x, t: x.t, term: x.term, def: x.def, focus: true }
                  : { x: null, t: st.topic || (ts[0] && ts[0][0]) || st.unit + '.1', term: '', def: '', focus: true };
      draw();
      var f = root.querySelector('.cm-form'); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'nearest' });
    }
    function msg(t, bad) { var m = root.querySelector('[data-cm="msg"]'); if (m) { m.className = 'msg' + (bad ? ' bad' : ''); m.textContent = t; } }
    function save(x, data, hidden) {
      var body = { unit: st.unit, data: data, hidden: !!hidden };
      if (x && x.c) body.slot = x.c.slot;
      return api('/cards/save', body);
    }
    function reload(note) {
      return api('/cards/list').then(function (d) {
        custom = d.cards || []; loaded = true; draw();
        if (note && opts.onSaved) opts.onSaved(note);
      });
    }
    root.addEventListener('input', function (e) {
      var t = e.target;
      if (t.dataset.cm === 'q') { st.q = t.value; var pos = t.selectionStart; draw(); var n = root.querySelector('[data-cm="q"]'); n.focus(); n.setSelectionRange(pos, pos); }
      if (t.dataset.f && st.form) st.form[t.dataset.f] = t.value;
    });
    root.addEventListener('change', function (e) {
      var t = e.target;
      if (t.dataset.cm === 'unit') { st.unit = +t.value; st.topic = ''; st.form = null; draw(); }
      else if (t.dataset.cm === 'topic') { st.topic = t.value; draw(); }
      else if (t.dataset.cm === 'off') { st.showOff = t.checked; draw(); }
      else if (t.dataset.f && st.form) st.form[t.dataset.f] = t.value;
    });
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !root.contains(b)) return;
      var list = root.__list || [];
      if (b.dataset.cm === 'add') return openForm(null);
      if (b.dataset.cm === 'cancel') { st.form = null; return draw(); }
      if (b.dataset.cm === 'save') {
        var f = st.form, term = fixDash(f.term).trim(), def = fixDash(f.def).trim();
        if (!term || !def) return msg('Type a term and a definition.', true);
        if (/</.test(term + def)) return msg('Please leave out the < character.', true);
        var dup = deck(st.unit).filter(function (y) { return !y.off && y !== f.x && y.term.toLowerCase() === term.toLowerCase(); })[0];
        if (dup && !b.dataset.again) { b.dataset.again = '1'; return msg('Unit ' + st.unit + ' already has a card called "' + dup.term + '". Click Save again to keep both.', true); }
        var data = { t: f.t, term: term, def: def };
        if (f.x && f.x.orig) data.b = f.x.orig[1];
        b.disabled = true; msg('Saving...');
        save(f.x, data, false).then(function () { st.form = null; return reload('Card saved. Students see it within a minute.'); })
          .catch(function (err) { b.disabled = false; msg(err.message, true); });
        return;
      }
      if (b.dataset.cm === 'undo') {
        var x0 = st.form.x; b.disabled = true;
        api('/cards/undo', { unit: st.unit, slot: x0.c.slot }).then(function () { st.form = null; return reload('Card is back to the original.'); })
          .catch(function (err) { b.disabled = false; msg(err.message, true); });
        return;
      }
      var x = list[+b.dataset.i]; if (!x) return;
      if (b.dataset.act === 'edit') return openForm(x);
      if (b.dataset.act === 'off' || b.dataset.act === 'back') {
        var d2 = { t: x.t, term: x.term, def: x.def };
        if (x.orig) d2.b = x.orig[1];
        b.disabled = true;
        save(x, d2, b.dataset.act === 'off').then(function () { return reload(b.dataset.act === 'off' ? 'Card removed for students.' : 'Card is back.'); })
          .catch(function (err) { b.disabled = false; b.textContent = err.message; });
      }
    });
    var start = function () {
      if (opts.edit) {
        var x = deck(st.unit).filter(function (y) { return y.term === opts.edit; })[0];
        if (x) { st.q = ''; openForm(x); return; }
      }
      if (opts.add) { openForm(null); return; }
      draw();
    };
    if (loaded) start();
    else api('/cards/list').then(function (d) { custom = d.cards || []; loaded = true; start(); })
      .catch(function (e) { root.innerHTML = '<p class="msg bad">Could not load your cards: ' + esc(e.message) + '</p>'; });
  }

  function initTab() {
    var tabs = document.querySelector('.tabs');
    if (!tabs || $('tab-cards')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'tab'; b.dataset.tab = 'tab-cards'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', 'false');
    b.textContent = 'Flashcards';
    tabs.appendChild(b);
    var pane = document.createElement('div');
    pane.id = 'tab-cards'; pane.className = 'hidden';
    pane.innerHTML = '<p class="note">Edit any card, add new ones or remove some. Changes go live right away; students see them within a minute.</p><p class="msg" id="cm-note"></p><div id="cm-root"></div>';
    var board = $('tab-board');
    board.parentNode.insertBefore(pane, board.nextSibling);
    var mounted = false;
    b.addEventListener('click', function () {
      document.querySelectorAll('.tabs .tab').forEach(function (x) {
        var on = x === b;
        x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false');
        var p = $(x.dataset.tab); if (p) p.classList.toggle('hidden', !on);
      });
      if (!mounted) { mounted = true; loaded = false; render($('cm-root'), { unit: window.CLASS_UNIT || 4, onSaved: function (t) { $('cm-note').textContent = t; } }); }
    });
    document.querySelectorAll('.tabs .tab').forEach(function (x) {
      if (x !== b) x.addEventListener('click', function () { pane.classList.add('hidden'); b.classList.remove('on'); b.setAttribute('aria-selected', 'false'); });
    });
  }

  function init() { css(); initTab(); }
  window.CARDMAKER = { render: render };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
