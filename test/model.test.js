const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeState, mergeStates, planSync, toggleStep, statusOf } = require("../model.js");

const T0 = 1795900000000;

function step(id, title, done = false, extra = {}) {
  return Object.assign({ id, title, reward: "", timing: "", memo: "", url: "", done }, extra);
}

function event(id, name, steps, extra = {}) {
  return Object.assign({ id, name, sourceUrl: "", manualStatus: null, steps }, extra);
}

function state(events, extra = {}) {
  return normalizeState(Object.assign({ version: 2, updatedAt: T0, events }, extra));
}

const names = (s) => s.events.map((e) => e.name);
const solLink = () => event("sol", "신한 SOL LINK 계좌개설", [step("sol-1", "SOL LINK 계좌 개설"), step("sol-2", "퀴즈")]);
const keepDream = () => event("kd", "신한 계속드림 시즌2 (급여이체)", [step("kd-1", "급여이체 등록")]);

test("dirty local with newer updatedAt keeps a server-only event and pushes the merge", () => {
  const server = { rev: 9, state: state([solLink(), keepDream()], { updatedAt: T0 }) };
  const local = state([solLink()], { updatedAt: T0 + 60000 });
  local.events[0].steps[1].done = true;

  const plan = planSync(server, local, 7, true, T0 + 70000);

  assert.equal(plan.ifMatch, 9);
  assert.deepEqual(names(plan.push), ["신한 SOL LINK 계좌개설", "신한 계속드림 시즌2 (급여이체)"]);
  assert.equal(plan.push.events[0].steps[1].done, true);
  assert.equal(plan.push.updatedAt, T0 + 70000);
});

test("non-dirty local with a local-only event merges and pushes instead of adopting", () => {
  const server = { rev: 9, state: state([solLink(), keepDream()]) };
  const local = state([solLink(), event("kb", "KB증권 마이데이터", [step("kb-1", "마이데이터 이벤트 참여", true)])]);

  const plan = planSync(server, local, 5, false, T0 + 1);

  assert.equal(plan.ifMatch, 9);
  assert.deepEqual(names(plan.push), ["신한 SOL LINK 계좌개설", "신한 계속드림 시즌2 (급여이체)", "KB증권 마이데이터"]);
});

test("adopts the server when local adds nothing", () => {
  const server = { rev: 9, state: state([solLink(), keepDream()]) };
  const local = state([solLink()], { updatedAt: T0 + 99999 });

  const plan = planSync(server, local, 5, true, T0 + 100000);

  assert.equal(plan.rev, 9);
  assert.equal(plan.adopt, server.state);
});

test("done flags are OR-ed and the newer side wins other step fields", () => {
  const server = state([event("e", "E", [step("s1", "A", true, { memo: "old", updatedAt: T0 }), step("s2", "B")])]);
  const local = state([event("e", "E", [step("s1", "A", false, { memo: "new", updatedAt: T0 + 5 }), step("s2", "B", true)])]);

  const merged = mergeStates(server, local);

  assert.deepEqual(
    merged.events[0].steps.map((s) => [s.title, s.done, s.memo]),
    [["A", true, "new"], ["B", true, ""]]
  );
});

test("steps are unioned by id, then title, and step ids from the server are kept", () => {
  const server = state([event("e", "E", [step("srv-a", "A"), step("srv-only", "S")])]);
  const local = state([event("other-id", "E", [step("loc-a", "A", true), step("loc-only", "L")])]);

  const merged = mergeStates(server, local);

  assert.equal(merged.events.length, 1);
  assert.equal(merged.events[0].id, "e");
  assert.deepEqual(
    merged.events[0].steps.map((s) => [s.id, s.done]),
    [["srv-a", true], ["srv-only", false], ["loc-only", false]]
  );
});

test("merge does not mutate its inputs", () => {
  const server = state([solLink()]);
  const local = state([keepDream()], { tombstones: { "sol-2": T0 } });
  const before = JSON.stringify([server, local]);

  mergeStates(server, local);

  assert.equal(JSON.stringify([server, local]), before);
});

test("a tombstone on one side deletes the event on the other side", () => {
  const server = state([solLink(), keepDream()]);
  const local = state([solLink()], { tombstones: { kd: T0 + 10 } });

  const plan = planSync({ rev: 9, state: server }, local, 8, true, T0 + 20);

  assert.deepEqual(names(plan.push), ["신한 SOL LINK 계좌개설"]);
  assert.deepEqual(plan.push.tombstones, { kd: T0 + 10 });
});

