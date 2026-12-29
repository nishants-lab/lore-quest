const assert = require("assert");
const E = require("../js/engine.js");
let passed = 0;
function test(name, fn) { try { fn(); passed++; } catch (e) { console.error("FAIL", name, "\n ", e.message); process.exitCode = 1; } }

function bank() {
  const qs = [];
  for (const s of ["kotlc", "pjo", "hoo"]) for (let l = 1; l <= 5; l++) for (let i = 0; i < 12; i++) {
    const type = ["mcq", "tf", "type", "whoami", "odd"][i % 5];
    const q = { id: `${s}-${l}-${i}`, series: s, type, level: l, q: "Q?" };
    if (type === "type") q.accept = ["Answer"];
    else if (type === "tf") { q.options = ["True", "False"]; q.answer = i % 2; }
    else { q.options = ["A", "B", "C", "D"]; q.answer = i % 4; }
    qs.push(q);
  }
  return qs;
}
const cfg = (o) => Object.assign({ series: ["kotlc", "pjo", "hoo"], types: "all", mode: "adaptive", level: 3, length: 20, levelDown: false }, o);

test("typed answers forgive case, accents, apostrophes, the, small typos", () => {
  assert(E.checkTyped("mrs oleary", ["Mrs. O'Leary"]));
  assert(E.checkTyped("  ANNABETH chase ", ["Annabeth Chase"]));
  assert(E.checkTyped("anaklusmos", ["Riptide", "Anaklusmos"]));
  assert(E.checkTyped("Sophie Fostr", ["Sophie Foster"]));
  assert(E.checkTyped("The Lightning Thief", ["Lightning Thief"]));
  assert(E.checkTyped("Levesque", ["Lévesque"]));
  assert(E.checkTyped("Hadse", ["Hades"]), "adjacent swap is one typo");
  assert(E.checkTyped("Grayd", ["Grady"]));
  assert(!E.checkTyped("Percy", ["Annabeth"]));
  assert(!E.checkTyped("", ["Annabeth"]));
  assert(!E.checkTyped("Leo", ["Lea"]), "short names need exact match");
  assert(!E.checkTyped("13", ["12"]), "numbers exact");
  assert(!E.checkTyped("Cabin 13", ["Cabin 12"]), "numbers exact inside text");
});

test("pool filter by series and type", () => {
  const p = E.filterPool(bank(), cfg({ series: ["pjo"], types: ["tf", "type"] }));
  assert(p.length > 0 && p.every(q => q.series === "pjo" && (q.type === "tf" || q.type === "type")));
});

test("adaptive: starts at chosen level, goes up after 3 first-try right, caps at Mythic (6)", () => {
  const s = E.createSession(bank(), cfg({ length: 0 }), { rng: E.makeRng(1) });
  assert.equal(s.level, 3);
  for (let i = 0; i < 3; i++) { E.nextQuestion(s); E.recordAnswer(s, { correct: true, tries: 1 }); }
  assert.equal(s.level, 4);
  for (let i = 0; i < 2; i++) { E.nextQuestion(s); E.recordAnswer(s, { correct: true, tries: 1 }); }
  E.nextQuestion(s); E.recordAnswer(s, { correct: true, tries: 2 });   /* second-try answer resets the run */
  assert.equal(s.level, 4); assert.equal(s.levelProgress, 0);
  for (let i = 0; i < 12; i++) { E.nextQuestion(s); E.recordAnswer(s, { correct: true, tries: 1 }); }
  assert.equal(s.level, 6); assert.equal(s.maxLevel, 6);
});

test("adaptive: questions come from the current level when available", () => {
  const s = E.createSession(bank(), cfg({ length: 0 }), { rng: E.makeRng(2) });
  for (let i = 0; i < 3; i++) { const p = E.nextQuestion(s); assert.equal(p.q.level, 3); E.recordAnswer(s, { correct: true, tries: 1 }); }
  const p = E.nextQuestion(s); assert.equal(p.q.level, 4);
});

test("adaptive: nearest level fallback prefers harder", () => {
  const qs = bank().filter(q => q.level !== 3);
  const s = E.createSession(qs, cfg(), { rng: E.makeRng(3) });
  assert.equal(E.nextQuestion(s).q.level, 4);
});

test("level down only when the setting is on", () => {
  const off = E.createSession(bank(), cfg(), { rng: E.makeRng(4) });
  for (let i = 0; i < 4; i++) { E.nextQuestion(off); E.recordAnswer(off, { correct: false, tries: 2 }); }
  assert.equal(off.level, 3);
  const on = E.createSession(bank(), cfg({ levelDown: true }), { rng: E.makeRng(4) });
  E.nextQuestion(on); E.recordAnswer(on, { correct: false, tries: 2 });
  E.nextQuestion(on); const ev = E.recordAnswer(on, { correct: false, tries: 2 });
  assert.equal(on.level, 2); assert(ev.levelDown);
});

