(function () {
  "use strict";

  const STORAGE_KEY = "event-tracker:v1";
  const CORRUPT_KEY_PREFIX = STORAGE_KEY + ":corrupt-";
  const ALL = "all";
  const STATUS_LABEL = { in_progress: "진행 중", done: "완료" };
  const SYNC_URL = "https://event-tracker-sync.uhyun6907.workers.dev/data";
  const SYNC_KEY_STORAGE = "event-tracker:sync-key";
  const SYNC_REV_STORAGE = "event-tracker:sync-rev";
  const SYNC_DIRTY_STORAGE = "event-tracker:sync-dirty";

  const { uid, emptyState, statusOf, setManualStatus, normalizeState, planSync, parseWon, formatWon, phoneKey, toggleStep } =
    window.TrackerModel;
  const Phone = window.PhoneModel;

  const $ = (sel, root = document) => root.querySelector(sel);

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Normalize a user-entered URL. Returns { ok, value }. Empty input is ok. */
  function normalizeUrl(input) {
    const raw = String(input || "").trim();
    if (!raw) return { ok: true, value: "" };
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : "https://" + raw;
    try {
      const u = new URL(withScheme);
      if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, value: raw };
      if (!u.hostname || u.hostname.indexOf(".") === -1) return { ok: false, value: raw };
      return { ok: true, value: u.href };
    } catch (e) {
      return { ok: false, value: raw };
    }
  }

  /** Only allow http(s) links to be rendered as hrefs. */
  function safeHref(url) {
    if (!url) return "";
    try {
      const u = new URL(url);
      return u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
    } catch (e) {
      return "";
    }
  }

  function step(title, reward, timing, memo, url, done) {
    return { title, reward, timing, memo, url, done };
  }

  function seedState() {
    return normalizeState({
      events: [
        {
          id: uid(),
          name: "신한 SOL LINK 계좌개설",
          sourceUrl: "https://m.blog.naver.com/ica2710/224474865018",
          manualStatus: null,
          steps: [
            step(
              "SOL LINK 계좌 개설 + 1만원 혜택 신청",
              "1만 원",
              "다음달 10일 지급 (12/10)",
              "",
              "https://nssol.shinhan.com/link.html?pr_id=VU0001R0001F01&pid=GO0601H0001F08&evtMstNo=2609220703&evtType=19&jehyuCode=PLF1",
              false
            ),
            step("신규·휴면 퀴즈 (답 3번, 3번)", "주식 1주", "", "", "", false),
            step(
              "(선택) 올리브영 통장 (페이북 또는 땡겨요 경유)",
              "9천~1.2만 원 + 최대 11만 원",
              "",
              "월 사용 조건. 페이북 경유 9천 원, 땡겨요 경유 1.2만 원.",
              "",
              false
            ),
            step(
              "(선택) 적금 30만 원 + 럭키볼 응모",
              "럭키볼 10개 → 해피콘 1만 원",
              "12월까지 럭키볼 10개",
              "급여이체 혜택 노리면 보류",
              "https://nssol.shinhan.com/link.html?pr_id=SP1301H0012F01&evntSeq=10922",
              false
            ),
            step(
              "(선택) 체크카드 발급 + 3만 원 사용",
              "1만 원",
              "11/30까지",
              "",
              "https://nssol.shinhan.com/link.html?pr_id=VU0001R0001F01&pid=GO0601H0001F04&evtMstNo=2609170701&evtType=01&jehyuCode=PLF1&PID=CO0754S0016F02&SCREEN_TYPE=F",
              false
            ),
            step(
              "(선택) 100만 원 거래 이벤트",
              "매주 추첨",
              "",
              "",
              "https://nssol.shinhan.com/link.html?pr_id=VU0001R0001F01&pid=GO0601H0001F08&evtMstNo=2609220704&evtType=19&jehyuCode=S011",
              false
            ),
            step(
              "(선택) 입고 1원 이상 + 거래 500만 원",
              "3천 원~1천만 원",
              "",
              "채권형 ETF 인정, 수수료 0.01%",
              "https://open.shinhansec.com/m/event2/260720_sollink-tesla_mo/event.jsp",
              false
            ),
            step(
              "상품 페이지 (SOL 앱)",
              "",
              "",
              "앱에서만 열리는 상품 페이지",
              "https://nssol.shinhan.com/link.html?pr_id=PR1002S0011F01&prdGubun=1&prdCode=110007601",
              false
            ),
          ],
        },
        {
          id: uid(),
          name: "KB증권 마이데이터",
          sourceUrl: "",
          manualStatus: null,
          steps: [step("마이데이터 이벤트 참여", "", "", "", "", true)],
        },
        {
          id: uid(),
          name: "하나증권 국내주식 매수쿠폰",
          sourceUrl: "",
          manualStatus: null,
          steps: [step("매수 체결", "쿠폰 금액", "영업일 1일 이내 예수금 입금", "", "", true)],
        },
      ],
    });
  }

  function touch(item) {
    item.updatedAt = Date.now();
  }

  function changeSteps(ev, steps) {
    ev.steps = steps;
    ev.manualStatus = null;
    touch(ev);
  }

  function tombstone(id) {
    const t = Date.now();
    state.tombstones[id] = t;
    return t;
  }

  function parseState(json) {
    try {
      return normalizeState(JSON.parse(json));
    } catch (e) {
      return null;
    }
  }

  function backUpCorrupt(saved) {
    const existing = Object.keys(localStorage).find(
      (key) => key.startsWith(CORRUPT_KEY_PREFIX) && localStorage.getItem(key) === saved
    );
    if (existing) return existing;
    const key = CORRUPT_KEY_PREFIX + Date.now();
    try {
      localStorage.setItem(key, saved);
      return key;
    } catch (e) {
      return null;
    }
  }

  function load() {
    let saved;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return { state: emptyState(), problem: { kind: "unavailable" } };
    }
    if (saved == null) {
      const seeded = seedState();
      persist(seeded);
      return { state: seeded, problem: null };
    }
    const parsed = parseState(saved);
    if (parsed) return { state: parsed, problem: null };
    return { state: emptyState(), problem: { kind: "corrupt", backupKey: backUpCorrupt(saved) } };
  }

  let saveFailedNotified = false;
  function persist(s) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
      saveFailedNotified = false;
    } catch (e) {
      if (!saveFailedNotified) {
        saveFailedNotified = true;
        setTimeout(() => toast("저장 공간에 저장하지 못했어요"), 0);
      }
    }
  }

  const loaded = load();
  let state = loaded.state;

  let localChangeCount = 0;

  function saveLocalChange() {
    state.updatedAt = Date.now();
    persist(state);
    localChangeCount++;
    if (!readSyncKey()) return;
    setDirty(true);
    scheduleSync(800);
  }

  function commit() {
    saveLocalChange();
    render();
  }

  function getEvent(id) {
    return state.events.find((e) => e.id === id) || null;
  }

  const phoneLines = () => (state.phone ? state.phone.lines : []);
  const findLine = (id) => phoneLines().find((l) => l.id === id) || null;

  function phoneState() {
    if (!state.phone) state.phone = { lines: [], tombstones: {} };
    return state.phone;
  }

  function touchLine(line) {
    line.updatedAt = Date.now();
  }

  function decodePart(part) {
    try {
      return decodeURIComponent(part);
    } catch (e) {
      return part;
    }
  }

  const enc = encodeURIComponent;

  function parseRoute(hash) {
    const raw = hash.replace(/^#/, "");
    if (!raw.startsWith("/")) return raw ? { tab: "events", eventId: decodePart(raw), legacy: true } : { tab: "events" };
    const [name, id, sub] = raw.slice(1).split("/").map(decodePart);
    if (name === "event" && id) return { tab: "events", eventId: id };
    if (name === "phone" && id === "new") return { tab: "phone", view: "new" };
    if (name === "phone" && id) return { tab: "phone", lineId: id, view: sub === "edit" ? "edit" : "detail" };
    if (name === "phone") return { tab: "phone" };
    if (name === "monthly" || name === "calendar") return { tab: name };
    return { tab: "events" };
  }

  function hashOf(r) {
    if (r.tab === "monthly" || r.tab === "calendar") return "#/" + r.tab;
    if (r.tab === "phone") {
      if (r.view === "new") return "#/phone/new";
      return r.lineId ? `#/phone/${enc(r.lineId)}${r.view === "edit" ? "/edit" : ""}` : "#/phone";
    }
    return r.eventId ? "#/event/" + enc(r.eventId) : "#/events";
  }

  function parentOf(r) {
    if (r.eventId) return { tab: "events" };
    if (r.view === "edit") return { tab: "phone", lineId: r.lineId, view: "detail" };
    if (r.view) return { tab: "phone" };
    return null;
  }

  function currentView() {
    const r = parseRoute(location.hash);
    if (r.eventId && !getEvent(r.eventId)) return { tab: "events" };
    if (r.lineId && !findLine(r.lineId)) return { tab: "phone" };
    return r;
  }

  function selectedEvent() {
    const v = currentView();
    return v.eventId ? getEvent(v.eventId) : null;
  }

  function summarize(ev) {
    const total = ev.steps.length;
    const done = ev.steps.filter((s) => s.done).length;
    let earned = 0;
    let possible = 0;
    let numericCount = 0;
    const others = [];
    ev.steps.forEach((s) => {
      const reward = s.reward.trim();
      if (!reward) return;
      const won = parseWon(reward);
      if (won != null) {
        numericCount++;
        possible += won;
        if (s.done) earned += won;
      } else {
        others.push({ reward, done: s.done });
      }
    });
    return { total, done, earned, possible, numericCount, others };
  }

  const tabsEl = $("#tabs");
  const mainEl = $("#main");
  const backBtn = $("#backBtn");
  const appTitle = $("#appTitle");
  const addEventBtn = $("#addEventBtn");
  const tabbar = $("#tabbar");

  const ICONS = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    external:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>',
    trash:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
    download:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V9M7 14l5-5 5 5M5 4h14"/></svg>',
    sync: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/></svg>',
    key: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/></svg>',
    cloudOff:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M9 6.3A6 6 0 0 1 17.7 10H18a4 4 0 0 1 2.4 7.2M17 19H7a5 5 0 0 1-1.7-9.7"/></svg>',
  };

  function statusBadge(status) {
    return `<span class="badge ${status === "done" ? "badge-done" : "badge-progress"}">${STATUS_LABEL[status]}</span>`;
  }

  function progressHtml(sum) {
    const pct = sum.total ? Math.round((sum.done / sum.total) * 100) : 0;
    return `
      <div class="progress">
        <div class="progress-meta">
          <span>진행률 <strong>${sum.done}/${sum.total}</strong> 단계</span>
          <span>${pct}%</span>
        </div>
        <div class="progress-track" role="progressbar" aria-label="진행률" aria-valuemin="0" aria-valuemax="${sum.total}" aria-valuenow="${sum.done}" aria-valuetext="${sum.total}단계 중 ${sum.done}단계 완료">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
      </div>`;
  }

  let eventQuery = "";
  let eventFilter = "all";
  const FILTER_LABEL = { all: "전체", in_progress: "진행 중", done: "완료" };

  function eventSearchText(ev) {
    return [ev.name, ...ev.steps.flatMap((s) => [s.title, s.reward, s.timing, s.memo])].join(" ").toLowerCase();
  }

  function applyEventFilter() {
    const q = eventQuery.trim().toLowerCase();
    let shown = 0;
    document.querySelectorAll("[data-event-card]").forEach((card) => {
      const ok = (eventFilter === "all" || card.dataset.status === eventFilter) && (!q || (card.dataset.search || "").includes(q));
      card.hidden = !ok;
      if (ok) shown++;
    });
    document.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.filter === eventFilter));
    });
    const meta = document.getElementById("filterMeta");
    if (!meta) return;
    const filtering = !!q || eventFilter !== "all";
    meta.hidden = !filtering;
    meta.textContent = shown ? `${shown}개 표시` : "찾는 이벤트가 없어요";
  }

  function rewardHtml(sum, maxChips) {
    let html = "";
    if (sum.numericCount) {
      html += `
        <div class="money-line">
          <span>받은 리워드</span>
          <span class="money">${formatWon(sum.earned)}</span>
          <span class="money-total">/ 총 ${formatWon(sum.possible)}</span>
        </div>`;
    }
    if (sum.others.length) {
      const limit = maxChips || sum.others.length;
      const shown = sum.others.slice(0, limit);
      const rest = sum.others.length - shown.length;
      html += `
        <div class="chips">
          <span class="chip-label">${sum.numericCount ? "기타" : "리워드"}</span>
          ${shown
            .map(
              (o) =>
                `<span class="chip${o.done ? " is-done" : ""}">${o.done ? "✓ " : ""}${esc(o.reward)}${
                  o.done ? '<span class="visually-hidden"> (완료)</span>' : ""
                }</span>`
            )
            .join("")}
          ${rest > 0 ? `<span class="chip">+${rest}개</span>` : ""}
        </div>`;
    }
    return html ? `<div class="reward-summary">${html}</div>` : "";
  }


  function renderTabs() {
    const current = selectedEvent();
    const items = [{ id: ALL, name: "전체", status: null }].concat(
      state.events.map((ev) => ({ id: ev.id, name: ev.name, status: statusOf(ev) }))
    );
    tabsEl.innerHTML = items
      .map((ev) => {
        const selected = (current ? current.id : ALL) === ev.id;
        const dot = ev.status ? `<span class="tab-dot${ev.status === "done" ? " is-done" : ""}" aria-hidden="true"></span>` : "";
        return `<button type="button" class="tab" role="tab" aria-selected="${selected}" data-select="${esc(ev.id)}" data-focus="tab:${esc(ev.id)}" tabindex="${selected ? 0 : -1}">${dot}<span class="tab-label">${esc(ev.name)}</span></button>`;
      })
      .join("");
    const active = tabsEl.querySelector('[aria-selected="true"]');
    if (active) {
      const left = active.offsetLeft - 16;
      const right = active.offsetLeft + active.offsetWidth - tabsEl.clientWidth + 40;
      if (tabsEl.scrollLeft > left) tabsEl.scrollLeft = left;
      else if (tabsEl.scrollLeft < right) tabsEl.scrollLeft = right;
    }
  }

  function renderOverview() {
    if (!state.events.length) {
      return `
        <section class="empty">
          <img class="empty-icon" src="./icon-192.png" alt="" width="72" height="72" decoding="async">
          <h2>아직 등록된 이벤트가 없어요</h2>
          <p>참여 중인 은행·증권 이벤트를 추가하고<br>단계별로 체크해 보세요.</p>
          <button type="button" class="btn btn-primary" data-action="add-event">${ICONS.plus}<span>첫 이벤트 추가</span></button>
        </section>`;
    }

    let earned = 0;
    let possible = 0;
    let active = 0;
    let finished = 0;
    const cards = state.events
      .map((ev) => {
        const sum = summarize(ev);
        const status = statusOf(ev);
        earned += sum.earned;
        possible += sum.possible;
        if (status === "done") finished++;
        else active++;
        return `
          <button type="button" class="event-card${status === "done" ? " is-done" : ""}" data-select="${esc(ev.id)}" data-event-card data-status="${status}" data-search="${esc(eventSearchText(ev))}" data-focus="card:${esc(ev.id)}" aria-label="${esc(ev.name)}, ${STATUS_LABEL[status]}, ${sum.done}/${sum.total} 단계 완료. 자세히 보기">
            <div class="card-top">
              <h3 class="card-name">${esc(ev.name)}</h3>
              ${statusBadge(status)}
            </div>
            ${progressHtml(sum)}
            ${rewardHtml(sum, 4)}
          </button>`;
      })
      .join("");

    return `
      <section class="summary" aria-label="요약">
        <div class="summary-main">
          <p class="summary-label">받은 금액</p>
          <p class="summary-value">${earned.toLocaleString("ko-KR")}<small>원</small></p>
        </div>
        <dl class="summary-counts">
          <div><dt>진행 중</dt><dd>${active}개</dd></div>
          <div><dt>완료</dt><dd>${finished}개</dd></div>
        </dl>
      </section>
      <div class="list-tools">
        <label class="search-field">
          <span class="visually-hidden">이벤트 검색</span>
          <input id="eventSearch" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="이름, 리워드, 메모 검색" value="${esc(eventQuery)}" data-focus="event-search">
        </label>
        <div class="filters" role="group" aria-label="상태 필터">
          ${["all", "in_progress", "done"].map((id) => `<button type="button" data-filter="${id}" aria-pressed="${eventFilter === id ? "true" : "false"}">${FILTER_LABEL[id]}</button>`).join("")}
        </div>
        <p class="filter-meta" id="filterMeta" hidden></p>
      </div>
      ${possible ? `<p class="section-title">금액이 정해진 리워드 기준 · 총 ${formatWon(possible)} 중 ${formatWon(earned)} 달성</p>` : '<p class="section-title">이벤트</p>'}
      <div class="card-list">${cards}</div>`;
  }

  function renderStep(s, index) {
    const href = safeHref(s.url);
    const titleId = "st-" + s.id;
    const meta = [];
    if (s.reward.trim()) meta.push(`<span class="step-reward"><span class="visually-hidden">리워드 </span>${esc(s.reward)}</span>`);
    if (s.timing.trim()) meta.push(`<span class="step-timing"><span class="visually-hidden">시점 </span>${esc(s.timing)}</span>`);
    return `
      <li class="step${s.done ? " is-done" : ""}" id="step-${esc(s.id)}">
        <label class="check">
          <input type="checkbox" id="${titleId}-c" ${s.done ? "checked" : ""} data-toggle="${esc(s.id)}" data-focus="chk:${esc(s.id)}" aria-labelledby="${titleId}" aria-describedby="${titleId}-n">
          <span class="check-box">${ICONS.check}</span>
          <span class="visually-hidden" id="${titleId}-n">${index + 1}번째 단계 완료 표시</span>
        </label>
        <div class="step-body">
          <label class="step-title" id="${titleId}" for="${titleId}-c">${esc(s.title)}</label>
          ${meta.length ? `<p class="step-meta">${meta.join("")}</p>` : ""}
          ${s.memo.trim() ? `<div class="step-memo">${esc(s.memo)}</div>` : ""}
          ${
            href
              ? `<div class="step-actions"><a class="btn btn-outline btn-sm link-btn" href="${esc(href)}" target="_blank" rel="noopener noreferrer">링크 ${ICONS.external}</a></div>`
              : ""
          }
        </div>
        <button type="button" class="icon-btn step-more" data-step-menu="${esc(s.id)}" data-focus="menu:${esc(s.id)}" aria-label="${esc(s.title)} 단계 메뉴" aria-haspopup="dialog">${ICONS.more}</button>
      </li>`;
  }

  function renderDetail(ev) {
    const sum = summarize(ev);
    const status = statusOf(ev);
    const src = safeHref(ev.sourceUrl);
    const steps = ev.steps.length
      ? `<ol class="step-list">${ev.steps.map((s, i) => renderStep(s, i)).join("")}</ol>`
      : `<div class="empty empty-sm"><p>아직 단계가 없어요. 첫 단계를 추가해 보세요.</p></div>`;

    return `
      <section class="detail-head" aria-labelledby="detailName">
        <div class="detail-top">
          ${statusBadge(status)}
          <button type="button" class="btn btn-ghost btn-sm" data-action="edit-event" data-focus="edit-event">${ICONS.edit}<span>수정</span></button>
        </div>
        <h2 class="detail-name" id="detailName">${esc(ev.name)}</h2>
        ${progressHtml(sum)}
        ${rewardHtml(sum)}
        <div class="detail-links">
          <div class="segmented status-toggle" role="radiogroup" aria-label="상태">
            <input type="radio" id="dStatusP" name="dStatus" value="in_progress" data-status ${status === "in_progress" ? "checked" : ""} data-focus="status:p">
            <label for="dStatusP">진행 중</label>
            <input type="radio" id="dStatusD" name="dStatus" value="done" data-status ${status === "done" ? "checked" : ""} data-focus="status:d">
            <label for="dStatusD">완료</label>
          </div>
          ${src ? `<a class="btn btn-outline" href="${esc(src)}" target="_blank" rel="noopener noreferrer">원문 링크 ${ICONS.external}</a>` : ""}
        </div>
      </section>

      ${
        status === "done"
          ? `<section class="finish-banner" aria-labelledby="finishTitle">
        <p class="finish-title" id="finishTitle">완료된 이벤트예요</p>
        <p class="finish-text">마지막 리워드까지 받았다면 확인하고 이벤트를 삭제하세요.</p>
        <button type="button" class="btn btn-primary btn-block" data-action="finish-event" data-focus="finish-event">${ICONS.check}<span>마지막 리워드 확인 · 이벤트 삭제</span></button>
      </section>`
          : ""
      }

      <p class="section-title">단계 ${sum.total}개</p>
      ${steps}

      <div class="add-step-row">
        <button type="button" class="btn btn-primary btn-block" data-action="add-step" data-focus="add-step">${ICONS.plus}<span>단계 추가</span></button>
      </div>

      <div class="danger-zone">
        <button type="button" class="btn btn-danger-ghost" data-action="delete-event">${ICONS.trash}<span>이벤트 삭제</span></button>
      </div>`;
  }

  const won = (n) => `${Math.round(n || 0).toLocaleString("ko-KR")}원`;
  const man = (n) => {
    n = Math.round(n || 0);
    if (n < 10000) return won(n);
    const m = Math.floor(n / 10000);
    const r = n % 10000;
    return r === 0 ? `${m}만원` : `${m}만 ${r.toLocaleString("ko-KR")}원`;
  };
  const ymLabel = (ym) => (ym ? esc(String(ym).replace("-", ".")) : "-");
  const ymPlain = (ym) => (ym ? String(ym).replace("-", ".") : "-");
  const ymKo = (ym) => {
    if (!ym) return "-";
    const [y, m] = String(ym).split("-");
    return `${esc(y)}년 ${Number(m)}월`;
  };
  const dateKo = (d) => {
    const [y, m, day] = String(d).split("-");
    return `${esc(y)}년 ${Number(m)}월 ${Number(day)}일`;
  };
  const openLabel = (line) => (line.openDate ? dateKo(line.openDate) : ymKo(line.openMonth));
  const dot = (d) => {
    const [y, m, day] = String(d).split("-");
    return `${esc(y)}.${esc(m)}.${esc(day)}`;
  };
  const pct = (a, b) => (b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0);
  const today = () => Phone.seoulToday();
  const chevron =
    '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const openGroups = new Set();
  let showAllSchedule = false;
  const keptDue = new Set();

  function resetPhoneView() {
    showAllSchedule = false;
    keptDue.clear();
  }

  function portHtml(line, detail) {
    const p = Phone.portWindow(line, today());
    if (!p.openDate) {
      return `
        <div class="port port-missing">
          <p><b>개통일 일자 미입력 (${ymKo(p.openMonth)})</b></p>
          <p>개통일 일자를 입력하면 오늘 기준 몇 개월째인지${p.cliffMonths ? `와 ${p.cliffMonths}개월째 날짜(정상가 전환일)가` : "가"} 표시돼요.</p>
          ${detail ? `<a class="btn btn-ghost btn-sm" href="${hashOf({ tab: "phone", lineId: line.id, view: "edit" })}" data-go>개통일 입력</a>` : ""}
        </div>`;
    }
    const age = p.months < 0 ? `개통까지 D-${1 - p.day}` : `오늘 기준 ${p.months}개월째 (${p.day}일째)`;
    const openRow = `<p class="port-row"><span>개통일</span><b>${dot(p.openDate)}</b><em>${age}</em></p>`;
    if (!p.deadline) return `<div class="port port-plain">${openRow}</div>`;
    const passed = p.daysLeft <= 0;
    return `
      <div class="port${passed ? " is-passed" : ""}">
        ${openRow}
        <p class="port-row"><span>${p.cliffMonths}개월째</span><b>${dot(p.deadline)}</b><em>${passed ? "지남" : `D-${p.daysLeft}`}</em></p>
        <p class="port-note">${passed ? `${p.cliffMonths}개월째가 지나 정상가 요금이 나올 수 있어요.` : `${dot(p.deadline)}부터 정상가 → 그 전에 번호이동해야 해요.`}</p>
      </div>`;
  }

  function renderPhoneHome() {
    const lines = phoneLines();
    const cur = today().slice(0, 7);
    let sumRecv = 0, sumMax = 0, sumConf = 0, sumCost = 0;
    lines.forEach((l) => {
      const t = Phone.totals(l);
      sumRecv += t.received;
      sumMax += t.max;
      sumConf += t.confirmed;
      sumCost += t.planCost;
    });

    const cards = lines
      .map((l, idx) => {
        const t = Phone.totals(l);
        const nx = Phone.nextDeposit(l, cur);
        const ep = Phone.eventPeriod(l, today());
        const dueCount = Phone.activeItems(l).filter((it) => Phone.isDue(l, it, cur)).length;
        return `
        <a class="pcard line-card" href="${hashOf({ tab: "phone", lineId: l.id, view: "detail" })}" data-go data-focus="line:${esc(l.id)}">
          <div class="top">
            <div class="badge-num">${idx + 1}</div>
            <div>
              <div class="num">${esc(l.number || "번호 미입력")}</div>
              <div class="carrier">${esc(l.carrier || "통신사 미입력")}${l.openMonth ? ` · ${openLabel(l)} 개통` : ""}</div>
            </div>
            ${chevron}
          </div>
          ${portHtml(l, false)}
          ${ep ? `<div class="period-mini ${ep.ended ? "ended" : ""}">📅 <b>${dot(ep.start)} ~ ${dot(ep.end)}</b><span>${ep.status}</span></div>` : ""}
          <div class="kv-row">
            <div class="kv"><span>받은 금액</span><b class="ok">${won(t.received)}</b></div>
            <div class="kv"><span>남은 금액</span><b>${won(t.remaining)}</b></div>
            <div class="kv"><span>확정</span><b>${man(t.confirmed)}</b></div>
            <div class="kv"><span>최대</span><b>${man(t.max)}</b></div>
          </div>
          ${t.planCost > 0 ? `<div class="profit-line">총 요금 <b>${won(t.planCost)}</b> · 순수익 <b class="${t.net < 0 ? "neg" : "ok"}">${man(t.net)}</b></div>` : ""}
          <div class="bar"><i style="width:${pct(t.received, t.max)}%"></i></div>
          ${dueCount ? `<div class="next due-count">지금 체크할 항목 <b>${dueCount}개</b></div>` : ""}
          ${nx ? `<div class="next">다음 입금: <b>${ymLabel(nx.month)} · ${won(nx.amount)}</b></div>` : t.max > 0 ? '<div class="next">🎉 모든 리워드를 받았어요</div>' : ""}
        </a>`;
      })
      .join("");

    const empty = `
      <section class="empty empty-sm">
        <p>등록된 회선이 없어요.<br>회선을 추가하거나 핸드폰 리워드 앱의 백업을 가져오세요.</p>
        <button type="button" class="btn btn-ghost btn-block" data-act="load-defaults" data-focus="load-defaults">기본 회선 2개 불러오기</button>
      </section>`;

    return `
      <section class="hero">
        <div class="label">전체 ${lines.length}개 회선 · 받은 금액</div>
        <div class="big">${won(sumRecv)}</div>
        <div class="bar"><i style="width:${pct(sumRecv, sumMax)}%"></i></div>
        <div class="row">
          <div><span class="label">남은 금액</span><b>${won(sumMax - sumRecv)}</b></div>
          <div><span class="label">확정 / 최대</span><b>${man(sumConf)} / ${man(sumMax)}</b></div>
        </div>
        ${sumCost > 0 ? `<div class="hero-net">순수익 <b>${man(sumConf - sumCost)}</b> <span>(확정 − 총 요금 ${won(sumCost)})</span></div>` : ""}
      </section>
      <p class="section-title">내 회선</p>
      ${cards || empty}
      <a class="btn btn-primary btn-block" href="#/phone/new" data-go>${ICONS.plus}<span>회선 추가</span></a>
      <div class="footer-tools">
        <button class="btn btn-ghost btn-sm" type="button" data-act="phone-export">백업 내보내기</button>
        <button class="btn btn-ghost btn-sm" type="button" data-act="phone-import">백업 가져오기</button>
      </div>
      <p class="foot">핸드폰 리워드 앱 백업(JSON)을 그대로 가져올 수 있어요. 회선 데이터는 이벤트와 함께 저장·동기화돼요.</p>`;
  }

  function itemRow(g, it, where) {
    const focus = (kind) => `data-focus="${kind}:${where}:${esc(it.id)}"`;
    return `
        <div class="item ${it.received ? "got" : ""}"${where === "g" ? ` id="phone-item-${esc(it.id)}"` : ""}>
          <div class="iname"><b>${esc(it.name)}</b><span>${ymLabel(it.month)}${it.when ? " · " + esc(it.when) : ""} · ${won(it.amount)}</span></div>
          <div class="checks">
            <label class="chk"><input type="checkbox" data-act="recv" data-item="${esc(it.id)}" ${focus("recv")} ${it.received ? "checked" : ""} ${g.excluded ? "disabled" : ""}><em>받음</em></label>
            ${g.cash ? `<label class="chk cash"><input type="checkbox" data-act="cash" data-item="${esc(it.id)}" ${focus("cash")} ${it.cashed ? "checked" : ""} ${g.excluded ? "disabled" : ""}><em>현금전환</em></label>` : ""}
          </div>
        </div>`;
  }

  function renderLineDetail(line) {
    const t = Phone.totals(line);
    const cur = today().slice(0, 7);
    const groupOf = (it) => Phone.groupOf(line, it);

    const rows = Phone.schedule(line);
    const windowed = showAllSchedule ? { start: 0, rows } : Phone.scheduleWindow(rows, cur, 9);
    const visible = windowed.rows;
    const schedHtml = visible
      .map((r) => {
        let st;
        if (r.got >= r.total) st = '<span class="status done">완료</span>';
        else if (r.got > 0) st = '<span class="status part">일부</span>';
        else if (r.month < cur) st = '<span class="status late">확인 필요</span>';
        else st = '<span class="status plan">예정</span>';
        const chips = r.items
          .map((it) => {
            const g = groupOf(it);
            const cash = g.cash && it.cashed ? " · 전환" : "";
            return `<span class="pchip ${it.received ? "ok" : ""}">${it.received ? "✓ " : ""}${esc(g.name || it.name)} ${(it.amount / 1000).toLocaleString("ko-KR")}천${cash}</span>`;
          })
          .join("");
        const cls = [r.month === cur ? "current" : "", r.got >= r.total ? "done" : ""].join(" ");
        return `<li class="${cls}">
          <div class="m">${ymLabel(r.month)}${r.month === cur ? "<small>이번 달</small>" : ""}</div>
          <div class="sched-chips">${chips}</div>
          <div class="amt">${won(r.total)}<small>${st} ${r.got > 0 && r.got < r.total ? won(r.got) : ""}</small></div>
        </li>`;
      })
      .join("");
    const moreBtn =
      rows.length > visible.length || showAllSchedule
        ? `<button class="btn btn-ghost btn-sm sched-more" type="button" data-act="toggle-sched" data-focus="toggle-sched">${showAllSchedule ? "접기" : `전체 ${rows.length}개월 보기 (${ymLabel(rows[rows.length - 1].month)}까지)`}</button>`
        : "";

    const groupsHtml = line.groups
      .map((g) => {
        const its = line.items.filter((i) => i.groupId === g.id);
        if (!its.length) return "";
        const gTotal = its.reduce((s, i) => s + i.amount, 0);
        const gGot = its.filter((i) => i.received).reduce((s, i) => s + i.amount, 0);
        const key = line.id + ":" + g.id;
        const isOpen = openGroups.has(key) || (!openGroups.has("init:" + key) && its.length <= 6);
        const firstMonth = its.reduce((m, i) => (i.month && (!m || i.month < m) ? i.month : m), "");
        const excludeTitle = g.excludedLabel
          ? `${esc(g.excludedLabel)} → ${esc(g.name)} 제외`
          : `${firstMonth ? `${ymKo(firstMonth)} 첫 입금이 없으면 → ` : ""}${esc(g.name)} 전체 제외`;
        const exclude = g.excludable
          ? `
        <label class="switch-row">
          <p><b>${excludeTitle}</b>켜면 합계·월별 일정에서 빠집니다.</p>
          <input class="switch" type="checkbox" data-act="exclude" data-group="${esc(g.id)}" data-focus="exclude:${esc(g.id)}" ${g.excluded ? "checked" : ""}>
        </label>`
          : "";
        return `
        <details class="group ${g.excluded ? "excluded" : ""}" data-key="${esc(key)}" ${isOpen ? "open" : ""}>
          <summary>
            <div class="gtitle"><b>${esc(g.name)}${g.uncertain ? '<span class="tag unsure">불확실</span>' : ""}${g.cash ? '<span class="tag cash">현금전환</span>' : ""}${g.excluded && g.excludedLabel ? `<span class="tag forfeit">${esc(g.excludedLabel)}</span>` : ""}</b>
              <span>${esc(g.summary || "")}</span></div>
            <div class="gsum"><b>${won(gGot)}</b>/ ${won(gTotal)}</div>
          </summary>
          <div class="gbody">
            ${g.desc ? `<div class="howto">${esc(g.desc)}</div>` : ""}
            ${exclude}
            ${g.excluded ? `<div class="note-excluded">${esc(g.excludedLabel || "제외됨")} — 합계와 월별 일정에 포함되지 않아요.</div>` : ""}
            ${its.map((it) => itemRow(g, it, "g")).join("")}
          </div>
        </details>`;
      })
      .join("");

    const due = Phone.activeItems(line).filter((it) => keptDue.has(it.id) || Phone.isDue(line, it, cur));
    due.forEach((it) => keptDue.add(it.id));
    const dueHtml = due.length
      ? `
      <section class="pcard due">
        <h2>지금 체크할 항목 <span class="due-count-badge">${due.length}</span></h2>
        ${due.map((it) => itemRow(groupOf(it), it, "due")).join("")}
      </section>`
      : "";

    const cautions = (line.cautions || []).filter(Boolean);
    const excludedNames = line.groups.filter((g) => g.excluded).map((g) => g.name).join(", ");

    const ep = Phone.eventPeriod(line, today());
    const periodHtml = ep
      ? `
      <section class="pcard period ${ep.ended ? "ended" : ""}" id="line-period">
        <h2>📅 이벤트 기간</h2>
        <div class="period-range">
          <div><span>개통일</span><b>${dot(ep.start)}</b></div>
          <i aria-hidden="true">→</i>
          <div><span>이벤트 종료</span><b>${dot(ep.end)}</b></div>
        </div>
        <div class="period-status">${ep.status}<small>총 ${ep.total}일 · ${ep.elapsed}일째</small></div>
        <div class="bar"><i style="width:${pct(ep.elapsed, ep.total)}%"></i></div>
        ${ep.note ? `<div class="period-note">${esc(ep.note)}</div>` : ""}
      </section>`
      : "";

    return `
      <section class="pcard">
        <h2>${Number(line.cliffMonths) > 0 ? "개통일 · 번호이동" : "개통일"}</h2>
        ${portHtml(line, true)}
      </section>
      ${periodHtml}
      ${dueHtml}
      <section class="pcard">
        <h2>회선 정보</h2>
        <dl class="info-grid">
          <dt>번호</dt><dd>${line.number ? `<span class="copy-line"><span>${esc(line.number)}</span><button type="button" class="text-btn" data-act="copy-number">복사</button></span>` : "-"}</dd>
          <dt>통신사</dt><dd>${esc(line.carrier || "-")}</dd>
          <dt>개통</dt><dd>${line.openDate ? dateKo(line.openDate) : `개통일 일자 미입력 (${ymKo(line.openMonth)})`} 개통${line.openNote ? ` (${esc(line.openNote)})` : ""}</dd>
          <dt>요금제</dt><dd>${esc(line.plan || "-")}</dd>
          <dt>월 요금</dt><dd><span class="fee-main">${line.fee ? won(line.fee) : "-"}</span>${line.feeDiscount ? `<span class="fee-alt">추가회선 할인 시 ${won(line.feeDiscount)}</span>` : ""}</dd>
        </dl>
        ${line.memo ? `<div class="memo">${esc(line.memo)}</div>` : ""}
      </section>

      ${cautions.length ? `<section class="pcard caution"><h2>⚠️ 주의사항</h2><ul>${cautions.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></section>` : ""}

      <section class="pcard">
        <h2>리워드 합계</h2>
        <div class="totals">
          <div class="total confirmed"><span>확정</span><b>${man(t.confirmed)}</b><small>${won(t.confirmed)}</small></div>
          <div class="total"><span>최대</span><b>${man(t.max)}</b><small>${won(t.max)}</small></div>
          <div class="total received"><span>받은 금액</span><b>${won(t.received)}</b><small>${pct(t.received, t.max)}%</small></div>
          <div class="total remaining"><span>남은 금액</span><b>${won(t.remaining)}</b><small>미수령</small></div>
          ${
            t.planCost > 0
              ? `<div class="total cost"><span>총 요금</span><b>${won(t.planCost)}</b><small>${won(line.fee)} × ${t.planMonths}개월</small></div>
          <div class="total net ${t.net < 0 ? "neg" : ""}"><span>순수익</span><b>${man(t.net)}</b><small>확정 − 총 요금</small></div>`
              : ""
          }
          ${t.cashTotal > 0 ? `<div class="total wide"><span>현금전환 완료</span><b>${won(t.cashed)} / ${won(t.cashTotal)}</b></div>` : ""}
        </div>
        <div class="bar"><i style="width:${pct(t.received, t.max)}%"></i></div>
        ${t.hasExcluded ? `<div class="note-excluded">${esc(excludedNames)} 제외됨 → 최대 ${man(t.max)} (원래 ${man(t.all)})</div>` : ""}
      </section>

      <p class="section-title">월별 입금 예정</p>
      <section class="pcard">
        ${rows.length ? `${windowed.start > 0 ? `<p class="sched-note">앞 ${windowed.start}개월은 접혀 있어요.</p>` : ""}<ul class="sched">${schedHtml}</ul>${moreBtn}` : '<p class="empty-note">일정이 없어요.</p>'}
      </section>

      <p class="section-title">리워드 항목</p>
      ${groupsHtml || '<div class="pcard empty-note">리워드 항목이 없어요. 편집에서 추가하세요.</div>'}

      <div class="btn-row">
        <a class="btn btn-ghost" href="${hashOf({ tab: "phone", lineId: line.id, view: "edit" })}" data-go>${ICONS.edit}<span>편집</span></a>
        <button class="btn btn-danger-ghost" type="button" data-act="delete-line" data-line="${esc(line.id)}">${ICONS.trash}<span>삭제</span></button>
      </div>`;
  }

  const MAX_REPEAT = 60;

  function rewardDraftHtml() {
    return `
      <div class="reward-draft">
        <button type="button" class="btn btn-danger-ghost btn-sm rm" data-act="rm-draft" aria-label="이 항목 삭제">삭제</button>
        <label class="pfield"><span>리워드 이름</span><input name="r-name" placeholder="예: 웰컴 상품권" required></label>
        <div class="grid2">
          <label class="pfield"><span>금액(원)</span><input name="r-amount" type="number" inputmode="numeric" min="0" step="100" placeholder="10000" required></label>
          <label class="pfield"><span>시작 월</span><input name="r-month" type="month" required></label>
        </div>
        <div class="grid2">
          <label class="pfield"><span>반복 (개월 수)</span><input name="r-repeat" type="number" inputmode="numeric" min="1" max="${MAX_REPEAT}" value="1"></label>
          <label class="pfield"><span>받는 방법 / 메모</span><input name="r-desc" placeholder="선택"></label>
        </div>
        <div class="flags">
          <label class="flag"><input type="checkbox" name="r-cash"> 현금전환 체크</label>
          <label class="flag"><input type="checkbox" name="r-unsure"> 불확실 (최대에만 포함)</label>
        </div>
      </div>`;
  }

  function renderLineForm(line) {
    const v = line || { number: "", carrier: "", openMonth: today().slice(0, 7), openDate: "", eventEnd: "", eventEndNote: "", openNote: "", plan: "", fee: "", feeDiscount: "", memo: "", cautions: [], groups: [], items: [] };

    const existing = (v.groups || [])
      .map((g) => {
        const its = v.items.filter((i) => i.groupId === g.id);
        const sum = its.reduce((s, i) => s + i.amount, 0);
        return `<div class="existing" data-group="${esc(g.id)}">
          <div><b>${esc(g.name)}</b><span>${its.length}개 · ${won(sum)}</span></div>
          <button type="button" class="btn btn-danger-ghost btn-sm" data-act="rm-group">삭제</button>
        </div>`;
      })
      .join("");

    const cancel = line ? hashOf({ tab: "phone", lineId: line.id, view: "detail" }) : "#/phone";
    return `
      <form id="lineForm" autocomplete="off" novalidate>
        <section class="pcard">
          <h2>기본 정보</h2>
          <label class="pfield"><span>번호 *</span><input name="number" type="tel" inputmode="tel" placeholder="010-0000-0000" value="${esc(v.number)}" required></label>
          <label class="pfield"><span>통신사</span><input name="carrier" placeholder="예: ○○모바일" value="${esc(v.carrier)}"></label>
          <div class="grid2">
            <label class="pfield"><span>개통일 (연-월-일)</span><input name="openDate" type="date" value="${esc(v.openDate || "")}"></label>
            <label class="pfield"><span>개통월 (일자를 모를 때만)</span><input name="openMonth" type="month" value="${esc(v.openMonth || "")}"></label>
          </div>
          <label class="pfield"><span>정상가 전환 (개통 후 몇 개월째부터 비싼 요금, 비우면 없음)</span><input name="cliffMonths" type="number" inputmode="numeric" min="1" max="60" placeholder="예: 7" value="${esc(v.cliffMonths || "")}"></label>
          <p class="help">개통일을 넣으면 오늘 기준 몇 개월째인지 표시돼요. 정상가 전환 개월 수도 넣으면 그 날짜와 "그 전에 번호이동" 안내가 나와요.</p>
          <div class="grid2">
            <label class="pfield"><span>이벤트 종료일 (비우면 마지막 리워드 달 말일)</span><input name="eventEnd" type="date" value="${esc(v.eventEnd || "")}"></label>
            <label class="pfield"><span>종료일 메모</span><input name="eventEndNote" placeholder="예: 번호이동 마감" value="${esc(v.eventEndNote || "")}"></label>
          </div>
          <label class="pfield"><span>개통 메모</span><input name="openNote" placeholder="예: 이벤트 가입" value="${esc(v.openNote || "")}"></label>
          <label class="pfield"><span>요금제</span><input name="plan" placeholder="예: LTE 10GB" value="${esc(v.plan || "")}"></label>
          <div class="grid2">
            <label class="pfield"><span>월 요금(원)</span><input name="fee" type="number" inputmode="numeric" min="0" value="${esc(v.fee)}"></label>
            <label class="pfield"><span>할인 시 요금(원)</span><input name="feeDiscount" type="number" inputmode="numeric" min="0" placeholder="선택" value="${esc(v.feeDiscount)}"></label>
          </div>
          <label class="pfield"><span>메모</span><textarea name="memo" placeholder="자유 메모">${esc(v.memo || "")}</textarea></label>
          <label class="pfield"><span>주의사항 (한 줄에 하나)</span><textarea name="cautions" placeholder="예: 요금제 변경 금지">${esc((v.cautions || []).join("\n"))}</textarea></label>
        </section>

        ${existing ? `<section class="pcard"><h2>기존 리워드</h2><p class="help">삭제하면 해당 그룹의 체크 기록도 함께 지워집니다 (저장 시 반영).</p>${existing}</section>` : ""}

        <section class="pcard">
          <h2>리워드 추가</h2>
          <p class="help">반복 개월 수를 넣으면 시작 월부터 매달 항목이 만들어지고, 각각 받음 체크를 할 수 있어요.</p>
          <div id="drafts">${line ? "" : rewardDraftHtml()}</div>
          <button type="button" class="btn btn-ghost btn-block" data-act="add-draft">${ICONS.plus}<span>리워드 항목 추가</span></button>
        </section>

        <div class="btn-row">
          <a class="btn btn-ghost" href="${cancel}" data-go data-back>취소</a>
          <button class="btn btn-primary" type="submit">저장</button>
        </div>
      </form>`;
  }

  function submitLineForm(form, id) {
    const fd = new FormData(form);
    const number = String(fd.get("number") || "").trim();
    if (!number) {
      toast("번호를 입력하세요");
      form.elements.number.focus();
      return;
    }

    const openDate = String(fd.get("openDate") || "");
    const openMonth = openDate ? openDate.slice(0, 7) : String(fd.get("openMonth") || "");

    const drafts = [];
    for (const d of form.querySelectorAll(".reward-draft")) {
      const name = d.querySelector('[name="r-name"]').value.trim();
      const amount = Phone.parseMoney(d.querySelector('[name="r-amount"]').value);
      const month = d.querySelector('[name="r-month"]').value || openMonth || today().slice(0, 7);
      const repeatInput = d.querySelector('[name="r-repeat"]');
      const repeat = repeatInput.value.trim() === "" ? 1 : Number(repeatInput.value);
      if (amount == null) {
        toast("금액은 0보다 큰 숫자로 입력하세요");
        d.querySelector('[name="r-amount"]').focus();
        return;
      }
      if (!name && !amount) continue;
      if (!name || !amount) {
        toast("리워드 이름과 금액을 입력하세요");
        (name ? d.querySelector('[name="r-amount"]') : d.querySelector('[name="r-name"]')).focus();
        return;
      }
      if (!Number.isInteger(repeat) || repeat < 1 || repeat > MAX_REPEAT) {
        toast(`반복 개월 수는 1~${MAX_REPEAT} 사이 정수로 입력하세요`);
        repeatInput.focus();
        return;
      }
      drafts.push({ name, amount, month, repeat, desc: d.querySelector('[name="r-desc"]').value.trim(),
        cash: d.querySelector('[name="r-cash"]').checked, uncertain: d.querySelector('[name="r-unsure"]').checked });
    }

    const cliffMonths = Phone.parseCliffMonths(fd.get("cliffMonths"));
    if (cliffMonths == null) {
      toast("정상가 전환은 1에서 60 사이의 정수로 입력하거나 비워 두세요");
      form.elements.cliffMonths.focus();
      return;
    }
    const fee = Phone.parseMoney(fd.get("fee"));
    if (fee == null) {
      toast("월 요금은 0 이상의 숫자로 입력하세요");
      form.elements.fee.focus();
      return;
    }
    const feeDiscount = Phone.parseMoney(fd.get("feeDiscount"));
    if (feeDiscount == null) {
      toast("할인 요금은 0 이상의 숫자로 입력하세요");
      form.elements.feeDiscount.focus();
      return;
    }
    const eventEnd = String(fd.get("eventEnd") || "");
    const dateError = Phone.lineDateError(openDate, openMonth, eventEnd);
    if (dateError) {
      toast(dateError);
      (form.elements.eventEnd || form.elements.openDate).focus();
      return;
    }

    const existing = id ? findLine(id) : null;
    const line = existing ? existing : { id: uid(), groups: [], items: [] };
    line.number = number;
    line.carrier = String(fd.get("carrier") || "").trim();
    line.openDate = openDate;
    line.openMonth = openMonth;
    line.eventEnd = eventEnd;
    line.eventEndNote = String(fd.get("eventEndNote") || "").trim();
    line.openNote = String(fd.get("openNote") || "").trim();
    line.plan = String(fd.get("plan") || "").trim();
    line.cliffMonths = cliffMonths;
    line.fee = fee;
    line.feeDiscount = feeDiscount;
    line.memo = String(fd.get("memo") || "").trim();
    line.cautions = String(fd.get("cautions") || "").split("\n").map((s) => s.trim()).filter(Boolean);

    const removed = [...form.querySelectorAll(".existing.removed")].map((el) => el.dataset.group);
    if (removed.length) {
      const tombstones = phoneState().tombstones;
      const now = Date.now();
      line.items.filter((i) => removed.includes(i.groupId)).forEach((i) => (tombstones[phoneKey(line.id, i.id)] = now));
      removed.forEach((gid) => (tombstones[phoneKey(line.id, gid)] = now));
      line.groups = line.groups.filter((g) => !removed.includes(g.id));
      line.items = line.items.filter((i) => !removed.includes(i.groupId));
    }

    for (const { name, amount, month, repeat, desc, cash, uncertain } of drafts) {
      const gid = "g-" + uid();
      line.groups.push({
        id: gid, name, desc, cash, uncertain, excludable: uncertain, excluded: false,
        summary: repeat > 1 ? `월 ${won(amount)} × ${repeat}개월 (${ymPlain(month)} ~ ${ymPlain(Phone.addMonths(month, repeat - 1))})` : `${won(amount)} · ${ymPlain(month)}`,
      });
      for (let i = 0; i < repeat; i++) {
        const it = { id: uid(), groupId: gid, name: repeat > 1 ? `${name} ${i + 1}/${repeat}` : name, amount, month: Phone.addMonths(month, i), received: false };
        if (cash) it.cashed = false;
        line.items.push(it);
      }
    }

    touchLine(line);
    if (!existing) phoneState().lines.push(line);
    saveLocalChange();
    toast("저장했어요");
    go(hashOf({ tab: "phone", lineId: line.id, view: "detail" }), { replace: true, allowDirty: true });
  }

  function onPhoneChange(el, v) {
    const line = v.view === "detail" && findLine(v.lineId);
    const act = el.dataset.act;
    if (!line || !act) return;
    if (act === "recv" || act === "cash") {
      const it = line.items.find((i) => i.id === el.dataset.item);
      if (!it) return;
      if (act === "recv") {
        it.received = el.checked;
        if (!el.checked && "cashed" in it) it.cashed = false;
      } else {
        it.cashed = el.checked;
        if (el.checked) it.received = true;
      }
    } else if (act === "exclude") {
      const g = line.groups.find((x) => x.id === el.dataset.group);
      if (!g) return;
      g.excluded = el.checked;
      toast(el.checked ? `${g.name} 제외 — 합계에서 빠졌어요` : `${g.name} 다시 포함`);
    } else return;
    touchLine(line);
    const topBefore = el.getBoundingClientRect().top;
    const focusKey = el.dataset.focus;
    commit();
    const same = focusKey && mainEl.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`);
    if (same) window.scrollBy(0, same.getBoundingClientRect().top - topBefore);
  }

  async function deleteLine(line) {
    const ok = await confirmAction(`${line.number} 회선을 삭제할까요?`, "체크 기록도 함께 지워져요. 삭제한 직후 몇 초 동안 실행 취소할 수 있고, 그 다음엔 다른 기기에서도 함께 삭제돼요.");
    if (!ok) return;
    const phone = phoneState();
    const index = phone.lines.findIndex((l) => l.id === line.id);
    const t = Date.now();
    phone.tombstones[line.id] = t;
    phone.lines = phone.lines.filter((l) => l.id !== line.id);
    saveLocalChange();
    go("#/phone", { replace: true });
    offerUndo("회선을 삭제했어요", () => {
      const current = phoneState();
      if (current.tombstones[line.id] === t) delete current.tombstones[line.id];
      if (!findLine(line.id)) current.lines.splice(Math.min(Math.max(index, 0), current.lines.length), 0, line);
      saveLocalChange();
      go(hashOf({ tab: "phone", lineId: line.id, view: "detail" }));
    });
  }

  function addPhoneLines(lines) {
    const result = Phone.importLines(state.phone || { lines: [], tombstones: {} }, lines, Date.now());
    state = normalizeState(Object.assign({}, state, { phone: result.phone }));
    saveLocalChange();
    return result;
  }

  async function loadDefaultLines() {
    const lines = Phone.defaultLines();
    const ok = await confirmAction(
      "기본 회선 2개를 불러올까요?",
      `${lines.map((l) => `${l.carrier} ${l.number}`).join("\n")}\n회선과 리워드 항목을 추가해요. 받음 체크는 모두 비어 있어요.`,
      "불러오기"
    );
    if (!ok) return;
    addPhoneLines(lines);
    go("#/phone", { replace: true });
    toast("기본 회선 2개를 불러왔어요");
  }

  async function importPhoneBackup(lines) {
    const ok = await confirmAction(
      "핸드폰 백업을 불러올까요?",
      `회선 ${lines.length}개를 불러옵니다.\n같은 회선은 백업 내용(받음·현금전환 체크 포함)으로 바뀌고, 백업에 없는 회선과 항목은 그대로 남아요.`,
      "불러오기"
    );
    if (!ok) return;
    const { added, updated } = addPhoneLines(lines);
    go("#/phone", { replace: true });
    toast(`핸드폰 백업을 불러왔어요 (추가 ${added} · 갱신 ${updated})`);
  }

  function exportPhoneBackup() {
    downloadJson(`phone-reward-tracker-${today()}.json`, { version: Phone.VERSION, lines: phoneLines() }, "핸드폰 리워드 백업");
  }

  function renderMonthly() {
    const rows = Phone.monthlyBoard(state.events, phoneLines(), today());
    if (!rows.length) {
      return `
        <section class="empty">
          <h2>아직 받을 보상이 없어요</h2>
          <p>이벤트 단계에 금액을 적거나 핸드폰 회선을 추가하면<br>받는 달 기준으로 모아 보여 드려요.</p>
        </section>`;
    }
    const sum = (key) => rows.reduce((s, r) => s + r[key], 0);
    const netClass = (net) => (net < 0 ? "neg" : "ok");
    const item = (href, attrs, kind, name, amount, tone) => `
      <li><a class="month-item" href="${href}" ${attrs} data-go>
        <span class="item-kind">${kind}</span><span class="item-name">${esc(name)}</span><span class="item-amount ${tone}">${amount}</span>
      </a></li>`;
    const rewardItem = (kind, e) =>
      item(
        e.itemId ? hashOf({ tab: "phone", lineId: e.lineId, view: "detail" }) : hashOf({ tab: "events", eventId: e.eventId }),
        e.itemId
          ? `data-reveal="phone-item-${esc(e.itemId)}" data-open-group="${esc(e.lineId + ":" + e.groupId)}"`
          : `data-reveal="step-${esc(e.stepId)}"`,
        kind,
        e.title,
        e.uncertain ? `+${formatWon(e.uncertain)}` : formatWon(e.expected),
        e.received ? "is-received" : "is-pending"
      );
    const costItem = (c) => item(hashOf({ tab: "phone", lineId: c.lineId, view: "detail" }), "", "요금", c.name, `−${formatWon(c.fee)}`, "is-cost");
    const monthItems = (r) => [
      ...r.sources.flatMap((s) => s.entries.map((e) => rewardItem(s.kind === "phone" ? "핸드폰" : "이벤트", e))),
      ...r.costs.filter((c) => c.fee > 0).map(costItem),
    ];
    const hasCosts = rows.some((r) => r.costs.length);
    const totalNet = sum("expected") - sum("cost");
    const list = rows
      .map((r) => {
        const key = "month:" + (r.month || "none");
        const isOpen = openGroups.has(key) || (!openGroups.has("init:" + key) && (r.current || rows.length === 1));
        return `
          <li class="month-row${r.current ? " is-current" : ""}">
            <details data-key="${esc(key)}" ${isOpen ? "open" : ""}>
              <summary class="month-head">
                <span class="month-name">${r.month == null ? "월 미정" : ymKo(r.month)}${r.current ? '<small class="month-now">이번 달</small>' : ""}${chevron}</span>
                <span class="month-sum">
                  <span>받음 <b class="${r.received ? "ok" : ""}">${r.received.toLocaleString("ko-KR")}</b></span>
                  <span>보상 <b>${r.expected.toLocaleString("ko-KR")}</b></span>
                  <span>비용 <b>${r.cost.toLocaleString("ko-KR")}</b></span>
                  <span>순수익 <b class="${netClass(r.net)}">${r.net.toLocaleString("ko-KR")}</b></span>
                </span>
              </summary>
              <ul class="month-items">${monthItems(r).join("")}</ul>
            </details>
          </li>`;
      })
      .join("");
    return `
      <section class="summary" aria-label="요약">
        <div class="summary-main">
          <p class="summary-label">받은 보상</p>
          <p class="summary-value">${sum("received").toLocaleString("ko-KR")}<small>원</small></p>
        </div>
        <dl class="summary-counts">
          <div><dt>예상</dt><dd>${formatWon(sum("expected"))}</dd></div>
          ${sum("uncertain") ? `<div><dt>불확실</dt><dd>+${formatWon(sum("uncertain"))}</dd></div>` : ""}
          ${hasCosts ? `<div><dt>비용</dt><dd>${formatWon(sum("cost"))}</dd></div>
          <div class="summary-net"><dt>순수익</dt><dd class="${netClass(totalNet)}">${formatWon(totalNet)}</dd></div>` : ""}
        </dl>
      </section>
      <p class="section-title">월별 보상 · 받는 달 기준</p>
      <ul class="month-list">${list}</ul>
      <p class="foot">헤더의 받음은 그 달에 받은 금액이에요. 초록 = 받음, 회색 = 아직, +는 불확실(합계에서 빠짐). 순수익 = 보상 − 비용.</p>`;
  }

  let calMonth = null;
  let calDay = null;

  const KIND_LABEL = { event: "이벤트", phone: "핸드폰", portout: "번호이동" };
  const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
  const weekdayOf = (ymd) => new Date(ymd + "T00:00:00Z").getUTCDay();

  function moveCalendar(action) {
    const now = today();
    if (action === "today") {
      calMonth = now.slice(0, 7);
      calDay = now;
    } else if (action === "prev" || action === "next") {
      calMonth = Phone.addMonths(calMonth, action === "next" ? 1 : -1);
      calDay = now.startsWith(calMonth) ? now : null;
    } else {
      calDay = calDay === action ? null : action;
    }
  }

  function calendarEntryLink(e, withDate) {
    const target =
      e.kind === "event"
        ? `href="${hashOf({ tab: "events", eventId: e.ref.eventId })}" data-reveal="step-${esc(e.ref.stepId)}"`
        : e.kind === "phone"
        ? `href="${hashOf({ tab: "phone", lineId: e.ref.lineId, view: "detail" })}" data-reveal="phone-item-${esc(e.ref.itemId)}" data-open-group="${esc(e.ref.lineId + ":" + e.ref.groupId)}"`
        : `href="${hashOf({ tab: "phone", lineId: e.ref.lineId, view: "detail" })}" data-reveal="line-period"`;
    const note = [e.label === KIND_LABEL[e.kind] ? "" : e.label, e.sub].filter(Boolean).map(esc).join(" · ");
    return `
      <li><a class="cal-entry${e.done ? " is-done" : ""}" ${target} data-go>
        ${withDate ? `<span class="cal-entry-date">${Number(e.date.slice(8))}일</span>` : ""}
        <span class="item-kind kind-${e.kind}">${KIND_LABEL[e.kind]}</span>
        <span class="cal-entry-main"><span class="item-name">${esc(e.title)}</span>${note ? `<span class="cal-entry-note">${note}</span>` : ""}</span>
        <span class="cal-status">${e.done ? "완료" : "예정"}</span>
      </a></li>`;
  }

  function calendarDay(date, entries, now) {
    const dots = entries
      .slice(0, 3)
      .map((e) => `<i class="cal-dot kind-${e.kind}${e.done ? " is-done" : ""}"></i>`)
      .join("");
    const more = entries.length > 3 ? `<small>+${entries.length - 3}</small>` : "";
    const cls = [
      "cal-day",
      `wd-${weekdayOf(date)}`,
      date === now ? "is-today" : "",
      date === calDay ? "is-selected" : "",
      entries.length && entries.every((e) => e.done) ? "is-done" : "",
    ].filter(Boolean).join(" ");
    const day = Number(date.slice(8));
    const label = `${Number(date.slice(5, 7))}월 ${day}일${date === now ? ", 오늘" : ""}${entries.length ? `, 일정 ${entries.length}개` : ""}`;
    return `<button type="button" class="${cls}" data-cal="${date}" data-focus="cal:${date}" aria-pressed="${date === calDay}" aria-label="${label}">
      <span class="cal-num">${day}</span><span class="cal-dots" aria-hidden="true">${dots}${more}</span>
    </button>`;
  }

  function renderCalendar() {
    const now = today();
    if (!calMonth) moveCalendar("today");
    const entries = Phone.calendarEntries(state.events, phoneLines(), now).filter((e) => e.month === calMonth);
    const dated = entries.filter((e) => e.date);
    const onDay = (date) => dated.filter((e) => e.date === date);
    const [y, m] = calMonth.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const dates = Array.from({ length: lastDay }, (_, i) => `${calMonth}-${String(i + 1).padStart(2, "0")}`);
    const blanks = '<span class="cal-blank"></span>'.repeat(weekdayOf(dates[0]));
    const list = (items, withDate) => `<ul class="month-list cal-list">${items.map((e) => calendarEntryLink(e, withDate)).join("")}</ul>`;
    const selected = calDay && calDay.startsWith(calMonth) ? calDay : null;
    const dayHtml = selected
      ? `<p class="section-title">${m}월 ${Number(selected.slice(8))}일 (${WEEKDAYS[weekdayOf(selected)]})</p>
         ${onDay(selected).length ? list(onDay(selected), false) : '<p class="pcard empty-note">이 날은 일정이 없어요</p>'}`
      : `<p class="section-title">${m}월 일정 ${dated.length}개</p>
         ${dated.length ? list(dated, true) : '<p class="pcard empty-note">이 달은 날짜가 정해진 일정이 없어요</p>'}`;
    const monthOnly = entries.filter((e) => !e.date);
    return `
      <section class="pcard cal">
        <div class="cal-head">
          <button type="button" class="icon-btn cal-nav" data-cal="prev" data-focus="cal:prev" aria-label="이전 달"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
          <h2 class="cal-title" aria-live="polite">${y}년 ${m}월</h2>
          <button type="button" class="icon-btn cal-nav" data-cal="next" data-focus="cal:next" aria-label="다음 달"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
          <button type="button" class="btn btn-ghost btn-sm cal-today" data-cal="today" data-focus="cal:today">오늘</button>
        </div>
        <div class="cal-grid" role="group" aria-label="${y}년 ${m}월 달력">
          ${WEEKDAYS.map((w, i) => `<span class="cal-wd wd-${i}" aria-hidden="true">${w}</span>`).join("")}
          ${blanks}${dates.map((d) => calendarDay(d, onDay(d), now)).join("")}
        </div>
        <p class="cal-legend"><span><i class="cal-dot kind-event"></i>이벤트</span><span><i class="cal-dot kind-phone"></i>핸드폰</span><span><i class="cal-dot kind-portout"></i>번호이동</span><span><i class="cal-dot is-done"></i>완료</span></p>
      </section>
      ${dayHtml}
      ${monthOnly.length ? `<p class="section-title">${m}월 중 · 날짜 미정</p>${list(monthOnly, false)}` : ""}`;
  }

  const TAB_TITLE = { events: "이벤트 트래커", phone: "핸드폰 리워드", monthly: "월별 보상", calendar: "달력" };
  const tabHome = { events: "#/events", phone: "#/phone", monthly: "#/monthly", calendar: "#/calendar" };
  const tabLast = { ...tabHome };

  function phoneDueCount() {
    const cur = today().slice(0, 7);
    return phoneLines().reduce((n, line) => n + Phone.activeItems(line).filter((it) => Phone.isDue(line, it, cur)).length, 0);
  }

  function isUserEditing() {
    return !!document.querySelector("dialog[open]") || !!document.getElementById("lineForm");
  }

  function viewTitle(v) {
    if (v.eventId) return getEvent(v.eventId).name;
    if (v.view === "detail") return findLine(v.lineId).number || "회선 상세";
    if (v.view === "edit") return "회선 편집";
    if (v.view === "new") return "회선 추가";
    return TAB_TITLE[v.tab];
  }

  function renderChrome(v) {
    const title = viewTitle(v);
    appTitle.textContent = v.tab === "events" ? TAB_TITLE.events : title;
    document.title = title === TAB_TITLE.events ? title : `${title} · 이벤트 트래커`;
    backBtn.hidden = !parentOf(v);
    tabsEl.hidden = v.tab !== "events";
    addEventBtn.hidden = v.tab !== "events";
    tabbar.querySelectorAll("[data-tab]").forEach((btn) => {
      if (btn.dataset.tab === v.tab) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    const dueN = phoneDueCount();
    const badge = $("#phoneBadge");
    if (badge) {
      badge.hidden = !dueN;
      badge.textContent = dueN > 99 ? "99+" : String(dueN);
      const phoneTab = badge.closest("[data-tab]");
      if (phoneTab) phoneTab.setAttribute("aria-label", dueN ? `핸드폰, 체크할 항목 ${dueN}개` : "핸드폰");
    }
  }

  let renderedHash = null;
  let lastHash = location.hash;
  let lineFormBaseline = null;
  let formScroll = 0;

  function lineFormSnapshot(form) {
    const fields = [...new FormData(form).entries()];
    const drafts = [...form.querySelectorAll(".reward-draft")].map((d) =>
      [...d.querySelectorAll("input")].map((el) => (el.type === "checkbox" ? el.checked : el.value))
    );
    const removed = [...form.querySelectorAll(".existing")].map((el) => el.classList.contains("removed"));
    return JSON.stringify({ fields, drafts, removed });
  }

  function captureLineForm() {
    const form = document.getElementById("lineForm");
    lineFormBaseline = form ? lineFormSnapshot(form) : null;
  }

  function lineFormDirty() {
    const form = document.getElementById("lineForm");
    if (!form || lineFormBaseline == null) return false;
    return lineFormSnapshot(form) !== lineFormBaseline;
  }

  function confirmLeave() {
    if (!lineFormDirty()) return Promise.resolve(true);
    return confirmAction("저장하지 않은 수정이 있어요", "이 화면을 나가면 수정한 내용은 저장되지 않아요.", "나가기").then((ok) => {
      if (ok) captureLineForm();
      return ok;
    });
  }

  function render() {
    const focusKey = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.focus : null;

    const v = currentView();
    const canonical = hashOf(v);
    if (location.hash !== canonical) history.replaceState(history.state, "", canonical);
    const sameView = canonical === renderedHash;
    if (!sameView) resetPhoneView();
    renderedHash = canonical;
    if (v.view !== "edit" && v.view !== "new") tabLast[v.tab] = canonical;

    renderChrome(v);
    if (v.tab === "events") renderTabs();
    const isForm = v.view === "edit" || v.view === "new";
    if (!(isForm && sameView)) {
      mainEl.innerHTML = renderView(v);
      captureLineForm();
    }
    applyEventFilter();
    if ("scrollRestoration" in history) history.scrollRestoration = document.getElementById("lineForm") ? "manual" : "auto";

    if (focusKey) {
      const target = document.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`);
      if (target) {
        target.focus({ preventScroll: true });
        if (target.id === "eventSearch") {
          const end = target.value.length;
          try {
            target.setSelectionRange(end, end);
          } catch (e) {}
        }
      }
    }
    if (pendingReveal) requestAnimationFrame(revealPending);
    lastHash = location.hash;
    if (syncWaitsForDialog && !isUserEditing()) {
      syncWaitsForDialog = false;
      setTimeout(sync, 300);
    }
    maybeReloadForUpdate();
  }

  let pendingReveal = null;

  function revealPending() {
    const el = pendingReveal && document.getElementById(pendingReveal);
    pendingReveal = null;
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 1600);
  }

  function renderView(v) {
    if (v.tab === "monthly") return renderMonthly();
    if (v.tab === "calendar") return renderCalendar();
    if (v.tab === "phone") {
      if (v.view === "detail") return renderLineDetail(findLine(v.lineId));
      if (v.view) return renderLineForm(v.view === "edit" ? findLine(v.lineId) : null);
      return renderPhoneHome();
    }
    return v.eventId ? renderDetail(getEvent(v.eventId)) : renderOverview();
  }

  async function go(hash, options = {}) {
    const changed = location.hash !== hash;
    if (changed && !options.allowDirty && lineFormDirty()) {
      const ok = await confirmLeave();
      if (!ok) return;
    }
    if (changed) {
      if (options.replace) history.replaceState(null, "", hash);
      else history.pushState({ from: location.hash }, "", hash);
    }
    render();
    if (changed) {
      window.scrollTo(0, 0);
      if (options.focusMain) mainEl.focus({ preventScroll: true });
    }
  }

  function select(id, options = {}) {
    go(id === ALL ? "#/events" : "#/event/" + enc(id), options);
  }

  function goBack() {
    const parent = parentOf(currentView());
    if (!parent) return;
    const from = history.state ? hashOf(parseRoute(history.state.from || "")) : null;
    const backHash = from === tabHome.monthly || from === tabHome.calendar ? from : hashOf(parent);
    if (from === backHash) {
      history.back();
      return;
    }
    go(backHash, { replace: true });
  }

  window.addEventListener("hashchange", async () => {
    const key = takeKeyFromHash();
    if (key) useSyncKey(key);
    if (lineFormDirty()) {
      const ok = await confirmLeave();
      if (!ok) {
        history.pushState(history.state, "", lastHash || "#/events");
        window.scrollTo(0, formScroll);
        return;
      }
    }
    render();
    window.scrollTo(0, 0);
  });

  window.addEventListener(
    "scroll",
    () => {
      if (document.getElementById("lineForm")) formScroll = window.scrollY;
    },
    { passive: true }
  );

  function openDialog(dlg) {
    if (typeof dlg.showModal === "function") {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute("open", "");
    }
    document.body.classList.add("modal-open");
  }

  function closeDialog(dlg) {
    if (typeof dlg.close === "function") {
      if (dlg.open) dlg.close();
    } else {
      dlg.removeAttribute("open");
    }
  }

  document.querySelectorAll("dialog").forEach((dlg) => {
    dlg.addEventListener("close", () => {
      if (!document.querySelector("dialog[open]")) document.body.classList.remove("modal-open");
    });
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) closeDialog(dlg);
    });
    dlg.querySelectorAll("[data-close]").forEach((btn) => btn.addEventListener("click", () => closeDialog(dlg)));
  });

  function setFieldError(input, errEl, message) {
    const field = input.closest(".field");
    errEl.textContent = message || "";
    if (field) field.classList.toggle("has-error", !!message);
    input.setAttribute("aria-invalid", message ? "true" : "false");
  }

  function validateTitleAndUrl(titleInput, titleErr, titleMessage, urlInput, urlErr) {
    const title = titleInput.value.trim();
    const url = normalizeUrl(urlInput.value);
    setFieldError(titleInput, titleErr, title ? "" : titleMessage);
    setFieldError(urlInput, urlErr, url.ok ? "" : "올바른 링크(https://…)를 입력해 주세요.");
    const firstInvalid = !title ? titleInput : !url.ok ? urlInput : null;
    if (firstInvalid) {
      firstInvalid.focus();
      return null;
    }
    return { title, url: url.value };
  }

  function clearRequiredErrorOnInput(input, errEl) {
    input.addEventListener("input", () => {
      if (input.value.trim()) setFieldError(input, errEl, "");
    });
  }

  const confirmDialog = $("#confirmDialog");
  let confirmResolve = null;

  function confirmAction(title, message, okLabel) {
    if (confirmResolve) return Promise.resolve(false);
    $("#confirmTitle").textContent = title;
    $("#confirmMsg").textContent = message || "";
    $("#confirmOk").textContent = okLabel || "삭제";
    openDialog(confirmDialog);
    $("#confirmCancel").focus();
    return new Promise((resolve) => {
      confirmResolve = resolve;
    });
  }

  function finishConfirm(result) {
    const r = confirmResolve;
    confirmResolve = null;
    closeDialog(confirmDialog);
    if (r) r(result);
  }

  $("#confirmOk").addEventListener("click", () => finishConfirm(true));
  $("#confirmCancel").addEventListener("click", () => finishConfirm(false));
  confirmDialog.addEventListener("close", () => {
    if (confirmResolve) finishConfirm(false);
  });

  const toastEl = $("#toast");
  const toastMsg = $("#toastMsg");
  const toastUndo = $("#toastUndo");
  let toastTimer = null;
  let undoAction = null;
  let undoTimer = null;
  let holdSync = false;
  let swReload = false;
  let swReloaded = false;

  function toast(message) {
    toastMsg.textContent = message;
    const undo = !!undoAction;
    toastUndo.hidden = !undo;
    toastEl.classList.toggle("has-undo", undo);
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (!undoAction) toastEl.classList.remove("show");
    }, undo ? 5200 : 2200);
  }

  function offerUndo(message, action) {
    undoAction = action;
    holdSync = true;
    clearTimeout(syncTimer);
    clearTimeout(undoTimer);
    toast(message);
    undoTimer = setTimeout(() => finishUndo(false), 5000);
  }

  function finishUndo(run) {
    clearTimeout(undoTimer);
    undoTimer = null;
    const action = run ? undoAction : null;
    undoAction = null;
    toastUndo.hidden = true;
    toastEl.classList.remove("has-undo", "show");
    const held = holdSync;
    holdSync = false;
    if (action) action();
    else if (held) scheduleSync(200);
    maybeReloadForUpdate();
  }

  toastUndo.addEventListener("click", () => finishUndo(true));

  function maybeReloadForUpdate() {
    if (!swReload || swReloaded || undoAction) return;
    if (isUserEditing()) return;
    swReloaded = true;
    swReload = false;
    window.location.reload();
  }

  const eventDialog = $("#eventDialog");
  const eventForm = $("#eventForm");
  let editingEventId = null;

  function openEventForm(ev) {
    editingEventId = ev ? ev.id : null;
    $("#eventDialogTitle").textContent = ev ? "이벤트 수정" : "이벤트 추가";
    eventForm.reset();
    eventForm.elements.name.value = ev ? ev.name : "";
    eventForm.elements.sourceUrl.value = ev ? ev.sourceUrl : "";
    eventForm.elements.status.value = ev ? statusOf(ev) : "in_progress";
    setFieldError(eventForm.elements.name, $("#eventNameErr"), "");
    setFieldError(eventForm.elements.sourceUrl, $("#eventSourceErr"), "");
    openDialog(eventDialog);
    setTimeout(() => eventForm.elements.name.focus(), 50);
  }

  eventForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const fields = validateTitleAndUrl(
      eventForm.elements.name,
      $("#eventNameErr"),
      "이름을 입력해 주세요.",
      eventForm.elements.sourceUrl,
      $("#eventSourceErr")
    );
    if (!fields) return;

    const status = eventForm.elements.status.value === "done" ? "done" : "in_progress";
    if (editingEventId) {
      const ev = getEvent(editingEventId);
      if (ev) {
        ev.name = fields.title;
        ev.sourceUrl = fields.url;
        setManualStatus(ev, status);
        touch(ev);
      }
      closeDialog(eventDialog);
      commit();
      toast("이벤트를 수정했어요");
    } else {
      const ev = { id: uid(), name: fields.title, sourceUrl: fields.url, manualStatus: null, steps: [], updatedAt: Date.now() };
      setManualStatus(ev, status);
      state.events.push(ev);
      saveLocalChange();
      closeDialog(eventDialog);
      select(ev.id);
      toast("이벤트를 추가했어요");
    }
  });

  clearRequiredErrorOnInput(eventForm.elements.name, $("#eventNameErr"));

  const stepDialog = $("#stepDialog");
  const stepForm = $("#stepForm");
  let editingStep = null;

  function openStepForm(ev, s) {
    editingStep = { eventId: ev.id, stepId: s ? s.id : null };
    $("#stepDialogTitle").textContent = s ? "단계 수정" : "단계 추가";
    stepForm.reset();
    const f = stepForm.elements;
    f.title.value = s ? s.title : "";
    f.reward.value = s ? s.reward : "";
    f.timing.value = s ? s.timing : "";
    f.memo.value = s ? s.memo : "";
    f.url.value = s ? s.url : "";
    setFieldError(f.title, $("#stepTitleErr"), "");
    setFieldError(f.url, $("#stepUrlErr"), "");
    openDialog(stepDialog);
    setTimeout(() => f.title.focus(), 50);
  }

  stepForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!editingStep) return;
    const f = stepForm.elements;
    const fields = validateTitleAndUrl(f.title, $("#stepTitleErr"), "제목을 입력해 주세요.", f.url, $("#stepUrlErr"));
    if (!fields) return;

    const ev = getEvent(editingStep.eventId);
    if (!ev) {
      closeDialog(stepDialog);
      return;
    }
    const data = {
      title: fields.title,
      reward: f.reward.value.trim(),
      timing: f.timing.value.trim(),
      memo: f.memo.value.trim(),
      url: fields.url,
    };
    if (editingStep.stepId) {
      const s = ev.steps.find((x) => x.id === editingStep.stepId);
      if (s) Object.assign(s, data, { updatedAt: Date.now() });
      toast("단계를 수정했어요");
    } else {
      changeSteps(ev, ev.steps.concat(Object.assign({ id: uid() }, data, { done: false, updatedAt: Date.now() })));
      toast("단계를 추가했어요");
    }
    closeDialog(stepDialog);
    commit();
  });

  clearRequiredErrorOnInput(stepForm.elements.title, $("#stepTitleErr"));

  const actionDialog = $("#actionDialog");
  const actionList = $("#actionList");
  let actionHandlers = [];

  function openActions(title, actions) {
    $("#actionDialogTitle").textContent = title;
    actionHandlers = actions;
    actionList.innerHTML = actions
      .map(
        (a, i) =>
          `<button type="button" class="action-item${a.danger ? " danger" : ""}" data-action-index="${i}" ${a.disabled ? "disabled" : ""}>${a.icon || ""}<span>${esc(a.label)}</span></button>`
      )
      .join("");
    openDialog(actionDialog);
    const first = actionList.querySelector("button:not([disabled])");
    if (first) first.focus();
  }

  actionList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action-index]");
    if (!btn) return;
    const action = actionHandlers[Number(btn.dataset.actionIndex)];
    closeDialog(actionDialog);
    if (action && typeof action.run === "function") action.run();
  });

  function openStepMenu(ev, stepId) {
    const idx = ev.steps.findIndex((s) => s.id === stepId);
    if (idx < 0) return;
    const s = ev.steps[idx];
    openActions(s.title, [
      { label: "수정", icon: ICONS.edit, run: () => openStepForm(ev, s) },
      { label: "위로 이동", icon: ICONS.up, disabled: idx === 0, run: () => moveStep(ev, idx, -1) },
      { label: "아래로 이동", icon: ICONS.down, disabled: idx === ev.steps.length - 1, run: () => moveStep(ev, idx, 1) },
      {
        label: "삭제",
        icon: ICONS.trash,
        danger: true,
        run: async () => {
          const ok = await confirmAction("단계를 삭제할까요?", `"${s.title}"\n삭제한 직후 몇 초 동안 실행 취소할 수 있어요.`);
          if (!ok) return;
          const removed = s;
          const index = idx;
          const t = tombstone(removed.id);
          changeSteps(ev, ev.steps.filter((x) => x.id !== removed.id));
          commit();
          offerUndo("단계를 삭제했어요", () => {
            const current = getEvent(ev.id);
            if (!current) return;
            if (state.tombstones[removed.id] === t) delete state.tombstones[removed.id];
            if (!current.steps.some((x) => x.id === removed.id)) {
              const steps = current.steps.slice();
              steps.splice(Math.min(index, steps.length), 0, removed);
              changeSteps(current, steps);
            }
            commit();
          });
        },
      },
    ]);
  }

  function moveStep(ev, idx, delta) {
    const to = idx + delta;
    if (to < 0 || to >= ev.steps.length) return;
    const [item] = ev.steps.splice(idx, 1);
    ev.steps.splice(to, 0, item);
    touch(ev);
    commit();
  }

  function exportBackup() {
    downloadJson(`event-tracker-backup-${today()}.json`, state, "이벤트 트래커 백업");
  }

  function saveBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("백업 파일을 저장했어요");
  }

  async function downloadJson(filename, data, title) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    let file = null;
    try {
      file = new File([blob], filename, { type: "application/json" });
    } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    saveBlob(filename, blob);
  }

  const importInput = $("#importFile");
  importInput.addEventListener("change", async () => {
    const file = importInput.files && importInput.files[0];
    importInput.value = "";
    if (!file) return;
    const text = await file.text();
    const next = parseState(text);
    if (!next) {
      let phoneBackup = null;
      try {
        phoneBackup = Phone.parseBackup(text);
      } catch (e) {}
      if (phoneBackup) importPhoneBackup(phoneBackup.lines);
      else toast("백업 파일을 읽을 수 없어요");
      return;
    }
    const ok = await confirmAction(
      "백업을 불러올까요?",
      `이벤트 ${next.events.length}개${next.phone ? `, 핸드폰 회선 ${next.phone.lines.length}개` : ""}를 불러옵니다.\n${
        next.phone || !state.phone ? "현재 데이터는 모두 대체돼요." : "현재 이벤트는 대체되고, 핸드폰 데이터는 그대로 남아요."
      }${readSyncKey() ? "\n동기화 중이라 서버에만 있는 항목은 다시 합쳐져요." : ""}`,
      "불러오기"
    );
    if (!ok) return;
    if (!next.phone && state.phone) next.phone = state.phone;
    state = next;
    syncBlocked = false;
    localStorage.removeItem(SYNC_REV_STORAGE);
    saveLocalChange();
    select(ALL);
    toast("백업을 불러왔어요");
  });

  addEventBtn.addEventListener("click", () => openEventForm(null));

  function openDataMenu() {
    const hasKey = !!readSyncKey();
    openActions(`데이터 관리 · ${syncStatusText()}`, [
      { label: "지금 동기화", icon: ICONS.sync, disabled: !hasKey || syncBlocked, run: sync },
      { label: "동기화 키 입력", icon: ICONS.key, disabled: !storageReadable, run: openSyncKeyForm },
      { label: "동기화 끄기", icon: ICONS.cloudOff, disabled: !hasKey, run: turnOffSync },
      { label: "백업 내보내기 (JSON)", icon: ICONS.download, run: exportBackup },
      { label: "백업 가져오기", icon: ICONS.upload, run: () => importInput.click() },
    ]);
  }

  $("#menuBtn").addEventListener("click", openDataMenu);

  tabsEl.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const tabs = Array.from(tabsEl.querySelectorAll(".tab"));
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    select(next.dataset.select);
    const t = tabsEl.querySelector(`[data-select="${CSS.escape(next.dataset.select)}"]`);
    if (t) t.focus();
  });

  document.addEventListener("click", async (e) => {
    const tabBtn = e.target.closest("[data-tab]");
    if (tabBtn) {
      const tab = tabBtn.dataset.tab;
      const here = currentView();
      if (here.tab === tab) {
        const home = tabHome[tab];
        if (hashOf(here) !== home) go(home, { replace: true });
        else window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      } else go(tabLast[tab] || homeOf(tab), { replace: true });
      return;
    }

    const calBtn = e.target.closest("[data-cal]");
    if (calBtn) {
      moveCalendar(calBtn.dataset.cal);
      render();
      return;
    }

    const link = e.target.closest("a[data-go]");
    if (link) {
      e.preventDefault();
      if (link.hasAttribute("data-back")) {
        goBack();
        return;
      }
      if (link.dataset.openGroup) openGroups.add(link.dataset.openGroup);
      pendingReveal = link.dataset.reveal || null;
      go(link.getAttribute("href"), { focusMain: link.classList.contains("line-card") });
      return;
    }

    const phoneBtn = e.target.closest("[data-act]");
    if (phoneBtn && phoneBtn.tagName !== "INPUT") {
      runPhoneAction(phoneBtn);
      return;
    }

    const filterBtn = e.target.closest("[data-filter]");
    if (filterBtn) {
      eventFilter = filterBtn.dataset.filter;
      applyEventFilter();
      return;
    }

    const selectBtn = e.target.closest("[data-select]");
    if (selectBtn) {
      select(selectBtn.dataset.select, { focusMain: selectBtn.classList.contains("event-card") });
      return;
    }

    const actionBtn = e.target.closest("[data-action]");
    if (actionBtn) {
      const ev = selectedEvent();
      switch (actionBtn.dataset.action) {
        case "back":
          goBack();
          break;
        case "add-event":
          openEventForm(null);
          break;
        case "edit-event":
          if (ev) openEventForm(ev);
          break;
        case "add-step":
          if (ev) openStepForm(ev, null);
          break;
        case "delete-event":
          if (!ev) break;
          if (
            await confirmAction(
              "이벤트를 삭제할까요?",
              `"${ev.name}"과(와) 단계 ${ev.steps.length}개가 삭제돼요.\n삭제한 직후 몇 초 동안 실행 취소할 수 있어요.`
            )
          ) {
            deleteEvent(ev, "이벤트를 삭제했어요");
          }
          break;
        case "finish-event":
          if (!ev) break;
          if (
            await confirmAction(
              "마지막 리워드를 받았나요?",
              `"${ev.name}"의 리워드를 모두 확인했다면 이벤트를 삭제해요.\n삭제한 직후 몇 초 동안 실행 취소할 수 있어요.`,
              "확인하고 삭제"
            )
          ) {
            deleteEvent(ev, "리워드 확인 완료 · 이벤트를 삭제했어요");
          }
          break;
      }
      return;
    }

    const menuBtn = e.target.closest("[data-step-menu]");
    if (menuBtn) {
      const ev = selectedEvent();
      if (ev) openStepMenu(ev, menuBtn.dataset.stepMenu);
    }
  });

  function deleteEvent(ev, message) {
    const index = state.events.findIndex((x) => x.id === ev.id);
    const t = tombstone(ev.id);
    state.events = state.events.filter((x) => x.id !== ev.id);
    saveLocalChange();
    select(ALL);
    offerUndo(message, () => {
      if (state.tombstones[ev.id] === t) delete state.tombstones[ev.id];
      if (!getEvent(ev.id)) state.events.splice(Math.min(Math.max(index, 0), state.events.length), 0, ev);
      saveLocalChange();
      select(ev.id);
    });
  }

  function runPhoneAction(btn) {
    switch (btn.dataset.act) {
      case "phone-export":
        exportPhoneBackup();
        break;
      case "phone-import":
        importInput.click();
        break;
      case "load-defaults":
        loadDefaultLines();
        break;
      case "toggle-sched":
        showAllSchedule = !showAllSchedule;
        render();
        break;
      case "delete-line": {
        const line = findLine(btn.dataset.line);
        if (line) deleteLine(line);
        break;
      }
      case "add-draft": {
        $("#drafts").insertAdjacentHTML("beforeend", rewardDraftHtml());
        const all = document.querySelectorAll(".reward-draft");
        all[all.length - 1].querySelector("input").focus();
        break;
      }
      case "rm-draft":
        btn.closest(".reward-draft").remove();
        break;
      case "rm-group": {
        const row = btn.closest(".existing");
        row.classList.toggle("removed");
        btn.textContent = row.classList.contains("removed") ? "되돌리기" : "삭제";
        break;
      }
      case "copy-number": {
        const line = findLine(currentView().lineId);
        if (!line || !line.number) break;
        copyText(line.number).then(
          () => toast("번호를 복사했어요"),
          () => toast("복사하지 못했어요")
        );
        break;
      }
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok ? Promise.resolve() : Promise.reject(new Error("copy"));
  }

  function homeOf(tab) {
    return tabHome[tab] || "#/events";
  }

  mainEl.addEventListener("submit", (e) => {
    if (e.target.id !== "lineForm") return;
    e.preventDefault();
    const v = currentView();
    submitLineForm(e.target, v.view === "edit" ? v.lineId : null);
  });

  mainEl.addEventListener(
    "toggle",
    (e) => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement) || !d.dataset.key) return;
      const key = d.dataset.key;
      openGroups.add("init:" + key);
      if (d.open) openGroups.add(key);
      else openGroups.delete(key);
    },
    true
  );

  mainEl.addEventListener("input", (e) => {
    if (e.target.id !== "eventSearch") return;
    eventQuery = e.target.value;
    applyEventFilter();
  });

  window.addEventListener("beforeunload", (e) => {
    if (!lineFormDirty()) return;
    e.preventDefault();
    e.returnValue = "";
  });

  mainEl.addEventListener("change", (e) => {
    const v = currentView();
    if (v.tab === "phone") {
      onPhoneChange(e.target, v);
      return;
    }
    const ev = selectedEvent();
    if (!ev) return;

    const toggle = e.target.closest("[data-toggle]");
    if (toggle) {
      const before = statusOf(ev);
      const topBefore = toggle.getBoundingClientRect().top;
      toggleStep(ev, toggle.dataset.toggle, toggle.checked, Date.now());
      commit();
      const ticked = mainEl.querySelector(`[data-toggle="${CSS.escape(toggle.dataset.toggle)}"]`);
      if (ticked) window.scrollBy(0, ticked.getBoundingClientRect().top - topBefore);
      const after = statusOf(ev);
      if (before !== after) toast(after === "done" ? "모든 단계 완료! 🎉" : "진행 중으로 변경했어요");
      return;
    }

    if (e.target.matches("[data-status]")) {
      setManualStatus(ev, e.target.value === "done" ? "done" : "in_progress");
      touch(ev);
      commit();
    }
  });

  async function reportLoadProblem(problem) {
    if (problem.kind === "unavailable") {
      toast("저장 공간을 읽지 못했어요. 이번 변경은 저장되지 않을 수 있어요");
      return;
    }
    const where = problem.backupKey
      ? `원래 데이터는 "${problem.backupKey}" 키에 그대로 보관했어요.`
      : "원래 데이터를 따로 보관하지 못했어요. 새로 저장하기 전까지는 원래 자리에 남아 있어요.";
    const restore = await confirmAction(
      "저장된 데이터를 읽지 못했어요",
      `${where}\n예시 데이터로 덮어쓰지 않았어요. 백업 파일이 있으면 불러와 주세요.`,
      "백업 가져오기"
    );
    if (restore) importInput.click();
  }

  const storageReadable = !(loaded.problem && loaded.problem.kind === "unavailable");
  let syncBlocked = !!loaded.problem;
  if (loaded.problem && loaded.problem.kind === "corrupt") localStorage.removeItem(SYNC_REV_STORAGE);

  function readSyncKey() {
    return storageReadable ? localStorage.getItem(SYNC_KEY_STORAGE) : null;
  }

  function readSyncRev() {
    const raw = localStorage.getItem(SYNC_REV_STORAGE);
    const rev = raw == null ? NaN : Number(raw);
    return Number.isFinite(rev) ? rev : null;
  }

  function isDirty() {
    return localStorage.getItem(SYNC_DIRTY_STORAGE) === "1";
  }

  function setDirty(dirty) {
    if (dirty) localStorage.setItem(SYNC_DIRTY_STORAGE, "1");
    else localStorage.removeItem(SYNC_DIRTY_STORAGE);
  }

  function cleanSyncKey(text) {
    const m = String(text).match(/key=([^&]*)/);
    const raw = m ? m[1] : String(text);
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch (e) {}
    return decoded.trim().replace(/[^A-Za-z0-9_-]/g, "");
  }

  function takeKeyFromHash() {
    const hash = location.hash.replace(/^#/, "");
    const m = hash.match(/(^|[&?/;])key=([^&]*)/);
    if (!m) return null;
    const rest = (hash.slice(0, m.index) + hash.slice(m.index + m[0].length)).replace(/^[&?/;]+|[&?/;]+$/g, "");
    history.replaceState(null, "", rest ? "#" + rest : location.pathname + location.search);
    return storageReadable ? cleanSyncKey(m[2]) || null : null;
  }

  function useSyncKey(key) {
    localStorage.setItem(SYNC_KEY_STORAGE, key);
    localStorage.removeItem(SYNC_REV_STORAGE);
    setSyncPhase("syncing");
    toast("동기화 키를 저장했어요");
    sync();
  }

  class SyncError extends Error {
    constructor(phase) {
      super(phase);
      this.phase = phase;
    }
  }

  function parseServerData(body) {
    if (!body || !Number.isFinite(body.rev)) throw new SyncError("failed");
    if (body.state == null) return { rev: body.rev, state: null };
    const remote = normalizeState(body.state);
    if (!remote) throw new SyncError("failed");
    return { rev: body.rev, state: remote };
  }

  async function request(key, method, extra = {}) {
    let res;
    try {
      res = await fetch(SYNC_URL, {
        method,
        cache: "no-store",
        headers: Object.assign({ Authorization: "Bearer " + key }, extra.headers),
        body: extra.body,
      });
    } catch (e) {
      throw new SyncError("offline");
    }
    if (readSyncKey() !== key) throw new SyncError("syncing");
    if (res.status === 401) throw new SyncError("auth");
    if (!res.ok && res.status !== 409) throw new SyncError("failed");
    const body = await res.json().catch(() => {
      throw new SyncError("failed");
    });
    return res.status === 409 ? { conflict: parseServerData(body) } : body;
  }

  async function reconcile(key) {
    let server = parseServerData(await request(key, "GET"));
    for (let attempt = 0; ; attempt++) {
      const plan = planSync(server, state, readSyncRev(), isDirty(), Date.now());
      const next = plan.adopt || plan.push;
      if (!next) return "synced";
      if (next !== state) {
        if (isUserEditing()) {
          syncWaitsForDialog = true;
          return "syncing";
        }
        applyState(next);
      }
      if (plan.adopt) {
        localStorage.setItem(SYNC_REV_STORAGE, String(plan.rev));
        setDirty(false);
        return "synced";
      }
      const changesBefore = localChangeCount;
      const result = await request(key, "PUT", {
        headers: { "Content-Type": "application/json", "If-Match": String(plan.ifMatch) },
        body: JSON.stringify(plan.push),
      });
      if (result.conflict) {
        if (attempt > 0) return "failed";
        server = result.conflict;
        continue;
      }
      if (!Number.isFinite(result.rev)) return "failed";
      localStorage.setItem(SYNC_REV_STORAGE, String(result.rev));
      if (localChangeCount === changesBefore) setDirty(false);
      return "synced";
    }
  }

  function applyState(next) {
    state = next;
    persist(state);
    render();
  }

  let syncPhase = "syncing";
  let lastSyncedAt = 0;
  let syncRun = null;
  let syncAgain = false;
  let syncWaitsForDialog = false;
  let syncTimer = null;

  function sync() {
    if (holdSync) return syncRun || Promise.resolve();
    if (syncRun) {
      syncAgain = true;
      return syncRun;
    }
    syncRun = (async () => {
      try {
        do {
          if (holdSync) break;
          syncAgain = false;
          await syncOnce();
        } while (syncAgain);
      } finally {
        syncRun = null;
      }
    })();
    return syncRun;
  }

  async function syncOnce() {
    const key = readSyncKey();
    if (!key || syncBlocked) return renderSyncStatus();
    const showSyncing = setTimeout(() => setSyncPhase("syncing"), 400);
    try {
      setSyncPhase(await reconcile(key));
    } catch (e) {
      setSyncPhase(e instanceof SyncError ? e.phase : "failed");
      if (!(e instanceof SyncError)) throw e;
    } finally {
      clearTimeout(showSyncing);
    }
  }

  function scheduleSync(delay) {
    if (holdSync) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(autoSync, delay);
  }

  function autoSync() {
    if (syncPhase !== "auth") sync();
  }

  document.querySelectorAll("dialog").forEach((dlg) =>
    dlg.addEventListener("close", () => {
      if (!syncWaitsForDialog || document.querySelector("dialog[open]")) return;
      syncWaitsForDialog = false;
      setTimeout(sync, 300);
    })
  );

  const SYNC_LABEL = {
    off: "키 필요",
    paused: "동기화 멈춤",
    syncing: "동기화 중…",
    synced: "동기화됨",
    offline: "오프라인",
    auth: "키 오류",
    failed: "동기화 실패",
  };

  function syncStatus() {
    if (!readSyncKey()) return "off";
    return syncBlocked ? "paused" : syncPhase;
  }

  function timeAgo(ms) {
    const minutes = Math.floor((Date.now() - ms) / 60000);
    if (minutes < 1) return "방금";
    if (minutes < 60) return `${minutes}분 전`;
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `${hours}시간 전` : `${Math.floor(hours / 24)}일 전`;
  }

  function syncTimeText(status) {
    return status === "synced" ? " · " + timeAgo(lastSyncedAt) : "";
  }

  function syncStatusText() {
    const status = syncStatus();
    return SYNC_LABEL[status] + syncTimeText(status);
  }

  const syncBtn = $("#syncBtn");
  const syncLabel = $("#syncLabel");
  const syncTime = $("#syncTime");

  function setSyncPhase(phase) {
    syncPhase = phase;
    if (phase === "synced") lastSyncedAt = Date.now();
    renderSyncStatus();
  }

  function renderSyncStatus() {
    const status = syncStatus();
    syncBtn.dataset.status = status;
    if (syncLabel.textContent !== SYNC_LABEL[status]) syncLabel.textContent = SYNC_LABEL[status];
    syncTime.textContent = syncTimeText(status);
  }

  syncBtn.addEventListener("click", () => {
    const status = syncStatus();
    if ((status === "off" || status === "auth") && storageReadable) openSyncKeyForm();
    else openDataMenu();
  });

  const syncKeyDialog = $("#syncKeyDialog");
  const syncKeyForm = $("#syncKeyForm");

  function openSyncKeyForm() {
    syncKeyForm.reset();
    setFieldError(syncKeyForm.elements.key, $("#syncKeyErr"), "");
    openDialog(syncKeyDialog);
    setTimeout(() => syncKeyForm.elements.key.focus(), 50);
  }

  syncKeyForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = syncKeyForm.elements.key;
    const key = cleanSyncKey(input.value);
    setFieldError(input, $("#syncKeyErr"), key ? "" : "동기화 키를 입력해 주세요.");
    if (!key) {
      input.focus();
      return;
    }
    closeDialog(syncKeyDialog);
    useSyncKey(key);
  });

  clearRequiredErrorOnInput(syncKeyForm.elements.key, $("#syncKeyErr"));

  async function turnOffSync() {
    const ok = await confirmAction(
      "동기화를 끌까요?",
      "이 기기의 데이터는 그대로 남아요.\n다시 켜려면 동기화 키를 입력해 주세요.",
      "끄기"
    );
    if (!ok) return;
    [SYNC_KEY_STORAGE, SYNC_REV_STORAGE, SYNC_DIRTY_STORAGE].forEach((name) => localStorage.removeItem(name));
    clearTimeout(syncTimer);
    renderSyncStatus();
    toast("동기화를 껐어요");
  }

  const keyFromHash = takeKeyFromHash();

  window.addEventListener("online", () => scheduleSync(100));
  window.addEventListener("focus", () => scheduleSync(100));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") scheduleSync(100);
  });
  setInterval(() => {
    renderSyncStatus();
    if (document.visibilityState === "visible") autoSync();
  }, 30000);

  render();
  if (loaded.problem) reportLoadProblem(loaded.problem);
  renderSyncStatus();
  if (keyFromHash) useSyncKey(keyFromHash);
  else sync();

  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    const next = parseState(e.newValue);
    if (!next) {
      toast("다른 창에서 저장한 데이터를 읽지 못했어요");
      return;
    }
    state = next;
    render();
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController) return;
        swReload = true;
        maybeReloadForUpdate();
      });
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
    });
  }
})();
