# Common Mistakes in Telegram Mini App Development

---

## 1. Using window.open() Instead of WebApp.openLink()

### Problem

```tsx
// WRONG — unreliable or blocked in Telegram WebView
window.open('https://example.com', '_blank');

// Also wrong
<a href="https://example.com" target="_blank">Visit</a>
```

`window.open()` behaves inconsistently in Telegram's WebView. On some platforms it is blocked entirely, on others it opens within the WebView instead of the system browser.

### Fix

```tsx
import WebApp from '@twa-dev/sdk';

// External links
WebApp.openLink('https://example.com');

// Telegram-specific links (opens inside Telegram)
WebApp.openTelegramLink('https://t.me/username');

// Anchor tags — prevent default and use WebApp.openLink
<a
  href="https://example.com"
  onClick={(e) => {
    e.preventDefault();
    WebApp.openLink('https://example.com');
  }}
>
  Visit
</a>
```

---

## 2. Using alert() / confirm() / prompt()

### Problem

```tsx
// WRONG — these are blocked in Telegram WebView
alert('Order placed!');
const ok = confirm('Delete this item?');
const name = prompt('Enter your name:');
```

Native browser dialogs are blocked in Telegram's WebView and will either silently fail or crash the app.

### Fix

```tsx
import WebApp from '@twa-dev/sdk';

// Replace alert()
WebApp.showAlert('Order placed!', () => { /* optional callback */ });

// Replace confirm()
WebApp.showConfirm('Delete this item?', (confirmed) => {
  if (confirmed) deleteItem(id);
});

// Replace prompt() — use showPopup with a custom button
// (for text input, use an in-app modal/form instead)
WebApp.showPopup({
  title: 'Enter Name',
  message: 'Please type your name in the field below',
  buttons: [{ id: 'ok', type: 'ok' }],
});
```

---

## 3. Not Calling WebApp.ready()

### Problem

```tsx
// App loads but Telegram keeps showing the loading spinner
export default function App() {
  return <div>Hello World</div>; // ready() never called
}
```

### Fix

```tsx
import WebApp from '@twa-dev/sdk';
import { useEffect } from 'react';

export default function App() {
  useEffect(() => {
    WebApp.ready();
  }, []);

  return <div>Hello World</div>;
}

// Or even better — call it before React renders in main.tsx
WebApp.ready();
ReactDOM.createRoot(...).render(<App />);
```

---

## 4. Ignoring the themeChanged Event

### Problem

```tsx
// Applied theme once at startup, but never updated when user switches dark/light
const bg = WebApp.themeParams.bg_color ?? '#fff';
document.body.style.background = bg; // Will be wrong after theme switch
```

### Fix

```ts
import WebApp from '@twa-dev/sdk';

function applyTheme() {
  document.documentElement.style.setProperty(
    '--tg-bg', WebApp.themeParams.bg_color ?? '#ffffff'
  );
  // ... set all CSS variables
}

applyTheme();
WebApp.onEvent('themeChanged', applyTheme); // Re-apply when theme changes
```

---

## 5. Wrong Viewport Handling

### Problem

```tsx
// WRONG — vh units are unreliable in Telegram WebView
// The keyboard causes viewport height to change, breaking layout
<div style={{ height: '100vh' }}>
  <ScrollList />
  <FixedBottomBar />
</div>
```

On iOS, when the keyboard opens, `100vh` still refers to the full viewport, so content shifts under the keyboard.

### Fix

```tsx
import WebApp from '@twa-dev/sdk';
import { useState, useEffect } from 'react';

function useViewportHeight() {
  const [height, setHeight] = useState(WebApp.viewportStableHeight);

  useEffect(() => {
    const handler = () => setHeight(WebApp.viewportStableHeight);
    WebApp.onEvent('viewportChanged', handler);
    return () => WebApp.offEvent('viewportChanged', handler);
  }, []);

  return height;
}

// Usage
const height = useViewportHeight();
<div style={{ height, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
  <div style={{ flex: 1, overflowY: 'auto' }}>
    <ScrollList />
  </div>
  <FixedBottomBar />
</div>
```

