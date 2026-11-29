(function (root) {
  "use strict";

  const DATA_VERSION = 2;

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

  function normalizeState(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.events)) return null;
    const tombstones = normalizeTombstones(raw.tombstones);
    const events = raw.events
      .filter((e) => e && typeof e === "object")
      .map((e) => normalizeEvent(e, tombstones))
      .filter((ev) => !(ev.id in tombstones));
    return { version: DATA_VERSION, updatedAt: time(raw.updatedAt), events, tombstones };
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

  /** Union of two states. `server` order and ids come first; nothing that exists on only one side is dropped unless tombstoned. */
  function mergeStates(server, local) {
    const tombstones = mergeTombstones(server.tombstones, local.tombstones);
    const alive = (item) => !(item.id in tombstones);
    const events = unionBy(server.events.filter(alive), local.events.filter(alive), (e) => e.name, (a, b) =>
      mergeEvent(a, b, alive)
    );
    return { version: DATA_VERSION, updatedAt: Math.max(server.updatedAt, local.updatedAt), events, tombstones };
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

  function sameContent(x, y) {
    return canonical([x.events, x.tombstones]) === canonical([y.events, y.tombstones]);
  }

  /**
   * Decide one sync step. `server` is { rev, state|null } with state normalized.
   * Returns {} (nothing to do), { adopt, rev } (server already has everything), or { push, ifMatch }.
   * Same rev as last sync means the server has not moved, so local is a strict descendant and is pushed as is.
   */
  function planSync(server, local, syncedRev, dirty, now) {
    if (!server.state) {
      return { push: local.updatedAt ? local : Object.assign({}, local, { updatedAt: now }), ifMatch: 0 };
    }
    if (server.rev === syncedRev) return dirty ? { push: local, ifMatch: server.rev } : {};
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

  /**
   * Won rewards per payout month: [{ year, month, expected, received }], sorted, undated ({ year: null, month: null }) last.
   * Month: first M/D in timing (else title) that is not an "M/D까지" deadline.
   * Year: an event's first date falls within the 12 months from ANCHOR_MONTHS_BACK before `today`; later dates fall within the 12 months from there.
   * Received: the step is done and is a receive step (수령/받기/확인), not the action that earns the money.
   */
  function monthlyRewards(events, today) {
    const totals = new Map();
    const add = (key, won, received) => {
      const t = totals.get(key) || { expected: 0, received: 0 };
      t.expected += won;
      if (received) t.received += won;
      totals.set(key, t);
    };
    events.forEach((ev) => {
      const first = firstMonthOf(ev);
      const anchor = first && firstIndexFrom(monthIndex(today.year, today.month) - ANCHOR_MONTHS_BACK, first);
      ev.steps.forEach((s) => {
        const won = parseWon(s.reward);
        if (won == null) return;
        const month = payoutMonth(s);
        add(month ? firstIndexFrom(anchor, month) : null, won, s.done && RECEIVE_STEP.test(s.title));
      });
    });
    return Array.from(totals, ([index, t]) =>
      Object.assign(index == null ? { year: null, month: null } : { year: Math.floor(index / 12), month: (index % 12) + 1 }, t)
    ).sort((a, b) => (a.year == null) - (b.year == null) || monthIndex(a.year, a.month) - monthIndex(b.year, b.month));
  }

  const api = {
    uid,
    emptyState,
    statusOf,
    setManualStatus,
    normalizeState,
    mergeStates,
    planSync,
    parseWon,
    formatWon,
    monthlyRewards,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TrackerModel = api;
})(typeof self !== "undefined" ? self : globalThis);
