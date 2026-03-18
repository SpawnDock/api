# Quiz TMA — Key Components

---

## QuestionCard

Displays the current question with multiple choice options.

```tsx
// components/QuestionCard.tsx
import WebApp from '@twa-dev/sdk';

interface Option {
  text: string;
  isCorrect: boolean;
}

interface Question {
  text: string;
  options: Option[];
}

interface QuestionCardProps {
  question: Question;
  questionNumber: number;
  total: number;
  onAnswer: (optionIndex: number, isCorrect: boolean) => void;
  answered: boolean;
  selectedIndex: number | null;
}

export function QuestionCard({
  question,
  questionNumber,
  total,
  onAnswer,
  answered,
  selectedIndex,
}: QuestionCardProps) {
  const handleSelect = (index: number) => {
    if (answered) return; // Lock after first answer
    onAnswer(index, question.options[index].isCorrect);
  };

  const getOptionStyle = (index: number): React.CSSProperties => {
    const base: React.CSSProperties = {
      padding: '14px 16px',
      borderRadius: 12,
      border: '2px solid transparent',
      background: 'var(--tg-secondary-bg)',
      color: 'var(--tg-text)',
      cursor: answered ? 'default' : 'pointer',
      textAlign: 'left',
      width: '100%',
      marginBottom: 8,
      fontSize: 15,
      transition: 'background 0.2s, border-color 0.2s',
    };

    if (!answered) return base;

    if (question.options[index].isCorrect) {
      return { ...base, background: '#1a472a', color: '#4ade80', borderColor: '#4ade80' };
    }

    if (index === selectedIndex && !question.options[index].isCorrect) {
      return { ...base, background: '#4a1515', color: '#f87171', borderColor: '#f87171' };
    }

    return { ...base, opacity: 0.5 };
  };

  return (
    <div style={{ padding: '0 16px' }}>
      {/* Progress */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ color: 'var(--tg-hint)', fontSize: 13 }}>
            Question {questionNumber} of {total}
          </span>
        </div>
        <div
          style={{
            height: 4,
            borderRadius: 2,
            background: 'var(--tg-secondary-bg)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${(questionNumber / total) * 100}%`,
              background: 'var(--tg-button-bg)',
              borderRadius: 2,
              transition: 'width 0.3s ease',
            }}
          />
        </div>
      </div>

      {/* Question text */}
      <h2
        style={{
          color: 'var(--tg-text)',
          fontSize: 18,
          fontWeight: 600,
          lineHeight: 1.4,
          marginBottom: 20,
        }}
      >
        {question.text}
      </h2>

      {/* Options */}
      {question.options.map((option, index) => (
        <button
          key={index}
          onClick={() => handleSelect(index)}
          disabled={answered}
          style={getOptionStyle(index)}
        >
          <span
            style={{
              display: 'inline-block',
              width: 24,
              height: 24,
              borderRadius: '50%',
              border: '2px solid var(--tg-hint)',
              marginRight: 10,
              verticalAlign: 'middle',
              textAlign: 'center',
              lineHeight: '20px',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {['A', 'B', 'C', 'D'][index]}
          </span>
          {option.text}
        </button>
      ))}
    </div>
  );
}
```

---

## Timer

Countdown timer bar with color change on low time.

```tsx
// components/Timer.tsx
interface TimerProps {
  timeLeft: number;
  totalTime: number;
}

