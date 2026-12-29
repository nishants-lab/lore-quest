/* Lore Quest UI */
(function () {
  "use strict";
  var E = window.LQEngine;
  var ALL = (window.LQ_QUESTIONS || []).filter(function (q) { return E.SERIES[q.series]; });
  var $ = function (id) { return document.getElementById(id); };
  var root = document.documentElement;

  /* ---------- Storage ---------- */
  var DEFAULT_SETTINGS = {
    name: "", theme: "amethyst", accent: "#8b3dff", bg: "#4b1f8c", darkCards: false,
    size: 100, font: "book", cb: false, motion: false,
    facts: true, second: true, levelDown: false, auto: false, timer: 0,
    sound: true, confetti: true, haptics: true
  };
  var DEFAULT_SETUP = { series: ["kotlc", "pjo", "hoo"], types: "all", mode: "adaptive", level: 3, length: 20, hard: false };
  function load(key, def) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v && typeof v === "object" ? Object.assign({}, def, v) : Object.assign({}, def); }
    catch (e) { return Object.assign({}, def); }
  }
  function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode */ } }
  var HEX = /^#[0-9a-f]{6}$/i;
  function sanitize(obj, def, rules) {
    Object.keys(def).forEach(function (k) {
      var v = obj[k], d = def[k], r = rules[k];
      var okType = typeof v === typeof d || (Array.isArray(d) && Array.isArray(v));
      if (!okType || (r && !r(v))) obj[k] = Array.isArray(d) ? d.slice() : d;
    });
    return obj;
  }
  var settings = sanitize(load("lq.settings", DEFAULT_SETTINGS), DEFAULT_SETTINGS, {
    accent: function (v) { return HEX.test(v); }, bg: function (v) { return HEX.test(v); },
    size: function (v) { return v >= 90 && v <= 135; }, timer: function (v) { return [0, 15, 20, 30, 45].indexOf(v) !== -1; },
    font: function (v) { return ["classic", "rounded", "book", "clean", "easy"].indexOf(v) !== -1; }
  });
  /* one-time switch to the new Classic book font, only for players still on the old default */
  /* one-time switch of the old defaults (Rounded, then Classic book) to Storybook; a font she picked later is kept */
  if (!settings.fontV3) { if (settings.font === "rounded" || settings.font === "classic") settings.font = "book"; settings.fontV2 = settings.fontV3 = true; save("lq.settings", settings); }
  var setup = load("lq.setup", DEFAULT_SETUP);
  if (!Array.isArray(setup.series)) setup.series = DEFAULT_SETUP.series.slice();
  setup.series = setup.series.filter(function (s) { return E.SERIES[s]; });
  if (setup.types !== "all" && !(Array.isArray(setup.types) && setup.types.every(function (t) { return E.TYPES[t]; }))) setup.types = "all";
  if (["adaptive", "fixed", "mixed"].indexOf(setup.mode) === -1) setup.mode = "adaptive";
  if (!(setup.level >= 1 && setup.level <= E.MAX_LEVEL)) setup.level = 3;
  if (!(setup.climb >= 1 && setup.climb <= E.MAX_LEVEL)) setup.climb = 3;
  setup.hard = setup.hard === true;
  if ([0, 10, 20, 30].indexOf(setup.length) === -1) setup.length = 20;
  var progress = load("lq.progress", {
    seen: {}, answered: 0, correct: 0, firstTry: 0, bestStreak: 0, quizzes: 0, bestScore: 0,
    bySeries: {}, badges: {}, flags: [], dayStreak: 0, lastDay: "", maxLevel: 0
  });
  ["typedStreak", "mythicStreak", "mythicFirst", "hardFirst"].forEach(function (k) { if (typeof progress[k] !== "number") progress[k] = 0; });
  function saveProgress() { save("lq.progress", progress); }

  /* ---------- Theme ---------- */
  var THEMES = [
    { id: "amethyst", name: "Amethyst", a: "#6a2fb5", b: "#2a0d57", s: "#8b3dff" },
    { id: "lavender", name: "Lavender", a: "#efe4ff", b: "#d9c6ff", s: "#7c3aed" },
    { id: "midnight", name: "Midnight", a: "#1a1036", b: "#07040f", s: "#b38cff" },
    { id: "sunset", name: "Sunset", a: "#ff7eb3", b: "#6d28d9", s: "#db2777" },
    { id: "lostcities", name: "Lost Cities", a: "#14b8a6", b: "#0f3d4a", s: "#0d9488" },
    { id: "camp", name: "Camp Half-Blood", a: "#ff9a1f", b: "#c2410c", s: "#ea580c" },
    { id: "jupiter", name: "Camp Jupiter", a: "#5b21b6", b: "#1e1250", s: "#d4a017" },
    { id: "ocean", name: "Poseidon", a: "#0ea5e9", b: "#0c3a66", s: "#0277c9" },
    { id: "custom", name: "My colors", a: "#8b3dff", b: "#4b1f8c", s: "#ff5fc8" }
  ];
  function shade(hex, amt) {
    var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    var f = function (c) { return Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt))); };
    return "#" + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }
  function luminance(hex) {
    var n = parseInt(hex.slice(1), 16);
    var c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
  }
  function contrast(a, b) { var x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
  function inkFor(hex) { return contrast(hex, "#ffffff") >= contrast(hex, "#1a1030") ? "#ffffff" : "#1a1030"; }
  var CUSTOM_VARS = ["--bg1", "--bg2", "--accent", "--accent-soft", "--accent-ink", "--on-bg", "--orb1", "--orb2"];
  var osReduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function reduceMotion() { return settings.motion || osReduce; }
  function applySettings() {
    root.dataset.theme = settings.theme === "custom" ? (settings.darkCards ? "midnight" : "amethyst") : settings.theme;
    CUSTOM_VARS.forEach(function (v) { root.style.removeProperty(v); });
    if (settings.theme === "custom") {
      var bg = settings.bg, ac = settings.accent;
      root.style.setProperty("--bg1", bg);
      root.style.setProperty("--bg2", shade(bg, -.55));
      root.style.setProperty("--orb1", shade(ac, .35));
      root.style.setProperty("--orb2", shade(bg, .25));
      root.style.setProperty("--accent", ac);
      root.style.setProperty("--accent-ink", inkFor(ac));
      root.style.setProperty("--on-bg", inkFor(bg));
      root.style.setProperty("--accent-soft", settings.darkCards ? shade(ac, -.6) : shade(ac, .86));
    }
    root.dataset.font = settings.font;
    root.dataset.cb = settings.cb ? "1" : "0";
    root.dataset.motion = reduceMotion() ? "reduce" : "";
    root.style.setProperty("--scale", (settings.size / 100).toFixed(2));
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", getComputedStyle(root).getPropertyValue("--bg1").trim() || "#4b1f8c");
  }

  /* ---------- Sounds, haptics, confetti, toast ---------- */
  var actx = null;
  function tone(freqs, dur, type, vol) {
    if (!settings.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      var t0 = actx.currentTime;
      freqs.forEach(function (f, i) {
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = type || "sine"; o.frequency.value = f;
        var st = t0 + i * dur * .8;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(vol || .18, st + .02);
        g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
        o.connect(g); g.connect(actx.destination); o.start(st); o.stop(st + dur + .05);
      });
    } catch (e) { /* no audio */ }
  }
  var sfx = {
    right: function () { tone([660, 880], .14, "triangle"); },
    second: function () { tone([520, 660], .13, "triangle", .14); },
    wrong: function () { tone([220, 180], .16, "sawtooth", .07); },
    reveal: function () { tone([300, 240], .18, "triangle", .1); },
    level: function () { tone([523, 659, 784, 1047], .16, "triangle", .16); },
    tap: function () { tone([440], .05, "sine", .05); }
  };
  function buzz(p) { if (settings.haptics && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} }

  var toastTimer = null;
  function toast(html, ms) {
    var t = $("toast");
    t.innerHTML = html;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, ms || 2200);
  }

  var confettiOn = false;
  function confetti(amount) {
    if (!settings.confetti || reduceMotion() || confettiOn) return;
    var c = $("confetti"), ctx = c.getContext("2d"), dpr = window.devicePixelRatio || 1;
    c.width = innerWidth * dpr; c.height = innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cs = getComputedStyle(root);
    var colors = ["--accent", "--accent-2", "--orb1", "--orb3", "--fact-line", "--ok"].map(function (v) { return cs.getPropertyValue(v).trim() || "#a855f7"; });
    var parts = [];
    for (var i = 0; i < (amount || 120); i++) {
      parts.push({ x: innerWidth / 2 + (Math.random() - .5) * innerWidth * .3, y: innerHeight * .35, vx: (Math.random() - .5) * 14, vy: -Math.random() * 14 - 4,
        s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: colors[i % colors.length], shape: i % 3 });
    }
    confettiOn = true;
    var start = performance.now();
    (function frame(now) {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts.forEach(function (p) {
        p.vy += .38; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
        if (p.shape === 0) ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        else if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.s / 2.4, 0, 6.3); ctx.fill(); }
        else { ctx.beginPath(); ctx.moveTo(0, -p.s / 2); ctx.lineTo(p.s / 2, p.s / 2); ctx.lineTo(-p.s / 2, p.s / 2); ctx.fill(); }
        ctx.restore();
      });
      if (now - start < 2600) requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, innerWidth, innerHeight); confettiOn = false; }
    })(start);
  }

  /* ---------- Helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function icon(id) { return '<svg aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function seriesColor(id) { return "var(--" + id + ")"; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function dayDiff(a, b) {
    var pa = a.split("-").map(Number), pb = b.split("-").map(Number);
    return Math.round((new Date(pb[0], pb[1] - 1, pb[2]) - new Date(pa[0], pa[1] - 1, pa[2])) / 864e5);
  }
  function showScreen(id) {
    ["home", "quiz", "results", "stats"].forEach(function (s) { $("screen-" + s).hidden = s !== id; });
    window.scrollTo(0, 0);
  }
  function playerName() { return (settings.name || "").trim(); }

  var CHEERS = ["Nailed it!", "Brilliant!", "You really know your stuff!", "Correct!", "Spot on!", "Legendary!", "Too easy for you!", "Book genius!"];
  var SECOND = ["Got it on the second try!", "There you go!", "Nice recovery!"];
  var RETRY = ["Not quite. One more try!", "Not that one. Try again!", "Hmm, not that one. Try another!"];
  var MISS = ["That was a tough one.", "Tricky! Now you know.", "This one was sneaky."];

  /* ---------- Badges ---------- */
  var BADGES = [
    { id: "q20", name: "First Quest", desc: "Finish a 20-question quiz" },
    { id: "st10", name: "Warming Up", desc: "10 in a row, first try" },
    { id: "st25", name: "On Fire", desc: "25 in a row, first try" },
    { id: "st50", name: "Unstoppable", desc: "50 in a row, first try" },
    { id: "st100", name: "Godlike", desc: "100 in a row, first try" },
    { id: "lv5", name: "Living Legend", desc: "Climb to Legend level" },
    { id: "lv6", name: "Mythic", desc: "Climb to Mythic level" },
    { id: "my10", name: "Myth Maker", desc: "10 Mythic questions in a row, first try" },
    { id: "my100", name: "Mythic Mind", desc: "100 Mythic questions right, first try" },
    { id: "hard20", name: "No Safety Net", desc: "Hard mode: 18 of 20 right, first try" },
    { id: "hard30", name: "Iron Will", desc: "Hard mode: all 30 right, first try" },
    { id: "typed25", name: "Spelling Bee Champ", desc: "25 typed answers right in a row" },
    { id: "flaw20", name: "Flawless", desc: "20+ quiz at Expert or harder, all first try" },
    { id: "flaw30", name: "Untouchable", desc: "30-question quiz at Legend or Mythic, all first try" },
    { id: "speed20", name: "Lightning Reflexes", desc: "20-question quiz, all first try, each under 8 seconds" },
    { id: "tri10", name: "Triple Threat", desc: "10 first-try answers from each series in one quiz" },
    { id: "types7", name: "Jack of All Trades", desc: "First-try right on all 7 question types in one quiz" },
    { id: "k250", name: "Foxfire Prodigy", desc: "250 KOTLC answers right, first try" },
    { id: "p250", name: "Camp Half-Blood Hero", desc: "250 PJO answers right, first try" },
    { id: "h250", name: "Argo II Crew", desc: "250 HOO answers right, first try" },
    { id: "k1000", name: "Keeper of Lore", desc: "1,000 KOTLC answers right, first try" },
    { id: "p1000", name: "Son of the Sea God", desc: "1,000 PJO answers right, first try" },
    { id: "h1000", name: "Praetor", desc: "1,000 HOO answers right, first try" },
    { id: "f500", name: "Bookworm", desc: "500 answers right, first try" },
    { id: "f2000", name: "Library Guardian", desc: "2,000 answers right, first try" },
    { id: "f5000", name: "Lore Master", desc: "5,000 answers right, first try" },
    { id: "seen50", name: "Completionist", desc: "See half of all questions" },
    { id: "d5", name: "Habit Forming", desc: "Play 5 days in a row" },
    { id: "d14", name: "Two Weeks of Quests", desc: "Play 14 days in a row" },
    { id: "d30", name: "Month of Myths", desc: "Play 30 days in a row" },
    { id: "sc3000", name: "High Scorer", desc: "Score 3,000+ in one quiz" },
    { id: "eagle", name: "Eagle Eye", desc: "Report a question that looks wrong" }
  ];
  var BADGE_IDS = {}; BADGES.forEach(function (b) { BADGE_IDS[b.id] = 1; });
  function badgeTotal() { return Object.keys(progress.badges).filter(function (k) { return BADGE_IDS[k]; }).length; }
  function award(id, list) {
    if (progress.badges[id]) return;
    progress.badges[id] = today();
    if (list) list.push(id);
  }
  function badgeName(id) { for (var i = 0; i < BADGES.length; i++) if (BADGES[i].id === id) return BADGES[i].name; return id; }

  /* ---------- Home ---------- */
  var MODES = [
    { id: "adaptive", label: "Climb", hint: "Starts at your level and goes up one level after every 3 first-try answers in a row." },
    { id: "fixed", label: "One level", hint: "Every question stays at the level you pick." },
    { id: "mixed", label: "Surprise", hint: "Any level, totally random." }
  ];
  var LENGTHS = [{ v: 10, l: "10" }, { v: 20, l: "20" }, { v: 30, l: "30" }, { v: 0, l: "Endless" }];

  function poolFor(cfg) {
    var p = E.filterPool(ALL, cfg);
    if (cfg.mode === "fixed") p = p.filter(function (q) { return q.level === cfg.level; });
    return p;
  }
  function renderHome() {
    var n = playerName();
    $("hello").textContent = n ? pick(["Welcome back, ", "Ready, ", "Hey, "]) + n + "!" : "Welcome, adventurer!";
    var qs = [];
    if (progress.answered) qs.push('<span class="pill">' + icon("i-check") + progress.correct.toLocaleString() + " right</span>");
    if (progress.bestStreak) qs.push('<span class="pill">' + icon("i-flame") + "Best streak " + progress.bestStreak + "</span>");
    if (progress.dayStreak > 1 && progress.lastDay && dayDiff(progress.lastDay, today()) <= 1) qs.push('<span class="pill">' + icon("i-spark") + progress.dayStreak + " days in a row</span>");
    var nb = badgeTotal();
    if (nb) qs.push('<span class="pill">' + icon("i-trophy") + nb + " badges</span>");
    $("quickStats").innerHTML = qs.join("");

    $("seriesPick").innerHTML = Object.keys(E.SERIES).map(function (id) {
      var s = E.SERIES[id], on = setup.series.indexOf(id) !== -1;
      var count = ALL.filter(function (q) { return q.series === id; }).length;
      return '<button type="button" class="series-card" data-series="' + id + '" aria-pressed="' + on + '" style="--sc:' + seriesColor(id) + '">' +
        '<span class="tick">' + icon("i-check") + "</span>" +
        '<span class="s-short">' + s.short + '</span><span class="s-name">' + esc(s.name) + '</span><span class="s-count">' + count.toLocaleString() + " questions</span></button>";
    }).join("");

    var allTypes = setup.types === "all";
    $("typePick").innerHTML = '<button type="button" class="chip all" data-type="all" aria-pressed="' + allTypes + '">All mixed up</button>' +
      Object.keys(E.TYPES).map(function (t) {
        var on = !allTypes && setup.types.indexOf(t) !== -1;
        return '<button type="button" class="chip" data-type="' + t + '" aria-pressed="' + on + '">' + E.TYPES[t] + "</button>";
      }).join("");

    $("modePick").innerHTML = MODES.map(function (m) {
      return '<button type="button" data-mode="' + m.id + '" aria-pressed="' + (setup.mode === m.id) + '">' + m.label + "</button>";
    }).join("");
    var mode = MODES.filter(function (m) { return m.id === setup.mode; })[0] || MODES[0];
    $("modeHint").textContent = mode.hint;
    $("levelPick").hidden = setup.mode === "mixed";
    $("levelPick").innerHTML = [1, 2, 3, 4, 5, 6].map(function (l) {
      var cur = setup.mode === "adaptive" ? setup.climb : setup.level;
      return '<button type="button" class="chip" data-level="' + l + '" aria-pressed="' + (cur === l) + '">' + (setup.mode === "adaptive" ? "Start: " : "") + E.levelName(l) + "</button>";
    }).join("");
    $("lengthPick").innerHTML = LENGTHS.map(function (o) {
      return '<button type="button" data-len="' + o.v + '" aria-pressed="' + (setup.length === o.v) + '">' + o.l + "</button>";
    }).join("");
    $("hardPick").innerHTML = '<button type="button" class="chip" id="hardBtn" aria-pressed="' + setup.hard + '">Hard mode ' + (setup.hard ? "on" : "off") + "</button>";
    updatePoolNote();
  }
  function currentConfig() {
    return { series: setup.series.slice(), types: setup.types === "all" ? "all" : setup.types.slice(), mode: setup.mode, level: setup.mode === "adaptive" ? setup.climb : setup.level, length: setup.length, levelDown: settings.levelDown, hard: setup.hard };
  }
  function updatePoolNote() {
    var cfg = currentConfig();
    var ok = cfg.series.length && (cfg.types === "all" || cfg.types.length);
    var pool = ok ? poolFor(cfg) : [];
    var fresh = pool.filter(function (q) { return !progress.seen[q.id]; }).length;
    var note;
    if (!cfg.series.length) note = "Pick at least one series.";
    else if (!(cfg.types === "all" || cfg.types.length)) note = "Pick at least one question type.";
    else if (!pool.length) note = "No questions match that mix. Try adding a type or series.";
    else if (fresh === 0) note = pool.length.toLocaleString() + " questions, all seen before. They will repeat in a new order.";
    else note = fresh.toLocaleString() + " new questions waiting" + (fresh < pool.length ? " (" + pool.length.toLocaleString() + " total)" : "");
    $("poolNote").textContent = note;
    $("startBtn").disabled = !pool.length;
  }
  function bindHome() {
    $("seriesPick").addEventListener("click", function (e) {
      var b = e.target.closest("[data-series]"); if (!b) return;
      var id = b.dataset.series, i = setup.series.indexOf(id);
      if (i === -1) setup.series.push(id); else setup.series.splice(i, 1);
      sfx.tap(); save("lq.setup", setup); renderHome();
    });
    $("typePick").addEventListener("click", function (e) {
      var b = e.target.closest("[data-type]"); if (!b) return;
      var t = b.dataset.type;
      if (t === "all") setup.types = "all";
      else {
        var list = setup.types === "all" ? [] : setup.types.slice();
        var i = list.indexOf(t);
        if (i === -1) list.push(t); else list.splice(i, 1);
        setup.types = list.length && list.length < Object.keys(E.TYPES).length ? list : "all";
      }
      sfx.tap(); save("lq.setup", setup); renderHome();
    });
    $("modePick").addEventListener("click", function (e) {
      var b = e.target.closest("[data-mode]"); if (!b) return;
      setup.mode = b.dataset.mode; sfx.tap(); save("lq.setup", setup); renderHome();
    });
    $("levelPick").addEventListener("click", function (e) {
      var b = e.target.closest("[data-level]"); if (!b) return;
      if (setup.mode === "adaptive") setup.climb = +b.dataset.level; else setup.level = +b.dataset.level; sfx.tap(); save("lq.setup", setup); renderHome();
    });
    $("hardPick").addEventListener("click", function (e) {
      if (!e.target.closest("#hardBtn")) return;
      setup.hard = !setup.hard; sfx.tap(); save("lq.setup", setup); renderHome();
    });
    $("lengthPick").addEventListener("click", function (e) {
      var b = e.target.closest("[data-len]"); if (!b) return;
      setup.length = +b.dataset.len; sfx.tap(); save("lq.setup", setup); renderHome();
    });
    $("startBtn").addEventListener("click", startQuiz);
  }

  /* ---------- Quiz ---------- */
  var S = null;
  var turn = null;
  var newBadges = [];

  function unlockAudio() {
    if (!settings.sound) return;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch (e) {}
  }
  function startQuiz() {
    unlockAudio();
    var cfg = currentConfig();
    var source = cfg.mode === "fixed" ? ALL.filter(function (q) { return q.level === cfg.level; }) : ALL;
    S = E.createSession(source, cfg, { seen: progress.seen });
    if (!S.pool.length) return;
    newBadges = [];
    showScreen("quiz");
    nextQ();
  }

  function renderHud() {
    var len = S.config.length;
    $("qCounter").textContent = len ? "Question " + S.asked + " of " + len : "Question " + S.asked;
    var lvl = S.level || turn.p.q.level;
    var pips = "";
    if (S.config.mode === "adaptive" && S.level < E.MAX_LEVEL) {
      pips = '<span class="pips" role="img" aria-label="' + S.levelProgress + ' of 3 toward the next level">' + [0, 1, 2].map(function (i) { return '<i class="' + (i < S.levelProgress ? "on" : "") + '"></i>'; }).join("") + "</span>";
    }
    $("levelBadge").innerHTML = esc(E.levelName(lvl)) + pips;
    $("score").textContent = S.score.toLocaleString();
    $("streakNum").textContent = S.streak;
    $("streak").classList.toggle("hot", S.streak >= 3);
  }
  function setProgressBar(done) {
    var len = S.config.length;
    $("progressBar").style.width = len ? Math.round(100 * done / len) + "%" : ((done % 10) * 10) + "%";
  }

  function nextQ() {
    stopTimer();
    var p = E.nextQuestion(S);
    if (!p) { finish(); return; }
    var q = p.q;
    turn = { p: p, tries: 0, max: E.attemptsAllowed(q, settings.second, S.config.hard), done: false, given: [], start: Date.now() };
    renderHud();
    setProgressBar(S.asked - 1);

    var tag = $("qSeries");
    tag.textContent = E.SERIES[q.series].short; tag.style.setProperty("--sc", seriesColor(q.series));
    $("qType").textContent = (q.origType ? E.TYPES[q.origType] + ", typed" : E.TYPES[q.type]) + " \u00b7 " + E.levelName(q.level) + (S.config.hard ? " \u00b7 Hard mode" : "");

    var clues = $("qClues");
    if ((q.origType || q.type) === "whoami" && q.clues && q.clues.length) {
      clues.innerHTML = q.clues.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join(""); clues.hidden = false;
    } else clues.hidden = true;
    var qt = $("qQuote");
    if ((q.origType || q.type) === "quote" && q.quote) { qt.textContent = "\u201c" + q.quote + "\u201d"; qt.hidden = false; } else qt.hidden = true;
    $("qText").textContent = q.type === "tf" && !/^true or false/i.test(q.q) ? "True or false: " + q.q : q.q;

    var opts = $("qOptions"), typed = $("qTyped"), input = $("typedInput");
    if (q.type === "type") {
      opts.innerHTML = ""; opts.hidden = true; typed.hidden = false;
      input.value = ""; input.className = ""; input.disabled = false; input.style.height = "";
      typed.querySelector('button[type="submit"]').disabled = false;
      $("revealBtn").disabled = false;
    } else {
      typed.hidden = true; opts.hidden = false;
      opts.className = "options " + (p.options.length === 2 ? "two" : "four");
      opts.innerHTML = p.options.map(function (o, i) {
        return '<button type="button" class="opt" data-i="' + i + '"><span class="key">' + "ABCD".charAt(i) + "</span><span>" + esc(o) +
          '</span><svg class="mark ok" aria-hidden="true"><use href="#i-check"/></svg><svg class="mark no" aria-hidden="true"><use href="#i-cross"/></svg></button>';
      }).join("");
    }
    var fb = $("feedback"); fb.className = "feedback"; fb.innerHTML = "";
    $("fact").hidden = true; $("after").hidden = true; $("nextWrap").hidden = true;
    var card = $("qcard"); card.classList.remove("enter"); void card.offsetWidth; card.classList.add("enter");
    window.scrollTo(0, 0);
    if (q.type === "type" && !matchMedia("(pointer: coarse)").matches) setTimeout(function () { input.focus(); }, 50);
    else $("qText").focus({ preventScroll: true });
    startTimer();
  }

  function onOption(i) {
    if (!turn || turn.done) return;
    var p = turn.p, btns = $("qOptions").querySelectorAll(".opt"), b = btns[i];
    if (!b || b.disabled) return;
    turn.tries++;
    turn.given.push(p.options[i]);
    if (i === p.correct) {
      b.classList.add("correct");
      resolve(true);
    } else {
      b.classList.add("wrong"); b.disabled = true; b.setAttribute("aria-label", p.options[i] + ", wrong");
      if (turn.tries < turn.max) retry();
      else { btns[p.correct].classList.add("correct"); resolve(false); }
    }
  }

  function onTyped(e) {
    e.preventDefault();
    if (!turn || turn.done) return;
    var input = $("typedInput"), val = input.value.trim();
    if (!val) { input.focus(); return; }
    var m = E.matchTyped(val, turn.p.q.accept, turn.p.q.wrong);
    if (m.choose && m.choose.length > 1) {
      /* a long answer that names more than one option: let her say which one she means (no try used) */
      turn.paragraph = val;
      var fbc = $("feedback"); fbc.className = "feedback try";
      fbc.innerHTML = "<span>Great detail! You named a few. Which one is your answer?</span>" +
        '<div class="chips pickone">' + m.choose.map(function (c) { return '<button type="button" class="chip" data-pick="' + esc(c) + '">' + esc(c) + "</button>"; }).join("") + "</div>";
      return;
    }
    if (!m.ok && (m.near || m.vague) && !turn.hinted) {
      /* free retry: a spelling slip or an answer that fits more than one option */
      turn.hinted = true;
      input.className = ""; void input.offsetWidth; input.className = "near";
      var fb0 = $("feedback"); fb0.className = "feedback try";
      fb0.textContent = m.vague ? "Which one exactly? Add a bit more." : "So close! Check the spelling.";
      input.select();
      return;
    }
    turn.tries++;
    turn.given.push(val);
    if (m.ok) { input.className = "correct"; resolve(true); }
    else {
      input.className = ""; void input.offsetWidth; input.className = "wrong";
      if (turn.tries < turn.max) { retry(); input.select(); }
      else resolve(false);
    }
  }

  function onPick(name) {
    if (!turn || turn.done) return;
    turn.tries++;
    turn.given.push(turn.paragraph + " (picked " + name + ")");
    if (E.normalize(name) === E.normalize(turn.p.q.accept[0])) { $("typedInput").className = "correct"; resolve(true); }
    else if (turn.tries < turn.max) { retry(); }
    else resolve(false);
  }

  function retry() {
    sfx.wrong(); buzz(60);
    var fb = $("feedback"); fb.className = "feedback try"; fb.textContent = pick(RETRY);
  }

  function correctText(q, p) { return q.type === "type" ? q.accept[0] : p.options[p.correct]; }

  function resolve(correct, timedOut) {
    stopTimer();
    turn.done = true;
    var q = turn.p.q, p = turn.p;
    $("qOptions").querySelectorAll(".opt").forEach(function (b) {
      b.disabled = true;
      if (!b.classList.contains("correct") && !b.classList.contains("wrong")) b.classList.add("dim");
    });
    var input = $("typedInput"); input.disabled = true;
    $("qTyped").querySelector('button[type="submit"]').disabled = true; $("revealBtn").disabled = true;
    var tries = Math.max(1, turn.tries);
    var ev = E.recordAnswer(S, { correct: correct, tries: tries, given: turn.given.join(" / "), ms: Date.now() - turn.start });
    var ft = correct && tries === 1;
    if (q.type === "type") progress.typedStreak = ft ? progress.typedStreak + 1 : 0;
    if (q.level >= 6) { progress.mythicStreak = ft ? progress.mythicStreak + 1 : 0; if (ft) progress.mythicFirst++; }
    if (ft && S.config.hard) progress.hardFirst++;

    progress.seen[q.id] = 1;
    progress.answered++;
    var bs = progress.bySeries[q.series] || (progress.bySeries[q.series] = { answered: 0, correct: 0, firstTry: 0 });
    bs.answered++;
    if (correct) { progress.correct++; bs.correct++; }
    if (correct && tries === 1) { progress.firstTry++; bs.firstTry++; }
    if (S.streak > progress.bestStreak) progress.bestStreak = S.streak;
    if (S.level > (progress.maxLevel || 0)) progress.maxLevel = S.level;
    checkBadges(false);
    saveProgress();

    var fb = $("feedback");
    if (correct) {
      fb.className = "feedback ok";
      fb.innerHTML = '<span>' + esc(tries === 1 ? pick(CHEERS) : pick(SECOND)) + '</span><span class="pts">+' + ev.points + "</span>";
      if (q.type === "type" && E.normalize(turn.given[turn.given.length - 1]) !== E.normalize(q.accept[0])) {
        fb.innerHTML += '<span class="answer-reveal">Answer: ' + esc(q.accept[0]) + "</span>";
      }
      if (tries === 1) sfx.right(); else sfx.second();
      buzz(25);
    } else {
      fb.className = "feedback bad";
      fb.innerHTML = "<span>" + esc(timedOut ? "Time's up!" : pick(MISS)) + '<span class="answer-reveal">The answer is <b>' + esc(correctText(q, p)) + "</b>.</span></span>";
      if (q.type === "type") { input.value = q.accept[0]; input.className = "correct"; }
      sfx.reveal(); buzz([40, 40, 40]);
    }
    if (ev.levelUp) {
      setTimeout(function () { sfx.level(); }, 250);
      toast(icon("i-spark") + "Level up! Now " + E.levelName(S.level), 2600);
      confetti(140);
    } else if (ev.levelDown) {
      toast("Back to " + E.levelName(S.level) + " for a bit", 2000);
    } else if (ev.newBest && ev.streak % 5 === 0) {
      toast(icon("i-flame") + ev.streak + " in a row!", 1800);
      confetti(70);
    }
    renderHud();
    setProgressBar(S.asked);

    var hasFact = !!(settings.facts && q.fact);
    if (hasFact) { $("factText").textContent = q.fact; $("fact").hidden = false; }
    $("qFrom").textContent = "From: " + (q.book && q.book !== "Series" ? q.book : E.SERIES[q.series].name);
    $("after").hidden = false;
    $("nextLabel").textContent = E.isOver(S) ? "See results" : "Next question";
    $("nextWrap").hidden = false;
    if (settings.auto && !hasFact && !ev.levelUp) {
      scheduleAuto(correct ? 1300 : 2600);
    } else {
      setTimeout(function () {
        var r = $("after").getBoundingClientRect(), nb = $("nextWrap").offsetHeight;
        if (r.bottom > window.innerHeight - nb) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: reduceMotion() ? "auto" : "smooth" });
      }, 150);
    }
  }

  function scheduleAuto(ms) {
    var t = turn;
    clearTimeout(t.autoTimer);
    t.autoTimer = setTimeout(function () {
      if (turn === t && t.done && settings.auto && !$("screen-quiz").hidden && !document.querySelector("dialog[open]")) goNext();
    }, ms);
  }
  /* Pause while a dialog is open; resume with the time that was left. */
  function pauseTurn() {
    if (!turn) return;
    clearTimeout(turn.autoTimer);
    if (timerId) { stopTimer(); turn.pausedAt = timeLeft; }
  }
  function resumeTurn() {
    if (!turn || $("screen-quiz").hidden) return;
    if (!turn.done && turn.pausedAt != null) { var left = turn.pausedAt; turn.pausedAt = null; if (+settings.timer) startTimer(left); else $("timer").hidden = true; }
    else if (turn.done && settings.auto && $("fact").hidden) scheduleAuto(1300);
  }
  function leaveQuiz() { stopTimer(); if (turn) clearTimeout(turn.autoTimer); turn = null; }

  /* timer */
  var timerId = null, timeLeft = 0;
  function startTimer(resumeFrom) {
    var t = +settings.timer;
    $("timer").hidden = !t;
    if (!t) return;
    timeLeft = resumeFrom || t;
    $("timerNum").textContent = timeLeft;
    $("timer").classList.remove("low");
    timerId = setInterval(function () {
      timeLeft--;
      $("timerNum").textContent = Math.max(0, timeLeft);
      $("timer").classList.toggle("low", timeLeft <= 5);
      if (timeLeft <= 0) {
        stopTimer();
        if (turn && !turn.done) {
          if (turn.p.q.type !== "type") $("qOptions").querySelectorAll(".opt")[turn.p.correct].classList.add("correct");
          resolve(false, true);
        }
      }
    }, 1000);
  }
  function stopTimer() { if (timerId) clearInterval(timerId); timerId = null; }

  function goNext() {
    if (!turn || !turn.done) return;
    clearTimeout(turn.autoTimer);
    if (E.isOver(S)) finish(); else nextQ();
  }

  /* ---------- Results ---------- */
  function finish() {
    leaveQuiz();
    var sm = E.summary(S);
    if (!sm.asked) { showScreen("home"); renderHome(); return; }
    progress.quizzes++;
    if (sm.score > (progress.bestScore || 0)) progress.bestScore = sm.score;
    var d = today();
    if (progress.lastDay !== d) {
      progress.dayStreak = progress.lastDay && dayDiff(progress.lastDay, d) === 1 ? (progress.dayStreak || 0) + 1 : 1;
      progress.lastDay = d;
    }
    checkBadges(true, sm);
    saveProgress();

    var pct = sm.accuracy;
    var title = pct >= 90 ? "Absolutely legendary!" : pct >= 75 ? "Amazing run!" : pct >= 50 ? "Solid quest!" : "Every hero has tough days!";
    var n = playerName();
    $("resTitle").textContent = n ? title.replace(/!$/, ", " + n + "!") : title;
    $("medal").textContent = pct >= 90 ? "\u2605" : pct + "%";
    $("medal").style.fontSize = pct >= 90 ? "3.2rem" : "2rem";
    $("medal").style.setProperty("--pct", pct);
    $("resSub").textContent = sm.asked + " questions \u00b7 " + (S.config.mode === "adaptive" ? "highest level: " + E.levelName(sm.maxLevel) : S.config.mode === "fixed" ? "level: " + E.levelName(S.config.level) : "surprise mix");
    $("resStats").innerHTML = [
      [sm.score.toLocaleString(), "points"], [sm.accuracy + "%", "right"], [sm.bestStreak, "best streak"], [sm.firstTry, "first try"], [sm.secondTry, "second try"], [sm.missed, "missed"]
    ].map(function (s) { return '<div class="stat"><b>' + s[0] + "</b><span>" + s[1] + "</span></div>"; }).join("");
    var ser = Object.keys(sm.bySeries);
    $("resSeries").innerHTML = ser.length > 1 ? '<div class="bars">' + ser.map(function (id) {
      var b = sm.bySeries[id], w = Math.round(100 * b.correct / b.asked);
      return '<div class="bar-row" style="--sc:' + seriesColor(id) + '"><span>' + E.SERIES[id].short + '</span><div class="bar"><i style="width:' + w + '%"></i></div><span>' + b.correct + "/" + b.asked + "</span></div>";
    }).join("") + "</div>" : "";
    $("resBadges").innerHTML = newBadges.length ? '<div class="new-badges"><h3>New badges!</h3><div class="chips">' +
      newBadges.map(function (id) { return '<span class="chip" aria-pressed="true">' + esc(badgeName(id)) + "</span>"; }).join("") + "</div></div>" : "";
    renderSendPrompt();
    $("review").hidden = true;
    $("reviewBtn").textContent = "Review answers";
    showScreen("results");
    if (pct >= 75 || newBadges.length) setTimeout(function () { confetti(160); }, 300);
  }

  function renderReview() {
    var byId = {}; S.pool.forEach(function (q) { byId[q.id] = q; });
    $("review").innerHTML = S.history.map(function (h, i) {
      var q = byId[h.id], ans = q.type === "type" ? q.accept[0] : q.options[q.answer];
      var cls = !h.correct ? "missed" : h.tries > 1 ? "second" : "";
      var status = !h.correct ? "Missed" : h.tries > 1 ? "Second try" : "First try";
      return '<div class="rev ' + cls + '"><span class="tag" style="--sc:' + seriesColor(q.series) + '">' + E.SERIES[q.series].short + '</span> <span class="muted small">' + (i + 1) + " \u00b7 " + status + "</span>" +
        "<h3>" + esc(q.type === "tf" ? "True or false: " + q.q : q.q) + "</h3>" +
        (q.type === "quote" && q.quote ? '<p class="muted">\u201c' + esc(q.quote) + "\u201d</p>" : "") +
        "<p><b>Answer:</b> " + esc(ans) + "</p>" +
        (!h.correct && h.given ? '<p class="muted">You said: ' + esc(h.given) + "</p>" : "") +
        (q.fact && settings.facts ? '<p class="muted">' + esc(q.fact) + "</p>" : "") + "</div>";
    }).join("");
  }

  function checkBadges(end, sm) {
    var L = newBadges, H = S.history, hard = !!S.config.hard;
    [[10, "st10"], [25, "st25"], [50, "st50"], [100, "st100"]].forEach(function (r) { if (S.bestStreak >= r[0]) award(r[1], L); });
    if (S.config.mode === "adaptive" && S.maxLevel >= 5 && S.config.level < 5) award("lv5", L);
    if (S.config.mode === "adaptive" && S.maxLevel >= 6 && S.config.level < 6) award("lv6", L);
    if (progress.mythicStreak >= 10) award("my10", L);
    if (progress.mythicFirst >= 100) award("my100", L);
    if (progress.typedStreak >= 25) award("typed25", L);
    var bs = progress.bySeries;
    [["kotlc", 250, "k250"], ["pjo", 250, "p250"], ["hoo", 250, "h250"], ["kotlc", 1000, "k1000"], ["pjo", 1000, "p1000"], ["hoo", 1000, "h1000"]].forEach(function (r) {
      if (bs[r[0]] && bs[r[0]].firstTry >= r[1]) award(r[2], L);
    });
    [[500, "f500"], [2000, "f2000"], [5000, "f5000"]].forEach(function (r) { if (progress.firstTry >= r[0]) award(r[1], L); });
    if (Object.keys(progress.seen).length * 2 >= ALL.length) award("seen50", L);
    if (end && sm) {
      var all1 = sm.asked > 0 && sm.firstTry === sm.asked;
      var minLv = H.reduce(function (m, h) { return Math.min(m, h.level); }, 9);
      if (sm.asked >= 20) award("q20", L);
      if (hard && sm.asked >= 20 && sm.firstTry >= Math.ceil(sm.asked * 0.9)) award("hard20", L);
      if (hard && sm.asked >= 30 && all1) award("hard30", L);
      if (sm.asked >= 20 && all1 && minLv >= 4) award("flaw20", L);
      if (sm.asked >= 30 && all1 && minLv >= 5) award("flaw30", L);
      if (sm.asked >= 20 && all1 && H.every(function (h) { return h.ms > 0 && h.ms < 8000; })) award("speed20", L);
      if (["kotlc", "pjo", "hoo"].every(function (s) { return sm.bySeries[s] && sm.bySeries[s].firstTry >= 10; })) award("tri10", L);
      var ty = {}; H.forEach(function (h) { if (h.correct && h.tries === 1) ty[h.type] = 1; });
      if (Object.keys(E.TYPES).every(function (t) { return ty[t]; })) award("types7", L);
      if (sm.score >= 3000) award("sc3000", L);
      if (progress.dayStreak >= 5) award("d5", L);
      if (progress.dayStreak >= 14) award("d14", L);
      if (progress.dayStreak >= 30) award("d30", L);
    }
  }

  /* ---------- Stats screen ---------- */
  function renderStats() {
    var p = progress;
    var acc = p.answered ? Math.round(100 * p.correct / p.answered) : 0;
    $("lifeStats").innerHTML = [
      [p.answered.toLocaleString(), "answered"], [acc + "%", "right"], [p.firstTry.toLocaleString(), "first try"],
      [p.bestStreak, "best streak"], [(p.bestScore || 0).toLocaleString(), "best score"], [p.quizzes, "quizzes"],
      [Object.keys(p.seen).length.toLocaleString() + " / " + ALL.length.toLocaleString(), "questions seen"]
    ].map(function (s) { return '<div class="stat"><b>' + s[0] + "</b><span>" + s[1] + "</span></div>"; }).join("");
    $("lifeSeries").innerHTML = '<div class="bars">' + Object.keys(E.SERIES).map(function (id) {
      var b = p.bySeries[id] || { answered: 0, correct: 0 }, w = b.answered ? Math.round(100 * b.correct / b.answered) : 0;
      return '<div class="bar-row" style="--sc:' + seriesColor(id) + '"><span>' + E.SERIES[id].short + '</span><div class="bar"><i style="width:' + w + '%"></i></div><span>' + (b.answered ? w + "%" : "-") + "</span></div>";
    }).join("") + "</div>";
    $("badgeCount").textContent = badgeTotal() + " of " + BADGES.length;
    $("badgeGrid").innerHTML = BADGES.map(function (b) {
      var has = !!p.badges[b.id];
      return '<div class="badge ' + (has ? "" : "locked") + '"><div class="b-ico">' + (has ? icon("i-spark") : icon("i-lock")) + "</div><b>" + esc(b.name) + "</b><span>" + esc(b.desc) + "</span></div>";
    }).join("");
  }

  /* ---------- Settings ---------- */
  function renderSettings() {
    $("setName").value = settings.name || "";
    $("themePick").innerHTML = THEMES.map(function (t) {
      var c = t.id === "custom";
      var a = c ? settings.bg : t.a, b = c ? shade(settings.bg, -.55) : t.b, s = c ? settings.accent : t.s;
      return '<button type="button" class="theme-sw" data-th="' + t.id + '" aria-pressed="' + (settings.theme === t.id) + '" data-a="' + esc(a) + '" data-b="' + esc(b) + '" data-s="' + esc(s) + '"><span class="swatch"></span>' + esc(t.name) + "</button>";
    }).join("");
    $("themePick").querySelectorAll(".theme-sw").forEach(function (el) {
      var sw = el.querySelector(".swatch");
      if (HEX.test(el.dataset.a) && HEX.test(el.dataset.b)) sw.style.background = "linear-gradient(135deg," + el.dataset.a + "," + el.dataset.b + ")";
      if (HEX.test(el.dataset.s)) sw.style.setProperty("--sa", el.dataset.s);
    });
    $("customBox").hidden = settings.theme !== "custom";
    $("setAccent").value = settings.accent; $("setBg").value = settings.bg; $("setDarkCards").checked = settings.darkCards;
    $("setSize").value = settings.size; $("sizeOut").textContent = settings.size + "%";
    $("setFont").value = settings.font;
    $("setCB").checked = settings.cb; $("setMotion").checked = settings.motion;
    $("setFacts").checked = settings.facts; $("setSecond").checked = settings.second; $("setLevelDown").checked = settings.levelDown;
    $("setAuto").checked = settings.auto; $("setTimer").value = String(settings.timer);
    $("setSound").checked = settings.sound; $("setConfetti").checked = settings.confetti; $("setHaptics").checked = settings.haptics;
    renderFlags();
    var counts = {}; ALL.forEach(function (q) { counts[q.series] = (counts[q.series] || 0) + 1; });
    $("bankInfo").textContent = "Question bank: " + ALL.length.toLocaleString() + " fact-checked questions (" +
      Object.keys(E.SERIES).map(function (s) { return E.SERIES[s].short + " " + (counts[s] || 0).toLocaleString(); }).join(", ") + ")" +
      (window.LQ_BANK_VERSION ? ", updated " + window.LQ_BANK_VERSION : "");
  }
  /* Send text through the phone's share sheet (WhatsApp, Messages, email); else copy it. */
  function sendText(text, done) {
    var copied = function () { toast("Copied! Paste it in a message."); if (done) done(); };
    var fallback = function () { window.prompt("Copy this, then paste it in a message:", text); if (done) done(); };
    var copy = function () {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(copied, fallback);
      else fallback();
    };
    if (navigator.share) navigator.share({ title: "Lore Quest", text: text }).then(function () { if (done) done(); }, function (e) { if (!e || e.name !== "AbortError") copy(); });
    else copy();
  }
  /* Reports not sent yet (each report gets "sent" once it goes out through the share sheet or copy). */
  function unsent() { return (progress.flags || []).filter(function (x) { return !x.sent; }); }
  function markSent(list) { var d = today(); list.forEach(function (x) { x.sent = d; }); saveProgress(); }
  function renderSendPrompt() {
    var u = unsent(), box = $("resSend");
    if (!u.length) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML = "<h3>You reported " + u.length + " question" + (u.length > 1 ? "s" : "") + ". Send " + (u.length > 1 ? "them" : "it") + " now?</h3>" +
      '<p class="muted small">So the mistake' + (u.length > 1 ? "s" : "") + " can be fixed.</p>" +
      '<div class="row-btns left"><button class="btn primary small" type="button" id="resSendBtn">Send now</button>' +
      '<button class="btn ghost small" type="button" id="resSendLater">Later</button></div>';
  }
  function sendReports(onDone) {
    var u = unsent(); if (!u.length) return;
    sendText(flagsText(u), function () { markSent(u); if (onDone) onDone(); });
  }
  function flagsText(list) {
    return "Lore Quest question reports" + (playerName() ? " from " + playerName() : "") + "\n\n" + (list || progress.flags || []).map(function (x) {
      return "[" + x.id + "] " + x.q + "\n  Problem: " + x.reason + (x.note ? " (" + x.note + ")" : "") + "\n  Answer shown: " + x.answer;
    }).join("\n\n");
  }
  function renderFlags() {
    var f = progress.flags || [];
    $("flagList").innerHTML = f.length ? '<p class="small"><b>' + f.length + " reported question" + (f.length > 1 ? "s" : "") + "</b></p>" +
      f.slice(-5).map(function (x) { return '<div class="flag-item">' + esc(x.q) + '<br><span class="muted">' + esc(x.reason) + (x.note ? ": " + esc(x.note) : "") + "</span></div>"; }).join("") +
      '<div class="row-btns left"><button class="btn small" type="button" id="copyFlags">' + (unsent().length ? "Send " + unsent().length + " new report" + (unsent().length > 1 ? "s" : "") : "Send all reports again") + "</button></div>" : "";
  }
  function bindSettings() {
    var dlg = $("settings");
    $("settingsBtn").addEventListener("click", function () { pauseTurn(); renderSettings(); dlg.showModal(); });
    dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("close", function () { if (!$("screen-home").hidden) renderHome(); resumeTurn(); });
    function set(k, v) { settings[k] = v; save("lq.settings", settings); applySettings(); }
    $("setName").addEventListener("input", function (e) { set("name", e.target.value.slice(0, 24)); });
    $("themePick").addEventListener("click", function (e) {
      var b = e.target.closest("[data-th]"); if (!b) return;
      set("theme", b.dataset.th); renderSettings();
    });
    $("setAccent").addEventListener("input", function (e) { if (HEX.test(e.target.value)) set("accent", e.target.value); });
    $("setBg").addEventListener("input", function (e) { if (HEX.test(e.target.value)) set("bg", e.target.value); });
    $("setDarkCards").addEventListener("change", function (e) { set("darkCards", e.target.checked); });
    $("setSize").addEventListener("input", function (e) { set("size", +e.target.value); $("sizeOut").textContent = e.target.value + "%"; });
    $("setFont").addEventListener("change", function (e) { set("font", e.target.value); });
    [["setCB", "cb"], ["setMotion", "motion"], ["setFacts", "facts"], ["setSecond", "second"], ["setLevelDown", "levelDown"], ["setAuto", "auto"],
     ["setSound", "sound"], ["setConfetti", "confetti"], ["setHaptics", "haptics"]].forEach(function (p) {
      $(p[0]).addEventListener("change", function (e) { set(p[1], e.target.checked); if (S) S.config.levelDown = settings.levelDown; });
    });
    $("setTimer").addEventListener("change", function (e) { set("timer", +e.target.value); if (turn && turn.pausedAt != null && !+settings.timer) turn.pausedAt = null; });
    $("flagList").addEventListener("click", function (e) {
      if (!e.target.closest("#copyFlags")) return;
      var u = unsent();
      if (u.length) sendReports(renderFlags);
      else sendText(flagsText(), function () {});
    });
    $("sendFb").addEventListener("click", function () {
      var note = $("fbNote").value.trim();
      if (!note) { $("fbNote").focus(); return; }
      var who = playerName() ? " from " + playerName() : "";
      var u = unsent();
      var text = "Lore Quest feedback" + who + " (" + today() + ")\n\n" + note + (u.length ? "\n\n" + flagsText(u) : "");
      sendText(text, function () { $("fbNote").value = ""; if (u.length) { markSent(u); renderFlags(); } });
    });
    $("resetSeen").addEventListener("click", function () { progress.seen = {}; saveProgress(); toast("Done. Every question counts as new again."); });
    $("resetAll").addEventListener("click", function () {
      if (!confirm("Reset all scores, badges and settings? This cannot be undone.")) return;
      ["lq.settings", "lq.setup", "lq.progress"].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      location.reload();
    });
  }

  /* ---------- Flag a question ---------- */
  var REASONS = ["Wrong answer", "More than one right answer", "Spelling", "Confusing question", "Fun fact is wrong", "Other"];
  var flagReason = REASONS[0];
  function bindFlag() {
    var dlg = $("flagDlg");
    $("flagReasons").innerHTML = REASONS.map(function (r) { return '<button type="button" class="chip" data-r="' + esc(r) + '">' + esc(r) + "</button>"; }).join("");
    function mark() { $("flagReasons").querySelectorAll(".chip").forEach(function (c) { c.setAttribute("aria-pressed", String(c.dataset.r === flagReason)); }); }
    $("flagReasons").addEventListener("click", function (e) { var b = e.target.closest("[data-r]"); if (b) { flagReason = b.dataset.r; mark(); } });
    $("flagBtn").addEventListener("click", function () {
      pauseTurn();
      flagReason = REASONS[0]; mark(); $("flagNote").value = ""; dlg.returnValue = ""; dlg.showModal();
    });
    dlg.addEventListener("close", function () {
      if (dlg.returnValue !== "save" || !turn) return resumeTurn();
      var q = turn.p.q;
      progress.flags = progress.flags || [];
      progress.flags.push({ id: q.id, q: q.q, reason: flagReason, note: $("flagNote").value.trim(), answer: correctText(q, turn.p), at: today() });
      award("eagle", newBadges);
      saveProgress();
      toast("Thanks! Report saved in Settings.");
      resumeTurn();
    });
  }

  /* ---------- Wire up ---------- */
  function leaveQuizOk(msg) {
    if ($("screen-quiz").hidden || !S || !S.history.length) return true;
    return confirm(msg);
  }
  function bindQuiz() {
    $("qOptions").addEventListener("click", function (e) { var b = e.target.closest(".opt"); if (b) onOption(+b.dataset.i); });
    $("qTyped").addEventListener("submit", onTyped);
    $("feedback").addEventListener("click", function (e) { var b = e.target.closest("[data-pick]"); if (b) onPick(b.dataset.pick); });
    var ti = $("typedInput");
    function grow() { ti.style.height = "auto"; ti.style.height = Math.min(ti.scrollHeight + 4, 220) + "px"; }
    ti.addEventListener("input", grow);
    ti.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("qTyped").requestSubmit ? $("qTyped").requestSubmit() : onTyped(e); }
    });
    $("revealBtn").addEventListener("click", function () {
      if (!turn || turn.done) return;
      turn.tries = Math.max(turn.tries, 1);
      resolve(false);
    });
    $("nextBtn").addEventListener("click", goNext);
    $("quitBtn").addEventListener("click", function () {
      if (S && S.history.length) { if (confirm("End this quiz and see your results?")) finish(); }
      else { leaveQuiz(); showScreen("home"); renderHome(); }
    });
    $("againBtn").addEventListener("click", startQuiz);
    $("homeBtn").addEventListener("click", function () { showScreen("home"); renderHome(); });
    $("resSend").addEventListener("click", function (e) {
      if (e.target.closest("#resSendBtn")) sendReports(function () { $("resSend").innerHTML = "<h3>Sent. Thank you, book expert!</h3>"; });
      else if (e.target.closest("#resSendLater")) { $("resSend").hidden = true; }
    });
    $("reviewBtn").addEventListener("click", function () {
      var r = $("review");
      if (r.hidden) { renderReview(); r.hidden = false; $("reviewBtn").textContent = "Hide review"; r.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth" }); }
      else { r.hidden = true; $("reviewBtn").textContent = "Review answers"; }
    });
    $("brandBtn").addEventListener("click", function () {
      if (!leaveQuizOk("Leave this quiz? Your answers so far still count.")) return;
      leaveQuiz(); showScreen("home"); renderHome();
    });
    var onScroll = function () { document.body.classList.toggle("scrolled", window.scrollY > 8); };
    window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
    $("statsBtn").addEventListener("click", function () {
      if (!leaveQuizOk("Leave this quiz to see trophies?")) return;
      leaveQuiz(); renderStats(); showScreen("stats");
    });
    document.querySelectorAll("[data-back]").forEach(function (b) { b.addEventListener("click", function () { showScreen("home"); renderHome(); }); });

    document.addEventListener("keydown", function (e) {
      if ($("screen-quiz").hidden || document.querySelector("dialog[open]")) return;
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (turn && !turn.done && turn.p.options) {
        var k = e.key.toLowerCase(), i = "abcd".indexOf(k);
        if (i === -1 && /^[1-4]$/.test(k)) i = +k - 1;
        if (turn.p.options.length === 2) { if (k === "t") i = 0; if (k === "f") i = 1; }
        if (i >= 0 && i < turn.p.options.length) { e.preventDefault(); onOption(i); }
      } else if (turn && turn.done && (e.key === "Enter" || e.key === "ArrowRight" || e.key === "n")) {
        if (e.target.tagName === "BUTTON" && e.target.id !== "nextBtn" && e.key === "Enter") return;
        e.preventDefault(); goNext();
      }
    });
  }

  applySettings();
  bindHome(); bindQuiz(); bindSettings(); bindFlag();
  renderHome();
  showScreen("home");

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
  window.LQApp = { settings: settings, progress: progress, session: function () { return S; }, turn: function () { return turn; } };
})();
