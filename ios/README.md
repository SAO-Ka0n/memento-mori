# 오늘 받은 하루 iOS 앱과 위젯

웹앱(https://sao-ka0n.github.io/memento-mori/)을 띄우는 WKWebView 껍데기와 WidgetKit 위젯 3종.

| 위젯 | 위치 | 보여 주는 것 |
|---|---|---|
| 목표 | 잠금화면 직사각형 | 오늘의 단 한 가지, 이번 주 목표 2개 |
| 체중 | 잠금화면 원형 | 건강 앱의 최근 체중 |
| 오늘 | 홈 화면 중간 | 단 한 가지·이번 주 목표, 오늘 일정, 체중 |

웹앱은 처음 열 때, 저장할 때, 화면에 돌아올 때 `window.webkit.messageHandlers.widget`으로 목표를 넘긴다. 앱이 App Group(앱과 위젯이 함께 쓰는 저장소)에 저장하면 위젯이 읽는다. 체중과 일정은 위젯이 HealthKit과 캘린더(EventKit)에서 직접 읽는다. 이 위젯 연결 과정에서 서버로 보내는 데이터는 없다.

## Mac에서 무료 Apple 계정으로 iPhone에 설치

준비: Mac, Xcode(App Store), iPhone과 USB 케이블, Apple ID.

1. 프로젝트 만들기 (터미널)
   ```sh
   brew install xcodegen
   git clone https://github.com/SAO-Ka0n/memento-mori.git
   cd memento-mori/ios
   xcodegen generate
   open Haru.xcodeproj
   ```
2. Xcode → Settings → Accounts에서 Apple ID를 더한다. "Personal Team"이 생긴다.
3. 왼쪽에서 Haru 프로젝트 → 타깃 **Haru**와 **HaruWidgets** 각각 Signing & Capabilities에서
   - Automatically manage signing 켜기
   - Team: (내 이름) (Personal Team)
   - App Groups에서 두 타깃 모두 `group.io.github.saoka0n.adaygiven`에 체크돼 있는지 확인한다. 그룹을 바꿨다면 `project.yml`의 `&haruGroup`에 지정한 이름을 확인한다.
4. 빨간 오류가 나면:
   - App Group에 경고가 있으면 두 타깃에서 같은 팀과 같은 그룹을 선택했는지 먼저 확인한다. 이름이 다른 팀에 등록됐다고 확인된 경우에만 `project.yml`의 `&haruGroup` 뒤 이름 한 곳을 바꾸고 `xcodegen generate`를 다시 한다. 앱과 위젯의 서명 요청과 실행 설정이 이 값을 함께 쓴다.
   - 처음 설치할 때 "bundle identifier is not available"이 뜨면 `PRODUCT_BUNDLE_IDENTIFIER` 두 곳을 내 고유 ID와 그 뒤에 `.widgets`가 붙은 ID로 바꾼다. 이미 설치한 앱의 ID를 바꾸면 기존 기록이 있는 앱과 달라진다.
5. iPhone 준비
   - USB로 연결하고 "이 컴퓨터를 신뢰" 누르기
   - 설정 → 개인정보 보호 및 보안 → 개발자 모드 켜기(재시동함)
6. Xcode 위쪽 기기 목록에서 내 iPhone을 고르고 ▶(⌘R).
7. iPhone에서 "신뢰하지 않는 개발자"가 뜨면: 설정 → 일반 → VPN 및 기기 관리 → 내 Apple ID → 신뢰. 다시 앱을 연다.
8. 앱을 처음 열면 캘린더와 건강(체중 읽기)을 묻는다. 허용해야 위젯의 그 칸이 채워진다.

### 기존 기록 옮기기 (한 번만)

앱 안의 웹앱은 Safari 홈 화면 앱과 저장 공간이 따로다.
Safari 홈 화면 앱 → 설정 → 백업 → 내보내기 → 파일에 저장 → iOS 앱 → 설정 → 백업 → 불러오기.

### 아침·밤·질문 알림 켜기

앱은 공개 사이트를 연다. 새 웹 페이지를 배포하고 알림 기능을 포함한 앱을 설치해야 설정에 **아이폰 알림**이 보인다. 일반 웹과 이전 버전의 앱에서는 캘린더 파일을 쓸 수 있다.

1. 앱의 **설정**에서 아침·밤 시각과 하루 질문 횟수를 고른다. 처음에는 아침 8시, 밤 10시, 질문 4회다.
2. **아이폰 알림 → 알림 켜기**를 누르고 허용한다. 캘린더에 이미 같은 일정을 추가했다면 두 번 울릴 수 있다. 앱은 기존 일정을 지우지 않는다.
3. 시간을 바꾸거나 질문 수를 바꾼 다음 **저장**을 누른다. 질문만 끄려면 0회를 고른다. **끄기**는 이 앱이 예약한 세 종류를 모두 취소한다.

아침 알림을 누르면 오늘의 단 한 가지로, 밤 알림은 일기 쓰기로, 질문은 해당 질문의 ‘지금’ 기록으로 간다. 아침 확인을 아직 안 했다면 먼저 ‘눈을 떴다’를 직접 누른다. 낮 질문은 아침과 밤에서 각각 30분을 비우고 요일별 무작위 시각을 정해 매주 반복한다.

아이폰이 직접 알림을 예약한다. 소리와 잠금화면 표시는 기기 설정을 따르며, 무음이나 집중 모드에서는 조용히 전달될 수 있다. 거절했다면 **설정 열기**에서 알림을 허용한 뒤 앱에서 다시 켠다. [Apple의 기기 알림 안내](https://developer.apple.com/documentation/usernotifications/scheduling-a-notification-locally-from-your-app)도 참고한다.

### 위젯 올리기

- 잠금화면: 잠금화면을 길게 누르기 → 사용자화 → 잠금 화면 → 시계 아래 칸 → "오늘 받은 하루"에서 목표(직사각형), 체중(원형).
- 홈 화면: 빈 곳을 길게 누르기 → 왼쪽 위 + (편집) → "오늘 받은 하루" 검색 → 중간 크기 "오늘".

### 위젯에서 목표만 비어 있을 때

목표 수정본을 처음 받을 때는 Mac 저장소 루트에서 `git fetch origin` 후 `git switch codex/widget-goals`를 실행한다. 이 브랜치에서 빌드한 앱도 공개 사이트를 연다. 웹 수정이 배포되기 전에는 기존 사이트의 저장 동작과 새 네이티브 앱 조합으로 실행된다.

1. Mac에서 저장소 루트로 이동해 `python3 ios/check-widget-signing.py`를 실행한다. 기존 설치본을 진단할 때는 다시 빌드하기 전에 실행한다. 최근 실기기용 빌드의 두 서명에 같은 팀과 앱이 쓰는 공유 그룹이 있는지 확인한다. 다른 빌드를 검사하려면 명령 뒤에 `Haru.app`을 끌어다 놓는다.
2. 실패하면 **Haru**와 **HaruWidgets** 양쪽의 Signing & Capabilities → App Groups에서 같은 그룹을 체크한다. 두 타깃의 Team도 같아야 한다. 원래 앱을 지우지 말고 Xcode에서 덮어 설치한 뒤 검사를 반복한다.
3. Xcode로 설치한 앱에서 오늘의 단 한 가지와 이번 주 목표에 서로 다른 문구를 적고 홈 화면과 잠금화면에서 확인한다. 올해·이달 목표는 대상에 포함되지 않는다. 앱에 돌아와 글을 지우고 위젯에서도 사라지는지 본다.
4. 서명이 맞는데도 비어 있으면 Xcode 콘솔에서 `Haru widget`을 찾는다. `invalid web snapshot`은 웹 메시지 형식 오류, `App Group unavailable`은 공유 저장소 접근 실패다. `snapshot sent to App Group`은 앱 쪽 쓰기 요청까지 도달했다는 뜻이다. 위젯 프로세스의 `missing snapshot`이나 `cannot decode snapshot`은 각각 저장값 없음과 읽기 형식 오류를 가리킨다. 로그에 목표 내용은 남기지 않는다.

### 7일마다

무료 계정으로 설치한 앱은 7일 뒤 열리지 않는다. 그 전에 iPhone을 Mac에 연결하고 Xcode에서 ▶를 다시 누르면 7일이 다시 시작된다. 앱을 지우지 않고 덮어 설치하므로 기록은 남는다.

## 시뮬레이터에서 위젯 보기

1. Xcode 기기 목록에서 iPhone 16 시뮬레이터를 고르고 ▶.
2. 시뮬레이터의 건강 앱에서 체중을 하나 넣고, 캘린더 앱에서 오늘 일정을 몇 개 만든다.
3. 위의 "위젯 올리기"처럼 홈 화면과 잠금화면(⌘L로 잠금)에 위젯을 올린다.
4. ⌘S로 스크린샷(바탕화면에 저장).

## CI

`.github/workflows/ios.yml`이 `ios/`가 바뀔 때마다 macOS 서버에서 빌드·시험하고 결과를 `ios-out`에 올린다. `bridge-lock.png`와 `bridge-home.png`는 WKWebView에서 받은 테스트 목표로 그린다. 나머지 위젯 PNG는 예시와 빈 상태다. CI 빌드는 서명하지 않으므로 실제 공유 권한은 위의 Mac 검사로 따로 확인한다.
