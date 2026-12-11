import SwiftUI
import WidgetKit

/* 앱의 지면과 같은 결: 흰 바탕, 검정 글자, 가는 선. 색·그림자·둥근 장식 없음.
   잠금화면 위젯은 iOS가 한 색으로 칠하므로 .primary만 쓴다. */
struct Words {
    let ko: Bool
    init(_ lang: String) { ko = lang != "en" }
    var one: String { ko ? "단 한 가지" : "One thing" }
    var noOne: String { ko ? "아직 정하지 않음" : "Not set yet" }
    var week: String { ko ? "이번 주" : "This week" }
    var noWeek: String { ko ? "이번 주 목표 없음" : "No goals this week" }
    var today: String { ko ? "오늘" : "Today" }
    var noEvents: String { ko ? "남은 일정 없음" : "Nothing left today" }
    var calendarOff: String { ko ? "앱을 열어 캘린더를 허용하세요" : "Open the app to allow Calendar" }
    var allDay: String { ko ? "종일" : "All day" }
    var weight: String { ko ? "체중" : "Weight" }
}

func kg(_ w: Weight?) -> String { w.map { String(format: "%.1f", $0.kg) } ?? "–" }

private let hm: DateFormatter = { let f = DateFormatter(); f.dateFormat = "HH:mm"; return f }()

/* 잠금화면 직사각형: 단 한 가지 + 이번 주 목표 두 개 */
struct GoalsRect: View {
    let b: Board
    var body: some View {
        let w = Words(b.lang)
        VStack(alignment: .leading, spacing: 1) {
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                if b.oneDone { Text("✓").font(.system(size: 13, weight: .heavy)) }
                Text(b.one ?? w.noOne).font(.system(size: 15, weight: .bold)).lineLimit(1)
            }
            if b.goals.isEmpty {
                Text(w.noWeek).font(.system(size: 12)).lineLimit(1)
            } else {
                ForEach(Array(b.goals.prefix(2).enumerated()), id: \.offset) { _, g in
                    Text("\(g.done ? "✓" : "–") \(g.text)").font(.system(size: 12)).lineLimit(1)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/* 잠금화면 원형: 체중 숫자만 */
struct WeightCircle: View {
    let b: Board
    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: -1) {
                Text(kg(b.weight)).font(.system(size: 17, weight: .bold)).monospacedDigit().minimumScaleFactor(0.6)
                Text("kg").font(.system(size: 9, weight: .medium))
            }
        }
    }
}

/* 홈 화면 중간: 왼쪽 목표, 오른쪽 오늘 일정, 아래 체중 */
struct TodayMedium: View {
    let b: Board
    var body: some View {
        let w = Words(b.lang)
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(w.one).font(.system(size: 10))
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    if b.oneDone { Text("✓").font(.system(size: 13, weight: .heavy)) }
                    Text(b.one ?? w.noOne).font(.system(size: 15, weight: .bold)).lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)   // 긴 문장도 두 줄까지 (목표 줄보다 먼저 자리를 받는다)
                }
                .layoutPriority(1)
                Rectangle().frame(height: 1).padding(.vertical, 3)
                Text(w.week).font(.system(size: 10))
                if b.goals.isEmpty {
                    Text(w.noWeek).font(.system(size: 12))
                } else {
                    ForEach(Array(b.goals.prefix(3).enumerated()), id: \.offset) { _, g in
                        Text("\(g.done ? "✓" : "–") \(g.text)").font(.system(size: 12)).lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
                if b.weight != nil {
                    Text("\(w.weight) \(kg(b.weight)) kg").font(.system(size: 10)).monospacedDigit()
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Rectangle().frame(width: 1)
            VStack(alignment: .leading, spacing: 4) {
                Text(w.today).font(.system(size: 10))
                if !b.calendarAllowed {
                    Text(w.calendarOff).font(.system(size: 12))
                } else if b.agenda.isEmpty {
                    Text(w.noEvents).font(.system(size: 12))
                } else {
                    ForEach(Array(b.agenda.prefix(4).enumerated()), id: \.offset) { _, a in
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(a.time.map { hm.string(from: $0) } ?? w.allDay)
                                .font(.system(size: 11, weight: .semibold)).monospacedDigit()
                                .frame(width: 38, alignment: .leading)
                            Text(a.title).font(.system(size: 12)).lineLimit(1)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .foregroundStyle(.black)
    }
}
