# 이벤트 트래커 (Event Tracker)

은행·증권 프로모션 이벤트를 **단계별 체크리스트**로 관리하는 모바일용 PWA입니다.
A mobile-first PWA for tracking bank/securities promotion events as step-by-step checklists.

- 🔗 **앱 주소 / Live:** https://uhyun6907-boop.github.io/event-tracker/
화면 아래 탭 3개: **이벤트**(`#/events`, `#/event/<id>`) · **핸드폰**(`#/phone`, `#/phone/<회선 id>`, `#/phone/<회선 id>/edit`, `#/phone/new`) · **월별 보상**(`#/monthly`).
예전 링크 `#<이벤트 id>`도 그 이벤트를 엽니다. 화면 위 ‹ 버튼은 항상 그 탭의 상위 화면으로 가고, 앱 밖으로 나가지 않습니다.

- 단계 체크, 리워드 합계(금액형 + 주식·쿠폰 같은 기타 리워드), 시점/마감, 메모, 링크
- **핸드폰**: 회선별 리워드(받음·현금전환 체크, 제외 스위치, 지금 체크할 항목, 이벤트 기간, 월별 입금 예정, 주의사항). 핸드폰 리워드 트래커 앱(bf23040)의 계산을 그대로 옮겼습니다.
  - 회선마다 **개통일**(연-월-일)과 **오늘 기준 몇 개월째**(Asia/Seoul, 개통일 = 1일째)를 보여 줍니다. 개통일 일자가 없으면 `개통일 일자 미입력 (YYYY년 M월)`과 입력 버튼만 보입니다.
  - 회선에 **정상가 전환**(`cliffMonths`, 개통 후 몇 개월째부터 비싼 요금인지, 편집에서 입력, 비우면 없음)이 있을 때만 그 날짜(개통일 + N개월, 같은 날짜·짧은 달은 말일)와 "그 전에 번호이동" 안내가 나옵니다. 쉐이크는 7(→ 2027.06.21), 우리WON은 없음.
  - **백업 가져오기**는 핸드폰 리워드 앱의 백업 JSON(`phone-reward-tracker-v1`, version 1~5)을 받아 그 앱의 v2~v5 마이그레이션과 아래 정정(v6)을 돌린 뒤 합칩니다. 같은 회선(id, 없으면 번호)은 백업 값이 이깁니다(받음·현금전환 포함). 백업에 없는 회선·항목은 남습니다. **백업 내보내기**는 같은 형식(version 6)입니다.
  - 회선이 없을 때만 **기본 회선 2개 불러오기** 버튼이 보입니다(확인 후 추가). 자동으로 넣지 않습니다. 내용은 `phone-defaults.js`의 `source`(앱의 seed + v4/v5 마이그레이션 결과 그대로)에 `corrections`를 적용한 것입니다: 우리WON 개통일 2026-11-12, 우리WON 번호이동 주의사항을 실제 계획으로 교체, 요금·꿀머니 주의사항 2개, 봇 확인 주의사항 3개, 쉐이크 `cliffMonths: 7`. 개통일·`cliffMonths` 같은 `fill`은 값이 비어 있을 때만 채워서, 기기에서 입력한 값을 덮지 않습니다.
  - `source`의 회선 번호(`number`)는 실제 번호가 아닌 자리표시자(`010-0000-0001`, `010-0000-0002`)입니다.
- **월별 보상**: 이벤트의 금액형 리워드와 핸드폰 항목을 받는 달별로 `받은 / 예상`으로 합치고, 달마다 이벤트·회선별 내역을 보여 줍니다. 이번 달(Asia/Seoul)을 강조합니다. 0/0인 달은 뺍니다.
  - 핸드폰 월 요금(`fee`)을 비용으로 넣습니다. 회선마다 개통월~마지막 활성 리워드 달에 매달 요금 줄이 붙어, 핸드폰 탭 총요금과 같은 합이 됩니다. 달마다·맨 위 요약에 비용과 순수익(예상 − 비용, 불확실 제외)을 보여 주고, 요금 줄을 누르면 회선 상세로 갑니다. 리워드 없이 요금만 있는 달도 요금이 0원보다 크면 보입니다.
  - 화면: 항목은 한 줄(배지 이벤트/핸드폰/요금 + 이름 + 금액; 받음 초록, 아직 회색, 불확실 `+`, 요금 빨간 `−`, 0원 요금 줄은 숨김). 달 헤더에 받음/보상/비용/순수익, 이번 달만 펼치고 지난달·미래달은 접힘(누르면 펼침).
  - 각 리워드(이벤트 단계·회선 항목)를 누르면 해당 이벤트 상세 또는 회선 상세로 이동해 그 단계·항목으로 스크롤하고 잠깐 강조합니다(접힌 그룹은 펼침). ‹ 뒤로는 월별 보상으로 돌아옵니다.
  - 핸드폰: 항목의 `month`, 제외한 그룹은 빼고, 불확실 그룹은 앱의 `확정/최대`처럼 예상(확정) 대신 `불확실`로 따로 셉니다. 받은 = 받음 체크.
  - 달: 시점(없으면 제목)의 첫 `월/일`. `11/30까지` 같은 마감일은 건너뜁니다. 날짜가 없으면 **월 미정**.
  - 연도: 이벤트의 첫 날짜를 오늘 기준 9개월 전~2개월 후 사이 해로 두고, 그 뒤 날짜는 그 달부터 12개월 안에 놓습니다 (12/16 → 1/16 → … → 11/16 이면 마지막은 다음 해 11월).
  - 받은: 체크된 **받는 단계**(제목에 `수령`·`받기`·`확인`)만. 결제·사용처럼 돈이 나중에 들어오는 단계는 체크해도 예상에 남습니다.
  - 같은 돈을 두 이벤트에 금액으로 적으면 두 번 셉니다. 한쪽은 `5천 원 상품권`처럼 금액이 아닌 말로 적으세요(금액형은 `5천 원`, `1만 원`처럼 금액만 적은 것).
