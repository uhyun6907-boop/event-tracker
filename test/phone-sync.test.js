const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeState, mergeStates, planSync } = require("../model.js");

const T0 = 1795900000000;

const item = (id, groupId, name, extra = {}) => Object.assign({ id, groupId, name, amount: 5000, month: "2026-12", received: false }, extra);
const line = (id, number, items, extra = {}) =>
  Object.assign({ id, number, carrier: "통신사", groups: [{ id: "g1", name: "멤버십" }, { id: "g2", name: "꿀머니", cash: true }], items }, extra);
const phone = (lines, tombstones = {}) => ({ lines, tombstones });
const event = { id: "e1", name: "신한 SOL", manualStatus: null, steps: [{ id: "s1", title: "개설", done: false }] };
const state = (extra = {}) => normalizeState(Object.assign({ version: 2, updatedAt: T0, events: [event], tombstones: {} }, extra));

const shake = () =>
  line("line-2", "010-5000", [item("i1", "g1", "Npay 1/7"), item("i2", "g2", "꿀머니 1회차", { cashed: false })], { updatedAt: T0 });

test("normalizeState keeps phone and unknown top-level keys", () => {
  const s = state({ phone: phone([shake()]), future: { a: 1 } });
  assert.equal(s.phone.lines[0].items.length, 2);
  assert.deepEqual(s.future, { a: 1 });
  assert.equal("phone" in state(), false);
  assert.equal(state({ phone: { lines: [{ id: "x" }] } }), null);
});

test("old-shaped local without phone merged with a server that has phone keeps phone", () => {
  const server = { rev: 12, state: state({ phone: phone([shake()]), future: 1 }) };
  const local = state();
  local.events[0].steps[0].done = true;
  local.events[0].updatedAt = T0 + 5;

  const merged = mergeStates(server.state, local);
  assert.deepEqual(merged.phone, server.state.phone);
  assert.equal(merged.future, 1);

  const plan = planSync(server, local, 11, true, T0 + 10);
  assert.equal(plan.ifMatch, 12);
  assert.deepEqual(plan.push.phone, server.state.phone);
  assert.equal(plan.push.events[0].steps[0].done, true);
});

test("same rev: a phone-less local (stripped by an old client) never pushes without the server's phone", () => {
  const server = { rev: 12, state: state({ phone: phone([shake()]), future: 1 }) };
  const local = state();
  local.events[0].steps[0].done = true;

  const dirty = planSync(server, local, 12, true, T0 + 10);
  assert.equal(dirty.ifMatch, 12);
  assert.deepEqual(dirty.push.phone, server.state.phone);
  assert.equal(dirty.push.future, 1);
  assert.equal(dirty.push.events[0].steps[0].done, true);

  const clean = planSync(server, state(), 12, false, T0 + 10);
  assert.equal(clean.adopt, server.state);
});

test("same rev: a local phone that never saw a server line merges it instead of overwriting", () => {
  const mine = line("line-9", "010-9999", [item("n1", "g1", "새 쿠폰")], { updatedAt: T0 + 1 });
  const server = { rev: 12, state: state({ phone: phone([shake()]) }) };
  const plan = planSync(server, state({ phone: phone([mine]) }), 12, true, T0 + 10);
  assert.deepEqual(plan.push.phone.lines.map((l) => l.id), ["line-2", "line-9"]);
});

test("same rev: a phone-only change (untick) is pushed as is", () => {
  const ticked = shake();
  ticked.items[0].received = true;
  const server = { rev: 12, state: state({ phone: phone([ticked]) }) };
  const local = state({ phone: phone([shake()]) });
  const plan = planSync(server, local, 12, true, T0 + 10);
  assert.equal(plan.push, local);
  assert.equal(plan.push.phone.lines[0].items[0].received, false);
});

test("different rev: a phone-only local change is merged and pushed", () => {
  const server = { rev: 12, state: state({ phone: phone([shake()]) }) };
  const local = state({ phone: phone([shake()]) });
  local.phone.lines[0].items[1].received = true;
  const plan = planSync(server, local, 10, true, T0 + 10);
  assert.equal(plan.ifMatch, 12);
  assert.equal(plan.push.phone.lines[0].items[1].received, true);
});

test("phone received and cashed are OR-ed; the newer line wins other fields", () => {
  const a = shake();
  a.items[0].received = true;
  a.memo = "old";
  const b = shake();
  b.items[1] = Object.assign({}, b.items[1], { received: true, cashed: true, amount: 12000 });
  b.memo = "new";
  b.updatedAt = T0 + 5;

  const merged = mergeStates(state({ phone: phone([a]) }), state({ phone: phone([b]) })).phone.lines[0];
  assert.equal(merged.memo, "new");
  assert.deepEqual(
    merged.items.map((it) => [it.id, it.received, it.cashed, it.amount]),
    [["i1", true, undefined, 5000], ["i2", true, true, 12000]]
  );
});

test("items from another seed with different ids are matched by group and name, not duplicated", () => {
  const backup = line("line-2", "010-5000", [item("zz", "g1", "Npay 1/7", { received: true })], { updatedAt: T0 + 9 });
  const merged = mergeStates(state({ phone: phone([shake()]) }), state({ phone: phone([backup]) })).phone.lines[0];
  assert.deepEqual(merged.items.map((it) => [it.name, it.received]), [["Npay 1/7", true], ["꿀머니 1회차", false]]);
});

test("a tombstoned phone line stays deleted through merge and the round trip", () => {
  const server = state({ phone: phone([shake()]) });
  const local = state({ phone: phone([], { "line-2": T0 + 1 }) });

  const merged = mergeStates(server, local);
  assert.deepEqual(merged.phone.lines, []);
  assert.deepEqual(merged.phone.tombstones, { "line-2": T0 + 1 });

  const again = mergeStates(normalizeState(JSON.parse(JSON.stringify(merged))), state({ phone: phone([shake()]) }));
  assert.deepEqual(again.phone.lines, []);

  const plan = planSync({ rev: 3, state: server }, local, 2, true, T0 + 10);
  assert.deepEqual(plan.push.phone.lines, []);
});

test("a tombstoned group removes its items; a tombstoned item stays deleted", () => {
  const local = state({ phone: phone([shake()], { "line-2/g2": T0, "line-2/i1": T0 }) });
  assert.deepEqual(local.phone.lines[0].groups.map((g) => g.id), ["g1"]);
  assert.deepEqual(local.phone.lines[0].items, []);
  const merged = mergeStates(state({ phone: phone([shake()]) }), local);
  assert.deepEqual(merged.phone.lines[0].items, []);
});

test("merge is stable with phone: re-merging the pushed result adopts the server", () => {
  const server = { rev: 4, state: state({ phone: phone([shake()]) }) };
  const local = state({ phone: phone([line("line-9", "010-9999", [], { updatedAt: T0 })]) });
  const first = planSync(server, local, 3, true, T0 + 10);
  const pushed = { rev: 5, state: normalizeState(JSON.parse(JSON.stringify(first.push))) };
  const second = planSync(pushed, first.push, 3, false, T0 + 20);
  assert.equal(second.adopt, pushed.state);
});
