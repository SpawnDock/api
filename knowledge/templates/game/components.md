# Game TMA — Key Components

---

## GameCanvas

Core canvas component with game loop and keyboard/touch controls.

```tsx
// components/GameCanvas.tsx
import { useRef, useEffect, useCallback } from 'react';
import WebApp from '@twa-dev/sdk';

interface GameCanvasProps {
  onScoreUpdate: (score: number) => void;
  onGameOver: (finalScore: number) => void;
  isPaused: boolean;
}

export function GameCanvas({ onScoreUpdate, onGameOver, isPaused }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animFrameRef = useRef<number>(0);
  const isRunning = useRef(false);

  // Game state stored in refs (not React state) to avoid re-renders
  const gameStateRef = useRef({
    score: 0,
    playerX: 50,
    playerY: 200,
    velocityY: 0,
    obstacles: [] as Array<{ x: number; y: number; w: number; h: number }>,
    lastObstacleTime: 0,
  });

  const WIDTH = window.innerWidth;
  const HEIGHT = WebApp.viewportStableHeight;

  const update = useCallback((timestamp: number) => {
    const state = gameStateRef.current;

    // Gravity
    state.velocityY += 0.5;
    state.playerY += state.velocityY;

    // Floor collision
    if (state.playerY >= HEIGHT - 50) {
      state.playerY = HEIGHT - 50;
      state.velocityY = 0;
    }

    // Spawn obstacles
    if (timestamp - state.lastObstacleTime > 1500) {
      state.obstacles.push({ x: WIDTH, y: HEIGHT - 80, w: 30, h: 80 });
      state.lastObstacleTime = timestamp;
    }

    // Move obstacles
    state.obstacles = state.obstacles.filter(o => o.x > -50);
    state.obstacles.forEach(o => { o.x -= 4; });

    // Score
    state.score += 1;
    if (state.score % 60 === 0) onScoreUpdate(Math.floor(state.score / 60));
  }, [HEIGHT, WIDTH, onScoreUpdate]);

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const state = gameStateRef.current;
    const tp = WebApp.themeParams;

    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = tp.bg_color ?? '#1a1a2e';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Player
    ctx.fillStyle = tp.button_color ?? '#2481cc';
    ctx.fillRect(state.playerX, state.playerY, 40, 40);

    // Obstacles
    ctx.fillStyle = tp.destructive_text_color ?? '#ff3b30';
    state.obstacles.forEach(o => ctx.fillRect(o.x, o.y, o.w, o.h));
  }, [WIDTH, HEIGHT]);

  const startLoop = useCallback(() => {
    isRunning.current = true;
    const loop = (ts: number) => {
      if (!isRunning.current) return;
      if (!isPaused) {
        update(ts);
        render();
      }
      animFrameRef.current = requestAnimationFrame(loop);
    };
    animFrameRef.current = requestAnimationFrame(loop);
  }, [update, render, isPaused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    startLoop();

    const handleTap = () => {
      gameStateRef.current.velocityY = -12;
      WebApp.HapticFeedback.impactOccurred('light');
    };
    canvas.addEventListener('click', handleTap);
    canvas.addEventListener('touchstart', handleTap);

    return () => {
      isRunning.current = false;
      cancelAnimationFrame(animFrameRef.current);
      canvas.removeEventListener('click', handleTap);
      canvas.removeEventListener('touchstart', handleTap);
    };
  }, [startLoop, WIDTH, HEIGHT]);

  return (
    <canvas
      ref={canvasRef}
      style={{ display: 'block', touchAction: 'none' }}
    />
  );
}
```

---

## Leaderboard

Displays top scores from the server.

