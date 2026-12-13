// Count the words in a sentence and print the three most common.
type Count = [word: string, count: number];

const text = "the quick brown fox jumps over the lazy dog the end";

export function topWords(input: string, n = 3): Count[] {
	const counts = new Map<string, number>();
	for (const word of input.toLowerCase().split(/\s+/)) {
		counts.set(word, (counts.get(word) ?? 0) + 1);
	}
	return [...counts].sort((a, b) => b[1] - a[1]).slice(0, n);
}

for (const [word, count] of topWords(text)) {
	console.log(`${word}: ${count}`);
}
