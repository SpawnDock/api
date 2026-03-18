# Landing Page TMA — Key Components

---

## Hero

The top-of-page section with headline, subheadline, and visual.

```tsx
// components/Hero.tsx
import WebApp from '@twa-dev/sdk';

interface HeroProps {
  title: string;
  subtitle: string;
  imageSrc?: string;
  onCTAClick?: () => void;
}

export function Hero({ title, subtitle, imageSrc, onCTAClick }: HeroProps) {
  return (
    <section
      style={{
        padding: '40px 24px 32px',
        textAlign: 'center',
        background: 'var(--tg-bg)',
      }}
    >
      {imageSrc && (
        <img
          src={imageSrc}
          alt="Hero"
          loading="lazy"
          style={{
            width: '100%',
            maxHeight: 240,
            objectFit: 'cover',
            borderRadius: 16,
            marginBottom: 24,
          }}
        />
      )}
      <h1
        style={{
          fontSize: 28,
          fontWeight: 700,
          color: 'var(--tg-text)',
          margin: '0 0 12px',
          lineHeight: 1.3,
        }}
      >
        {title}
      </h1>
      <p
        style={{
          fontSize: 16,
          color: 'var(--tg-hint)',
          margin: '0 0 24px',
          lineHeight: 1.6,
        }}
      >
        {subtitle}
      </p>
      {onCTAClick && (
        <button
          onClick={() => {
            WebApp.HapticFeedback.impactOccurred('medium');
            onCTAClick();
          }}
          style={{
            background: 'var(--tg-button-bg)',
            color: 'var(--tg-button-text)',
            border: 'none',
            borderRadius: 12,
            padding: '14px 32px',
            fontSize: 16,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Get Started
        </button>
      )}
    </section>
  );
}
```

---

## FeatureList

A grid of feature cards with icons and descriptions.

```tsx
// components/FeatureList.tsx
interface Feature {
  icon: string;
  title: string;
  description: string;
}

interface FeatureListProps {
  features: Feature[];
}

export function FeatureList({ features }: FeatureListProps) {
  return (
    <section style={{ padding: '24px 16px' }}>
      <h2
        style={{
          color: 'var(--tg-text)',
          fontSize: 22,
          fontWeight: 700,
          textAlign: 'center',
          marginBottom: 20,
        }}
      >
        Why Choose Us
      </h2>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: 12,
        }}
      >
        {features.map((feature, i) => (
          <div
            key={i}
            style={{
              background: 'var(--tg-secondary-bg)',
              borderRadius: 12,
              padding: 16,
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 32, marginBottom: 8 }}>{feature.icon}</div>
            <h3
              style={{
                color: 'var(--tg-text)',
                fontSize: 14,
                fontWeight: 600,
                margin: '0 0 6px',
              }}
            >
              {feature.title}
            </h3>
            <p style={{ color: 'var(--tg-hint)', fontSize: 12, margin: 0, lineHeight: 1.5 }}>
              {feature.description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
```

---

## CTAButton

A flexible CTA button that integrates with Telegram actions.

```tsx
// components/CTAButton.tsx
import WebApp from '@twa-dev/sdk';

interface CTAButtonProps {
  label: string;
  action: 'link' | 'telegram' | 'sendData' | 'custom';
  href?: string;
  data?: string;
  onClick?: () => void;
  variant?: 'primary' | 'secondary' | 'outline';
}

export function CTAButton({ label, action, href, data, onClick, variant = 'primary' }: CTAButtonProps) {
  const handleClick = () => {
    WebApp.HapticFeedback.impactOccurred('medium');

    switch (action) {
      case 'link':
        if (href) WebApp.openLink(href);
        break;
      case 'telegram':
        if (href) WebApp.openTelegramLink(href);
        break;
      case 'sendData':
        if (data) WebApp.sendData(data);
        break;
      case 'custom':
        onClick?.();
        break;
    }
  };

  const styles: Record<string, React.CSSProperties> = {
    primary: {
      background: 'var(--tg-button-bg)',
      color: 'var(--tg-button-text)',
      border: 'none',
    },
    secondary: {
      background: 'var(--tg-secondary-bg)',
      color: 'var(--tg-text)',
      border: 'none',
    },
    outline: {
      background: 'transparent',
      color: 'var(--tg-button-bg)',
      border: '2px solid var(--tg-button-bg)',
    },
  };

  return (
    <button
      onClick={handleClick}
      style={{
        ...styles[variant],
        borderRadius: 12,
        padding: '14px 28px',
        fontSize: 16,
        fontWeight: 600,
        cursor: 'pointer',
        width: '100%',
        textAlign: 'center',
      }}
    >
      {label}
    </button>
  );
}
```

---

## ContactForm

In-app contact form that sends data to the bot.

```tsx
// components/ContactForm.tsx
import { useState } from 'react';
import WebApp from '@twa-dev/sdk';

interface ContactFormProps {
  onSubmit?: (data: { name: string; email: string; message: string }) => void;
}

export function ContactForm({ onSubmit }: ContactFormProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const validate = (): string | null => {
    if (!name.trim()) return 'Please enter your name.';
    if (!email.includes('@')) return 'Please enter a valid email.';
    if (!message.trim()) return 'Please enter a message.';
    return null;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const error = validate();
    if (error) {
      WebApp.showAlert(error);
      WebApp.HapticFeedback.notificationOccurred('error');
      return;
    }

    const data = { name, email, message };
    if (onSubmit) {
      onSubmit(data);
    } else {
      // Default: send to bot
      WebApp.sendData(JSON.stringify({ type: 'contact', ...data }));
    }

    WebApp.HapticFeedback.notificationOccurred('success');
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div style={{ textAlign: 'center', padding: 40, color: 'var(--tg-text)' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>✓</div>
        <h3>Message Sent!</h3>
        <p style={{ color: 'var(--tg-hint)' }}>We'll get back to you soon.</p>
      </div>
    );
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '12px 14px',
    borderRadius: 10,
    border: '1px solid var(--tg-hint)',
    background: 'var(--tg-secondary-bg)',
    color: 'var(--tg-text)',
    fontSize: 16,
    boxSizing: 'border-box',
    outline: 'none',
  };

  return (
    <form onSubmit={handleSubmit} style={{ padding: '24px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ color: 'var(--tg-text)', margin: '0 0 8px' }}>Contact Us</h2>
      <input
        placeholder="Your name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        style={inputStyle}
      />
      <input
        placeholder="Email address"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        style={inputStyle}
      />
      <textarea
        placeholder="Your message"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={4}
        style={{ ...inputStyle, resize: 'none' }}
      />
      <button
        type="submit"
        style={{
          background: 'var(--tg-button-bg)',
          color: 'var(--tg-button-text)',
          border: 'none',
          borderRadius: 12,
          padding: '14px',
          fontSize: 16,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Send Message
      </button>
    </form>
  );
}
```
