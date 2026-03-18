# Portfolio TMA Customization Guide

You are customizing a Telegram Mini App personal portfolio.

## TMA Best Practices
- Always call `WebApp.ready()` on mount
- Use `WebApp.themeParams` for dynamic theming so the portfolio matches the user's Telegram theme
- Use `WebApp.MainButton` for the primary contact action (e.g., "Contact Me" or "Download Resume")
- Use `WebApp.BackButton` for navigating from project detail back to the projects list
- Use `WebApp.HapticFeedback.impactOccurred("light")` on card taps for tactile feedback
- Respect `WebApp.viewportStableHeight` for consistent layout across devices

## Common Mistakes
- Do NOT use window.open() — use WebApp.openLink() for external links
- Do NOT use alert() — use WebApp.showPopup()
- Always handle the `themeChanged` event to re-apply colors

## Portfolio-Specific Guidance
- Use `WebApp.openLink()` for links to GitHub, LinkedIn, or live project demos
- Use `WebApp.openTelegramLink()` to open the owner's Telegram profile
- Implement a masonry or grid gallery for the projects section — keep images lazy-loaded
- Add smooth scroll-based animations but respect `prefers-reduced-motion`
- Use the contacts section to show social links — never hardcode phone numbers in source
- Keep the resume download behind `WebApp.openLink()` pointing to a hosted PDF
- Testimonials section: use a carousel to save vertical space in the mobile viewport
