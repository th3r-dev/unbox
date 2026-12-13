"""Count the words in a sentence and print the three most common."""
from collections import Counter

TEXT = "the quick brown fox jumps over the lazy dog the end"


def top_words(text: str, n: int = 3) -> list[tuple[str, int]]:
    return Counter(text.lower().split()).most_common(n)


if __name__ == "__main__":
    for word, count in top_words(TEXT):
        print(f"{word}: {count}")
