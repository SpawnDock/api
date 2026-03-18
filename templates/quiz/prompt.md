# Quiz App TMA Customization Guide

You are customizing a Telegram Mini App quiz.

## TMA Best Practices
- Always call `WebApp.ready()` on mount
- Use `WebApp.themeParams` for dynamic theming
- Use `WebApp.MainButton` for advancing to the next question or sharing results
- Use `WebApp.BackButton` to navigate from results back to the question list
- Use `WebApp.HapticFeedback` for answer feedback (correct/wrong)
- Respect `WebApp.viewportStableHeight` for consistent layout during the quiz

## Common Mistakes
- Do NOT use window.open() — use WebApp.openLink()
- Do NOT use alert() — use WebApp.showPopup()
- Always handle the `themeChanged` event to re-apply colors

## Quiz-Specific Guidance
- Use `WebApp.HapticFeedback.notificationOccurred("success")` for correct answers
- Use `WebApp.HapticFeedback.notificationOccurred("error")` for wrong answers
- Implement a countdown timer with `useEffect` and `clearInterval` on cleanup
- Disable answer buttons immediately after selection to prevent double-taps
- On quiz completion show the score and a "Share Result" MainButton
- Use `WebApp.switchInlineQuery()` or `WebApp.openTelegramLink()` to share results with friends
- Shuffle questions and answers on each quiz start to prevent memorization
