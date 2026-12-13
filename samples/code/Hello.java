// Count the words in a sentence and print the three most common.
import java.util.Map;
import java.util.TreeMap;

public class Hello {
    static final String TEXT = "the quick brown fox jumps over the lazy dog the end";

    public static void main(String[] args) {
        Map<String, Integer> counts = new TreeMap<>();
        for (String word : TEXT.toLowerCase().split("\\s+")) {
            counts.merge(word, 1, Integer::sum);
        }
        counts.entrySet().stream()
            .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
            .limit(3)
            .forEach(e -> System.out.println(e.getKey() + ": " + e.getValue()));
    }
}