test("a step tombstone deletes the step on the other side and survives the round trip", () => {
  const server = state([solLink()]);
  const local = state([event("sol", "신한 SOL LINK 계좌개설", [step("sol-1", "SOL LINK 계좌 개설")])], {
    tombstones: { "sol-2": T0 + 1 },
  });

  const merged = mergeStates(server, local);

  assert.deepEqual(merged.events[0].steps.map((s) => s.id), ["sol-1"]);
  assert.deepEqual(normalizeState(JSON.parse(JSON.stringify(merged))).tombstones, { "sol-2": T0 + 1 });
});

test("a brand-new item on the other side is kept: absence is not a delete", () => {
  const server = state([solLink()], { tombstones: { kd: T0 } });
  const recreated = event("kd-new", "신한 계속드림 시즌2 (급여이체)", [step("n1", "새 단계")], { updatedAt: T0 + 50 });
  const local = state([solLink(), recreated]);

  const merged = mergeStates(server, local);

  assert.deepEqual(names(merged), ["신한 SOL LINK 계좌개설", "신한 계속드림 시즌2 (급여이체)"]);
  assert.equal(merged.events[1].id, "kd-new");
});

test("state without tombstones loads and merges without inventing deletes", () => {
  const legacy = { version: 2, updatedAt: T0, events: [solLink(), keepDream()] };
  const loaded = normalizeState(legacy);

  assert.deepEqual(loaded.tombstones, {});
  assert.deepEqual(names(mergeStates(loaded, normalizeState({ events: [] }))), names(loaded));
});

test("normalizeState keeps per-item updatedAt and tombstones and drops tombstoned items", () => {
  const raw = {
    updatedAt: T0,
    events: [
      event("a", "A", [step("s1", "x", false, { updatedAt: T0 + 1 }), step("dead-step", "y")], { updatedAt: T0 + 2 }),
      event("dead", "D", []),
    ],
    tombstones: { dead: T0 + 3, "dead-step": T0 + 4, bogus: "nope" },
  };

  const s = normalizeState(raw);

  assert.deepEqual(names(s), ["A"]);
  assert.equal(s.events[0].updatedAt, T0 + 2);
  assert.deepEqual(s.events[0].steps.map((x) => [x.id, x.updatedAt]), [["s1", T0 + 1]]);
  assert.deepEqual(s.tombstones, { dead: T0 + 3, "dead-step": T0 + 4 });
});

test("same rev as last sync pushes local as is, so an untick on this device is kept", () => {
  const server = { rev: 9, state: state([event("e", "E", [step("s1", "A", true)])]) };
  const local = state([event("e", "E", [step("s1", "A", false)])]);

  assert.equal(planSync(server, local, 9, true, T0).push, local);
  assert.deepEqual(planSync(server, local, 9, false, T0), {});
});

test("merge is stable: re-merging the pushed result adopts the server", () => {
  const server = { rev: 9, state: state([solLink(), keepDream()]) };
  const local = state([solLink(), event("kb", "KB", [step("kb-1", "x", true)])], { tombstones: { "sol-2": T0 } });

  const first = planSync(server, local, 3, true, T0 + 1);
  const pushed = { rev: 10, state: normalizeState(JSON.parse(JSON.stringify(first.push))) };
  const second = planSync(pushed, first.push, 3, true, T0 + 2);

  assert.equal(second.adopt, pushed.state);
});

test("event marked done manually keeps manualStatus only while steps disagree", () => {
  const server = state([event("e", "E", [step("s1", "A")], { manualStatus: "done", updatedAt: T0 + 1 })]);
  const local = state([event("e", "E", [step("s1", "A", true)], { updatedAt: T0 })]);

  assert.equal(mergeStates(server, local).events[0].manualStatus, null);
});

test("checking another step keeps a manual done status until every step is done", () => {
  const ev = event("e", "E", [step("a", "A"), step("b", "B")], { manualStatus: "done", updatedAt: 1 });

  toggleStep(ev, "a", true, T0);

  assert.equal(ev.manualStatus, "done");
  assert.equal(statusOf(ev), "done");
  assert.equal(ev.steps[1].done, false);
  assert.equal(ev.steps[0].updatedAt, T0);
  assert.equal(ev.updatedAt, T0);

  toggleStep(ev, "b", true, T0 + 1);

  assert.equal(ev.manualStatus, null);
  assert.equal(statusOf(ev), "done");
});

test("unchecking a step clears manual done and an unknown step id is ignored", () => {
  const ev = event("e", "E", [step("a", "A", true), step("b", "B")], { manualStatus: "done", updatedAt: 1 });

  toggleStep(ev, "missing", true, T0);
  assert.equal(ev.updatedAt, 1);
  assert.equal(ev.manualStatus, "done");

  toggleStep(ev, "a", false, T0);

  assert.equal(ev.manualStatus, null);
  assert.equal(statusOf(ev), "in_progress");
  assert.equal(ev.steps[1].done, false);
});
