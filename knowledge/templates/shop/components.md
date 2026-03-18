# Shop TMA — Key Components

---

## ProductCard

Displays a single product with image, name, price, and an add-to-cart button.

```tsx
// components/ProductCard.tsx
import WebApp from '@twa-dev/sdk';

interface Product {
  id: string;
  name: string;
  price: number;
  image: string;
  category: string;
  inStock: boolean;
}

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product) => void;
}

export function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const handleAdd = () => {
    if (!product.inStock) {
      WebApp.showAlert('This item is currently out of stock.');
      return;
    }
    onAddToCart(product);
    WebApp.HapticFeedback.impactOccurred('light');
  };

  return (
    <div
      style={{
        background: 'var(--tg-secondary-bg)',
        borderRadius: 12,
        overflow: 'hidden',
        marginBottom: 12,
      }}
    >
      <img
        src={product.image}
        alt={product.name}
        loading="lazy"
        style={{ width: '100%', height: 180, objectFit: 'cover', display: 'block' }}
      />
      <div style={{ padding: '12px 16px' }}>
        <h3 style={{ margin: '0 0 4px', color: 'var(--tg-text)', fontSize: 16 }}>
          {product.name}
        </h3>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: 'var(--tg-text)', fontWeight: 700, fontSize: 18 }}>
            ${product.price.toFixed(2)}
          </span>
          <button
            onClick={handleAdd}
            disabled={!product.inStock}
            style={{
              background: product.inStock ? 'var(--tg-button-bg)' : 'var(--tg-hint)',
              color: 'var(--tg-button-text)',
              border: 'none',
              borderRadius: 8,
              padding: '8px 16px',
              cursor: product.inStock ? 'pointer' : 'not-allowed',
              fontSize: 14,
            }}
          >
            {product.inStock ? 'Add to cart' : 'Out of stock'}
          </button>
        </div>
      </div>
    </div>
  );
}
```

---

## Cart (CartDrawer / CartPage)

Shows all cart items with quantity controls.

```tsx
// components/Cart.tsx
import WebApp from '@twa-dev/sdk';

interface CartItem {
  product: Product;
  quantity: number;
}

interface CartProps {
  items: CartItem[];
  onUpdateQty: (productId: string, qty: number) => void;
  onRemove: (productId: string) => void;
}

export function Cart({ items, onUpdateQty, onRemove }: CartProps) {
  const total = items.reduce((sum, i) => sum + i.product.price * i.quantity, 0);

  if (items.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 40, color: 'var(--tg-hint)' }}>
        Your cart is empty
      </div>
    );
  }

  return (
    <div>
      {items.map(({ product, quantity }) => (
        <div
          key={product.id}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 0',
            borderBottom: '1px solid var(--tg-hint)',
          }}
        >
          <img
            src={product.image}
            alt={product.name}
            style={{ width: 60, height: 60, objectFit: 'cover', borderRadius: 8 }}
          />
          <div style={{ flex: 1 }}>
            <div style={{ color: 'var(--tg-text)', fontWeight: 500 }}>{product.name}</div>
            <div style={{ color: 'var(--tg-hint)', fontSize: 14 }}>
              ${product.price.toFixed(2)} each
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              onClick={() => {
                WebApp.HapticFeedback.selectionChanged();
                if (quantity <= 1) onRemove(product.id);
                else onUpdateQty(product.id, quantity - 1);
              }}
              style={qtyBtnStyle}
            >
              −
            </button>
            <span style={{ color: 'var(--tg-text)', minWidth: 20, textAlign: 'center' }}>
              {quantity}
            </span>
            <button
              onClick={() => {
                WebApp.HapticFeedback.selectionChanged();
                onUpdateQty(product.id, quantity + 1);
              }}
              style={qtyBtnStyle}
            >
              +
            </button>
          </div>
        </div>
      ))}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          padding: '16px 0',
          color: 'var(--tg-text)',
          fontWeight: 700,
          fontSize: 18,
        }}
      >
        <span>Total</span>
        <span>${total.toFixed(2)}</span>
      </div>
    </div>
  );
}

const qtyBtnStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  border: '1px solid var(--tg-hint)',
  borderRadius: 8,
  background: 'var(--tg-secondary-bg)',
  color: 'var(--tg-text)',
  cursor: 'pointer',
  fontSize: 18,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};
```

---

## Checkout

