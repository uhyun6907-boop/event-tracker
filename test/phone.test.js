const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { normalizeState, mergeStates } = require("../model.js");
const Defaults = require("../phone-defaults.js");
const P = require("../phone.js");

const fixture = require("./fixtures/phone-lines-from-app-v5.json");
const SYNC_COPY = path.join(__dirname, "../../event-tracker-sync/phone-lines-from-app-v5.json");
const OLD_CAUTION = "번호이동은 2027년 7월 1일 이후 (6번째 꿀머니 확인 뒤)";
const clone = (x) => JSON.parse(JSON.stringify(x));

test("in-app default source is the phone app's v5 JSON, field for field", () => {
  assert.deepEqual(Defaults.source, fixture);
  if (fs.existsSync(SYNC_COPY)) assert.deepEqual(Defaults.source, JSON.parse(fs.readFileSync(SYNC_COPY, "utf8")));
});

test("default lines equal the JSON except the documented caution replacement and extras", () => {
  const lines = P.defaultLines();
  const expected = clone(fixture.lines);
  const [won, shake] = expected;
  won.cautions[won.cautions.indexOf(OLD_CAUTION)] = Defaults.corrections[0].with;
  won.cautions.push(
    "이벤트 페이지 대상 요금제 9종에 우리WON LTE 500MB/50분이 없음. 1월 말 꿀머니가 실제로 들어오는지 확인.",
    "Npay 웰컴: 이벤트 페이지상 2027.03.18까지"
  );
  shake.cautions.push("번호이동 시기에 따라 Npay 7회차를 못 받을 수 있음. 일단 합계에 포함.");
  assert.deepEqual(lines, expected);
  assert.equal(Defaults.corrections.every((c) => c.reason), true);

  assert.equal(lines[0].cautions.includes(OLD_CAUTION), false);
  assert.equal("openDate" in lines[0], false);
  assert.equal(lines[0].groups.find((g) => g.id === "g-honey").uncertain, false);
  assert.equal(lines[1].items.find((i) => i.name === "Npay 5,000P 7/7").groupId, "g-shake-npay");
  assert.equal(lines[1].groups.find((g) => g.id === "g-shake-npay").excluded, false);
  assert.match(lines[1].groups.find((g) => g.id === "g-shake-npay").desc, /\(평생\)/);
  assert.deepEqual(P.applyCorrections(clone(lines)), lines);
});

test("7개월째 is the same day 7 calendar months later, clamped to month end", () => {
  assert.equal(P.addMonthsToDate("2026-11-21", 7), "2027-06-21");
  assert.equal(P.addMonthsToDate("2026-07-31", 7), "2027-02-28");
  assert.equal(P.addMonthsToDate("2027-07-31", 7), "2028-02-29");
  assert.equal(P.addMonthsToDate("2026-05-31", 1), "2026-06-30");
  assert.equal(P.addMonthsToDate("2026-12-15", 7), "2027-07-15");
});

test("months elapsed counts whole months and agrees with the 7개월째 date", () => {
  assert.equal(P.monthsElapsed("2026-11-21", "2026-11-30"), 0);
  assert.equal(P.monthsElapsed("2026-11-21", "2026-12-21"), 1);
  assert.equal(P.monthsElapsed("2026-11-21", "2027-06-20"), 6);
  assert.equal(P.monthsElapsed("2026-11-21", "2027-06-21"), 7);
  assert.equal(P.monthsElapsed("2026-07-31", "2027-02-27"), 6);
  assert.equal(P.monthsElapsed("2026-07-31", "2027-02-28"), 7);
  assert.equal(P.monthsElapsed("2026-11-21", "2026-11-20"), -1);
});

test("port window: shake shows 2027-06-21, 우리WON has no day so no date", () => {
  const [won, shake] = P.defaultLines();
  assert.deepEqual(P.portWindow(shake, "2026-11-30"), {
    openDate: "2026-11-21", openMonth: "2026-11", months: 0, days: 9, deadline: "2027-06-21", daysLeft: 203,
  });
  assert.deepEqual(P.portWindow(won, "2026-11-30"), { openDate: "", openMonth: "2026-11", deadline: null });
});

test("today is taken in Asia/Seoul", () => {
  assert.equal(P.seoulToday(new Date("2026-11-30T14:59:00Z")), "2026-11-30");
  assert.equal(P.seoulToday(new Date("2026-11-30T15:00:00Z")), "2026-12-01");
});

