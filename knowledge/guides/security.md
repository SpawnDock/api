# Безопасность Telegram Mini Apps

Руководство по обеспечению безопасности на всех уровнях: валидация данных Telegram, защита API, безопасность транзакций TON.

---

## Валидация initData на сервере (HMAC-SHA256)

**Критически важно**: `WebApp.initDataUnsafe` на фронтенде нельзя доверять — данные могут быть подделаны. Всегда проверяйте `initData` на сервере перед использованием данных пользователя.

### Алгоритм валидации (пошагово)

1. Получить строку `initData` из запроса
2. Разобрать параметры (URLSearchParams)
3. Извлечь и удалить параметр `hash`
4. Отсортировать оставшиеся параметры по ключу
5. Собрать строку вида `key=value\nkey=value` (LF разделитель)
6. Вычислить `secretKey = HMAC-SHA256("WebAppData", botToken)`
7. Вычислить `calculatedHash = HMAC-SHA256(dataCheckString, secretKey)`
8. Сравнить `calculatedHash` с извлечённым `hash` (timing-safe compare!)
9. Проверить `auth_date` — не старше N секунд (рекомендуется 86400 = 1 сутки)

### Реализация на Node.js

```javascript
// server/utils/validateInitData.js
const crypto = require('crypto');

/**
 * Валидирует initData от Telegram WebApp
 * @param {string} initData - строка initData (URLEncoded)
 * @param {string} botToken - токен бота (НИКОГДА не передавать на фронтенд)
 * @param {number} maxAgeSeconds - максимальный возраст данных (default: 86400)
 * @returns {{ valid: boolean, user: object | null, error: string | null }}
 */
function validateInitData(initData, botToken, maxAgeSeconds = 86400) {
    if (!initData || !botToken) {
        return { valid: false, user: null, error: 'Missing initData or botToken' };
    }

    let params;
    try {
        params = new URLSearchParams(initData);
    } catch {
        return { valid: false, user: null, error: 'Invalid initData format' };
    }

    // Шаг 1: Извлечь hash
    const receivedHash = params.get('hash');
    if (!receivedHash) {
        return { valid: false, user: null, error: 'Missing hash parameter' };
    }

    // Шаг 2: Удалить hash из параметров
    params.delete('hash');

    // Шаг 3: Отсортировать и сформировать строку для проверки
    const entries = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
    const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');

    // Шаг 4: Вычислить секретный ключ
    const secretKey = crypto
        .createHmac('sha256', 'WebAppData')
        .update(botToken)
        .digest();

    // Шаг 5: Вычислить хэш
    const calculatedHash = crypto
        .createHmac('sha256', secretKey)
        .update(dataCheckString)
        .digest('hex');

    // Шаг 6: Timing-safe сравнение (защита от timing attacks)
    const hashBuffer = Buffer.from(receivedHash, 'hex');
    const calcBuffer = Buffer.from(calculatedHash, 'hex');

    if (hashBuffer.length !== calcBuffer.length) {
        return { valid: false, user: null, error: 'Hash length mismatch' };
    }

    const isValid = crypto.timingSafeEqual(hashBuffer, calcBuffer);

    if (!isValid) {
        return { valid: false, user: null, error: 'Hash validation failed' };
    }

    // Шаг 7: Проверить возраст данных
    const authDate = parseInt(params.get('auth_date') ?? '0', 10);
    const age = Math.floor(Date.now() / 1000) - authDate;

    if (age > maxAgeSeconds) {
        return { valid: false, user: null, error: `initData expired (age: ${age}s)` };
    }

    // Шаг 8: Распарсить данные пользователя
    let user = null;
    const userStr = params.get('user');
    if (userStr) {
        try {
            user = JSON.parse(decodeURIComponent(userStr));
        } catch {
            return { valid: false, user: null, error: 'Invalid user JSON' };
        }
    }

    return { valid: true, user, error: null };
}

module.exports = { validateInitData };
```

### Middleware для Express

