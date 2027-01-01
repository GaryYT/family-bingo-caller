const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getBingoLetter,
  createShuffledDeck,
  createInitialState,
  drawNextFromState,
  undoFromState,
  parseCandidateNumbers,
  verifyCandidateNumbers,
} = require("../app.js");

test("getBingoLetter maps 1-75 boundaries correctly", () => {
  assert.equal(getBingoLetter(1), "B");
  assert.equal(getBingoLetter(15), "B");
  assert.equal(getBingoLetter(16), "I");
  assert.equal(getBingoLetter(30), "I");
  assert.equal(getBingoLetter(31), "N");
  assert.equal(getBingoLetter(45), "N");
  assert.equal(getBingoLetter(46), "G");
  assert.equal(getBingoLetter(60), "G");
  assert.equal(getBingoLetter(61), "O");
  assert.equal(getBingoLetter(75), "O");

  assert.throws(() => getBingoLetter(0), RangeError);
  assert.throws(() => getBingoLetter(76), RangeError);
});

test("createShuffledDeck produces 75 unique numbers 1..75", () => {
  const deck = createShuffledDeck();
  assert.equal(deck.length, 75);
  const set = new Set(deck);
  assert.equal(set.size, 75);
  for (let i = 1; i <= 75; i++) {
    assert.ok(set.has(i), `Missing ${i}`);
  }
});

test("drawNextFromState draws all 75 numbers without duplicates and stops", () => {
  let state = createInitialState();
  const drawn = [];
  for (let i = 0; i < 75; i++) {
    const res = drawNextFromState(state);
    assert.notEqual(res.number, null);
    drawn.push(res.number);
    state = res.state;
  }
  assert.equal(new Set(drawn).size, 75);
  assert.equal(state.deck.length, 0);
  assert.equal(state.history.length, 75);

  const extra = drawNextFromState(state);
  assert.equal(extra.number, null);
});

test("undoFromState restores last drawn number", () => {
  let state = createInitialState();
  const d1 = drawNextFromState(state);
  state = d1.state;
  const d2 = drawNextFromState(state);
  state = d2.state;

  const undone = undoFromState(state);
  assert.equal(undone.removed, d2.number);
  assert.equal(undone.state.history.length, 1);
  assert.equal(undone.state.history[0], d1.number);
  assert.equal(undone.state.deck.length, 74);
});

test("parseCandidateNumbers and verifyCandidateNumbers validate accurately", () => {
  const parsed = parseCandidateNumbers("5, 19 33 5 99 0 75");
  assert.deepEqual(parsed, [5, 19, 33, 75]);

  const history = [5, 19, 33, 48, 62];
  const validCheck = verifyCandidateNumbers([5, 19, 33], history);
  assert.equal(validCheck.allValid, true);
  assert.ok(validCheck.results.every((r) => r.isCalled));

  const invalidCheck = verifyCandidateNumbers([5, 75], history);
  assert.equal(invalidCheck.allValid, false);
  assert.equal(invalidCheck.results[0].isCalled, true);
  assert.equal(invalidCheck.results[1].isCalled, false);
});