test("no repeats within a session; length respected", () => {
  const s = E.createSession(bank(), cfg({ length: 25 }), { rng: E.makeRng(5) });
  const ids = new Set(); let p;
  while ((p = E.nextQuestion(s))) { assert(!ids.has(p.q.id)); ids.add(p.q.id); E.recordAnswer(s, { correct: true, tries: 1 }); }
  assert.equal(ids.size, 25);
});

test("endless mode runs until the pool is empty", () => {
  const small = bank().filter(q => q.series === "pjo" && q.level === 2);
  const s = E.createSession(small, cfg({ length: 0, series: ["pjo"] }), { rng: E.makeRng(6) });
  let n = 0; while (E.nextQuestion(s)) { n++; E.recordAnswer(s, { correct: false, tries: 2 }); }
  assert.equal(n, small.length);
});

test("never-seen questions come first", () => {
  const qs = bank().filter(q => q.series === "hoo" && q.level === 3);
  const seen = {}; qs.slice(0, 10).forEach(q => seen[q.id] = 1);
  const s = E.createSession(qs, cfg({ series: ["hoo"], mode: "fixed", length: 2 }), { rng: E.makeRng(7), seen });
  const a = E.nextQuestion(s); E.recordAnswer(s, { correct: true, tries: 1 });
  const b = E.nextQuestion(s);
  assert(!seen[a.q.id] && !seen[b.q.id]);
});

test("series balance: never 3 of one series in a row when others remain", () => {
  const s = E.createSession(bank(), cfg({ mode: "mixed", length: 0 }), { rng: E.makeRng(8) });
  const order = []; let p;
  while ((p = E.nextQuestion(s)) && order.length < 120) { order.push(p.q.series); E.recordAnswer(s, { correct: true, tries: 1 }); }
  for (let i = 2; i < 100; i++) assert(!(order[i] === order[i - 1] && order[i] === order[i - 2]), "3 in a row at " + i);
});

test("present() shuffles but keeps the right answer; tf order fixed; books in reading order", () => {
  const rng = E.makeRng(9);
  for (let i = 0; i < 50; i++) {
    const q = { id: "x", series: "pjo", type: "mcq", level: 1, q: "?", options: ["w", "x", "y", "z"], answer: 2 };
    const p = E.present(q, rng); assert.equal(p.options[p.correct], "y");
  }
  const tf = E.present({ id: "t", series: "pjo", type: "tf", level: 1, q: "?", options: ["True", "False"], answer: 1 }, rng);
  assert.deepEqual(tf.options, ["True", "False"]); assert.equal(tf.correct, 1);
  const bk = E.present({ id: "b", series: "pjo", type: "book", level: 1, q: "?", options: ["The Last Olympian", "The Lightning Thief", "The Titan's Curse", "The Sea of Monsters"], answer: 0 }, rng);
  assert.deepEqual(bk.options, ["The Lightning Thief", "The Sea of Monsters", "The Titan's Curse", "The Last Olympian"]);
  assert.equal(bk.options[bk.correct], "The Last Olympian");
});

test("attempts: 2 normally, 1 for true/false, 1 when second try is off", () => {
  assert.equal(E.attemptsAllowed({ type: "mcq" }, true), 2);
  assert.equal(E.attemptsAllowed({ type: "tf" }, true), 1);
  assert.equal(E.attemptsAllowed({ type: "type" }, false), 1);
});

test("scoring and summary", () => {
  const s = E.createSession(bank(), cfg({ mode: "fixed", level: 4, length: 3 }), { rng: E.makeRng(10) });
  E.nextQuestion(s); E.recordAnswer(s, { correct: true, tries: 1 });
  E.nextQuestion(s); E.recordAnswer(s, { correct: true, tries: 2 });
  E.nextQuestion(s); E.recordAnswer(s, { correct: false, tries: 2 });
  const sm = E.summary(s);
  assert.equal(sm.score, 40 + 20); assert.equal(sm.firstTry, 1); assert.equal(sm.secondTry, 1); assert.equal(sm.missed, 1); assert.equal(sm.accuracy, 67);
  assert(E.isOver(s));
});

