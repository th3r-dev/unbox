// Count the words in a sentence and print the three most common.
package main

import (
	"fmt"
	"sort"
	"strings"
)

const text = "the quick brown fox jumps over the lazy dog the end"

func main() {
	counts := map[string]int{}
	for _, word := range strings.Fields(strings.ToLower(text)) {
		counts[word]++
	}
	words := make([]string, 0, len(counts))
	for word := range counts {
		words = append(words, word)
	}
	sort.Slice(words, func(i, j int) bool { return counts[words[i]] > counts[words[j]] })
	for _, word := range words[:3] {
		fmt.Printf("%s: %d\n", word, counts[word])
	}
}
