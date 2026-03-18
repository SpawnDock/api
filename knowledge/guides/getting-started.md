# Getting Started with Telegram Mini Apps (TMA)

## What is a Telegram Mini App?

A Telegram Mini App (TMA) is a web application that runs inside the Telegram client via a built-in WebView. It is launched from a bot's menu button, inline keyboard button, or direct link. TMAs have access to the Telegram Web App API (`window.Telegram.WebApp`), which gives them:

- The current user's basic info (name, language, theme)
- Native UI controls: MainButton, BackButton, popups, haptics
- Secure data passing back to the bot
- Access to Telegram's color theme

TMAs are standard React/Vue/vanilla JS single-page apps — they just have an extra SDK that integrates with the Telegram shell.

---

## Project Setup: Vite + React + @twa-dev/sdk

### 1. Create the Vite project

```bash
npm create vite@latest my-tma -- --template react-ts
cd my-tma
npm install
```

### 2. Install the TMA SDK

```bash
npm install @twa-dev/sdk
```

`@twa-dev/sdk` is the most popular community wrapper around `window.Telegram.WebApp`. It provides TypeScript types and re-exports the global object.

### 3. Install routing

```bash
npm install react-router-dom
```

### 4. Basic project structure

```
src/
  main.tsx           # Entry point — call WebApp.ready() here
  App.tsx            # Root component with router
  pages/
    Home.tsx
    Detail.tsx
  components/
    MainButtonHandler.tsx
    BackButtonHandler.tsx
  hooks/
    useTheme.ts
  store/
    cartStore.ts      # or use Context
```

---

## Calling WebApp.ready()

**Always call `WebApp.ready()` as early as possible** — ideally in `main.tsx` before React renders, or inside the root component's `useEffect` with an empty dependency array.

```tsx
// main.tsx
import WebApp from '@twa-dev/sdk';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

WebApp.ready(); // Tell Telegram the app has loaded

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

If you skip `WebApp.ready()`, Telegram shows a loading spinner indefinitely.

---

## Applying the Telegram Theme

```tsx
// main.tsx or App.tsx
import WebApp from '@twa-dev/sdk';

// Apply Telegram CSS variables to :root so your CSS can use them
function applyTheme() {
  const root = document.documentElement;
  const tp = WebApp.themeParams;
  root.style.setProperty('--tg-bg', tp.bg_color ?? '#ffffff');
  root.style.setProperty('--tg-text', tp.text_color ?? '#000000');
  root.style.setProperty('--tg-hint', tp.hint_color ?? '#aaaaaa');
  root.style.setProperty('--tg-link', tp.link_color ?? '#2481cc');
  root.style.setProperty('--tg-button-bg', tp.button_color ?? '#2481cc');
  root.style.setProperty('--tg-button-text', tp.button_text_color ?? '#ffffff');
}

applyTheme();
WebApp.onEvent('themeChanged', applyTheme);
```

---

## Running Locally

```bash
npm run dev
```

The Vite dev server runs at `http://localhost:5173`. Telegram WebView requires HTTPS, so for local testing use **ngrok** or **Cloudflare Tunnel**:

```bash
# Option A: ngrok
npx ngrok http 5173

# Option B: Cloudflare Tunnel (free, no account needed)
npx cloudflared tunnel --url http://localhost:5173
```

Copy the HTTPS URL — you'll paste it into BotFather.

---

## Setting Up BotFather for Testing

1. Open [@BotFather](https://t.me/BotFather) in Telegram
2. Create a bot: `/newbot` → follow prompts → get `BOT_TOKEN`
3. Set the Mini App URL:
   - `/newapp` → select your bot → enter the ngrok HTTPS URL
   - Or: `/setmenubutton` → select your bot → enter URL
4. Open your bot in Telegram → tap the menu button → your app loads

### Getting the bot token for local dev

Store it as an env variable — never hard-code it:

```bash
# .env
VITE_BOT_TOKEN=123456:ABC-DEF...
```

---

## Important: HTTPS Requirement

Telegram's WebView **only loads HTTPS URLs**. `http://localhost` will not work from a real device. Always use a tunnel for local development.

---

## Minimal App.tsx

```tsx
import WebApp from '@twa-dev/sdk';
import { useEffect } from 'react';

export default function App() {
  useEffect(() => {
    WebApp.ready();
  }, []);

  return (
    <div style={{ padding: 16, color: 'var(--tg-text)', background: 'var(--tg-bg)', minHeight: '100vh' }}>
      <h1>Hello, {WebApp.initDataUnsafe?.user?.first_name ?? 'World'}!</h1>
    </div>
  );
}
```

---

## Checklist Before Publishing

- [ ] `WebApp.ready()` called on mount
- [ ] Theme applied and `themeChanged` event handled
- [ ] `MainButton` / `BackButton` cleaned up on unmount
- [ ] No `window.open()` calls — using `WebApp.openLink()` instead
- [ ] No `alert()` / `confirm()` calls — using `WebApp.showAlert()` / `WebApp.showConfirm()`
- [ ] Viewport height handled via `WebApp.viewportStableHeight`
- [ ] App deployed to HTTPS