Also call `WebApp.expand()` early to avoid a half-expanded WebView:

```ts
WebApp.expand();
WebApp.ready();
```

---

## 6. Not Handling BackButton Cleanup

### Problem

```tsx
// WRONG — handler registered but never removed
useEffect(() => {
  WebApp.BackButton.show();
  WebApp.BackButton.onClick(handleBack); // Stacks up on every render!
}, [handleBack]);
```

Each `onClick` call **adds** a listener — it does not replace the previous one. After multiple navigations, the back button fires the handler multiple times.

### Fix

```tsx
useEffect(() => {
  WebApp.BackButton.show();
  WebApp.BackButton.onClick(handleBack);

  return () => {
    WebApp.BackButton.offClick(handleBack); // Always remove on cleanup
    WebApp.BackButton.hide();
  };
}, [handleBack]);
```

---

## 7. Hardcoding Colors

### Problem

```tsx
// WRONG — these look fine in light mode but break in dark mode
<div style={{ background: '#ffffff', color: '#000000' }}>
  <p style={{ color: '#888888' }}>Subtitle text</p>
  <button style={{ background: '#2481cc', color: '#fff' }}>Buy</button>
</div>
```

### Fix

```tsx
// RIGHT — use theme variables
<div style={{
  background: 'var(--tg-bg)',
  color: 'var(--tg-text)',
}}>
  <p style={{ color: 'var(--tg-hint)' }}>Subtitle text</p>
  <button style={{
    background: 'var(--tg-button-bg)',
    color: 'var(--tg-button-text)',
  }}>
    Buy
  </button>
</div>
```

---

## 8. Not Using HTTPS

### Problem

Testing the app over `http://localhost` — it won't load in Telegram WebView.

### Fix

Use a tunnel for local development:

```bash
# ngrok
npx ngrok http 5173

# Cloudflare Tunnel (free, no account)
npx cloudflared tunnel --url http://localhost:5173
```

Always test in Telegram itself, not just in the browser, because Telegram WebView has different restrictions.

---

## 9. Incorrect MainButton Management

### Problem

```tsx
// WRONG — MainButton shown but never hidden when leaving the page
useEffect(() => {
  WebApp.MainButton.setText('Checkout');
  WebApp.MainButton.show();
  WebApp.MainButton.onClick(handleCheckout);
}, []);
// MainButton persists when navigating to other pages
```

### Fix

```tsx
useEffect(() => {
  WebApp.MainButton.setText('Checkout');
  WebApp.MainButton.show();
  WebApp.MainButton.onClick(handleCheckout);

  return () => {
    WebApp.MainButton.offClick(handleCheckout);
    WebApp.MainButton.hide(); // Always hide on unmount
  };
}, [handleCheckout]);
```

---

## 10. Accessing initDataUnsafe Without Validation

### Problem

```tsx
// DANGEROUS on the server — client can fake this data
const userId = WebApp.initDataUnsafe?.user?.id;
// Sending this userId to backend without server-side validation
await fetch('/api/order', { body: JSON.stringify({ userId }) });
```

### Fix

Send the raw `initData` string to your backend and validate it there using the bot token:

```tsx
// Client — send raw initData
await fetch('/api/order', {
  headers: { 'X-Telegram-Init-Data': WebApp.initData },
  body: JSON.stringify({ items: cart }),
});
```

```ts
// Server — validate initData with HMAC
import crypto from 'crypto';

function validateTelegramData(initData: string, botToken: string): boolean {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  return hash === expectedHash;
}
```

---

## Quick Reference: Replacements

| Instead of | Use |
|---|---|
| `window.open(url)` | `WebApp.openLink(url)` |
| `window.open(t.me/...)` | `WebApp.openTelegramLink(url)` |
| `alert(msg)` | `WebApp.showAlert(msg)` |
| `confirm(msg)` | `WebApp.showConfirm(msg, cb)` |
| `height: 100vh` | `height: WebApp.viewportStableHeight` |
| Hardcoded hex colors | `var(--tg-*)` CSS variables |
| `onClick` without cleanup | `onClick` + `offClick` in `useEffect` cleanup |
