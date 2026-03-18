# Telegram Bot API — WebApp-Related Reference

This document covers the Bot API methods and types relevant to Telegram Mini Apps (WebApp).

---

## Bot API Version History (Mini App relevant)

| Version | Key additions |
|---|---|
| 6.0 | Mini Apps launched (WebApp) |
| 6.1 | `HapticFeedback` |
| 6.2 | `ChatAdministratorRights`, `MenuButton` types |
| 6.4 | `QR Scanner`, `Clipboard`, `showScanQrPopup` |
| 6.7 | `switchInlineQuery`, `SettingsButton` |
| 6.9 | `CloudStorage` |
| 7.0 | `requestContact`, `requestWriteAccess` |
| 7.2 | `BiometricManager` |
| 7.7 | `shareToStory`, `EmojiStatusAccessRequested` |
| 8.0 | `isActive` property, `activated`/`deactivated` events |

---

## setChatMenuButton

Sets the bot menu button displayed in chats. The menu button is how users open your Mini App.

```
POST https://api.telegram.org/bot<token>/setChatMenuButton
```

**Parameters:**

| Parameter | Type | Description |
|---|---|---|
| `chat_id` | Integer | Unique chat identifier (optional, omit for default) |
| `menu_button` | MenuButton | The new menu button configuration |

**MenuButton types:**

```json
// Web App button (opens your TMA)
{
  "type": "web_app",
  "text": "Open App",
  "web_app": {
    "url": "https://your-app.pages.dev"
  }
}

// Default button (commands menu)
{
  "type": "default"
}

// No button
{
  "type": "commands"
}
```

**Example (curl):**

```bash
curl -X POST "https://api.telegram.org/bot$TOKEN/setChatMenuButton" \
  -H "Content-Type: application/json" \
  -d '{
    "menu_button": {
      "type": "web_app",
      "text": "Open Shop",
      "web_app": { "url": "https://myshop.pages.dev" }
    }
  }'
```

**Node.js example:**

```ts
await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/setChatMenuButton`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    menu_button: {
      type: 'web_app',
      text: 'Open App',
      web_app: { url: 'https://your-app.pages.dev' },
    },
  }),
});
```

---

## answerWebAppQuery

Sends a result to an inline query from a Mini App (used with `WebApp.switchInlineQuery`).

```
POST https://api.telegram.org/bot<token>/answerWebAppQuery
```

**Parameters:**

| Parameter | Type | Required | Description |
|---|---|---|---|
| `web_app_query_id` | String | Yes | Unique identifier of the query |
| `result` | InlineQueryResult | Yes | Result to send |

**Example:**

```ts
// Bot receives web_app_data update with query_id
// Bot answers with a message result

await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerWebAppQuery`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    web_app_query_id: update.web_app_data.query_id,
    result: {
      type: 'article',
      id: '1',
      title: 'Order Confirmed',
      input_message_content: {
        message_text: `Order placed! Total: $${total}`,
      },
    },
  }),
});
```

---

## WebAppInfo Type

Used in `InlineKeyboardButton` and `MenuButton` to specify a Mini App URL.

```ts
interface WebAppInfo {
  url: string; // HTTPS URL of the Mini App
}
```

**Usage in InlineKeyboardButton:**

```ts
// Send a button that opens the Mini App
await bot.sendMessage(chatId, 'Open our shop:', {
  reply_markup: {
    inline_keyboard: [[
      {
        text: 'Open Shop',
        web_app: { url: 'https://myshop.pages.dev' },
      },
    ]],
  },
});
```

---

## Receiving web_app_data

When `WebApp.sendData(payload)` is called in your Mini App, the bot receives an update with `web_app_data`:

```ts
// Update structure
interface Update {
  message?: {
    web_app_data?: {
      data: string;      // The string passed to WebApp.sendData()
      button_text: string; // Text of the button that opened the app
    };
  };
}
```

**Bot handler example (Node.js / grammy):**

```ts
bot.on('message:web_app_data', async (ctx) => {
  const rawData = ctx.message.web_app_data.data;

  let payload: unknown;
  try {
    payload = JSON.parse(rawData);
  } catch {
    return; // Invalid JSON
  }

  // Type-guard and handle
  if (isOrderPayload(payload)) {
    await processOrder(ctx.from.id, payload);
    await ctx.reply('Order received! We will process it shortly.');
  }
});
```

