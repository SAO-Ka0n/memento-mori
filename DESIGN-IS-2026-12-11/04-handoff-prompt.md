# /make-plan 넘김 프롬프트

````
/make-plan Redesign "오늘 받은 하루" (index.html 단일 파일 PWA, 흑백 전자잉크 앱). Current design failed a Dieter Rams audit at 16/30 with critical gaps in principles #9 environmentally friendly (0), #4 understandable (1), #6 honest (1), #8 thorough (1), #10 as little design as possible (1).

Verdict paragraph (quoted):
> 16/30으로 기준인 20점에 못 미치고, 9번(환경)이 0점이다. 그래서 판정은 REDESIGN이다. 다만 점수가 깎인 곳은 대부분 문구 체계, 상태 처리, 글꼴 무게다. 화면 구조와 흑백 체계는 5번·7번에서 만점을 받았다. 따라서 다시 설계할 대상은 "말과 상태와 자원"이고, 화면의 뼈대는 살린다.

Why redesign and not refine: total 16 is below the 20 threshold and #9 scored 0 (first load 2.22 MB, 2.06 MB of it an unsubset Pretendard font preloaded at index.html:14 and :19).

Preserve from current design:
- Two-color system (#000/#fff only, 21:1), radius 0, no animation, no shadow: index.html:21-34. Audit scored #5 and #7 at 3/3 on this.
- Single unit scale `--u` with fitView shrink so every screen fits with no scroll (index.html:21-30 and fitView); tests/layout.mjs must stay at 0 failures across 23 sizes.
- Screen skeleton: header line (app name / nth day / date), 5 bottom tabs, mega remaining-days number, morning/night rites, 100-year month grid, diary write/cal/list/find, settings key-value rows.
- Data model and sync contract (ENTRY_FIELDS, stamp/setField, merge_entries) untouched.

Discard:
- Five names for one daily act (체크인 :459, 눈을 뜬 날 :454, 눈을 떴다 :490, 확인함 :459, 살아남았습니까 :427) and mixed 일기/기록, 불러오기/가져오기 vocabulary. Caused #4.
- Sync sign-up that hides that sync is paid/invite-only until after sign-up, plus a developer instruction in ko confirmOn ("Supabase에서 Confirm email을 끄세요", :472). Caused #6.
- `outline:0` with no focus replacement (:34) and native alert() for errors (:675, :1562, :1703); no success feedback anywhere. Caused #8.
- Duplicated affordances: unit cycling on both mega number (:961) and unit buttons (:965); uncheck on gate (:938) and settings (:1274); "로그인" label for both open-form (:1853) and submit (:1857); vestigial `:not([type=date])` (:217, :218, :225). Caused #10.
- Full 2.06 MB Pretendard preload with no unicode-range (:14, :19). Caused #9.

Top moves (verbatim):
1. #9 환경: Pretendard 2.06MB를 한글 상용 글자(KS X 1001의 2,350자 정도)와 영문만 남긴 부분 글꼴로 바꾸고, preload를 없앤다. 근거는 :14, :19다. 목표는 첫 로드 500KB 이하다.
2. #6 정직함: 동기화 줄에서 가입하기 전에 "동기화는 초대받은 계정만 됩니다"처럼 조건을 먼저 밝힌다. 한국어 confirmOn에서 Supabase 지시를 뺀다. 근거는 :466~472, :1851~1859다.
3. #4 이해하기 쉬움: 용어표를 하나 정해 모든 화면에 적용한다. "눈을 떴다" 하나로 통일, "불러오기"로 통일, 탭과 제목은 "일기"로 통일, "궁극 ·" 삭제, "연령대 기준"을 "10년 묶음 기준(생일마다/1월 1일마다)"으로, "캘린더에"를 "캘린더 파일 받기"로 바꾼다. 근거는 :411~490이다.
4. #8 꼼꼼함: 전역 :focus-visible{outline:2px solid var(--ink);outline-offset:2px}를 추가한다. 내보내기·불러오기·동기화 뒤에는 화면 안에 성공 줄을 띄우고 role=status를 붙인다. alert는 화면 안 메시지로 바꾼다. 근거는 :34, :675, :1562, :1703이다.
5. #10 최소한의 디자인 + #3 아름다움: 같은 일을 하는 버튼을 하나씩 뺀다(단위 바꾸기, 체크 취소, 로그인 이름). 오늘·목표 화면의 빈 공간(폰 기준 높이의 30%, 25%)은 위치를 다시 잡아 줄인다. 근거는 :938, :961/:965, :1274, :1853/:1857이다.

Redesign principles in priority order:
1. #4 Understandable: a first-time user can name every control; one glossary (ko and en) applied to every string.
2. #6 Honest: every label maps 1:1 to behavior; no feature promised before its condition is stated.
3. #9 Environmentally friendly: first load under 500 KB, nothing preloaded that the first screen doesn't need.

Deliverables for the plan:
- Glossary table (ko/en) for every concept, applied across I18N.
- Revised settings and sync-row flow (signed out, signing up, invite-only, signed in), low-fi, side by side with current.
- States checklist per screen: empty, loading, error, success, focus, disabled, with the exact text and element for each.
- Font subsetting step (tool, glyph set, resulting size) and a check that every string in I18N plus user text renders (fallback to system Korean font for missing glyphs).
- Tap-target pass: everything at least 44 px at 390 wide, or documented exception.
- Migration: none for data; users just reload. Cutover = all tests (tests/layout.mjs, diary, import, now) green and first-load bytes measured under 500 KB.

Anti-patterns to guard against:
- Porting old structure under new styling (the skeleton is kept on purpose; only words, states and resources change).
- Keeping old and new strings side by side.
- Adding color, icons, or motion to "fix" clarity; this app is black and white only.
- Treating the Preserve list as optional.
````
