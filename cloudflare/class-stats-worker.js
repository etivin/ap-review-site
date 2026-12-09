/* Class stats + teacher questions: Cloudflare Worker + D1 database behind
   tivinteaches.com/api/class-stats. NOT part of the GitHub Pages site: paste this into
   the Cloudflare dashboard (Workers & Pages > class-stats > Edit code). Setup and the
   database schema: cloudflare/README.md.

   Class stats: each browser makes a random id (class-stats.js) and sends
   { id, pick, ok, who } when it answers a bank question. Only the first answer from each
   browser to each question is kept. Nothing personal is stored.

   Teacher questions: MCQs typed in on class-stats.html, each placed in one of the unit's
   AP topics (data.t). They are served as a script (custom.js) that every unit page loads
   right after mcq-bank.js; it puts each question into its topic at index 1000 + slot, so
   it never collides with bank questions (which fill 0..n-1) and its id u{unit}_{topic}_{idx}
   never shifts. Removing one only hides it. An optional walkthrough (data.w: the
   plain-English Work it steps, same fields as walkthrough-data.js) goes into WALKTHROUGH.

   Routes (teacher routes need header X-Teacher-Code = TEACHER_CODE; 20 wrong codes an hour
   from one network locks that network out of every code check for the hour)
     POST /api/class-stats/unlock         {code} checks the teacher code for the Teacher unlock buttons
     POST /api/class-stats/answer         save one answer, reply with that question's totals
     GET  /api/class-stats/q?id=u4_4.1_0  totals for one question
     GET  /api/class-stats/report         every question's totals (teacher); ?days=7 counts only the last 7 days
     GET  /api/class-stats/custom.js      teacher questions as a script (public)
     GET  /api/class-stats/custom/list    every teacher question, hidden ones too (teacher)
     POST /api/class-stats/custom/save    {unit, slot?, data} add (no slot) or edit (teacher)
     POST /api/class-stats/custom/hide    {unit, slot, hidden} hide or show again (teacher)
     POST /api/class-stats/score          {game, score, who} keep this browser's best, reply with the top 5
     GET  /api/class-stats/scores?game=x  the top 5 scores (numbers only)
     GET  /api/class-stats/board/list     top 5 per game with browser ids (teacher)
     POST /api/class-stats/board/remove   {game, who} delete a score (teacher)
     POST /api/class-stats/vote           {poll, who, pick} save or change this browser's vote, reply with counts
     GET  /api/class-stats/poll?poll=x    vote counts for one home page poll
     GET  /api/class-stats/edits.js       published site edits as a script (public; site-edits.js applies them)
     GET  /api/class-stats/edits/list     every page's published edits (teacher)
     POST /api/class-stats/edits/save     {page, data} publish one page's edits; {} clears them (teacher)
     GET  /api/class-stats/edits/history?page=x  that page's last 30 publishes (teacher)
     GET  /api/class-stats/polls.js       teacher polls on the home page, as a script (public; home-polls.js)
     GET  /api/class-stats/polls/list     every teacher poll with its vote counts (teacher)
     POST /api/class-stats/polls/save     {id?, data, live} make (no id) or edit a poll (teacher)
     POST /api/class-stats/polls/delete   {id} delete a poll and its votes (teacher)
     GET  /api/class-stats/cards.js       teacher flashcards and card changes, as a script (public)
     GET  /api/class-stats/cards/list     every teacher card, hidden ones too (teacher)
     POST /api/class-stats/cards/save     {unit, slot?, data, hidden} add or change a card (teacher)
     POST /api/class-stats/cards/undo     {unit, slot} drop a change to an original card (teacher)
   Site edits (tables site_edits and site_edits_hist, made on first use): one row per page
   ("*" = colors and fonts for the whole site), made in the site editor on class-stats.html.
   Racing-game leaderboards (table scores, made on first use): one row per browser per game,
   its best score. Nothing personal; students see only the numbers.
   Home page polls (table poll_votes, made on first use): one row per browser per poll.
   Teacher polls (table polls) are made on class-stats.html > Polls; fixed ones stay in POLLS.
   Teacher flashcards (table custom_cards, made on first use): class-stats.html > Flashcards.

   Bindings: DB (D1 database "class-stats"), TEACHER_CODE (Secret). */

const ORIGINS = [
  /^https:\/\/(www\.)?tivinteaches\.com$/,
  /^https:\/\/[a-z0-9-]+\.ap-review-site\.pages\.dev$/,
  /^https:\/\/ap-review-site\.pages\.dev$/,
  /^https:\/\/ap-review-site\.elitivin\.workers\.dev$/
];
const QID = /^u[1-9]_[0-9.]+_\d{1,4}$/;
const WHO = /^[a-z0-9-]{16,40}$/;
const PER_WHO_DAY = 400;
const TOPIC_NAME = "Mr. Tivin's Questions";   // only for a question saved without a topic
const TOPIC = /^[1-9]\.\d{1,2}$/;
const IDX0 = 1000;                            // teacher questions sit at index 1000 + slot
const TYPES = ["bestillustrates", "context", "causation", "purpose", "similar"];
const SRC_TAGS = ["WHO", "WHEN", "WHERE", "WHAT", "WHY"];
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
const NL = String.fromCharCode(10);   // newline and backslash, written this way so the
const BS = String.fromCharCode(92);   // code survives being typed into the dashboard editor