```javascript
// server/middleware/telegramAuth.js
const { validateInitData } = require('../utils/validateInitData');

const BOT_TOKEN = process.env.BOT_TOKEN; // никогда не в коде!

function requireTelegramAuth(req, res, next) {
    const initData = req.headers['x-telegram-init-data'] || req.body?.initData;

    if (!initData) {
        return res.status(401).json({ error: 'Missing Telegram initData' });
    }

    const { valid, user, error } = validateInitData(initData, BOT_TOKEN);

    if (!valid) {
        console.warn(`Auth failed: ${error}, IP: ${req.ip}`);
        return res.status(403).json({ error: 'Invalid initData' });
    }

    req.telegramUser = user;
    next();
}

module.exports = { requireTelegramAuth };

// Использование в роутере:
// router.get('/api/profile', requireTelegramAuth, (req, res) => {
//     res.json({ user: req.telegramUser });
// });
```

### Реализация на Python (FastAPI)

```python
# app/auth.py
import hashlib
import hmac
import time
from urllib.parse import unquote, parse_qsl
import json
from fastapi import Header, HTTPException, Depends
import os

BOT_TOKEN = os.environ["BOT_TOKEN"]

def validate_init_data(init_data: str, max_age: int = 86400) -> dict:
    """Валидирует Telegram WebApp initData. Raises ValueError если невалидно."""
    params = dict(parse_qsl(unquote(init_data), strict_parsing=True))

    received_hash = params.pop("hash", None)
    if not received_hash:
        raise ValueError("Missing hash parameter")

    # Строка для проверки — отсортированные параметры через \n
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(params.items()))

    # Секретный ключ
    secret_key = hmac.new(b"WebAppData", BOT_TOKEN.encode(), hashlib.sha256).digest()

    # Рассчитать хэш
    calculated_hash = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()

    # Timing-safe сравнение
    if not hmac.compare_digest(calculated_hash, received_hash):
        raise ValueError("Hash validation failed")

    # Проверить возраст
    auth_date = int(params.get("auth_date", 0))
    if time.time() - auth_date > max_age:
        raise ValueError(f"initData expired")

    # Вернуть данные пользователя
    user_str = params.get("user", "{}")
    return json.loads(user_str)


async def get_telegram_user(x_telegram_init_data: str = Header(None)):
    if not x_telegram_init_data:
        raise HTTPException(status_code=401, detail="Missing X-Telegram-Init-Data header")
    try:
        return validate_init_data(x_telegram_init_data)
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))

# Использование:
# @app.get("/api/profile")
# async def get_profile(user = Depends(get_telegram_user)):
#     return {"user_id": user["id"], "name": user["first_name"]}
```

### Отправка initData с фронтенда

```typescript
// src/utils/api.ts
import WebApp from '@twa-dev/sdk';

const BASE_URL = import.meta.env.VITE_API_URL;

export async function apiRequest<T>(
    path: string,
    options?: RequestInit
): Promise<T> {
    const response = await fetch(`${BASE_URL}${path}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            // initData передаётся в заголовке — не в теле запроса
            'X-Telegram-Init-Data': WebApp.initData,
            ...options?.headers,
        },
    });

    if (!response.ok) {
        if (response.status === 403) throw new Error('Authentication failed');
        throw new Error(`API error: ${response.status}`);
    }

    return response.json();
}
```

---

## CSRF защита

TMA работает через WebView и не подвержен классическим CSRF атакам (нет cookies), но при использовании сессий необходима защита.

```javascript
// server/middleware/csrf.js
// Если используете cookie-сессии в API:
const csrf = require('csurf');
const csrfProtection = csrf({ cookie: { httpOnly: true, secure: true, sameSite: 'strict' } });

// Для SPA без cookie — использовать Bearer токены
// Telegram initData как bearer token надёжнее CSRF токенов
```

---

## Санитизация входных данных (XSS)

```typescript
// src/utils/sanitize.ts
// Никогда не вставлять пользовательские данные через dangerouslySetInnerHTML!
// React автоматически экранирует JSX — используйте его.

// Плохо (XSS уязвимость):
function UserComment({ text }: { text: string }) {
    return <div dangerouslySetInnerHTML={{ __html: text }} />; // ОПАСНО!
}

// Хорошо — React экранирует:
function UserComment({ text }: { text: string }) {
    return <div>{text}</div>; // Безопасно
}

// Если нужен HTML (например, из CMS) — использовать DOMPurify:
import DOMPurify from 'dompurify';

