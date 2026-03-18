# Тестирование Telegram Mini Apps

Стратегии тестирования от юнит-тестов до E2E и отладки в реальной среде Telegram.

---

## Структура тестирования TMA

```
tests/
├── unit/              # Юнит-тесты компонентов и хуков
│   ├── components/
│   └── hooks/
├── integration/       # Интеграционные тесты с моками SDK и кошелька
├── e2e/               # E2E тесты (Playwright)
└── mocks/             # Общие моки для тестов
    ├── webApp.ts      # Мок @twa-dev/sdk
    ├── tonConnect.ts  # Мок @tonconnect/ui-react
    └── tonClient.ts   # Мок @ton/ton
```

---

## Юнит-тестирование с Vitest

Vitest предпочтительнее Jest для Vite-проектов благодаря нативной поддержке ES-модулей и быстрому запуску.

### Установка

```bash
npm install -D vitest @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom
```

`vite.config.ts`:
```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    plugins: [react()],
    test: {
        globals: true,
        environment: 'jsdom',
        setupFiles: ['./tests/setup.ts'],
        coverage: { provider: 'v8', reporter: ['text', 'html'] },
    },
});
```

`tests/setup.ts`:
```typescript
import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Глобальный мок WebApp перед всеми тестами
vi.mock('@twa-dev/sdk', () => import('./mocks/webApp'));
vi.mock('@tonconnect/ui-react', () => import('./mocks/tonConnect'));
```

---

## Мок WebApp (@twa-dev/sdk)

Полноценный мок всего объекта WebApp для тестовой среды (нет реального window.Telegram).

