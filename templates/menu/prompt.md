# Restaurant Menu TMA Customization Guide

You are customizing a Telegram Mini App food ordering menu.

## TMA Best Practices
- Always call `WebApp.ready()` on mount
- Use `WebApp.themeParams` for dynamic theming
- Use `WebApp.MainButton` for the order action — update its label with the order total
- Use `WebApp.BackButton` for navigating from item detail back to the category list
- Use `WebApp.HapticFeedback.impactOccurred("light")` when adding items to the cart
- Use `WebApp.HapticFeedback.notificationOccurred("success")` on successful order placement
- Respect `WebApp.viewportStableHeight` so the cart summary bar does not overlap menu items

## Common Mistakes
- Do NOT use window.open() — use WebApp.openLink()
- Do NOT use alert() — use WebApp.showPopup()
- Always handle the `themeChanged` event to re-apply colors

## Menu-Specific Guidance
- Show `MainButton` only when the cart has items; hide it when empty
- Group items by category tabs — keep category switching instant (no page reload)
- Display item images with lazy loading for fast scrolling inside Telegram's WebView
- Use `WebApp.showConfirm()` before placing the final order
- Show an estimated delivery time after order confirmation
- Support quantity increments/decrements directly in the cart view
- Persist cart state in `localStorage` so it survives accidental back navigation
