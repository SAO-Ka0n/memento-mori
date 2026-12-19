import Foundation
import OSLog

/* 웹앱이 넘긴 값(index.html의 pushWidget). App Group에 JSON으로 저장한다. */
struct Goal: Codable, Hashable { var text: String; var done: Bool }

struct Snapshot: Codable {
    var date = ""      // 그날(새벽 4시에 바뀌는 하루) yyyy-MM-dd
    var week = ""      // 그 주 월요일 yyyy-MM-dd
    var one = ""
    var oneDone = false
    var goals: [Goal] = []
    var lang = "ko"
}

struct Weight: Codable, Hashable { var kg: Double; var at: Date }

struct Agenda: Hashable { var time: Date?; var title: String }   // time이 nil이면 종일

enum Store {
    static let log = Logger(subsystem: "io.github.saoka0n.adaygiven", category: "Widget")
    static let group = Bundle.main.object(forInfoDictionaryKey: "HaruAppGroup") as? String
    private static let defaults: UserDefaults? = {
        guard let group, FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) != nil,
              let suite = UserDefaults(suiteName: group) else {
            log.error("Haru widget: App Group unavailable. Check Haru and HaruWidgets signing.")
            return nil
        }
        return suite
    }()

    static func load<T: Decodable>(_ type: T.Type, _ key: String) -> T? {
        guard let defaults else { return nil }
        guard let data = defaults.data(forKey: key) else {
            log.debug("Haru widget: missing \(key, privacy: .public)")
            return nil
        }
        do { return try JSONDecoder().decode(type, from: data) }
        catch {
            log.error("Haru widget: cannot decode \(key, privacy: .public)")
            return nil
        }
    }

    @discardableResult
    static func save<T: Encodable>(_ value: T, _ key: String) -> Bool {
        guard let defaults else { return false }
        do {
            defaults.set(try JSONEncoder().encode(value), forKey: key)
            return true
        } catch {
            log.error("Haru widget: cannot encode \(key, privacy: .public)")
            return false
        }
    }
}

/* 웹앱과 같은 날짜 규칙: 하루는 새벽 4시에 바뀌고, 주는 월요일에 시작한다. */
enum Day {
    static let startHour = 4
    static func logical(_ now: Date) -> Date {
        Calendar.current.startOfDay(for: now.addingTimeInterval(-Double(startHour) * 3600))
    }
    static func ymd(_ d: Date) -> String {
        // 웹의 getFullYear()는 기기에 설정한 달력과 관계없이 서기 연도를 쓴다.
        let c = Calendar(identifier: .gregorian).dateComponents(in: .current, from: d)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }
    static func monday(_ d: Date) -> Date {
        let weekday = Calendar.current.component(.weekday, from: d)   // 1 = 일요일
        return Calendar.current.date(byAdding: .day, value: -((weekday + 5) % 7), to: Calendar.current.startOfDay(for: d)) ?? d
    }
    static func nextRollover(after now: Date) -> Date {
        Calendar.current.nextDate(after: now, matching: DateComponents(hour: startHour, minute: 0), matchingPolicy: .nextTime)
            ?? now.addingTimeInterval(3600)
    }
}

/* 위젯 한 장이 보여 줄 것. 지난 날의 단 한 가지, 지난 주의 목표는 버린다. */
struct Board: Hashable {
    var one: String?
    var oneDone = false
    var goals: [Goal] = []
    var lang = "ko"
    var weight: Weight?
    var agenda: [Agenda] = []
    var calendarAllowed = true

    static func make(_ s: Snapshot, now: Date, weight: Weight?, agenda: [Agenda], calendarAllowed: Bool) -> Board {
        let today = Day.logical(now)
        let one = s.date == Day.ymd(today) && !s.one.isEmpty ? s.one : nil
        let goals = s.week == Day.ymd(Day.monday(today)) ? s.goals.filter { !$0.text.isEmpty } : []
        return Board(one: one, oneDone: one != nil && s.oneDone, goals: goals, lang: s.lang,
                     weight: weight, agenda: agenda, calendarAllowed: calendarAllowed)
    }

    static func sample(_ lang: String = "ko") -> Board {
        let ko = lang == "ko"
        let at = { (h: Int, m: Int) in Calendar.current.date(bySettingHour: h, minute: m, second: 0, of: .now) }
        return Board(
            one: ko ? "원고 한 꼭지 끝내기" : "Finish one chapter section", oneDone: false,
            goals: [Goal(text: ko ? "2장 퇴고" : "Revise chapter 2", done: true),
                    Goal(text: ko ? "주 3회 달리기" : "Run 3 times", done: false),
                    Goal(text: ko ? "엄마께 전화" : "Call mom", done: false)],
            lang: lang, weight: Weight(kg: 72.4, at: .now),
            agenda: [Agenda(time: nil, title: ko ? "분리수거" : "Recycling"),
                     Agenda(time: at(10, 0), title: ko ? "치과 정기 검진" : "Dentist checkup"),
                     Agenda(time: at(14, 30), title: ko ? "기획 회의" : "Planning meeting"),
                     Agenda(time: at(19, 0), title: ko ? "저녁 산책" : "Evening walk")])
    }
}
