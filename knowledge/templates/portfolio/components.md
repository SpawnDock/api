# Portfolio TMA — Key Components

---

## ProjectCard

Displays a project thumbnail with title, tags, and external links.

```tsx
// components/ProjectCard.tsx
import WebApp from '@twa-dev/sdk';

interface Project {
  id: string;
  title: string;
  thumbnail: string;
  tags: string[];
  description: string;
  githubUrl?: string;
  liveUrl?: string;
}

interface ProjectCardProps {
  project: Project;
  onClick: () => void;
}

export function ProjectCard({ project, onClick }: ProjectCardProps) {
  const handleClick = () => {
    WebApp.HapticFeedback.impactOccurred('light');
    onClick();
  };

  return (
    <div
      onClick={handleClick}
      style={{
        background: 'var(--tg-secondary-bg)',
        borderRadius: 14,
        overflow: 'hidden',
        cursor: 'pointer',
      }}
    >
      <img
        src={project.thumbnail}
        alt={project.title}
        loading="lazy"
        style={{ width: '100%', height: 140, objectFit: 'cover', display: 'block' }}
      />
      <div style={{ padding: '10px 12px' }}>
        <h3 style={{ color: 'var(--tg-text)', margin: '0 0 6px', fontSize: 14, fontWeight: 600 }}>
          {project.title}
        </h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {project.tags.slice(0, 3).map(tag => (
            <span
              key={tag}
              style={{
                fontSize: 10,
                padding: '2px 6px',
                borderRadius: 8,
                background: 'var(--tg-bg)',
                color: 'var(--tg-hint)',
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
```

---

## Gallery

Full-screen image gallery with swipe navigation.

```tsx
// components/Gallery.tsx
import { useState, useRef } from 'react';
import WebApp from '@twa-dev/sdk';

interface GalleryProps {
  images: Array<{ src: string; caption?: string }>;
  initialIndex?: number;
  onClose: () => void;
}

export function Gallery({ images, initialIndex = 0, onClose }: GalleryProps) {
  const [current, setCurrent] = useState(initialIndex);
  const startX = useRef(0);

  const prev = () => {
    WebApp.HapticFeedback.selectionChanged();
    setCurrent(i => (i > 0 ? i - 1 : images.length - 1));
  };

  const next = () => {
    WebApp.HapticFeedback.selectionChanged();
    setCurrent(i => (i < images.length - 1 ? i + 1 : 0));
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.95)',
        zIndex: 100,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onTouchStart={(e) => { startX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        const delta = e.changedTouches[0].clientX - startX.current;
        if (delta > 50) prev();
        else if (delta < -50) next();
      }}
    >
      <button
        onClick={onClose}
        style={{
          position: 'absolute',
          top: 16,
          right: 16,
          background: 'rgba(255,255,255,0.2)',
          border: 'none',
          borderRadius: '50%',
          width: 36,
          height: 36,
          color: '#fff',
          fontSize: 20,
          cursor: 'pointer',
        }}
      >
        ×
      </button>

      <img
        src={images[current].src}
        alt={images[current].caption ?? ''}
        style={{ maxWidth: '100%', maxHeight: '80vh', objectFit: 'contain' }}
      />

      {images[current].caption && (
        <p style={{ color: '#ccc', marginTop: 12, fontSize: 14, textAlign: 'center', padding: '0 24px' }}>
          {images[current].caption}
        </p>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        {images.map((_, i) => (
          <div
            key={i}
            onClick={() => setCurrent(i)}
            style={{
              width: i === current ? 20 : 8,
              height: 8,
              borderRadius: 4,
              background: i === current ? '#fff' : 'rgba(255,255,255,0.4)',
              transition: 'width 0.2s',
              cursor: 'pointer',
            }}
          />
        ))}
      </div>
    </div>
  );
}
```

---

## ContactInfo

Contact section with social links using `WebApp.openLink`.

```tsx
// components/ContactInfo.tsx
import WebApp from '@twa-dev/sdk';

interface ContactLink {
  platform: string;
  icon: string;
  label: string;
  url: string;
  isTelegram?: boolean;
}

interface ContactInfoProps {
  links: ContactLink[];
  email?: string;
}

export function ContactInfo({ links, email }: ContactInfoProps) {
  const handleLinkClick = (link: ContactLink) => {
    WebApp.HapticFeedback.impactOccurred('light');
    if (link.isTelegram) {
      WebApp.openTelegramLink(link.url);
    } else {
      WebApp.openLink(link.url);
    }
  };

  return (
    <section style={{ padding: '24px 16px' }}>
      <h2 style={{ color: 'var(--tg-text)', marginBottom: 16 }}>Get in Touch</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {links.map(link => (
          <button
            key={link.platform}
            onClick={() => handleLinkClick(link)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '14px 16px',
              borderRadius: 12,
              background: 'var(--tg-secondary-bg)',
              border: 'none',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <span style={{ fontSize: 24 }}>{link.icon}</span>
            <div>
              <div style={{ color: 'var(--tg-text)', fontWeight: 500 }}>{link.platform}</div>
              <div style={{ color: 'var(--tg-hint)', fontSize: 13 }}>{link.label}</div>
            </div>
            <span style={{ marginLeft: 'auto', color: 'var(--tg-hint)' }}>→</span>
          </button>
        ))}
        {email && (
          <button
            onClick={() => WebApp.openLink(`mailto:${email}`)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '14px 16px',
              borderRadius: 12,
              background: 'var(--tg-secondary-bg)',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            <span style={{ fontSize: 24 }}>✉️</span>
            <div>
              <div style={{ color: 'var(--tg-text)', fontWeight: 500 }}>Email</div>
              <div style={{ color: 'var(--tg-hint)', fontSize: 13 }}>{email}</div>
            </div>
          </button>
        )}
      </div>
    </section>
  );
}
```

---

## SkillBadge

Individual skill tag with hover/tap interaction.

```tsx
// components/SkillBadge.tsx
import WebApp from '@twa-dev/sdk';

interface SkillBadgeProps {
  name: string;
  level?: 'beginner' | 'intermediate' | 'expert';
  icon?: string;
}

const levelColors = {
  beginner: { bg: 'var(--tg-secondary-bg)', text: 'var(--tg-hint)' },
  intermediate: { bg: 'rgba(36, 129, 204, 0.15)', text: 'var(--tg-button-bg)' },
  expert: { bg: 'rgba(36, 129, 204, 0.3)', text: 'var(--tg-accent, var(--tg-button-bg))' },
};

export function SkillBadge({ name, level = 'intermediate', icon }: SkillBadgeProps) {
  const colors = levelColors[level];

  return (
    <span
      onClick={() => WebApp.HapticFeedback.selectionChanged()}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '6px 12px',
        borderRadius: 20,
        background: colors.bg,
        color: colors.text,
        fontSize: 13,
        fontWeight: 500,
        cursor: 'default',
      }}
    >
      {icon && <span>{icon}</span>}
      {name}
    </span>
  );
}

// Usage in a skills section:
// <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: 16 }}>
//   <SkillBadge name="React" icon="⚛️" level="expert" />
//   <SkillBadge name="TypeScript" icon="🔷" level="expert" />
//   <SkillBadge name="Node.js" icon="🟢" level="intermediate" />
//   <SkillBadge name="Phaser" icon="🎮" level="intermediate" />
// </div>
```