```typescript
// tests/mocks/webApp.ts
import { vi } from 'vitest';

const mockUser = {
    id: 123456789,
    first_name: 'Test',
    last_name: 'User',
    username: 'testuser',
    language_code: 'ru',
    is_premium: false,
};

// CloudStorage mock с реальным хранением в памяти
const cloudStorageData: Record<string, string> = {};
const CloudStorage = {
    setItem: vi.fn((key: string, value: string, callback?: (error?: string) => void) => {
        cloudStorageData[key] = value;
        callback?.();
    }),
    getItem: vi.fn((key: string, callback: (error: string | null, value?: string) => void) => {
        callback(null, cloudStorageData[key]);
    }),
    getItems: vi.fn((keys: string[], callback: (error: string | null, values?: Record<string, string>) => void) => {
        const result: Record<string, string> = {};
        keys.forEach(k => { if (cloudStorageData[k]) result[k] = cloudStorageData[k]; });
        callback(null, result);
    }),
    removeItem: vi.fn((key: string, callback?: (error?: string) => void) => {
        delete cloudStorageData[key];
        callback?.();
    }),
    removeItems: vi.fn((keys: string[], callback?: (error?: string) => void) => {
        keys.forEach(k => delete cloudStorageData[k]);
        callback?.();
    }),
    getKeys: vi.fn((callback: (error: string | null, keys?: string[]) => void) => {
        callback(null, Object.keys(cloudStorageData));
    }),
};

const eventHandlers: Record<string, Function[]> = {};

const WebApp = {
    // Основные свойства
    version: '8.0',
    platform: 'android',
    colorScheme: 'dark' as const,
    themeParams: {
        bg_color: '#1c1c1e',
        text_color: '#ffffff',
        hint_color: '#8e8e93',
        link_color: '#0a84ff',
        button_color: '#0a84ff',
        button_text_color: '#ffffff',
        secondary_bg_color: '#2c2c2e',
    },
    isExpanded: true,
    viewportHeight: 812,
    viewportStableHeight: 812,
    headerColor: '#1c1c1e',
    backgroundColor: '#1c1c1e',
    isClosingConfirmationEnabled: false,
    initData: 'user={"id":123456789}&hash=testhash',
    initDataUnsafe: {
        user: mockUser,
        query_id: 'test_query_id',
        hash: 'testhash',
        auth_date: Math.floor(Date.now() / 1000),
    },

    // Методы
    ready: vi.fn(),
    expand: vi.fn(),
    close: vi.fn(),
    showAlert: vi.fn((message: string, callback?: () => void) => callback?.()),
    showConfirm: vi.fn((message: string, callback?: (ok: boolean) => void) => callback?.(true)),
    showPopup: vi.fn((_params: any, callback?: (id: string) => void) => callback?.('ok')),
    openLink: vi.fn(),
    openTelegramLink: vi.fn(),
    openInvoice: vi.fn(),
    shareToStory: vi.fn(),
    setHeaderColor: vi.fn(),
    setBackgroundColor: vi.fn(),
    enableClosingConfirmation: vi.fn(),
    disableClosingConfirmation: vi.fn(),
    requestFullscreen: vi.fn(),
    exitFullscreen: vi.fn(),
    isFullscreen: false,
    requestContact: vi.fn((_callback: (result: boolean) => void) => _callback(true)),
    requestWriteAccess: vi.fn((_callback: (result: boolean) => void) => _callback(true)),
    showScanQrPopup: vi.fn(),
    closeScanQrPopup: vi.fn(),

    isVersionAtLeast: vi.fn((version: string) => {
        const parseV = (v: string) => v.split('.').map(Number);
        const [ma, mi] = parseV('8.0');
        const [ca, ci] = parseV(version);
        return ma > ca || (ma === ca && mi >= ci);
    }),

    // Events
    onEvent: vi.fn((event: string, handler: Function) => {
        if (!eventHandlers[event]) eventHandlers[event] = [];
        eventHandlers[event].push(handler);
    }),
    offEvent: vi.fn((event: string, handler: Function) => {
        if (eventHandlers[event]) {
            eventHandlers[event] = eventHandlers[event].filter(h => h !== handler);
        }
    }),

    // MainButton
    MainButton: {
        text: '',
        color: '#0a84ff',
        textColor: '#ffffff',
        isVisible: false,
        isActive: true,
        isProgressVisible: false,
        setText: vi.fn(function(text: string) { this.text = text; }),
        show: vi.fn(function() { this.isVisible = true; }),
        hide: vi.fn(function() { this.isVisible = false; }),
        enable: vi.fn(),
        disable: vi.fn(),
        showProgress: vi.fn(),
        hideProgress: vi.fn(),
        onClick: vi.fn(),
        offClick: vi.fn(),
        setParams: vi.fn(),
    },

    // BackButton
    BackButton: {
        isVisible: false,
        show: vi.fn(function() { this.isVisible = true; }),
        hide: vi.fn(function() { this.isVisible = false; }),
        onClick: vi.fn(),
        offClick: vi.fn(),
    },

    HapticFeedback: {
        impactOccurred: vi.fn(),
        notificationOccurred: vi.fn(),
        selectionChanged: vi.fn(),
    },

    CloudStorage,

    BiometricManager: {
        isInited: true,
        isBiometricAvailable: true,
        biometricType: 'finger' as const,
        isAccessGranted: true,
        init: vi.fn((_callback: () => void) => _callback()),
        requestAccess: vi.fn((_p: any, callback: (granted: boolean) => void) => callback(true)),
        authenticate: vi.fn((_p: any, callback: (ok: boolean, token?: string) => void) => callback(true, 'mock-token')),
        updateBiometricToken: vi.fn((_token: string, callback: (ok: boolean) => void) => callback(true)),
    },
};

// Утилита для эмуляции событий в тестах
export function emitWebAppEvent(event: string, data?: any) {
    eventHandlers[event]?.forEach(h => h(data));
}

export default WebApp;
```

---

## Мок TON Connect

```typescript
// tests/mocks/tonConnect.ts
import { vi } from 'vitest';
import React from 'react';

const mockWallet = {
    account: {
        address: 'EQD_mock_address_for_testing_purposes_only_123456',
        chain: '-239' as const,
        publicKey: 'mock_public_key',
    },
    device: {
        appName: 'Tonkeeper',
        appVersion: '3.0.0',
        maxProtocolVersion: 2,
        platform: 'android' as const,
        features: [],
    },
};

export const useTonConnectUI = vi.fn(() => {
    const ui = {
        openModal: vi.fn(),
        closeModal: vi.fn(),
        sendTransaction: vi.fn().mockResolvedValue({ boc: 'mock_boc_base64' }),
        disconnect: vi.fn(),
        setOptions: vi.fn(),
    };
    return [ui, vi.fn()] as [typeof ui, any];
});

export const useTonWallet = vi.fn(() => mockWallet);
export const useTonAddress = vi.fn(() => mockWallet.account.address);

export const TonConnectButton = vi.fn(() =>
    React.createElement('button', { 'data-testid': 'ton-connect-button' }, 'Connect Wallet')
);

export const TonConnectUIProvider = vi.fn(({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children)
);

// Утилита для сброса состояния кошелька в тестах
export function mockDisconnectedWallet() {
    useTonWallet.mockReturnValue(null);
    useTonAddress.mockReturnValue('');
}

export function mockConnectedWallet(address?: string) {
    const addr = address ?? mockWallet.account.address;
    useTonWallet.mockReturnValue({ ...mockWallet, account: { ...mockWallet.account, address: addr } });
    useTonAddress.mockReturnValue(addr);
}
```

