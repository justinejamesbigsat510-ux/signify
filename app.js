/* Signify — application logic.
   Sections: state → helpers → renderers → quiz engine → wiring */

(function () {
  "use strict";

  /* ======================================================================
     1. STATE — everything the app remembers, saved to localStorage
     ====================================================================== */

  var KEY = "signify.v1";

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  /* "2026-12-22" → local Date (plain new Date("2026-12-22") would be UTC). */
  function dayFromKey(k) { var p = String(k).split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }

  function today(offset) {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + (offset || 0));
    return ymd(d); /* local calendar date, not UTC */
  }

  /* Seed state mirrors the design's dashboard so the app opens looking right.
     "Reset progress" in Profile clears it back to a genuine day one. */
  function seed() {
    var days = {}, mins = [24, 33, 20, 45, 29, 37, 16];
    for (var i = 6; i >= 0; i--) {
      var m = mins[6 - i];
      days[today(-i)] = { minutes: m, xp: m * 5 };
    }

    var letters = "ABCDEFGHIJK".split("");
    var words = ["HELLO", "GOODBYE", "PLEASE", "THANK_YOU", "NAME", "MY", "WHERE", "NICE", "MEET"];

    return {
      name: "Maya",
      lastName: "Reyes",
      initials: "MR",
      xp: 2480,
      streak: 14,
      bestStreak: 14,
      lastDay: today(0),
      lastHeartDay: today(0),
      joined: today(0),
      days: days,
      letters: letters,
      words: words,
      lessonsDone: ["u2l1", "u2l2"],
      lessonStep: { u2l3: 2 },
      hearts: 5,
      maxHearts: 5,
      dailyGoal: 30,
      speed: 0.75,
      captions: true,
      reminder: "7:30 PM",
      theme: "auto",
      challengeDone: false,
      perfectQuiz: false,
      nightSessions: 0
    };
  }

  function isObj(v) { return !!v && typeof v === "object" && !Array.isArray(v); }

  /* Saved state can be partial, stale, or hand-edited. Never trust its shape:
     merge it over a fresh seed, drop anything of the wrong type, and keep only
     keys the content files actually know about. */
  function normalize(raw) {
    var d = seed();
    if (!isObj(raw)) return d;
    var out = {};
    Object.keys(d).forEach(function (k) {
      var v = raw[k], dv = d[k];
      /* A missing or corrupted list means "nothing learned yet", never the
         seed's demo progress. */
      if (Array.isArray(dv)) out[k] = Array.isArray(v) ? v.slice() : [];
      else if (isObj(dv)) out[k] = isObj(v) ? v : dv;
      else if (typeof dv === "number") out[k] = (typeof v === "number" && isFinite(v)) ? v : dv;
      else if (typeof dv === "boolean") out[k] = typeof v === "boolean" ? v : dv;
      else out[k] = typeof v === "string" ? v : dv;
    });
    var own = Object.prototype.hasOwnProperty;
    if (typeof raw.currentLesson === "string" && LESSONS.some(function (L) { return L.id === raw.currentLesson; })) {
      out.currentLesson = raw.currentLesson;
    }

    /* Keep only real content keys, drop duplicates, and ignore inherited
       properties such as "constructor" or "toString". */
    var seen = {};
    out.letters = out.letters.filter(function (l) {
      if (typeof l !== "string" || !own.call(SIGNS, l) || seen["L" + l]) return false;
      seen["L" + l] = 1; return true;
    });
    out.letters.sort();
    seen = {};
    out.words = out.words.filter(function (w) {
      if (typeof w !== "string" || !own.call(WORDS, w) || seen["W" + w]) return false;
      seen["W" + w] = 1; return true;
    });
    seen = {};
    out.lessonsDone = out.lessonsDone.filter(function (id) {
      if (typeof id !== "string" || seen[id]) return false;
      seen[id] = 1;
      return LESSONS.some(function (L) { return L.id === id; });
    });

    var steps = {};
    if (isObj(raw.lessonStep)) {
      Object.keys(raw.lessonStep).forEach(function (id) {
        var n = raw.lessonStep[id];
        if (LESSONS.some(function (L) { return L.id === id; }) &&
            typeof n === "number" && isFinite(n)) {
          steps[id] = Math.max(0, Math.min(6, Math.floor(n)));
        }
      });
    }
    out.lessonStep = steps;

    var days = {};
    if (isObj(out.days)) {
      Object.keys(out.days).forEach(function (k) {
        var x = out.days[k];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !isObj(x)) return;
        days[k] = { minutes: Math.max(0, +x.minutes || 0), xp: Math.max(0, +x.xp || 0) };
      });
    }
    out.days = days;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(out.joined) || isNaN(dayFromKey(out.joined).getTime()) ||
        ymd(dayFromKey(out.joined)) !== out.joined) out.joined = today(0);
    if (["auto", "light", "dark"].indexOf(out.theme) < 0) out.theme = "auto";
    if (!(out.dailyGoal >= 1 && out.dailyGoal <= 600)) out.dailyGoal = d.dailyGoal;
    out.maxHearts = Math.max(1, Math.min(20, Math.floor(out.maxHearts) || 5));
    out.hearts = Math.max(0, Math.min(out.maxHearts, Math.floor(out.hearts) || 0));
    out.xp = Math.max(0, Math.floor(out.xp));
    out.streak = Math.max(0, Math.floor(out.streak));
    out.bestStreak = Math.max(out.streak, Math.floor(out.bestStreak));
    return out;
  }

  var state;
  try {
    state = normalize(JSON.parse(localStorage.getItem(KEY)));
  } catch (e) {
    state = seed();
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  /* ======================================================================
     2. HELPERS
     ====================================================================== */

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* Render a hand illustration as inline SVG.
     `photo` names the real photograph to prefer (a letter A–Z). The drawn
     hand stays in the markup as the fallback if the photo is missing. */
  function sig(key, cls, photo) {
    var body = typeof handSVG === "function" ? handSVG(key) : "";
    /* Only an explicit `photo` gets a photograph: a word whose handshape
       happens to be a single letter (Where → "W") must stay a drawing. */
    var p = /^[A-Z]$/.test(photo || "") ? photo : "";
    return '<svg class="sig ' + (cls || "") + '"' +
      (p ? ' data-photo="' + p + '"' : "") +
      ' viewBox="0 0 120 130" aria-hidden="true">' + body + "</svg>";
  }

  /* Swap drawn hands for the real photographs, keeping the drawing as the
     fallback whenever a photo is missing or fails to load. */
  function usePhoto(el) {
    var L = el.getAttribute("data-photo") || el.getAttribute("data-s");
    if (!/^[A-Z]$/.test(L) || el.closest(".hero, .cat")) return;
    var art = el.closest(".tile-art");
    var img = new Image();
    img.className = "photo";
    img.alt = "Sign for the letter " + L;
    img.decoding = "async";
    img.src = "img/" + L + ".jpg";
    img.onerror = function () {
      if (art) art.classList.remove("ph");
      if (img.parentNode) img.replaceWith(el);
    };
    if (art) art.classList.add("ph");
    el.replaceWith(img);
  }

  function photoPass(root) {
    if (!root || root.nodeType !== 1) return;
    var list = [];
    if (root.matches && root.matches("svg.sig[data-photo],svg.sig[data-s]")) list.push(root);
    if (root.querySelectorAll) {
      list = list.concat([].slice.call(root.querySelectorAll("svg.sig[data-photo],svg.sig[data-s]")));
    }
    list.forEach(usePhoto);
  }

  if (window.MutationObserver && document.body) {
    new MutationObserver(function (muts) {
      muts.forEach(function (m) {
        [].slice.call(m.addedNodes).forEach(photoPass);
      });
    }).observe(document.body, { childList: true, subtree: true });
  }
  photoPass(document.body);

  function levelFor(xp) { return Math.floor(xp / 400) + 1; }
  var LEVEL_NAMES = ["", "Newcomer", "Hand Starter", "Finger Fighter", "Sign Spotter",
    "Gesture Guide", "Smooth Signs", "Fluent Fingers", "Signal Smith", "Deaf Discourse",
    "ASL Ace", "Native Hands"];

  /* Past the last named level, keep the top title instead of falling back to
     a lower one (level 12+ used to drop back to "ASL Ace"). */
  function levelName(n) {
    if (n < 1) return LEVEL_NAMES[1];
    return LEVEL_NAMES[n] || LEVEL_NAMES[LEVEL_NAMES.length - 1];
  }

  function fmt(n) { return Number(n).toLocaleString("en-US"); }

  function learnedCount() { return state.letters.length + state.words.length; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }

  /* The next letter / word the learner has not met yet. A quiz draws at most
     one frontier letter and one frontier word; answering one correctly is
     what unlocks the next. */
  var WORD_ORDER = Object.keys(WORDS);
  var ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  function frontierLetter() {
    for (var i = 0; i < ALPHA.length; i++) if (state.letters.indexOf(ALPHA[i]) < 0) return ALPHA[i];
    return null;
  }
  function frontierWord() {
    for (var i = 0; i < WORD_ORDER.length; i++) if (state.words.indexOf(WORD_ORDER[i]) < 0) return WORD_ORDER[i];
    return null;
  }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /* Short weekday names for the last seven days, ending today. */
  function weekLabels() {
    var out = [];
    for (var i = 6; i >= 0; i--) {
      out.push(dayFromKey(today(-i)).toLocaleDateString("en-US", { weekday: "short" }));
    }
    return out;
  }

  function icon(id, style) {
    return '<svg class="ic"' + (style ? ' style="' + style + '"' : "") + '><use href="#' + id + '"/></svg>';
  }

  function tile(shape, tileCls, photo) {
    return '<div class="tile-art ' + tileCls + '">' + sig(shape, "", photo) + "</div>";
  }

  /* Fix3 — the dashed trace shown beside J and Z. The path follows how the
     index finger actually travels: J hooks down then curves left, Z cuts
     across, down-left, then across again. `a` is the arrowhead at the end. */
  var MOVE_HINT = {
    J: { label: "down, then curves to the left",
         d: "M16 4.5v8a5.5 5.5 0 0 1-5.5 5.5H6.5",
         a: "M4.2 18 7 16.4 7 19.6z" },
    Z: { label: "across, down-left, then across",
         d: "M5 6.5h12L6 16.5h11.5",
         a: "M20.3 16.5 17.8 15.1 17.8 17.9z" }
  };

  function motionHint(key) {
    var h = MOVE_HINT[key];
    if (!h) return "";
    return '<span class="motion" role="img" aria-label="Moves: ' + esc(h.label) + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path class="halo" d="' + h.d + '"/>' +
      '<path class="tp" d="' + h.d + '"/>' +
      '<path class="ah" d="' + h.a + '"/></svg></span>';
  }

  /* ======================================================================
     3. TOAST — small confirmation when XP is earned
     ====================================================================== */

  var toastTimer;
  function toast(msg) {
    var el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.setAttribute("role", "status");
      el.style.cssText = "position:fixed;left:50%;bottom:110px;transform:translateX(-50%) translateY(14px);" +
        "background:var(--ink);color:var(--bg);padding:11px 20px;border-radius:99px;font-weight:700;" +
        "box-shadow:var(--shadow-lg);z-index:99;opacity:0;transition:opacity .25s,transform .25s;pointer-events:none";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    requestAnimationFrame(function () {
      el.style.opacity = "1";
      el.style.transform = "translateX(-50%) translateY(0)";
    });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.style.opacity = "0";
      el.style.transform = "translateX(-50%) translateY(14px)";
    }, 1900);
  }

  /* ======================================================================
     4. PROGRESS MATH
     ====================================================================== */

  /* Record that the learner did something today: keeps the streak honest. */
  function touchDay(minutes, xpGain) {
    var t = today(0);
    var y = today(-1);
    if (state.lastDay !== t) {
      state.streak = (state.lastDay === y) ? state.streak + 1 : 1;
      state.lastDay = t;
    }
    var d = state.days[t] || (state.days[t] = { minutes: 0, xp: 0 });
    d.minutes += minutes || 0;
    d.xp += xpGain || 0;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;
  }

  function award(xp, minutes) {
    var before = levelFor(state.xp);
    state.xp += xp;
    touchDay(minutes || 0, xp);
    var after = levelFor(state.xp);
    save();
    if (after > before) toast("Level up! Level " + after + " · " + levelName(after));
    else toast("+" + xp + " XP");
    syncChrome();
  }

  function weekMinutes() {
    var out = [];
    for (var i = 6; i >= 0; i--) out.push((state.days[today(-i)] || {}).minutes || 0);
    return out;
  }

  function todayMinutes() { return (state.days[today(0)] || {}).minutes || 0; }

  function weekXp() {
    var n = 0;
    for (var i = 0; i < 7; i++) n += (state.days[today(-i)] || {}).xp || 0;
    return n;
  }

  /* ======================================================================
     5. CHROME — header stats, nav state, level bar
     ====================================================================== */

  function paintHearts(n) {
    var host = $("#hearts");
    if (!host) return;
    host.setAttribute("aria-label", n + " of " + state.maxHearts + " hearts left");
    host.innerHTML = heartRow(n) + '<span class="num">' + n + (n === 1 ? " heart" : " hearts") + "</span>";
  }

  function syncChrome() {
    $$("#streakChip").forEach(function (e) { e.textContent = state.streak; });
    $$("#xpChip").forEach(function (e) { e.textContent = fmt(state.xp) + " XP"; });
    var av = $("#homeAvatar");
    if (av) av.textContent = state.initials;
    /* While a quiz is running its own heart count is the live one; state.hearts
       only catches up when the quiz finishes. */
    paintHearts(quiz ? quiz.hearts : state.hearts);

    var lvl = levelFor(state.xp);
    var into = state.xp % 400;
    var pct = Math.round(into / 400 * 100);

    var hero = $("#homeXp");
    if (hero) {
      hero.querySelector("b").textContent = fmt(state.xp) + " XP";
      hero.querySelector("span").textContent = "Level " + lvl + " · " + levelName(lvl);
      var hb = $("#homeXpBar");
      hb.style.width = pct + "%";
      var hp = hb.parentNode;
      hp.setAttribute("aria-valuenow", pct);
      hp.setAttribute("aria-valuetext", pct + " percent");
      hp.setAttribute("aria-label", "Progress to level " + (lvl + 1));
      $("#homeXpTo").textContent = (400 - into) + " XP to level " + (lvl + 1);
    }

    var ring = $("#contRing");
    if (ring) {
      var done = state.lessonsDone.length, total = LESSONS.length;
      var p = Math.round(done / total * 100);
      ring.style.setProperty("--p", p);
      ring.querySelector("span").textContent = p + "%";
      ring.setAttribute("aria-label", "Greetings and Manners course, " + p + " percent complete");
    }

    /* Second continue card: fingerspelling progress, derived from real letters */
    var ar = $("#alphaContRing");
    if (ar) {
      var known = state.letters.length;
      var ap = Math.round(known / 26 * 100);
      ar.style.setProperty("--p", ap);
      ar.querySelector("span").textContent = ap + "%";
      ar.setAttribute("aria-label", "Fingerspelling A to Z, " + ap + " percent of letters learned");
      var apill = $("#alphaContPill"), anote = $("#alphaContNote");
      if (apill) {
        apill.textContent = known === 0 ? "Start here" : known >= 26 ? "All learned" : "In progress";
        apill.className = known === 0 ? "pill" : "pill good";
      }
      if (anote) anote.textContent = known === 0
        ? "No letters yet — start with A"
        : known >= 26 ? "All 26 letters learned" : known + " of 26 letters learned";
    }

    /* Sidebar "In progress" shortcut follows the lesson you last opened */
    var sll = $("#sideLessonLink");
    if (sll) {
      var curL = activeLesson();
      sll.setAttribute("aria-label", "Continue lesson: " + curL.title);
      var slt = $("#sideLesson");
      if (slt) slt.textContent = curL.title;
      var cnote = $("#contNote");
      if (cnote) cnote.textContent = "Lesson " + curL.n + " of " + LESSONS.length + " · " + curL.title;
    }

    /* Sidebar daily-goal widget */
    var goal = Math.max(1, state.dailyGoal);
    var mins = todayMinutes();
    var gp = Math.round(clamp(mins / goal, 0, 1) * 100);
    var sgText = $("#sideGoal");
    if (sgText) {
      sgText.textContent = mins >= goal
        ? "Goal met — " + mins + " of " + goal + " min today"
        : mins + " of " + goal + " min practiced today";
      var sgBar = $("#sideGoalBar");
      sgBar.style.width = gp + "%";
      var sgp = sgBar.parentNode;
      sgp.setAttribute("aria-valuenow", gp);
      sgp.setAttribute("aria-valuetext", mins + " of " + goal + " minutes, " + gp + " percent");
    }
  }

  /* ======================================================================
     6. RENDERERS
     ====================================================================== */

  /* --- Learn: the A–Z grid reflects which letters you actually know --- */
  function renderAlpha() {
    var host = $("#alpha");
    if (!host) return;
    var known = state.letters;
    var tiles = ["t1", "t2", "t3", "t4", "t5", "t6"];
    /* fi = the first letter not yet learned: that tile is "Up next" and can be
       opened and practiced. Everything after it stays locked until it is learned. */
    var fi = 0;
    while (fi < ALPHA.length && known.indexOf(ALPHA[fi]) >= 0) fi++;

    host.innerHTML = ALPHA.map(function (l, i) {
      var done = known.indexOf(l) >= 0;
      var next = !done && i === fi;
      var locked = !done && i > fi;
      var s = SIGNS[l];

      /* Fix2 — a locked tile is a real disabled control: no pointer, no
         keyboard focus, a lock badge over the art and a "Locked" caption. */
      var badge = locked ? '<span class="lockbadge" aria-hidden="true">' + icon("i-lock") + "</span>" : "";
      var caption = locked ? '<span class="locklbl">Locked</span>'
        : next ? '<span class="nextlbl">Up next</span>' : "";

      /* Fix3 — J and Z are the two letters that travel, so they carry a
         dashed trace with an arrowhead showing the path the finger draws. */
      var hint = motionHint(l);

      return '<button class="card letter' + (done ? " done" : "") + (locked ? " lock" : "") + (next ? " next" : "") +
        '" data-letter="' + l + '" type="button"' +
        (locked ? ' disabled aria-disabled="true"' : "") +
        ' aria-label="Letter ' + l + (locked ? ", locked" : done ? ", learned" : ", next to learn") + '">' +
        '<div class="tile-art ' + tiles[i % 6] + '">' + sig(s.shape, "", l) + badge + hint + "</div>" +
        "<b>" + l + "</b>" + caption + "</button>";
    }).join("");

    $("#alphaCount").textContent = known.length + " of 26 learned";

    host.onclick = function (e) {
      var b = e.target.closest("[data-letter]");
      if (!b || b.disabled) return;
      openSign(b.getAttribute("data-letter"));
    };
  }

  /* The sign sheet is a modal dialog: it locks the page behind it, moves focus
     to its close button, closes on Escape or a backdrop click, and returns
     focus to whatever opened it. */
  var lastFocus = null;
  var bodyOverflowBefore = null;

  function setBackgroundInert(on) {
    [".stage", ".side", ".bnav"].forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      if (on) el.setAttribute("inert", ""); else el.removeAttribute("inert");
    });
  }

  function openSheet() {
    var host = $("#sheet");
    if (!host) return;
    lastFocus = document.activeElement;
    host.hidden = false;
    /* Lock page scroll behind the modal (wheel and touch included) */
    bodyOverflowBefore = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setBackgroundInert(true);
    var first = host.querySelector("[data-close]");
    if (first) first.focus();
  }

  function closeSheet() {
    var host = $("#sheet");
    if (!host || host.hidden) return;
    host.hidden = true;
    document.body.style.overflow = bodyOverflowBefore || "";
    bodyOverflowBefore = null;
    setBackgroundInert(false);
    var back = lastFocus;
    lastFocus = null;
    if (back && typeof back.focus === "function" && document.contains(back)) back.focus();
  }

  /* A single-sign detail sheet, reused by the alphabet grid and vocab cards */
  function openSign(key) {
    var s = SIGNS[key], w = WORDS[key];
    if (!s && !w) return;
    var body = s
      ? { label: key, shape: s.shape, how: s.how, tip: s.tip, kind: "Fingerspelling" }
      : { label: w.label, shape: w.shape, how: w.how, tip: w.tip, kind: "Vocabulary" };
    var known = s ? state.letters.indexOf(key) >= 0 : state.words.indexOf(key) >= 0;
    var isNext = (s && key === frontierLetter()) || (w && key === frontierWord());

    var host = $("#sheet");
    var art = tile(body.shape, "t1", s ? key : "")
      .replace('class="tile-art t1"', 'class="tile-art t1" style="max-width:190px;margin:0 auto 18px"');
    if (s && MOVE_HINT[key]) {
      art = art.replace("</div>", motionHint(key) + "</div>");
    }
    var cta = known ? "" :
      '<button class="btn" id="sheetPractice" type="button" style="width:100%;margin-top:16px">' +
      (isNext ? "Practice now to unlock " + esc(body.label) : "Practice this in a quiz") + "</button>";
    host.innerHTML =
      '<div class="card" style="max-width:460px;margin:0 auto">' +
        '<div class="row" style="justify-content:space-between;margin-bottom:14px">' +
          '<span class="pill">' + body.kind + (known ? "" : " · not learned yet") + "</span>" +
          '<button class="iconbtn" data-close aria-label="Close">' + icon("i-x") + "</button>" +
        "</div>" +
        art +
        '<h2 id="sheetTitle" style="text-align:center;font-size:28px;margin-bottom:6px">' + esc(body.label) + "</h2>" +
        '<p style="text-align:center;color:var(--muted);margin-bottom:18px">' + esc(body.how) + "</p>" +
        '<div class="row" style="background:var(--soft);padding:14px;border-radius:16px;align-items:flex-start">' +
          icon("i-eye", "stroke:var(--accent)") +
          '<span style="font-size:14px"><b>Watch out:</b> ' + esc(body.tip) + "</span>" +
        "</div>" +
        cta +
      "</div>";
    host.setAttribute("aria-labelledby", "sheetTitle");
    host.removeAttribute("aria-label");
    openSheet();
  }

  function renderLearn() {
    renderAlpha();

    var lvlHost = $("#levels");
    if (lvlHost) {
      var doneCount = state.lessonsDone.length;
      lvlHost.innerHTML = LEVELS.map(function (L, i) {
        var isFirst = i === 0;
        var done = isFirst ? doneCount : 0;
        var pct = isFirst ? Math.round(done / LESSONS.length * 100) : 0;
        var pill = isFirst
          ? (done >= LESSONS.length ? '<span class="pill good">Complete</span>'
            : done > 0 ? '<span class="pill good">In progress</span>'
            : '<span class="pill">Not started</span>')
          : (i === 1 ? '<span class="pill">Next up</span>' : '<span class="pill warn">Locked</span>');
        var foot = isFirst
          ? '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
            '<div class="row" style="justify-content:space-between"><span class="eyebrow num">' +
            done + " of " + LESSONS.length + ' lessons</span><a class="btn sm" href="#lesson">' +
            (done >= LESSONS.length ? "Review" : "Resume") + "</a></div>"
          : '<div class="row" style="justify-content:space-between"><span class="eyebrow num">' + L.total +
            ' lessons planned</span><span class="eyebrow">Coming soon</span></div>';
        return '<article class="card level"><div class="num-badge">' + L.n + "</div>" + pill +
          "<h3>" + L.title + '</h3><p class="eyebrow">' + L.blurb + "</p>" + foot + "</article>";
      }).join("");
    }

    /* Every lesson in LESSONS is content-complete, so none of them is gated:
       the learner can take them in any order and each one tracks its own steps. */
    var lesHost = $("#lessonGrid");
    if (lesHost) {
      lesHost.innerHTML = LESSONS.map(function (L) {
        var done = state.lessonsDone.indexOf(L.id) >= 0;
        var inner =
          '<div class="tile-art ' + L.tile + '">' + sig(L.shape) +
          '<span class="play">' + icon("i-play", "width:16px;height:16px;color:#fff") + "</span>" +
          '<span class="dur">' + L.dur + "</span></div>" +
          "<b>" + L.title + "</b>";
        if (done) {
          inner += '<div class="meta"><span>Lesson ' + L.n + '</span><span class="pill good">Done</span></div>';
        } else {
          inner += '<div class="bar"><i style="width:' + Math.round(clamp(state.lessonStep[L.id] || 0, 0, 6) / 6 * 100) + '%"></i></div>';
        }
        return '<a class="card thumb" href="#lesson" data-lesson="' + L.id + '"' +
          (state.currentLesson === L.id ? ' style="border-color:var(--accent)"' : "") + ">" + inner + "</a>";
      }).join("");
    }

    /* Capstone: a deliberate finish line once every available lesson is done,
       so the end of the current curriculum does not just read as dead ends. */
    var cap = $("#capstone");
    if (cap) {
      var allDone = allLessonsDone();
      if (allDone) {
        var totalSigns = ALPHA.length + WORD_ORDER.length;
        $("#capNote").textContent = "You've completed all " + LESSONS.length + " lessons, learned " +
          fmt(learnedCount()) + " of " + totalSigns + " signs and earned " + fmt(state.xp) +
          " XP. Levels 2–3 and conversation phrases are still being written, so there is nothing else to unlock today. Keep your signs sharp with mixed practice — it pulls from everything you know.";
        var capReview = $("#capReview");
        if (capReview) capReview.setAttribute("data-lesson", LESSONS[0].id);
      }
      cap.hidden = !allDone || (learnFilter !== "all" && learnFilter !== "vocab");
    }
  }

  function allLessonsDone() {
    return LESSONS.length > 0 && LESSONS.every(function (L) { return state.lessonsDone.indexOf(L.id) >= 0; });
  }

  /* The next lesson still to do, in course order (null when all are done). */
  function nextLessonToDo() {
    for (var i = 0; i < LESSONS.length; i++) {
      if (state.lessonsDone.indexOf(LESSONS[i].id) < 0) return LESSONS[i];
    }
    return null;
  }

  /* The lesson the "continue"/default links open: the one last opened, or for
     a learner who has not opened one yet, the next lesson still to do. */
  function activeLesson() {
    var id = state.currentLesson;
    if (id) {
      for (var i = 0; i < LESSONS.length; i++) if (LESSONS[i].id === id) return LESSONS[i];
    }
    return nextLessonToDo() || LESSONS[0];
  }

  function parseDur(s) { var p = String(s || "0:00").split(":"); return (+p[0] || 0) * 60 + (+p[1] || 0); }
  function fmtDur(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ":" + pad2(sec % 60); }

  /* --- Lesson: driven by whichever lesson is open --- */
  function renderLesson() {
    var L = activeLesson();
    state.currentLesson = L.id;
    var done = state.lessonsDone.indexOf(L.id) >= 0;
    /* A finished lesson stores step 6. Clamp the display to the final step so
       reopening it reads "Step 6 of 6", never "Step 7 of 6". */
    var step = clamp(Math.floor(state.lessonStep[L.id] || 0), 0, 5);

    $("#lessonEyebrow").innerHTML = '<a href="#learn" style="color:var(--accent);font-weight:700">Beginner</a> · Unit ' +
      L.unit + " · Lesson " + L.n;
    $("#lessonTitle").textContent = L.title;
    $("#lessonDur").textContent = L.dur.split(":")[0] + " min";
    var xpChip = $("#lessonXp");
    if (xpChip) xpChip.textContent = done ? "Review" : "+60 XP";

    /* The sign on screen, the caption, and the playback position all follow the step */
    var pkey = L.vocab[Math.min(step, L.vocab.length - 1)];
    var primary = WORDS[pkey];
    var art = $("#playerArt");
    if (art) art.innerHTML = sig(primary.shape);

    var cap = $("#playerCap");
    if (cap) {
      cap.textContent = primary.label.toUpperCase() + " · sign with your dominant hand";
      cap.hidden = !state.captions;
    }
    var total = parseDur(L.dur), elapsed = Math.round(total * step / 6), frac = Math.round(step / 6 * 100);
    var pEl = $("#playerElapsed"), dEl = $("#playerDur"), pBar = $("#playerBar");
    if (pEl) pEl.textContent = fmtDur(elapsed);
    if (dEl) dEl.textContent = fmtDur(total);
    if (pBar) {
      pBar.style.width = frac + "%";
      var pb = pBar.parentNode;
      pb.setAttribute("aria-valuenow", frac);
      pb.setAttribute("aria-valuetext", fmtDur(elapsed) + " of " + fmtDur(total));
    }

    /* Vocabulary strip */
    var vh = $("#vocab");
    if (vh) {
      vh.innerHTML = L.vocab.map(function (k, i) {
        var w = WORDS[k];
        return '<button class="card vcard flat' + (i === step ? " now" : "") + '" data-word="' + k + '" type="button">' +
          '<div class="tile-art t' + ((i % 6) + 1) + '">' + sig(w.shape) + "</div>" +
          "<b>" + esc(w.label) + "</b><span>" + esc(w.how.split(",")[0]) + "</span></button>";
      }).join("");
      $("#vocabCount").textContent = Math.min(step + 1, L.vocab.length) + " of " + L.vocab.length + " watched";
    }

    /* Step meter: two steps each of Watch, Copy, Quiz */
    var segs = $("#segs");
    if (segs) {
      segs.innerHTML = [0, 1, 2, 3, 4, 5].map(function (i) {
        return '<i class="' + (i < step || done ? "d" : i === step ? "c" : "") + '"></i>';
      }).join("");
      $("#stepLabel").textContent = "Step " + (step + 1) + " of 6";
      $("#stepPill").textContent = done ? "Done" : STEPS[Math.min(Math.floor(step / 2), 2)];
      segs.setAttribute("aria-label", "Lesson progress: step " + (step + 1) + " of 6" + (done ? ", completed" : ""));
    }
    var nextBtn = $("#nextStep");
    if (nextBtn) nextBtn.textContent = done ? "Finish review" : (step === 5 ? "Finish lesson" : "Next step");

    /* How-to steps, written from the sign's real description */
    $("#howToTitle").textContent = "How to sign " + primary.label.toUpperCase();
    $("#stepsList").innerHTML = splitHow(primary.how).map(function (s) {
      return "<li><div><b>" + esc(s[0]) + "</b><span>" + esc(s[1]) + "</span></div></li>";
    }).join("");
    $("#lessonTip").textContent = primary.tip;

    /* Added: Handshape / Location / Movement breakdown for the sign on screen */
    renderHLM(pkey);
  }

  /* The three parameters every sign is built from, written as readable rows.
     Vocabulary comes from HLM in data.js; a letter falls back to the FEAT
     table so the card still has something true to say. */
  function renderHLM(key) {
    var body = $("#hlmBody"), kindEl = $("#hlmKind");
    if (!body) return;
    var rows = hlmRows(key);
    if (!rows) { body.innerHTML = ""; return; }

    var icons = ["i-shape", "i-pin", "i-move"];
    kindEl.textContent = SIGNS[key] ? "Fingerspelling" : "Vocabulary";

    body.innerHTML = rows.map(function (r, i) {
      return '<div class="row-it"><span class="k">' + r[0] + "</span>" +
        icon(icons[i], "stroke:var(--accent);width:17px;height:17px;flex:none;margin-top:2px") +
        '<span class="v">' + esc(r[1]) + "</span></div>";
    }).join("");
  }

  /* Turn one sentence of description into its real steps. Splits only where
     the description itself says what happens next ("then"), and never pads
     with filler: a one-clause sign is a single step. */
  function splitHow(text) {
    var clean = String(text).replace(/\.$/, "").trim();
    var parts = clean.split(/\s*,?\s+then\s+/i).map(function (p) { return p.trim(); }).filter(Boolean);
    if (parts.length > 3) parts = parts.slice(0, 2).concat([parts.slice(2).join(" then ")]);
    if (!parts.length) return [];
    var titles = parts.length === 1 ? ["Form the sign"]
      : parts.length === 2 ? ["Start in position", "Add the movement"]
      : ["Start in position", "Add the movement", "Finish cleanly"];
    return parts.map(function (p, i) {
      return [titles[i], p.charAt(0).toUpperCase() + p.slice(1) + "."];
    });
  }

  /* ======================================================================
     6b. HLM — Handshape / Location / Movement
          Used by the lesson breakdown card and the Practice mistake panel
     ====================================================================== */

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function trimDot(s) { return String(s).replace(/\s*\.$/, ""); }

  var SHAPE_DIR = {
    fist:   "with the fingers curled in",
    curled: "with the fingers curled down",
    up:     "pointing straight up",
    side:   "pointing sideways",
    down:   "pointing downward",
    curved: "curved into an open C",
    circle: "with the fingertips meeting in a circle",
    hooked: "with the index hooked into a curve",
    out:    "with the thumb and pinky extended"
  };

  /* Three readable rows for any key the app knows about. */
  function hlmRows(key) {
    if (HLM[key]) {
      var h = HLM[key];
      return [["Handshape", h.hs], ["Location", h.loc], ["Movement", h.mv]];
    }
    return letterRows(key);
  }

  /* Fingerspelling: the location never changes, so letters differ only by
     handshape and movement — which is exactly the lesson worth spelling out. */
  function letterRows(L) {
    var f = FEAT[L];
    if (!f) return null;

    var hs = cap(COUNT_WORDS[f.n]) + " extended, " + SHAPE_DIR[f.dir] + ". " + cap(f.thumb) + ".";
    if (f.spread) hs += " " + cap(SPREAD_WORDS[f.spread]) + ".";
    if (f.cross) hs += " The two fingers cross over each other.";

    var mv = f.move
      ? "The hand draws a path: " + f.move + "."
      : "Holds still — the hand stays in place while the fingers form the shape.";

    return [
      ["Handshape", hs],
      ["Location", "Neutral space in front of your shoulder. Every letter is made in the same spot, so letters differ by handshape only."],
      ["Movement", mv]
    ];
  }

  /* Plain-language comparison of the sign you picked against the right one. */
  function explainDiff(pick, right) {
    var pickLetter = !!SIGNS[pick], rightLetter = !!SIGNS[right];

    /* One is fingerspelling, the other a whole sign — a different category. */
    if (pickLetter !== rightLetter) {
      return [pickLetter
        ? optionText(pick) + " is a fingerspelled letter: one handshape held still in neutral space. " +
          optionText(right) + " is a whole sign, with a location on the body and a movement of its own."
        : optionText(pick) + " is a whole sign, with a location on the body and a movement of its own. " +
          optionText(right) + " is a fingerspelled letter: one handshape held still in neutral space."];
    }

    var A = hlmRows(pick), B = hlmRows(right);
    if (!A || !B) return null;

    var out = [];
    for (var i = 0; i < A.length; i++) {
      if (trimDot(A[i][1]) !== trimDot(B[i][1])) {
        out.push(A[i][0] + " — yours: " + trimDot(A[i][1]) + ". Correct: " + trimDot(B[i][1]) + ".");
      }
    }
    if (!out.length) {
      out.push("These two share the same handshape, location and movement. Look again at which handshape the question is really showing.");
    }
    return out;
  }

  /* --- Progress --- */
  function renderProgress() {
    var mins = weekMinutes();
    var labels = weekLabels();
    var max = Math.max.apply(null, mins.concat([1]));

    /* Header range reflects the real last seven days */
    var rangeEl = $("#progressRange");
    if (rangeEl) {
      var a = dayFromKey(today(-6)), b = dayFromKey(today(0));
      var sameMonth = a.getMonth() === b.getMonth();
      rangeEl.textContent = a.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + " – " +
        b.toLocaleDateString("en-US", sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" });
    }

    var streakNote = state.streak === 0 ? "Sign today to start one"
      : state.streak > state.bestStreak ? "New personal best"
      : state.streak === state.bestStreak ? "Personal best" : "Best " + state.bestStreak + " days";
    var kpis = [
      ["i-bolt", "var(--accent)", "XP this week", fmt(weekXp()), "Live from your last 7 days"],
      ["i-flame", "#F08A24", "Current streak", state.streak + (state.streak === 1 ? " day" : " days"), streakNote],
      ["i-globe", "var(--accent)", "Signs learned", fmt(learnedCount()), plural(state.letters.length, "letter") + " · " + plural(state.words.length, "word")],
      ["i-clock", "var(--accent)", "Time practiced", totalPractice(), "Goal " + state.dailyGoal + " min a day"]
    ];
    $("#kpis").innerHTML = kpis.map(function (k) {
      return '<article class="card kpi"><span class="eyebrow">' + icon(k[0], "stroke:" + k[1] + ";width:18px;height:18px") +
        k[2] + '</span><b class="num">' + k[3] + '</b><span class="delta">' + k[4] + "</span></article>";
    }).join("");

    var chart = $("#chart");
    if (chart) {
      chart.setAttribute("aria-label", "Weekly activity in minutes: " +
        labels.map(function (lb, i) { return lb + " " + mins[i]; }).join(", "));
      chart.innerHTML =
        '<div class="gl" style="top:12px"></div>' +
        '<div class="gl" style="top:calc(12px + (100% - 12px - 28px)/3)"></div>' +
        '<div class="gl" style="top:calc(12px + 2*(100% - 12px - 28px)/3)"></div>' +
        labels.map(function (lb, i) {
          var pct = Math.round(mins[i] / max * 88);
          var isToday = i === 6;
          return '<div class="col' + (isToday ? " today" : "") + '"><i class="' + (isToday ? "" : mins[i] === max ? "hi" : "") +
            '" style="height:' + Math.max(pct, 6) + "%;" + (isToday ? "background:var(--lav)" : "") + '">' +
            '<em class="num">' + mins[i] + "</em></i><span>" + lb + "</span></div>";
        }).join("");
    }

    var lvl = levelFor(state.xp), into = state.xp % 400, pct = Math.round(into / 400 * 100);
    $("#lvlRing").style.setProperty("--p", pct);
    $("#lvlRing").querySelector("b").textContent = pct + "%";
    $("#lvlRing").setAttribute("aria-label", pct + " percent of the way to level " + (lvl + 1));
    $("#lvlFrom").textContent = "Level " + lvl;
    $("#lvlTo").textContent = "Level " + (lvl + 1) + " · " + levelName(lvl + 1);
    $("#lvlSub").textContent = levelName(lvl) + " · " + fmt(state.xp) + " of " + fmt((lvl) * 400 + 400) + " XP";
    $("#lvlTitle").textContent = "Level " + lvl;

    renderXpTrend();
    renderAchievements();
  }

  /* --- XP over the last 8 weeks: rolling 7-day sums taken from state.days --- */
  function niceCeil(v) {
    if (!(v > 0)) return 1;
    var mag = Math.pow(10, Math.floor(Math.log(v) / Math.LN10));
    var f = v / mag, steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10], n = 10;
    for (var i = 0; i < steps.length; i++) if (f <= steps[i]) { n = steps[i]; break; }
    var m = n * mag;
    if (m >= 2 && Math.abs(m / 2 - Math.round(m / 2)) > 1e-9) m = Math.ceil(m); /* keep the midpoint whole */
    if (m >= 2 && Math.round(m) % 2 !== 0) m = Math.round(m) + 1;
    return Math.round(m);
  }

  function smoothLine(pts, top, base) {
    var cl = function (y) { return Math.max(top, Math.min(base, y)); };
    var d = "M" + pts[0][0].toFixed(1) + " " + pts[0][1].toFixed(1);
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      var c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = cl(p1[1] + (p2[1] - p0[1]) / 6);
      var c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = cl(p2[1] - (p3[1] - p1[1]) / 6);
      d += "C" + c1x.toFixed(1) + " " + c1y.toFixed(1) + " " + c2x.toFixed(1) + " " + c2y.toFixed(1) + " " +
        p2[0].toFixed(1) + " " + p2[1].toFixed(1);
    }
    return d;
  }

  function renderXpTrend() {
    var svg = $("#xpChart"), pill = $("#xpPill");
    if (!svg) return;

    var weeks = [], starts = [], total = 0;
    for (var w = 7; w >= 0; w--) {
      var sum = 0;
      for (var d = 0; d < 7; d++) {
        var day = state.days[today(-(w * 7 + d))];
        if (day) sum += day.xp || 0;
      }
      weeks.push(sum);
      starts.push(dayFromKey(today(-(w * 7 + 6))));
      total += sum;
    }

    var X0 = 70, X1 = 680, TOP = 24, MID = 87, BASE = 150;
    var step = (X1 - X0) / 7;
    var max = niceCeil(Math.max.apply(null, weeks));
    var pts = weeks.map(function (v, i) {
      return [X0 + i * step, BASE - (v / max) * (BASE - TOP)];
    });

    var line = smoothLine(pts, TOP, BASE);
    var area = line + "L" + pts[7][0].toFixed(1) + " " + BASE + "L" + pts[0][0].toFixed(1) + " " + BASE + "Z";
    var last = pts[7];

    var xlabels = starts.map(function (dt, i) {
      var lb = dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      return '<text x="' + (X0 + i * step).toFixed(1) + '" y="178" text-anchor="middle">' + esc(lb) + "</text>";
    }).join("");

    svg.innerHTML =
      '<defs><linearGradient id="xpGrad" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="var(--accent)" stop-opacity=".32"/>' +
        '<stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>' +
      '<g stroke="var(--line)" stroke-dasharray="4 4"><path d="M' + X0 + " " + TOP + "H" + X1 +
        "M" + X0 + " " + MID + "H" + X1 + '"/></g>' +
      '<path d="M' + X0 + " " + BASE + "H" + X1 + '" stroke="var(--line)"/>' +
      '<g class="yl" text-anchor="end"><text x="' + (X0 - 8) + '" y="' + (TOP + 4) + '">' + fmt(max) + "</text>" +
        '<text x="' + (X0 - 8) + '" y="' + (MID + 4) + '">' + fmt(max / 2) + "</text>" +
        '<text x="' + (X0 - 8) + '" y="' + (BASE + 4) + '">0</text></g>' +
      '<path d="' + area + '" fill="url(#xpGrad)"/>' +
      '<path d="' + line + '" fill="none" stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round"/>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="7" fill="var(--surface)" stroke="var(--accent)" stroke-width="3.5"/>' +
      '<g class="xl">' + xlabels + "</g>";

    svg.setAttribute("aria-label", total === 0
      ? "Weekly XP over the last 8 weeks: no XP recorded yet"
      : "Weekly XP over the last 8 weeks, week starting " + starts.map(function (dt, i) {
          return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ": " + fmt(weeks[i]);
        }).join(", ") + ". Total " + fmt(total) + " XP.");

    if (pill) {
      var prev = weeks[0] + weeks[1] + weeks[2] + weeks[3];
      var recent = weeks[4] + weeks[5] + weeks[6] + weeks[7];
      if (total === 0) { pill.textContent = "No XP yet"; pill.className = "pill"; }
      else if (prev > 0) {
        var growth = Math.round((recent - prev) / prev * 100);
        pill.textContent = (growth < 0 ? "\u2212" : "+") + Math.abs(growth) + "%";
        pill.className = growth >= 0 ? "pill good" : "pill";
      } else { pill.textContent = "First month"; pill.className = "pill good"; }
    }
  }

  function totalPractice() {
    var m = 0;
    for (var k in state.days) m += state.days[k].minutes || 0;
    return Math.floor(m / 60) + "h " + (m % 60) + "m";
  }

  function renderAchievements() {
    var defs = [
      { id: "streak14", cls: "m1", ic: "i-flame", name: "Two weeks strong", when: function () { return state.streak >= 14; }, note: function () { return state.streak + " day streak"; } },
      { id: "signs20", cls: "m3", ic: "i-star", name: "Twenty signs", when: function () { return learnedCount() >= 20; }, note: function () { return Math.min(learnedCount(), 20) + " of 20 signs"; } },
      { id: "perfect", cls: "m4", ic: "i-check", name: "Perfect lesson", when: function () { return !!state.perfectQuiz; }, note: function () { return state.perfectQuiz ? "No mistakes" : "Score a flawless quiz"; } },
      { id: "night", cls: "m2", ic: "i-bolt", name: "Night signer", when: function () { return (state.nightSessions || 0) >= 5; }, note: function () { return (state.nightSessions || 0) + " of 5 late sessions"; } },
      { id: "alpha", cls: "", ic: "i-trophy", name: "Alphabet master", when: function () { return state.letters.length >= 26; }, note: function () { return state.letters.length + " of 26 letters"; } },
      { id: "month", cls: "", ic: "i-globe", name: "Month of signing", when: function () { return state.bestStreak >= 30; }, note: function () { return state.bestStreak + " of 30 days"; } }
    ];
    var host = $("#achievements");
    if (!host) return;
    var earned = defs.filter(function (d) { return d.when(); }).length;
    $("#achCount").textContent = earned + " of " + defs.length + " earned";
    host.innerHTML = defs.map(function (d) {
      var got = d.when();
      return '<article class="card ach' + (got ? "" : " locked") + '"><div class="medal ' +
        (got ? d.cls : "") + '">' + icon(d.ic) + "</div><b>" + d.name + "</b><span>" + d.note() + "</span></article>";
    }).join("");
  }

  /* --- Home --- */
  /* Hero: invites the next lesson still to do (or continues one already
     started), and once every available lesson is done it becomes the
     "all caught up" card that points at mixed practice instead. */
  function renderHero() {
    var title = $("#heroTitle"), copy = $("#heroCopy"), tag = $("#heroTag"),
        btn = $("#heroBtn"), xp = $("#heroXp"), iconUse = $("#heroTagIcon"),
        art = $(".hero .art svg");
    if (!title || !btn || !copy || !tag) return;
    var L = nextLessonToDo();
    if (L) {
      var started = (state.lessonStep[L.id] || 0) > 0;
      var names = L.vocab.map(function (k) { return WORDS[k].label; });
      title.textContent = L.title;
      copy.textContent = plural(names.length, "sign") + " in this lesson: " + names.join(", ") +
        ". Watch, copy, then finish with a quick check.";
      /* Short tag on purpose: on small phones a long pill would wrap into the
         corner where the hand artwork sits. The lesson number is on Learn and
         in the "Continue learning" card. */
      tag.textContent = (started ? "Continue" : "Up next") + " · " + L.dur.split(":")[0] + " min";
      btn.textContent = started ? "Continue lesson" : "Start lesson";
      btn.setAttribute("href", "#lesson");
      btn.setAttribute("data-lesson", L.id);
      if (xp) { xp.textContent = "+60 XP"; xp.hidden = false; }
      if (iconUse) iconUse.setAttribute("href", "#i-clock");
      if (art && typeof handSVG === "function" && art.getAttribute("data-s") !== L.shape) {
        art.setAttribute("data-s", L.shape);
        art.innerHTML = handSVG(L.shape);
      }
    } else {
      title.textContent = "You're all caught up";
      copy.textContent = "Every Unit 2 lesson is done. Mixed practice pulls from everything you know, and new units are on the way.";
      tag.textContent = "Unit 2 complete";
      btn.textContent = "Practice everything";
      btn.setAttribute("href", "#practice");
      btn.removeAttribute("data-lesson");
      if (xp) { xp.textContent = ""; xp.hidden = true; }
      if (iconUse) iconUse.setAttribute("href", "#i-check");
      if (art && typeof handSVG === "function" && art.getAttribute("data-s") !== "HELLO") {
        art.setAttribute("data-s", "HELLO");
        art.innerHTML = handSVG("HELLO");
      }
    }
  }

  function renderHome() {
    var labels = weekLabels();
    var mins = weekMinutes();
    var now = new Date();

    renderHero();

    var dateEl = $("#homeDate");
    if (dateEl) dateEl.textContent = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    var greetEl = $("#homeGreet");
    if (greetEl) {
      var hh = now.getHours();
      greetEl.textContent = (hh < 12 ? "Good morning" : hh < 18 ? "Good afternoon" : "Good evening") + ", " + state.name;
    }

    var wh = $("#weekStrip");
    if (wh) {
      wh.innerHTML = labels.map(function (l, i) {
        var on = mins[i] > 0;
        return "<div>" + l + '<i class="' + (on ? "d" : i === 6 ? "t" : "") + '">' +
          (on ? '<svg viewBox="0 0 24 24"><use href="#i-check"/></svg>' : "") + "</i></div>";
      }).join("");
      wh.setAttribute("aria-label", "Last seven days of practice: " +
        labels.map(function (lb, i) { return lb + (mins[i] > 0 ? " practiced" : " rest"); }).join(", "));
    }

    var big = $("#streakBig");
    if (big) big.textContent = state.streak === 0 ? "No streak yet" : state.streak + " day streak";

    var st = $("#streakCopy");
    if (st) {
      var doneToday = todayMinutes() > 0;
      var next = state.streak + 1;
      if (state.streak === 0) st.textContent = doneToday ? "Streak started — nice work today." : "Sign today to start a streak.";
      else if (doneToday) st.textContent = state.streak >= state.bestStreak
        ? "Your longest yet. Signed today — keep it going."
        : "Signed today — keep it going. Best: " + state.bestStreak + " days.";
      else st.textContent = state.streak >= state.bestStreak
        ? "Your longest yet. Sign today to make it " + next + "."
        : "Sign today to make it " + next + ". Best: " + state.bestStreak + " days.";
    }

    /* Daily challenge: three questions plus a 25 XP bonus, once a day.
       Every bit of the button is re-derived from state, so Reset restores it. */
    var ch = $("#challengeCount");
    if (ch) ch.textContent = state.challengeDone ? "Completed today · +25 XP bonus earned"
      : plural(challengeCount(), "question") + " · +25 XP bonus";
    var btn = $("#challengeBtn");
    if (btn) {
      if (state.challengeDone) {
        btn.textContent = "Come back tomorrow";
        btn.removeAttribute("href");
        btn.setAttribute("aria-disabled", "true");
        btn.style.opacity = ".6";
      } else {
        btn.textContent = "Take the challenge";
        btn.setAttribute("href", "#practice");
        btn.removeAttribute("aria-disabled");
        btn.style.opacity = "";
      }
    }
    var reset = $("#challengeReset");
    if (reset) {
      var end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
      var left = Math.max(0, end - now);
      var hrs = Math.floor(left / 3600000), mnt = Math.floor((left % 3600000) / 60000);
      reset.textContent = "Resets in " + (hrs > 0 ? hrs + "h " + mnt + "m" : mnt + "m");
    }

    syncChrome();
  }

  function renderProfile() {
    $("#profName").textContent = [state.name, state.lastName].filter(Boolean).join(" ") || state.name;
    var joined = dayFromKey(state.joined);
    var since = isNaN(joined.getTime()) ? "today"
      : joined.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    $("#profSub").textContent = "Learning since " + since + " · Level " + levelFor(state.xp);
    $("#profAv").textContent = state.initials;

    var stats = [
      ["Total XP", fmt(state.xp)],
      ["Longest streak", state.bestStreak + " days"],
      ["Signs learned", fmt(learnedCount())],
      ["Lessons done", state.lessonsDone.length]
    ];
    $("#profStats").innerHTML = stats.map(function (s) {
      return '<article class="card kpi"><span class="eyebrow">' + s[0] + '</span><b class="num">' + s[1] + "</b></article>";
    }).join("");

    $("#goalVal").innerHTML = state.dailyGoal + " min " + icon("i-chev", "width:16px;height:16px");
    $("#speedVal").innerHTML = state.speed + "x " + icon("i-chev", "width:16px;height:16px");
    $("#remVal").textContent = state.reminder;
    $("#capTog").classList.toggle("on", !!state.captions);
    $("#themeTog").classList.toggle("on", isDark());

    /* Mini achievements mirror the real Progress achievements */
    var ma = $("#miniAch");
    if (ma) {
      var picks = [
        { got: state.streak >= 14, cls: "m1", ic: "i-flame", name: "Two weeks" },
        { got: learnedCount() >= 20, cls: "m3", ic: "i-star", name: "Twenty signs" },
        { got: !!state.perfectQuiz, cls: "m4", ic: "i-check", name: "Flawless" }
      ];
      ma.innerHTML = picks.map(function (a) {
        return '<div class="ach' + (a.got ? "" : " locked") + '" style="padding:6px"><div class="medal ' + (a.got ? a.cls : "") +
          '" style="width:54px;height:54px">' + icon(a.ic) + "</div><b>" + a.name + "</b></div>";
      }).join("");
    }

    $("#miniLessons").textContent = state.lessonsDone.length;
    $("#miniXp").textContent = fmt(weekXp());
    $("#miniSigns").textContent = state.letters.length + state.words.length;
  }

  /* ======================================================================
     7. QUIZ ENGINE
     ====================================================================== */

  var quiz = null;

  /* Hearts refill on a new day, and one comes back per correct answer.
     Running dry never blocks practice — it just costs you the bonus. */
  function refillHearts() {
    if (state.lastHeartDay !== today(0)) {
      state.hearts = state.maxHearts;
      state.lastHeartDay = today(0);
    }
  }

  /* Everything a quiz can ask: what the learner knows PLUS the next letter and
     next word to learn. Answering a frontier item correctly is what unlocks
     the next one. */
  function askPool() {
    var ask = [];
    state.letters.forEach(function (l) { ask.push({ key: l, type: "letter" }); });
    state.words.forEach(function (w) { ask.push({ key: w, type: "word" }); });
    var fl = frontierLetter(), fw = frontierWord();
    if (fl) ask.push({ key: fl, type: "letter" });
    if (fw) ask.push({ key: fw, type: "word" });
    return ask;
  }

  /* How many questions a practice run gets. Never more than the pool of
     distinct items, so a question is never repeated inside one quiz (the very
     first run after a reset is two items, so it is two questions). */
  function practiceCount() {
    return Math.min(10, Math.max(1, askPool().length));
  }
  /* The daily challenge is three questions, or fewer on a brand-new account
     whose pool is still smaller than that. */
  function challengeCount() {
    return Math.min(3, Math.max(1, askPool().length));
  }

  /* Build a set of questions from the pool above. Distractor options come from
     the full sign set, so a short known-list still gives four choices. */
  function buildQuiz(count, source) {
    refillHearts();
    var ask = shuffle(askPool());
    if (!ask.length) return null;

    var all = [];
    ALPHA.forEach(function (l) { all.push({ key: l, type: "letter" }); });
    WORD_ORDER.forEach(function (w) { all.push({ key: w, type: "word" }); });

    var n = Math.min(count, ask.length);
    var qs = ask.slice(0, n).map(function (pick) { return makeQuestion(pick, all); });
    return { questions: qs, i: 0, correct: 0, hearts: state.hearts, source: source || "practice" };
  }

  function makeQuestion(pick, all) {
    var others = shuffle(all.filter(function (p) { return p.key !== pick.key; })).slice(0, 3);
    var options = shuffle([pick].concat(others));

    /* Two shapes of question so it is not repetitive:
       show a sign → pick its meaning, or show a meaning → pick its sign. */
    var showSign = Math.random() < 0.5;
    var answerIndex = options.indexOf(pick);

    return {
      kind: pick.type,
      showSign: showSign,
      prompt: showSign
        ? (pick.type === "letter" ? "Which letter is this?" : "What does this sign mean?")
        : (pick.type === "letter" ? "Fingerspell this letter" : "Which sign is this?"),
      answerKey: pick.key,
      answerIndex: answerIndex,
      options: options
    };
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function setQuizProgress(pct, now, text) {
    var bar = $("#quizProgress");
    if (!bar) return;
    bar.style.width = pct + "%";
    var pb = bar.parentNode;
    pb.setAttribute("aria-valuenow", now);
    pb.setAttribute("aria-valuetext", text);
  }

  function renderQuiz() {
    var host = $("#quizArea");
    if (!host) return;

    if (!quiz) {
      refillHearts(); /* morning refill shows up as soon as Practice is opened */
      host.innerHTML = quizIdle();
      $("#quizEyebrow").textContent = "Mixed review · letters and words";
      setQuizProgress(0, 0, "Not started");
      paintHearts(state.hearts);
      return;
    }

    if (quiz.i >= quiz.questions.length) { renderQuizResult(); return; }

    var q = quiz.questions[quiz.i];
    var pct = Math.round(quiz.i / quiz.questions.length * 100);
    setQuizProgress(pct, pct, quiz.i + " of " + quiz.questions.length + " answered");
    $("#quizEyebrow").textContent = (quiz.source === "challenge" ? "Daily challenge" : "Mixed review") +
      " · Question " + (quiz.i + 1) + " of " + quiz.questions.length;
    paintHearts(quiz.hearts);

    var shapeOf = function (key) { return SIGNS[key] ? SIGNS[key].shape : WORDS[key].shape; };
    var labelOf = function (key) { return SIGNS[key] ? key : WORDS[key].label; };

    var promptArt = q.showSign
      ? tile(shapeOf(q.answerKey), "t1", q.kind === "letter" ? q.answerKey : "")
      : '<div class="tile-art t2" style="display:grid;place-items:center"><b style="font-family:var(--font-d);font-size:44px;color:var(--ink)">' +
        esc(labelOf(q.answerKey)) + "</b></div>";

    host.innerHTML =
      '<article class="card q">' +
        '<div class="prompt">' + promptArt +
          '<div><span class="pill">' + (q.kind === "letter" ? "Fingerspelling" : "Vocabulary") + "</span>" +
          '<h2 style="margin-top:10px">' + q.prompt + "</h2>" +
          '<p class="eyebrow" style="margin-top:6px">' +
            (q.showSign ? "Look at the hand, then choose." : "Read it, then find the sign.") + "</p></div>" +
        "</div>" +
        '<div class="choices" id="choices">' + q.options.map(function (o, i) {
          var inner;
          if (q.showSign) {
            /* prompt shows the sign → choices are the words/letters */
            inner = '<span class="k">' + "ABCD"[i] + "</span>" + esc(labelOf(o.key));
          } else {
            /* prompt shows the word/letter → choices are the signs */
            var isL = o.type === "letter";
            inner = '<span class="k">' + "ABCD"[i] + '</span>' +
              '<span class="tile-art choice-art">' + sig(shapeOf(o.key), "", isL ? o.key : "") + "</span>" +
              '<span class="sr">' + esc(isL ? "Sign for the letter " + o.key : "Sign for " + WORDS[o.key].label) + "</span>";
          }
          return '<button class="choice" data-i="' + i + '" type="button">' + inner +
            '<svg class="ic st" aria-hidden="true"><use href="#i-check"/></svg></button>';
        }).join("") + "</div>" +
        '<div id="feedback"></div>' +
      "</article>";

    $("#choices").onclick = function (e) {
      var b = e.target.closest(".choice");
      if (!b || host.dataset.locked === "1") return;
      answer(parseInt(b.getAttribute("data-i"), 10));
    };
  }

  function quizIdle() {
    var n = practiceCount();
    var extra = [];
    var fl = frontierLetter(), fw = frontierWord();
    if (fl) extra.push(fl);
    if (fw) extra.push(WORDS[fw].label);
    var known = state.letters.length + state.words.length;
    var text = known === 0
      ? n + " questions to get you started — meet " + extra.join(" and ") + ", then unlock more as you go."
      : n + " questions from what you know (" + plural(state.letters.length, "letter") + ", " +
        plural(state.words.length, "word") + ")" +
        (extra.length ? ", plus " + extra.join(" and ") + " to unlock next." : ".");
    return '<article class="card q" style="text-align:center">' +
      '<div class="tile-art t1" style="width:130px;margin:0 auto 18px">' + sig("HELLO") + "</div>" +
      '<h2>Ready when you are</h2>' +
      '<p class="eyebrow" style="margin:8px 0 20px">' + esc(text) + "</p>" +
      '<button class="btn" id="startQuiz" type="button">Start practice</button></article>';
  }

  function heartRow(n) {
    var out = "";
    for (var i = 0; i < state.maxHearts; i++) {
      out += '<svg class="ic" aria-hidden="true" style="width:20px;height:20px;stroke:' +
        (i < n ? "#FF7D90" : "var(--line)") + ';fill:' + (i < n ? "#FF7D90" : "none") + '"><use href="#i-flame"/></svg>';
    }
    return out;
  }

  /* Added: side-by-side mistake panel — your pick next to the right sign,
     with the handshape / location / movement difference spelled out. */
  function mcell(key, tag, cls) {
    var isLetter = !!SIGNS[key];
    var shape = isLetter ? SIGNS[key].shape : WORDS[key].shape;
    var label = isLetter ? key : WORDS[key].label;
    return '<div class="mcell ' + cls + '">' +
      tile(shape, "t1", isLetter ? key : "") +
      '<span class="tagl">' + tag + "</span>" +
      "<b>" + esc(label) + "</b></div>";
  }

  function mistakePanel(q, chosen) {
    var pick = q.options[chosen].key;
    var right = q.options[q.answerIndex].key;
    var why = explainDiff(pick, right) || [];

    return '<div class="mistake" role="group" aria-label="What you picked and what the correct sign is">' +
      mcell(pick, "You picked", "you") +
      mcell(right, "Correct", "right") +
      '<div class="mwhy"><div class="hd">' +
        icon("i-x", "width:14px;height:14px") + "What differs</div>" +
        why.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") +
      "</div></div>";
  }

  function answer(chosen) {
    var q = quiz.questions[quiz.i];
    var host = $("#quizArea");
    var right = chosen === q.answerIndex;
    q.correct = right;

    host.dataset.locked = "1";
    $$("#choices .choice").forEach(function (b, i) {
      if (i === q.answerIndex) b.classList.add("ok");
      else if (i === chosen && !right) b.classList.add("no");
    });

    if (right) {
      quiz.correct++;
      /* A correct answer wins a heart back, up to the cap. */
      if (quiz.hearts < state.maxHearts) quiz.hearts++;
    } else {
      quiz.hearts = Math.max(0, quiz.hearts - 1);
    }

    var good = right
      ? "Correct. " + cap(describe(q.answerKey)) + "."
      : "Not quite — that was " + optionLabel(q, q.answerIndex) + ". " + cap(describe(q.answerKey)) + ".";

    $("#feedback").innerHTML =
      (right ? "" : mistakePanel(q, chosen)) +
      '<div class="feedback" style="' + (right ? "" : "background:var(--badbg);color:var(--bad)") + '">' +
      icon(right ? "i-check" : "i-x") + "<div>" + esc(good) + "</div>" +
      '<button class="btn sm" id="nextQ" type="button" style="margin-left:auto;background:' +
      (right ? "var(--good)" : "var(--bad)") + ';color:var(--bg);box-shadow:none">Continue</button></div>';

    $("#nextQ").onclick = function () {
      quiz.i++;
      host.dataset.locked = "0";
      if (quiz.i >= quiz.questions.length) finishQuiz();
      else renderQuiz();
    };
  }

  function optionLabel(q, i) { return optionText(q.options[i].key); }

  function optionText(key) { return SIGNS[key] ? key : WORDS[key].label; }

  function describe(key) {
    var s = SIGNS[key];
    return trimDot(s ? s.how : WORDS[key].how);
  }

  function finishQuiz() {
    var perfect = quiz.correct === quiz.questions.length;
    var isChallenge = quiz.source === "challenge";
    var gained = quiz.correct * 10 + (perfect ? 20 : 0) + (isChallenge ? 25 : 0);

    state.hearts = quiz.hearts;
    if (perfect) state.perfectQuiz = true;

    /* Only a correctly answered question teaches its sign. A quiz asks about
       at most one unknown letter and one unknown word (the frontier items), so
       adding them here is exactly what unlocks the next tile. */
    var learned = [];
    quiz.questions.forEach(function (q) {
      if (!q.correct) return;
      if (q.kind === "letter" && state.letters.indexOf(q.answerKey) < 0) {
        state.letters.push(q.answerKey);
        learned.push(q.answerKey);
      } else if (q.kind === "word" && state.words.indexOf(q.answerKey) < 0) {
        state.words.push(q.answerKey);
        learned.push(WORDS[q.answerKey].label);
      }
    });
    state.letters.sort();
    quiz.learned = learned;
    quiz.gained = gained;

    if (isChallenge) state.challengeDone = true;

    award(gained, isChallenge ? 3 : 6);
    save();
    renderQuizResult();
    renderAlpha();
  }

  function renderQuizResult() {
    var host = $("#quizArea");
    var total = quiz.questions.length;
    var pct = Math.round(quiz.correct / total * 100);
    var learned = quiz.learned || [];
    var notes = [];
    if (quiz.correct === total) notes.push("includes +20 perfect bonus");
    if (quiz.source === "challenge") notes.push("includes +25 challenge bonus");

    host.innerHTML =
      '<article class="card q" style="text-align:center">' +
        '<div class="ring" role="img" aria-label="Score: ' + pct + ' percent" style="--p:' + pct + ';width:130px;height:130px;margin:0 auto 20px">' +
          '<span style="width:104px;height:104px;font-size:26px">' + pct + "%</span></div>" +
        "<h2>" + (pct === 100 ? "Flawless!" : pct >= 70 ? "Nicely done" : "Keep practicing") + "</h2>" +
        '<p class="eyebrow" style="margin:8px 0 6px">You got ' + quiz.correct + " of " + total + " right</p>" +
        '<p class="eyebrow" style="margin-bottom:6px">+' + quiz.gained + " XP" +
          (notes.length ? " · " + notes.join(" · ") : "") + "</p>" +
        (learned.length
          ? '<p class="eyebrow" style="margin-bottom:6px">New signs unlocked: <b>' + esc(learned.join(", ")) + "</b></p>"
          : "") +
        '<div class="row" style="justify-content:center;gap:10px;margin-top:16px">' +
          '<button class="btn" id="againBtn" type="button">Practice again</button>' +
          '<a class="btn ghost" href="#learn">Back to Learn</a></div>' +
      "</article>";

    setQuizProgress(100, 100, quiz.correct + " of " + total + " correct");
    $("#quizEyebrow").textContent = (quiz.source === "challenge" ? "Daily challenge" : "Mixed review") + " · Results";
    paintHearts(state.hearts);
    $("#againBtn").onclick = function () { startQuiz("practice"); };
    quiz = null;
  }

  function startQuiz(source) {
    quiz = buildQuiz(source === "challenge" ? 3 : 10, source);
    if (!quiz) { toast("No signs available yet"); return; }
    renderQuiz();
  }

  /* ======================================================================
     8. FLASHCARDS + MATCH — the other practice widgets
     ====================================================================== */

  function renderFlash() {
    var host = $("#flashDeck");
    if (!host) return;
    var keys = state.words.length ? state.words : ["HELLO"];
    var idx = 0;

    function paint() {
      var k = keys[idx % keys.length];
      var w = WORDS[k];
      host.innerHTML =
        '<button class="flash" id="flash" aria-label="Flip flashcard">' +
          '<div class="in">' +
            '<div class="face front">' + sig(w.shape) + '<span class="hint">Tap to reveal</span></div>' +
            '<div class="face back"><span class="pill">Vocabulary</span><h3>' + esc(w.label) +
              '</h3><p class="eyebrow">' + esc(w.how) + "</p></div>" +
          "</div></button>" +
        '<div class="row" style="justify-content:space-between;margin-top:12px">' +
          '<span class="eyebrow num">' + ((idx % keys.length) + 1) + " of " + keys.length + "</span>" +
          '<button class="btn ghost sm" id="nextCard" type="button">Next card</button></div>';

      $("#flash").onclick = function () { this.classList.toggle("flip"); };
      $("#nextCard").onclick = function () { idx++; paint(); };
    }
    paint();
  }

  function renderMatch() {
    var host = $("#matchGrid");
    if (!host) return;

    var letters = shuffle(state.letters.slice()).slice(0, 3);
    if (letters.length < 3) letters = ["A", "B", "C"];
    var tiles = shuffle(letters.map(function (l) { return { k: l, shape: SIGNS[l].shape }; }));
    var labels = shuffle(letters.map(function (l) { return { k: l, label: l }; }));

    var cells = [];
    tiles.forEach(function (t, i) { cells.push({ side: "sign", k: t.k, html: sig(t.shape, "", t.k) }); });
    labels.forEach(function (l) { cells.push({ side: "label", k: l.k, html: "<b>" + l.label + "</b>" }); });
    cells = shuffle(cells);

    var sel = null, matched = 0;
    host.innerHTML = cells.map(function (c, i) {
      var inner = c.side === "sign"
        ? '<div class="tile-art t1" style="width:44px;border-radius:10px">' + c.html + "</div>"
        : c.html;
      return '<button class="mt' + (c.side === "sign" ? "" : " txt") + '" data-i="' + i + '" data-k="' + c.k +
        '" type="button" aria-label="' + (c.side === "sign" ? "Sign for the letter " + c.k : "Letter " + c.k) + '">' +
        inner + "</button>";
    }).join("");

    host.onclick = function (e) {
      var b = e.target.closest(".mt");
      if (!b || b.classList.contains("ok")) return;

      if (!sel) { sel = b; b.classList.add("sel"); return; }
      if (sel === b) { b.classList.remove("sel"); sel = null; return; }

      if (sel.getAttribute("data-k") === b.getAttribute("data-k")) {
        sel.classList.remove("sel");
        sel.classList.add("ok");
        b.classList.add("ok");
        matched++;
        if (matched === letters.length) {
          award(15, 2);
          setTimeout(renderMatch, 900);
        }
      } else {
        var a = sel, c = b;
        a.classList.add("no"); c.classList.add("no");
        setTimeout(function () {
          a.classList.remove("no", "sel");
          c.classList.remove("no", "sel");
        }, 550);
      }
      sel = null;
    };
  }

  /* ======================================================================
     9. THEME
     ====================================================================== */

  function isDark() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t === "dark") return true;
    if (t === "light") return false;
    return window.matchMedia("(prefers-color-scheme:dark)").matches;
  }

  function applyTheme() {
    var root = document.documentElement;
    if (state.theme === "auto") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", state.theme);
    var t = $("#themeTog");
    if (t) t.classList.toggle("on", isDark());
  }

  /* ======================================================================
     10. WIRING
     ====================================================================== */

  var learnFilter = "all";      /* which Learn filter tab is active */
  var celebrateCapstone = false; /* set when the final lesson is finished */

  function route() {
    var names = ["home", "learn", "lesson", "practice", "progress", "profile"];
    var h = (location.hash || "#home").slice(1);
    if (names.indexOf(h) < 0) h = "home";
    closeSheet();

    $$(".view").forEach(function (v) { v.classList.toggle("on", v.id === "v-" + h); });
    $$(".nav a,.bnav a").forEach(function (a) {
      if (a.getAttribute("href") === "#" + h) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });

    if (h === "learn") renderLearn();
    if (h === "lesson") renderLesson();
    if (h === "practice") { renderQuiz(); renderFlash(); renderMatch(); }
    if (h === "progress") renderProgress();
    if (h === "profile") renderProfile();
    if (h === "home") renderHome();
    syncChrome();

    window.scrollTo(0, 0);

    /* Finishing the last lesson lands on Learn and brings the capstone into view */
    if (h === "learn" && celebrateCapstone) {
      celebrateCapstone = false;
      var revealCap = function () {
        var cap = $("#capstone");
        if (!cap || cap.hidden) return;
        var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        cap.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
      };
      setTimeout(function () {
        var startY = window.scrollY || 0;
        revealCap();
        /* If the browser's own scroll restoration reset the page just after the
           view changed, the smooth scroll gets cancelled without moving. In
           that case only, ask once more. */
        setTimeout(function () {
          var cap = $("#capstone");
          if (!cap || cap.hidden) return;
          var b = cap.getBoundingClientRect();
          var inView = b.top < window.innerHeight && b.bottom > 0;
          if (!inView && Math.abs((window.scrollY || 0) - startY) < 2) revealCap();
        }, 450);
      }, 100);
    }
  }

  /* Make any element with role="button" respond to Enter and Space. */
  function clickOnKey(el) {
    if (!el) return;
    el.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        el.click();
      }
    });
  }

  /* Learn page filters: All shows everything, the others narrow to one group.
     The capstone belongs to the course list, and only appears when the whole
     available curriculum is complete. */
  function applyLearnFilter(filter) {
    learnFilter = filter;
    $$("#v-learn [data-filter]").forEach(function (b) {
      var on = b.getAttribute("data-filter") === filter;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $$("#v-learn [data-group]").forEach(function (el) {
      el.hidden = filter !== "all" && el.getAttribute("data-group") !== filter;
    });
    var empty = $("#phrasesEmpty");
    if (empty) empty.hidden = filter !== "phrases";
    var cap = $("#capstone");
    if (cap) cap.hidden = !allLessonsDone() || (filter !== "all" && filter !== "vocab");
  }

  function wire() {
    /* Header chips read from state */
    $("#streakChip").textContent = state.streak;
    $("#xpChip").textContent = fmt(state.xp) + " XP";

    /* Theme toggle */
    var tt = $("#themeTog");
    if (tt) tt.onclick = function () {
      state.theme = isDark() ? "light" : "dark";
      save(); applyTheme();
    };

    /* Captions toggle — also hides/shows the caption on the lesson player */
    var ct = $("#capTog");
    if (ct) ct.onclick = function () {
      state.captions = !state.captions;
      save(); ct.classList.toggle("on", state.captions);
      var cap = $("#playerCap");
      if (cap) cap.hidden = !state.captions;
      toast(state.captions ? "Captions on" : "Captions off");
    };

    /* Daily goal, reminder and default speed cycle through sensible options */
    var goals = [10, 20, 30, 45, 60], speeds = [0.5, 0.75, 1, 1.25];
    var reminders = ["7:00 AM", "12:00 PM", "7:30 PM", "9:00 PM"];
    var g = $("#goalRow"), s = $("#speedRow"), rem = $("#remRow");
    if (g) g.onclick = function () {
      var i = goals.indexOf(state.dailyGoal);
      state.dailyGoal = goals[(i + 1) % goals.length];
      save(); $("#goalVal").innerHTML = state.dailyGoal + " min " + icon("i-chev", "width:16px;height:16px");
      syncChrome();
      toast("Daily goal: " + state.dailyGoal + " min");
    };
    if (s) s.onclick = function () {
      var i = speeds.indexOf(state.speed);
      state.speed = speeds[(i + 1) % speeds.length];
      save(); $("#speedVal").innerHTML = state.speed + "x " + icon("i-chev", "width:16px;height:16px");
      toast("Default speed: " + state.speed + "x");
    };
    if (rem) rem.onclick = function () {
      var i = reminders.indexOf(state.reminder);
      state.reminder = reminders[(i + 1) % reminders.length];
      save(); $("#remVal").textContent = state.reminder;
      toast("Daily reminder: " + state.reminder);
    };
    clickOnKey(g); clickOnKey(s); clickOnKey(rem);

    /* Edit profile — just the name, kept in local state */
    var ep = $("#editProfBtn");
    if (ep) ep.onclick = function () {
      var name = prompt("What should we call you?", [state.name, state.lastName].filter(Boolean).join(" "));
      if (name === null) return;
      name = name.trim().replace(/\s+/g, " ");
      if (!name) { toast("Name cannot be empty"); return; }
      var bits = name.split(" ");
      state.name = bits[0];
      state.lastName = bits.slice(1).join(" ");
      state.initials = bits.slice(0, 2).map(function (w) { return w.charAt(0); }).join("").toUpperCase() || "?";
      save(); renderProfile(); syncChrome();
      toast("Profile updated");
    };

    /* Notifications bell — a real status line from today's state */
    var bell = $("#bellBtn");
    if (bell) bell.onclick = function () {
      if (state.challengeDone) toast("Daily challenge done — come back tomorrow");
      else toast("Daily challenge is ready: " + plural(challengeCount(), "question") + ", +25 XP bonus");
    };

    /* Reset progress — two-step inline confirm, then back to a genuine day one */
    var rs = $("#resetBtn"), resetArmed = false, resetTimer = null;
    function disarmReset() {
      resetArmed = false;
      clearTimeout(resetTimer);
      if (rs) { rs.textContent = "Reset"; rs.classList.remove("danger"); }
    }
    if (rs) rs.onclick = function () {
      if (!resetArmed) {
        resetArmed = true;
        rs.textContent = "Confirm reset";
        rs.classList.add("danger");
        toast("Click again to confirm — this clears all progress");
        clearTimeout(resetTimer);
        resetTimer = setTimeout(disarmReset, 6000);
        return;
      }
      disarmReset();
      var fresh = seed();
      fresh.xp = 0; fresh.streak = 0; fresh.bestStreak = 0;
      fresh.lastDay = ""; fresh.lastHeartDay = "";
      fresh.days = {}; fresh.letters = []; fresh.words = [];
      fresh.lessonsDone = []; fresh.lessonStep = {};
      fresh.hearts = fresh.maxHearts;
      fresh.challengeDone = false; fresh.perfectQuiz = false; fresh.nightSessions = 0;
      /* identity and preferences survive a progress reset */
      fresh.name = state.name; fresh.lastName = state.lastName; fresh.initials = state.initials;
      fresh.theme = state.theme; fresh.captions = state.captions;
      fresh.dailyGoal = state.dailyGoal; fresh.speed = state.speed; fresh.reminder = state.reminder;
      state = fresh; quiz = null;
      closeSheet();
      save(); applyTheme();
      route(); toast("Progress reset");
    };

    /* Learn filters (All / Alphabet / Vocabulary / Phrases) */
    $$("#v-learn [data-filter]").forEach(function (b) {
      b.onclick = function () { applyLearnFilter(b.getAttribute("data-filter")); };
    });
    applyLearnFilter("all");

    /* Sheet: Escape, backdrop click and a Tab focus trap */
    var sheet = $("#sheet");
    if (sheet) {
      sheet.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); closeSheet(); return; }
        if (e.key !== "Tab") return;
        var f = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', sheet)
          .filter(function (el) { return !el.disabled && el.offsetParent !== null; });
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
      sheet.addEventListener("click", function (e) { if (e.target === sheet) closeSheet(); });
    }

    document.addEventListener("click", function (e) {
      var l = e.target.closest("[data-lesson]");
      if (l) { state.currentLesson = l.getAttribute("data-lesson"); save(); }

      var w = e.target.closest("[data-word]");
      if (w) openSign(w.getAttribute("data-word"));

      if (e.target.closest("#startQuiz")) startQuiz("practice");
      if (e.target.closest("#challengeBtn")) {
        if (state.challengeDone) { toast("Daily challenge complete — come back tomorrow"); return; }
        if (location.hash !== "#practice") location.hash = "#practice";
        startQuiz("challenge");
      }
      if (e.target.closest("#sheetPractice")) {
        closeSheet();
        if (location.hash !== "#practice") location.hash = "#practice";
        startQuiz("practice");
      }

      if (e.target.closest("[data-close]")) closeSheet();
    });

    /* Progress within a lesson */
    var next = $("#nextStep");
    if (next) next.onclick = function () {
      var id = activeLesson().id;
      var cur = clamp(Math.floor(state.lessonStep[id] || 0), 0, 5);
      var step = cur + 1;
      if (step >= 6) {
        var first = state.lessonsDone.indexOf(id) < 0;
        if (first) {
          state.lessonsDone.push(id);
          award(60, 8);
        }
        state.lessonStep[id] = 6;
        save();
        var finishedAll = first && allLessonsDone();
        if (finishedAll) toast("Unit 2 complete! Every available lesson is done · +60 XP");
        else if (first) toast("Lesson complete! +60 XP");
        else toast("Lesson review complete");
        if (finishedAll) celebrateCapstone = true;
        location.hash = "#learn";
        return;
      }
      state.lessonStep[id] = step;
      save(); renderLesson();
      if (step === 3) toast("Now try it yourself");
    };

    var back = $("#prevStep");
    if (back) back.onclick = function () {
      var id = activeLesson().id;
      var cur = clamp(Math.floor(state.lessonStep[id] || 0), 0, 5);
      state.lessonStep[id] = Math.max(0, cur - 1);
      save(); renderLesson();
    };

    /* Added: Slow motion + Mirror on the lesson player (visual controls only) */
    var slowTog = $("#slowTog");
    if (slowTog) slowTog.onclick = function () {
      var on = slowTog.getAttribute("aria-pressed") !== "true";
      slowTog.setAttribute("aria-pressed", on ? "true" : "false");
      var sp = $(".ctrl .speed");
      if (sp) sp.textContent = on ? "0.5x" : "0.75x";
      var pl = $(".player");
      if (pl) pl.classList.toggle("slow", on);
      toast(on ? "Slow motion on · 0.5x" : "Slow motion off · 0.75x");
    };

    var mirrorTog = $("#mirrorTog");
    if (mirrorTog) mirrorTog.onclick = function () {
      var on = mirrorTog.getAttribute("aria-pressed") !== "true";
      mirrorTog.setAttribute("aria-pressed", on ? "true" : "false");
      var pl = $(".player");
      if (pl) pl.classList.toggle("mirrored", on);
      toast(on ? "Mirrored — copy it as if facing a mirror" : "Mirror off");
    };

    window.addEventListener("hashchange", route);
  }

  /* ======================================================================
     11. BOOT
     ====================================================================== */

  function boot() {
    save(); /* heal a missing, partial or hand-edited saved state */
    applyTheme();
    wire();
    route();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.Signify = { state: function () { return state; }, save: save, award: award };
})();
