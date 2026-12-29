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

  /* Typed answers: forgiving about case, accents, punctuation, "the", and small typos. */
  function checkTyped(input, accept) {
    var x = normalize(input);
    if (!x) return false;
    var xs = x.replace(/ /g, "");
    for (var k = 0; k < accept.length; k++) {
      var y = normalize(accept[k]);
      if (!y) continue;
      var ys = y.replace(/ /g, "");
      if (x === y || xs === ys) return true;
      if (/\d/.test(ys) || /\d/.test(xs)) continue; /* numbers must be exact */
      var allowed = ys.length >= 9 ? 2 : ys.length >= 5 ? 1 : 0;
      if (allowed && levenshtein(xs, ys) <= allowed) return true;
    }
    return false;
  }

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
    var words = stripped.split(/\s+/);
    if (words.length >= 2 && /^[A-Z]/.test(words[0]) && words[0].length >= 3 && !/^(the|of|and)$/i.test(words[0])) out.push(words[0]);
    return out;
  }
  function toTyped(q) {
    var t = {};
    Object.keys(q).forEach(function (k) { t[k] = q[k]; });
    t.origType = q.type; t.type = "type"; t.accept = acceptFor(String(q.options[q.answer]));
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
    makeRng: makeRng, shuffle: shuffle, normalize: normalize, levenshtein: levenshtein, checkTyped: checkTyped,
    levelName: levelName, filterPool: filterPool, createSession: createSession, remaining: remaining,
    isOver: isOver, pickQuestion: pickQuestion, present: present, nextQuestion: nextQuestion,
    attemptsAllowed: attemptsAllowed, canType: canType, toTyped: toTyped, acceptFor: acceptFor, points: points, recordAnswer: recordAnswer, summary: summary
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LQEngine = api;
})(typeof window !== "undefined" ? window : this);