```tsx
// components/Leaderboard.tsx
import { useState, useEffect } from 'react';
import WebApp from '@twa-dev/sdk';

interface LeaderboardEntry {
  rank: number;
  username: string;
  score: number;
  isCurrentUser: boolean;
}

export function Leaderboard() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/leaderboard', {
      headers: { 'X-Telegram-Init-Data': WebApp.initData },
    })
      .then(r => r.json())
      .then(data => {
        setEntries(data.entries);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) {
    return <div style={{ textAlign: 'center', padding: 40, color: 'var(--tg-hint)' }}>Loading...</div>;
  }

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ color: 'var(--tg-text)', marginBottom: 16 }}>Leaderboard</h2>
      {entries.map((entry) => (
        <div
          key={entry.rank}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 16px',
            borderRadius: 10,
            marginBottom: 8,
            background: entry.isCurrentUser
              ? 'var(--tg-button-bg)'
              : 'var(--tg-secondary-bg)',
            color: entry.isCurrentUser ? 'var(--tg-button-text)' : 'var(--tg-text)',
          }}
        >
          <span style={{ fontWeight: 700, fontSize: 18, minWidth: 30 }}>
            {entry.rank <= 3 ? ['🥇', '🥈', '🥉'][entry.rank - 1] : `#${entry.rank}`}
          </span>
          <span style={{ flex: 1 }}>{entry.username}</span>
          <span style={{ fontWeight: 700 }}>{entry.score.toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}
```

---

## ScoreDisplay

Real-time score display overlaid on the canvas area.

```tsx
// components/ScoreDisplay.tsx
interface ScoreDisplayProps {
  score: number;
  highScore: number;
}

export function ScoreDisplay({ score, highScore }: ScoreDisplayProps) {
  return (
    <div
      style={{
        position: 'absolute',
        top: 16,
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'space-between',
        padding: '0 16px',
        pointerEvents: 'none', // Don't block canvas touches
      }}
    >
      <div
        style={{
          background: 'rgba(0,0,0,0.5)',
          color: '#fff',
          borderRadius: 20,
          padding: '4px 12px',
          fontSize: 18,
          fontWeight: 700,
        }}
      >
        {score.toLocaleString()}
      </div>
      <div
        style={{
          background: 'rgba(0,0,0,0.5)',
          color: '#ffd700',
          borderRadius: 20,
          padding: '4px 12px',
          fontSize: 14,
        }}
      >
        Best: {highScore.toLocaleString()}
      </div>
    </div>
  );
}
```

---

## GameOverScreen

Full-screen overlay shown when the game ends.

```tsx
// components/GameOverScreen.tsx
import WebApp from '@twa-dev/sdk';
import { useEffect } from 'react';

interface GameOverScreenProps {
  score: number;
  highScore: number;
  isNewHighScore: boolean;
  onRestart: () => void;
  onLeaderboard: () => void;
}

export function GameOverScreen({ score, highScore, isNewHighScore, onRestart, onLeaderboard }: GameOverScreenProps) {
  useEffect(() => {
    // Haptic on game over
    WebApp.HapticFeedback.notificationOccurred('error');

    // MainButton for restart
    WebApp.MainButton.setText('Play Again');
    WebApp.MainButton.show();
    WebApp.MainButton.onClick(onRestart);

    return () => {
      WebApp.MainButton.offClick(onRestart);
      WebApp.MainButton.hide();
    };
  }, [onRestart]);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: 'rgba(0,0,0,0.8)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
      }}
    >
      <h1 style={{ color: '#fff', fontSize: 32, margin: 0 }}>Game Over</h1>
      {isNewHighScore && (
        <div style={{ color: '#ffd700', fontWeight: 700 }}>New High Score!</div>
      )}
      <div style={{ color: '#fff', fontSize: 48, fontWeight: 700 }}>
        {score.toLocaleString()}
      </div>
      <div style={{ color: '#aaa', fontSize: 16 }}>
        Best: {highScore.toLocaleString()}
      </div>
      <button
        onClick={onLeaderboard}
        style={{
          marginTop: 16,
          padding: '10px 24px',
          borderRadius: 20,
          border: '1px solid rgba(255,255,255,0.3)',
          background: 'transparent',
          color: '#fff',
          cursor: 'pointer',
        }}
      >
        View Leaderboard
      </button>
    </div>
  );
}
```
