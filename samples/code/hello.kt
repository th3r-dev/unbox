// Count the words in a sentence and print the three most common.
const val TEXT = "the quick brown fox jumps over the lazy dog the end"

fun topWords(text: String, n: Int = 3): List<Pair<String, Int>> =
    text.lowercase().split(Regex("\\s+"))
        .groupingBy { it }
        .eachCount()
        .toList()
        .sortedByDescending { it.second }
        .take(n)

fun main() {
    for ((word, count) in topWords(TEXT)) {
        println("$word: $count")
    }
}