---

## Validating initData on the Server

**Critical:** Always validate `initData` on the server before trusting user identity.

The client sends `WebApp.initData` in the `X-Telegram-Init-Data` header:

```ts
// Client
const response = await fetch('/api/order', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Telegram-Init-Data': WebApp.initData,
  },
  body: JSON.stringify({ items: cart }),
});
```

**Server validation (Node.js):**

```ts
import crypto from 'crypto';

interface ValidatedUser {
  id: number;
  first_name: string;
  username?: string;
  language_code?: string;
}

function validateInitData(initData: string, botToken: string): ValidatedUser | null {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;

  params.delete('hash');

  // Build check string: sorted key=value pairs joined by newlines
  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  // Compute HMAC
  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const expectedHash = crypto
    .createHmac('sha256', secretKey)
    .update(checkString)
    .digest('hex');

  if (hash !== expectedHash) return null;

  // Optionally check auth_date freshness
  const authDate = parseInt(params.get('auth_date') ?? '0', 10);
  const now = Math.floor(Date.now() / 1000);
  if (now - authDate > 86400) return null; // Older than 24 hours

  // Parse user
  const userStr = params.get('user');
  if (!userStr) return null;

  try {
    return JSON.parse(userStr) as ValidatedUser;
  } catch {
    return null;
  }
}

// Express middleware
function requireTelegramAuth(req: Request, res: Response, next: NextFunction) {
  const initData = req.headers['x-telegram-init-data'] as string;
  if (!initData) return res.status(401).json({ error: 'Missing init data' });

  const user = validateInitData(initData, process.env.BOT_TOKEN!);
  if (!user) return res.status(401).json({ error: 'Invalid init data' });

  req.telegramUser = user;
  next();
}
```

---

## InlineQueryResultsButton

Used to show a "Switch to Mini App" button above inline results:

```ts
await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerInlineQuery`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    inline_query_id: queryId,
    results: [...],
    button: {
      text: 'Open Full Catalog',
      web_app: { url: 'https://myshop.pages.dev' },
    },
  }),
});
```

---

## sendInvoice with Mini App Button

Add a WebApp button to payment invoices:

```ts
await bot.sendInvoice(chatId, {
  title: 'Premium Subscription',
  description: '1 month of premium access',
  payload: 'subscription_monthly',
  provider_token: process.env.PAYMENT_PROVIDER_TOKEN!,
  currency: 'USD',
  prices: [{ label: 'Monthly Plan', amount: 999 }], // in cents
  reply_markup: {
    inline_keyboard: [[
      { text: 'Open App', web_app: { url: 'https://myapp.pages.dev/subscription' } },
    ]],
  },
});
```

---

## Handling invoiceClosed Event

In the Mini App, listen for the invoice result:

```ts
WebApp.onEvent('invoiceClosed', ({ url, status }) => {
  // status: 'paid' | 'cancelled' | 'failed' | 'pending'
  if (status === 'paid') {
    WebApp.HapticFeedback.notificationOccurred('success');
    WebApp.showAlert('Payment successful! Thank you.', () => navigate('/confirmation'));
  } else if (status === 'failed') {
    WebApp.HapticFeedback.notificationOccurred('error');
    WebApp.showAlert('Payment failed. Please try again.');
  }
});

// Open the invoice
WebApp.openInvoice(invoiceUrl);
```

---

## Bot Commands for Mini App Discovery

Register commands that link users to your Mini App:

```ts
await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/setMyCommands`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    commands: [
      { command: 'start', description: 'Open the Mini App' },
      { command: 'shop', description: 'Browse our store' },
      { command: 'help', description: 'Get help' },
    ],
  }),
});
```

In the `/start` handler, send a button to open the app:

```ts
bot.command('start', async (ctx) => {
  await ctx.reply('Welcome! Open our app:', {
    reply_markup: {
      inline_keyboard: [[
        { text: 'Open App', web_app: { url: 'https://yourapp.pages.dev' } },
      ]],
    },
  });
});
```
