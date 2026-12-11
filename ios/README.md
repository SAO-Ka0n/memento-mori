# 오늘 받은 하루 iOS 앱과 위젯

웹앱(https://sao-ka0n.github.io/memento-mori/)을 띄우는 WKWebView 껍데기와 WidgetKit 위젯 3종.

| 위젯 | 위치 | 보여 주는 것 |
|---|---|---|
| 목표 | 잠금화면 직사각형 | 오늘의 단 한 가지, 이번 주 목표 2개 |
| 체중 | 잠금화면 원형 | 건강 앱의 최근 체중 |
| 오늘 | 홈 화면 중간 | 단 한 가지·이번 주 목표, 오늘 일정, 체중 |

데이터 흐름: 웹앱이 저장할 때 `window.webkit.messageHandlers.widget`으로 값을 넘김 → 앱이 App Group에 저장 → 위젯이 읽음. 체중은 HealthKit, 일정은 캘린더(EventKit)에서 위젯이 직접 읽는다. 아무것도 서버로 보내지 않는다.

## Mac에서 무료 Apple 계정으로 iPhone에 설치

준비: Mac, Xcode(App Store), iPhone과 USB 케이블, Apple ID.

1. 프로젝트 만들기 (터미널)
   ```sh
   brew install xcodegen
   git clone https://github.com/SAO-Ka0n/memento-mori.git
   cd memento-mori && git checkout ios-widget && cd ios
   xcodegen generate
   open Haru.xcodeproj
   ```
2. Xcode → Settings → Accounts에서 Apple ID를 더한다. "Personal Team"이 생긴다.
3. 왼쪽에서 Haru 프로젝트 → 타깃 **Haru**와 **HaruWidgets** 각각 Signing & Capabilities에서
   - Automatically manage signing 켜기
   - Team: (내 이름) (Personal Team)
4. 빨간 오류가 나면:
   - "bundle identifier is not available" 또는 App Group 이름이 이미 쓰인다는 오류 → 아래 세 곳의 `io.github.saoka0n.adaygiven`을 내 것으로(예: `com.내이름.haru`) 똑같이 바꾸고 `xcodegen generate`를 다시 한다.
     - `project.yml`의 `PRODUCT_BUNDLE_IDENTIFIER` 두 곳과 `group.…` 두 곳
     - `Shared/Board.swift`의 `Store.group`
5. iPhone 준비
   - USB로 연결하고 "이 컴퓨터를 신뢰" 누르기
   - 설정 → 개인정보 보호 및 보안 → 개발자 모드 켜기(재시동함)
6. Xcode 위쪽 기기 목록에서 내 iPhone을 고르고 ▶(⌘R).
7. iPhone에서 "신뢰하지 않는 개발자"가 뜨면: 설정 → 일반 → VPN 및 기기 관리 → 내 Apple ID → 신뢰. 다시 앱을 연다.
8. 앱을 처음 열면 캘린더와 건강(체중 읽기)을 묻는다. 허용해야 위젯의 그 칸이 채워진다.

### 기존 기록 옮기기 (한 번만)

앱 안의 웹앱은 Safari 홈 화면 앱과 저장 공간이 따로다.
Safari 홈 화면 앱 → 설정 → 백업 → 내보내기 → 파일에 저장 → iOS 앱 → 설정 → 백업 → 불러오기.

### 위젯 올리기

- 잠금화면: 잠금화면을 길게 누르기 → 사용자화 → 잠금 화면 → 시계 아래 칸 → "오늘 받은 하루"에서 목표(직사각형), 체중(원형).
- 홈 화면: 빈 곳을 길게 누르기 → 왼쪽 위 + (편집) → "오늘 받은 하루" 검색 → 중간 크기 "오늘".

### 7일마다

무료 계정으로 설치한 앱은 7일 뒤 열리지 않는다. 그 전에 iPhone을 Mac에 연결하고 Xcode에서 ▶를 다시 누르면 7일이 다시 시작된다. 앱을 지우지 않고 덮어 설치하므로 기록은 남는다.

## 시뮬레이터에서 위젯 보기

1. Xcode 기기 목록에서 iPhone 16 시뮬레이터를 고르고 ▶.
2. 시뮬레이터의 건강 앱에서 체중을 하나 넣고, 캘린더 앱에서 오늘 일정을 몇 개 만든다.
3. 위의 "위젯 올리기"처럼 홈 화면과 잠금화면(⌘L로 잠금)에 위젯을 올린다.
4. ⌘S로 스크린샷(바탕화면에 저장).

## CI

`.github/workflows/ios.yml`이 `ios/`가 바뀔 때마다 macOS 서버에서 빌드·시험하고, 위젯을 크기별로 그린 PNG와 앱 화면을 `ios-out` 아티팩트로 올린다. 서명은 하지 않는다.
