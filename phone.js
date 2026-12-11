(function (root) {
  "use strict";

  const inNode = typeof module === "object" && module.exports;
  const Model = inNode ? require("./model.js") : root.TrackerModel;
  const Defaults = inNode ? require("./phone-defaults.js") : root.PhoneDefaults;

  const VERSION = 6;
  const MEMBERSHIP_START = "2026-11";
  const MEMBERSHIP_COUNT = 8;

  const pad = (n) => String(n).padStart(2, "0");

  function seoulToday(now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const get = (type) => parts.find((p) => p.type === type).value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  }

  const addMonths = (ym, k) => {
    let [y, m] = ym.split("-").map(Number);
    m += k;
    y += Math.floor((m - 1) / 12);
    m = ((((m - 1) % 12) + 12) % 12) + 1;
    return `${y}-${pad(m)}`;
  };
  const dayNum = (d) => {
    const [y, m, day] = String(d).split("-").map(Number);
    return Math.round(Date.UTC(y, m - 1, day) / 86400000);
  };
  const monthEnd = (ym) => {
    const [y, m] = ym.split("-").map(Number);
    return `${ym}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
  };

  /** Same day-of-month k calendar months later, clamped to the last day of a shorter month. */
  function addMonthsToDate(date, k) {
    const ym = addMonths(date.slice(0, 7), k);
    const day = Math.min(Number(date.slice(8, 10)), Number(monthEnd(ym).slice(8)));
    return `${ym}-${pad(day)}`;
  }

  /** Whole months since `openDate` as of `today`, counted so that addMonthsToDate(openDate, n) <= today. -1 before opening. */
  function monthsElapsed(openDate, today) {
    if (today < openDate) return -1;
    const [y1, m1] = openDate.split("-").map(Number);
    const [y2, m2] = today.split("-").map(Number);
    let k = (y2 - y1) * 12 + (m2 - m1);
    while (k > 0 && addMonthsToDate(openDate, k) > today) k--;
    return k;
  }

  /**
   * Months since 개통 and, for a line with `cliffMonths` (months after openDate when the 정상가 applies), the date
   * 번호이동 must happen before. `day` counts the open date as day 1. `deadline` is null without openDate or cliffMonths.
   */
  function portWindow(line, today) {
    const cliff = Number(line.cliffMonths) || 0;
    if (!line.openDate) return { openDate: "", openMonth: line.openMonth || "", cliffMonths: cliff, deadline: null };
    const deadline = cliff > 0 ? addMonthsToDate(line.openDate, cliff) : null;
    return {
      openDate: line.openDate,
      openMonth: line.openDate.slice(0, 7),
      months: monthsElapsed(line.openDate, today),
      day: dayNum(today) - dayNum(line.openDate) + 1,
      cliffMonths: cliff,
      deadline,
      daysLeft: deadline ? dayNum(deadline) - dayNum(today) : null,
    };
  }

  const groupOf = (line, item) => line.groups.find((g) => g.id === item.groupId) || {};
  const activeItems = (line) => line.items.filter((it) => !groupOf(line, it).excluded);
  const isDue = (line, it, cur) => Boolean(it.month) && it.month <= cur && (!it.received || (groupOf(line, it).cash && !it.cashed));

  function billedMonths(line) {
    if (!line.openMonth) return [];
    const last = activeItems(line).reduce((m, it) => (it.month && it.month > m ? it.month : m), "");
    const months = [];
    for (let m = line.openMonth; m <= last; m = addMonths(m, 1)) months.push(m);
    return months;
  }

  const planMonths = (line) => billedMonths(line).length;

  function totals(line) {
    let confirmed = 0, max = 0, received = 0, cashed = 0, cashTotal = 0, all = 0;
    for (const it of line.items) all += it.amount;
    for (const it of activeItems(line)) {
      const g = groupOf(line, it);
      max += it.amount;
      if (!g.uncertain) confirmed += it.amount;
      if (it.received) received += it.amount;
      if (g.cash) {
        cashTotal += it.amount;
        if (it.cashed) cashed += it.amount;
      }
    }
    const hasExcluded = line.groups.some((g) => g.excluded);
    const months = planMonths(line);
    const planCost = (Number(line.fee) || 0) * months;
    return { confirmed, max, all, received, remaining: max - received, cashed, cashTotal, hasExcluded,
      planMonths: months, planCost, net: confirmed - planCost };
  }

  function schedule(line) {
    const map = new Map();
    for (const it of activeItems(line)) {
      if (!it.month) continue;
      if (!map.has(it.month)) map.set(it.month, []);
      map.get(it.month).push(it);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, items]) => {
      const total = items.reduce((s, i) => s + i.amount, 0);
      const got = items.filter((i) => i.received).reduce((s, i) => s + i.amount, 0);
      return { month, items, total, got };
    });
  }

  function nextDeposit(line, cur) {
    const rows = schedule(line);
    const row = rows.find((r) => r.got < r.total && r.month >= cur) || rows.find((r) => r.got < r.total);
    return row ? { month: row.month, amount: row.total - row.got } : null;
  }

  function eventPeriod(line, today) {
    const start = line.openDate || (line.openMonth ? `${line.openMonth}-01` : "");
    let end = line.eventEnd || "", auto = false;
    if (!end) {
      const last = activeItems(line).reduce((m, it) => (it.month && it.month > m ? it.month : m), "");
      if (last) { end = monthEnd(last); auto = true; }
    }
    if (!start || !end || end < start) return null;
    const total = dayNum(end) - dayNum(start) + 1;
    const elapsed = Math.min(total, Math.max(0, dayNum(today) - dayNum(start) + 1));
    const left = dayNum(end) - dayNum(today);
    let status;
    if (today < start) status = `시작까지 D-${dayNum(start) - dayNum(today)}`;
    else if (left > 0) status = `종료까지 D-${left}`;
    else if (left === 0) status = "오늘 종료 (D-Day)";
    else status = "이벤트 종료";
    return { start, end, auto, total, elapsed, left, status, ended: left < 0,
      note: line.eventEnd ? line.eventEndNote || "" : "마지막 리워드 달 말일 기준" };
  }

  const membershipItem = (i) => ({ id: Model.uid(), groupId: "g-membership", name: `멤버십 쿠폰 ${i + 1}/${MEMBERSHIP_COUNT}`, amount: 5000,
    month: addMonths(MEMBERSHIP_START, i), when: "매월 1일", received: false });

  function v2GroupDefaults() {
    return [
      { id: "g-membership", name: "멤버십 쿠폰", summary: "월 5,000원 × 8회 (2026.11 ~ 2027.06)",
        desc: "매월 1일 홈페이지 > 혜택 > 멤버십에서 받아 Npay로 등록 (2027년 7월 번호이동 예정 → 8회)", uncertain: false, cash: false, excludable: false, excluded: false },
      { id: "g-npay", name: "Npay 웰컴", summary: "50,000원 · 2027년 3월",
        desc: "Npay 웰컴 혜택 50,000원 (2027년 3월 지급 예정)", uncertain: false, cash: false, excludable: false, excluded: false },
      { id: "g-honey", name: "꿀머니", summary: "월 10,000원 × 6회 (2027.01 ~ 06 월말)",
        desc: "응모 완료(고객센터 확인) — 2027년 1월부터 6회 월말 입금. 입금되면 현금전환까지 체크하세요.",
        uncertain: false, cash: true, excludable: false, excluded: false },
    ];
  }

  function migrateV2(s) {
    const defs = Object.fromEntries(v2GroupDefaults().map((g) => [g.id, g]));
    for (const line of s.lines) {
      for (const g of line.groups) {
        if (g.id === "g-membership") {
          const d = defs[g.id];
          g.summary = d.summary; g.desc = d.desc;
          const old = line.items.filter((i) => i.groupId === g.id);
          const byMonth = new Map(old.map((i) => [i.month, i]));
          const fresh = [];
          for (let k = 0; k < MEMBERSHIP_COUNT; k++) {
            const base = membershipItem(k);
            const prev = byMonth.get(base.month);
            fresh.push(prev ? { ...prev, name: base.name } : base);
          }
          const firstIdx = line.items.findIndex((i) => i.groupId === g.id);
          const rest = line.items.filter((i) => i.groupId !== g.id);
          const at = firstIdx < 0 ? rest.length : line.items.slice(0, firstIdx).filter((i) => i.groupId !== g.id).length;
          rest.splice(at, 0, ...fresh);
          line.items = rest;
        } else if (g.id === "g-honey") {
          const d = defs[g.id];
          Object.assign(g, { summary: d.summary, desc: d.desc, uncertain: false, excludable: false, excluded: false });
        }
      }
    }
  }

  const SHAKE_V4_CAUTIONS = [
    "최소 유지 6개월 15일 → 2027.06.05까지 유지 (요금제 변경·정지·해지·명의변경 금지)",
    "번호이동 목표 기간: 2027.06.06 ~ 2027.06.20 (2027.06.06부터 번호이동 가능)",
    "2027.06.21(개통 7개월) 쉐이크딜 할인 종료 → 정상가 47,300원 청구 가능 · 반드시 그 전에 번호이동",
    "바로유심 상품권 2차(2027.06 월말)는 6월 중순 번호이동으로 포기 예정 — 합계에서 제외",
  ];
  const SHAKE_V3_SUPERSEDED_CAUTIONS = [
    "리워드 다 받을 때까지(2027.06) 요금제 변경·정지·해지·명의변경 금지",
    "7개월 할인 이후 요금 확인 · 실제 월 요금은 편집에서 입력",
  ];

  function migrateV4(s) {
    const line = s.lines.find((l) => l.id === "line-2-shake");
    if (!line) return;
    line.openDate = "2026-11-21";
    line.openMonth = "2026-11";
    line.cautions = [...SHAKE_V4_CAUTIONS,
      ...(line.cautions || []).filter((c) => !SHAKE_V3_SUPERSEDED_CAUTIONS.includes(c) && !SHAKE_V4_CAUTIONS.includes(c))];

    const voucherGroup = line.groups.find((g) => g.id === "g-shake-open");
    const june = line.items.find((i) => i.groupId === "g-shake-open" && i.month === "2027-06");
    if (!voucherGroup || !june) return;
    voucherGroup.summary = "10,000원 · 2027.03 월말";
    voucherGroup.desc = "KT바로배송/바로유심으로 2026.11.30까지 개통 시 — 개통 M+4개월차 월말 MMS. 3대 마트 또는 네이버페이 상품권, 수신 후 30일 안에 등록. (2차는 6월 중순 번호이동으로 포기 예정)";
    const forfeitId = "g-shake-open-2";
    june.groupId = forfeitId;
    line.groups.splice(line.groups.indexOf(voucherGroup) + 1, 0, {
      id: forfeitId, name: "바로유심 상품권 2차", summary: "10,000원 · 2027.06 월말 — 포기 예정",
      desc: "개통 M+7개월차(2027.06 월말) MMS로 지급 예정이었지만, 2027.06.21 정상가 전환 전에 번호이동(2027.06.06 ~ 06.20)하므로 받지 못함.",
      uncertain: voucherGroup.uncertain, cash: false, excludable: true, excluded: true, excludedLabel: "포기 예정",
    });
  }

  function migrateV5(s) {
    const line = s.lines.find((l) => l.id === "line-2-shake");
    if (line && !line.eventEnd) { line.eventEnd = "2027-06-20"; line.eventEndNote = "번호이동 마감 · 06.21 정상가 전환 전"; }
  }

  const isEmpty = (v) => v == null || v === "";

  function correctLine(line, now) {
    const corrections = Defaults.corrections.filter((c) => c.line === line.id);
    const fixes = {};
    corrections
      .filter((c) => c.fill)
      .forEach((c) => Object.entries(c.fill).forEach(([key, value]) => isEmpty(line[key]) && (fixes[key] = value)));
    const descFix = (g) => corrections.find((c) => c.replaceDesc === g.desc && c.group === g.id);
    if (line.groups.some(descFix)) fixes.groups = line.groups.map((g) => (descFix(g) ? Object.assign({}, g, { desc: descFix(g).with }) : g));
    return Object.keys(fixes).length ? Object.assign({}, line, fixes, now ? { updatedAt: now } : {}) : line;
  }

  function correctCautions(lines) {
    for (const c of Defaults.corrections) {
      const line = lines.find((l) => l.id === c.line);
      if (!line) continue;
      const cautions = (line.cautions = line.cautions || []);
      if (c.replaceCaution) {
        const at = cautions.indexOf(c.replaceCaution);
        if (at >= 0) cautions[at] = c.with;
      }
      if (c.addCaution && !cautions.includes(c.addCaution)) cautions.push(c.addCaution);
    }
    return lines;
  }

  /**
   * v6: the documented corrections in phone-defaults.js. Idempotent; `fill` only sets fields that are empty and
   * `replaceDesc` only replaces a group desc that is still exactly the old text.
   */
  function applyCorrections(lines) {
    return correctCautions(lines).map((line) => correctLine(line));
  }

  function migrate(s) {
    const from = Number(s.version) || 1;
    if (from < 2) migrateV2(s);
    if (from < 4) migrateV4(s);
    if (from < 5) migrateV5(s);
    if (from < 6) correctCautions(s.lines);
    s.version = VERSION;
    return from;
  }

  const isObjWithId = (x) => x && typeof x === "object" && typeof x.id === "string";
  const isLine = (l) => isObjWithId(l) && Array.isArray(l.groups) && Array.isArray(l.items) &&
    l.groups.every(isObjWithId) && l.items.every(isObjWithId);

  /** Phone app backup ({ version, lines }, key phone-reward-tracker-v1) → migrated lines. Throws on any other shape. */
  function parseBackup(text) {
    const s = JSON.parse(text);
    if (!s || !Array.isArray(s.lines) || !s.lines.every(isLine)) throw new Error("회선 데이터 형식이 아님");
    const from = migrate(s);
    return { lines: s.lines, from };
  }

  function defaultLines() {
    return applyCorrections(JSON.parse(JSON.stringify(Defaults.source.lines)));
  }

  const overlay = (incoming, existing) => Object.assign({}, existing, incoming, { id: existing.id });

  /**
   * Adds or updates `incoming` lines (a backup or the defaults) in `phone`. The incoming copy wins every field it has,
   * including received/cashed; groups and items only in the existing line are kept. Lines match by id, then number.
   * A line whose id was deleted comes back under a new id so the old tombstone keeps deleting the old copy elsewhere.
   * Correction `fill`s (e.g. 우리WON openDate) and `replaceDesc`s run after the merge, so they never replace a value
   * already on this device or in the backup other than the exact old text.
   */
  function importLines(phone, incoming, now) {
    const tombstones = Object.assign({}, phone.tombstones);
    const lines = phone.lines.slice();
    let added = 0;
    let updated = 0;
    for (const src of incoming) {
      let at = lines.findIndex((l) => l.id === src.id);
      if (at < 0 && src.number) at = lines.findIndex((l) => l.number === src.number);
      if (at < 0) {
        const id = src.id in tombstones ? Model.uid() : src.id;
        lines.push(Object.assign({}, src, { id, updatedAt: now }));
        added++;
        continue;
      }
      const base = lines[at];
      const dead = (id) => Model.phoneKey(base.id, id) in tombstones;
      const groups = Model.unionBy(src.groups.filter((g) => !dead(g.id)), base.groups, (g) => g.id, overlay);
      const items = Model.unionBy(
        src.items.filter((it) => !dead(it.id) && !dead(it.groupId)),
        base.items,
        (it) => it.groupId + "\u0000" + it.name,
        overlay
      );
      lines[at] = Object.assign({}, base, src, { id: base.id, groups, items, updatedAt: now });
      updated++;
    }
    return { phone: { lines: lines.map((line) => correctLine(line, now)), tombstones }, added, updated };
  }

  const lineName = (line) => line.carrier || line.number || "회선";

  /** Empty is 0. Commas are allowed. Negative or non-numeric input is rejected (null). */
  function parseMoney(raw) {
    const text = String(raw ?? "").trim().replace(/,/g, "");
    if (!text) return 0;
    const n = Number(text);
    if (!Number.isFinite(n) || n < 0) return null;
    return n;
  }

  /** Empty means no cliff (0). Otherwise an integer from 1 to 60, else null. */
  function parseCliffMonths(raw) {
    const text = String(raw ?? "").trim();
    if (!text) return 0;
    const n = Number(text);
    if (!Number.isInteger(n) || n < 1 || n > 60) return null;
    return n;
  }

  function lineDateError(openDate, openMonth, eventEnd) {
    if (openDate && !/^\d{4}-\d{2}-\d{2}$/.test(openDate)) return "개통일 형식이 올바르지 않아요";
    if (openMonth && !/^\d{4}-\d{2}$/.test(openMonth)) return "개통월 형식이 올바르지 않아요";
    if (eventEnd && !/^\d{4}-\d{2}-\d{2}$/.test(eventEnd)) return "종료일 형식이 올바르지 않아요";
    const start = openDate || (openMonth ? openMonth + "-01" : "");
    if (eventEnd && start && eventEnd < start) return "이벤트 종료일은 개통일보다 뒤여야 해요";
    return "";
  }

  /**
   * Window of `rows` that always includes the current (or latest) month.
   * Shifts back a little to reveal a nearby overdue month when that still keeps the anchor visible.
   */
  function scheduleWindow(rows, cur, limit) {
    if (rows.length <= limit) return { start: 0, rows };
    const curIdx = rows.findIndex((r) => r.month >= cur);
    const anchor = curIdx < 0 ? rows.length - 1 : curIdx;
    let start = Math.min(Math.max(0, anchor - 2), Math.max(0, rows.length - limit));
    const overdue = rows.findIndex((r) => r.month < cur && r.got < r.total);
    if (overdue >= 0 && overdue < start) {
      const shifted = Math.max(0, Math.max(overdue, start - 3));
      if (anchor < shifted + limit) start = shifted;
    }
    return { start, rows: rows.slice(start, start + limit) };
  }

  /**
   * Monthly 받은 / 예상 for events and phone lines. Phone items in excluded groups are skipped; items in uncertain groups
   * count toward `uncertain` (the phone app's 최대) instead of `expected` (확정), and toward `received` once received.
   * Each billed month of a line (see billedMonths) carries its plan fee in `cost` / `costs`, so a line's costs add up to
   * totals(line).planCost; `net` = expected − cost, leaving `uncertain` out like the phone tab's 확정 − 총요금.
   * Rows: { month: "YYYY-MM" | null, current, received, expected, uncertain, cost, net, sources: [{ kind, name, ..., entries }],
   * costs: [{ lineId, name, plan, fee }] }; months with no reward and no positive cost are omitted.
   * Entries are the single rewards behind a source: event { eventId, stepId, title, ... } or phone { lineId, groupId, itemId, title, ... }.
   */
  function monthlyBoard(events, lines, today) {
    const cur = today.slice(0, 7);
    const [year, month] = cur.split("-").map(Number);
    const rows = new Map();
    const row = (key) => {
      if (!rows.has(key)) rows.set(key, { month: key, current: key === cur, received: 0, expected: 0, uncertain: 0, cost: 0, sources: [], costs: [] });
      return rows.get(key);
    };
    Model.monthlyRewards(events, { year, month }).forEach((m) => {
      const r = row(m.year == null ? null : `${m.year}-${pad(m.month)}`);
      r.received += m.received;
      r.expected += m.expected;
      m.sources.forEach((s) =>
        r.sources.push({
          kind: "event",
          name: s.name,
          received: s.received,
          expected: s.expected,
          uncertain: 0,
          entries: s.entries.map((e) => Object.assign({ uncertain: 0 }, e)),
        })
      );
    });
    lines.forEach((line) => {
      activeItems(line).forEach((it) => {
        const r = row(it.month || null);
        const key = "line:" + line.id;
        let source = r.sources.find((s) => s.key === key);
        if (!source) r.sources.push((source = { kind: "phone", key, name: lineName(line), received: 0, expected: 0, uncertain: 0, entries: [] }));
        const field = groupOf(line, it).uncertain ? "uncertain" : "expected";
        const entry = { lineId: line.id, groupId: it.groupId, itemId: it.id, title: it.name, received: 0, expected: 0, uncertain: 0 };
        source.entries.push(entry);
        [r, source, entry].forEach((x) => {
          x[field] += it.amount;
          if (it.received) x.received += it.amount;
        });
      });
      const fee = Number(line.fee) || 0;
      billedMonths(line).forEach((m) => {
        const r = row(m);
        r.cost += fee;
        r.costs.push({ lineId: line.id, name: lineName(line), plan: line.plan || "", fee });
      });
    });
    return Array.from(rows.values())
      .filter((r) => r.received || r.expected || r.uncertain || r.cost > 0)
      .map((r) => Object.assign(r, { net: r.expected - r.cost, sources: r.sources.map(({ key, ...s }) => s) }))
      .sort((a, b) => (a.month == null) - (b.month == null) || String(a.month).localeCompare(String(b.month)));
  }

  const ITEM_DATE = /(?<iso>\d{4}-\d{2}-\d{2})|(?<!\d)(?:(?<m>1[0-2]|[1-9])월\s*)?(?<d>[12]\d|3[01]|0?[1-9])일(?![가-힣\d])|(?<last>월\s*말|말일)/;

  /** Day of a phone item from its `when` ("2027-01-23", "매월 23일", "12월 20일", "월 말"), else null. Names hold counters like "1/8", so they are not read. */
  function itemDate(it) {
    const m = String(it.when || "").match(ITEM_DATE);
    if (!m) return null;
    const g = m.groups;
    if (g.iso) return g.iso;
    if (!it.month) return null;
    if (g.last) return monthEnd(it.month);
    const ym = g.m ? `${it.month.slice(0, 4)}-${pad(g.m)}` : it.month;
    const date = `${ym}-${pad(g.d)}`;
    return date <= monthEnd(ym) ? date : null;
  }

  function phoneCalendar(lines) {
    return lines.flatMap((line, index) => {
      const lineLabel = `${index + 1}번 ${lineName(line)}`;
      const items = activeItems(line).flatMap((it) => {
        const date = itemDate(it);
        const month = date ? date.slice(0, 7) : it.month;
        if (!month) return [];
        return [{
          date,
          month,
          kind: "phone",
          title: `${lineLabel} · ${it.name}`,
          sub: it.amount ? Model.formatWon(it.amount) : "금액 미정",
          done: !!it.received,
          label: date ? "지급일" : `${Number(month.slice(5))}월 중`,
          ref: { lineId: line.id, groupId: it.groupId, itemId: it.id },
        }];
      });
      if (!line.eventEnd) return items;
      return items.concat({
        date: line.eventEnd,
        month: line.eventEnd.slice(0, 7),
        kind: "portout",
        title: `번호이동 · ${lineLabel}`,
        sub: line.eventEndNote || "",
        done: false,
        label: "번호이동",
        ref: { lineId: line.id },
      });
    });
  }

  /**
   * Everything with a date, for the 달력 tab: event steps (Model.eventCalendar), phone items (excluded groups skipped)
   * and each line's 번호이동 day (`eventEnd`). Entry: { date: "YYYY-MM-DD" | null, month: "YYYY-MM", kind: "event" | "phone" | "portout",
   * title, sub, done, label, range?, ref }; `date` is null when only the month is known ("M월 중").
   * Sorted by date (month-only first in its month), then kind, keeping source order otherwise.
   */
  function calendarEntries(events, lines, today) {
    const order = { portout: 0, event: 1, phone: 2 };
    return Model.eventCalendar(events, today)
      .concat(phoneCalendar(lines))
      .map((e, i) => [e, i])
      .sort(([a, i], [b, j]) => (a.date || a.month).localeCompare(b.date || b.month) || order[a.kind] - order[b.kind] || i - j)
      .map(([e]) => e);
  }

  const api = {
    VERSION,
    seoulToday,
    addMonths,
    addMonthsToDate,
    monthsElapsed,
    portWindow,
    groupOf,
    activeItems,
    isDue,
    totals,
    planMonths,
    schedule,
    nextDeposit,
    eventPeriod,
    migrate,
    parseBackup,
    applyCorrections,
    defaultLines,
    importLines,
    lineName,
    parseMoney,
    parseCliffMonths,
    lineDateError,
    scheduleWindow,
    monthlyBoard,
    calendarEntries,
  };
  if (inNode) module.exports = api;
  else root.PhoneModel = api;
})(typeof self !== "undefined" ? self : globalThis);
