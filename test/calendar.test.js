const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeState, dateMarks, monthlyRewards } = require("../model.js");
const { calendarEntries } = require("../phone.js");

const TODAY = "2026-12-11";

const step = (title, timing, extra = {}) => Object.assign({ id: title, title, timing, reward: "", done: false }, extra);

const fixture = normalizeState({
  events: [
    {
      id: "link",
      name: "링크 계좌",
      steps: [
        step("계좌 개설", "다음달 10일 지급 (12/10)", { reward: "1만 원", done: true }),
        step("럭키볼", "12월까지 럭키볼 10개"),
        step("체크카드 사용", "11/30까지 사용 · 다음달 10일 지급 (12/10)", { reward: "1만 원" }),
        step("상품권", "12/16 지급"),
        step("빈 시점", ""),
      ],
    },
    {
      id: "salary",
      name: "급여이체",
      steps: [
        step("응모", "12/31까지 (완료)", { done: true }),
        step("12월 이체", "12/31까지 · 첫 이체", { done: true }),
        step("1월 이체", "1월 중"),
        step("5월 이체", "5월 중 · 마지막"),
        step("12월분 쿠폰", "1/10~1/31", { reward: "5천 원" }),
        step("1월분 쿠폰", "2/10~말일"),
        step("5월분 쿠폰", "6/10~6/30"),
        step("산타쿠폰", "1/6 내쿠폰함"),
      ],
    },
    {
      id: "oy",
      name: "올영",
      steps: [
        step("12/16 수령", "12/16 쿠폰함"),
        step("1/16 수령", "1/16 쿠폰함"),
        step("11/16 수령", "11/16 쿠폰함"),
        step("3회 쿠폰", "2/16 쿠폰함"),
      ],
    },
    {
      id: "stock",
      name: "스탁뷰",
      steps: [
        step("신청", "조회 전에 신청"),
        step("20일 달성", "12/1~12/31"),
        step("쿠폰 확인", "20일 달성 다음 영업일 10시 이후"),
      ],
    },
    {
      id: "card",
      name: "카드",
      steps: [
        step("카픽", "12/31까지 응모. 3/1 결제일 미확정, 카드값 차감"),
        step("기업", "2/11 결제일 청구 차감"),
        step("ISO", "2027-04-02"),
        step("점 표기", "2027.05.06까지"),
        step("제목 날짜 1/20 확인", ""),
      ],
    },
  ],
  phone: {
    tombstones: {},
    lines: [
      {
        id: "a",
        number: "010-0000-0001",
        carrier: "알뜰A",
        eventEnd: "2026-12-20",
        eventEndNote: "12/20 확인 후 번호이동",
        groups: [{ id: "g1" }, { id: "gx", excluded: true }],
        items: [
          { id: "i1", groupId: "g1", name: "쿠폰 1/8", month: "2026-12", when: "매월 1일", amount: 5000, received: true },
          { id: "i2", groupId: "g1", name: "네페", month: "2026-12", when: "2026-12-20", amount: 0 },
          { id: "i3", groupId: "g1", name: "꿀머니", month: "2027-02", when: "월 말", amount: 10000 },
          { id: "i4", groupId: "g1", name: "웰컴", month: "2027-03", when: "2027년 3월", amount: 50000 },
          { id: "i5", groupId: "g1", name: "Npay 1/7", month: "2027-01", when: "개통 31일차부터 30일마다", amount: 5000 },
          { id: "i6", groupId: "g1", name: "상품권", month: "2027-03", when: "개통 M+4개월차 월말", amount: 10000 },
          { id: "i7", groupId: "g1", name: "타임딜", month: "2027-01", when: "1월 23일", amount: 35000 },
          { id: "ix", groupId: "gx", name: "포기", month: "2027-01", when: "매월 5일", amount: 10000 },
        ],
      },
    ],
  },
});

const entries = calendarEntries(fixture.events, fixture.phone.lines, TODAY);
const at = (title) => entries.filter((e) => e.title.endsWith(" · " + title)).map((e) => [e.date || e.month, e.label]);

test("dateMarks reads every timing format, in reading order", () => {
  assert.deepEqual(dateMarks("11/30까지 사용 · 다음달 10일 지급 (12/10)"), [
    { kind: "deadline", month: 11, day: 30 },
    { kind: "date", month: 12, day: 10 },
  ]);
  assert.deepEqual(dateMarks("2/10~말일"), [{ kind: "range", month: 2, day: 10, end: { month: 2, day: "last" } }]);
  assert.deepEqual(dateMarks("1/10~1/31"), [{ kind: "range", month: 1, day: 10, end: { month: 1, day: 31 } }]);
  assert.deepEqual(dateMarks("12월까지 럭키볼 10개"), [{ kind: "monthEnd", month: 12, day: "last" }]);
  assert.deepEqual(dateMarks("5월 중 · 마지막"), [{ kind: "month", month: 5, day: null }]);
  assert.deepEqual(dateMarks("2027.06.05까지 유지"), [{ kind: "deadline", year: 2027, month: 6, day: 5 }]);
  assert.deepEqual(dateMarks("2027-01-23"), [{ kind: "date", year: 2027, month: 1, day: 23 }]);
  for (const text of ["20일 달성 다음 영업일 10시 이후", "조회 전에 신청", "", "1월분 쿠폰받기", "2025.12 이후"]) {
    assert.deepEqual(dateMarks(text), [], text);
  }
});