function SafeHTML({ html }: { html: string }) {
    const clean = DOMPurify.sanitize(html, {
        ALLOWED_TAGS: ['p', 'b', 'i', 'em', 'strong', 'a', 'br'],
        ALLOWED_ATTR: ['href', 'target'],
    });
    return <div dangerouslySetInnerHTML={{ __html: clean }} />;
}

// Серверная санитизация (Node.js):
const DOMPurify = require('dompurify');
const { JSDOM } = require('jsdom');
const window = new JSDOM('').window;
const purify = DOMPurify(window);

function sanitizeHTML(dirty) {
    return purify.sanitize(dirty);
}

// Валидация TON-адресов перед использованием
import { Address } from '@ton/core';

function validateTonAddress(addr: string): boolean {
    try {
        Address.parse(addr);
        return true;
    } catch {
        return false;
    }
}
```

---

## Безопасная коммуникация с API

### Переменные окружения (никогда не в коде)

```bash
# .env — НЕ коммитить в git!
BOT_TOKEN=123456789:AABBCCDDEEFFaabbccddeeff
TON_API_KEY=your_tonapi_key
TONHUB_API_KEY=your_tonhub_key
DATABASE_URL=postgresql://...
WEBHOOK_SECRET=random_strong_secret
```

```bash
# .gitignore (обязательно!)
.env
.env.local
.env.production
*.key
secrets/
```

```typescript
// Фронтенд — только VITE_* переменные (видны в браузере!)
// Никогда не добавляйте BOT_TOKEN, приватные ключи в VITE_ переменные!
const API_URL = import.meta.env.VITE_API_URL;     // OK
const BOT_TOKEN = import.meta.env.VITE_BOT_TOKEN;  // НИКОГДА!
```

### Ротация токенов API

```javascript
// server/utils/tokenRotation.js
// JWT с коротким TTL + refresh token для защиты API эндпоинтов

const jwt = require('jsonwebtoken');

const ACCESS_SECRET = process.env.JWT_SECRET;
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET;

function createTokens(userId) {
    const accessToken = jwt.sign(
        { userId, type: 'access' },
        ACCESS_SECRET,
        { expiresIn: '15m' } // Короткий TTL для access токена
    );
    const refreshToken = jwt.sign(
        { userId, type: 'refresh' },
        REFRESH_SECRET,
        { expiresIn: '7d' }
    );
    return { accessToken, refreshToken };
}

// Сессия после валидации initData:
router.post('/auth/telegram', (req, res) => {
    const { valid, user } = validateInitData(req.body.initData, BOT_TOKEN);
    if (!valid) return res.status(403).json({ error: 'Invalid' });

    const tokens = createTokens(user.id);
    res.json(tokens);
});
```

### HTTPS и безопасные заголовки

```javascript
// server/app.js
const helmet = require('helmet');
const express = require('express');
const app = express();

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"], // inline стили нужны для TMA тем
            imgSrc: ["'self'", "data:", "https://cache.tonapi.io", "https://ton.org"],
            connectSrc: [
                "'self'",
                "https://toncenter.com",
                "https://tonapi.io",
                "wss://bridge.tonapi.io",  // TON Connect WebSocket
            ],
            frameSrc: ["'none'"],
            objectSrc: ["'none'"],
        },
    },
    hsts: { maxAge: 31536000, includeSubDomains: true },
}));
```

### Content Security Policy для TMA

```html
<!-- index.html -->
<meta http-equiv="Content-Security-Policy" content="
    default-src 'self';
    script-src 'self' 'unsafe-inline';
    style-src 'self' 'unsafe-inline';
    img-src 'self' data: https://cache.tonapi.io https://ton.org https://*.telegram.org;
    connect-src 'self' https://toncenter.com https://tonapi.io wss://bridge.tonapi.io https://ton.connect.bridge.com;
    font-src 'self' data:;
    frame-src 'none';
">
```

---

## Безопасность TON транзакций

### Валидация суммы перед отправкой

```typescript
// src/utils/transactionSecurity.ts
import { Address, toNano, fromNano } from '@ton/core';

interface TransactionParams {
    address: string;
    amount: string;    // строка в TON (не в нано)
    comment?: string;
}

interface ValidationResult {
    valid: boolean;
    error?: string;
    normalizedAddress?: string;
    amountNano?: bigint;
}

