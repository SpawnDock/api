# Telegram WebApp API Reference

Full reference for `window.Telegram.WebApp` (imported as `WebApp` from `@twa-dev/sdk`).

---

## WebApp.ready()

Call this **immediately** when the app has finished its initial render. Until `ready()` is called, Telegram shows a loading spinner.

```tsx
import WebApp from '@twa-dev/sdk';
import { useEffect } from 'react';

useEffect(() => {
  WebApp.ready();
}, []);
```

**Why:** Signals to Telegram that the WebView has loaded. If omitted, users see a forever-spinning loader.

---

## WebApp.MainButton

The native blue button at the bottom of the screen — sits above the keyboard and is part of the Telegram chrome (not your HTML).

### Properties

| Property | Type | Description |
|---|---|---|
| `text` | string | Button label |
| `color` | string | Background color (hex) |
| `textColor` | string | Text color (hex) |
| `isVisible` | boolean | Whether the button is shown |
| `isActive` | boolean | Whether the button is clickable |
| `isProgressVisible` | boolean | Whether spinner is shown |

### Methods

```tsx
import WebApp from '@twa-dev/sdk';

// Show the button with text
WebApp.MainButton.setText('Checkout — $24.99');
WebApp.MainButton.show();

// Hide when cart is empty
WebApp.MainButton.hide();

// Set click handler
WebApp.MainButton.onClick(() => {
  handleCheckout();
});

// Remove handler (always clean up on unmount!)
WebApp.MainButton.offClick(handler);

// Show loading spinner (disable button while processing)
WebApp.MainButton.showProgress();

// Hide spinner and re-enable
WebApp.MainButton.hideProgress();

// Enable / disable without hiding
WebApp.MainButton.enable();
WebApp.MainButton.disable();
```

### Full React hook example

```tsx
import WebApp from '@twa-dev/sdk';
import { useEffect } from 'react';

export function useMainButton(label: string, onClick: () => void, show: boolean) {
  useEffect(() => {
    WebApp.MainButton.setText(label);
    WebApp.MainButton.onClick(onClick);
    if (show) {
      WebApp.MainButton.show();
    } else {
      WebApp.MainButton.hide();
    }
    return () => {
      WebApp.MainButton.offClick(onClick);
      WebApp.MainButton.hide();
    };
  }, [label, onClick, show]);
}
```

---

## WebApp.BackButton

The native back arrow in the top-left corner of the Telegram header.

```tsx
import WebApp from '@twa-dev/sdk';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export function useBackButton(to?: string) {
  const navigate = useNavigate();

  useEffect(() => {
    const handler = () => {
      if (to) navigate(to);
      else navigate(-1);
    };

    WebApp.BackButton.show();
    WebApp.BackButton.onClick(handler);

    return () => {
      WebApp.BackButton.offClick(handler);
      WebApp.BackButton.hide();
    };
  }, [to, navigate]);
}
```

**Important:** Always call `offClick` in the cleanup function. Multiple `onClick` registrations stack up — they don't replace each other.

---

## WebApp.HapticFeedback

Trigger device haptics for native-feel interactions. Only works on iOS; on Android it silently no-ops.

### impactOccurred(style)

For UI interactions (tapping, selecting).

```tsx
// Styles: "light" | "medium" | "heavy" | "rigid" | "soft"
WebApp.HapticFeedback.impactOccurred('light');   // Add to cart
WebApp.HapticFeedback.impactOccurred('medium');  // Button tap
WebApp.HapticFeedback.impactOccurred('heavy');   // Destructive action
```

### notificationOccurred(type)

For outcomes of async operations.

```tsx
// Types: "success" | "warning" | "error"
WebApp.HapticFeedback.notificationOccurred('success');  // Order placed
WebApp.HapticFeedback.notificationOccurred('error');    // Payment failed
WebApp.HapticFeedback.notificationOccurred('warning');  // Low stock
```

### selectionChanged()

For value changes in pickers, sliders, toggles.

```tsx
WebApp.HapticFeedback.selectionChanged(); // Tab switched, slider moved
```

---

## WebApp.showPopup()

Native popup with title, message, and up to 3 buttons. More flexible than `showAlert` or `showConfirm`.

