# @twa-dev/sdk API Reference

The `@twa-dev/sdk` package re-exports `window.Telegram.WebApp` with full TypeScript type definitions.

## Installation

```bash
npm install @twa-dev/sdk
```

## Import

```ts
import WebApp from '@twa-dev/sdk';
```

---

## WebApp Object

### Properties

| Property | Type | Description |
|---|---|---|
| `initData` | `string` | Raw init data string (for server-side validation) |
| `initDataUnsafe` | `WebAppInitData` | Parsed init data (not validated, client-side only) |
| `version` | `string` | Bot API version (e.g., `"7.2"`) |
| `platform` | `string` | Platform: `"android"`, `"ios"`, `"web"`, etc. |
| `colorScheme` | `"light" \| "dark"` | Current color scheme |
| `themeParams` | `ThemeParams` | Current Telegram theme colors |
| `isExpanded` | `boolean` | Whether WebApp is expanded to full height |
| `viewportHeight` | `number` | Current viewport height in pixels |
| `viewportStableHeight` | `number` | Stable height (excludes keyboard) in pixels |
| `headerColor` | `string` | Current header color |
| `backgroundColor` | `string` | Current background color |
| `isClosingConfirmationEnabled` | `boolean` | Whether close confirmation is enabled |
| `isActive` | `boolean` | Whether app is in foreground (Bot API 8.0+) |

---

## Core Methods

### ready()

```ts
WebApp.ready(): void
```

Must be called to dismiss the loading spinner. Call as early as possible.

### expand()

```ts
WebApp.expand(): void
```

Expands the WebApp to maximum available height.

### close()

```ts
WebApp.close(): void
```

Closes the Mini App.

### isVersionAtLeast(version)

```ts
WebApp.isVersionAtLeast(version: string): boolean
```

Check if the current Bot API version supports a feature:

```ts
if (WebApp.isVersionAtLeast('6.1')) {
  WebApp.HapticFeedback.impactOccurred('medium');
}
```

---

## MainButton

### Properties

| Property | Type | Description |
|---|---|---|
| `text` | `string` | Button label text |
| `color` | `string` | Background color hex |
| `textColor` | `string` | Text color hex |
| `isVisible` | `boolean` | Whether button is visible |
| `isActive` | `boolean` | Whether button is enabled |
| `isProgressVisible` | `boolean` | Whether spinner is shown |

### Methods

```ts
MainButton.show(): MainButton
MainButton.hide(): MainButton
MainButton.setText(text: string): MainButton
MainButton.setParams(params: { text?, color?, text_color?, is_active?, is_visible? }): MainButton
MainButton.enable(): MainButton
MainButton.disable(): MainButton
MainButton.showProgress(leaveActive?: boolean): MainButton
MainButton.hideProgress(): MainButton
MainButton.onClick(callback: () => void): MainButton
MainButton.offClick(callback: () => void): MainButton
```

---

## BackButton

### Properties

| Property | Type |
|---|---|
| `isVisible` | `boolean` |

### Methods

```ts
BackButton.show(): BackButton
BackButton.hide(): BackButton
BackButton.onClick(callback: () => void): BackButton
BackButton.offClick(callback: () => void): BackButton
```

---

## SettingsButton (Bot API 7.0+)

```ts
SettingsButton.show(): SettingsButton
SettingsButton.hide(): SettingsButton
SettingsButton.onClick(callback: () => void): SettingsButton
SettingsButton.offClick(callback: () => void): SettingsButton
```

---

## HapticFeedback

```ts
HapticFeedback.impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): HapticFeedback
HapticFeedback.notificationOccurred(type: 'error' | 'success' | 'warning'): HapticFeedback
HapticFeedback.selectionChanged(): HapticFeedback
```

---

## Popup Methods

### showAlert

```ts
WebApp.showAlert(message: string, callback?: () => void): void
```

### showConfirm

```ts
WebApp.showConfirm(message: string, callback: (confirmed: boolean) => void): void
```

### showPopup

```ts
WebApp.showPopup(params: PopupParams, callback?: (buttonId: string) => void): void

interface PopupParams {
  title?: string;        // Max 64 chars
  message: string;       // Max 256 chars
  buttons?: PopupButton[]; // 1-3 buttons
}

interface PopupButton {
  id?: string;
  type?: 'default' | 'ok' | 'close' | 'cancel' | 'destructive';
  text?: string;         // Required for 'default' and 'destructive'
}
```

### showScanQrPopup (Bot API 6.4+)

