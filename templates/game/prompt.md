# Mini Game TMA Customization Guide

You are customizing a Telegram Mini App game.

## TMA Best Practices
- Always call `WebApp.ready()` on mount
- Use `WebApp.themeParams` for UI chrome (menus, overlays) theming
- Use `WebApp.MainButton` for "Play" / "Restart" actions
- Use `WebApp.BackButton` to return from game to main menu
- Use `WebApp.HapticFeedback` for tactile events (hits, deaths, wins)
- Respect `WebApp.viewportStableHeight` — lock canvas height to avoid layout shifts during gameplay

## Common Mistakes
- Do NOT use window.open() — use WebApp.openLink()
- Do NOT use alert() — use WebApp.showPopup()
- Always handle the `themeChanged` event to re-theme UI overlays

## Game-Specific Guidance
- Use `requestAnimationFrame` for the game loop — never `setInterval` for rendering
- Keep canvas operations inside a ref; avoid React re-renders inside the game loop
- Use `WebApp.HapticFeedback.impactOccurred("heavy")` on death or big events
- Use `WebApp.HapticFeedback.notificationOccurred("success")` on level complete
- Submit scores to leaderboard with a debounce — not on every frame
- Pause the game loop when `WebApp.isActive` is false (app backgrounded)
- For Phaser integration, initialize Phaser inside a `useEffect` with an empty dependency array and destroy on cleanup
