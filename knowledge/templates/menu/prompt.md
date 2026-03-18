# Restaurant Menu TMA — AI Prompt Guide

You are building a Telegram Mini App food ordering menu. This guide provides TMA-specific patterns for restaurant menu apps.

---

## Core Setup

```tsx
useEffect(() => {
  WebApp.expand();
  WebApp.ready();
}, []);
```

---

## MainButton for Order

The `MainButton` shows the total and triggers order placement:

```tsx
const { items, total } = useCart();

useEffect(() => {
  if (items.length === 0) {
    WebApp.MainButton.hide();
    return;
  }

  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  WebApp.MainButton.setText(`Order ${itemCount} item${itemCount > 1 ? 's' : ''} — $${total.toFixed(2)}`);
  WebApp.MainButton.show();

  const handleOrder = () => {
    WebApp.showConfirm(`Confirm order for $${total.toFixed(2)}?`, (confirmed) => {
      if (confirmed) placeOrder();
    });
  };

  WebApp.MainButton.onClick(handleOrder);
  return () => {
    WebApp.MainButton.offClick(handleOrder);
    WebApp.MainButton.hide();
  };
}, [items, total]);
```

---

## Category Tab Navigation

Instant category switching — no page reload:

```tsx
const [activeCategory, setActiveCategory] = useState(categories[0]?.id ?? 'all');

const handleCategoryChange = (categoryId: string) => {
  WebApp.HapticFeedback.selectionChanged();
  setActiveCategory(categoryId);
};

const filteredItems = menuItems.filter(
  item => activeCategory === 'all' || item.categoryId === activeCategory
);
```

---

## Cart Persistence

Persist cart to `localStorage` to survive back navigation:

```tsx
// Load from storage
const [cartItems, setCartItems] = useState<CartItem[]>(() => {
  try {
    const stored = localStorage.getItem('menu_cart');
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
});

// Persist on change
useEffect(() => {
  localStorage.setItem('menu_cart', JSON.stringify(cartItems));
}, [cartItems]);
```

---

## Haptic Feedback

```tsx
// Add item to cart
WebApp.HapticFeedback.impactOccurred('light');

// Remove item from cart
WebApp.HapticFeedback.impactOccurred('medium');

// Order placed successfully
WebApp.HapticFeedback.notificationOccurred('success');

// Order failed / validation error
WebApp.HapticFeedback.notificationOccurred('error');

// Quantity changed
WebApp.HapticFeedback.selectionChanged();

// Category tab switched
WebApp.HapticFeedback.selectionChanged();
```

---

## Delivery Address with CloudStorage

Use Telegram's CloudStorage to save the delivery address across sessions:

```tsx
import WebApp from '@twa-dev/sdk';

// Save address
const saveAddress = (address: string) => {
  WebApp.CloudStorage.setItem('delivery_address', address, (err, success) => {
    if (!err && success) {
      WebApp.HapticFeedback.notificationOccurred('success');
    }
  });
};

// Load address
const loadAddress = (callback: (address: string | null) => void) => {
  WebApp.CloudStorage.getItem('delivery_address', (err, value) => {
    callback(err ? null : (value ?? null));
  });
};
```

---

## Viewport Layout

The cart summary must not cover menu items:

```tsx
const height = WebApp.viewportStableHeight;

<div style={{ height, display: 'flex', flexDirection: 'column' }}>
  <CategoryTabs categories={categories} active={activeCategory} onChange={handleCategoryChange} />
  <div
    style={{
      flex: 1,
      overflowY: 'auto',
      paddingBottom: cartItems.length > 0 ? 80 : 0,
    }}
  >
    {filteredItems.map(item => (
      <MenuItem key={item.id} item={item} onAdd={addToCart} />
    ))}
  </div>
  {cartItems.length > 0 && <CartBar total={total} itemCount={itemCount} />}
</div>
```

---

## Order Placement

Send order data back to bot or API:

```tsx
const placeOrder = async () => {
  try {
    WebApp.MainButton.showProgress();

    const orderData = {
      items: cartItems.map(i => ({ id: i.item.id, name: i.item.name, qty: i.quantity, price: i.item.price })),
      total,
      address: deliveryAddress,
      userId: WebApp.initDataUnsafe?.user?.id,
    };

    // Option A: Send to bot
    WebApp.sendData(JSON.stringify({ action: 'place_order', ...orderData }));

    // Option B: API call
    // await fetch('/api/orders', {
    //   method: 'POST',
    //   headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': WebApp.initData },
    //   body: JSON.stringify(orderData),
    // });

    WebApp.MainButton.hideProgress();
    WebApp.HapticFeedback.notificationOccurred('success');
    clearCart();
    navigate('/confirmation');
  } catch {
    WebApp.MainButton.hideProgress();
    WebApp.HapticFeedback.notificationOccurred('error');
    WebApp.showAlert('Failed to place order. Please try again.');
  }
};
```

---

## Menu-Specific Rules

- Show `MainButton` only when cart has items; update label with current total
- Group items by category tabs — switching categories must be instant (no loading)
- Display item images with `loading="lazy"` for fast scrolling in Telegram's WebView
- Persist cart state in `localStorage` — users may navigate away and back
- Use `CloudStorage` for delivery address persistence across app sessions
- Use `WebApp.showConfirm()` before placing the final order
- Show estimated delivery time after order confirmation
- Support quantity increments/decrements directly in the cart view

---

## Common Mistakes to Avoid

- Do NOT use `window.open()` — use `WebApp.openLink()`
- Do NOT use `alert()` / `confirm()` — use `WebApp.showAlert()` / `WebApp.showConfirm()`
- Do NOT forget to persist cart to `localStorage`
- Do NOT hardcode colors — use `var(--tg-*)` CSS variables
- Do NOT cover content with the cart bar — add appropriate `paddingBottom`
