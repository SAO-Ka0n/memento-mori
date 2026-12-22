import Foundation
import UserNotifications

struct ReminderPlan: Codable, Equatable {
    static let prefix = "haru.reminder."
    let am: String
    let pm: String
    let n: Int
    let lang: String
    let morning: String
    let night: String
    let questions: [String]

    private enum PlanError: Error { case invalid }

    private func minutes(_ value: String) -> Int? {
        let bytes = Array(value.utf8)
        guard bytes.count == 5, bytes[2] == 58,
              [0, 1, 3, 4].allSatisfy({ (48...57).contains(bytes[$0]) }),
              let hour = Int(value.prefix(2)), hour < 24,
              let minute = Int(value.suffix(2)), minute < 60 else { return nil }
        return hour * 60 + minute
    }

    private var window: (start: Int, end: Int)? {
        guard let start = minutes(am), let end = minutes(pm), start != end,
              [0, 2, 3, 4, 5, 6, 8].contains(n), ["ko", "en"].contains(lang),
              questions.count == 6,
              ([morning, night] + questions).allSatisfy({
                  $0.count <= 200 && !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
              }) else { return nil }
        let finish = end < start ? end + 1440 : end
        guard n == 0 || finish - start - 60 >= n else { return nil }
        return (start, finish)
    }

    var isValid: Bool { window != nil }

    func requests() throws -> [UNNotificationRequest] {
        guard let (start, end) = window else { throw PlanError.invalid }
        func request(_ id: String, _ time: Int, _ body: String, _ route: String,
                     weekday: Int? = nil) -> UNNotificationRequest {
            var date = DateComponents()
            date.hour = time / 60 % 24
            date.minute = time % 60
            date.weekday = weekday.map { ($0 - 1 + time / 1440) % 7 + 1 }
            let content = UNMutableNotificationContent()
            content.body = body
            content.sound = .default
            content.userInfo = ["route": route]
            let trigger = UNCalendarNotificationTrigger(dateMatching: date, repeats: true)
            return UNNotificationRequest(identifier: Self.prefix + id, content: content, trigger: trigger)
        }

        var result = [request("morning", start, morning, "morning"),
                      request("night", end, night, "night")]
        guard n > 0 else { return result }

        // 먼저 최소 간격을 확보한 뒤 남은 시간에서 무작위로 뽑은 분을 순서대로 더한다.
        let span = end - start - 60 - 1
        let gap = min(60, span / (n - 1))
        let slack = span - gap * (n - 1)
        for day in 1...7 {
            let offsets = (0..<n).map { _ in Int.random(in: 0...slack) }.sorted()
            for (i, offset) in offsets.enumerated() {
                let time = start + 30 + i * gap + offset
                let q = ((day - 1) * n + i) % questions.count
                result.append(request("q.\(day).\(i)", time, questions[q], "now=\(q)", weekday: day))
            }
        }
        return result
    }
}