- 진행 중 / 완료 상태: 모든 단계를 체크하면 자동으로 **완료**, 하나라도 해제하면 **진행 중**으로 바뀝니다. 직접 바꿀 수도 있어요. 직접 완료로 둔 뒤 남은 단계를 더 체크해도 완료가 유지되고, 체크를 하나라도 빼면 다시 진행 중이 됩니다.
- 이벤트 목록에서 이름·리워드·메모를 검색하고 진행 중/완료로 걸러 볼 수 있습니다. 아래 탭을 옮겼다가 돌아오면 보던 화면으로 가고, 같은 탭을 다시 누르면 그 탭의 처음으로 갑니다. 이벤트·단계·회선을 지운 직후 몇 초 동안 실행 취소할 수 있습니다. 회선 편집을 저장하지 않고 나가면 한 번 묻습니다.
- 오프라인에서도 동작합니다 (서비스 워커 캐시).

## 데이터 저장 / Data storage

데이터는 기기 브라우저의 **localStorage**(`event-tracker:v1` 키)에 저장됩니다. 핸드폰 회선도 같은 상태의 `phone` 필드(`{ lines, tombstones }`)에 들어갑니다(핸드폰 앱의 localStorage는 쓰지 않습니다). 동기화를 켜면 이 값이 오프라인 캐시 역할을 하고, 같은 내용을 동기화 서버에도 보냅니다.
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
- **핸드폰(`phone`):** 회선은 id → 번호, 그룹은 id, 항목은 id → (그룹, 이름)으로 맞춥니다. 받음·현금전환은 OR, 다른 값은 회선 `updatedAt`이 늦은 쪽. 삭제는 `phone.tombstones`(회선 `<id>`, 그룹·항목 `<회선 id>/<id>`).
  - 한쪽에 `phone`이 아예 없으면(옛 버전 앱) 있는 쪽을 그대로 씁니다. 없는 것은 삭제가 아닙니다. 마지막으로 맞춘 버전 그대로여도 이 기기가 본 적 없는 서버 회선·항목이 있으면 덮어쓰지 않고 합쳐서 올립니다. 모르는 최상위 키도 버리지 않습니다.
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
| `styles.css` | 스타일 (라이트 테마, safe-area 대응) |
| `model.js` | 데이터 모델: 정규화, 합치기(merge, `phone` 포함), tombstone, 동기화 판단(`planSync`), 금액 읽기(`parseWon`), 이벤트 월별 리워드(`monthlyRewards`) |
| `phone.js` | 핸드폰 회선 계산(합계·일정·이벤트 기간·7개월째), 백업 마이그레이션·가져오기, 월별 보상(`monthlyBoard`) |
| `phone-defaults.js` | 기본 회선 2개 원본(`source`)과 문서화한 정정(`corrections`) |
| `app.js` | 상태 관리, 렌더링, localStorage, 동기화 |
| `sw.js` | 서비스 워커 (앱 셸 프리캐시, network-first + 오프라인 캐시) |
| `manifest.json` | 웹 앱 매니페스트 |

서비스 워커는 **network-first**입니다. 온라인이면 매번 서버에 재검증(`cache: "no-cache"`)해서 최신 파일을 쓰고, 받은 응답을 캐시에 넣어 둡니다. 응답이 너무 느리면(일반 파일 3초, `sw.js`는 8초) 캐시를 쓰고, 그 뒤 15초 동안은 같은 캐시를 이어서 써서 한 화면이 서로 다른 버전으로 섞이지 않게 합니다. 오프라인일 때도 캐시를 씁니다.
캐시 이름은 `sw.js`의 `CACHE_NAME`(`event-tracker-v14`)입니다. 데이터 형식이나 앱 셸 파일 목록이 바뀌면 올립니다. 새 서비스 워커는 활성화될 때 현재 이름이 아닌 `event-tracker`, `event-tracker-*` 캐시를 지웁니다.
**폰에서 새 버전 받기:** 온라인에서 앱을 열면 새 서비스 워커가 설치되고 화면이 한 번 자동으로 새로고침됩니다. 안 바뀌었으면 앱을 완전히 닫았다가 다시 여세요.

The service worker is network-first; the cache is only an offline fallback. `CACHE_NAME` is versioned and old caches (including the unversioned `event-tracker`) are removed on activate. Open the app online once (it reloads itself when the new worker takes over), or close and reopen it.

```bash
node --test test/*.test.js   # merge, tombstone, planSync(phone 포함), parseWon, 월별 리워드, 핸드폰 기본값·7개월째·가져오기
```

모든 경로가 상대 경로(`./`)라서 GitHub Pages 하위 경로(`/event-tracker/`)에서도 그대로 동작합니다.
