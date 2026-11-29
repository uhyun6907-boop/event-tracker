const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeState, parseWon, monthlyRewards } = require("../model.js");
const serverEvents = require("./fixtures/server-after-monthly-edit.json");

const TODAY = { year: 2026, month: 11 };

function state(events) {
  return normalizeState({
    events: events.map(({ name, steps }) => ({
      name,
      steps: steps.map(([title, reward, timing, done]) => ({ title, reward, timing, done })),
    })),
  });
}

const label = (m) => (m.year == null ? "월 미정" : `${m.year}-${String(m.month).padStart(2, "0")}`);
const table = (events) => Object.fromEntries(monthlyRewards(state(events).events, TODAY).map((m) => [label(m), [m.received, m.expected]]));
const monthOf = (events, title) => {
  const onlyTitle = events.map(({ name, steps }) => ({ name, steps: steps.map(([t, reward, ...rest]) => [t, t === title ? reward : "", ...rest]) }));
  return monthlyRewards(state(onlyTitle).events, TODAY).map(label);
};

test("parseWon accepts only a bare amount", () => {
  assert.equal(parseWon("5천 원"), 5000);
  assert.equal(parseWon("1만 원"), 10000);
  assert.equal(parseWon("2만 원"), 20000);
  for (const text of ["5천 원 상품권", "5천 원 쿠폰", "1만 원 쿠폰", "9천~1.2만 원 + 최대 11만 원", "3천 원~1천만 원", "주식 1주", "최대 1,000P (50P×20일)", ""]) {
    assert.equal(parseWon(text), null, text);
  }
});

test("month is the payout date, deadlines are skipped, and an event's dates run forward across the new year", () => {
  const events = [
    { name: "A", steps: [["계좌 개설", "1만 원", "다음달 10일 지급 (12/10)", false], ["카드 사용", "1만 원", "11/30까지 사용 · 다음달 10일 지급 (12/10)", true], ["산타쿠폰 확인", "2만 원", "1/6 내쿠폰함", false]] },
    { name: "B", steps: [["12월분 쿠폰받기", "5천 원", "1/10~1/31", false], ["5월분 쿠폰받기", "5천 원", "6/10~6/30", false]] },
    { name: "C", steps: [["12/16 수령", "5천 원", "12/16 쿠폰함", false], ["10/16 수령", "5천 원", "10/16 쿠폰함", false], ["11/16 수령", "5천 원", "11/16 쿠폰함", false], ["3회 쿠폰 수령", "1만 원", "2/16 쿠폰함", false]] },
    { name: "D", steps: [["쿠폰 수령 확인", "1만 원", "20일 달성 다음 영업일 10시 이후", false], ["deadline only", "1만 원", "11/30까지", false]] },
  ];
  assert.deepEqual(monthOf(events, "계좌 개설"), ["2026-12"]);
  assert.deepEqual(monthOf(events, "카드 사용"), ["2026-12"]);
  assert.deepEqual(monthOf(events, "산타쿠폰 확인"), ["2027-01"]);
  assert.deepEqual(monthOf(events, "12월분 쿠폰받기"), ["2027-01"]);
  assert.deepEqual(monthOf(events, "5월분 쿠폰받기"), ["2027-06"]);
  assert.deepEqual(table(events.slice(2, 3)), { "2026-12": [0, 5000], "2027-02": [0, 10000], "2027-10": [0, 5000], "2027-11": [0, 5000] });
  assert.deepEqual(table(events.slice(3)), { "월 미정": [0, 20000] });
});

test("a title date is used when timing has none", () => {
  assert.deepEqual(table([{ name: "E", steps: [["1/16 5천 원 상품권 수령", "5천 원", "", false]] }]), { "2027-01": [0, 5000] });
});

test("only a done receive step counts as received", () => {
  const events = [
    { name: "SOL", steps: [["체크카드 발급 + 3만 원 사용", "1만 원", "11/30까지 사용 · 12/10 지급", true]] },
    { name: "올영", steps: [["11월 5천 원 결제", "5천 원 상품권", "12/16 지급", true], ["12/16 5천 원 상품권 수령", "5천 원", "12/16 쿠폰함", false]] },
    { name: "계속드림", steps: [["12월분 쿠폰받기", "5천 원", "1/10~1/31", true], ["산타쿠폰 확인", "2만 원", "1/6 내쿠폰함", true]] },
  ];
  assert.deepEqual(table(events), { "2026-12": [0, 15000], "2027-01": [25000, 25000] });

  events[1].steps[1][3] = true;
  assert.deepEqual(table(events), { "2026-12": [5000, 15000], "2027-01": [25000, 25000] });
});

test("the SOL LINK 올영 결제 step no longer double-counts the 올영 수령 5천", () => {
  const solLink = serverEvents.find((e) => e.name === "신한 SOL LINK 계좌개설");
  const oliveStep = solLink.steps.find(([title]) => title === "올리브영 SOL통장 11월 5천 원 결제");
  assert.equal(parseWon(oliveStep[1]), null);
  assert.deepEqual(monthOf(serverEvents, "12/16 5천 원 상품권 수령"), ["2026-12"]);
  assert.deepEqual(monthOf(serverEvents, "올리브영 SOL통장 11월 5천 원 결제"), []);
});

test("current server data gives the expected monthly totals", () => {
  assert.deepEqual(table(serverEvents), {
    "2026-12": [0, 25000],
    "2027-01": [0, 30000],
    "2027-02": [0, 20000],
    "2027-03": [0, 10000],
    "2027-04": [0, 10000],
    "2027-05": [0, 20000],
    "2027-06": [0, 10000],
    "2027-07": [0, 5000],
    "2027-08": [0, 15000],
    "2027-09": [0, 5000],
    "2027-10": [0, 5000],
    "2027-11": [0, 15000],
    "월 미정": [0, 10000],
  });
  assert.deepEqual(Object.keys(table(serverEvents)).at(-1), "월 미정");
});
