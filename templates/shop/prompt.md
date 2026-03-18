# Online Shop TMA Customization Guide

You are customizing a Telegram Mini App e-commerce shop.

## TMA Best Practices
- Always call `WebApp.ready()` on mount
- Use `WebApp.themeParams` for dynamic theming
- Use `WebApp.MainButton` for the checkout action — update its label with the cart total
- Use `WebApp.BackButton` for navigating from product detail back to catalog
- Use `WebApp.HapticFeedback.impactOccurred("light")` when adding items to cart
- Use `WebApp.HapticFeedback.notificationOccurred("success")` on successful checkout
- Respect `WebApp.viewportStableHeight` so the cart bar does not overlap content

## Common Mistakes
- Do NOT use window.open() — use WebApp.openLink()
- Do NOT use alert() — use WebApp.showPopup()
- Always handle the `themeChanged` event to re-apply colors

## Shop-Specific Guidance
- Show `MainButton` only when the cart has items; hide it when empty
- Keep cart state in React context or a simple useState so all components can access it
- Use categories/tabs for filtering — avoid full-page reloads
- Lazy-load product images for performance inside Telegram's WebView
- On checkout confirmation use `WebApp.showConfirm()` before processing payment
- Implement search with a debounced input to avoid excessive re-renders
