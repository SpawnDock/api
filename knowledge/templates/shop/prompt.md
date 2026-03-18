# Online Shop TMA — AI Prompt Guide

You are building a Telegram Mini App e-commerce shop. This guide provides TMA-specific patterns and rules for shop development.

---

## Core Setup

Always call `WebApp.ready()` and `WebApp.expand()` on mount before rendering:

```tsx
useEffect(() => {
  WebApp.expand();
  WebApp.ready();
}, []);
```

---

## MainButton for Checkout

The Telegram `MainButton` is the primary checkout trigger. It should:
- Show only when the cart has items
- Display the total price in its label
- Show a spinner during payment processing
- Hide when the cart is emptied

```tsx
const { items, total } = useCart();

useEffect(() => {
  if (items.length === 0) {
    WebApp.MainButton.hide();
    return;
  }

  const label = `Checkout — $${total.toFixed(2)}`;
  WebApp.MainButton.setText(label);
  WebApp.MainButton.show();

  const handleCheckout = () => {
    WebApp.showConfirm(`Place order for $${total.toFixed(2)}?`, (confirmed) => {
      if (confirmed) processCheckout();
    });
  };

  WebApp.MainButton.onClick(handleCheckout);
  return () => {
    WebApp.MainButton.offClick(handleCheckout);
    WebApp.MainButton.hide();
  };
}, [items, total]);
```

---

## BackButton Navigation

Show the BackButton on product detail pages and hide it on the catalog/home:

```tsx
// ProductDetailPage.tsx
useEffect(() => {
  WebApp.BackButton.show();
  const handler = () => navigate('/catalog');
  WebApp.BackButton.onClick(handler);
  return () => {
    WebApp.BackButton.offClick(handler);
    WebApp.BackButton.hide();
  };
}, [navigate]);
```

---

## Haptic Feedback

```tsx
// Adding item to cart
WebApp.HapticFeedback.impactOccurred('light');

// Checkout success
WebApp.HapticFeedback.notificationOccurred('success');

// Out of stock / error
WebApp.HapticFeedback.notificationOccurred('error');

// Quantity change
WebApp.HapticFeedback.selectionChanged();
```

---

## Category Navigation

Use tab-based category filtering — avoid full page reloads:

```tsx
const [activeCategory, setActiveCategory] = useState('all');
const filtered = products.filter(p => activeCategory === 'all' || p.category === activeCategory);
```

---

## Viewport-Safe Layout

The cart summary bar must not overlap product list content:

```tsx
const height = WebApp.viewportStableHeight;

<div style={{ height, display: 'flex', flexDirection: 'column' }}>
  <CategoryTabs />
  <div style={{ flex: 1, overflowY: 'auto', paddingBottom: items.length ? 80 : 0 }}>
    <ProductGrid products={filtered} />
  </div>
  {items.length > 0 && <CartSummaryBar />}
</div>
```

---

## State Management

Keep cart in React Context so all components can access it without prop drilling:

```tsx
// context/CartContext.tsx
interface CartState {
  items: CartItem[];
  addItem: (product: Product, qty?: number) => void;
  removeItem: (productId: string) => void;
  updateQty: (productId: string, qty: number) => void;
  total: number;
  itemCount: number;
}
```

---

## Shop-Specific Rules

- Show `MainButton` only when cart has items; hide otherwise
- Use `WebApp.showConfirm()` before processing payment — never auto-charge
- Lazy-load product images: use `loading="lazy"` on `<img>` tags
- Debounce search input to avoid re-renders on every keystroke (300ms delay)
- Use `WebApp.showPopup()` for detailed error messages (e.g., "Item out of stock")
- Persist cart to `localStorage` so it survives accidental back navigation
- Show `MainButton.showProgress()` during async checkout — hide on completion

---

## Common Mistakes to Avoid

- Do NOT use `window.open()` for external links — use `WebApp.openLink()`
- Do NOT use `alert()` — use `WebApp.showAlert()` or `WebApp.showPopup()`
- Do NOT hardcode colors — use `var(--tg-*)` CSS variables
- Do NOT forget to call `MainButton.offClick()` on component unmount
- Do NOT show MainButton on pages where it doesn't apply (profile, settings)

---

## Theming

```tsx
useEffect(() => {
  const applyTheme = () => {
    document.documentElement.style.setProperty('--tg-bg', WebApp.themeParams.bg_color ?? '#fff');
    document.documentElement.style.setProperty('--tg-text', WebApp.themeParams.text_color ?? '#000');
    document.documentElement.style.setProperty('--tg-secondary-bg', WebApp.themeParams.secondary_bg_color ?? '#f1f1f1');
    document.documentElement.style.setProperty('--tg-button-bg', WebApp.themeParams.button_color ?? '#2481cc');
    document.documentElement.style.setProperty('--tg-button-text', WebApp.themeParams.button_text_color ?? '#fff');
    document.documentElement.style.setProperty('--tg-hint', WebApp.themeParams.hint_color ?? '#aaa');
  };
  applyTheme();
  WebApp.onEvent('themeChanged', applyTheme);
  return () => WebApp.offEvent('themeChanged', applyTheme);
}, []);
```
