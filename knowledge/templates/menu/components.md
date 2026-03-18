# Restaurant Menu TMA — Key Components

---

## MenuItem

Single menu item card with image, name, description, price, and add button.

```tsx
// components/MenuItem.tsx
import WebApp from '@twa-dev/sdk';

interface MenuItemData {
  id: string;
  name: string;
  description: string;
  price: number;
  image: string;
  available: boolean;
  badges?: string[]; // 'Spicy', 'Vegetarian', 'Popular'
}

interface MenuItemProps {
  item: MenuItemData;
  quantityInCart: number;
  onAdd: (item: MenuItemData) => void;
  onRemove: (itemId: string) => void;
}

export function MenuItem({ item, quantityInCart, onAdd, onRemove }: MenuItemProps) {
  const handleAdd = () => {
    if (!item.available) {
      WebApp.showAlert(`${item.name} is currently unavailable.`);
      return;
    }
    onAdd(item);
    WebApp.HapticFeedback.impactOccurred('light');
  };

  const handleRemove = () => {
    onRemove(item.id);
    WebApp.HapticFeedback.impactOccurred('light');
  };

  return (
    <div
      style={{
        display: 'flex',
        gap: 12,
        padding: '14px 16px',
        borderBottom: '1px solid var(--tg-secondary-bg)',
        opacity: item.available ? 1 : 0.6,
      }}
    >
      <img
        src={item.image}
        alt={item.name}
        loading="lazy"
        style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 10, flexShrink: 0 }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 4 }}>
          {item.badges?.map(badge => (
            <span
              key={badge}
              style={{
                fontSize: 10,
                padding: '2px 6px',
                borderRadius: 10,
                background: 'var(--tg-button-bg)',
                color: 'var(--tg-button-text)',
                fontWeight: 600,
              }}
            >
              {badge}
            </span>
          ))}
        </div>
        <h3 style={{ color: 'var(--tg-text)', margin: '0 0 4px', fontSize: 15, fontWeight: 600 }}>
          {item.name}
        </h3>
        <p
          style={{
            color: 'var(--tg-hint)',
            margin: '0 0 8px',
            fontSize: 13,
            lineHeight: 1.4,
            overflow: 'hidden',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
          }}
        >
          {item.description}
        </p>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: 'var(--tg-text)', fontWeight: 700, fontSize: 16 }}>
            ${item.price.toFixed(2)}
          </span>
          {quantityInCart === 0 ? (
            <button
              onClick={handleAdd}
              disabled={!item.available}
              style={{
                background: 'var(--tg-button-bg)',
                color: 'var(--tg-button-text)',
                border: 'none',
                borderRadius: 8,
                padding: '6px 14px',
                cursor: item.available ? 'pointer' : 'not-allowed',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              + Add
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                onClick={handleRemove}
                style={qtyBtn}
              >
                −
              </button>
              <span style={{ color: 'var(--tg-text)', minWidth: 20, textAlign: 'center', fontWeight: 700 }}>
                {quantityInCart}
              </span>
              <button
                onClick={handleAdd}
                style={qtyBtn}
              >
                +
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const qtyBtn: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 8,
  border: '1px solid var(--tg-hint)',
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

## CategoryTabs

Horizontal scrollable category filter tabs.

```tsx
// components/CategoryTabs.tsx
import WebApp from '@twa-dev/sdk';

interface Category {
  id: string;
  name: string;
  icon?: string;
}

interface CategoryTabsProps {
  categories: Category[];
  active: string;
  onChange: (id: string) => void;
}

export function CategoryTabs({ categories, active, onChange }: CategoryTabsProps) {
  const handleChange = (id: string) => {
    WebApp.HapticFeedback.selectionChanged();
    onChange(id);
  };

  return (
    <div
      style={{
        display: 'flex',
        gap: 8,
        overflowX: 'auto',
        padding: '10px 16px',
        background: 'var(--tg-bg)',
        borderBottom: '1px solid var(--tg-secondary-bg)',
        scrollbarWidth: 'none',
        WebkitOverflowScrolling: 'touch',
        position: 'sticky',
        top: 0,
        zIndex: 10,
      }}
    >
      {categories.map(cat => (
        <button
          key={cat.id}
          onClick={() => handleChange(cat.id)}
          style={{
            padding: '6px 14px',
            borderRadius: 20,
            border: 'none',
            background: active === cat.id ? 'var(--tg-button-bg)' : 'var(--tg-secondary-bg)',
            color: active === cat.id ? 'var(--tg-button-text)' : 'var(--tg-text)',
            whiteSpace: 'nowrap',
            cursor: 'pointer',
            fontSize: 14,
            fontWeight: active === cat.id ? 600 : 400,
          }}
        >
          {cat.icon && <span style={{ marginRight: 4 }}>{cat.icon}</span>}
          {cat.name}
        </button>
      ))}
    </div>
  );
}
```

---

## Cart (Cart Summary Sheet)

Bottom sheet showing cart items and total.

```tsx
// components/Cart.tsx
import WebApp from '@twa-dev/sdk';

