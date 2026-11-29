# 이벤트 트래커 (Event Tracker)

은행·증권 프로모션 이벤트를 **단계별 체크리스트**로 관리하는 모바일용 PWA입니다.
A mobile-first PWA for tracking bank/securities promotion events as step-by-step checklists.

- 🔗 **앱 주소 / Live:** https://uhyun6907-boop.github.io/event-tracker/
- 단계 체크, 리워드 합계(금액형 + 주식·쿠폰 같은 기타 리워드), 시점/마감, 메모, 링크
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
- **충돌:** 다른 기기가 먼저 바꿨는데 이 기기에도 올리지 않은 변경이 있으면, 마지막 수정 시각이 더 늦은 쪽 전체를 씁니다(같으면 서버). 마지막으로 맞춘 서버 버전은 `event-tracker:sync-rev`에 기억합니다.
- **처음 맞출 때**(이 기기에서 그 키로 처음 동기화할 때)는 덮어쓰지 않고 합칩니다. 이름이 같은 이벤트, 제목이 같은 단계를 같은 것으로 보고, 어느 한쪽에서라도 체크한 단계는 체크된 채로 남기며, 한쪽에만 있는 이벤트·단계는 뒤에 붙입니다.
- 상단 제목 아래에 상태(동기화됨 · 방금 / 동기화 중… / 오프라인 / 키 필요 / 키 오류 / 동기화 실패)가 보입니다. 누르면 메뉴나 키 입력 창이 열립니다.
- **⋯ 메뉴 → 동기화 끄기**는 키와 동기화 기록만 지우고 기기의 데이터는 그대로 둡니다.

Devices that share the same sync key stay in sync. Enter the key via `#key=<key>` in the URL (it is removed from the address bar right away) or **⋯ → 동기화 키 입력**. The key is stored only in this device's localStorage and is never committed to the repo. Edits are saved locally first and pushed when online; on the first sync with a key, local and server data are merged so no checked step is lost.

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
| `app.js` | 상태 관리, 렌더링, localStorage, 동기화 |
| `sw.js` | 서비스 워커 (앱 셸 프리캐시, network-first + 오프라인 캐시) |
| `manifest.json` | 웹 앱 매니페스트 |

서비스 워커는 **network-first**입니다. 온라인이면 매번 서버에 재검증(`cache: "no-cache"`)해서 최신 파일을 쓰고, 받은 응답을 캐시에 넣어 둡니다. 오프라인일 때만 캐시를 씁니다. 그래서 앱 파일을 고친 뒤 버전 상수를 올릴 필요가 없습니다.
The service worker is network-first: online loads always revalidate with the server, and the cache is only an offline fallback. No version constant to bump.

모든 경로가 상대 경로(`./`)라서 GitHub Pages 하위 경로(`/event-tracker/`)에서도 그대로 동작합니다.
