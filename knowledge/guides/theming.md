# Theming in Telegram Mini Apps

TMAs run inside Telegram's WebView and should visually match the user's Telegram theme. Telegram exposes its color palette via `WebApp.themeParams` and CSS variables.

---

## WebApp.themeParams

The `themeParams` object contains the current Telegram color scheme:

```ts
interface ThemeParams {
  bg_color?: string;              // Main background
  text_color?: string;            // Primary text
  hint_color?: string;            // Secondary/muted text
  link_color?: string;            // Hyperlinks
  button_color?: string;          // Primary button background
  button_text_color?: string;     // Primary button text
  secondary_bg_color?: string;    // Cards, sidebars, input backgrounds
  header_bg_color?: string;       // Navigation header
  accent_text_color?: string;     // Highlighted text
  section_bg_color?: string;      // Section backgrounds
  section_header_text_color?: string;
  subtitle_text_color?: string;
  destructive_text_color?: string; // Delete/danger actions
}
```

All values are hex strings like `"#ffffff"` or `undefined` (not all clients send all values).

---

## Applying CSS Variables

Convert `themeParams` to CSS custom properties so your entire stylesheet can use them:

```ts
// utils/theme.ts
import WebApp from '@twa-dev/sdk';

export function applyTheme() {
  const root = document.documentElement;
  const tp = WebApp.themeParams;

  const vars: Record<string, string> = {
    '--tg-bg': tp.bg_color ?? '#ffffff',
    '--tg-text': tp.text_color ?? '#000000',
    '--tg-hint': tp.hint_color ?? '#999999',
    '--tg-link': tp.link_color ?? '#2481cc',
    '--tg-button-bg': tp.button_color ?? '#2481cc',
    '--tg-button-text': tp.button_text_color ?? '#ffffff',
    '--tg-secondary-bg': tp.secondary_bg_color ?? '#f1f1f1',
    '--tg-header-bg': tp.header_bg_color ?? '#ffffff',
    '--tg-accent': tp.accent_text_color ?? tp.link_color ?? '#2481cc',
    '--tg-destructive': tp.destructive_text_color ?? '#ff3b30',
  };

  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
}
```

```ts
// main.tsx
import { applyTheme } from './utils/theme';
import WebApp from '@twa-dev/sdk';

applyTheme();
WebApp.ready();
```

---

## themeChanged Event

Telegram can change theme at runtime (e.g., user switches dark/light mode). Listen for this event to re-apply theme:

```ts
// main.tsx
import WebApp from '@twa-dev/sdk';
import { applyTheme } from './utils/theme';

applyTheme();
WebApp.onEvent('themeChanged', applyTheme);
WebApp.ready();
```

**Always subscribe to `themeChanged`** — if you skip it, your app will show the wrong colors after the user toggles dark mode.

---

## Using Theme Variables in CSS

```css
/* App.css */
body {
  background-color: var(--tg-bg);
  color: var(--tg-text);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.card {
  background-color: var(--tg-secondary-bg);
  border-radius: 12px;
  padding: 16px;
}

.hint {
  color: var(--tg-hint);
  font-size: 0.85rem;
}

.btn-primary {
  background-color: var(--tg-button-bg);
  color: var(--tg-button-text);
  border: none;
  border-radius: 8px;
  padding: 12px 24px;
  cursor: pointer;
}

.link {
  color: var(--tg-link);
  text-decoration: none;
}

.danger {
  color: var(--tg-destructive);
}
```

---

## Dark / Light Mode Detection

```ts
import WebApp from '@twa-dev/sdk';

// Check color scheme
const isDark = WebApp.colorScheme === 'dark';

// React hook
import { useState, useEffect } from 'react';

export function useColorScheme() {
  const [scheme, setScheme] = useState(WebApp.colorScheme);

  useEffect(() => {
    const handler = () => setScheme(WebApp.colorScheme);
    WebApp.onEvent('themeChanged', handler);
    return () => WebApp.offEvent('themeChanged', handler);
  }, []);

  return scheme; // 'dark' | 'light'
}
```

Use this for conditional rendering of icons or images:

```tsx
const scheme = useColorScheme();
const logoSrc = scheme === 'dark' ? '/logo-white.svg' : '/logo-black.svg';
```

---

## React Theme Hook

A complete hook that provides theme params and responds to changes:

```tsx
// hooks/useTheme.ts
import WebApp from '@twa-dev/sdk';
import { useState, useEffect } from 'react';

export function useTheme() {
  const [themeParams, setThemeParams] = useState(WebApp.themeParams);
  const [colorScheme, setColorScheme] = useState(WebApp.colorScheme);

  useEffect(() => {
    const handler = () => {
      setThemeParams({ ...WebApp.themeParams });
      setColorScheme(WebApp.colorScheme);
    };
    WebApp.onEvent('themeChanged', handler);
    return () => WebApp.offEvent('themeChanged', handler);
  }, []);

  return { themeParams, colorScheme, isDark: colorScheme === 'dark' };
}
```

---

## Best Practices

### DO

- Use `var(--tg-*)` CSS variables everywhere instead of hardcoded colors
- Subscribe to `themeChanged` to update colors at runtime
- Use `secondary_bg_color` for cards and elevated surfaces
- Use `hint_color` for placeholder text and metadata
- Use `destructive_text_color` for delete buttons and error messages

### DON'T

- Hardcode `#ffffff` or `#000000` as background/text colors
- Use `prefers-color-scheme` media query (it doesn't sync with Telegram's theme)
- Set `background-color` on `<body>` from CSS files (set it from theme params instead)
- Assume dark mode based on time of day

---

## Telegram-Aware Component Example

```tsx
import { useTheme } from '../hooks/useTheme';

interface CardProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function Card({ title, subtitle, children }: CardProps) {
  const { themeParams } = useTheme();

  return (
    <div
      style={{
        background: themeParams.secondary_bg_color ?? '#f1f1f1',
        borderRadius: 12,
        padding: 16,
        marginBottom: 8,
      }}
    >
      <h3 style={{ color: themeParams.text_color, margin: '0 0 4px' }}>{title}</h3>
      {subtitle && (
        <p style={{ color: themeParams.hint_color, margin: '0 0 12px', fontSize: 14 }}>
          {subtitle}
        </p>
      )}
      {children}
    </div>
  );
}
```

---

## Theming Checklist

- [ ] `applyTheme()` called before `WebApp.ready()`
- [ ] `themeChanged` event subscribed in `main.tsx`
- [ ] All colors reference CSS variables, not hardcoded hex values
- [ ] Tested in both Telegram dark and light themes
- [ ] `secondary_bg_color` used for cards/inputs, `bg_color` for page background
