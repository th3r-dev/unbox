// Count the words in a sentence and print the three most common.
use std::collections::HashMap;

const TEXT: &str = "the quick brown fox jumps over the lazy dog the end";

fn top_words(text: &str, n: usize) -> Vec<(String, usize)> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    for word in text.to_lowercase().split_whitespace() {
        *counts.entry(word.to_string()).or_insert(0) += 1;
    }
    let mut pairs: Vec<_> = counts.into_iter().collect();
    pairs.sort_by(|a, b| b.1.cmp(&a.1));
    pairs.truncate(n);
    pairs
}

fn main() {
    for (word, count) in top_words(TEXT, 3) {
        println!("{word}: {count}");
    }
}
