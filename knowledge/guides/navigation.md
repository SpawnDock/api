# Navigation in Telegram Mini Apps

---

## SPA Routing with react-router-dom

TMAs are single-page applications. Use `react-router-dom` with `MemoryRouter` (not `BrowserRouter`) to avoid issues with Telegram's WebView URL handling.

### Why MemoryRouter?

`BrowserRouter` relies on `window.history.pushState`. In Telegram WebView, URL changes can confuse the shell or cause reload issues. `MemoryRouter` keeps all history in memory — the URL never changes in the address bar, which is exactly what you want in a Telegram Mini App.

```tsx
// App.tsx
import { MemoryRouter, Routes, Route } from 'react-router-dom';

export default function App() {
  return (
    <MemoryRouter initialEntries={['/']} initialIndex={0}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/product/:id" element={<ProductPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
      </Routes>
    </MemoryRouter>
  );
}
```

---

## BackButton Integration with Router

The Telegram BackButton must be shown/hidden per-route and must call `navigate(-1)`.

### Custom hook: useBackButton

```tsx
// hooks/useBackButton.ts
import WebApp from '@twa-dev/sdk';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export function useBackButton() {
  const navigate = useNavigate();

  useEffect(() => {
    const handler = () => navigate(-1);

    WebApp.BackButton.show();
    WebApp.BackButton.onClick(handler);

    return () => {
      WebApp.BackButton.offClick(handler);
      WebApp.BackButton.hide();
    };
  }, [navigate]);
}
```

### Usage in pages

```tsx
// pages/ProductPage.tsx
import { useBackButton } from '../hooks/useBackButton';

export default function ProductPage() {
  useBackButton(); // Shows back button, hides on unmount

  return <div>Product details...</div>;
}
```

**Home page** should NOT call `useBackButton()` — the back button should be hidden on the root route.

### Guarding the home page

```tsx
// pages/HomePage.tsx
import WebApp from '@twa-dev/sdk';
import { useEffect } from 'react';

export default function HomePage() {
  useEffect(() => {
    // Ensure back button is hidden on home
    WebApp.BackButton.hide();
  }, []);

  return <div>Home</div>;
}
```

---

## Deep Linking via startParam

When a user opens your Mini App via a `t.me/bot?startapp=<param>` link, the parameter is available at `WebApp.initDataUnsafe.start_param`.

```tsx
// App.tsx
import WebApp from '@twa-dev/sdk';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

function AppRoutes() {
  const startParam = WebApp.initDataUnsafe?.start_param;

  // Determine initial route based on deep link param
  const initialRoute = startParam?.startsWith('product_')
    ? `/product/${startParam.replace('product_', '')}`
    : '/';

  return (
    <MemoryRouter initialEntries={[initialRoute]} initialIndex={0}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/product/:id" element={<ProductPage />} />
      </Routes>
    </MemoryRouter>
  );
}
```

### Generating deep links from your bot

```
https://t.me/MyBot/myapp?startapp=product_42
```

The `startapp` value becomes `WebApp.initDataUnsafe.start_param` = `"product_42"`.

---

## Tab-Based Navigation

For apps with top/bottom tab bars, keep the active tab in state and render conditionally. Do NOT use routes for tab switching — it makes the back button awkward.

```tsx
// components/TabBar.tsx
import WebApp from '@twa-dev/sdk';

type Tab = 'home' | 'catalog' | 'cart' | 'profile';

interface TabBarProps {
  active: Tab;
  onChange: (tab: Tab) => void;
}

export function TabBar({ active, onChange }: TabBarProps) {
  const handleTabChange = (tab: Tab) => {
    WebApp.HapticFeedback.selectionChanged();
    onChange(tab);
  };

  return (
    <nav style={{ display: 'flex', borderTop: '1px solid var(--tg-hint)' }}>
      {(['home', 'catalog', 'cart', 'profile'] as Tab[]).map(tab => (
        <button
          key={tab}
          onClick={() => handleTabChange(tab)}
          style={{
            flex: 1,
            padding: '8px 0',
            background: 'none',
            border: 'none',
            color: active === tab ? 'var(--tg-button-bg)' : 'var(--tg-hint)',
            cursor: 'pointer',
          }}
        >
          {tab}
        </button>
      ))}
    </nav>
  );
}
```

```tsx
// App.tsx with tab navigation
import { useState } from 'react';

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('home');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: WebApp.viewportStableHeight }}>
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {activeTab === 'home' && <HomePage />}
        {activeTab === 'catalog' && <CatalogPage />}
        {activeTab === 'cart' && <CartPage />}
        {activeTab === 'profile' && <ProfilePage />}
      </div>
      <TabBar active={activeTab} onChange={setActiveTab} />
    </div>
  );
}
```

---

## Combining Tab Navigation with Sub-Routes

A common pattern: tabs at the bottom, but each tab can have internal navigation (e.g., tapping a product opens a detail view).

```tsx
// Use a stack for each tab
import { useState } from 'react';

interface NavState {
  tab: Tab;
  stack: string[]; // route stack within the tab
}

function useTabRouter() {
  const [state, setState] = useState<NavState>({ tab: 'home', stack: ['/'] });

  const push = (route: string) => setState(s => ({ ...s, stack: [...s.stack, route] }));
  const pop = () => setState(s => ({ ...s, stack: s.stack.slice(0, -1) }));
  const switchTab = (tab: Tab) => setState({ tab, stack: ['/'] });
  const canGoBack = state.stack.length > 1;

  return { ...state, push, pop, switchTab, canGoBack };
}
```

---

## Swipe-Back Handling

Telegram iOS has a native swipe-back gesture. When the user swipes back:
1. If `BackButton` is visible, it triggers `backButtonClicked`
2. If not, it may close the app

To handle programmatic swipe-back in your own UI, use touch events:

```tsx
import { useRef } from 'react';

export function useSwipeBack(onBack: () => void) {
  const startX = useRef(0);

  const onTouchStart = (e: React.TouchEvent) => {
    startX.current = e.touches[0].clientX;
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const deltaX = e.changedTouches[0].clientX - startX.current;
    if (deltaX > 80 && startX.current < 40) {
      // Swipe right from left edge
      onBack();
    }
  };

  return { onTouchStart, onTouchEnd };
}
```

---

## Navigation Checklist

- [ ] Use `MemoryRouter`, not `BrowserRouter`
- [ ] Show `BackButton` on all non-root routes
- [ ] Always call `BackButton.offClick(handler)` in useEffect cleanup
- [ ] Handle `start_param` for deep links on app start
- [ ] Trigger `HapticFeedback.selectionChanged()` on tab switches
- [ ] Never use anchor tags with `href` for in-app navigation
