/* Count how often one word appears in a sentence. */
#include <stdio.h>
#include <string.h>

int count_word(char *text, const char *word) {
    int count = 0;
    for (char *token = strtok(text, " "); token != NULL; token = strtok(NULL, " ")) {
        if (strcmp(token, word) == 0) {
            count++;
        }
    }
    return count;
}

int main(void) {
    char text[] = "the quick brown fox jumps over the lazy dog the end";
    printf("the: %d\n", count_word(text, "the"));
    return 0;
}