interface CartItem {
  item: MenuItemData;
  quantity: number;
}

interface CartProps {
  items: CartItem[];
  onUpdateQty: (itemId: string, qty: number) => void;
  onClose: () => void;
}

export function Cart({ items, onUpdateQty, onClose }: CartProps) {
  const total = items.reduce((sum, ci) => sum + ci.item.price * ci.quantity, 0);

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        background: 'var(--tg-bg)',
        borderRadius: '20px 20px 0 0',
        padding: '16px 16px 120px',
        boxShadow: '0 -4px 20px rgba(0,0,0,0.15)',
        maxHeight: '70vh',
        overflowY: 'auto',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 style={{ color: 'var(--tg-text)', margin: 0 }}>Your Order</h2>
        <button
          onClick={onClose}
          style={{
            background: 'var(--tg-secondary-bg)',
            border: 'none',
            borderRadius: '50%',
            width: 32,
            height: 32,
            cursor: 'pointer',
            color: 'var(--tg-text)',
            fontSize: 18,
          }}
        >
          ×
        </button>
      </div>

      {items.map(({ item, quantity }) => (
        <div
          key={item.id}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            paddingBottom: 12,
            marginBottom: 12,
            borderBottom: '1px solid var(--tg-secondary-bg)',
          }}
        >
          <div style={{ flex: 1, color: 'var(--tg-text)' }}>
            <div style={{ fontWeight: 500 }}>{item.name}</div>
            <div style={{ color: 'var(--tg-hint)', fontSize: 13 }}>${item.price.toFixed(2)} each</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              onClick={() => {
                WebApp.HapticFeedback.selectionChanged();
                onUpdateQty(item.id, quantity - 1);
              }}
              style={qtyBtn}
            >
              {quantity === 1 ? '🗑' : '−'}
            </button>
            <span style={{ color: 'var(--tg-text)', minWidth: 20, textAlign: 'center', fontWeight: 700 }}>
              {quantity}
            </span>
            <button
              onClick={() => {
                WebApp.HapticFeedback.selectionChanged();
                onUpdateQty(item.id, quantity + 1);
              }}
              style={qtyBtn}
            >
              +
            </button>
          </div>
          <span style={{ color: 'var(--tg-text)', fontWeight: 700, minWidth: 50, textAlign: 'right' }}>
            ${(item.price * quantity).toFixed(2)}
          </span>
        </div>
      ))}

      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', color: 'var(--tg-text)', fontWeight: 700, fontSize: 18 }}>
        <span>Total</span>
        <span>${total.toFixed(2)}</span>
      </div>
    </div>
  );
}

const qtyBtn: React.CSSProperties = {
  width: 30,
  height: 30,
  borderRadius: 8,
  border: '1px solid var(--tg-hint)',
  background: 'var(--tg-secondary-bg)',
  color: 'var(--tg-text)',
  cursor: 'pointer',
  fontSize: 16,
};
```

---

## DeliveryForm

Captures delivery address using CloudStorage for persistence.

```tsx
// components/DeliveryForm.tsx
import { useState, useEffect } from 'react';
import WebApp from '@twa-dev/sdk';

interface DeliveryFormProps {
  onConfirm: (address: string) => void;
}

export function DeliveryForm({ onConfirm }: DeliveryFormProps) {
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);

  // Load saved address from CloudStorage
  useEffect(() => {
    WebApp.CloudStorage.getItem('delivery_address', (err, value) => {
      if (!err && value) setAddress(value);
      setLoading(false);
    });
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!address.trim()) {
      WebApp.showAlert('Please enter your delivery address.');
      WebApp.HapticFeedback.notificationOccurred('error');
      return;
    }

    // Save for next time
    WebApp.CloudStorage.setItem('delivery_address', address);
    WebApp.HapticFeedback.notificationOccurred('success');
    onConfirm(address);
  };

  if (loading) return null;

  return (
    <form onSubmit={handleSubmit} style={{ padding: 16 }}>
      <h3 style={{ color: 'var(--tg-text)', marginBottom: 12 }}>Delivery Address</h3>
      <textarea
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        placeholder="Street address, apartment, city..."
        rows={3}
        style={{
          width: '100%',
          padding: '12px 14px',
          borderRadius: 10,
          border: '1px solid var(--tg-hint)',
          background: 'var(--tg-secondary-bg)',
          color: 'var(--tg-text)',
          fontSize: 15,
          boxSizing: 'border-box',
          resize: 'none',
          outline: 'none',
        }}
      />
      <button
        type="submit"
        style={{
          marginTop: 12,
          width: '100%',
          padding: 14,
          borderRadius: 12,
          border: 'none',
          background: 'var(--tg-button-bg)',
          color: 'var(--tg-button-text)',
          fontSize: 16,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Confirm Address
      </button>
    </form>
  );
}
```
