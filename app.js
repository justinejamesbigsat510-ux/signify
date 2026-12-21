/* Signify — application logic.
   Sections: state → helpers → renderers → quiz engine → wiring */

(function () {
  "use strict";

  /* ======================================================================
     1. STATE — everything the app remembers, saved to localStorage
     ====================================================================== */

  var KEY = "signify.v1";

  function today(offset) {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + (offset || 0));
    return d.toISOString().slice(0, 10);
  }

  /* Seed state mirrors the design's dashboard so the app opens looking right.
     "Reset progress" in Profile clears it back to a genuine day one. */
  function seed() {
    var days = {}, mins = [24, 33, 20, 45, 29, 37, 16];
    for (var i = 6; i >= 0; i--) days[today(-i)] = { minutes: mins[6 - i], xp: mins[6 - i] * 28 };

    var letters = "ABCDEFGHIJK".split("");
    var words = ["HELLO", "GOODBYE", "PLEASE", "THANK_YOU", "NAME", "MY", "WHERE", "NICE", "MEET"];

    return {
      name: "Maya",
      initials: "MR",
      xp: 2480,
      streak: 14,
      bestStreak: 14,
      lastDay: today(0),
      days: days,
      letters: letters,
      words: words,
      lessonsDone: ["u2l1", "u2l2"],
      lessonStep: { u2l3: 2 },
      signsLearned: 186,
      hearts: 5,
      maxHearts: 5,
      dailyGoal: 30,
      speed: 0.75,
      captions: true,
      reminder: "7:30 PM",
      theme: "auto",
      weeklyXp: [380, 460, 520, 610, 700, 860, 980, 1240],
      challengeDone: false
    };
  }

  var state;
  try {
    state = JSON.parse(localStorage.getItem(KEY)) || seed();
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

  function levelName(n) { return LEVEL_NAMES[n] || "ASL Ace"; }

  function fmt(n) { return Number(n).toLocaleString("en-US"); }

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

  function syncChrome() {
    $$("#streakChip").forEach(function (e) { e.textContent = state.streak; });
    $$("#xpChip").forEach(function (e) { e.textContent = fmt(state.xp) + " XP"; });

    var lvl = levelFor(state.xp);
    var into = state.xp % 400;
    var pct = Math.round(into / 400 * 100);

    var hero = $("#homeXp");
    if (hero) {
      hero.querySelector("b").textContent = fmt(state.xp) + " XP";
      hero.querySelector("span").textContent = "Level " + lvl + " · " + levelName(lvl);
      $("#homeXpBar").style.width = pct + "%";
      $("#homeXpTo").textContent = (400 - into) + " XP to level " + (lvl + 1);
    }

    var ring = $("#contRing");
    if (ring) {
      var done = state.lessonsDone.length, total = LESSONS.length;
      var p = Math.round(done / total * 100);
      ring.style.setProperty("--p", p);
      ring.querySelector("span").textContent = p + "%";
    }
  }

  /* ======================================================================
     6. RENDERERS
     ====================================================================== */

  /* --- Learn: the A–Z grid reflects which letters you actually know --- */
  function renderAlpha() {
    var host = $("#alpha");
    if (!host) return;
    var letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
    var known = state.letters;
    var tiles = ["t1", "t2", "t3", "t4", "t5", "t6"];

    host.innerHTML = letters.map(function (l, i) {
      var done = known.indexOf(l) >= 0;
      /* Locked = the first letter you have not learned yet and beyond.
         Everything before it is simply "not yet reviewed". */
      var firstUnknown = known.length;
      var locked = i > firstUnknown;
      var s = SIGNS[l];

      /* Fix2 — a locked tile is a real disabled control: no pointer, no
         keyboard focus, a lock badge over the art and a "Locked" caption. */
      var badge = locked ? '<span class="lockbadge" aria-hidden="true">' + icon("i-lock") + "</span>" : "";
      var caption = locked ? '<span class="locklbl">Locked</span>' : "";

      /* Fix3 — J and Z are the two letters that travel, so they carry a
         dashed trace with an arrowhead showing the path the finger draws. */
      var hint = motionHint(l);

      return '<button class="card letter' + (done ? " done" : "") + (locked ? " lock" : "") +
        '" data-letter="' + l + '" type="button"' +
        (locked ? ' disabled aria-disabled="true"' : "") +
        ' aria-label="Letter ' + l + (locked ? ", locked" : done ? ", learned" : ", not started") + '">' +
        '<div class="tile-art ' + tiles[i % 6] + '">' + sig(s.shape, "", l) + badge + hint + "</div>" +
        "<b>" + l + "</b>" + caption + "</button>";
    }).join("");

    $("#alphaCount").textContent = known.length + " of 26 learned";

    host.onclick = function (e) {
      var b = e.target.closest("[data-letter]");
      if (!b || b.disabled) return;
      var l = b.getAttribute("data-letter");
      if (state.letters.indexOf(l) >= 0) { openSign(l); return; }
      toast(l + " is next — finish the letters before it first");
    };
  }

  /* A single-sign detail sheet, reused by the alphabet grid and vocab cards */
  function openSign(key) {
    var s = SIGNS[key], w = WORDS[key];
    var body = s
      ? { label: key, shape: s.shape, how: s.how, tip: s.tip, kind: "Fingerspelling" }
      : { label: w.label, shape: w.shape, how: w.how, tip: w.tip, kind: "Vocabulary" };

    var host = $("#sheet");
    var art = tile(body.shape, "t1", s ? key : "")
      .replace('class="tile-art t1"', 'class="tile-art t1" style="max-width:190px;margin:0 auto 18px"');
    if (s && MOVE_HINT[key]) {
      art = art.replace("</div>", motionHint(key) + "</div>");
    }
    host.innerHTML =
      '<div class="card" style="max-width:460px;margin:0 auto">' +
        '<div class="row" style="justify-content:space-between;margin-bottom:14px">' +
          '<span class="pill">' + body.kind + "</span>" +
          '<button class="iconbtn" data-close aria-label="Close">' + icon("i-x") + "</button>" +
        "</div>" +
        art +
        '<h2 style="text-align:center;font-size:28px;margin-bottom:6px">' + esc(body.label) + "</h2>" +
        '<p style="text-align:center;color:var(--muted);margin-bottom:18px">' + esc(body.how) + "</p>" +
        '<div class="row" style="background:var(--soft);padding:14px;border-radius:16px;align-items:flex-start">' +
          icon("i-eye", "stroke:var(--accent)") +
          '<span style="font-size:14px"><b>Watch out:</b> ' + esc(body.tip) + "</span>" +
        "</div>" +
      "</div>";
    host.hidden = false;
  }

  function renderLearn() {
    renderAlpha();

    var lvlHost = $("#levels");
    if (lvlHost) {
      lvlHost.innerHTML = LEVELS.map(function (L, i) {
        var done = i === 0 ? 32 : (i === 1 ? 3 : 0);
        var pct = Math.round(done / L.total * 100);
        var pill = i === 0 ? '<span class="pill good">In progress</span>'
          : i === 1 ? '<span class="pill">Next up</span>'
          : '<span class="pill warn">Locked</span>';
        var action = i === 0 ? '<a class="btn sm" href="#lesson">Resume</a>'
          : '<button class="btn ghost sm">' + (i === 1 ? "Preview" : "Details") + "</button>";
        return '<article class="card level"><div class="num-badge">' + L.n + "</div>" + pill +
          "<h3>" + L.title + '</h3><p class="eyebrow">' + L.blurb + "</p>" +
          '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
          '<div class="row" style="justify-content:space-between"><span class="eyebrow num">' +
          done + " of " + L.total + " lessons</span>" + action + "</div></article>";
      }).join("");
    }

    var lesHost = $("#lessonGrid");
    if (lesHost) {
      lesHost.innerHTML = LESSONS.map(function (L) {
        var done = state.lessonsDone.indexOf(L.id) >= 0;
        var locked = L.n === 4 && state.lessonsDone.length < 3;
        var inner =
          '<div class="tile-art ' + L.tile + '">' + sig(L.shape) +
          (locked ? "" : '<span class="play">' + icon("i-play", "width:16px;height:16px;color:#fff") + "</span>") +
          '<span class="dur">' + L.dur + "</span></div>" +
          "<b>" + L.title + "</b>";

        if (locked) {
          return '<article class="card thumb" style="opacity:.6"><div class="tile-art ' + L.tile + '">' +
            sig(L.shape) + '<span class="dur">' + L.dur + "</span></div><b>" + L.title +
            '</b><div class="meta"><span>Lesson ' + L.n + '</span><span class="pill">Locked</span></div></article>';
        }
        if (done) {
          inner += '<div class="meta"><span>Lesson ' + L.n + '</span><span class="pill good">Done</span></div>';
        } else {
          inner += '<div class="bar"><i style="width:' + Math.round(((state.lessonStep[L.id] || 0) / 3) * 100) + '%"></i></div>';
        }
        return '<a class="card thumb" href="#lesson" data-lesson="' + L.id + '"' +
          (state.currentLesson === L.id ? ' style="border-color:var(--accent)"' : "") + ">" + inner + "</a>";
      }).join("");
    }
  }

  /* --- Lesson: driven by whichever lesson is open --- */
  function renderLesson() {
    var id = state.currentLesson || "u2l3";
    var L = LESSONS.filter(function (x) { return x.id === id; })[0] || LESSONS[2];
    state.currentLesson = L.id;
    var step = state.lessonStep[L.id] || 0;

    $("#lessonEyebrow").innerHTML = '<a href="#learn" style="color:var(--accent);font-weight:700">Beginner</a> · Unit ' +
      L.unit + " · Lesson " + L.n;
    $("#lessonTitle").textContent = L.title;
    $("#lessonDur").textContent = L.dur.split(":")[0] + " min";

    var art = $("#playerArt");
    if (art) art.innerHTML = sig(L.shape);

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

    /* Step meter */
    var segs = $("#segs");
    if (segs) {
      segs.innerHTML = [0, 1, 2, 3, 4, 5].map(function (i) {
        return '<i class="' + (i < step ? "d" : i === step ? "c" : "") + '"></i>';
      }).join("");
      $("#stepLabel").textContent = "Step " + (step + 1) + " of 6";
      $("#stepPill").textContent = STEPS[Math.min(step, 2)];
      segs.setAttribute("aria-label", "Lesson progress: step " + (step + 1) + " of 6");
    }

    /* How-to steps, written from the sign's real description */
    var pkey = L.vocab[Math.min(step, L.vocab.length - 1)];
    var primary = WORDS[pkey];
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

  /* Turn one sentence of description into three numbered steps */
  function splitHow(text) {
    var parts = text.replace(/\.$/, "").split(/,\s*|\s+and\s+/);
    if (parts.length < 3) parts = [text.replace(/\.$/, ""), "Keep your movements deliberate", "Repeat once slowly"];
    return parts.slice(0, 3).map(function (p, i) {
      var titles = ["Start in position", "Add the movement", "Finish cleanly"];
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
    var labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    var max = Math.max.apply(null, mins.concat([1]));

    var kpis = [
      ["i-bolt", "var(--accent)", "XP this week", fmt(weekXp()), "+ live from your practice"],
      ["i-flame", "#F08A24", "Current streak", state.streak + " days", state.streak >= state.bestStreak ? "Personal best" : "Best " + state.bestStreak],
      ["i-globe", "var(--accent)", "Signs learned", fmt(state.signsLearned), state.letters.length + " letters · " + state.words.length + " words"],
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

    renderAchievements();
  }

  function totalPractice() {
    var m = 0;
    for (var k in state.days) m += state.days[k].minutes || 0;
    return Math.floor(m / 60) + "h " + (m % 60) + "m";
  }

  function renderAchievements() {
    var defs = [
      { id: "streak14", cls: "m1", ic: "i-flame", name: "Two weeks strong", when: function () { return state.streak >= 14; }, note: function () { return state.streak + " day streak"; } },
      { id: "signs100", cls: "m3", ic: "i-star", name: "First 100 signs", when: function () { return state.signsLearned >= 100; }, note: function () { return fmt(state.signsLearned) + " signs"; } },
      { id: "perfect", cls: "m4", ic: "i-check", name: "Perfect lesson", when: function () { return state.perfectQuiz; }, note: function () { return state.perfectQuiz ? "No mistakes" : "Score a flawless quiz"; } },
      { id: "night", cls: "m2", ic: "i-bolt", name: "Night signer", when: function () { return (state.nightSessions || 0) >= 5; }, note: function () { return (state.nightSessions || 0) + " of 5 late sessions"; } },
      { id: "alpha", cls: "", ic: "i-trophy", name: "Alphabet master", when: function () { return state.letters.length >= 26; }, note: function () { return state.letters.length + " of 26 letters"; } },
      { id: "month", cls: "", ic: "i-globe", name: "Month of signing", when: function () { return state.bestStreak >= 30; }, note: function () { return state.bestStreak + " of 30 days"; } }
    ];
    var host = $("#achievements");
    if (!host) return;
    var earned = defs.filter(function (d) { return d.when(); }).length;
    $("#achCount").textContent = earned + " of 24 earned";
    host.innerHTML = defs.map(function (d) {
      var got = d.when();
      return '<article class="card ach' + (got ? "" : " locked") + '"><div class="medal ' +
        (got ? d.cls : "") + '">' + icon(d.ic) + "</div><b>" + d.name + "</b><span>" + d.note() + "</span></article>";
    }).join("");
  }

  /* --- Home --- */
  function renderHome() {
    var labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    var mins = weekMinutes();
    var wh = $("#weekStrip");
    if (wh) {
      wh.innerHTML = labels.map(function (l, i) {
        var on = mins[i] > 0;
        return "<div>" + l + '<i class="' + (on ? "d" : i === 6 ? "t" : "") + '">' +
          (on ? '<svg viewBox="0 0 24 24"><use href="#i-check"/></svg>' : "") + "</i></div>";
      }).join("");
    }

    var st = $("#streakCopy");
    if (st) {
      var doneToday = todayMinutes() > 0;
      st.textContent = doneToday
        ? "Your longest yet. Signed today — keep it going."
        : "Your longest yet. Sign today to make it " + (state.streak + 1) + ".";
    }

    /* Daily challenge: three questions, generated on demand */
    var ch = $("#challengeCount");
    if (ch) ch.textContent = state.challengeDone ? "Completed · +25 XP earned" : "3 questions · +25 XP";
    if (state.challengeDone) {
      var btn = $("#challengeBtn");
      if (btn) { btn.textContent = "Come back tomorrow"; btn.removeAttribute("href"); btn.style.opacity = ".6"; }
    }

    syncChrome();
  }

  function renderProfile() {
    $("#profName").textContent = state.name + " " + (state.lastName || "Reyes");
    $("#profSub").textContent = "Learning since September 2026 · Level " + levelFor(state.xp);
    $("#profAv").textContent = state.initials;

    var stats = [
      ["Total XP", fmt(state.xp)],
      ["Longest streak", state.bestStreak + " days"],
      ["Signs learned", fmt(state.signsLearned)],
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

    $("#miniLessons").textContent = state.lessonsDone.length;
    $("#miniXp").textContent = fmt(weekXp());
    $("#miniSigns").textContent = state.letters.length + state.words.length;
  }

  /* ======================================================================
     7. QUIZ ENGINE
     ====================================================================== */

  var quiz = null;

  /* Build a set of questions from what the learner actually knows. */
  function buildQuiz(count, source) {
    /* Hearts refill on a new day, and one comes back per correct answer.
       Running dry never blocks practice — it just costs you the bonus. */
    if (state.lastHeartDay !== today(0)) {
      state.hearts = state.maxHearts;
      state.lastHeartDay = today(0);
    }

    var pool = [];
    state.letters.forEach(function (l) { pool.push({ key: l, type: "letter" }); });
    state.words.forEach(function (w) { pool.push({ key: w, type: "word" }); });
    if (pool.length < 4) return null;

    var qs = [], seen = {};
    for (var i = 0; i < count; i++) {
      var pick, guard = 0;
      do { pick = pool[Math.floor(Math.random() * pool.length)]; guard++; }
      while (seen[pick.key] && guard < 30);
      seen[pick.key] = 1;
      qs.push(makeQuestion(pick, pool));
    }
    return { questions: qs, i: 0, correct: 0, hearts: state.hearts, source: source || "practice" };
  }

  function makeQuestion(pick, pool) {
    var others = shuffle(pool.filter(function (p) { return p.key !== pick.key; })).slice(0, 3);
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

  function renderQuiz() {
    var host = $("#quizArea");
    if (!host) return;

    if (!quiz) { host.innerHTML = quizIdle(); return; }

    if (quiz.i >= quiz.questions.length) { renderQuizResult(); return; }

    var q = quiz.questions[quiz.i];
    var pct = Math.round(quiz.i / quiz.questions.length * 100);
    $("#quizProgress").style.width = pct + "%";
    var pbar = $("#quizProgress").parentNode;
    pbar.setAttribute("aria-valuenow", pct);
    pbar.setAttribute("aria-valuetext", quiz.i + " of " + quiz.questions.length + " answered");
    $("#quizEyebrow").textContent = "Question " + (quiz.i + 1) + " of " + quiz.questions.length;
    $("#hearts").innerHTML = heartRow(quiz.hearts);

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
          var label = q.showSign ? labelOf(o.key) : labelOf(o.key);
          return '<button class="choice" data-i="' + i + '" type="button"><span class="k">' +
            "ABCD"[i] + "</span>" + esc(label) +
            '<svg class="ic st"><use href="#i-check"/></svg></button>';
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
    return '<article class="card q" style="text-align:center">' +
      '<div class="tile-art t1" style="width:130px;margin:0 auto 18px">' + sig("HELLO") + "</div>" +
      '<h2>Ready when you are</h2>' +
      '<p class="eyebrow" style="margin:8px 0 20px">Ten questions drawn from the ' +
      state.letters.length + " letters and " + state.words.length + " words you know.</p>" +
      '<button class="btn" id="startQuiz" type="button">Start practice</button></article>';
  }

  function heartRow(n) {
    var out = "";
    for (var i = 0; i < state.maxHearts; i++) {
      out += '<svg class="ic" style="width:20px;height:20px;stroke:' +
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
      ? "Correct. " + describe(q.answerKey) + "."
      : "Not quite — that was " + optionLabel(q, q.answerIndex) + ". " + describe(q.answerKey) + ".";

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
    if (s) return key + " is " + s.how.replace(/\.$/, "").toLowerCase();
    return WORDS[key].label + " — " + WORDS[key].how.replace(/\.$/, "").toLowerCase();
  }

  function finishQuiz() {
    var perfect = quiz.correct === quiz.questions.length;
    var gained = quiz.correct * 10 + (perfect ? 20 : 0);

    state.hearts = quiz.hearts;
    if (perfect) state.perfectQuiz = true;

    /* Answering a fingerspelling question correctly teaches that letter. */
    var newSigns = 0;
    quiz.questions.forEach(function (q) {
      if (q.kind === "letter" && state.letters.indexOf(q.answerKey) < 0) {
        state.letters.push(q.answerKey);
        newSigns++;
      } else if (q.kind === "word" && state.words.indexOf(q.answerKey) < 0) {
        state.words.push(q.answerKey);
        newSigns++;
      }
    });
    state.letters.sort();
    state.signsLearned += newSigns;

    if (quiz.source === "challenge") state.challengeDone = true;

    award(gained, 6);
    save();
    renderQuizResult();
    renderAlpha();
  }

  function renderQuizResult() {
    var host = $("#quizArea");
    var total = quiz.questions.length;
    var pct = Math.round(quiz.correct / total * 100);
    var refilled = quiz.hearts < state.maxHearts;

    host.innerHTML =
      '<article class="card q" style="text-align:center">' +
        '<div class="ring" style="--p:' + pct + ';width:130px;height:130px;margin:0 auto 20px">' +
          '<span style="width:104px;height:104px;font-size:26px">' + pct + "%</span></div>" +
        "<h2>" + (pct === 100 ? "Flawless!" : pct >= 70 ? "Nicely done" : "Keep practicing") + "</h2>" +
        '<p class="eyebrow" style="margin:8px 0 6px">You got ' + quiz.correct + " of " + total + " right</p>" +
        '<p class="eyebrow" style="margin-bottom:20px">+' + (quiz.correct * 10) + " XP" +
          (quiz.correct === total ? " · +20 perfect bonus" : "") + "</p>" +
        '<div class="row" style="justify-content:center;gap:10px">' +
          '<button class="btn" id="againBtn" type="button">Practice again</button>' +
          '<a class="btn ghost" href="#learn">Back to Learn</a></div>' +
      "</article>";

    $("#quizProgress").style.width = "100%";
    var pb = $("#quizProgress").parentNode;
    pb.setAttribute("aria-valuenow", 100);
    pb.setAttribute("aria-valuetext", quiz.correct + " of " + total + " correct");
    $("#againBtn").onclick = function () { startQuiz("practice"); };
    quiz = null;
  }

  function startQuiz(source) {
    quiz = buildQuiz(10, source);
    if (!quiz) { toast("Learn a few more signs first"); return; }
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
    tiles.forEach(function (t, i) { cells.push({ side: "sign", k: t.k, html: sig(t.shape) }); });
    labels.forEach(function (l) { cells.push({ side: "label", k: l.k, html: "<b>" + l.label + "</b>" }); });
    cells = shuffle(cells);

    var sel = null, matched = 0;
    host.innerHTML = cells.map(function (c, i) {
      var inner = c.side === "sign"
        ? '<div class="tile-art t1" style="width:44px;border-radius:10px">' + c.html + "</div>"
        : c.html;
      return '<button class="mt' + (c.side === "sign" ? "" : " txt") + '" data-i="' + i + '" data-k="' + c.k +
        '" type="button">' + inner + "</button>";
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

  function route() {
    var names = ["home", "learn", "lesson", "practice", "progress", "profile"];
    var h = (location.hash || "#home").slice(1);
    if (names.indexOf(h) < 0) h = "home";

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

    window.scrollTo(0, 0);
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

    /* Captions toggle */
    var ct = $("#capTog");
    if (ct) ct.onclick = function () {
      state.captions = !state.captions;
      save(); ct.classList.toggle("on", state.captions);
      toast(state.captions ? "Captions on" : "Captions off");
    };

    /* Daily goal + speed cycle through sensible options */
    var goals = [10, 20, 30, 45, 60], speeds = [0.5, 0.75, 1, 1.25];
    var g = $("#goalRow"), s = $("#speedRow");
    if (g) g.onclick = function () {
      var i = goals.indexOf(state.dailyGoal);
      state.dailyGoal = goals[(i + 1) % goals.length];
      save(); $("#goalVal").innerHTML = state.dailyGoal + " min " + icon("i-chev", "width:16px;height:16px");
      toast("Daily goal: " + state.dailyGoal + " min");
    };
    if (s) s.onclick = function () {
      var i = speeds.indexOf(state.speed);
      state.speed = speeds[(i + 1) % speeds.length];
      save(); $("#speedVal").innerHTML = state.speed + "x " + icon("i-chev", "width:16px;height:16px");
      toast("Default speed: " + state.speed + "x");
    };

    /* Reset progress — returns the app to a genuine day one */
    var rs = $("#resetBtn");
    if (rs) rs.onclick = function () {
      if (!confirm("Reset all progress? This clears XP, streak, and learned signs.")) return;
      var fresh = seed();
      fresh.xp = 0; fresh.streak = 0; fresh.bestStreak = 0; fresh.letters = [];
      fresh.words = []; fresh.lessonsDone = []; fresh.signsLearned = 0;
      fresh.hearts = fresh.maxHearts; fresh.days = {}; fresh.weeklyXp = [];
      fresh.challengeDone = false; fresh.perfectQuiz = false;
      state = fresh; save(); applyTheme();
      route(); toast("Progress reset");
    };

    /* Lesson picker */
    document.addEventListener("click", function (e) {
      var l = e.target.closest("[data-lesson]");
      if (l) { state.currentLesson = l.getAttribute("data-lesson"); save(); }

      var w = e.target.closest("[data-word]");
      if (w) openSign(w.getAttribute("data-word"));

      if (e.target.closest("#startQuiz")) startQuiz("practice");
      if (e.target.closest("#challengeBtn")) { location.hash = "#practice"; startQuiz("challenge"); }

      if (e.target.closest("[data-close]")) $("#sheet").hidden = true;
    });

    /* Progress within a lesson */
    var next = $("#nextStep");
    if (next) next.onclick = function () {
      var id = state.currentLesson || "u2l3";
      var step = (state.lessonStep[id] || 0) + 1;
      if (step >= 6) {
        if (state.lessonsDone.indexOf(id) < 0) {
          state.lessonsDone.push(id);
          award(60, 8);
        }
        state.lessonStep[id] = 6;
        toast("Lesson complete! +60 XP");
        location.hash = "#learn";
        return;
      }
      state.lessonStep[id] = step;
      save(); renderLesson();
      if (step === 3) toast("Now try it yourself");
    };

    var back = $("#prevStep");
    if (back) back.onclick = function () {
      var id = state.currentLesson || "u2l3";
      state.lessonStep[id] = Math.max(0, (state.lessonStep[id] || 0) - 1);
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
    applyTheme();
    wire();
    route();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.Signify = { state: function () { return state; }, save: save, award: award };
})();