test("one-level mode ends when its level runs out (app passes only that level)", () => {
  const lvl2 = bank().filter(q => q.level === 2);
  const s = E.createSession(lvl2, cfg({ mode: "fixed", level: 2, length: 0 }), { rng: E.makeRng(12) });
  let n = 0, p;
  while ((p = E.nextQuestion(s))) { assert.equal(p.q.level, 2); n++; E.recordAnswer(s, { correct: true, tries: 1 }); }
  assert.equal(n, lvl2.length); assert.equal(s.level, 2, "fixed mode never changes level");
});

test("hard mode turns short-name answers into typed questions and keeps clues/quote", () => {
  const q = { id: "x", series: "kotlc", type: "whoami", level: 6, q: "Who am I?", clues: ["a", "b", "c"], options: ["Fintan", "Lady Gisela", "Ruy", "Umber"], answer: 1 };
  assert(E.canType(q));
  const p = E.present(q, E.makeRng(1), { hard: true });
  assert.equal(p.q.type, "type"); assert.equal(p.q.origType, "whoami"); assert.deepEqual(p.q.clues, ["a", "b", "c"]);
  assert(E.checkTyped("gisela", p.q.accept) && E.checkTyped("Lady Gisela", p.q.accept) && !E.checkTyped("Fintan", p.q.accept));
  assert.equal(q.type, "whoami", "original question untouched");
  assert(!E.canType({ type: "mcq", q: "Which of these is NOT a Vacker?", options: ["A", "B", "C", "D"], answer: 0 }));
  assert(!E.canType({ type: "mcq", q: "What did she say?", options: ["A very long answer that has many words", "B", "C", "D"], answer: 0 }));
  assert(!E.canType({ type: "odd", q: "Odd one out", options: ["A", "B", "C", "D"], answer: 0 }));
  assert.equal(E.present(q, E.makeRng(1), {}).q.type, "whoami", "normal mode unchanged");
});

test("hard mode: one try and double points; Mythic is level 6", () => {
  assert.equal(E.attemptsAllowed({ type: "mcq" }, true, true), 1);
  assert.equal(E.attemptsAllowed({ type: "mcq" }, true, false), 2);
  assert.equal(E.points(6, 1, true), 120); assert.equal(E.points(6, 1, false), 60);
  assert.equal(E.MAX_LEVEL, 6); assert.equal(E.levelName(6), "Mythic");
  const qs = bank().map(q => q.level === 5 ? Object.assign({}, q, { level: 6 }) : q);
  const s = E.createSession(qs, cfg({ level: 5, length: 0, hard: true }), { rng: E.makeRng(3) });
  for (let i = 0; i < 3; i++) { E.nextQuestion(s); E.recordAnswer(s, { correct: true, tries: 1 }); }
  assert.equal(s.level, 6, "climbs to Mythic");
  assert.equal(E.nextQuestion(s).q.level, 6);
});

test("typed answers: word-by-word matching, partial names, numbers, and strict about wrong options", () => {
const yes = [
 ["Gisela", ["Lady Gisela"]], ["lady gisela", ["Lady Gisela"]], ["percy", ["Percy Jackson"]], ["Jackson", ["Percy Jackson"]],
 ["it was ruy", ["Ruy"]], ["Ruy Ignis", ["Ruy"]], ["bubblewrap", ["Bubble Wrap"]], ["bubble-wrap", ["Bubble Wrap"]],
 ["bangs boy", ["Bangsboy"]], ["merry apothecary", ["Your Merry Apothecary"]], ["supergoat", ["Coach Supergoat"]],
 ["dire wolf", ["Dire wolves"]], ["three", ["3"]], ["3", ["Three"]], ["bunker nine", ["Bunker 9"]], ["twenty one", ["21"]],
 ["the golden fleece", ["Golden Fleece"]], ["fleece", ["The Golden Fleece"]], ["Mrs O Leary", ["Mrs. O'Leary"]],
 ["Sophie Fostr", ["Sophie Foster"]], ["Annabth", ["Annabeth Chase"]], ["mallowmelts", ["Mallowmelt"]],
 ["Hall of Illumination", ["The Hall of Illumination"]], ["illumination hall", ["Hall of Illumination"]],
 ["imperial gold torpedos", ["Imperial Gold torpedoes"]], ["orange plastic whistle", ["Safety whistle", "Plastic orange whistle"]],
 ["Mount Olympus", ["Olympus"]], ["olympus", ["Mount Olympus"]], ["Alden", ["Alden Vacker"], ["Fitz Vacker", "Grady Ruewen", "Elwin Heslege"]],
 ["Daedalus laptop", ["Daedalus's laptop"]], ["Mr Forkle", ["Mr. Forkle"]], ["forkel", ["Mr. Forkle"]], ["Kronos", ["Kronos"]],
 ["Cronus", ["Kronos", "Cronus"]], ["Elwin", ["Elwin Heslege"]], ["camp half blood", ["Camp Half-Blood"]], ["half-blood", ["Camp Half-Blood"]],
];
const no = [
 ["Fintan", ["Ruy"]], ["Ruy or Fintan", ["Ruy"]], ["Vacker", ["Alden Vacker"], ["Fitz Vacker", "Biana Vacker", "Della Vacker"]],
 ["camp", ["Camp Half-Blood"]], ["gold", ["Imperial Gold torpedoes"]], ["Fitz Vacker", ["Alden Vacker"], ["Fitz Vacker", "Grady"]],
 ["4", ["3"]], ["Zeus", ["Hera"]], ["mount", ["Mount Olympus"]], ["Percy Jackson", ["Annabeth Chase"]], ["sophie", ["Keefe Sencen"]],
 ["Athena", ["Artemis"]], ["Hades", ["Hermes"]], ["Leo", ["Lee Fletcher"]], ["thirteen", ["30"]],
];
  for (const [i, a, w] of yes) assert(E.checkTyped(i, a, w), "should accept " + i + " for " + a);
  for (const [i, a, w] of no) assert(!E.checkTyped(i, a, w), "should reject " + i + " for " + a);
  assert(E.matchTyped("Annabeht Chaes", ["Annabeth Chase"]).ok || E.matchTyped("Annabeht Chaes", ["Annabeth Chase"]).near);
  assert(E.matchTyped("Vacker", ["Alden Vacker"], ["Fitz Vacker", "Biana Vacker", "Della Vacker"]).vague);
  assert(E.checkTyped("Koios", ["Koios"], ["Krios", "Hyperion"]) && !E.checkTyped("Krios", ["Koios"], ["Krios", "Hyperion"]));
  assert(E.checkTyped("\u0394", ["\u0394", "Delta"]));
});

