# 이벤트 트래커 (Event Tracker)

은행·증권 프로모션 이벤트를 **단계별 체크리스트**로 관리하는 모바일용 PWA입니다.
A mobile-first PWA for tracking bank/securities promotion events as step-by-step checklists.

- 🔗 **앱 주소 / Live:** https://uhyun6907-boop.github.io/event-tracker/
- 단계 체크, 리워드 합계(금액형 + 주식·쿠폰 같은 기타 리워드), 시점/마감, 메모, 링크
- **월별 리워드**(전체 화면): 금액형 리워드를 받는 달별로 `받은 / 예상`으로 보여 줍니다.
  - 달: 시점(없으면 제목)의 첫 `월/일`. `11/30까지` 같은 마감일은 건너뜁니다. 날짜가 없으면 **월 미정**.
  - 연도: 이벤트의 첫 날짜를 오늘 기준 9개월 전~2개월 후 사이 해로 두고, 그 뒤 날짜는 그 달부터 12개월 안에 놓습니다 (12/16 → 1/16 → … → 11/16 이면 마지막은 다음 해 11월).
  - 받은: 체크된 **받는 단계**(제목에 `수령`·`받기`·`확인`)만. 결제·사용처럼 돈이 나중에 들어오는 단계는 체크해도 예상에 남습니다.
  - 같은 돈을 두 이벤트에 금액으로 적으면 두 번 셉니다. 한쪽은 `5천 원 상품권`처럼 금액이 아닌 말로 적으세요(금액형은 `5천 원`, `1만 원`처럼 금액만 적은 것).
- 진행 중 / 완료 상태: 모든 단계를 체크하면 자동으로 **완료**, 하나라도 해제하면 **진행 중**으로 바뀝니다. 직접 바꿀 수도 있어요.
- 오프라인에서도 동작합니다 (서비스 워커 캐시).

## 데이터 저장 / Data storage

데이터는 기기 브라우저의 **localStorage**(`event-tracker:v1` 키)에 저장됩니다. 동기화를 켜면 이 값이 오프라인 캐시 역할을 하고, 같은 내용을 동기화 서버에도 보냅니다.
처음 실행하면 예시 이벤트 3개가 들어가며, 이후에는 저장된 데이터를 덮어쓰지 않습니다.
저장된 데이터를 읽을 수 없으면 원본을 `event-tracker:v1:corrupt-<시각>` 키에 보관하고 안내를 띄웁니다(예시 데이터로 바꾸지 않습니다). 이때는 그 세션 동안 동기화하지 않습니다.
선택한 이벤트는 주소의 `#<이벤트 id>`로만 기억합니다.
**⋯ 메뉴 → 백업 내보내기 / 가져오기**(JSON)로 백업할 수 있습니다.

Data lives in `localStorage` on the device. With sync turned on, it is also sent to the sync server and the local copy works as an offline cache. Use **⋯ → 백업 내보내기 / 가져오기** to export or import a JSON backup.

## 동기화 / Sync

같은 **동기화 키**를 넣은 기기끼리 데이터를 맞춥니다. 키가 없으면 아무것도 보내지 않습니다.

- **키 넣기:** 앱 주소 뒤에 `#key=<키>`를 붙여 열거나, **⋯ 메뉴 → 동기화 키 입력**에 붙여 넣습니다. 주소로 넣은 키는 저장한 뒤 주소에서 바로 지웁니다.
- 키는 이 기기의 localStorage(`event-tracker:sync-key`)에만 저장됩니다. **저장소에는 키를 넣지 않습니다.**
- 서버로 보내는 것: 이벤트·단계 전체 데이터(JSON)와 마지막 수정 시각(`updatedAt`). 요청에는 `Authorization: Bearer <키>` 헤더가 붙습니다.
- 언제 맞추나: 앱을 열 때, 변경 후 약 0.8초 뒤, 앱으로 돌아오거나 다시 온라인이 될 때, 화면이 켜져 있으면 30초마다.
- **오프라인:** 변경은 기기에 바로 저장되고 `event-tracker:sync-dirty` 표시가 남습니다. 다시 연결되면 올립니다(앱을 다시 열어도 유지).
- **합치기(merge):** 서버가 마지막으로 맞춘 버전(`event-tracker:sync-rev`)에서 바뀌었으면, 문서 전체를 덮어쓰지 않고 항목 단위로 합칩니다. 처음 맞출 때와 백업을 가져온 뒤에도 같습니다.
  - 이벤트는 id → 이름, 단계는 id → 제목으로 같은 것을 찾습니다. **한쪽에만 있는 이벤트·단계는 절대 버리지 않고** 뒤에 붙입니다. 없는 것은 삭제가 아닙니다.
  - 어느 한쪽에서라도 체크한 단계는 체크된 채로 남습니다(OR).
  - 이름·메모 같은 다른 값이 다르면, 항목별 `updatedAt`이 더 늦은 쪽 값을 씁니다(같으면 서버).
  - 합친 결과가 서버와 같으면 서버 것을 받고, 다르면 `If-Match`로 올립니다.
  - 서버가 마지막으로 맞춘 버전 그대로이면(다른 기기가 안 바꿨으면) 이 기기 것을 그대로 올립니다. 그래서 이 기기에서 체크를 해제한 것은 유지됩니다.
