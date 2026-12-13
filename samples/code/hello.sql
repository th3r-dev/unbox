-- Count the words in a table and list the three most common.
CREATE TABLE words (word TEXT NOT NULL);

INSERT INTO words (word) VALUES
	('the'), ('quick'), ('brown'), ('fox'), ('jumps'),
	('over'), ('the'), ('lazy'), ('dog'), ('the'), ('end');

SELECT word, COUNT(*) AS count
FROM words
GROUP BY word
ORDER BY count DESC, word
LIMIT 3;