const MAX_SINGLE_TRANSACTION = toNano('1000'); // Максимум 1000 TON в одной транзакции
const MIN_TRANSACTION = toNano('0.001');       // Минимум 0.001 TON

export function validateTransaction(params: TransactionParams): ValidationResult {
    // 1. Валидация адреса
    if (!params.address) return { valid: false, error: 'Address is required' };

    let normalizedAddress: string;
    try {
        const addr = Address.parse(params.address);
        normalizedAddress = addr.toString(); // Нормализованный формат
    } catch {
        return { valid: false, error: 'Invalid TON address format' };
    }

    // 2. Валидация суммы
    const amount = parseFloat(params.amount);
    if (isNaN(amount) || amount <= 0) {
        return { valid: false, error: 'Amount must be a positive number' };
    }

    const amountNano = toNano(params.amount);

    if (amountNano < MIN_TRANSACTION) {
        return { valid: false, error: `Minimum amount is ${fromNano(MIN_TRANSACTION)} TON` };
    }

    if (amountNano > MAX_SINGLE_TRANSACTION) {
        return { valid: false, error: `Maximum amount per transaction is ${fromNano(MAX_SINGLE_TRANSACTION)} TON` };
    }

    // 3. Санитизация комментария
    if (params.comment && params.comment.length > 120) {
        return { valid: false, error: 'Comment too long (max 120 chars)' };
    }

    return { valid: true, normalizedAddress, amountNano };
}

// Использование перед отправкой транзакции:
function TransferForm() {
    const handleSubmit = async (address: string, amount: string) => {
        const validation = validateTransaction({ address, amount });
        if (!validation.valid) {
            WebApp.showAlert(`Ошибка: ${validation.error}`);
            return;
        }

        // Показать подтверждение с нормализованным адресом
        WebApp.showConfirm(
            `Отправить ${amount} TON на адрес:\n${validation.normalizedAddress?.slice(0, 8)}...${validation.normalizedAddress?.slice(-6)}?`,
            async (confirmed) => {
                if (!confirmed) return;
                await sendTransaction(validation.normalizedAddress!, validation.amountNano!);
            }
        );
    };
}
```

### Серверная проверка транзакции TON

```javascript
// server/utils/verifyTonTransaction.js
const { TonClient, Address, fromNano } = require('@ton/ton');

const client = new TonClient({ endpoint: process.env.TON_ENDPOINT });

/**
 * Проверить что транзакция существует в блокчейне и содержит нужную сумму
 */
async function verifyPaymentTransaction(txBoc, expectedAmount, merchantAddress, orderId) {
    // Извлечь hash из BOC
    const cell = TonCell.fromBoc(Buffer.from(txBoc, 'base64'))[0];
    const txHash = cell.hash().toString('hex');

    // Ждать появления транзакции (до 60 секунд)
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
        const transactions = await client.getTransactions(
            Address.parse(merchantAddress),
            { limit: 20 }
        );

        for (const tx of transactions) {
            const hash = Buffer.from(tx.hash).toString('hex');
            if (hash === txHash) {
                // Проверить входящее сообщение
                const inMsg = tx.inMessage;
                if (!inMsg) continue;

                const receivedAmount = inMsg.info.value.coins;
                if (receivedAmount < BigInt(expectedAmount)) {
                    throw new Error(`Underpaid: got ${fromNano(receivedAmount)} TON, expected ${fromNano(expectedAmount)} TON`);
                }

                // Проверить payload (orderId)
                const body = inMsg.body;
                const slice = body.beginParse();
                const op = slice.loadUint(32);
                if (op === 0) { // text comment
                    const comment = slice.loadStringTail();
                    if (!comment.includes(orderId)) {
                        throw new Error('Order ID mismatch in transaction comment');
                    }
                }

                return true; // Транзакция верна
            }
        }

        await new Promise(r => setTimeout(r, 3000));
    }

    throw new Error('Transaction not found within timeout');
}
```

---

## Rate Limiting

```javascript
// server/middleware/rateLimit.js
const rateLimit = require('express-rate-limit');
const RedisStore = require('rate-limit-redis').default;
const redis = require('../utils/redis');

