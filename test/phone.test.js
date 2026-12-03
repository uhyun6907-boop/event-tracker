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
const OLD_MEMBERSHIP_DESC = "매월 1일 홈페이지 > 혜택 > 멤버십에서 받아 Npay로 등록 (2027년 7월 번호이동 예정 → 8회)";
const NEW_MEMBERSHIP_DESC = "매월 1일 홈페이지 > 혜택 > 멤버십에서 받아 Npay로 등록 (2027년 6월 말 마지막 꿀머니 확인 뒤 번호이동 예정 → 8회)";
const membership = (line) => line.groups.find((g) => g.id === "g-membership");
const clone = (x) => JSON.parse(JSON.stringify(x));

test("in-app default source is the phone app's v5 JSON, field for field", () => {
  assert.deepEqual(Defaults.source, fixture);
  const withoutNumbers = (s) => Object.assign({}, s, { lines: s.lines.map(({ number, ...line }) => line) });
  if (fs.existsSync(SYNC_COPY)) assert.deepEqual(withoutNumbers(Defaults.source), withoutNumbers(JSON.parse(fs.readFileSync(SYNC_COPY, "utf8"))));
});

test("default lines equal the JSON except the documented deltas", () => {
  const lines = P.defaultLines();
  const expected = clone(fixture.lines);
  const [won, shake] = expected;

  won.openDate = "2026-11-12";
  won.cautions[won.cautions.indexOf(OLD_CAUTION)] = "번호이동 계획: 2027년 6월 말 마지막(6번째) 꿀머니 입금 확인 뒤";
  won.cautions.push(
    "가입월 포함 2개월 할인 후, 동일명의 추가회선이 없으면 3개월차부터 월 2,100원",
    "꿀머니 6회 2027.01~06 월말, 지급일에 회선 유지 필요",
    "이벤트 페이지 대상 요금제 9종에 우리WON LTE 500MB/50분이 없음. 1월 말 꿀머니가 실제로 들어오는지 확인.",
    "Npay 웰컴: 이벤트 페이지상 2027.03.18까지"
  );
  assert.equal(membership(won).desc, OLD_MEMBERSHIP_DESC);
  membership(won).desc = NEW_MEMBERSHIP_DESC;
  shake.cliffMonths = 7;
  shake.cautions.push("번호이동 시기에 따라 Npay 7회차를 못 받을 수 있음. 일단 합계에 포함.");

  assert.deepEqual(lines, expected);
  assert.equal(Defaults.corrections.every((c) => c.reason), true);
  assert.deepEqual(P.applyCorrections(clone(lines)), lines);

  assert.equal(lines[0].openMonth, "2026-11");
  assert.equal("cliffMonths" in lines[0], false);
  assert.equal(lines[0].cautions.some((c) => /7개월/.test(c)), false);
  assert.match(membership(lines[0]).desc, /\(2027년 6월 말 마지막 꿀머니 확인 뒤 번호이동 예정 → 8회\)$/);
  assert.deepEqual(lines[0].items.filter((i) => i.groupId === "g-membership").map((i) => [i.month, i.amount]),
    ["2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"].map((m) => [m, 5000]));
  assert.equal(lines[0].fee, 2100);
  assert.deepEqual(lines.map((l) => l.groups.map((g) => [g.id, l.items.filter((i) => i.groupId === g.id).length])), [
    [["g-membership", 8], ["g-npay", 1], ["g-honey", 6]],
    [["g-shake-npay", 7], ["g-shake-open", 1], ["g-shake-open-2", 1]],
  ]);
  assert.equal(lines[0].groups.find((g) => g.id === "g-honey").uncertain, false);
  assert.equal(lines[1].items.find((i) => i.name === "Npay 5,000P 7/7").groupId, "g-shake-npay");
  assert.equal(lines[1].groups.find((g) => g.id === "g-shake-npay").excluded, false);
  assert.match(lines[1].groups.find((g) => g.id === "g-shake-npay").desc, /\(평생\)/);
});