test("monthly board combines events and phone, skips excluded groups, keeps 불확실 apart", () => {
  const lines = P.defaultLines();
  lines[0].items.find((i) => i.name === "멤버십 쿠폰 1/8").received = true;
  const events = normalizeState({
    events: [{ name: "신한 SOL", steps: [{ title: "1만원 혜택 수령", reward: "1만 원", timing: "12/10 지급", done: true }, { title: "적금", reward: "주식 1주" }] }],
  }).events;

  const rows = P.monthlyBoard(events, lines, "2026-12-05");
  const table = Object.fromEntries(rows.map((r) => [r.month, [r.received, r.expected, r.uncertain]]));
  assert.deepEqual(table, {
    "2026-11": [5000, 5000, 0],
    "2026-12": [10000, 20000, 0],
    "2027-01": [0, 20000, 0],
    "2027-02": [0, 20000, 0],
    "2027-03": [0, 70000, 10000],
    "2027-04": [0, 20000, 0],
    "2027-05": [0, 20000, 0],
    "2027-06": [0, 20000, 0],
  });
  assert.deepEqual(rows.filter((r) => r.current).map((r) => r.month), ["2026-12"]);
  assert.deepEqual(rows[1].sources, [
    { kind: "event", name: "신한 SOL", received: 10000, expected: 10000, uncertain: 0 },
    { kind: "phone", name: "우리WON모바일", received: 0, expected: 5000, uncertain: 0 },
    { kind: "phone", name: "쉐이크모바일 (KT망)", received: 0, expected: 5000, uncertain: 0 },
  ]);
  assert.equal(rows.reduce((s, r) => s + r.expected, 0) - 10000, P.totals(lines[0]).confirmed + P.totals(lines[1]).confirmed);

  lines[1].groups.find((g) => g.id === "g-shake-open-2").excluded = false;
  assert.deepEqual(P.monthlyBoard([], lines, "2026-12-05").find((r) => r.month === "2027-06").uncertain, 10000);
});

test("monthly board puts 월 미정 last and omits months that are 0/0", () => {
  const line = { id: "l", carrier: "C", groups: [{ id: "g" }], items: [
    { id: "a", groupId: "g", name: "a", amount: 1000, month: "", received: false },
    { id: "b", groupId: "g", name: "b", amount: 0, month: "2027-01", received: false },
    { id: "c", groupId: "g", name: "c", amount: 2000, month: "2026-12", received: false },
  ] };
  assert.deepEqual(P.monthlyBoard([], [line], "2026-11-30").map((r) => r.month), ["2026-12", null]);
});

function userBackup() {
  const s = clone(fixture);
  s.lines.forEach((l) => l.items.forEach((it, i) => (it.id = "phone-" + l.id + "-" + i)));
  s.lines[0].items[0].received = true;
  s.lines[0].items.find((i) => i.name === "꿀머니 1회차").received = true;
  s.lines[0].memo = "내가 쓴 메모";
  return JSON.stringify(s);
}

test("a phone backup imported over the defaults: backup wins checks and edits, nothing is duplicated", () => {
  const NOW = 1796000000000;
  const defaults = P.importLines({ lines: [], tombstones: {} }, P.defaultLines(), NOW - 1000).phone;
  defaults.lines[0].items[1].received = true;

  const backup = P.parseBackup(userBackup());
  assert.equal(backup.from, 5);
  const { phone, added, updated } = P.importLines(defaults, backup.lines, NOW);
  assert.deepEqual([added, updated], [0, 2]);

  const [won, shake] = phone.lines;
  assert.equal(won.items.length, fixture.lines[0].items.length);
  assert.equal(shake.items.length, fixture.lines[1].items.length);
  assert.deepEqual(won.items.map((i) => i.id), defaults.lines[0].items.map((i) => i.id));
  assert.equal(won.items[0].received, true);
  assert.equal(won.items[1].received, false);
  assert.equal(won.memo, "내가 쓴 메모");
  assert.equal(won.updatedAt, NOW);
  assert.deepEqual(won.cautions, P.defaultLines()[0].cautions);
  assert.equal(normalizeState({ events: [], phone }).phone.lines.length, 2);
});

test("a phone backup imported into an empty tab gets corrections; a deleted line comes back under a new id", () => {
  const fresh = P.importLines({ lines: [], tombstones: {} }, P.parseBackup(userBackup()).lines, 5).phone;
  assert.equal(fresh.lines[0].cautions.includes(OLD_CAUTION), false);
  assert.deepEqual(fresh.lines.map((l) => l.id), ["line-1", "line-2-shake"]);

  const back = P.importLines({ lines: [], tombstones: { "line-1": 3 } }, P.defaultLines(), 9).phone;
  assert.notEqual(back.lines[0].id, "line-1");
  const merged = mergeStates(normalizeState({ events: [], phone: back }), normalizeState({ events: [], phone: { lines: [], tombstones: { "line-1": 3 } } }));
  assert.equal(merged.phone.lines.length, 2);
});

test("parseBackup rejects files that are not phone backups", () => {
  assert.throws(() => P.parseBackup(JSON.stringify({ events: [] })));
  assert.throws(() => P.parseBackup(JSON.stringify({ lines: [{ id: "x" }] })));
  assert.throws(() => P.parseBackup("not json"));
});