export function Timer({ timeLeft, totalTime }: TimerProps) {
  const percentage = (timeLeft / totalTime) * 100;
  const isLow = timeLeft <= 10;

  return (
    <div style={{ padding: '0 16px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ color: 'var(--tg-hint)', fontSize: 13 }}>Time left</span>
        <span
          style={{
            color: isLow ? 'var(--tg-destructive, #ff3b30)' : 'var(--tg-text)',
            fontWeight: 700,
            fontSize: 15,
          }}
        >
          {timeLeft}s
        </span>
      </div>
      <div
        style={{
          height: 6,
          borderRadius: 3,
          background: 'var(--tg-secondary-bg)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${percentage}%`,
            background: isLow ? '#ff3b30' : 'var(--tg-button-bg)',
            borderRadius: 3,
            transition: 'width 0.9s linear, background 0.3s',
          }}
        />
      </div>
    </div>
  );
}
```

---

## Results

Final score screen with stats breakdown.

```tsx
// components/Results.tsx
import WebApp from '@twa-dev/sdk';

interface ResultsProps {
  score: number;
  total: number;
  timeTaken: number;
  onRetry: () => void;
  onShare: () => void;
}

export function Results({ score, total, timeTaken, onRetry, onShare }: ResultsProps) {
  const percentage = Math.round((score / total) * 100);

  const getGrade = () => {
    if (percentage >= 90) return { label: 'Excellent!', emoji: '🏆' };
    if (percentage >= 70) return { label: 'Good job!', emoji: '🌟' };
    if (percentage >= 50) return { label: 'Not bad!', emoji: '👍' };
    return { label: 'Keep practicing!', emoji: '💪' };
  };

  const { label, emoji } = getGrade();

  return (
    <div style={{ padding: 24, textAlign: 'center' }}>
      <div style={{ fontSize: 64, marginBottom: 8 }}>{emoji}</div>
      <h2 style={{ color: 'var(--tg-text)', margin: '0 0 4px', fontSize: 24 }}>{label}</h2>

      {/* Score circle */}
      <div
        style={{
          width: 120,
          height: 120,
          borderRadius: '50%',
          border: `6px solid var(--tg-button-bg)`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '24px auto',
        }}
      >
        <span style={{ fontSize: 32, fontWeight: 700, color: 'var(--tg-text)' }}>
          {score}/{total}
        </span>
        <span style={{ fontSize: 14, color: 'var(--tg-hint)' }}>{percentage}%</span>
      </div>

      {/* Stats */}
      <div
        style={{
          background: 'var(--tg-secondary-bg)',
          borderRadius: 12,
          padding: 16,
          marginBottom: 24,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 12,
        }}
      >
        <div>
          <div style={{ color: 'var(--tg-hint)', fontSize: 12 }}>Correct</div>
          <div style={{ color: '#4ade80', fontWeight: 700, fontSize: 20 }}>{score}</div>
        </div>
        <div>
          <div style={{ color: 'var(--tg-hint)', fontSize: 12 }}>Wrong</div>
          <div style={{ color: '#f87171', fontWeight: 700, fontSize: 20 }}>{total - score}</div>
        </div>
        <div>
          <div style={{ color: 'var(--tg-hint)', fontSize: 12 }}>Time</div>
          <div style={{ color: 'var(--tg-text)', fontWeight: 700, fontSize: 20 }}>{timeTaken}s</div>
        </div>
        <div>
          <div style={{ color: 'var(--tg-hint)', fontSize: 12 }}>Accuracy</div>
          <div style={{ color: 'var(--tg-text)', fontWeight: 700, fontSize: 20 }}>{percentage}%</div>
        </div>
      </div>

      <button
        onClick={() => {
          WebApp.HapticFeedback.impactOccurred('medium');
          onRetry();
        }}
        style={{
          width: '100%',
          padding: '14px',
          borderRadius: 12,
          border: '2px solid var(--tg-button-bg)',
          background: 'transparent',
          color: 'var(--tg-button-bg)',
          fontSize: 16,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Try Again
      </button>
    </div>
  );
}
```

---

## ShareButton

Shares quiz result via Telegram inline or link.

```tsx
// components/ShareButton.tsx
import WebApp from '@twa-dev/sdk';

interface ShareButtonProps {
  score: number;
  total: number;
  quizTitle: string;
}

export function ShareButton({ score, total, quizTitle }: ShareButtonProps) {
  const handleShare = () => {
    WebApp.HapticFeedback.impactOccurred('medium');

    const percentage = Math.round((score / total) * 100);
    const emoji = percentage >= 90 ? '🏆' : percentage >= 70 ? '🌟' : percentage >= 50 ? '👍' : '💪';
    const text = `${emoji} I scored ${score}/${total} (${percentage}%) on the "${quizTitle}" quiz!`;

    // Try inline share first
    if (WebApp.isVersionAtLeast('6.7')) {
      WebApp.switchInlineQuery(text, ['users', 'groups']);
    } else {
      // Fallback: share link
      const encoded = encodeURIComponent(text);
      WebApp.openTelegramLink(`https://t.me/share/url?text=${encoded}`);
    }
  };

  return (
    <button
      onClick={handleShare}
      style={{
        width: '100%',
        padding: '14px',
        borderRadius: 12,
        border: 'none',
        background: 'var(--tg-button-bg)',
        color: 'var(--tg-button-text)',
        fontSize: 16,
        fontWeight: 600,
        cursor: 'pointer',
        marginTop: 8,
      }}
    >
      Share Result
    </button>
  );
}
```
