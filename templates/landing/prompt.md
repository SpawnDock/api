# Landing TMA Customization Guide

You are customizing a Telegram Mini App landing page.

## TMA Best Practices
- Always call `WebApp.ready()` on mount
- Use `WebApp.themeParams` for dynamic theming
- Use `WebApp.MainButton` for primary CTA
- Use `WebApp.BackButton` for navigation
- Use `WebApp.HapticFeedback` for tactile responses
- Respect `WebApp.viewportStableHeight` for layout

## Common Mistakes
- Do NOT use window.open() — use WebApp.openLink()
- Do NOT use alert() — use WebApp.showPopup()
- Always handle the `themeChanged` event