test("fill corrections never overwrite a value the user entered", () => {
  const lines = clone(fixture.lines);
  lines[0].openDate = "2026-11-13";
  lines[1].cliffMonths = 0;
  P.applyCorrections(lines);
  assert.equal(lines[0].openDate, "2026-11-13");
  assert.equal(lines[1].cliffMonths, 0);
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

test("port window: only a line with cliffMonths gets a 번호이동 deadline", () => {
  const [won, shake] = P.defaultLines();
  assert.deepEqual(P.portWindow(shake, "2026-11-30"), {
    openDate: "2026-11-21", openMonth: "2026-11", months: 0, day: 10, cliffMonths: 7, deadline: "2027-06-21", daysLeft: 203,
  });
  assert.deepEqual(P.portWindow(won, "2026-11-30"), {
    openDate: "2026-11-12", openMonth: "2026-11", months: 0, day: 19, cliffMonths: 0, deadline: null, daysLeft: null,
  });
  assert.equal(P.portWindow(won, "2027-06-12").months, 7);
  assert.deepEqual(P.portWindow({ openMonth: "2026-11", cliffMonths: 7 }, "2026-11-30"), { openDate: "", openMonth: "2026-11", cliffMonths: 7, deadline: null });
  const oldBackupLine = clone(fixture.lines[1]);
  assert.equal(P.portWindow(oldBackupLine, "2026-11-30").deadline, null);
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
  assert.deepEqual(rows[1].sources.map(({ entries, ...s }) => s), [
    { kind: "event", name: "신한 SOL", received: 10000, expected: 10000, uncertain: 0 },
    { kind: "phone", name: "우리WON모바일", received: 0, expected: 5000, uncertain: 0 },
    { kind: "phone", name: "쉐이크모바일 (KT망)", received: 0, expected: 5000, uncertain: 0 },
  ]);
  const [sol, won] = rows[1].sources;
  assert.deepEqual(sol.entries, [
    { eventId: events[0].id, stepId: events[0].steps[0].id, title: "1만원 혜택 수령", received: 10000, expected: 10000, uncertain: 0 },
  ]);
  const wonItem = lines[0].items.find((i) => i.month === "2026-12");
  assert.deepEqual(won.entries, [
    { lineId: lines[0].id, groupId: wonItem.groupId, itemId: wonItem.id, title: wonItem.name, received: 0, expected: 5000, uncertain: 0 },
  ]);
  rows.forEach((r) =>
    r.sources.forEach((s) =>
      ["received", "expected", "uncertain"].forEach((k) => assert.equal(s.entries.reduce((n, e) => n + e[k], 0), s[k], `${r.month} ${s.name} ${k}`))
    )
  );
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

  const edited = clone(defaults);
  edited.lines[0].openDate = "2026-11-13";
  assert.equal(P.importLines(edited, P.parseBackup(userBackup()).lines, NOW).phone.lines[0].openDate, "2026-11-13");
  assert.equal(normalizeState({ events: [], phone }).phone.lines.length, 2);
});

test("a phone backup imported into an empty tab gets corrections; a deleted line comes back under a new id", () => {
  const fresh = P.importLines({ lines: [], tombstones: {} }, P.parseBackup(userBackup()).lines, 5).phone;
  assert.equal(fresh.lines[0].cautions.includes(OLD_CAUTION), false);
  assert.deepEqual(fresh.lines.map((l) => [l.openDate, l.cliffMonths]), [["2026-11-12", undefined], ["2026-11-21", 7]]);
  assert.deepEqual(fresh.lines.map((l) => l.id), ["line-1", "line-2-shake"]);

  const back = P.importLines({ lines: [], tombstones: { "line-1": 3 } }, P.defaultLines(), 9).phone;
  assert.notEqual(back.lines[0].id, "line-1");
  const merged = mergeStates(normalizeState({ events: [], phone: back }), normalizeState({ events: [], phone: { lines: [], tombstones: { "line-1": 3 } } }));
  assert.equal(merged.phone.lines.length, 2);
});

test("importing a backup with the old membership desc corrects only that desc; a custom desc is kept", () => {
  const s = JSON.parse(userBackup());
  s.lines[0].items.find((i) => i.name === "멤버십 쿠폰 2/8").received = true;
  s.lines[0].items.find((i) => i.name === "꿀머니 1회차").cashed = true;
  const checks = (line) => line.items.map((i) => [i.name, i.received, i.cashed]);
  const backupChecks = checks(s.lines[0]);
  const backupGroup = clone(membership(s.lines[0]));

  const onDefaults = P.importLines({ lines: [], tombstones: {} }, P.defaultLines(), 1).phone;
  for (const base of [{ lines: [], tombstones: {} }, onDefaults]) {
    const won = P.importLines(base, P.parseBackup(JSON.stringify(s)).lines, 2).phone.lines[0];
    assert.equal(membership(won).desc, NEW_MEMBERSHIP_DESC);
    assert.deepEqual(membership(won), Object.assign({}, backupGroup, { desc: NEW_MEMBERSHIP_DESC }));
    assert.deepEqual(checks(won), backupChecks);
  }

  const v6 = clone(s);
  v6.version = 6;
  const deviceWithOld = { lines: [Object.assign(clone(s.lines[0]), { updatedAt: 1 })], tombstones: {} };
  assert.equal(membership(P.importLines(deviceWithOld, P.parseBackup(JSON.stringify(v6)).lines, 2).phone.lines[0]).desc, NEW_MEMBERSHIP_DESC);

  const custom = clone(s);
  membership(custom.lines[0]).desc = "내가 고친 설명";
  const kept = P.importLines(onDefaults, P.parseBackup(JSON.stringify(custom)).lines, 3).phone.lines[0];
  assert.equal(membership(kept).desc, "내가 고친 설명");
  assert.deepEqual(checks(kept), backupChecks);
});

test("parseBackup rejects files that are not phone backups", () => {
  assert.throws(() => P.parseBackup(JSON.stringify({ events: [] })));
  assert.throws(() => P.parseBackup(JSON.stringify({ lines: [{ id: "x" }] })));
  assert.throws(() => P.parseBackup("not json"));
});

test("a device's stored lines keep their numbers and checks on load, sync and backup re-import; defaults are placeholders", () => {
  const stored = clone(fixture.lines).map((line, i) =>
    Object.assign(line, { number: `010-9999-000${i + 1}`, memo: `내 메모 ${i + 1}`, openDate: `2026-11-0${i + 1}`, updatedAt: 1000 })
  );
  stored[0].items[0].received = true;
  stored[0].items[0].cashed = true;
  stored[1].items[1].received = true;
  const expected = clone(stored);
  const saved = JSON.stringify({ events: [], tombstones: {}, phone: { lines: stored, tombstones: {} } });

  const loaded = normalizeState(JSON.parse(saved));
  const synced = mergeStates(loaded, normalizeState(JSON.parse(saved)));
  const corrected = P.applyCorrections(clone(loaded.phone.lines));
  const reimported = P.parseBackup(JSON.stringify({ version: P.VERSION, lines: loaded.phone.lines })).lines;
  const migratedFromV5 = P.parseBackup(JSON.stringify({ version: 5, lines: clone(stored) })).lines;

  for (const lines of [loaded.phone.lines, synced.phone.lines, corrected, reimported, migratedFromV5]) {
    assert.deepEqual(lines.map((l) => [l.id, l.number, l.memo, l.openDate]), expected.map((l) => [l.id, l.number, l.memo, l.openDate]));
    assert.deepEqual(lines.map((l) => l.items.map((it) => [it.id, it.received, it.cashed])), expected.map((l) => l.items.map((it) => [it.id, it.received, it.cashed])));
  }
  assert.deepEqual(P.defaultLines().map((l) => [l.id, l.number]), [["line-1", "010-0000-0001"], ["line-2-shake", "010-0000-0002"]]);
});

const costsOf = (rows, lineId) => rows.flatMap((r) => r.costs.filter((c) => c.lineId === lineId).map((c) => [r.month, c.fee]));

test("monthly board bills each line's fee over the same months as the phone tab's 총요금", () => {
  const lines = P.defaultLines();
  const rows = P.monthlyBoard([], lines, "2026-12-05");
  const [won, shake] = lines;
  const months = ["2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"];
  assert.deepEqual(costsOf(rows, won.id), months.map((m) => [m, 2100]));
  assert.deepEqual(costsOf(rows, shake.id), months.map((m) => [m, 0]));
  lines.forEach((line) => assert.equal(costsOf(rows, line.id).reduce((s, [, fee]) => s + fee, 0), P.totals(line).planCost));
  assert.equal(P.totals(won).planCost, 16800);
  assert.deepEqual(rows[0].costs, [
    { lineId: won.id, name: "우리WON모바일", plan: won.plan, fee: 2100 },
    { lineId: shake.id, name: "쉐이크모바일 (KT망)", plan: shake.plan, fee: 0 },
  ]);
  rows.forEach((r) => {
    assert.equal(r.cost, r.costs.reduce((s, c) => s + c.fee, 0), r.month);
    assert.equal(r.net, r.expected - r.cost, r.month);
  });
  const march = rows.find((r) => r.month === "2027-03");
  assert.deepEqual([march.expected, march.uncertain, march.cost, march.net], [70000, 10000, 2100, 67900]);
});

test("monthly board adds a third line's fee only in its own billed months", () => {
  const third = { id: "l3", carrier: "셋째", plan: "1천원 요금제", fee: 1000, openMonth: "2026-12", groups: [{ id: "g" }, { id: "x", excluded: true }],
    items: [
      { id: "a", groupId: "g", name: "a", amount: 3000, month: "2027-04", received: false },
      { id: "b", groupId: "x", name: "b", amount: 9000, month: "2027-08", received: false },
    ] };
  const lines = [...P.defaultLines(), third];
  const rows = P.monthlyBoard([], lines, "2026-12-05");
  const byMonth = Object.fromEntries(rows.map((r) => [r.month, r]));
  assert.equal(byMonth["2026-12"].cost, 3100);
  assert.equal(byMonth["2026-11"].cost, 2100);
  assert.equal(byMonth["2027-04"].cost, 3100);
  assert.deepEqual(byMonth["2027-05"].costs.map((c) => c.lineId), ["line-1", "line-2-shake"]);
  assert.equal(byMonth["2027-05"].cost, 2100);
  assert.equal(rows.some((r) => r.month === "2027-08"), false);
  const sumCosts = rows.reduce((s, r) => s + r.cost, 0);
  assert.equal(sumCosts, lines.reduce((s, l) => s + P.totals(l).planCost, 0));
  assert.equal(P.totals(third).planCost, 5000);
});

test("money and cliff parsers reject bad numbers and keep empty as none", () => {
  assert.equal(P.parseMoney(""), 0);
  assert.equal(P.parseMoney("2,100"), 2100);
  assert.equal(P.parseMoney("0"), 0);
  assert.equal(P.parseMoney("-1"), null);
  assert.equal(P.parseMoney("abc"), null);
  assert.equal(P.parseCliffMonths(""), 0);
  assert.equal(P.parseCliffMonths("7"), 7);
  assert.equal(P.parseCliffMonths("0"), null);
  assert.equal(P.parseCliffMonths("7.5"), null);
  assert.equal(P.parseCliffMonths("61"), null);
  assert.equal(P.lineDateError("2026-11-21", "2026-11", "2027-06-20"), "");
  assert.equal(P.lineDateError("2026-11-21", "", "2026-11-20") !== "", true);
  assert.equal(P.lineDateError("11-21", "", ""), "개통일 형식이 올바르지 않아요");
});

test("schedule window keeps the current month visible on a long plan", () => {
  const rows = Array.from({ length: 30 }, (_, i) => {
    const month = P.addMonths("2026-01", i);
    return { month, got: month < "2026-04" ? 0 : 100, total: 100 };
  });
  const early = P.scheduleWindow(rows, "2026-02", 9);
  assert.equal(early.start, 0);
  assert.equal(early.rows[0].month, "2026-01");
  assert.ok(early.rows.some((r) => r.month === "2026-02"));

  const later = P.scheduleWindow(rows, "2028-06", 9);
  assert.equal(later.rows.length, 9);
  assert.ok(later.rows.some((r) => r.month === "2028-06"));
  assert.ok(later.start > 0);

  const short = P.scheduleWindow(rows.slice(0, 8), "2026-05", 9);
  assert.equal(short.start, 0);
  assert.equal(short.rows.length, 8);
});

test("monthly board keeps a month with only a positive fee, drops one with only 0원 fees, and keeps costs off 월 미정", () => {
  const line = (id, fee) => ({ id, carrier: id, fee, openMonth: "2026-11", groups: [{ id: "g" }], items: [
    { id: id + "a", groupId: "g", name: "a", amount: 1000, month: "", received: false },
    { id: id + "b", groupId: "g", name: "b", amount: 2000, month: "2027-01", received: false },
  ] });
  assert.deepEqual(P.monthlyBoard([], [line("free", 0)], "2026-11-30").map((r) => r.month), ["2027-01", null]);
  const rows = P.monthlyBoard([], [line("paid", 500)], "2026-11-30");
  assert.deepEqual(rows.map((r) => [r.month, r.expected, r.cost, r.net]), [
    ["2026-11", 0, 500, -500],
    ["2026-12", 0, 500, -500],
    ["2027-01", 2000, 500, 1500],
    [null, 1000, 0, 1000],
  ]);
  assert.deepEqual(rows[3].costs, []);
});