// Общий лимит для всех API запросов
const apiLimiter = rateLimit({
    windowMs: 60 * 1000,     // 1 минута
    max: 100,                 // 100 запросов в минуту с одного IP
    standardHeaders: true,
    legacyHeaders: false,
    store: new RedisStore({ client: redis }),
    keyGenerator: (req) => {
        // Лимит по telegram user_id если аутентифицирован
        return req.telegramUser?.id?.toString() ?? req.ip;
    },
    message: { error: 'Too many requests, please try again later' },
});

// Строгий лимит для транзакций
const txLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,  // 10 транзакций в минуту
    keyGenerator: (req) => req.telegramUser?.id?.toString() ?? req.ip,
    message: { error: 'Transaction rate limit exceeded' },
});

// Лимит для создания заказов
const orderLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,  // 1 час
    max: 50,                    // 50 заказов в час
    keyGenerator: (req) => req.telegramUser?.id?.toString() ?? req.ip,
});

module.exports = { apiLimiter, txLimiter, orderLimiter };

// Применение:
// app.use('/api/', apiLimiter);
// app.post('/api/orders', orderLimiter, requireTelegramAuth, createOrder);
// app.post('/api/orders/:id/payment', txLimiter, requireTelegramAuth, processPayment);
```

---

## Безопасность токена бота

```javascript
// НИКОГДА не делать следующее:
// ❌ Хранить в .env.production и коммитить в git
// ❌ Передавать на фронтенд (VITE_BOT_TOKEN)
// ❌ Логировать в console.log
// ❌ Возвращать в ответах API

// ПРАВИЛЬНО:
// ✅ Хранить в переменных окружения CI/CD (GitHub Secrets, Vercel Env)
// ✅ Использовать только на сервере
// ✅ Ротировать при подозрении на компрометацию (через @BotFather /revoke)

// Проверить что токен не попал в код:
// git secrets --scan (или gitleaks)
```

### Webhook безопасность

```javascript
// server/routes/webhook.js
const crypto = require('crypto');

// Telegram Bot API поддерживает secret_token для верификации вебхуков
// Установить при регистрации вебхука:
// await bot.setWebHook('https://your-domain.com/webhook', { secret_token: process.env.WEBHOOK_SECRET });

function verifyWebhookSecret(req, res, next) {
    const secret = req.headers['x-telegram-bot-api-secret-token'];
    if (!secret || secret !== process.env.WEBHOOK_SECRET) {
        return res.status(403).json({ error: 'Invalid webhook secret' });
    }
    next();
}

app.post('/webhook', verifyWebhookSecret, (req, res) => {
    bot.processUpdate(req.body);
    res.sendStatus(200);
});
```

---

## Чеклист безопасности перед деплоем

```markdown
## Серверная безопасность
- [ ] initData валидируется через HMAC-SHA256 на всех защищённых эндпоинтах
- [ ] auth_date проверяется (данные не старше 24 часов)
- [ ] Токен бота только в серверных переменных окружения
- [ ] HTTPS настроен (TLS 1.2+)
- [ ] Rate limiting на всех публичных эндпоинтах
- [ ] SQL/NoSQL инъекции исключены (параметризованные запросы)
- [ ] Webhook защищён secret_token
- [ ] Логи не содержат чувствительных данных (токены, initData)

## Фронтенд безопасность
- [ ] Нет чувствительных данных в VITE_ переменных
- [ ] XSS предотвращён (нет dangerouslySetInnerHTML с неочищенными данными)
- [ ] TON-адреса валидируются перед транзакциями
- [ ] Суммы транзакций проверяются на разумность
- [ ] Content-Security-Policy настроен
- [ ] Пользователь видит подтверждение перед транзакцией

## TON безопасность
- [ ] Сумма транзакции отображается пользователю явно перед отправкой
- [ ] Адрес получателя показывается и может быть скопирован для проверки
- [ ] Серверная верификация транзакции через блокчейн API
- [ ] Транзакции идемпотентны (повторная оплата одного orderId невозможна)
- [ ] Минимальные и максимальные суммы ограничены

## Инфраструктура
- [ ] .env файлы в .gitignore
- [ ] git history просканирован на утечки (gitleaks / trufflehog)
- [ ] Dependency audit пройден (npm audit)
- [ ] Зависимости обновлены до актуальных версий
```
