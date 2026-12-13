// Count the words in a sentence and print the three most common.
using System;
using System.Linq;

class Hello
{
    const string Text = "the quick brown fox jumps over the lazy dog the end";

    static void Main()
    {
        var top = Text.ToLower().Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .GroupBy(w => w)
            .OrderByDescending(g => g.Count())
            .Take(3);
        foreach (var g in top)
        {
            Console.WriteLine($"{g.Key}: {g.Count()}");
        }
    }
}
