# iOS 위젯 인수인계 (2026-12-20)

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
- [첫 수정본의 CI](https://github.com/SAO-Ka0n/memento-mori/actions/runs/50532224823)에서 8개 시험을 통과했다. 웹에서 받은 값은 실제 WKWebView를 거쳐 Swift까지 확인했다. 이 실행은 서명이 없어 `App Group unavailable`이 기록됐다. 실기기 서명은 별도로 확인해야 한다.
- 무료 Apple 계정(Personal Team)으로 서명 오류 없이 실기기 설치 완료. 7일마다 다시 설치해야 한다.

## 막힌 문제: 위젯에 목표가 안 나온다

Xcode로 설치한 앱에서 단 한 가지나 이번 주 목표를 적었지만 위젯에는 빈 상태 문구가 나왔다. 홈 위젯에서 일정 또는 체중은 보였다. 둘은 위젯이 직접 읽으므로 이 증상만으로 App Group 문제라고 단정할 수 없다.

### 확인한 것과 수정한 것

- 수정 전 Edge와 WebKit에서 일반 입력은 전달됐다. 입력 이벤트가 끝나는 시점에는 마지막 변경이 타이머에 남았고, 앱 복귀 때는 메시지가 오지 않았다. 저장과 동시에 전송하고 복귀 때 다시 보내도록 고쳤다.
- 네이티브는 입력 중 0.8초 동안 모은 위젯 갱신을 앱이 비활성 상태로 바뀔 때 바로 요청한다. App Group에 접근할 수 없으면 앱 전용 저장소로 대신 쓰지 않고 원인을 기록한다. 기존 그룹 이름과 저장 키는 유지했다.
- 기기의 달력 설정에 따라 연도가 달라져도 웹의 날짜와 비교할 수 있도록 위젯의 날짜 키에는 현지 시각과 서기 연도를 쓴다.
- 웹 회귀 검사 명령은 저장소 루트에서 `node tests/widget-bridge.mjs`와 `node tests/widget-bridge.mjs --webkit`이다. 각각 playwright-core와 Edge 또는 Playwright WebKit이 필요하다. 두 엔진에서 각각 5개를 통과했고 `tests/layout.mjs`의 23가지 화면 크기에서 넘침은 0건이었다.

### 다음 확인은 설치에 사용한 Mac과 iPhone에서

1. **기존 빌드를 덮기 전에** Mac 저장소 루트에서 `git fetch origin` → `git switch codex/widget-goals` → `python3 ios/check-widget-signing.py`로 앱과 위젯의 실제 서명을 확인한다. [검사 결과 읽는 법](README.md#위젯에서-목표만-비어-있을-때)을 참고한다.
2. 수정한 네이티브 앱은 이 브랜치에서 `cd ios && xcodegen generate` 후 두 타깃의 팀과 App Groups를 확인하고 다시 설치한다. 앱을 지우거나 기존 번들 ID를 바꾸지 않는다.
3. 오늘과 이번 주에 각각 다른 문구를 적어 홈·잠금 위젯에서 입력, 수정, 삭제를 확인한다. 여전히 빈칸이면 앱과 위젯 콘솔에서 `Haru widget`을 검색한다. 실제 원인은 이 확인 전까지 미확정이다.

## 아직 확인 안 한 것

- 잠금 중 체중 갱신과 일정 표시가 각각 정상인지
- CI 첫 실행에서 앱 스크린샷에 캘린더 권한 창이 남았다. 시험이 처음 띄우는 앱에도 `HARU_SKIP_PERMISSIONS`를 지정했다. 실제 설치는 이 설정에 영향을 받지 않는다.

## 하지 말 것

- Supabase secret 키나 service_role 키를 앱·저장소에 넣지 않는다. publishable 키만 된다.
- 서명 인증서, Apple 키, 비밀번호를 공개 저장소에 올리지 않는다. 유료 계정을 쓰게 되면 GitHub Secrets에 둔다.
- 사용자 대신 계정을 만들거나 비밀번호를 입력하지 않는다.
- main에 push하면 바로 라이브 사이트에 배포된다. push 전에 사용자에게 묻는다.
- Mac 세션과 Windows 세션이 같은 파일을 동시에 고치지 않는다. 코드는 한쪽에서만 고친다.
