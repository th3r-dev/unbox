# Count the words in a sentence and print the three most common.
TEXT = "the quick brown fox jumps over the lazy dog the end"

def top_words(text, n = 3)
  text.downcase.split.tally.sort_by { |_, count| -count }.first(n)
end

top_words(TEXT).each do |word, count|
  puts "#{word}: #{count}"
end