test("paragraph answers: right if the answer is in it, ask when several options are named, wrong if negated or missing", () => {
const W = ["Gethen", "Umber", "Fintan"];
const t = (s, a, w) => E.matchTyped(s, a, w);
const cases = [
 ["ok", "In Flashback during the desert ambush, Wylie blasts a beam of light and it brings down Ruy's force field so they can get away", ["Ruy"], W],
 ["ok", "It was definitely Ruy Ignis, the one who makes the force fields, Wylie took it down with his light", ["Ruy"], W],
 ["choose", "Wylie brought down Ruy's force field while Fintan and Umber were attacking everyone", ["Ruy"], W],
 ["wrong", "I think it was Fintan's force field because he is the strongest Pyrokinetic around", ["Ruy"], W],
 ["wrong", "It was not Ruy, it was Gethen who made the shield in that scene", ["Ruy"], W],
 ["ok", "Leo pulls an orange plastic safety whistle out of his tool belt before Festus flies off", ["Safety whistle", "Whistle"], null],
 ["ok", "Bob names the little skeleton kitten Small Bob and it rides on his shoulder through Tartarus", ["Small Bob", "Smallbob"], null],
 ["ok", "He thinks Tiberinus looks just like the movie star Gregory Peck from Roman Holiday", ["Gregory Peck", "Peck"], null],
 ["ok", "Percy's mom Sally drives them to Montauk in Gabe's Camaro and they stay three nights at the cabin", ["3", "Three"], null],
 ["wrong", "They stay at the cabin by the beach for a long weekend of four nights", ["3", "Three"], null],
 ["wrong", "Percy talks to the gods on Olympus and then goes home to his mom in New York", ["Gregory Peck", "Peck"], null],
 ["ok", "The Golden Fleece, which they found on Polyphemus's island and brought back to heal Thalia's pine", ["Golden Fleece", "The Fleece"], ["Master Bolt", "Helm of Darkness", "Aegis"]],
 ["ok", "Alden Vacker, who is Fitz and Biana's dad and works as an Emissary", ["Alden Vacker", "Alden"], ["Fitz Vacker", "Grady Ruewen", "Elwin Heslege"]],
 ["ok", "Bubblewrap was still inside the crate, Annabeth found it", ["Bubble Wrap"], null],
];
  for (const [want, s, a, w] of cases) {
    const m = t(s, a, w), got = m.ok ? "ok" : (m.choose ? "choose" : "wrong");
    assert.equal(got, want, s);
  }
  assert.deepEqual(t(cases[2][1], ["Ruy"], W).choose, ["Fintan", "Ruy", "Umber"]);
});

console.log(passed + " engine tests passed" + (process.exitCode ? " (some FAILED)" : ""));