```tsx
WebApp.showPopup(
  {
    title: 'Confirm Order',
    message: 'Place your order for $24.99?',
    buttons: [
      { id: 'ok', type: 'default', text: 'Place Order' },
      { id: 'cancel', type: 'destructive', text: 'Cancel' },
    ],
  },
  (buttonId) => {
    if (buttonId === 'ok') {
      processOrder();
    }
  }
);
```

Button types: `"default"` | `"ok"` | `"close"` | `"cancel"` | `"destructive"`

---

## WebApp.showAlert()

Simple alert with an OK button.

```tsx
WebApp.showAlert('Your order has been placed!', () => {
  navigate('/home');
});
```

---

## WebApp.showConfirm()

Yes/No confirmation dialog.

```tsx
WebApp.showConfirm('Delete this item?', (confirmed) => {
  if (confirmed) deleteItem(id);
});
```

**Never use `window.alert()`, `window.confirm()`, or `window.prompt()` in a TMA** — they are blocked in Telegram WebView.

---

## WebApp.openLink()

Open an external URL. On mobile this opens the system browser (or in-app browser within Telegram).

```tsx
WebApp.openLink('https://example.com');

// Open in Telegram's in-app browser (no system browser switch)
WebApp.openLink('https://example.com', { try_instant_view: true });
```

**Never use `window.open()`** — it is unreliable or blocked in Telegram WebView.

---

## WebApp.openTelegramLink()

Open a `t.me` link inside Telegram (switches to that chat/channel/bot).

```tsx
WebApp.openTelegramLink('https://t.me/mychannel');
WebApp.openTelegramLink('https://t.me/mybot?start=ref123');
```

---

## WebApp.sendData()

Send a string back to the bot. The bot receives it in the `web_app_data` update. **Closes the WebApp immediately.**

```tsx
const payload = JSON.stringify({ action: 'checkout', items: cart, total: 24.99 });
WebApp.sendData(payload); // App closes, bot receives the message
```

Limit: 4096 bytes. For larger payloads, use a backend API instead.

---

## WebApp.viewportStableHeight

The height (in px) of the visible area excluding dynamic UI like the on-screen keyboard. Use this for `min-height` of your app container to avoid content being hidden behind the keyboard.

```tsx
import WebApp from '@twa-dev/sdk';
import { useState, useEffect } from 'react';

export function useStableHeight() {
  const [height, setHeight] = useState(WebApp.viewportStableHeight);

  useEffect(() => {
    const handler = () => setHeight(WebApp.viewportStableHeight);
    WebApp.onEvent('viewportChanged', handler);
    return () => WebApp.offEvent('viewportChanged', handler);
  }, []);

  return height;
}

// Usage in component
function App() {
  const height = useStableHeight();
  return (
    <div style={{ minHeight: height, overflowY: 'auto' }}>
      {/* content */}
    </div>
  );
}
```

---

## WebApp.expand()

Expand the WebApp to full screen height.

```tsx
WebApp.expand(); // Call early in your app initialization
```

---

## WebApp.close()

Close the Mini App.

```tsx
WebApp.close();
```

---

## WebApp.initDataUnsafe

User info from Telegram. **Not validated on the client** — always validate `initData` on the server before trusting it.

```tsx
const user = WebApp.initDataUnsafe?.user;
// { id, first_name, last_name, username, language_code, photo_url }

const startParam = WebApp.initDataUnsafe?.start_param; // From ?startapp= deep link
```

---

## Events

```tsx
WebApp.onEvent('themeChanged', () => { /* re-apply theme */ });
WebApp.onEvent('viewportChanged', ({ isStateStable }) => { /* resize */ });
WebApp.onEvent('mainButtonClicked', () => { /* same as onClick */ });
WebApp.onEvent('backButtonClicked', () => { /* same as onClick */ });
WebApp.onEvent('settingsButtonClicked', () => { /* settings button */ });
WebApp.onEvent('invoiceClosed', ({ url, status }) => { /* payment result */ });
WebApp.onEvent('popupClosed', ({ button_id }) => { /* popup closed */ });
WebApp.onEvent('clipboardTextReceived', ({ data }) => { /* clipboard */ });
WebApp.onEvent('writeAccessRequested', ({ status }) => { /* write access */ });
WebApp.onEvent('contactRequested', ({ status }) => { /* contact */ });

// Remove listener
WebApp.offEvent('themeChanged', handler);
```