function cors(req) {
  const o = req.headers.get("Origin") || "";
  const h = { "Vary": "Origin" };
  if (ORIGINS.some(r => r.test(o))) {
    h["Access-Control-Allow-Origin"] = o;
    h["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type, X-Teacher-Code";
  }
  return h;
}

function json(req, body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors(req) }
  });
}

async function totals(env, qid) {
  const { results } = await env.DB.prepare(
    "SELECT pick, COUNT(*) AS n, SUM(ok) AS r FROM answers WHERE qid = ? GROUP BY pick"
  ).bind(qid).all();
  const picks = [0, 0, 0, 0, 0];
  let n = 0, right = 0;
  for (const row of results) {
    if (row.pick >= 0 && row.pick < 5) picks[row.pick] = row.n;
    n += row.n; right += row.r || 0;
  }
  return { id: qid, n, right, picks };
}

// Constant-time compare, so the code can't be guessed one letter at a time.
function same(a, b) {
  const x = new TextEncoder().encode(a || ""), y = new TextEncoder().encode(b || "");
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0 && x.length > 0;
}


/* Wrong-code limit: each network (CF-Connecting-IP) gets FAIL_MAX wrong codes per
   FAIL_WINDOW on any teacher route or /unlock, then every try is refused until the window
   passes. The code is never in the site's files, so this is the only place to guess it. */
const FAIL_MAX = 20;   // the whole school may share one IP, so not too low
const FAIL_WINDOW = 60 * 60 * 1000;
function ipOf(req) { return req.headers.get("CF-Connecting-IP") || "?"; }
async function failTable(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS code_fails (ip TEXT NOT NULL, ts INTEGER NOT NULL)").run();
}
async function tooMany(req, env) {
  await failTable(env);
  const r = await env.DB.prepare("SELECT COUNT(*) AS c FROM code_fails WHERE ip = ? AND ts > ?")
    .bind(ipOf(req), Date.now() - FAIL_WINDOW).first();
  return !!r && r.c >= FAIL_MAX;
}
async function noteFail(req, env) {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO code_fails (ip, ts) VALUES (?, ?)").bind(ipOf(req), now).run();
  await env.DB.prepare("DELETE FROM code_fails WHERE ts < ?").bind(now - FAIL_WINDOW).run();
}
// Checks a code (header or body) against TEACHER_CODE with the wrong-code limit.
// Returns null when right, or the error Response to send.
async function codeCheck(req, env, code) {
  if (await tooMany(req, env)) return json(req, { error: "too many tries" }, 429);
  if (same(code, env.TEACHER_CODE)) return null;
  await noteFail(req, env);
  return json(req, { error: "wrong code" }, 403);
}

function str(v, max) {
  return typeof v === "string" && v.length <= max ? v : null;
}

// Checks a typed-in question; returns the clean copy or null.
function cleanQ(d) {
  if (!d || typeof d !== "object") return null;
  const q = str(d.q, 2000), e = str(d.e || "", 4000), s = str(d.s || "", 8000), sl = str(d.sl || "", 400);
  if (!q || !q.trim() || e === null || s === null || sl === null) return null;
  if (!Array.isArray(d.o) || d.o.length < 4 || d.o.length > 5) return null;
  const o = d.o.map(x => str(x, 800));
  if (o.some(x => x === null || !x.trim())) return null;
  if (!Number.isInteger(d.c) || d.c < 0 || d.c >= o.length) return null;
  const out = { s, sl, q, o, c: d.c, e };
  if (d.simg) {
    if (typeof d.simg !== "string" || d.simg.length > 900000 || !IMG.test(d.simg)) return null;
    out.simg = d.simg;
  }
  if (typeof d.t !== "string" || !TOPIC.test(d.t)) return null;
  out.t = d.t;
  if (d.w) {
    out.w = cleanW(d.w, o.length, d.c);
    if (!out.w) return null;
  }
  return out;
}

// Checks a walkthrough: the plain-English Work it steps of sbmcq.js.
function cleanW(w, n, key) {
  if (!w || typeof w !== "object" || TYPES.indexOf(w.type) < 0) return null;
  const three = a => Array.isArray(a) && a.length === 3 && a.every(x => str(x, 400) && x.trim()) ? a : null;
  const say = three(w.say), plain = three(w.plain);
  const hq = str(w.hq || "", 300), meaning = str(w.meaning || "", 800), trap = str(w.trap || "", 1000);
  if (!say || !plain || hq === null || meaning === null || trap === null) return null;
  if (!Array.isArray(w.cut) || w.cut.length !== n || !w.cut.every(x => str(x, 800) !== null)) return null;
  if (!Number.isInteger(w.trapIdx) || w.trapIdx < 0 || w.trapIdx >= n || w.trapIdx === key) return null;
  const hs = Array.isArray(w.hs) ? w.hs.filter(x => str(x, 400) && x.trim()).slice(0, 6) : [];
  const src = Array.isArray(w.src) ? w.src.filter(r => r && SRC_TAGS.indexOf(r.tag) >= 0 &&
    str(r.since, 400) && str(r.therefore, 400)).slice(0, 4).map(r => ({ tag: r.tag, since: r.since, therefore: r.therefore })) : [];
  return { type: w.type, hq, hs, src, say, plain, meaning, cut: w.cut, trapIdx: w.trapIdx, trap };
}

