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

  const api = {
    DATA_VERSION,
    uid,
    emptyState,
    stepStatus,
    statusOf,
    setManualStatus,
    normalizeState,
    mergeStates,
    planSync,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.TrackerModel = api;
})(typeof self !== "undefined" ? self : globalThis);
