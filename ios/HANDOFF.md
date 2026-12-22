# iOS 위젯 인수인계 (2026-12-22)

설치 방법은 [README.md](README.md)에 있다. 이 문서는 지금 상태와 막힌 문제만 적는다.

## 목표

아이폰 잠금화면·홈 화면 위젯에 보여 줄 것:
- 오늘의 단 한 가지와 이번 주 목표
- 오늘 캘린더 일정
- 체중(건강 앱)

웹(PWA)의 디자인(흑백, 모서리 0, 애니메이션 없음)을 따르고, 웹 동작(동기화·목표·일기)은 건드리지 않는다.

## 구조

| 부분 | 파일 | 하는 일 |
|---|---|---|
| 웹 → 앱 | `index.html`의 `pushWidget()` | 처음 열 때, 저장 직후, 화면에 돌아올 때 `window.webkit.messageHandlers.widget`으로 JSON을 보낸다. iOS 앱 밖에서는 아무것도 하지 않는다 |
| 껍데기 앱 | `App/HaruApp.swift` | WKWebView로 라이브 사이트를 띄운다. 받은 JSON을 App Group에 저장하고 위젯을 다시 그린다. 캘린더·건강 권한은 처음 한 번 묻는다 |
| 공유 | `project.yml`, `Shared/Board.swift` | `&haruGroup` 한 곳에서 앱과 위젯의 서명 요청과 실행 설정을 만든다. 하루는 새벽 4시, 주는 월요일에 바뀐다 |
| 공유 | `Shared/Sources.swift` | 건강(체중)과 캘린더(오늘 일정) 읽기 |
| 위젯 | `Widget/HaruWidgets.swift`, `Shared/WidgetViews.swift` | 잠금 직사각형(목표), 잠금 원형(체중), 홈 중간(오늘) |
| 시험 | `Tests/WidgetTests.swift` | WKWebView에서 목표 전달, 공유 그룹 설정, 갱신 시점, 날짜 규칙, 위젯 PNG 렌더 |
| CI | `.github/workflows/ios.yml` | macos-15에서 서명 없이 빌드·시험하고 위젯 PNG와 앱 화면을 artifact로 올린다 |

앱은 라이브 사이트를 띄우기 때문에, 웹만 고치면 main에 push하는 것으로 끝난다(재설치 불필요). Swift나 `project.yml`을 고쳤을 때만 Mac에서 `git pull` → `cd ios && xcodegen generate` → Xcode에서 ▶.

## 지금 상태

