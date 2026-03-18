# Portfolio TMA — AI Prompt Guide

You are building a Telegram Mini App personal portfolio. This guide provides TMA-specific patterns for portfolio development.

---

## Core Setup

```tsx
useEffect(() => {
  WebApp.expand();
  WebApp.ready();
}, []);
```

---

## MainButton for Contact CTA

Use `MainButton` for the primary contact action:

```tsx
useEffect(() => {
  WebApp.MainButton.setText('Contact Me');
  WebApp.MainButton.show();

  const handleContact = () => {
    WebApp.HapticFeedback.impactOccurred('medium');
    // Option A: Open Telegram profile
    WebApp.openTelegramLink('https://t.me/your_username');

    // Option B: Send contact request to bot
    // WebApp.sendData(JSON.stringify({ action: 'contact_request' }));
  };

  WebApp.MainButton.onClick(handleContact);
  return () => {
    WebApp.MainButton.offClick(handleContact);
    WebApp.MainButton.hide();
  };
}, []);
```

For a "Download Resume" CTA:

```tsx
WebApp.MainButton.setText('Download Resume');
WebApp.MainButton.onClick(() => {
  WebApp.openLink('https://your-domain.com/resume.pdf');
});
```

---

## BackButton for Project Detail

Show BackButton when navigating from projects list to project detail:

```tsx
// ProjectDetailPage.tsx
useEffect(() => {
  WebApp.BackButton.show();
  const handler = () => navigate('/projects');
  WebApp.BackButton.onClick(handler);
  return () => {
    WebApp.BackButton.offClick(handler);
    WebApp.BackButton.hide();
  };
}, [navigate]);
```

---

## External Links via WebApp.openLink

All external links (GitHub, LinkedIn, live demos) must use `WebApp.openLink`:

```tsx
// GitHub profile
<button onClick={() => WebApp.openLink('https://github.com/yourusername')}>
  GitHub
</button>

// LinkedIn
<button onClick={() => WebApp.openLink('https://linkedin.com/in/you')}>
  LinkedIn
</button>

// Live project demo
<button onClick={() => WebApp.openLink('https://yourproject.com')}>
  Live Demo
</button>

// Telegram profile
<button onClick={() => WebApp.openTelegramLink('https://t.me/yourusername')}>
  Message on Telegram
</button>
```

---

## Haptic Feedback for Portfolio

```tsx
// Card tapped / opened
WebApp.HapticFeedback.impactOccurred('light');

// Contact/CTA button tapped
WebApp.HapticFeedback.impactOccurred('medium');

// Swipe gesture
WebApp.HapticFeedback.selectionChanged();

// Skill badge tapped
WebApp.HapticFeedback.selectionChanged();
```

---

## Gallery / Project Grid

Use a masonry or responsive grid with lazy-loaded images:

```tsx
<div
  style={{
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: 10,
    padding: '0 16px',
  }}
>
  {projects.map(project => (
    <ProjectCard
      key={project.id}
      project={project}
      onClick={() => navigate(`/project/${project.id}`)}
    />
  ))}
</div>
```

Images must use `loading="lazy"`:

```tsx
<img src={project.thumbnail} alt={project.title} loading="lazy" />
```

---

## Theming for Portfolio

Portfolio pages should feel native to the user's Telegram theme:

```tsx
function applyTheme() {
  const tp = WebApp.themeParams;
  document.documentElement.style.setProperty('--tg-bg', tp.bg_color ?? '#fff');
  document.documentElement.style.setProperty('--tg-text', tp.text_color ?? '#000');
  document.documentElement.style.setProperty('--tg-secondary-bg', tp.secondary_bg_color ?? '#f1f1f1');
  document.documentElement.style.setProperty('--tg-hint', tp.hint_color ?? '#aaa');
  document.documentElement.style.setProperty('--tg-button-bg', tp.button_color ?? '#2481cc');
  document.documentElement.style.setProperty('--tg-accent', tp.accent_text_color ?? tp.link_color ?? '#2481cc');
}
applyTheme();
WebApp.onEvent('themeChanged', applyTheme);
```

---

## Accessibility

Respect `prefers-reduced-motion` for scroll animations:

```css
@media (prefers-reduced-motion: no-preference) {
  .card {
    transition: transform 0.2s ease;
  }
  .card:hover {
    transform: scale(1.02);
  }
}
```

---

## Swipeable Sections

For testimonials carousel or swipeable gallery sections:

```tsx
import { useState } from 'react';

function useSwipe(onSwipeLeft: () => void, onSwipeRight: () => void) {
  const startX = useRef(0);

  return {
    onTouchStart: (e: React.TouchEvent) => { startX.current = e.touches[0].clientX; },
    onTouchEnd: (e: React.TouchEvent) => {
      const delta = e.changedTouches[0].clientX - startX.current;
      if (Math.abs(delta) < 50) return;
      if (delta < 0) { onSwipeLeft(); WebApp.HapticFeedback.selectionChanged(); }
      else { onSwipeRight(); WebApp.HapticFeedback.selectionChanged(); }
    },
  };
}
```

---

## Portfolio-Specific Rules

- Use `WebApp.openLink()` for GitHub, LinkedIn, and live demo links
- Use `WebApp.openTelegramLink()` for the owner's Telegram profile
- Lazy-load all project images — they're the heaviest assets
- Keep the resume download behind `WebApp.openLink()` pointing to a hosted PDF
- Never hardcode phone numbers or personal contact info in source code
- Testimonials: use a carousel to save vertical space
- Smooth animations OK, but respect `prefers-reduced-motion`

---

## Common Mistakes to Avoid

- Do NOT use `<a target="_blank">` — use `WebApp.openLink()`
- Do NOT use `alert()` — use `WebApp.showAlert()`
- Do NOT hardcode colors — use `var(--tg-*)` CSS variables
- Do NOT show the MainButton on sub-pages unless it has a relevant action
- Do NOT use `100vh` — use `WebApp.viewportStableHeight`