```ts
WebApp.showScanQrPopup(params: { text?: string }, callback: (data: string) => boolean): void
WebApp.closeScanQrPopup(): void
```

---

## Navigation Methods

### openLink

```ts
WebApp.openLink(url: string, options?: { try_instant_view?: boolean }): void
```

### openTelegramLink

```ts
WebApp.openTelegramLink(url: string): void
```

`url` must start with `https://t.me/`.

### switchInlineQuery (Bot API 6.7+)

```ts
WebApp.switchInlineQuery(query: string, choose_chat_types?: Array<'users' | 'bots' | 'groups' | 'channels'>): void
```

---

## Data Transfer

### sendData

```ts
WebApp.sendData(data: string): void
```

Sends data to the bot and **closes the app**. Max 4096 bytes.

---

## Clipboard (Bot API 6.4+)

```ts
WebApp.readTextFromClipboard(callback: (text: string | null) => void): void
```

---

## CloudStorage (Bot API 6.9+)

Key-value storage per user per bot. Max 1024 bytes per key/value, up to 1024 keys.

```ts
// Set item
WebApp.CloudStorage.setItem(key: string, value: string, callback?: (err: Error | null, success: boolean) => void): void

// Get item
WebApp.CloudStorage.getItem(key: string, callback: (err: Error | null, value: string) => void): void

// Get multiple items
WebApp.CloudStorage.getItems(keys: string[], callback: (err: Error | null, values: Record<string, string>) => void): void

// Remove item
WebApp.CloudStorage.removeItem(key: string, callback?: (err: Error | null, success: boolean) => void): void

// Remove multiple items
WebApp.CloudStorage.removeItems(keys: string[], callback?: (err: Error | null, success: boolean) => void): void

// Get all keys
WebApp.CloudStorage.getKeys(callback: (err: Error | null, keys: string[]) => void): void
```

---

## Theme

```ts
WebApp.setHeaderColor(color: 'bg_color' | 'secondary_bg_color' | string): void
WebApp.setBackgroundColor(color: 'bg_color' | 'secondary_bg_color' | string): void
```

---

## ThemeParams Type

```ts
interface ThemeParams {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
  header_bg_color?: string;
  accent_text_color?: string;
  section_bg_color?: string;
  section_header_text_color?: string;
  subtitle_text_color?: string;
  destructive_text_color?: string;
}
```

---

## WebAppInitData Type

```ts
interface WebAppInitData {
  query_id?: string;
  user?: WebAppUser;
  receiver?: WebAppUser;
  chat?: WebAppChat;
  chat_type?: 'sender' | 'private' | 'group' | 'supergroup' | 'channel';
  chat_instance?: string;
  start_param?: string;         // From ?startapp= deep link
  can_send_after?: number;
  auth_date: number;
  hash: string;
}

interface WebAppUser {
  id: number;
  is_bot?: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
  added_to_attachment_menu?: boolean;
  allows_write_to_pm?: boolean;
  photo_url?: string;
}

interface WebAppChat {
  id: number;
  type: 'group' | 'supergroup' | 'channel';
  title: string;
  username?: string;
  photo_url?: string;
}
```

---

## Events

All events are subscribed/unsubscribed with:

```ts
WebApp.onEvent(eventType: string, eventHandler: Function): void
WebApp.offEvent(eventType: string, eventHandler: Function): void
```

### Event Types

| Event | Handler Signature | Description |
|---|---|---|
| `themeChanged` | `() => void` | Theme params changed |
| `viewportChanged` | `({ isStateStable: boolean }) => void` | Viewport size changed |
| `mainButtonClicked` | `() => void` | Main button clicked |
| `backButtonClicked` | `() => void` | Back button clicked |
| `settingsButtonClicked` | `() => void` | Settings button clicked |
| `invoiceClosed` | `({ url: string, status: string }) => void` | Invoice closed |
| `popupClosed` | `({ button_id?: string }) => void` | Popup closed |
| `qrTextReceived` | `({ data: string }) => void` | QR code scanned |
| `clipboardTextReceived` | `({ data: string \| null }) => void` | Clipboard read |
| `writeAccessRequested` | `({ status: 'allowed' \| 'cancelled' }) => void` | Write access result |
| `contactRequested` | `({ status: 'sent' \| 'cancelled' }) => void` | Contact share result |
| `biometricManagerUpdated` | `() => void` | Biometric state updated |
| `biometricAuthRequested` | `({ isAuthenticated: boolean, biometric_token?: string }) => void` | Biometric auth result |
| `biometricTokenUpdated` | `({ isUpdated: boolean }) => void` | Biometric token update result |