- 작업 시작 시 원격 main은 `6bbebee`. 라이브 HTML에 첫 실행과 저장 시 브리지가 있다. 수정은 `codex/widget-goals`에서 진행했다. 이 브랜치로 앱을 빌드해도 앱이 여는 웹 페이지는 공개 사이트다.
- [수정본 d7a1409의 iOS 검사](https://github.com/SAO-Ka0n/memento-mori/actions/runs/50533463774)에서 10개 시험이 통과했다. 앱이 처음 뜰 때부터 시험용 권한 요청을 건너뛰도록 설정한 뒤 `app.png`에서 캘린더 권한 창이 사라진 것도 확인했다.
- `merge/widget-goals`에서 main(`178a2ef`)과 `codex/widget-goals`(`cc1933f`)를 합쳤다. 합친 뒤 두 탭에서 동시에 쓸 때 동기화 전송 목록에서 한 칸이 빠지던 문제(40번 중 3번)와 '예전 저장본' 경고가 잘못 뜨던 문제를 `commitEdits`·`storageLock`에서 고쳤다. 수정 뒤 200번 반복에서 재발하지 않았다.
- 이전 버전은 무료 Apple 계정(Personal Team)으로 실기기에 설치했다. 수정본의 실기기 설치와 검증은 남아 있다.

## 막힌 문제: 위젯에 목표가 안 나온다

Xcode로 설치한 앱에서 단 한 가지나 이번 주 목표를 적었지만 위젯에는 빈 상태 문구가 나왔다. 홈 위젯에서 일정 또는 체중은 보였다. 둘은 위젯이 직접 읽으므로 이 증상만으로 App Group 문제라고 단정할 수 없다.

### 확인한 것과 수정한 것

- 수정 전 Edge와 WebKit에서 일반 입력은 전달됐다. 입력 이벤트가 끝나는 시점에는 마지막 변경이 타이머에 남았고, 앱 복귀 때는 메시지가 오지 않았다. 저장과 동시에 전송하고 복귀 때 다시 보내도록 고쳤다.
- 네이티브는 입력 중 0.8초 동안 모은 위젯 갱신을 앱이 비활성 상태로 바뀔 때 바로 요청한다. App Group에 접근할 수 없으면 앱 전용 저장소로 대신 쓰지 않고 원인을 기록한다. 기존 그룹 이름과 저장 키는 유지했다.
- 시뮬레이터에서 브랜치의 `index.html`을 WKWebView로 열고 보낸 ‘교정’과 ‘이번 주 원고’가 `bridge-lock.png`와 `bridge-home.png`에 표시됐다. 이 시험은 Swift가 받은 값을 바로 위젯 화면에 넘긴다. 서명 없는 CI에서는 `App Group unavailable`이 찍혔고, 공유 권한이 없을 때 앱 전용 저장소에 잘못 쓰지 않는 경로를 확인했다. 실기기에서 두 프로세스가 같은 값을 읽는지는 아직 모른다.
- 기기의 달력 설정에 따라 연도가 달라져도 웹의 날짜와 비교할 수 있도록 위젯의 날짜 키에는 현지 시각과 서기 연도를 쓴다.
- 웹 회귀 검사 명령은 저장소 루트에서 `node tests/widget-bridge.mjs`와 `node tests/widget-bridge.mjs --webkit`이다. 각각 playwright-core와 Edge 또는 Playwright WebKit이 필요하다. 두 엔진에서 각각 5개를 통과했고 `tests/layout.mjs`의 23가지 화면 크기에서 넘침은 0건이었다.

### Windows에서 확인한 웹 동작

- 로컬 서버에서 `6bbebee`를 연 뒤 새 버전으로 교체했다. 이전 HTML의 캐시 유효 시간을 10분으로 두면 Edge는 업데이트 때도 옛 페이지를 저장했다. `sw.js`가 설치할 때 파일을 다시 확인하도록 고친 뒤 Edge와 WebKit에서 서버를 끄고 다시 열어도 새 페이지가 열렸다. 이미 열려 있는 화면은 자동으로 바뀌지 않는다.
- 별도 시험에서 새 버전의 `privacy.html`이 503 오류를 반환하게 하자 두 브라우저 모두 업데이트를 중단했다. 서버를 끄고 다시 열었을 때 기존 앱과 입력한 목표가 남아 있었다.
- `node tests/offline.mjs`로 오프라인 목표 입력·재실행과 위젯 메시지, 알림 링크, 개인정보 처리방침을 검사한다. 업데이트 때 이 앱의 예전 캐시 두 개만 정리한다. Windows 시험은 웹에서 보낸 메시지까지 확인한다. 아이폰 앱의 오프라인 실행과 공유 저장소는 실기기에서 확인해야 한다.
- [동기화 명세](../docs/specs/sync-accounts.md)에 따라 가입 전부터 기기 간 동기화가 유료임을 표시했다. `node tests/sync-notice.mjs`는 가입 응답을 로컬에서 대신해 한국어·영어 안내와 입력 오류를 확인한다. 두 웹 시험은 뒤에 `--webkit`을 붙여 WebKit에서도 실행할 수 있다. 실제 가입, 요금제 변경, 두 기기 동기화는 보류 중이다.

### 아이폰 알림

- [알림 명세](../docs/specs/iphone-reminders.md)와 [설정 방법](README.md#아침밤질문-알림-켜기)을 참고한다. `index.html`은 알림을 지원하는 앱에서만 기기 설정을 표시한다. 일반 웹은 기존 캘린더 파일을 사용한다.
- `ReminderPlan`이 매일 아침·밤과 요일별 질문을 만들고, `ReminderScheduler`가 기기에 예약한다. `ReminderRouter`는 알림을 눌렀을 때 앱 페이지가 준비될 때까지 기다린다. 목표 공유 권한과 알림 권한은 별개다.
- `node tests/reminders.mjs`와 `node tests/reminders.mjs --webkit`은 기기 응답을 대신해 설정과 화면 이동을 검사한다. iOS 시험은 실제 웹 페이지와 알림 요청을 사용하고 시스템의 권한·예약 응답만 대신한다. CI의 `app.png`는 공개 사이트를 열므로 브랜치 화면과 다를 수 있다.
- CI의 `ios-out`에서 `reminder-off.png`와 `reminder-on.png`는 이 브랜치의 알림 설정 화면이다. `reminder-morning.png`, `reminder-question.png`, `reminder-night.png`는 각각의 알림 경로로 연 기록 화면이다. 시뮬레이터의 WKWebView에서 열어 캡처하며, 잠금화면 알림 도착은 별도로 확인한다.

### 다음 확인은 설치에 사용한 Mac과 iPhone에서

1. **기존 빌드를 덮기 전에** Mac 저장소 루트에서 `git fetch origin` → `git switch codex/widget-goals` → `python3 ios/check-widget-signing.py`로 앱과 위젯의 실제 서명을 확인한다. [검사 결과 읽는 법](README.md#위젯에서-목표만-비어-있을-때)을 참고한다.
2. 수정한 네이티브 앱은 이 브랜치에서 `cd ios && xcodegen generate` 후 두 타깃의 팀과 App Groups를 확인하고 다시 설치한다. 앱을 지우거나 기존 번들 ID를 바꾸지 않는다.
3. 오늘과 이번 주에 각각 다른 문구를 적어 홈·잠금 위젯에서 입력, 수정, 삭제를 확인한다. 여전히 빈칸이면 앱과 위젯 콘솔에서 `Haru widget`을 검색한다. 실제 원인은 이 확인 전까지 미확정이다.
4. 잠금 중 체중 갱신과 일정 표시도 각각 확인한다. 시험 전용 `HARU_SKIP_PERMISSIONS` 설정은 일반 설치에 적용되지 않는다.
5. 인터넷에 연결한 채 앱을 한 번 열고, 연결을 끊은 뒤 앱을 완전히 종료했다가 다시 연다. 기존 목표가 보이는지, 오프라인에서 수정한 목표가 다시 열어도 남고 위젯에 전달되는지 확인한다. 웹 변경을 배포하기 전에는 공개 사이트의 이전 버전으로 실행된다.
6. 웹과 앱 모두 업데이트한 뒤 아침 시각을 몇 분 뒤로 맞추고 알림을 켠다. 앱을 닫고 화면을 잠가 소리·표시와 눌렀을 때의 화면을 확인한다. 밤과 질문도 확인하고 원래 설정으로 되돌린다.

## 하지 말 것

- Supabase secret 키나 service_role 키를 앱·저장소에 넣지 않는다. publishable 키만 된다.
- 서명 인증서, Apple 키, 비밀번호를 공개 저장소에 올리지 않는다. 유료 계정을 쓰게 되면 GitHub Secrets에 둔다.
- 사용자 대신 계정을 만들거나 비밀번호를 입력하지 않는다.
- main에 push하면 바로 라이브 사이트에 배포된다. push 전에 사용자에게 묻는다.
- Mac 세션과 Windows 세션이 같은 파일을 동시에 고치지 않는다. 코드는 한쪽에서만 고친다.
