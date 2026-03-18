# Quiz App TMA — AI Prompt Guide

You are building a Telegram Mini App quiz. This guide provides TMA-specific patterns for quiz app development.

---

## Core Setup

```tsx
useEffect(() => {
  WebApp.expand();
  WebApp.ready();
}, []);
```

---

## MainButton Integration

Use `MainButton` for advancing through the quiz flow:

```tsx
type QuizState = 'intro' | 'question' | 'results';

useEffect(() => {
  if (quizState === 'intro') {
    WebApp.MainButton.setText('Start Quiz');
    WebApp.MainButton.show();
    WebApp.MainButton.onClick(startQuiz);
    return () => { WebApp.MainButton.offClick(startQuiz); WebApp.MainButton.hide(); };
  }

  if (quizState === 'question' && hasAnswered) {
    const isLast = currentIndex === questions.length - 1;
    WebApp.MainButton.setText(isLast ? 'See Results' : 'Next Question');
    WebApp.MainButton.show();
    WebApp.MainButton.onClick(nextQuestion);
    return () => { WebApp.MainButton.offClick(nextQuestion); WebApp.MainButton.hide(); };
  }

  if (quizState === 'results') {
    WebApp.MainButton.setText('Share Results');
    WebApp.MainButton.show();
    WebApp.MainButton.onClick(shareResults);
    return () => { WebApp.MainButton.offClick(shareResults); WebApp.MainButton.hide(); };
  }

  WebApp.MainButton.hide();
}, [quizState, hasAnswered, currentIndex]);
```

---

## BackButton

```tsx
// Show on questions, hide on intro
useEffect(() => {
  if (quizState === 'intro') {
    WebApp.BackButton.hide();
    return;
  }

  WebApp.BackButton.show();
  const handler = () => {
    WebApp.showConfirm('Exit quiz? Your progress will be lost.', (confirmed) => {
      if (confirmed) resetQuiz();
    });
  };
  WebApp.BackButton.onClick(handler);
  return () => { WebApp.BackButton.offClick(handler); WebApp.BackButton.hide(); };
}, [quizState, resetQuiz]);
```

---

## Haptic Feedback for Answers

```tsx
const handleAnswer = (optionIndex: number) => {
  if (hasAnswered) return; // Prevent double-tap

  setSelectedOption(optionIndex);
  setHasAnswered(true);

  const isCorrect = optionIndex === currentQuestion.correctIndex;

  if (isCorrect) {
    WebApp.HapticFeedback.notificationOccurred('success');
    setScore(s => s + 1);
  } else {
    WebApp.HapticFeedback.notificationOccurred('error');
  }
};
```

---

## Timer Implementation

Countdown timer with proper cleanup:

```tsx
const [timeLeft, setTimeLeft] = useState(30);
const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

useEffect(() => {
  if (quizState !== 'question') return;

  setTimeLeft(30);
  timerRef.current = setInterval(() => {
    setTimeLeft(prev => {
      if (prev <= 1) {
        clearInterval(timerRef.current!);
        // Auto-advance when time runs out
        handleTimeOut();
        return 0;
      }
      return prev - 1;
    });
  }, 1000);

  return () => {
    if (timerRef.current) clearInterval(timerRef.current);
  };
}, [currentIndex, quizState]);
```

---

## Sharing Results

Use `switchInlineQuery` or `sendData` to share quiz results:

```tsx
const shareResults = () => {
  const text = `I scored ${score}/${questions.length} on the ${quizTitle} quiz! 🎯`;

  // Option A: Share via inline mode
  WebApp.switchInlineQuery(text, ['users', 'groups', 'channels']);

  // Option B: Send data to bot, bot sends result message
  // WebApp.sendData(JSON.stringify({ type: 'quiz_result', score, total: questions.length }));

  // Option C: Open a pre-filled message link
  // const encodedText = encodeURIComponent(text);
  // WebApp.openTelegramLink(`https://t.me/share/url?url=https://t.me/MyBot&text=${encodedText}`);
};
```

---

## Question Shuffling

Always shuffle questions and options on quiz start to prevent memorization:

```tsx
function shuffle<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const startQuiz = useCallback(() => {
  const shuffled = shuffle(allQuestions).map(q => ({
    ...q,
    options: shuffle(q.options.map((opt, i) => ({ text: opt, isCorrect: i === q.correctIndex }))),
  }));
  setQuestions(shuffled);
  setCurrentIndex(0);
  setScore(0);
  setQuizState('question');
}, []);
```

---

## Quiz-Specific Rules

- **Disable answer buttons immediately after selection** — prevent double-taps that change the answer
- Show correct/wrong feedback visually (green/red) after answering — don't rely only on haptics
- Display remaining question count (e.g., "Question 3 of 10") in the header
- Animate the progress bar between questions
- Show `MainButton` for "Next" only AFTER the user has answered
- Use `viewportStableHeight` to prevent timer/header from shifting when keyboard appears
- Shuffle both question order and option order on each quiz start

---

## Common Mistakes to Avoid

- Do NOT allow re-answering after selection (disable buttons on answer)
- Do NOT use `alert()` — use `WebApp.showAlert()`
- Do NOT forget to `clearInterval` on timer cleanup
- Do NOT use `window.open()` for share links
- Do NOT skip haptic feedback — it's crucial for answer-correct/wrong UX