---

## Примеры юнит-тестов

### Тест компонента с WebApp

```typescript
// tests/unit/components/ProductCard.test.tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WebApp from '@twa-dev/sdk';
import { ProductCard } from '../../src/components/ProductCard';

const mockProduct = {
    id: '1',
    name: 'Test Product',
    price: 1500000000n, // 1.5 TON в наноТОН
    priceDisplay: '1.5 TON',
    image: 'https://example.com/img.png',
};

describe('ProductCard', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it('renders product name and price', () => {
        render(<ProductCard product={mockProduct} onAddToCart={vi.fn()} />);
        expect(screen.getByText('Test Product')).toBeInTheDocument();
        expect(screen.getByText('1.5 TON')).toBeInTheDocument();
    });

    it('calls onAddToCart when button clicked', () => {
        const onAdd = vi.fn();
        render(<ProductCard product={mockProduct} onAddToCart={onAdd} />);
        fireEvent.click(screen.getByRole('button', { name: /добавить/i }));
        expect(onAdd).toHaveBeenCalledWith(mockProduct);
    });

    it('shows haptic feedback on add to cart', () => {
        render(<ProductCard product={mockProduct} onAddToCart={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /добавить/i }));
        expect(WebApp.HapticFeedback.impactOccurred).toHaveBeenCalledWith('light');
    });
});
```

### Тест хука useCloudStorage

```typescript
// tests/unit/hooks/useCloudStorage.test.ts
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import WebApp from '@twa-dev/sdk';
import { useCloudStorage } from '../../src/hooks/useCloudStorage';

describe('useCloudStorage', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it('returns default value while loading', () => {
        const { result } = renderHook(() => useCloudStorage('key', 'default'));
        expect(result.current[0]).toBe('default');
        expect(result.current[2]).toBe(true); // loading
    });

    it('loads stored value on mount', async () => {
        (WebApp.CloudStorage.getItem as any).mockImplementation(
            (key: string, cb: Function) => cb(null, 'stored_value')
        );
        const { result } = renderHook(() => useCloudStorage('key', ''));
        await act(async () => {});
        expect(result.current[0]).toBe('stored_value');
        expect(result.current[2]).toBe(false); // not loading
    });

    it('saves value on set', async () => {
        const { result } = renderHook(() => useCloudStorage('key', ''));
        await act(async () => { await result.current[1]('new_value'); });
        expect(WebApp.CloudStorage.setItem).toHaveBeenCalledWith('key', 'new_value', expect.any(Function));
        expect(result.current[0]).toBe('new_value');
    });

    it('handles JSON values', async () => {
        const obj = { theme: 'dark', lang: 'ru' };
        const { result } = renderHook(() => useCloudStorage('prefs', {}));
        await act(async () => { await result.current[1](obj); });
        expect(WebApp.CloudStorage.setItem).toHaveBeenCalledWith('prefs', JSON.stringify(obj), expect.any(Function));
    });
});
```

### Тест TON Connect транзакции

```typescript
// tests/unit/hooks/useJettonTransfer.test.ts
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useTonConnectUI, useTonAddress } from '@tonconnect/ui-react';
import { useJettonTransfer } from '../../src/hooks/useJettonTransfer';

// Мок клиента TON
vi.mock('../../src/hooks/client', () => ({
    client: {
        open: vi.fn(() => ({
            getWalletAddress: vi.fn().mockResolvedValue({ toString: () => 'EQ_jetton_wallet_addr' }),
        })),
    },
}));

describe('useJettonTransfer', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    it('sends transfer transaction with correct payload', async () => {
        const mockSendTx = vi.fn().mockResolvedValue({ boc: 'boc' });
        (useTonConnectUI as any).mockReturnValue([{ sendTransaction: mockSendTx }]);

        const { result } = renderHook(() => useJettonTransfer());
        await act(async () => {
            await result.current.transfer('EQ_from', 'EQ_to', 1000000000n);
        });

        expect(mockSendTx).toHaveBeenCalledOnce();
        const txCall = mockSendTx.mock.calls[0][0];
        expect(txCall.messages[0].address).toBe('EQ_jetton_wallet_addr');
        expect(txCall.messages[0].payload).toBeDefined(); // base64 encoded body
    });

    it('throws when transaction is rejected', async () => {
        const mockSendTx = vi.fn().mockRejectedValue(new Error('Rejected by user'));
        (useTonConnectUI as any).mockReturnValue([{ sendTransaction: mockSendTx }]);

        const { result } = renderHook(() => useJettonTransfer());
        await expect(result.current.transfer('EQ_from', 'EQ_to', 1n)).rejects.toThrow('Rejected by user');
    });
});
```