// Racing-game leaderboards: each browser's best score per game; the top 5 are public (numbers only).
const GAMES = ["racer", "voyage", "minecart", "rails", "tank", "sputnik", "freight"];
const MAX_SCORE = 10000000;
const TOP = 5;
let scoresReady = false;
async function scoresTable(env) {
  if (scoresReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS scores (game TEXT NOT NULL, who TEXT NOT NULL, " +
    "score INTEGER NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (game, who))").run();
  scoresReady = true;
}
async function topScores(env, game) {
  const { results } = await env.DB.prepare(
    "SELECT score FROM scores WHERE game = ? ORDER BY score DESC, ts ASC LIMIT ?"
  ).bind(game, TOP).all();
  return results.map(r => r.score);
}

// Home page polls (news carousel): one vote per browser per poll, which it may change.
// Add a poll here (id: its choices) before the page uses it. Results are public counts.
// Scale polls (news-scale.js) use the keys "1" to "7" (strongly disagree to strongly agree);
// the page works out the class average from the counts.
const SCALE7 = ["1", "2", "3", "4", "5", "6", "7"];
const POLLS = {
  thanks2026: ["family", "food", "football", "apwh"],
  chips1208: SCALE7,
  ukraine1208: SCALE7,
  school1208: SCALE7,
  zoo1208: SCALE7,
  social1208: SCALE7
};
let pollReady = false;
async function pollTable(env) {
  if (pollReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS poll_votes (poll TEXT NOT NULL, who TEXT NOT NULL, " +
    "pick TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (poll, who))").run();
  // polls made on class-stats.html > Polls (home-polls.js shows the live ones)
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS polls (id TEXT PRIMARY KEY, data TEXT NOT NULL, " +
    "live INTEGER NOT NULL DEFAULT 1, made INTEGER NOT NULL, updated INTEGER NOT NULL)").run();
  pollReady = true;
}
// The choice keys of a poll: a fixed one in POLLS or one made on the teacher page.
// live: only polls students can vote in now.
async function pollKeys(env, poll, live) {
  if (POLLS[poll]) return POLLS[poll];
  if (!POLL_ID.test(poll || "")) return null;
  await pollTable(env);
  const r = await env.DB.prepare("SELECT data, live FROM polls WHERE id = ?").bind(poll).first();
  if (!r || (live && !r.live)) return null;
  try { return JSON.parse(r.data).choices.map(c => c.k); } catch (e) { return null; }
}
const POLL_ID = /^p[a-z0-9]{4,16}$/;
function cleanPoll(d) {
  if (!d || typeof d !== "object") return null;
  const t = v => typeof v === "string" && v.indexOf("<") < 0 ? v.trim() : null;
  const kicker = t(d.kicker || ""), q = t(d.q || ""), head = t(d.head || ""), msg = t(d.msg || "");
  if (kicker === null || q === null || head === null || msg === null || !q || q.length > 300 ||
      kicker.length > 80 || head.length > 200 || msg.length > 1500) return null;
  if (!Array.isArray(d.choices) || d.choices.length < 2 || d.choices.length > 6) return null;
  const seen = {}, choices = [];
  for (const c of d.choices) {
    const label = c && t(c.label || ""), reply = c && t(c.reply || "");
    if (!c || !/^c[0-9]{1,2}$/.test(c.k || "") || seen[c.k] || !label || label.length > 120 ||
        reply === null || reply.length > 400) return null;
    seen[c.k] = 1;
    choices.push({ k: c.k, label, reply });
  }
  return { kicker, q, head, msg, choices };
}
async function pollsJs(env) {
  await pollTable(env);
  const { results } = await env.DB.prepare("SELECT id, data FROM polls WHERE live = 1 ORDER BY made DESC").all();
  const out = [];
  for (const r of results) { try { const d = JSON.parse(r.data); d.id = r.id; out.push(d); } catch (e) {} }
  return "/* Live polls from class-stats.html (served by the class-stats Worker). */" + NL +
    "window.TEACHER_POLLS=" + JSON.stringify(out).split("<").join(BS + "u003c") + ";" + NL;
}

// Teacher flashcards (class-stats.html > Flashcards, card-maker.js): new cards and changes to
// cards in flashcard-data.js. A change keeps the original term in data.b; cards.js, loaded right
// after flashcard-data.js, swaps it in (or takes it out when hidden). New cards are added at the end.
const CARD_TOPIC = /^[1-9]\.[0-9]{1,2}$/;
function cleanCard(unit, d) {
  if (!d || typeof d !== "object") return null;
  const t = (v, max) => typeof v === "string" && v.indexOf("<") < 0 && v.trim() && v.length <= max ? v.trim() : null;
  const term = t(d.term, 120), def = t(d.def, 1200);
  if (!term || !def || typeof d.t !== "string" || !CARD_TOPIC.test(d.t) || d.t.split(".")[0] !== String(unit)) return null;
  const out = { t: d.t, term, def };
  if (d.b != null) { const b = t(d.b, 160); if (!b) return null; out.b = b; }
  return out;
}
let cardsReady = false;
async function cardsTable(env) {
  if (cardsReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS custom_cards (unit INTEGER NOT NULL, slot INTEGER NOT NULL, " +
    "data TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, PRIMARY KEY (unit, slot))").run();
  cardsReady = true;
}
async function cardsJs(env) {
  await cardsTable(env);
  const { results } = await env.DB.prepare("SELECT unit, data, hidden FROM custom_cards ORDER BY unit, slot").all();
  const C = [];
  for (const r of results) {
    let d; try { d = JSON.parse(r.data); } catch (e) { continue; }
    const x = { u: r.unit, t: d.t, term: d.term, def: d.def };
    if (d.b) x.b = d.b;
    if (r.hidden) x.h = 1;
    if (!x.b && x.h) continue;
    C.push(x);
  }
  return "/* Teacher flashcards from class-stats.html (served by the class-stats Worker). */" + NL +
    "(function(){var D=window.FC_DATA;if(!D)return;var C=" + JSON.stringify(C).split("<").join(BS + "u003c") + ";" +
    "C.forEach(function(x){var a=D[x.u];if(!a)return;if(!x.b){a.push([x.t,x.term,x.def]);return;}" +
    "for(var j=0;j<a.length;j++)if(a[j][1]===x.b){if(x.h)a.splice(j,1);else a[j]=[x.t,x.term,x.def];return;}});})();" + NL;
}
async function pollCounts(env, poll) {
  const { results } = await env.DB.prepare(
    "SELECT pick, COUNT(*) AS n FROM poll_votes WHERE poll = ? GROUP BY pick"
  ).bind(poll).all();
  const counts = {};
  let n = 0;
  for (const k of (await pollKeys(env, poll, false)) || []) counts[k] = 0;
  for (const r of results) if (r.pick in counts) { counts[r.pick] = r.n; n += r.n; }
  return { poll, n, counts };
}

// Site edits from the site editor (class-stats.html > Edit the site). site-edits.js cleans
// the text again in the browser; this keeps the stored copy to known fields and sizes.
const EDIT_PAGE = /^(\*|[a-z0-9-]{1,40})$/;
const EDIT_KEY = /^((body|#[A-Za-z0-9_-]{1,80})(>[a-z0-9-]{1,12}:[0-9]{1,4}){0,40}|@[a-z0-9]{1,16})$/;
const EDIT_HEX = /^#[0-9a-fA-F]{6}$/;
const EDIT_TOK = /^var\(--(ink|mid|muted|red|white|paper|border|border2|cream)\)$/;
const EDIT_SIZE = /^[0-9]{1,3}(\.[0-9]{1,2})?(px|rem|em)$/;
const EDIT_FONTS = ["lato", "nunito", "source", "oswald", "system", "georgia", "playfair", "merri", "baskerville", "slab", "courier"];
const EDIT_TOKENS = ["ink", "mid", "muted", "red", "white", "paper", "border", "border2", "cream"];
const EDIT_BAD = /<\s*(script|style|iframe|object|embed|link|meta)|<[^>]*\son[a-z]+\s*=|javascript:/i;
const HIST_KEEP = 30;
let editsReady = false;
async function editsTable(env) {
  if (editsReady) return;
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS site_edits (page TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS site_edits_hist (page TEXT NOT NULL, data TEXT NOT NULL, ts INTEGER NOT NULL)").run();
  editsReady = true;
}
function cleanStyle(s) {
  if (!s || typeof s !== "object") return null;
  const o = {};
  const col = v => typeof v === "string" && (EDIT_HEX.test(v) || EDIT_TOK.test(v));
  if (col(s.c)) o.c = s.c;
  if (s.cAll === true) o.cAll = true;
  if (col(s.bg)) o.bg = s.bg;
  if (EDIT_FONTS.indexOf(s.ff) >= 0) o.ff = s.ff;
  for (const k of ["fs", "mt", "mb"]) if (typeof s[k] === "string" && EDIT_SIZE.test(s[k])) o[k] = s[k];
  if (typeof s.w === "string" && /^[0-9]{1,4}(px|%)$/.test(s.w)) o.w = s.w;
  for (const k of ["h", "mh"]) if (typeof s[k] === "string" && /^([0-9]{1,4}px|auto)$/.test(s[k])) o[k] = s[k];
  if (["400", "700", "900"].indexOf(s.fw) >= 0) o.fw = s.fw;
  if (["italic", "normal"].indexOf(s.fi) >= 0) o.fi = s.fi;
  if (["left", "center", "right"].indexOf(s.ta) >= 0) o.ta = s.ta;
  return Object.keys(o).length ? o : null;
}
function cleanTheme(d, o) {
  if (d.vars && typeof d.vars === "object") {
    const v = {};
    for (const k of EDIT_TOKENS) if (typeof d.vars[k] === "string" && EDIT_HEX.test(d.vars[k])) v[k] = d.vars[k];
    if (Object.keys(v).length) o.vars = v;
  }
  if (EDIT_FONTS.indexOf(d.fontBody) >= 0) o.fontBody = d.fontBody;
  if (EDIT_FONTS.indexOf(d.fontHead) >= 0) o.fontHead = d.fontHead;
}
function cleanText(h) {
  return typeof h === "string" && h.length <= 20000 && !EDIT_BAD.test(h) ? h : null;
}
// Returns the clean copy of one page's edits, or null if anything is malformed.
function cleanEdits(page, d) {
  if (!d || typeof d !== "object") return null;
  const o = {};
  cleanTheme(d, o);
  if (page === "*") return o;
  if (d.els) {
    if (typeof d.els !== "object") return null;
    const keys = Object.keys(d.els);
    if (keys.length > 3000) return null;
    const els = {};
    for (const k of keys) {
      const e = d.els[k];
      if (!EDIT_KEY.test(k) || !e || typeof e !== "object") return null;
      const x = {};
      if (typeof e.fp === "string" && e.fp.length <= 80) x.fp = e.fp;
      if (typeof e.ot === "string" && /^[a-z0-9]{1,12}$/.test(e.ot)) x.ot = e.ot;
      if (e.h != null) { const h = cleanText(e.h); if (h === null) return null; x.h = h; }
      const s = cleanStyle(e.s); if (s) x.s = s;
      if (e.hide === 1 || e.hide === true) x.hide = 1;
      if (x.h != null || x.s || x.hide) els[k] = x;
    }
    o.els = els;
  }
  if (d.adds) {
    if (!Array.isArray(d.adds) || d.adds.length > 400) return null;
    o.adds = [];
    for (const a of d.adds) {
      if (!a || !/^[a-z0-9]{1,16}$/.test(a.id || "") || !EDIT_KEY.test(a.after || "") ||
          ["h2", "h3", "p", "note"].indexOf(a.kind) < 0) return null;
      const h = cleanText(a.h || ""); if (h === null) return null;
      o.adds.push({ id: a.id, kind: a.kind, after: a.after, h });
    }
  }
  if (d.moves) {
    if (!Array.isArray(d.moves) || d.moves.length > 1500) return null;
    o.moves = [];
    for (const m of d.moves) {
      if (!m || !EDIT_KEY.test(m.k || "") || !EDIT_KEY.test(m.to || "") || (m.before != null && !EDIT_KEY.test(m.before))) return null;
      o.moves.push({ k: m.k, to: m.to, before: m.before || null });
    }
  }
  return o;
}
async function editsJs(env) {
  await editsTable(env);
  const { results } = await env.DB.prepare("SELECT page, data FROM site_edits").all();
  const pages = {};
  for (const r of results) { try { pages[r.page] = JSON.parse(r.data); } catch (e) {} }
  const data = JSON.stringify({ pages }).split("<").join(BS + "u003c");
  return "/* Site edits from class-stats.html (served by the class-stats Worker). */" + NL +
    "window.SITE_EDITS=" + data + ";" + NL;
}

function escHtml(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function customJs(env) {
  const { results } = await env.DB.prepare(
    "SELECT unit, slot, data, hidden FROM custom_qs ORDER BY unit, slot"
  ).all();
  const D = [];
  for (const r of results) {
    let q;
    try { q = JSON.parse(r.data); } catch (e) { continue; }
    const t = q.t && TOPIC.test(q.t) ? q.t : r.unit + ".0";
    const w = q.w;
    delete q.w; delete q.t;
    // The engine escapes stem, choices, source text; the explanation is shown as HTML.
    q.e = escHtml(q.e).split(NL).join("<br>");
    if (r.hidden) q.hidden = true;
    const x = { u: String(r.unit), t, i: IDX0 + r.slot, q };
    if (w && !r.hidden) x.w = w;
    D.push(x);
  }
  const data = JSON.stringify(D).split("<").join(BS + "u003c");
  return "/* Teacher questions from class-stats.html (served by the class-stats Worker). */" + NL +
    "(function(){var U=window.APWH_MCQ&&window.APWH_MCQ.units;if(!U)return;" +
    "var W=window.WALKTHROUGH=window.WALKTHROUGH||{};var D=" + data + ";" +
    "D.forEach(function(x){var u=U[x.u];if(!u)return;var a=u.questions[x.t];" +
    "if(!a){u.topics.push({id:x.t,name:" + JSON.stringify(TOPIC_NAME) + "});a=u.questions[x.t]=[];}" +
    "a[x.i]=x.q;if(x.w)W['u'+x.u+'_'+x.t+'_'+x.i]=x.w;});})();" + NL;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "");
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });

    try {
      // Teacher unlock buttons (games-lock.js, bedtime.js): {code} -> {ok:true}, or 403 / 429.
      if (path === "/api/class-stats/unlock" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        const code = b && typeof b.code === "string" ? b.code.trim().slice(0, 100) : "";
        const bad = await codeCheck(req, env, code);
        return bad || json(req, { ok: true });
      }

      if (path === "/api/class-stats/answer" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        if (!b || !QID.test(b.id || "") || !WHO.test(b.who || "") ||
            !Number.isInteger(b.pick) || b.pick < 0 || b.pick > 4 || typeof b.ok !== "boolean") {
          return json(req, { error: "bad answer" }, 400);
        }
        const dayAgo = Date.now() - 864e5;
        const cnt = await env.DB.prepare("SELECT COUNT(*) AS c FROM answers WHERE who = ? AND ts > ?")
          .bind(b.who, dayAgo).first();
        if (!cnt || cnt.c < PER_WHO_DAY) {
          await env.DB.prepare("INSERT OR IGNORE INTO answers (qid, who, pick, ok, ts) VALUES (?, ?, ?, ?, ?)")
            .bind(b.id, b.who, b.pick, b.ok ? 1 : 0, Date.now()).run();
        }
        return json(req, await totals(env, b.id));
      }

      if (path === "/api/class-stats/q" && req.method === "GET") {
        const qid = url.searchParams.get("id") || "";
        if (!QID.test(qid)) return json(req, { error: "bad id" }, 400);
        return json(req, await totals(env, qid));
      }

      if (path === "/api/class-stats/custom.js" && req.method === "GET") {
        return new Response(await customJs(env), {
          headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=60" }
        });
      }

      if (path === "/api/class-stats/edits.js" && req.method === "GET") {
        return new Response(await editsJs(env), {
          headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=60" }
        });
      }

      if (path === "/api/class-stats/score" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        if (!b || GAMES.indexOf(b.game) < 0 || !WHO.test(b.who || "") ||
            !Number.isInteger(b.score) || b.score < 1 || b.score > MAX_SCORE) {
          return json(req, { error: "bad score" }, 400);
        }
        await scoresTable(env);
        await env.DB.prepare("INSERT INTO scores (game, who, score, ts) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT (game, who) DO UPDATE SET score = excluded.score, ts = excluded.ts WHERE excluded.score > scores.score")
          .bind(b.game, b.who, b.score, Date.now()).run();
        return json(req, { game: b.game, top: await topScores(env, b.game) });
      }

      if (path === "/api/class-stats/scores" && req.method === "GET") {
        const game = url.searchParams.get("game") || "";
        if (GAMES.indexOf(game) < 0) return json(req, { error: "bad game" }, 400);
        await scoresTable(env);
        return json(req, { game, top: await topScores(env, game) });
      }

      if (path === "/api/class-stats/vote" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        const opts = b && typeof b.poll === "string" ? await pollKeys(env, b.poll, true) : null;
        if (!opts || !WHO.test(b.who || "") || opts.indexOf(b.pick) < 0) {
          return json(req, { error: "bad vote" }, 400);
        }
        await pollTable(env);
        await env.DB.prepare("INSERT INTO poll_votes (poll, who, pick, ts) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT (poll, who) DO UPDATE SET pick = excluded.pick, ts = excluded.ts")
          .bind(b.poll, b.who, b.pick, Date.now()).run();
        return json(req, await pollCounts(env, b.poll));
      }

      if (path === "/api/class-stats/poll" && req.method === "GET") {
        const poll = url.searchParams.get("poll") || "";
        if (!(await pollKeys(env, poll, false))) return json(req, { error: "bad poll" }, 400);
        await pollTable(env);
        return json(req, await pollCounts(env, poll));
      }

      if (path === "/api/class-stats/polls.js" && req.method === "GET") {
        return new Response(await pollsJs(env), {
          headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=60" }
        });
      }

      if (path === "/api/class-stats/cards.js" && req.method === "GET") {
        return new Response(await cardsJs(env), {
          headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=60" }
        });
      }

      if (path.indexOf("/api/class-stats/custom/") === 0 || path.indexOf("/api/class-stats/board/") === 0 ||
          path.indexOf("/api/class-stats/edits/") === 0 || path.indexOf("/api/class-stats/polls/") === 0 ||
          path.indexOf("/api/class-stats/cards/") === 0 || path === "/api/class-stats/report") {
        const bad = await codeCheck(req, env, req.headers.get("X-Teacher-Code"));
        if (bad) return bad;
      }

      if (path === "/api/class-stats/polls/list" && req.method === "GET") {
        await pollTable(env);
        const { results } = await env.DB.prepare("SELECT id, data, live, made, updated FROM polls ORDER BY made DESC").all();
        const out = [];
        for (const r of results) {
          let d; try { d = JSON.parse(r.data); } catch (e) { continue; }
          out.push({ id: r.id, live: !!r.live, made: r.made, updated: r.updated, data: d, counts: await pollCounts(env, r.id) });
        }
        return json(req, { polls: out });
      }

      if (path === "/api/class-stats/polls/save" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        const data = cleanPoll(b && b.data);
        if (!data || typeof b.live !== "boolean") return json(req, { error: "bad poll" }, 400);
        await pollTable(env);
        const now = Date.now();
        if (b.id == null) {
          const id = "p" + now.toString(36);
          await env.DB.prepare("INSERT INTO polls (id, data, live, made, updated) VALUES (?, ?, ?, ?, ?)")
            .bind(id, JSON.stringify(data), b.live ? 1 : 0, now, now).run();
          return json(req, { id });
        }
        if (!POLL_ID.test(b.id)) return json(req, { error: "bad id" }, 400);
        const r = await env.DB.prepare("UPDATE polls SET data = ?, live = ?, updated = ? WHERE id = ?")
          .bind(JSON.stringify(data), b.live ? 1 : 0, now, b.id).run();
        if (!r.meta || !r.meta.changes) return json(req, { error: "not found" }, 404);
        return json(req, { id: b.id });
      }

      if (path === "/api/class-stats/polls/delete" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        if (!b || !POLL_ID.test(b.id || "")) return json(req, { error: "bad id" }, 400);
        await pollTable(env);
        await env.DB.prepare("DELETE FROM polls WHERE id = ?").bind(b.id).run();
        await env.DB.prepare("DELETE FROM poll_votes WHERE poll = ?").bind(b.id).run();
        return json(req, { ok: true });
      }

      if (path === "/api/class-stats/cards/list" && req.method === "GET") {
        await cardsTable(env);
        const { results } = await env.DB.prepare("SELECT unit, slot, data, hidden, updated FROM custom_cards ORDER BY unit, slot").all();
        return json(req, { cards: results.map(r => ({ unit: r.unit, slot: r.slot, hidden: !!r.hidden, updated: r.updated, data: JSON.parse(r.data) })) });
      }

      if (path === "/api/class-stats/cards/save" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        const unit = b && b.unit;
        if (!Number.isInteger(unit) || unit < 1 || unit > 9) return json(req, { error: "bad card" }, 400);
        const data = cleanCard(unit, b.data);
        const hidden = b.hidden === true ? 1 : 0;
        if (!data) return json(req, { error: "bad card" }, 400);
        await cardsTable(env);
        const now = Date.now();
        let slot = Number.isInteger(b.slot) ? b.slot : null;
        if (slot == null && data.b) {
          // one row per original card: a second change to it updates the first
          const { results } = await env.DB.prepare("SELECT slot, data FROM custom_cards WHERE unit = ?").bind(unit).all();
          for (const r of results) { try { if (JSON.parse(r.data).b === data.b) slot = r.slot; } catch (e) {} }
        }
        if (slot == null) {
          const row = await env.DB.prepare("SELECT COALESCE(MAX(slot) + 1, 0) AS s FROM custom_cards WHERE unit = ?").bind(unit).first();
          slot = row ? row.s : 0;
          if (slot > 4999) return json(req, { error: "too many cards" }, 400);
          await env.DB.prepare("INSERT INTO custom_cards (unit, slot, data, hidden, updated) VALUES (?, ?, ?, ?, ?)")
            .bind(unit, slot, JSON.stringify(data), hidden, now).run();
          return json(req, { unit, slot });
        }
        const r = await env.DB.prepare("UPDATE custom_cards SET data = ?, hidden = ?, updated = ? WHERE unit = ? AND slot = ?")
          .bind(JSON.stringify(data), hidden, now, unit, slot).run();
        if (!r.meta || !r.meta.changes) return json(req, { error: "not found" }, 404);
        return json(req, { unit, slot });
      }

      if (path === "/api/class-stats/cards/undo" && req.method === "POST") {
        // drop a change to an original card, so the card goes back to flashcard-data.js
        const b = await req.json().catch(() => null);
        if (!b || !Number.isInteger(b.unit) || !Number.isInteger(b.slot)) return json(req, { error: "bad request" }, 400);
        await cardsTable(env);
        const old = await env.DB.prepare("SELECT data FROM custom_cards WHERE unit = ? AND slot = ?").bind(b.unit, b.slot).first();
        if (!old) return json(req, { error: "not found" }, 404);
        let d = {}; try { d = JSON.parse(old.data); } catch (e) {}
        if (!d.b) return json(req, { error: "only changes to original cards can be undone; hide a new card instead" }, 400);
        await env.DB.prepare("DELETE FROM custom_cards WHERE unit = ? AND slot = ?").bind(b.unit, b.slot).run();
        return json(req, { ok: true });
      }

      if (path === "/api/class-stats/edits/list" && req.method === "GET") {
        await editsTable(env);
        const { results } = await env.DB.prepare("SELECT page, data, updated FROM site_edits").all();
        const pages = {};
        for (const r of results) { try { pages[r.page] = { data: JSON.parse(r.data), updated: r.updated }; } catch (e) {} }
        return json(req, { pages });
      }

      if (path === "/api/class-stats/edits/save" && req.method === "POST") {
        const raw = await req.text();
        if (raw.length > 600000) return json(req, { error: "too big" }, 400);
        let b = null; try { b = JSON.parse(raw); } catch (e) {}
        const page = b && b.page;
        const data = typeof page === "string" && EDIT_PAGE.test(page) ? cleanEdits(page, b.data) : null;
        if (!data) return json(req, { error: "bad edits" }, 400);
        await editsTable(env);
        const now = Date.now(), text = JSON.stringify(data);
        await env.DB.prepare("INSERT INTO site_edits (page, data, updated) VALUES (?, ?, ?) " +
          "ON CONFLICT (page) DO UPDATE SET data = excluded.data, updated = excluded.updated").bind(page, text, now).run();
        await env.DB.prepare("INSERT INTO site_edits_hist (page, data, ts) VALUES (?, ?, ?)").bind(page, text, now).run();
        await env.DB.prepare("DELETE FROM site_edits_hist WHERE page = ? AND ts NOT IN " +
          "(SELECT ts FROM site_edits_hist WHERE page = ? ORDER BY ts DESC LIMIT ?)").bind(page, page, HIST_KEEP).run();
        return json(req, { page, updated: now, data });
      }

      if (path === "/api/class-stats/edits/history" && req.method === "GET") {
        const page = url.searchParams.get("page") || "";
        if (!EDIT_PAGE.test(page)) return json(req, { error: "bad page" }, 400);
        await editsTable(env);
        const { results } = await env.DB.prepare("SELECT data, ts FROM site_edits_hist WHERE page = ? ORDER BY ts DESC LIMIT ?")
          .bind(page, HIST_KEEP).all();
        return json(req, { page, versions: results.map(r => ({ ts: r.ts, data: JSON.parse(r.data) })) });
      }

      if (path === "/api/class-stats/board/list" && req.method === "GET") {
        await scoresTable(env);
        const out = {};
        for (const g of GAMES) {
          const { results } = await env.DB.prepare(
            "SELECT who, score, ts FROM scores WHERE game = ? ORDER BY score DESC, ts ASC LIMIT ?"
          ).bind(g, TOP).all();
          out[g] = results;
        }
        return json(req, { games: out });
      }

      if (path === "/api/class-stats/board/remove" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        if (!b || GAMES.indexOf(b.game) < 0 || !WHO.test(b.who || "")) return json(req, { error: "bad request" }, 400);
        await scoresTable(env);
        await env.DB.prepare("DELETE FROM scores WHERE game = ? AND who = ?").bind(b.game, b.who).run();
        return json(req, { ok: true });
      }

      if (path === "/api/class-stats/report" && req.method === "GET") {
        // optional ?days=N (1 to 365): only first tries made in the last N days
        const days = parseInt(url.searchParams.get("days") || "0", 10);
        const since = days >= 1 && days <= 365 ? Date.now() - days * 864e5 : 0;
        const { results } = await env.DB.prepare(
          "SELECT qid, pick, COUNT(*) AS n, SUM(ok) AS r FROM answers WHERE ts > ? GROUP BY qid, pick"
        ).bind(since).all();
        const by = {};
        for (const row of results) {
          const q = by[row.qid] || (by[row.qid] = { id: row.qid, n: 0, right: 0, picks: [0, 0, 0, 0, 0] });
          if (row.pick >= 0 && row.pick < 5) q.picks[row.pick] = row.n;
          q.n += row.n; q.right += row.r || 0;
        }
        const browsers = await env.DB.prepare("SELECT COUNT(DISTINCT who) AS c FROM answers WHERE ts > ?").bind(since).first();
        return json(req, { questions: Object.values(by), browsers: browsers ? browsers.c : 0, days: since ? days : 0, at: Date.now() });
      }

      if (path === "/api/class-stats/custom/list" && req.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT unit, slot, data, hidden, updated FROM custom_qs ORDER BY unit, slot"
        ).all();
        return json(req, {
          questions: results.map(r => ({ unit: r.unit, slot: r.slot, hidden: !!r.hidden, updated: r.updated, data: JSON.parse(r.data) }))
        });
      }

      if (path === "/api/class-stats/custom/save" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        const unit = b && b.unit;
        const data = cleanQ(b && b.data);
        if (!Number.isInteger(unit) || unit < 1 || unit > 9 || !data || data.t.split(".")[0] !== String(unit)) {
          return json(req, { error: "bad question" }, 400);
        }
        if (b.slot == null) {
          const row = await env.DB.prepare("SELECT COALESCE(MAX(slot) + 1, 0) AS s FROM custom_qs WHERE unit = ?").bind(unit).first();
          const slot = row ? row.s : 0;
          if (slot > 999) return json(req, { error: "too many questions" }, 400);
          await env.DB.prepare("INSERT INTO custom_qs (unit, slot, data, hidden, updated) VALUES (?, ?, ?, 0, ?)")
            .bind(unit, slot, JSON.stringify(data), Date.now()).run();
          return json(req, { unit, slot });
        }
        if (!Number.isInteger(b.slot)) return json(req, { error: "bad slot" }, 400);
        // A saved question stays in its topic: its id (and students' progress) depends on it.
        const old = await env.DB.prepare("SELECT data FROM custom_qs WHERE unit = ? AND slot = ?").bind(unit, b.slot).first();
        if (!old) return json(req, { error: "not found" }, 404);
        try { const ot = JSON.parse(old.data).t; if (ot) data.t = ot; } catch (e) {}
        const r = await env.DB.prepare("UPDATE custom_qs SET data = ?, updated = ? WHERE unit = ? AND slot = ?")
          .bind(JSON.stringify(data), Date.now(), unit, b.slot).run();
        if (!r.meta || !r.meta.changes) return json(req, { error: "not found" }, 404);
        return json(req, { unit, slot: b.slot });
      }

      if (path === "/api/class-stats/custom/hide" && req.method === "POST") {
        const b = await req.json().catch(() => null);
        if (!b || !Number.isInteger(b.unit) || !Number.isInteger(b.slot) || typeof b.hidden !== "boolean") {
          return json(req, { error: "bad request" }, 400);
        }
        await env.DB.prepare("UPDATE custom_qs SET hidden = ?, updated = ? WHERE unit = ? AND slot = ?")
          .bind(b.hidden ? 1 : 0, Date.now(), b.unit, b.slot).run();
        return json(req, { ok: true });
      }

      return json(req, { error: "not found" }, 404);
    } catch (e) {
      return json(req, { error: "server" }, 500);
    }
  }
};
