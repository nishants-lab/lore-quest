/* Lore Quest game engine: pure logic, no DOM. Works in the browser (window.LQEngine) and in tests (module.exports). */
(function (root) {
  "use strict";

  var LEVELS = [
    null,
    { n: 1, name: "Easy" },
    { n: 2, name: "Medium" },
    { n: 3, name: "Hard" },
    { n: 4, name: "Expert" },
    { n: 5, name: "Legend" },
    { n: 6, name: "Mythic" }
  ];
  var MAX_LEVEL = 6;
  var LEVEL_UP_EVERY = 3;

  var SERIES = {
    kotlc: { id: "kotlc", short: "KOTLC", name: "Keeper of the Lost Cities",
      books: ["Keeper of the Lost Cities", "Exile", "Everblaze", "Neverseen", "Lodestar", "Nightfall", "Flashback", "Legacy", "Unlocked", "Stellarlune", "Unraveled"] },
    pjo: { id: "pjo", short: "PJO", name: "Percy Jackson and the Olympians",
      books: ["The Lightning Thief", "The Sea of Monsters", "The Titan's Curse", "The Battle of the Labyrinth", "The Last Olympian"] },
    hoo: { id: "hoo", short: "HOO", name: "The Heroes of Olympus",
      books: ["The Lost Hero", "The Son of Neptune", "The Mark of Athena", "The House of Hades", "The Blood of Olympus"] }
  };

  var TYPES = {
    mcq: "Multiple choice",
    tf: "True or false",
    type: "Type the answer",
    whoami: "Who am I?",
    book: "Which book?",
    quote: "Who said it?",
    odd: "Odd one out"
  };

  function makeRng(seed) {
    if (seed === undefined || seed === null) return Math.random;
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function normalize(s) {
    return String(s || "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[\u2018\u2019'`]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\b(the|a|an|mr|mrs|ms)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var prev = [], cur = [], pp = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) cur[j] = Math.min(cur[j], pp[j - 2] + 1);
      }
      pp = prev;
      prev = cur;
    }
    return prev[b.length];
  }

  /* ---------- Typed answers ----------
     Forgiving about: case, accents, punctuation, spaces and hyphens, "the/a/an", titles (Lady, Sir, Coach...),
     filler ("it was ..."), plurals, number words, word order, one extra word, small typos in each word,
     and giving just the key part of a name ("Gisela" for "Lady Gisela", "Percy" for "Percy Jackson").
     Strict about: a different name, hedging with "or", and a part that also fits a wrong option. */
  var STOP = {};
  ("the a an of and in on at to for with by from his her their its my your our some this that " +
   "mr mrs ms miss dr doctor lady lord sir dame king queen prince princess councillor magnate captain coach " +
   "master mistress saint st mount mt lord aunt uncle grandma grandpa").split(" ").forEach(function (w) { STOP[w] = 1; });
  var GENERIC = {};
  ("camp house hall tower city island lake river sea school academy palace temple cabin room gate door sword ring box bag " +
   "book boy girl man woman lady guy kid gold silver bronze iron red blue green black white gray grey yellow orange purple pink " +
   "brown big small little old new great one two three first second last north south east west level stage year book chapter grade part number").split(" ").forEach(function (w) { GENERIC[w] = 1; });
  var NUMS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40,
    fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
    first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, twelfth: 12 };
  var FILLER = /^(it s|its|it is|it was|its called|it s called|that s|thats|that is|he s|hes|he is|he was|she s|shes|she is|she was|they re|theyre|they are|they were|i think|i think it s|maybe|um|uh|answer is|the answer is)\s+/;

  function numberize(x) {
    return x.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety) (one|two|three|four|five|six|seven|eight|nine)\b/g, function (_, a, b) { return String(NUMS[a] + NUMS[b]); })
      .replace(/\b(\d+)(st|nd|rd|th)\b/g, "$1")
      .replace(/\b[a-z]+\b/g, function (w) { return NUMS.hasOwnProperty(w) ? String(NUMS[w]) : w; });
  }
  function prep(s) {
    var x = normalize(s), y;
    if (!x) return String(s || "").trim().toLowerCase(); /* symbols such as Greek letters */
    while ((y = x.replace(FILLER, "")) !== x) x = y;
    return numberize(x);
  }
  function stem(w) { if (w.length > 4 && /ves$/.test(w)) return w.slice(0, -3) + "f"; if (w.length > 3 && /fe$/.test(w)) return w.slice(0, -1); return w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + "y" : w.length > 4 && /(ches|shes|xes|ses)$/.test(w) ? w.slice(0, -2) : w.length > 3 && /s$/.test(w) ? w.slice(0, -1) : w; }
  function tokEq(a, b) {
    if (a === b) return true;
    if (/\d/.test(a) || /\d/.test(b)) return false;
    var sa = stem(a), sb = stem(b);
    if (sa === sb) return true;
    var n = Math.min(sa.length, sb.length), allowed = n >= 8 ? 2 : n >= 4 ? 1 : 0;
    return allowed > 0 && levenshtein(sa, sb) <= allowed;
  }
  function content(tokens) { var c = tokens.filter(function (t) { return !STOP[t]; }); return c.length ? c : tokens; }
  function capsOf(raw) { var m = {}; String(raw).split(/[\s\-]+/).forEach(function (w) { if (/^[A-Z]/.test(w)) m[normalize(w)] = 1; }); return m; }

  /* Compare an input with one answer: "exact", "full", "part" or null. */
  function compare(x, raw) {
    var y = prep(raw);
    if (!y) return null;
    var xs = x.replace(/ /g, ""), ys = y.replace(/ /g, "");
    if (x === y || xs === ys) return "exact";
    if (!/\d/.test(ys + xs)) {
      var allowed = ys.length >= 9 ? 2 : ys.length >= 5 ? 1 : 0;
      if (allowed && levenshtein(xs, ys) <= allowed) return "full";
    }
    var X = content(x.split(" ")), Y = content(y.split(" "));
    var usedX = X.map(function () { return false; }), matchedY = 0, caps = capsOf(raw), keyHit = false;
    Y.forEach(function (t) {
      for (var i = 0; i < X.length; i++) if (!usedX[i] && tokEq(X[i], t)) {
        usedX[i] = true; matchedY++;
        if (t.length >= 4 && !GENERIC[t] && caps[t]) keyHit = true;
        return;
      }
    });
    /* words typed together ("bubblewrap") or apart ("bangs boy") */
    if (!matchedY && levenshtein(xs, ys) <= (ys.length >= 9 ? 2 : ys.length >= 5 ? 1 : 0)) return "full";
    var extra = usedX.filter(function (u) { return !u; }).length;
    if (matchedY === Y.length && extra <= (Y.length >= 2 ? 2 : 1) && !/\bor\b/.test(x)) return "full";
    if (extra === 0 && matchedY >= 1 && keyHit && (Y.length <= 3 || matchedY * 2 >= Y.length)) return "part";
    return null;
  }

  /* Long answers (a sentence or a paragraph): find each candidate inside the text. */
  var NEG = {};
  "not never no isnt wasnt arent werent dont doesnt didnt cant couldnt wouldnt nor neither nobody".split(" ").forEach(function (w) { NEG[w] = 1; });
  function negated(words, i) { for (var k = Math.max(0, i - 3); k < i; k++) if (NEG[words[k]]) return true; return false; }
  function mentions(words, raw) {
    var Y = content(prep(raw).split(" ")), m = Y.length;
    if (!m || !Y[0]) return null;
    var pos = []; words.forEach(function (w, i) { if (!STOP[w]) pos.push(i); });
    var joined = Y.join("");
    if (m >= 2) for (var a = 0; a < words.length; a++) if (tokEq(words[a], joined) && !negated(words, a)) return "full";
    for (var s = 0; s < pos.length; s++) {
      var win = pos.slice(s, s + m + 1), used = {}, first = 1e9, all = true;
      for (var t = 0; t < m && all; t++) {
        var hit = -1;
        for (var j = 0; j < win.length; j++) if (!used[win[j]] && tokEq(words[win[j]], Y[t])) { hit = win[j]; break; }
        if (hit < 0) all = false; else { used[hit] = 1; first = Math.min(first, hit); }
      }
      if (all && !negated(words, first)) return "full";
    }
    var caps = capsOf(raw);
    for (var u = 0; u < m; u++) if (Y[u].length >= 4 && !GENERIC[Y[u]] && caps[Y[u]])
      for (var v = 0; v < pos.length; v++) if (tokEq(words[pos[v]], Y[u]) && !negated(words, pos[v])) return "part";
    return null;
  }
  function paragraph(x, accept, wrong) {
    var words = x.split(" ");
    if (content(words).length < 4) return null;
    var hit = 0;
    accept.forEach(function (a) { var c = mentions(words, a); if (c === "full") hit = 2; else if (c && !hit) hit = 1; });
    if (!hit) return null;
    var own = {}; content(prep(accept[0]).split(" ")).forEach(function (t) { own[t] = 1; });
    var others = (wrong || []).filter(function (w) {
      /* a wrong option counts only if she named something the answer itself does not contain;
         a full answer beats a wrong option that is only half-named ("Alden Vacker, Fitz's dad") */
      var c = mentions(words, w);
      if (!c || (hit === 2 && c === "part")) return false;
      if (hit === 1) return true; /* only part of the answer named: any wrong option named too means ask */
      return content(prep(w).split(" ")).some(function (t) { return !own[t] && words.some(function (x2) { return tokEq(x2, t); }); });
    });
    return others.length ? { choose: [accept[0]].concat(others).sort() } : { ok: true };
  }

  /* Returns { ok, near, vague, choose }. choose: the names a long answer mentions, when more than one fits. near: a spelling slip worth a free retry. vague: fits a wrong option too. */
  function matchTyped(input, accept, wrong) {
    var x = prep(input), res = { ok: false, near: false, vague: false };
    if (!x || !accept || !accept.length) return res;
    var RANK = { exact: 3, full: 2, part: 1 };
    var xs0 = x.replace(/ /g, "");
    function bestOf(list) {
      var b = { r: 0, d: 1e9 };
      (list || []).forEach(function (a) {
        var c = compare(x, a), r = c ? RANK[c] : 0;
        var d = levenshtein(xs0, prep(a).replace(/ /g, ""));
        if (r > b.r || (r === b.r && d < b.d)) b = { r: r, d: d };
      });
      return b;
    }
    var A = bestOf(accept), W = bestOf(wrong);
    if (A.r === 3 && W.r < 3) { res.ok = true; return res; }
    if (W.r === 3) return res;                              /* typed a wrong option exactly */
    if (A.r === 2) {
      if (W.r < 2 || A.d < W.d) { res.ok = true; return res; }
      res.near = true; return res;                          /* as close to a wrong option: ask to check spelling */
    }
    if (A.r === 1) { if (W.r >= 1) res.vague = true; else res.ok = true; return res; }
    if (W.r >= 2) return res;
    var para = paragraph(x, accept, wrong);
    if (para) { if (para.ok) res.ok = true; else res.choose = para.choose; return res; }
    if (content(x.split(" ")).length >= 4) return res;
    /* near miss: close to an answer, but not close enough to count yet */
    var xs = normalize(input).replace(/ /g, "");
    for (var j = 0; j < accept.length; j++) {
      var ys = normalize(accept[j]).replace(/ /g, "");
      if (ys.length >= 4 && !/\d/.test(ys + xs) && levenshtein(xs, ys) <= Math.max(2, Math.round(ys.length * 0.3))) { res.near = true; break; }
    }
    return res;
  }
  function checkTyped(input, accept, wrong) { return matchTyped(input, accept, wrong).ok; }

  function levelName(n) { return LEVELS[n] ? LEVELS[n].name : ""; }

  /* config: { series: [ids], types: [ids] | "all", mode: "adaptive"|"fixed"|"mixed", level: 1-5, length: number|0 (0 = endless), levelDown: bool } */
  function filterPool(questions, config) {
    var allTypes = config.types === "all" || !config.types || !config.types.length;
    return questions.filter(function (q) {
      return config.series.indexOf(q.series) !== -1 && (allTypes || config.types.indexOf(q.type) !== -1);
    });
  }

  function createSession(questions, config, opts) {
    opts = opts || {};
    var rng = opts.rng || Math.random;
    var pool = filterPool(questions, config);
    var startLevel = config.mode === "mixed" ? 0 : Math.min(MAX_LEVEL, Math.max(1, config.level || 3));
    return {
      config: config,
      rng: rng,
      pool: pool,
      used: {},
      seenBefore: opts.seen || {},
      level: startLevel,
      levelProgress: 0,
      missesInRow: 0,
      maxLevel: startLevel,
      streak: 0,
      bestStreak: 0,
      score: 0,
      asked: 0,
      firstTry: 0,
      secondTry: 0,
      missed: 0,
      lastSeries: [],
      history: [],
      current: null
    };
  }

  function remaining(session) {
    return session.pool.filter(function (q) { return !session.used[q.id]; });
  }

  function isOver(session) {
    var len = session.config.length || 0;
    if (len && session.asked >= len) return true;
    return remaining(session).length === 0;
  }

  function levelDistance(qLevel, target) {
    /* nearest level wins; on a tie the harder question wins */
    return Math.abs(qLevel - target) * 2 + (qLevel < target ? 1 : 0);
  }

  /* Choose the next question: balance series, prefer target level, prefer questions never seen before. */
  function pickQuestion(session) {
    var rng = session.rng;
    var left = remaining(session);
    if (!left.length) return null;

    var seriesLeft = {};
    left.forEach(function (q) { seriesLeft[q.series] = true; });
    var seriesIds = Object.keys(seriesLeft).sort();
    var ls = session.lastSeries;
    if (seriesIds.length > 1 && ls.length >= 2 && ls[ls.length - 1] === ls[ls.length - 2]) {
      var others = seriesIds.filter(function (s) { return s !== ls[ls.length - 1]; });
      if (others.length) seriesIds = others;
    }
    var series = seriesIds[Math.floor(rng() * seriesIds.length)];
    var cand = left.filter(function (q) { return q.series === series; });

    if (session.level) {
      var target = session.level;
      var best = null;
      cand.forEach(function (q) {
        var d = levelDistance(q.level, target);
        if (best === null || d < best) best = d;
      });
      cand = cand.filter(function (q) { return levelDistance(q.level, target) === best; });
    }

    var fresh = cand.filter(function (q) { return !session.seenBefore[q.id]; });
    if (fresh.length) cand = fresh;

    var h = session.history;
    if (h.length >= 2 && h[h.length - 1].type === h[h.length - 2].type) {
      var varied = cand.filter(function (q) { return q.type !== h[h.length - 1].type; });
      if (varied.length) cand = varied;
    }
    return cand[Math.floor(rng() * cand.length)];
  }

  /* Hard mode: questions whose answer is a short name become type-the-answer (nothing to pick from). */
  var TITLES = /^(lady|lord|sir|dame|king|queen|prince|princess|councillor|magnate|captain|coach|master|mistress|uncle|aunt|grandma|grandpa)\s+/i;
  var NEEDS_OPTIONS = /which of these|of the following|\bnot\b|\bnone\b|\bboth\b|all of|which one|odd one|belong/i;
  function canType(q) {
    if (["mcq", "whoami", "quote"].indexOf(q.type) === -1 || !q.options) return false;
    var a = String(q.options[q.answer] || "");
    if (!a || a.length > 26 || a.split(/\s+/).length > 3) return false;
    if (/^(true|false|yes|no)$/i.test(a) || NEEDS_OPTIONS.test(q.q)) return false;
    var w = a.split(/\s+/);
    /* names, places and single words only: lowercase phrases are too hard to type word-for-word */
    return w.length === 1 || w.every(function (x) { return /^[A-Z0-9]/.test(x) || /^(of|the|and|de|di|da|von|van)$/.test(x); });
  }
  function acceptFor(a) {
    var out = [a], stripped = a.replace(TITLES, "");
    if (stripped !== a) out.push(stripped);
    return out;
  }
  function toTyped(q) {
    var t = {};
    Object.keys(q).forEach(function (k) { t[k] = q[k]; });
    t.origType = q.type; t.type = "type"; t.accept = acceptFor(String(q.options[q.answer]));
    t.wrong = q.options.filter(function (_, i) { return i !== q.answer; });
    delete t.options; delete t.answer;
    return t;
  }

  /* Prepare a question for display: shuffle options (except True/False, and books stay in reading order). */
  function present(q, rng, opts) {
    if (opts && opts.hard && canType(q)) q = toTyped(q);
    var p = { q: q, options: null, correct: -1 };
    if (q.type === "type") return p;
    var idx = q.options.map(function (_, i) { return i; });
    if (q.type === "tf") {
      /* keep True, False order */
    } else if (q.type === "book" && SERIES[q.series]) {
      var order = SERIES[q.series].books;
      idx.sort(function (a, b) {
        var ia = order.indexOf(q.options[a]), ib = order.indexOf(q.options[b]);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
    } else {
      idx = shuffle(idx, rng);
    }
    p.options = idx.map(function (i) { return q.options[i]; });
    p.correct = idx.indexOf(q.answer);
    return p;
  }

  function nextQuestion(session) {
    if (isOver(session)) return null;
    var q = pickQuestion(session);
    if (!q) return null;
    session.used[q.id] = true;
    session.asked++;
    session.lastSeries.push(q.series);
    if (session.lastSeries.length > 5) session.lastSeries.shift();
    session.current = present(q, session.rng, { hard: !!session.config.hard });
    return session.current;
  }

  function attemptsAllowed(q, secondChance, hard) {
    if (q.type === "tf" || hard) return 1;
    return secondChance === false ? 1 : 2;
  }

  function points(level, tries, hard) {
    if (tries === 1) return level * (hard ? 20 : 10);
    if (tries === 2) return level * 5;
    return 0;
  }

  /* outcome: { correct: bool, tries: attempts used, given: what she answered }. Returns events for the UI. */
  function recordAnswer(session, outcome) {
    var q = session.current.q;
    var ev = { levelUp: false, levelDown: false, points: 0, newBest: false, streak: 0 };
    var correct = !!outcome.correct;
    var firstTry = correct && outcome.tries === 1;
    ev.points = correct ? points(q.level, outcome.tries, session.config.hard) : 0;
    session.score += ev.points;

    if (firstTry) session.firstTry++;
    else if (correct) session.secondTry++;
    else session.missed++;

    if (firstTry) {
      session.streak++;
      if (session.streak > session.bestStreak) { session.bestStreak = session.streak; ev.newBest = session.streak >= 3; }
    } else {
      session.streak = 0;
    }
    ev.streak = session.streak;

    if (session.config.mode === "adaptive") {
      if (firstTry) {
        session.missesInRow = 0;
        if (session.level < MAX_LEVEL) {
          session.levelProgress++;
          if (session.levelProgress >= LEVEL_UP_EVERY) {
            session.level++;
            session.levelProgress = 0;
            ev.levelUp = true;
            if (session.level > session.maxLevel) session.maxLevel = session.level;
          }
        }
      } else {
        session.levelProgress = 0;
        if (!correct) {
          session.missesInRow++;
          if (session.config.levelDown && session.missesInRow >= 2 && session.level > 1) {
            session.level--;
            session.missesInRow = 0;
            ev.levelDown = true;
          }
        } else {
          session.missesInRow = 0;
        }
      }
    }

    session.history.push({
      id: q.id, series: q.series, type: q.origType || q.type, typed: q.type === "type", level: q.level, ms: outcome.ms || 0,
      correct: correct, tries: outcome.tries, given: outcome.given || null
    });
    return ev;
  }

  function summary(session) {
    var bySeries = {};
    session.history.forEach(function (h) {
      var b = bySeries[h.series] || (bySeries[h.series] = { asked: 0, firstTry: 0, correct: 0 });
      b.asked++;
      if (h.correct) b.correct++;
      if (h.correct && h.tries === 1) b.firstTry++;
    });
    var n = session.history.length;
    return {
      asked: n,
      score: session.score,
      firstTry: session.firstTry,
      secondTry: session.secondTry,
      missed: session.missed,
      correct: session.firstTry + session.secondTry,
      accuracy: n ? Math.round(100 * (session.firstTry + session.secondTry) / n) : 0,
      bestStreak: session.bestStreak,
      maxLevel: session.maxLevel,
      bySeries: bySeries
    };
  }

  var api = {
    LEVELS: LEVELS, MAX_LEVEL: MAX_LEVEL, LEVEL_UP_EVERY: LEVEL_UP_EVERY, SERIES: SERIES, TYPES: TYPES,
    makeRng: makeRng, shuffle: shuffle, normalize: normalize, levenshtein: levenshtein, checkTyped: checkTyped, matchTyped: matchTyped,
    levelName: levelName, filterPool: filterPool, createSession: createSession, remaining: remaining,
    isOver: isOver, pickQuestion: pickQuestion, present: present, nextQuestion: nextQuestion,
    attemptsAllowed: attemptsAllowed, canType: canType, toTyped: toTyped, acceptFor: acceptFor, points: points, recordAnswer: recordAnswer, summary: summary
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LQEngine = api;
})(typeof window !== "undefined" ? window : this);