---

## Тестирование в Telegram (тестовая среда)

### Настройка тестового бота

1. В Telegram открыть @BotFather
2. Переключиться на тестовый сервер: `Меню → Settings → переключить на Test`
   - На iOS: быстро нажать на иконку окружения в правом верхнем углу 10 раз
   - Через Telegram Desktop: Settings → Advanced → Switch to Test
3. Создать нового бота командой `/newbot`
4. Создать TMA через `/newapp`

Тестовый сервер полностью изолирован от основного. У тестовых пользователей отдельные аккаунты.

### Прямая ссылка для разработки

```
https://t.me/your_test_bot/your_test_app?startapp=debug
```

Для быстрого открытия TMA в тестовой среде без деплоя используйте ngrok:

```bash
# Запустить dev-сервер
npm run dev -- --host 0.0.0.0 --port 5173

# В другом терминале — туннель
ngrok http 5173
# Скопировать HTTPS URL и вставить в BotFather как URL веб-приложения
```

---

## Отладка в Telegram Desktop

### Режим отладки

В Telegram Desktop (macOS/Windows/Linux):
1. Открыть Telegram Desktop
2. В поле поиска ввести username бота
3. Нажать **Ctrl+Alt+Shift+D** (Windows/Linux) или **Cmd+Option+Shift+D** (macOS) для открытия DevTools в Chromium

Альтернативно: `Settings → Advanced → Experimental → Enable webview inspection`

### Отладка на мобильном устройстве через USB

**Android:**
1. Включить режим разработчика на телефоне
2. Подключить USB и разрешить отладку
3. Открыть TMA в Telegram
4. В Chrome на ПК открыть `chrome://inspect/#devices`
5. Найти WebView Telegram, нажать Inspect

**iOS:**
1. `Settings → Safari → Advanced → Web Inspector: ON`
2. Подключить iPhone к Mac через USB
3. В Safari: `Develop → [iPhone name] → Telegram → [webview]`

---

## Eruda — консоль разработчика внутри TMA

Для отладки на устройствах без USB подключения:

```typescript
// src/utils/eruda.ts — загружать только в dev режиме
export async function initEruda() {
    if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/eruda';
        document.head.appendChild(script);
        script.onload = () => (window as any).eruda.init();
    }
}

// main.tsx
import { initEruda } from './utils/eruda';
initEruda();
```

Открытие консоли: нажать на иконку в углу экрана, которая появляется после загрузки Eruda.

---

## E2E тестирование с Playwright

### Настройка

```bash
npm install -D @playwright/test playwright
npx playwright install chromium
```

`playwright.config.ts`:
```typescript
import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './tests/e2e',
    use: {
        baseURL: 'http://localhost:5173',
        // Симулируем заголовки Telegram WebApp
        extraHTTPHeaders: {
            'X-Telegram-Bot-Api-Secret-Token': 'test',
        },
    },
    webServer: {
        command: 'npm run dev',
        port: 5173,
        reuseExistingServer: true,
    },
});
```

### Мок Telegram WebApp в E2E

