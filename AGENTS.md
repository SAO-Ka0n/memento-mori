# 오늘 받은 하루 (A Day Given)

e-ink용 메멘토 모리 일기 PWA. 한 파일짜리 웹앱(`index.html`)이고, GitHub Pages(https://sao-ka0n.github.io/memento-mori/)로 배포된다. main에 push하면 바로 라이브에 나간다.

사용자에게는 한국어로 답한다.

## 지금 이어서 할 일

iOS 위젯 작업 중이다. **[ios/HANDOFF.md](ios/HANDOFF.md)를 먼저 끝까지 읽는다.** 거기에 구조, 지금 상태, 막힌 문제, 패치 순서가 있다. 설치 방법은 [ios/README.md](ios/README.md)에 있다.

## 디자인 규칙

- 흑백만 쓴다. 애니메이션 없음. 모서리는 0.
- 한 화면에 들어가야 하고 스크롤이 없어야 한다. BOOX Go 7(632×840)과 iPhone(390×844)을 기준으로 본다.
- 글자는 `I18N.ko`, `I18N.en`에 둔다.

## 웹앱 규칙

- 저장소 키는 localStorage `"memento.v1"`. 수정은 `setField` → `stamp` → `save()` 순서로 흐른다.
- 하루는 새벽 4시에 바뀐다(`DAY_START_HOUR`, `logicalToday()`). 주는 월요일에 시작한다(`weekKey`).
- `fitToday()`는 화면이 넘치면 `.tight`, 그다음 `.no-quote`를 붙인다.

## 지킬 것

- main push, 배포, 머지는 할 때마다 사용자에게 먼저 묻는다.
- Supabase secret 키와 service_role 키는 앱이나 저장소에 넣지 않는다. publishable 키만 넣을 수 있다.
- 서명 인증서, Apple 키, Android keystore, 비밀번호는 공개 저장소에 올리지 않는다. 비밀번호는 사용자가 직접 입력한다.
- 사용자 대신 계정을 만들지 않는다. 사용자 이메일을 외부 서비스로 보내지 않는다.
- 큰 변경이나 모호한 요청은 고치기 전에 번호 붙인 질문과 추천 답을 먼저 보내고 답을 기다린다. 작은 수정은 바로 한다.
- 고친 뒤에는 실제로 실행해서 확인하고, 확인한 것과 못 한 것을 나눠서 보고한다.