- **삭제(tombstone):** 이벤트·단계를 지우면 그 id와 시각을 `tombstones`(`{ "<id>": <ms> }`)에 남기고 목록에서 뺍니다. 이 기록도 함께 동기화되므로, 다른 기기에 남아 있던 같은 항목은 되살아나지 않고 지워집니다. 새로 만든 항목은 id가 달라서 영향을 받지 않습니다.
- **완료된 이벤트 정리:** 모든 단계가 완료(또는 상태가 완료)인 이벤트 화면에 **마지막 리워드 확인 · 이벤트 삭제** 버튼이 나옵니다. 확인을 누를 때만 삭제(tombstone)되고, 자동으로 지우지는 않습니다.
- 상단 제목 아래에 상태(동기화됨 · 방금 / 동기화 중… / 오프라인 / 키 필요 / 키 오류 / 동기화 실패)가 보입니다. 누르면 메뉴나 키 입력 창이 열립니다.
- **⋯ 메뉴 → 동기화 끄기**는 키와 동기화 기록만 지우고 기기의 데이터는 그대로 둡니다.

Devices that share the same sync key stay in sync. Enter the key via `#key=<key>` in the URL (it is removed from the address bar right away) or **⋯ → 동기화 키 입력**. The key is stored only in this device's localStorage and is never committed to the repo. Edits are saved locally first and pushed when online. When the server has moved on, local and server data are merged item by item (union by id/name, `done` OR-ed, newer per-item `updatedAt` wins other fields) instead of last-write-wins on the whole document, so an event that exists on only one side is never dropped. Deletes are recorded as tombstones (`tombstones: { id: ms }`) that sync to other devices.

## 홈 화면에 설치 / Install

**iPhone (Safari)**
1. Safari에서 위 주소를 엽니다.
2. 하단 **공유** 버튼 → **홈 화면에 추가**를 누릅니다.

**Android (Chrome)**
1. Chrome에서 위 주소를 엽니다.
2. **⋮ 메뉴 → 앱 설치**(또는 **홈 화면에 추가**)를 누릅니다.

## 개발 / Development

빌드 과정 없는 정적 사이트(vanilla HTML/CSS/JS)입니다. No build step needed.

```bash
python3 -m http.server 8000   # http://localhost:8000
```

| 파일 | 설명 |
| --- | --- |
| `index.html` | 앱 셸, 다이얼로그 |
| `styles.css` | 스타일 (다크 테마, safe-area 대응) |
| `model.js` | 데이터 모델: 정규화, 합치기(merge), tombstone, 동기화 판단(`planSync`), 금액 읽기(`parseWon`), 월별 리워드(`monthlyRewards`) |
| `app.js` | 상태 관리, 렌더링, localStorage, 동기화 |
| `sw.js` | 서비스 워커 (앱 셸 프리캐시, network-first + 오프라인 캐시) |
| `manifest.json` | 웹 앱 매니페스트 |

서비스 워커는 **network-first**입니다. 온라인이면 매번 서버에 재검증(`cache: "no-cache"`)해서 최신 파일을 쓰고, 받은 응답을 캐시에 넣어 둡니다. 오프라인일 때만 캐시를 씁니다.
캐시 이름은 `sw.js`의 `CACHE_NAME`(`event-tracker-v5`)입니다. 데이터 형식이나 앱 셸 파일 목록이 바뀌면 올립니다. 새 서비스 워커는 활성화될 때 현재 이름이 아닌 `event-tracker`, `event-tracker-*` 캐시를 지웁니다.
**폰에서 새 버전 받기:** 온라인에서 앱을 열면 새 서비스 워커가 설치되고 화면이 한 번 자동으로 새로고침됩니다. 안 바뀌었으면 앱을 완전히 닫았다가 다시 여세요.

The service worker is network-first; the cache is only an offline fallback. `CACHE_NAME` is versioned and old caches (including the unversioned `event-tracker`) are removed on activate. Open the app online once (it reloads itself when the new worker takes over), or close and reopen it.

```bash
node --test test/*.test.js   # model.js: merge, tombstone, planSync, parseWon, 월별 리워드
```

모든 경로가 상대 경로(`./`)라서 GitHub Pages 하위 경로(`/event-tracker/`)에서도 그대로 동작합니다.
