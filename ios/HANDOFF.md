# iOS 위젯 인수인계 (2026-12-14)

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
| 웹 → 앱 | `index.html`의 `widgetBridge`, `pushWidget()` | `save()` 때마다 `window.webkit.messageHandlers.widget`으로 JSON을 보낸다. iOS 앱 밖에서는 아무것도 하지 않는다 |
| 껍데기 앱 | `App/HaruApp.swift` | WKWebView로 라이브 사이트를 띄운다. 받은 JSON을 App Group에 저장하고 위젯을 다시 그린다. 캘린더·건강 권한은 처음 한 번 묻는다 |
| 공유 | `Shared/Board.swift` | `Store.group = "group.io.github.saoka0n.adaygiven"`. 날짜 규칙은 웹과 같다(새벽 4시에 하루가 바뀌고, 주는 월요일에 시작) |
| 공유 | `Shared/Sources.swift` | 건강(체중)과 캘린더(오늘 일정) 읽기 |
| 위젯 | `Widget/HaruWidgets.swift`, `Shared/WidgetViews.swift` | 잠금 직사각형(목표), 잠금 원형(체중), 홈 중간(오늘) |
| 시험 | `Tests/WidgetTests.swift` | 날짜 규칙, 지난 값 버리기, 위젯 PNG 렌더 |
| CI | `.github/workflows/ios.yml` | macos-15에서 서명 없이 빌드·시험하고 위젯 PNG와 앱 화면을 artifact로 올린다 |

앱은 라이브 사이트를 띄우기 때문에, 웹만 고치면 main에 push하는 것으로 끝난다(재설치 불필요). Swift나 `project.yml`을 고쳤을 때만 Mac에서 `git pull` → `cd ios && xcodegen generate` → Xcode에서 ▶.

## 지금 상태

- main = 2dcb8d4. `ios-widget` 브랜치를 합쳤고 라이브 사이트에 브리지가 배포됐다.
- CI run 48942758386: 시험 4개 통과.
- 무료 Apple 계정(Personal Team)으로 서명 오류 없이 실기기 설치 완료. 7일마다 다시 설치해야 한다.

## 막힌 문제: 위젯에 목표가 안 나온다

앱에서 목표를 적어도 위젯에 나오지 않는다(2026-12-14 사용자 보고). 코드 로직에서는 틀린 곳을 못 찾았다. 원인 후보:

1. **App Group이 서명에 실제로 안 붙었다 (가장 유력).** 이 경우 앱과 위젯이 오류 없이 각자 자기 저장소만 본다.
   확인: Xcode에서 Haru와 HaruWidgets 두 타깃의 Signing & Capabilities → App Groups → `group.io.github.saoka0n.adaygiven` 체크 여부와 경고. 빌드한 `Haru.app`과 `PlugIns/HaruWidgets.appex`에 `codesign -d --entitlements -`를 실행해 `com.apple.security.application-groups`가 있는지 본다.
   그룹 이름이 이미 다른 팀에 등록돼 있으면 `project.yml`의 두 `group.` 값과 `Store.group`을 같이 바꾼다.
2. **앱이 예전 페이지를 띄웠다.** GitHub Pages 캐시는 최대 10분이다. 앱을 완전히 닫고 다시 연 뒤 목표를 한 번 고쳐 본다.

아직 모르는 것: 같은 위젯에서 일정·체중은 나오는지. 이게 나오고 목표만 비어 있으면 1번이다.

## 아직 확인 안 한 것

- 실기기에서 건강(체중)과 캘린더가 위젯에 나오는지
- CI 앱 스크린샷에 캘린더 권한 창이 남는 문제(`HARU_SKIP_PERMISSIONS`가 앱까지 안 가는 듯). 겉모습만의 문제다. `xcrun simctl privacy grant calendar`로 고칠 수 있을 것이다.

## 하지 말 것

- Supabase secret 키나 service_role 키를 앱·저장소에 넣지 않는다. publishable 키만 된다.
- 서명 인증서, Apple 키, 비밀번호를 공개 저장소에 올리지 않는다. 유료 계정을 쓰게 되면 GitHub Secrets에 둔다.
- 사용자 대신 계정을 만들거나 비밀번호를 입력하지 않는다.
- main에 push하면 바로 라이브 사이트에 배포된다. push 전에 사용자에게 묻는다.
- Mac 세션과 Windows 세션이 같은 파일을 동시에 고치지 않는다. 코드는 한쪽에서만 고친다.
