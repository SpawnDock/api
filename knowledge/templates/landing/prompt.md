# Landing Page TMA — AI Prompt Guide

You are building a Telegram Mini App landing page. This guide provides TMA-specific patterns for landing page development.

---

## Core Setup

```tsx
useEffect(() => {
  WebApp.expand();
  WebApp.ready();
}, []);
```

---

## MainButton as Primary CTA

The `MainButton` is the most important CTA on the landing page:

```tsx
useEffect(() => {
  WebApp.MainButton.setText('Get Started');
  WebApp.MainButton.show();

  const handleCTA = () => {
    WebApp.HapticFeedback.impactOccurred('medium');
    // Navigate to next step, open link, or send data
    WebApp.openLink('https://your-product.com/signup');
  };

  WebApp.MainButton.onClick(handleCTA);
  return () => {
    WebApp.MainButton.offClick(handleCTA);
    WebApp.MainButton.hide();
  };
}, []);
```

---

## BackButton for Sub-Pages

On the main landing page, hide the BackButton. On sub-pages (pricing, features details), show it:

```tsx
// Sub-pages only
useEffect(() => {
  WebApp.BackButton.show();
  const handler = () => navigate('/');
  WebApp.BackButton.onClick(handler);
  return () => {
    WebApp.BackButton.offClick(handler);
    WebApp.BackButton.hide();
  };
}, [navigate]);
```

---

## Theming for Landing Pages

Landing pages especially need to respect Telegram's theme since users notice mismatches immediately:

```tsx
function applyTheme() {
  const tp = WebApp.themeParams;
  const root = document.documentElement;
  root.style.setProperty('--tg-bg', tp.bg_color ?? '#fff');
  root.style.setProperty('--tg-text', tp.text_color ?? '#000');
  root.style.setProperty('--tg-secondary-bg', tp.secondary_bg_color ?? '#f1f1f1');
  root.style.setProperty('--tg-button-bg', tp.button_color ?? '#2481cc');
  root.style.setProperty('--tg-button-text', tp.button_text_color ?? '#fff');
  root.style.setProperty('--tg-hint', tp.hint_color ?? '#aaa');
  root.style.setProperty('--tg-accent', tp.accent_text_color ?? tp.link_color ?? '#2481cc');
}

applyTheme();
WebApp.onEvent('themeChanged', applyTheme);
```

---

## External Links

Always use `WebApp.openLink()` for external links — never anchor tags with `target="_blank"`:

```tsx
// Pricing link
<button onClick={() => WebApp.openLink('https://your-product.com/pricing')}>
  View Pricing
</button>

// Social link
<button onClick={() => WebApp.openTelegramLink('https://t.me/your_channel')}>
  Join Channel
</button>
```

---

## Contact Form Handling

For forms without a backend, use Telegram's native interfaces:

```tsx
const handleFormSubmit = (email: string, message: string) => {
  // Send data to bot for processing
  WebApp.sendData(JSON.stringify({ type: 'contact', email, message }));
  // App closes; bot handles the message
};

// Or: open the bot directly
const handleContact = () => {
  WebApp.openTelegramLink('https://t.me/your_support_bot');
};
```

---

## Viewport-Safe Layout

Use `viewportStableHeight` and leave bottom padding for the `MainButton`:

```tsx
const height = WebApp.viewportStableHeight;

<div style={{ height, overflowY: 'auto', paddingBottom: 80 }}>
  <Hero />
  <FeatureList />
  <Testimonials />
  <CTASection />
</div>
```

The `MainButton` floats above the content, so `paddingBottom: 80` prevents it from covering the last section.

---

## Haptic Feedback

```tsx
// CTA tapped
WebApp.HapticFeedback.impactOccurred('medium');

// Form submitted
WebApp.HapticFeedback.notificationOccurred('success');

// Error / validation failure
WebApp.HapticFeedback.notificationOccurred('error');

// Scrolling to section (anchor nav)
WebApp.HapticFeedback.selectionChanged();
```

---

## Landing-Specific Guidelines

- Hero section should be immediately visible without scrolling (above the fold)
- Use `MainButton` for the single most important CTA — do not create multiple competing CTAs
- Keep content concise — Telegram's WebView is a mobile-first environment
- Use large, readable fonts (16px+ body, 24px+ headlines)
- Lazy-load images with `loading="lazy"` attribute
- Use `WebApp.themeParams` — never hardcode colors
- If using a form: validate before submit, show errors inline (not via `alert()`)

---

## Common Mistakes to Avoid

- Do NOT use `<a target="_blank">` — use `WebApp.openLink()`
- Do NOT use `alert()` / `confirm()` — use `WebApp.showAlert()` / `WebApp.showConfirm()`
- Do NOT hardcode colors — use CSS variables from `themeParams`
- Do NOT forget bottom padding for `MainButton` overlap
- Do NOT use heavy animations that drop frame rate in WebView