test("event steps land on the right days and years", () => {
  assert.deepEqual(at("계좌 개설"), [["2026-12-10", "지급일"]]);
  assert.deepEqual(at("럭키볼"), [["2026-12-31", "마감"]]);
  assert.deepEqual(at("체크카드 사용"), [["2026-11-30", "마감"], ["2026-12-10", "지급일"]]);
  assert.deepEqual(at("상품권").slice(0, 1), [["2026-12-16", "지급일"]]);
  assert.deepEqual(at("응모"), [["2026-12-31", "마감"]]);
  assert.deepEqual(at("12월 이체"), [["2026-12-31", "마감"]]);
  assert.deepEqual(at("산타쿠폰"), [["2027-01-06", "지급일"]]);
  assert.deepEqual(at("카픽"), [["2026-12-31", "마감"], ["2027-03-01", "지급일"]]);
  assert.deepEqual(at("기업"), [["2027-02-11", "지급일"]]);
  assert.deepEqual(at("ISO"), [["2027-04-02", ""]]);
  assert.deepEqual(at("점 표기"), [["2027-05-06", "마감"]]);
  assert.deepEqual(at("제목 날짜 1/20 확인"), [["2027-01-20", ""]]);
  assert.deepEqual(at("빈 시점"), []);
  assert.deepEqual(at("신청"), []);
  assert.deepEqual(at("쿠폰 확인"), []);
});

test("ranges mark the start and the end day; 말일 is the month's last day", () => {
  assert.deepEqual(at("12월분 쿠폰"), [["2027-01-10", "기간 1/10~1/31"], ["2027-01-31", "마감"]]);
  assert.deepEqual(at("1월분 쿠폰"), [["2027-02-10", "기간 2/10~2/28"], ["2027-02-28", "마감"]]);
  assert.deepEqual(at("5월분 쿠폰"), [["2027-06-10", "기간 6/10~6/30"], ["2027-06-30", "마감"]]);
  assert.deepEqual(at("20일 달성"), [["2026-12-01", "기간 12/1~12/31"], ["2026-12-31", "마감"]]);
  const start = entries.find((e) => e.title.endsWith("12월분 쿠폰"));
  assert.deepEqual(start.range, { start: "2027-01-10", end: "2027-01-31" });
  assert.equal(start.sub, "5천 원");
});

test("month-only steps have no day", () => {
  assert.deepEqual(at("1월 이체"), [["2027-01", "1월 중"]]);
  assert.deepEqual(at("5월 이체"), [["2027-05", "5월 중"]]);
  assert.equal(entries.find((e) => e.title.endsWith("1월 이체")).date, null);
});

test("a year of monthly dates rolls into next year without going backwards on a repeat", () => {
  assert.deepEqual(at("12/16 수령"), [["2026-12-16", "지급일"]]);
  assert.deepEqual(at("1/16 수령"), [["2027-01-16", "지급일"]]);
  assert.deepEqual(at("11/16 수령"), [["2027-11-16", "지급일"]]);
  assert.deepEqual(at("3회 쿠폰"), [["2027-02-16", "지급일"]]);
});

test("event entries carry done, sub and the step to open", () => {
  const e = entries.find((x) => x.title === "링크 계좌 · 계좌 개설");
  assert.deepEqual(
    { kind: e.kind, done: e.done, sub: e.sub, ref: e.ref },
    { kind: "event", done: true, sub: "1만 원", ref: { eventId: "link", stepId: "계좌 개설" } }
  );
});

test("phone items use their when text; excluded groups are skipped", () => {
  const phone = entries.filter((e) => e.kind === "phone").map((e) => [e.title, e.date || e.month, e.label, e.sub, e.done]);
  assert.deepEqual(phone, [
    ["1번 알뜰A · 쿠폰 1/8", "2026-12-01", "지급일", "5,000원", true],
    ["1번 알뜰A · 네페", "2026-12-20", "지급일", "금액 미정", false],
    ["1번 알뜰A · Npay 1/7", "2027-01", "1월 중", "5,000원", false],
    ["1번 알뜰A · 타임딜", "2027-01-23", "지급일", "35,000원", false],
    ["1번 알뜰A · 꿀머니", "2027-02-28", "지급일", "10,000원", false],
    ["1번 알뜰A · 웰컴", "2027-03", "3월 중", "50,000원", false],
    ["1번 알뜰A · 상품권", "2027-03-31", "지급일", "10,000원", false],
  ]);
  assert.ok(entries.every((e) => !e.title.includes("0000")));
});

test("번호이동 day comes from eventEnd and opens the line", () => {
  const port = entries.filter((e) => e.kind === "portout");
  assert.deepEqual(port, [
    {
      date: "2026-12-20",
      month: "2026-12",
      kind: "portout",
      title: "번호이동 · 1번 알뜰A",
      sub: "12/20 확인 후 번호이동",
      done: false,
      label: "번호이동",
      ref: { lineId: "a" },
    },
  ]);
});

test("entries are sorted by day, month-only first, 번호이동 before other kinds on the same day", () => {
  const keys = entries.map((e) => e.date || e.month);
  assert.deepEqual(keys, keys.slice().sort());
  const dec20 = entries.filter((e) => e.date === "2026-12-20").map((e) => e.kind);
  assert.deepEqual(dec20, ["portout", "phone"]);
});

test("monthlyRewards is unchanged by the shared year anchor", () => {
  const months = monthlyRewards(fixture.events, { year: 2026, month: 12 }).map((m) => [m.year, m.month, m.expected]);
  assert.deepEqual(months, [
    [2026, 12, 20000],
    [2027, 1, 5000],
  ]);
});