```typescript
// tests/e2e/fixtures/telegramMock.ts
import { Page } from '@playwright/test';

export async function injectTelegramWebApp(page: Page, options?: { colorScheme?: 'light' | 'dark' }) {
    await page.addInitScript((opts) => {
        // Инжектируем window.Telegram.WebApp до загрузки страницы
        (window as any).Telegram = {
            WebApp: {
                version: '8.0',
                platform: 'tdesktop',
                colorScheme: opts?.colorScheme ?? 'dark',
                themeParams: {
                    bg_color: '#ffffff',
                    text_color: '#000000',
                    hint_color: '#999999',
                    link_color: '#2481cc',
                    button_color: '#2481cc',
                    button_text_color: '#ffffff',
                    secondary_bg_color: '#f1f1f1',
                },
                isExpanded: false,
                viewportHeight: 600,
                viewportStableHeight: 600,
                initData: 'user=%7B%22id%22%3A123456789%7D&hash=testhash',
                initDataUnsafe: {
                    user: { id: 123456789, first_name: 'Test', username: 'testuser' },
                    hash: 'testhash',
                },
                ready: () => {},
                expand: () => {},
                close: () => {},
                showAlert: (msg: string, cb?: () => void) => { alert(msg); cb?.(); },
                showConfirm: (msg: string, cb?: (ok: boolean) => void) => { cb?.(confirm(msg)); },
                MainButton: { show: () => {}, hide: () => {}, setText: () => {}, onClick: () => {}, offClick: () => {} },
                BackButton: { show: () => {}, hide: () => {}, onClick: () => {}, offClick: () => {} },
                HapticFeedback: { impactOccurred: () => {}, notificationOccurred: () => {}, selectionChanged: () => {} },
                CloudStorage: { setItem: (_k: string, _v: string, cb?: Function) => cb?.(), getItem: (_k: string, cb: Function) => cb(null, ''), getItems: (_k: string[], cb: Function) => cb(null, {}), removeItem: (_k: string, cb?: Function) => cb?.(), getKeys: (cb: Function) => cb(null, []) },
                onEvent: () => {},
                offEvent: () => {},
                isVersionAtLeast: (v: string) => parseFloat(v) <= 8.0,
                setHeaderColor: () => {},
                setBackgroundColor: () => {},
                openLink: (url: string) => window.open(url),
                openTelegramLink: () => {},
            },
        };
    }, options);
}
```

### E2E тест магазина

```typescript
// tests/e2e/shop.spec.ts
import { test, expect } from '@playwright/test';
import { injectTelegramWebApp } from './fixtures/telegramMock';

test.beforeEach(async ({ page }) => {
    await injectTelegramWebApp(page);
});

test('показывает каталог товаров', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-testid="product-grid"]')).toBeVisible();
    const products = page.locator('[data-testid="product-card"]');
    await expect(products).toHaveCount.greaterThan(0);
});

test('добавление товара в корзину', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-testid="add-to-cart"]').first().click();
    await page.locator('[data-testid="cart-button"]').click();
    await expect(page.locator('[data-testid="cart-item"]')).toHaveCount(1);
});

test('отображает счётчик в корзине', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-testid="add-to-cart"]').first().click();
    const badge = page.locator('[data-testid="cart-badge"]');
    await expect(badge).toHaveText('1');
});
```

---

## Частые ошибки при тестировании

### 1. Ошибка: "Cannot read properties of undefined (reading 'ready')"

Причина: `@twa-dev/sdk` пытается обратиться к `window.Telegram.WebApp` при импорте.
Решение: Убедиться что мок подключён до теста через `setupFiles` в vitest.config.

### 2. Ошибка: BigInt не сериализуется в JSON

```typescript
// Неправильно:
JSON.stringify({ amount: 1000000000n }); // TypeError

// Правильно — кастомный replacer:
JSON.stringify({ amount: 1000000000n }, (_, v) => typeof v === 'bigint' ? v.toString() : v);
```

### 3. Тесты не изолированы между собой (CloudStorage)

В каждом тесте нужно сбрасывать состояние CloudStorage мока:

```typescript
beforeEach(() => {
    vi.clearAllMocks();
    // Если используете in-memory storage в моке — очистить его
    Object.keys(cloudStorageData).forEach(k => delete cloudStorageData[k]);
});
```

### 4. Async обновления состояния не ожидаются

```typescript
// Неправильно — состояние не обновилось:
fireEvent.click(button);
expect(screen.getByText('Загрузка...')).toBeInTheDocument();

// Правильно:
fireEvent.click(button);
await waitFor(() => expect(screen.getByText('Готово')).toBeInTheDocument());
```

### 5. TON-адреса чувствительны к регистру

TON-адреса в base64url формате чувствительны к регистру. В тестах всегда использовать `Address.parse(addr).toString()` для нормализации.

---

## Скрипты в package.json

```json
{
    "scripts": {
        "test": "vitest run",
        "test:watch": "vitest",
        "test:ui": "vitest --ui",
        "test:coverage": "vitest run --coverage",
        "test:e2e": "playwright test",
        "test:e2e:ui": "playwright test --ui"
    }
}
```
