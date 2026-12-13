// Count the words in a sentence and print the three most common.
const text = "the quick brown fox jumps over the lazy dog the end";

function topWords(input, n = 3) {
	const counts = new Map();
	for (const word of input.toLowerCase().split(/\s+/)) {
		counts.set(word, (counts.get(word) ?? 0) + 1);
	}
	return [...counts].sort((a, b) => b[1] - a[1]).slice(0, n);
}

for (const [word, count] of topWords(text)) {
	console.log(`${word}: ${count}`);
}