Handles checkout confirmation via Telegram's native dialogs.

```tsx
// components/Checkout.tsx
import WebApp from '@twa-dev/sdk';

interface CheckoutProps {
  items: CartItem[];
  total: number;
  onSuccess: () => void;
}

export function Checkout({ items, total, onSuccess }: CheckoutProps) {
  const handleCheckout = async () => {
    // 1. Confirm with user
    WebApp.showConfirm(
      `Confirm order: ${items.length} item(s) for $${total.toFixed(2)}?`,
      async (confirmed) => {
        if (!confirmed) return;

        try {
          WebApp.MainButton.showProgress();

          // 2. Send data to bot / call API
          const payload = JSON.stringify({
            action: 'checkout',
            items: items.map(i => ({ id: i.product.id, qty: i.quantity })),
            total,
          });

          // Option A: Send to bot (closes app)
          // WebApp.sendData(payload);

          // Option B: Call your API
          await fetch('/api/orders', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Telegram-Init-Data': WebApp.initData,
            },
            body: payload,
          });

          WebApp.MainButton.hideProgress();
          WebApp.HapticFeedback.notificationOccurred('success');
          WebApp.showAlert('Order placed successfully!', onSuccess);
        } catch {
          WebApp.MainButton.hideProgress();
          WebApp.HapticFeedback.notificationOccurred('error');
          WebApp.showAlert('Failed to place order. Please try again.');
        }
      }
    );
  };

  return null; // Checkout is triggered via MainButton — this component manages the logic
}
```

---

## CategoryList

Horizontal scrollable category tabs for filtering products.

```tsx
// components/CategoryList.tsx
import WebApp from '@twa-dev/sdk';

interface CategoryListProps {
  categories: string[];
  active: string;
  onChange: (cat: string) => void;
}

export function CategoryList({ categories, active, onChange }: CategoryListProps) {
  const handleChange = (cat: string) => {
    WebApp.HapticFeedback.selectionChanged();
    onChange(cat);
  };

  return (
    <div
      style={{
        display: 'flex',
        gap: 8,
        overflowX: 'auto',
        padding: '12px 16px',
        scrollbarWidth: 'none',
        WebkitOverflowScrolling: 'touch',
      }}
    >
      {['All', ...categories].map((cat) => (
        <button
          key={cat}
          onClick={() => handleChange(cat.toLowerCase())}
          style={{
            padding: '6px 14px',
            borderRadius: 20,
            border: 'none',
            background: active === cat.toLowerCase()
              ? 'var(--tg-button-bg)'
              : 'var(--tg-secondary-bg)',
            color: active === cat.toLowerCase()
              ? 'var(--tg-button-text)'
              : 'var(--tg-text)',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            fontSize: 14,
            fontWeight: active === cat.toLowerCase() ? 600 : 400,
          }}
        >
          {cat}
        </button>
      ))}
    </div>
  );
}
```

---

## CartContext

Global cart state using React Context.

```tsx
// context/CartContext.tsx
import { createContext, useContext, useState, useCallback } from 'react';

interface CartContextValue {
  items: CartItem[];
  addItem: (product: Product, qty?: number) => void;
  removeItem: (productId: string) => void;
  updateQty: (productId: string, qty: number) => void;
  clearCart: () => void;
  total: number;
  itemCount: number;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);

  const addItem = useCallback((product: Product, qty = 1) => {
    setItems(prev => {
      const existing = prev.find(i => i.product.id === product.id);
      if (existing) {
        return prev.map(i =>
          i.product.id === product.id
            ? { ...i, quantity: i.quantity + qty }
            : i
        );
      }
      return [...prev, { product, quantity: qty }];
    });
  }, []);

  const removeItem = useCallback((productId: string) => {
    setItems(prev => prev.filter(i => i.product.id !== productId));
  }, []);

  const updateQty = useCallback((productId: string, qty: number) => {
    if (qty <= 0) {
      removeItem(productId);
      return;
    }
    setItems(prev =>
      prev.map(i => i.product.id === productId ? { ...i, quantity: qty } : i)
    );
  }, [removeItem]);

  const clearCart = useCallback(() => setItems([]), []);

  const total = items.reduce((sum, i) => sum + i.product.price * i.quantity, 0);
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <CartContext.Provider value={{ items, addItem, removeItem, updateQty, clearCart, total, itemCount }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
```
