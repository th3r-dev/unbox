<?php
// Count the words in a sentence and print the three most common.
$text = "the quick brown fox jumps over the lazy dog the end";

function topWords(string $text, int $n = 3): array
{
    $counts = array_count_values(preg_split('/\s+/', strtolower($text)));
    arsort($counts);
    return array_slice($counts, 0, $n, true);
}

foreach (topWords($text) as $word => $count) {
    echo "$word: $count\n";
}
