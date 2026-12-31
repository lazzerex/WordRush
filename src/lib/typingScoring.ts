export function normalizeTypingText(value: string): string {
  return value.normalize('NFC');
}

export function scoreTypingSubmission(
  wordsTyped: string[],
  expectedWords: string[],
  duration: number
): {
  wpm: number;
  accuracy: number;
  correctChars: number;
  incorrectChars: number;
  totalWords: number;
} {
  let correctChars = 0;
  let incorrectChars = 0;
  let totalWords = 0;

  for (let i = 0; i < Math.min(wordsTyped.length, expectedWords.length); i++) {
    const typed = normalizeTypingText(wordsTyped[i] || '');
    const expected = normalizeTypingText(expectedWords[i] || '');
    totalWords++;

    if (typed === expected) {
      correctChars += expected.length + 1;
    } else {
      const minLength = Math.min(typed.length, expected.length);
      let matchingChars = 0;

      for (let j = 0; j < minLength; j++) {
        if (typed[j] === expected[j]) {
          matchingChars++;
        }
      }

      correctChars += matchingChars;
      incorrectChars += Math.abs(typed.length - expected.length) + (minLength - matchingChars) + 1;
    }
  }

  const timeInMinutes = duration / 60;
  const wpm = timeInMinutes > 0 ? Math.round(correctChars / 5 / timeInMinutes) : 0;
  const totalChars = correctChars + incorrectChars;
  const accuracy = totalChars > 0 ? Math.round((correctChars / totalChars) * 100) : 100;

  return { wpm, accuracy, correctChars, incorrectChars, totalWords };
}
