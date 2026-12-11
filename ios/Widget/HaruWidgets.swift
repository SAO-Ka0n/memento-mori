import SwiftUI
import WidgetKit

struct Entry: TimelineEntry { let date: Date; let board: Board }

/* 다시 그리는 때: 30분마다, 진행 중인 일정이 끝날 때, 새벽 4시(하루가 바뀔 때) 중 가장 이른 때.
   앱에서 목표를 고치면 앱이 바로 다시 그리게 한다(App/HaruApp.swift). */
struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: .now, board: .sample()) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        if context.isPreview { return completion(Entry(date: .now, board: .sample())) }
        Task { completion(await current().0) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        Task {
            let (entry, next) = await current()
            completion(Timeline(entries: [entry], policy: .after(next)))
        }
    }

    private func current() async -> (Entry, Date) {
        let now = Date()
        let weight = await Health.refresh()
        let events = Events.today(now: now)
        let snap = Store.load(Snapshot.self, "snapshot") ?? Snapshot()
        let board = Board.make(snap, now: now, weight: weight, agenda: events.items, calendarAllowed: Events.allowed)
        let next = [now.addingTimeInterval(30 * 60), events.nextChange, Day.nextRollover(after: now)].compactMap { $0 }.min() ?? now
        return (Entry(date: now, board: board), next)
    }
}

struct GoalsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "goals", provider: Provider()) { e in
            GoalsRect(b: e.board).containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("목표")
        .description("오늘의 단 한 가지와 이번 주 목표")
        .supportedFamilies([.accessoryRectangular])
    }
}

struct WeightWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "weight", provider: Provider()) { e in
            WeightCircle(b: e.board).containerBackground(.clear, for: .widget)
        }
        .configurationDisplayName("체중")
        .description("건강 앱의 최근 체중")
        .supportedFamilies([.accessoryCircular])
    }
}

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "today", provider: Provider()) { e in
            TodayMedium(b: e.board).containerBackground(.white, for: .widget)
        }
        .configurationDisplayName("오늘")
        .description("목표, 오늘 일정, 체중")
        .supportedFamilies([.systemMedium])
    }
}

@main
struct HaruWidgets: WidgetBundle {
    var body: some Widget {
        GoalsWidget()
        WeightWidget()
        TodayWidget()
    }
}
