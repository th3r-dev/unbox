// Count the words in a sentence and print the three most common.
let text = "the quick brown fox jumps over the lazy dog the end"

func topWords(_ text: String, n: Int = 3) -> [(String, Int)] {
    var counts: [String: Int] = [:]
    for word in text.lowercased().split(separator: " ") {
        counts[String(word), default: 0] += 1
    }
    return counts.sorted { $0.value > $1.value }.prefix(n).map { ($0.key, $0.value) }
}

for (word, count) in topWords(text) {
    print("\(word): \(count)")
}
