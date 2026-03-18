# Mini Game TMA — AI Prompt Guide

You are building a Telegram Mini App game. This guide provides TMA-specific patterns and rules for game development.

---

## Core Setup

```tsx
useEffect(() => {
  WebApp.expand();
  WebApp.ready();
}, []);
```

---

## MainButton for Game Actions

Use `MainButton` for Play / Restart — the most prominent action at each game state:

```tsx
type GameState = 'idle' | 'playing' | 'paused' | 'game_over';

useEffect(() => {
  if (gameState === 'idle') {
    WebApp.MainButton.setText('Play');
    WebApp.MainButton.show();
    WebApp.MainButton.onClick(startGame);
    return () => {
      WebApp.MainButton.offClick(startGame);
      WebApp.MainButton.hide();
    };
  }

  if (gameState === 'game_over') {
    WebApp.MainButton.setText('Play Again');
    WebApp.MainButton.show();
    WebApp.MainButton.onClick(restartGame);
    return () => {
      WebApp.MainButton.offClick(restartGame);
      WebApp.MainButton.hide();
    };
  }

  // During play — hide MainButton so it doesn't block the canvas
  WebApp.MainButton.hide();
}, [gameState]);
```

---

## Canvas and Viewport

Lock canvas height to `viewportStableHeight` to prevent layout shifts during gameplay:

```tsx
const canvasRef = useRef<HTMLCanvasElement>(null);
const height = WebApp.viewportStableHeight;
const width = window.innerWidth;

useEffect(() => {
  const canvas = canvasRef.current;
  if (!canvas) return;
  canvas.width = width;
  canvas.height = height;
}, [width, height]);
```

---

## Game Loop with requestAnimationFrame

Never use `setInterval` for the game loop — use `requestAnimationFrame`:

```tsx
const animFrameRef = useRef<number>(0);
const isRunning = useRef(false);

const startLoop = useCallback(() => {
  isRunning.current = true;

  const loop = (timestamp: number) => {
    if (!isRunning.current) return;
    update(timestamp);
    render();
    animFrameRef.current = requestAnimationFrame(loop);
  };

  animFrameRef.current = requestAnimationFrame(loop);
}, [update, render]);

const stopLoop = useCallback(() => {
  isRunning.current = false;
  cancelAnimationFrame(animFrameRef.current);
}, []);

// Cleanup on unmount
useEffect(() => () => stopLoop(), [stopLoop]);
```

---

## Pausing When App is Backgrounded

Pause the game when the user switches to another app:

```tsx
useEffect(() => {
  const handleVisibility = () => {
    if (document.hidden) pauseGame();
    else if (gameState === 'playing') resumeGame();
  };

  document.addEventListener('visibilitychange', handleVisibility);
  return () => document.removeEventListener('visibilitychange', handleVisibility);
}, [gameState]);
```

---

## Haptic Feedback for Game Events

```tsx
// Player hit / damage taken
WebApp.HapticFeedback.impactOccurred('heavy');

// Collecting item / scoring
WebApp.HapticFeedback.impactOccurred('light');

// Button tap (play, restart)
WebApp.HapticFeedback.impactOccurred('medium');

// Level complete / win
WebApp.HapticFeedback.notificationOccurred('success');

// Death / game over
WebApp.HapticFeedback.notificationOccurred('error');

// Checkpoint / milestone
WebApp.HapticFeedback.notificationOccurred('warning');
```

---

## Phaser Integration

For Phaser games, initialize inside `useEffect` with an empty dep array and destroy on cleanup:

```tsx
import Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import WebApp from '@twa-dev/sdk';

export function GameCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: containerRef.current,
      width: window.innerWidth,
      height: WebApp.viewportStableHeight,
      backgroundColor: WebApp.themeParams.bg_color ?? '#1a1a2e',
      scene: [MainScene, GameOverScene],
      physics: {
        default: 'arcade',
        arcade: { gravity: { y: 300 } },
      },
    });

    return () => {
      game.destroy(true); // Clean up on unmount
    };
  }, []);

  return <div ref={containerRef} style={{ width: '100%', height: WebApp.viewportStableHeight }} />;
}
```

---

## Leaderboard Submission

Submit scores with debounce — not after every frame update:

```tsx
const submitScore = useMemo(
  () =>
    debounce(async (score: number) => {
      try {
        await fetch('/api/leaderboard', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Init-Data': WebApp.initData,
          },
          body: JSON.stringify({ score }),
        });
      } catch {
        // Silently fail — leaderboard is non-critical
      }
    }, 2000),
  []
);
```

---

## Game-Specific Rules

- Use `requestAnimationFrame` for game loop — never `setInterval` for rendering
- Keep canvas operations inside a `ref` — avoid React re-renders inside the game loop
- Keep canvas refs and game state **outside React state** — React re-renders kill frame rate
- Pause the game loop when `document.hidden` is true
- For Phaser: initialize in `useEffect(fn, [])` and call `game.destroy(true)` on cleanup
- Submit leaderboard scores debounced — not on every frame
- Use `WebApp.viewportStableHeight` for canvas height — never `100vh`
- Hide `MainButton` during active gameplay so it doesn't block the canvas

---

## Common Mistakes to Avoid

- Do NOT use `window.open()` — use `WebApp.openLink()`
- Do NOT use `alert()` — use `WebApp.showPopup()`
- Do NOT React state inside the game loop (causes re-renders every frame)
- Do NOT skip cleanup — cancel `requestAnimationFrame` on unmount
- Do NOT hardcode canvas size — use `window.innerWidth` and `viewportStableHeight`
