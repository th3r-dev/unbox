#!/usr/bin/env bash
# Count the words in a sentence and print the three most common.
set -euo pipefail

text="the quick brown fox jumps over the lazy dog the end"

tr ' ' '\n' <<< "$text" | sort | uniq -c | sort -rn | head -n 3 | while read -r count word; do
	echo "$word: $count"
done
