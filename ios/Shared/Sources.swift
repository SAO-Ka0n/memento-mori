import EventKit
import HealthKit

/* 체중: HealthKit의 가장 최근 값. 잠금 상태에서는 건강 데이터를 읽을 수 없어서 마지막으로 읽은 값을 App Group에 둔다. */
enum Health {
    static let store = HKHealthStore()
    static let bodyMass = HKQuantityType(.bodyMass)

    static func latest() async -> Weight? {
        guard HKHealthStore.isHealthDataAvailable() else { return nil }
        return await withCheckedContinuation { done in
            let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
            let query = HKSampleQuery(sampleType: bodyMass, predicate: nil, limit: 1, sortDescriptors: [sort]) { _, samples, _ in
                guard let s = samples?.first as? HKQuantitySample else { return done.resume(returning: nil) }
                done.resume(returning: Weight(kg: s.quantity.doubleValue(for: .gramUnit(with: .kilo)), at: s.endDate))
            }
            store.execute(query)
        }
    }

    static func refresh() async -> Weight? {
        if let w = await latest() { Store.save(w, "weight"); return w }
        return Store.load(Weight.self, "weight")
    }
}

/* 오늘 일정: iPhone 캘린더 앱에 보이는 모든 캘린더. 종일 일정이 먼저, 나머지는 시작 순. 끝난 일정은 뺀다. */
enum Events {
    static var allowed: Bool { EKEventStore.authorizationStatus(for: .event) == .fullAccess }

    static func today(now: Date) -> (items: [Agenda], nextChange: Date?) {
        guard allowed else { return ([], nil) }
        let store = EKEventStore()
        let start = Calendar.current.startOfDay(for: now)
        guard let end = Calendar.current.date(byAdding: .day, value: 1, to: start) else { return ([], nil) }
        let events = store.events(matching: store.predicateForEvents(withStart: start, end: end, calendars: nil))
            .filter { $0.endDate > now }
            .sorted { ($0.isAllDay ? 0 : 1, $0.startDate) < ($1.isAllDay ? 0 : 1, $1.startDate) }
        let items = events.map { Agenda(time: $0.isAllDay ? nil : $0.startDate, title: $0.title ?? "") }
        let nextChange = events.filter { !$0.isAllDay }.map(\.endDate).min()
        return (items, nextChange)
    }
}
