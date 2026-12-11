(function (root) {
  "use strict";

  const DATA_VERSION = 3;
  const CORE_KEYS = ["version", "updatedAt", "events", "tombstones", "phone"];

  function uid() {
    const c = root.crypto;
    if (c && typeof c.randomUUID === "function") return c.randomUUID();
    const bytes = new Uint8Array(16);
    if (c && c.getRandomValues) c.getRandomValues(bytes);
    else bytes.forEach((_, i) => (bytes[i] = Math.floor(Math.random() * 256)));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function str(v) {
    return typeof v === "string" ? v : v == null ? "" : String(v);
  }

  function time(v) {
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  function emptyState() {
    return { version: DATA_VERSION, updatedAt: 0, events: [], tombstones: {} };
  }

  function stepStatus(ev) {
    return ev.steps.length && ev.steps.every((s) => s.done) ? "done" : "in_progress";
  }

  function statusOf(ev) {
    return ev.manualStatus || stepStatus(ev);
  }

  function setManualStatus(ev, status) {
    ev.manualStatus = status !== stepStatus(ev) ? status : null;
  }

  /**
   * Check or uncheck one step in place.
   * Checking keeps a manual status that still disagrees with the steps, so a manually completed event
   * stays completed while the remaining steps are checked. Unchecking clears that override, so the
   * event follows the steps again. Unknown step ids are ignored.
   */
  function toggleStep(ev, stepId, done, now) {
    if (!ev.steps.some((s) => s.id === stepId)) return ev;
    const manual = done ? ev.manualStatus : null;
    ev.steps = ev.steps.map((s) => (s.id === stepId ? Object.assign({}, s, { done: !!done, updatedAt: now }) : s));
    ev.manualStatus = null;
    if (manual) setManualStatus(ev, manual);
    ev.updatedAt = now;
    return ev;
  }

  function normalizeTombstones(raw) {
    const tombstones = {};
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      Object.keys(raw)
        .sort()
        .forEach((id) => {
          if (id && time(raw[id])) tombstones[id] = raw[id];
        });
    }
    return tombstones;
  }

  function normalizeStep(s) {
    return {
      id: str(s.id) || uid(),
      title: str(s.title).trim() || "제목 없음",
      reward: str(s.reward),
      timing: str(s.timing),
      memo: str(s.memo),
      url: str(s.url),
      done: !!s.done,
      updatedAt: time(s.updatedAt),
    };
  }

  function normalizeEvent(e, tombstones) {
    const ev = {
      id: str(e.id) || uid(),
      name: str(e.name).trim() || "이름 없는 이벤트",
      sourceUrl: str(e.sourceUrl),
      manualStatus: null,
      steps: (Array.isArray(e.steps) ? e.steps : [])
        .filter((s) => s && typeof s === "object")
        .map(normalizeStep)
        .filter((s) => !(s.id in tombstones)),
      updatedAt: time(e.updatedAt),
    };
    const savedStatus = "manualStatus" in e ? e.manualStatus : e.status;
    if (savedStatus === "done" || savedStatus === "in_progress") setManualStatus(ev, savedStatus);
    return ev;
  }

  const isObjWithId = (x) => !!x && typeof x === "object" && typeof x.id === "string" && x.id !== "";
  const isPhoneLine = (l) =>
    isObjWithId(l) && Array.isArray(l.groups) && Array.isArray(l.items) && l.groups.every(isObjWithId) && l.items.every(isObjWithId);
  const phoneKey = (lineId, id) => lineId + "/" + id;

  function prunePhoneLine(line, tombstones) {
    const alive = (id) => !(phoneKey(line.id, id) in tombstones);
    const groups = line.groups.filter((g) => alive(g.id));
    const deadGroups = new Set(line.groups.filter((g) => !alive(g.id)).map((g) => g.id));
    const items = line.items.filter((it) => alive(it.id) && !deadGroups.has(it.groupId));
    return Object.assign({}, line, { groups, items });
  }

  function normalizePhoneItem(it) {
    const item = Object.assign({}, it, { amount: Number(it.amount) || 0, received: !!it.received });
    if ("cashed" in it) item.cashed = !!it.cashed;
    return item;
  }

  function normalizePhoneLine(l) {
    return Object.assign({}, l, {
      groups: l.groups.map((g) => Object.assign({}, g)),
      items: l.items.map(normalizePhoneItem),
      updatedAt: time(l.updatedAt),
    });
  }

  function normalizePhone(raw) {
    if (raw == null) return undefined;
    if (typeof raw !== "object" || !Array.isArray(raw.lines) || !raw.lines.every(isPhoneLine)) return null;
    const tombstones = normalizeTombstones(raw.tombstones);
    const lines = raw.lines
      .filter((l) => !(l.id in tombstones))
      .map((l) => prunePhoneLine(normalizePhoneLine(l), tombstones));
    return { lines, tombstones };
  }

  function extraKeys(raw) {
    const extra = {};
    Object.keys(raw).forEach((key) => {
      if (!CORE_KEYS.includes(key)) extra[key] = raw[key];
    });
    return extra;
  }

  function withPhone(state, phone) {
    if (phone) state.phone = phone;
    return state;
  }

  /** Keeps `phone` and any unknown top-level keys, so a newer client's data survives a round trip through this one. */
  function normalizeState(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.events)) return null;
    const phone = normalizePhone(raw.phone);
    if (phone === null) return null;
    const tombstones = normalizeTombstones(raw.tombstones);
    const events = raw.events
      .filter((e) => e && typeof e === "object")
      .map((e) => normalizeEvent(e, tombstones))
      .filter((ev) => !(ev.id in tombstones));
    return withPhone(
      Object.assign(extraKeys(raw), { version: DATA_VERSION, updatedAt: time(raw.updatedAt), events, tombstones }),
      phone
    );
  }

  function matchItems(targets, sources, nameOf) {
    const claimed = new Set();
    const pairs = new Map(sources.map((source) => [source, null]));
    const claim = (source, target) => {
      pairs.set(source, target);
      claimed.add(target);
    };
    sources.forEach((source) => {
      const target = targets.find((t) => t.id === source.id && !claimed.has(t));
      if (target) claim(source, target);
    });
    sources.forEach((source) => {
      if (pairs.get(source)) return;
      const target = targets.find((t) => nameOf(t) === nameOf(source) && !claimed.has(t));
      if (target) claim(source, target);
    });
    return pairs;
  }

  function unionBy(base, other, nameOf, mergePair) {
    const pairs = matchItems(base, other, nameOf);
    const partnerOf = new Map();
    pairs.forEach((target, source) => target && partnerOf.set(target, source));
    return base
      .map((item) => (partnerOf.has(item) ? mergePair(item, partnerOf.get(item)) : item))
      .concat(other.filter((item) => !pairs.get(item)));
  }

  function newerFirst(a, b) {
    return b.updatedAt > a.updatedAt ? [b, a] : [a, b];
  }

  function mergeStep(a, b) {
    const [newer] = newerFirst(a, b);
    return Object.assign({}, newer, { id: a.id, done: a.done || b.done });
  }

  function mergeEvent(a, b, alive) {
    const [newer, older] = newerFirst(a, b);
    const steps = unionBy(newer.steps.filter(alive), older.steps.filter(alive), (s) => s.title, mergeStep);
    const ev = Object.assign({}, newer, { id: a.id, steps });
    setManualStatus(ev, statusOf(ev));
    return ev;
  }

  function mergeTombstones(a, b) {
    const merged = {};
    Object.keys(Object.assign({}, a, b))
      .sort()
      .forEach((id) => {
        merged[id] = id in a && id in b ? Math.min(a[id], b[id]) : id in a ? a[id] : b[id];
      });
    return merged;
  }

  function mergePhoneItem(a, b) {
    const item = Object.assign({}, a, { received: a.received || b.received });
    if ("cashed" in a || "cashed" in b) item.cashed = !!(a.cashed || b.cashed);
    return item;
  }

  function mergePhoneLine(a, b) {
    const [newer, older] = newerFirst(a, b);
    const groups = unionBy(newer.groups, older.groups, (g) => g.id, (x) => x);
    const items = unionBy(newer.items, older.items, (it) => it.groupId + "\u0000" + (it.name || it.id), mergePhoneItem);
    return Object.assign({}, older, newer, { id: a.id, groups, items });
  }

  function mergePhone(server, local) {
    if (!server || !local) return server || local;
    const tombstones = mergeTombstones(server.tombstones, local.tombstones);
    const alive = (lines) => lines.filter((l) => !(l.id in tombstones)).map((l) => prunePhoneLine(l, tombstones));
    const lines = unionBy(alive(server.lines), alive(local.lines), (l) => l.number || l.id, mergePhoneLine);
    return { lines, tombstones };
  }

  /** Union of two states. `server` order and ids come first; nothing that exists on only one side is dropped unless tombstoned. */
  function mergeStates(server, local) {
    const tombstones = mergeTombstones(server.tombstones, local.tombstones);
    const alive = (item) => !(item.id in tombstones);
    const events = unionBy(server.events.filter(alive), local.events.filter(alive), (e) => e.name, (a, b) =>
      mergeEvent(a, b, alive)
    );
    return withPhone(
      Object.assign(extraKeys(local), extraKeys(server), {
        version: DATA_VERSION,
        updatedAt: Math.max(server.updatedAt, local.updatedAt),
        events,
        tombstones,
      }),
      mergePhone(server.phone, local.phone)
    );
  }

  function canonical(value) {
    return JSON.stringify(value, (key, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.keys(v)
            .sort()
            .reduce((o, k) => ((o[k] = v[k]), o), {})
        : v
    );
  }

  function content(state) {
    const rest = Object.assign({}, state);
    delete rest.version;
    delete rest.updatedAt;
    return rest;
  }

  function sameContent(x, y) {
    return canonical(content(x)) === canonical(content(y));
  }

  function phoneSeen(server, local) {
    if (!server) return true;
    if (!local) return !server.lines.length;
    const known = (id) => id in local.tombstones;
    return server.lines.every((sl) => {
      const ll = local.lines.find((l) => l.id === sl.id);
      if (!ll) return known(sl.id);
      return sl.items.every((it) => known(phoneKey(sl.id, it.id)) || ll.items.some((x) => x.id === it.id));
    });
  }

  function restoreDropped(server, local) {
    const missingKeys = Object.keys(extraKeys(server)).filter((key) => !(key in local));
    const phoneOk = phoneSeen(server.phone, local.phone);
    if (!missingKeys.length && phoneOk) return local;
    const restored = Object.assign({}, local);
    missingKeys.forEach((key) => (restored[key] = server[key]));
    if (!phoneOk) restored.phone = mergePhone(server.phone, local.phone);
    return restored;
  }

  /**
   * Decide one sync step. `server` is { rev, state|null } with state normalized.
   * Returns {} (nothing to do), { adopt, rev } (server already has everything), or { push, ifMatch }.
   * Same rev as last sync means the server has not moved, so local is a strict descendant and is pushed as is,
   * unless an older client stripped fields from local; those are restored from the server first.
   */
  function planSync(server, local, syncedRev, dirty, now) {
    if (!server.state) {
      return { push: local.updatedAt ? local : Object.assign({}, local, { updatedAt: now }), ifMatch: 0 };
    }
    if (server.rev === syncedRev) {
      const restored = restoreDropped(server.state, local);
      if (restored === local) return dirty ? { push: local, ifMatch: server.rev } : {};
      if (sameContent(restored, server.state)) return { adopt: server.state, rev: server.rev };
      return { push: Object.assign(restored, { updatedAt: now }), ifMatch: server.rev };
    }
    const merged = mergeStates(server.state, local);
    if (sameContent(merged, server.state)) return { adopt: server.state, rev: server.rev };
    return { push: Object.assign(merged, { updatedAt: now }), ifMatch: server.rev };
  }

  function parseBelowTenThousand(part) {
    const m = part.match(/^(?:(\d+(?:\.\d+)?)천)?(\d+(?:\.\d+)?)?$/);
    if (!m || !(m[1] || m[2])) return null;
    return parseFloat(m[1] || 0) * 1e3 + parseFloat(m[2] || 0);
  }

  function parseWon(text) {
    const s = String(text || "").replace(/[\s,]/g, "").replace(/^₩/, "").replace(/원$/, "");
    const m = s.match(/^(?:([^억만]+)억)?(?:([^억만]+)만)?([^억만]*)$/);
    if (!m || !(m[1] || m[2] || m[3])) return null;
    const [eok, man, rest] = [m[1], m[2], m[3]].map((part) => (part ? parseBelowTenThousand(part) : 0));
    if (eok == null || man == null || rest == null) return null;
    return Math.round(eok * 1e8 + man * 1e4 + rest);
  }

  function formatWon(n) {
    return n.toLocaleString("ko-KR") + "원";
  }

  const DATE_PATTERN = /(?<!\d)(1[0-2]|0?[1-9])\/([12]\d|3[01]|0?[1-9])(?!\d)(\s*까지)?/g;
  const RECEIVE_STEP = /수령|받기|확인/;
  const ANCHOR_MONTHS_BACK = 9;

  function datesIn(text) {
    return Array.from(text.matchAll(DATE_PATTERN), (m) => ({ month: Number(m[1]), isDeadline: !!m[3] }));
  }

  function payoutMonth(step) {
    const payout = (text) => datesIn(text).find((d) => !d.isDeadline);
    const date = payout(step.timing) || payout(step.title);
    return date ? date.month : null;
  }

  function firstMonthOf(ev) {
    for (const s of ev.steps) {
      const date = datesIn(s.timing)[0] || datesIn(s.title)[0];
      if (date) return date.month;
    }
    return null;
  }

  const monthIndex = (year, month) => year * 12 + month - 1;

  function firstIndexFrom(fromIndex, month) {
    return fromIndex + ((month - 1 - (fromIndex % 12) + 12) % 12);
  }

  function eventAnchor(ev, today) {
    const base = monthIndex(today.year, today.month) - ANCHOR_MONTHS_BACK;
    const first = firstMonthOf(ev);
    return first ? firstIndexFrom(base, first) : base;
  }

  /**
   * Won rewards per payout month: [{ year, month, expected, received, sources: [{ name, expected, received, entries: [{ eventId, stepId, title, expected, received }] }] }],
   * sorted, undated ({ year: null, month: null }) last.
   * Month: first M/D in timing (else title) that is not an "M/D까지" deadline.
   * Year: an event's first date falls within the 12 months from ANCHOR_MONTHS_BACK before `today`; later dates fall within the 12 months from there.
   * Received: the step is done and is a receive step (수령/받기/확인), not the action that earns the money.
   */
  function monthlyRewards(events, today) {
    const totals = new Map();
    const add = (key, ev, step, won, received) => {
      const t = totals.get(key) || { expected: 0, received: 0, sources: [] };
      let source = t.sources.find((x) => x.name === ev.name);
      if (!source) t.sources.push((source = { name: ev.name, expected: 0, received: 0, entries: [] }));
      [t, source].forEach((x) => {
        x.expected += won;
        if (received) x.received += won;
      });
      source.entries.push({ eventId: ev.id, stepId: step.id, title: step.title, expected: won, received: received ? won : 0 });
      totals.set(key, t);
    };
    events.forEach((ev) => {
      const anchor = eventAnchor(ev, today);
      ev.steps.forEach((s) => {
        const won = parseWon(s.reward);
        if (won == null) return;
        const month = payoutMonth(s);
        add(month ? firstIndexFrom(anchor, month) : null, ev, s, won, s.done && RECEIVE_STEP.test(s.title));
      });
    });
    return Array.from(totals, ([index, t]) =>
      Object.assign(index == null ? { year: null, month: null } : { year: Math.floor(index / 12), month: (index % 12) + 1 }, t)
    ).sort((a, b) => (a.year == null) - (b.year == null) || monthIndex(a.year, a.month) - monthIndex(b.year, b.month));
  }

  const MD = (n) => `(?<!\\d)(?<${n}m>1[0-2]|0?[1-9])\\/(?<${n}d>[12]\\d|3[01]|0?[1-9])(?!\\d)`;
  const DATE_MARK = new RegExp(
    "(?:" +
      [
        "(?<!\\d)(?<isoY>\\d{4})[-.]\\s?(?<isoM>\\d{1,2})[-.]\\s?(?<isoD>\\d{1,2})(?!\\d)",
        `${MD("s")}(?:\\s*~\\s*(?:${MD("e")}|(?<lastDay>말일)))?`,
        "(?<!\\d)(?<monthOnly>1[0-2]|[1-9])월\\s*(?<monthWord>중|까지)",
      ].join("|") +
      ")(?<until>\\s*까지)?",
    "g"
  );
  const PAYOUT_WORDS = /지급|쿠폰함|결제일|차감|입금|수령/;

  /**
   * Dates written in a step's text, in reading order, without years:
   * { kind: "date" | "deadline" | "range" | "month" | "monthEnd", month, day, year?, end?: { month, day } }.
   * `day` is a number, or "last" for 말일 / "M월까지". `year` only for YYYY-MM-DD and YYYY.MM.DD.
   */
  function dateMarks(text) {
    return Array.from(String(text || "").matchAll(DATE_MARK), (m) => {
      const g = m.groups;
      const until = !!g.until;
      if (g.isoY) return { kind: until ? "deadline" : "date", year: Number(g.isoY), month: Number(g.isoM), day: Number(g.isoD) };
      if (g.monthOnly) return g.monthWord === "중" ? { kind: "month", month: Number(g.monthOnly), day: null } : { kind: "monthEnd", month: Number(g.monthOnly), day: "last" };
      const start = { month: Number(g.sm), day: Number(g.sd) };
      if (g.em) return Object.assign({ kind: "range", end: { month: Number(g.em), day: Number(g.ed) } }, start);
      if (g.lastDay) return Object.assign({ kind: "range", end: { month: start.month, day: "last" } }, start);
      return Object.assign({ kind: until ? "deadline" : "date" }, start);
    });
  }

  const pad2 = (n) => String(n).padStart(2, "0");
  const ymOf = (index) => `${Math.floor(index / 12)}-${pad2((index % 12) + 1)}`;
  const daysIn = (index) => new Date(Date.UTC(Math.floor(index / 12), (index % 12) + 1, 0)).getUTCDate();

  function ymdOf(index, day) {
    const d = day === "last" ? daysIn(index) : day;
    return d >= 1 && d <= daysIn(index) ? `${ymOf(index)}-${pad2(d)}` : null;
  }

  const shortDate = (ymd) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}`;

  /**
   * Year for each mark of one text. The last mark falls within the 12 months from `anchor`;
   * earlier marks fall on or before the mark after them, as one text reads in date order ("11/30까지 사용 · 12/10 지급").
   */
  function markIndexes(marks, anchor) {
    const indexes = [];
    let next = null;
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i];
      const index = m.year ? monthIndex(m.year, m.month) : next == null ? firstIndexFrom(anchor, m.month) : next - (((next % 12) + 1 - m.month + 12) % 12);
      indexes[i] = index;
      next = index;
    }
    return indexes;
  }

  function markEntries(mark, index, text) {
    const month = ymOf(index);
    if (mark.kind === "month") return [{ date: null, month, label: `${mark.month}월 중` }];
    if (mark.kind === "range") {
      const endIndex = firstIndexFrom(index, mark.end.month);
      const start = ymdOf(index, mark.day);
      const end = ymdOf(endIndex, mark.end.day);
      if (!start || !end) return [];
      const range = { start, end };
      const label = `기간 ${shortDate(start)}~${shortDate(end)}`;
      return [
        { date: start, month, label, range },
        { date: end, month: ymOf(endIndex), label: "마감", range },
      ];
    }
    const date = ymdOf(index, mark.day);
    if (!date) return [];
    const label = mark.kind === "date" ? (PAYOUT_WORDS.test(text) ? "지급일" : "") : "마감";
    return [{ date, month, label }];
  }

  /**
   * Calendar entries for event steps, sorted by step order:
   * { date: "YYYY-MM-DD" | null, month: "YYYY-MM", kind: "event", title, sub, done, label, range?, ref: { eventId, stepId } }.
   * Dates come from the step's timing, else its title, else its memo. `date` is null for "M월 중" (label "M월 중").
   * Years follow monthlyRewards: the event's first M/D anchors it, see markIndexes for the rest.
   * `today` is "YYYY-MM-DD".
   */
  function eventCalendar(events, today) {
    const [year, month] = today.split("-").map(Number);
    return events.flatMap((ev) => {
      const anchor = eventAnchor(ev, { year, month });
      return ev.steps.flatMap((step) => {
        const text = [step.timing, step.title, step.memo].find((t) => dateMarks(t).length) || "";
        const marks = dateMarks(text);
        const indexes = markIndexes(marks, anchor);
        return marks.flatMap((mark, i) =>
          markEntries(mark, indexes[i], text).map((e) =>
            Object.assign(e, {
              kind: "event",
              title: `${ev.name} · ${step.title}`,
              sub: step.reward,
              done: step.done,
              ref: { eventId: ev.id, stepId: step.id },
            })
          )
        );
      });
    });
  }

  const api = {
    uid,
    emptyState,
    statusOf,
    setManualStatus,
    toggleStep,
    normalizeState,
    phoneKey,
    unionBy,
    mergeStates,
    planSync,
    parseWon,
    formatWon,
    monthlyRewards,
    dateMarks,
    eventCalendar,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TrackerModel = api;
})(typeof self !== "undefined" ? self : globalThis);
