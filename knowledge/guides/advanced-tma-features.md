# Продвинутые возможности Telegram Mini Apps

Расширенные API Telegram WebApp, доступные в новых версиях Bot API. Все примеры на React/TypeScript.

---

## CloudStorage API (Bot API 6.9+)

Постоянное хранилище ключ-значение в облаке Telegram. Данные привязаны к пользователю и боту, доступны с любого устройства. Максимум 1024 ключа на бота, каждое значение до 4096 символов.

### Базовое использование

```typescript
import WebApp from '@twa-dev/sdk';

// Сохранить значение
WebApp.CloudStorage.setItem('theme', 'dark', (error, success) => {
    if (error) console.error('CloudStorage setItem error:', error);
    else console.log('Saved:', success);
});

// Получить одно значение
WebApp.CloudStorage.getItem('theme', (error, value) => {
    if (!error) console.log('theme =', value); // 'dark'
});

// Получить несколько значений
WebApp.CloudStorage.getItems(['theme', 'language', 'notifications'], (error, values) => {
    // values = { theme: 'dark', language: 'ru', notifications: 'on' }
});

// Удалить ключ
WebApp.CloudStorage.removeItem('theme', (error) => {});

// Удалить несколько ключей
WebApp.CloudStorage.removeItems(['key1', 'key2'], (error) => {});

// Получить список всех ключей
WebApp.CloudStorage.getKeys((error, keys) => {
    console.log('All keys:', keys); // ['theme', 'language', ...]
});
```

### Promise-обёртка для удобного использования

```typescript
// src/utils/cloudStorage.ts
export const cloudStorage = {
    async get(key: string): Promise<string | null> {
        return new Promise((resolve, reject) => {
            WebApp.CloudStorage.getItem(key, (error, value) => {
                if (error) reject(new Error(error));
                else resolve(value ?? null);
            });
        });
    },

    async getMany(keys: string[]): Promise<Record<string, string>> {
        return new Promise((resolve, reject) => {
            WebApp.CloudStorage.getItems(keys, (error, values) => {
                if (error) reject(new Error(error));
                else resolve(values ?? {});
            });
        });
    },

    async set(key: string, value: string): Promise<void> {
        return new Promise((resolve, reject) => {
            WebApp.CloudStorage.setItem(key, value, (error) => {
                if (error) reject(new Error(error));
                else resolve();
            });
        });
    },

    async remove(key: string): Promise<void> {
        return new Promise((resolve, reject) => {
            WebApp.CloudStorage.removeItem(key, (error) => {
                if (error) reject(new Error(error));
                else resolve();
            });
        });
    },

    async keys(): Promise<string[]> {
        return new Promise((resolve, reject) => {
            WebApp.CloudStorage.getKeys((error, keys) => {
                if (error) reject(new Error(error));
                else resolve(keys ?? []);
            });
        });
    },
};
```

### React хук useCloudStorage

```typescript
// src/hooks/useCloudStorage.ts
import { useState, useEffect, useCallback } from 'react';
import { cloudStorage } from '../utils/cloudStorage';

export function useCloudStorage<T>(key: string, defaultValue: T) {
    const [value, setValue] = useState<T>(defaultValue);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        cloudStorage.get(key).then(stored => {
            if (stored !== null) {
                try { setValue(JSON.parse(stored)); }
                catch { setValue(stored as unknown as T); }
            }
            setLoading(false);
        }).catch(() => setLoading(false));
    }, [key]);

    const set = useCallback(async (newValue: T) => {
        const str = typeof newValue === 'string' ? newValue : JSON.stringify(newValue);
        await cloudStorage.set(key, str);
        setValue(newValue);
    }, [key]);

    return [value, set, loading] as const;
}

// Использование:
// const [language, setLanguage, loading] = useCloudStorage('lang', 'ru');
// const [userPrefs, setUserPrefs] = useCloudStorage('prefs', { theme: 'auto', notifications: true });
```

### Практические сценарии

```typescript
// 1. Сохранение черновика сообщения
function DraftEditor() {
    const [draft, setDraft, loading] = useCloudStorage('message_draft', '');

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setDraft(e.target.value); // автосохранение в CloudStorage
    };

    if (loading) return <div>Загрузка черновика...</div>;

    return (
        <textarea
            value={draft}
            onChange={handleChange}
            placeholder="Начните писать... (черновик сохраняется автоматически)"
        />
    );
}

// 2. Состояние онбординга
async function checkOnboarding(): Promise<boolean> {
    const completed = await cloudStorage.get('onboarding_completed');
    return completed === '1';
}

async function completeOnboarding() {
    await cloudStorage.set('onboarding_completed', '1');
    await cloudStorage.set('onboarding_date', new Date().toISOString());
}

// 3. Кэш данных с TTL
async function getCachedData<T>(key: string, ttlSeconds: number): Promise<T | null> {
    const cached = await cloudStorage.getMany([key, `${key}_ts`]);
    if (cached[key] && cached[`${key}_ts`]) {
        const age = (Date.now() - parseInt(cached[`${key}_ts`])) / 1000;
        if (age < ttlSeconds) {
            return JSON.parse(cached[key]) as T;
        }
    }
    return null;
}

async function setCachedData<T>(key: string, data: T) {
    await cloudStorage.set(key, JSON.stringify(data));
    await cloudStorage.set(`${key}_ts`, Date.now().toString());
}
```

---

## BiometricManager (Bot API 7.2+)

Позволяет аутентифицировать пользователя через Face ID, Touch ID или PIN-код устройства. Используется для защиты чувствительных данных в CloudStorage.

```typescript
// src/hooks/useBiometric.ts
import WebApp from '@twa-dev/sdk';
import { useState, useEffect } from 'react';

export function useBiometric() {
    const [isAvailable, setIsAvailable] = useState(false);
    const [isAccessGranted, setIsAccessGranted] = useState(false);
    const [biometricType, setBiometricType] = useState<'finger' | 'face' | 'unknown'>('unknown');

    useEffect(() => {
        // Инициализация обязательна перед использованием
        WebApp.BiometricManager.init(() => {
            setIsAvailable(WebApp.BiometricManager.isInited && WebApp.BiometricManager.isBiometricAvailable);
            setIsAccessGranted(WebApp.BiometricManager.isAccessGranted);
            setBiometricType(WebApp.BiometricManager.biometricType);
        });
    }, []);

    const requestAccess = (): Promise<boolean> => {
        return new Promise(resolve => {
            WebApp.BiometricManager.requestAccess(
                { reason: 'Для защиты ваших данных' },
                granted => {
                    setIsAccessGranted(granted);
                    resolve(granted);
                }
            );
        });
    };

    const authenticate = (reason: string): Promise<boolean> => {
        return new Promise(resolve => {
            WebApp.BiometricManager.authenticate({ reason }, (ok, token) => {
                resolve(ok);
            });
        });
    };

    return { isAvailable, isAccessGranted, biometricType, requestAccess, authenticate };
}
```

### Защита чувствительных данных

```typescript
// Пример: защита приватного ключа мнемоники
async function saveSecretWithBiometrics(secret: string) {
    const { requestAccess, authenticate, isAvailable } = useBiometric();

    if (!isAvailable) {
        // Fallback: сохранить без защиты или запросить пароль
        await cloudStorage.set('secret_data', btoa(secret));
        return;
    }

    const granted = await requestAccess();
    if (!granted) throw new Error('Biometric access denied');

    // Telegram хранит токен в защищённом хранилище устройства
    WebApp.BiometricManager.updateBiometricToken(btoa(secret), ok => {
        if (!ok) throw new Error('Failed to save biometric token');
    });
}

async function readSecretWithBiometrics(): Promise<string | null> {
    const { authenticate, isAccessGranted } = useBiometric();

    if (!isAccessGranted) return null;

    const ok = await authenticate('Подтвердите личность для доступа к данным');
    if (!ok) return null;

    // После успешной аутентификации токен возвращается в callback authenticate
    return new Promise(resolve => {
        WebApp.BiometricManager.authenticate(
            { reason: 'Подтвердите личность' },
            (success, token) => resolve(success ? atob(token ?? '') : null)
        );
    });
}
```

---

## QR Code Scanner

Встроенный сканер QR-кодов через камеру устройства.

```typescript
// src/hooks/useQRScanner.ts
import WebApp from '@twa-dev/sdk';
import { useState, useCallback } from 'react';

export function useQRScanner() {
    const [scanning, setScanning] = useState(false);

    const scan = useCallback((hint?: string): Promise<string | null> => {
        return new Promise(resolve => {
            setScanning(true);

            WebApp.showScanQrPopup(
                { text: hint ?? 'Наведите камеру на QR-код' },
                (data) => {
                    // Если вернуть true — закрыть сканер после первого результата
                    // Если false — продолжить сканирование
                    setScanning(false);
                    resolve(data);
                    return true;
                }
            );
        });
    }, []);

    const close = useCallback(() => {
        WebApp.closeScanQrPopup();
        setScanning(false);
    }, []);

    return { scan, close, scanning };
}
```

### Сканирование TON-адреса

```typescript
// Сканировать QR с TON-адресом или TON deeplink
function AddressScanner({ onAddress }: { onAddress: (addr: string) => void }) {
    const { scan } = useQRScanner();

    const handleScan = async () => {
        const raw = await scan('Сканируйте QR-код с TON-адресом или ссылкой');
        if (!raw) return;

        // TON deeplink: ton://transfer/EQ...?amount=...
        const tonLinkMatch = raw.match(/ton:\/\/transfer\/([A-Za-z0-9_-]{48})/);
        if (tonLinkMatch) {
            onAddress(tonLinkMatch[1]);
            return;
        }

        // Прямой адрес
        if (/^[EUk][Qf][A-Za-z0-9_-]{46}$/.test(raw)) {
            onAddress(raw);
            return;
        }

        WebApp.showAlert('QR-код не содержит TON-адрес');
    };

    return (
        <button onClick={handleScan} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Сканировать адрес</span>
        </button>
    );
}
```

---

## Invoice / Payment Flow

Оплата через механизм Telegram Stars или внешние платёжные провайдеры. Поток: бот отправляет инвойс → пользователь оплачивает → TMA получает событие.

### Шаг 1: Бот отправляет инвойс

```javascript
// bot.js (Node.js, node-telegram-bot-api)
bot.on('message', async (msg) => {
    if (msg.text === '/buy') {
        await bot.sendInvoice(
            msg.chat.id,
            'Премиум подписка',           // title
            'Доступ ко всем функциям на 30 дней', // description
            'sub_30d',                     // payload (ваш ID)
            '',                            // provider_token ('XTR' для Stars)
            'XTR',                         // currency (XTR = Telegram Stars)
            [{ label: '1 месяц', amount: 500 }] // prices (500 Stars)
        );
    }
});

// Подтверждение pre-checkout
bot.on('pre_checkout_query', async (query) => {
    await bot.answerPreCheckoutQuery(query.id, true);
});

// Успешная оплата
bot.on('successful_payment', async (msg) => {
    const { invoice_payload } = msg.successful_payment;
    // Активировать подписку для msg.from.id
    await activateSubscription(msg.from.id, invoice_payload);
    await bot.sendMessage(msg.chat.id, '✅ Подписка активирована!');
});
```

### Шаг 2: Обработка в TMA

```typescript
// src/hooks/useInvoice.ts
import WebApp from '@twa-dev/sdk';
import { useEffect, useState } from 'react';

type InvoiceStatus = 'paid' | 'cancelled' | 'failed' | 'pending';

export function useInvoice() {
    const [lastStatus, setLastStatus] = useState<InvoiceStatus | null>(null);

    useEffect(() => {
        const handler = ({ url, status }: { url: string; status: InvoiceStatus }) => {
            setLastStatus(status);
            if (status === 'paid') {
                // Уведомить пользователя
                WebApp.showAlert('Оплата прошла успешно!');
                // Обновить состояние в приложении
            }
        };

        WebApp.onEvent('invoiceClosed', handler);
        return () => WebApp.offEvent('invoiceClosed', handler);
    }, []);

    const openInvoice = (invoiceUrl: string): Promise<InvoiceStatus> => {
        return new Promise(resolve => {
            const handler = ({ status }: { url: string; status: InvoiceStatus }) => {
                WebApp.offEvent('invoiceClosed', handler);
                resolve(status);
            };

            WebApp.onEvent('invoiceClosed', handler);
            WebApp.openInvoice(invoiceUrl, handler);
        });
    };

    return { openInvoice, lastStatus };
}

// Использование с ботом — получить URL инвойса с сервера
async function handlePurchase() {
    const { openInvoice } = useInvoice();

    // Запросить у бэкенда URL инвойса (бот создаёт через createInvoiceLink)
    const { invoiceUrl } = await fetch('/api/create-invoice', {
        method: 'POST',
        body: JSON.stringify({ productId: 'sub_30d', userId: WebApp.initDataUnsafe.user?.id }),
    }).then(r => r.json());

    const status = await openInvoice(invoiceUrl);
    if (status === 'paid') {
        // Обновить UI — показать премиум-контент
    }
}
```

---

## Story Sharing (Bot API 7.8+)

Позволяет пользователю поделиться историей (Story) в Telegram с изображением от вашего сервиса.

```typescript
// src/hooks/useStoryShare.ts
import WebApp from '@twa-dev/sdk';

interface ShareStoryOptions {
    mediaUrl: string;           // URL изображения (HTTPS, JPEG/PNG)
    widgetLinkUrl?: string;     // Ссылка на виджет в стори (ваш TMA)
    widgetLinkName?: string;    // Текст кнопки виджета
}

export function useStoryShare() {
    const isSupported = WebApp.isVersionAtLeast('7.8');

    const share = ({ mediaUrl, widgetLinkUrl, widgetLinkName }: ShareStoryOptions) => {
        if (!isSupported) {
            WebApp.showAlert('Sharing stories requires a newer Telegram version');
            return;
        }

        WebApp.shareToStory(mediaUrl, {
            widget_link: widgetLinkUrl ? {
                url: widgetLinkUrl,
                name: widgetLinkName ?? 'Open App',
            } : undefined,
        });
    };

    return { share, isSupported };
}

// Пример: поделиться результатом игры
function ShareResult({ score }: { score: number }) {
    const { share, isSupported } = useStoryShare();

    const handleShare = async () => {
        // Сгенерировать изображение с результатом (на сервере или через Canvas)
        const imageUrl = `https://your-app.com/api/og-image?score=${score}&user=${WebApp.initDataUnsafe.user?.first_name}`;

        share({
            mediaUrl: imageUrl,
            widgetLinkUrl: 'https://t.me/your_bot/app',
            widgetLinkName: 'Играть',
        });
    };

    if (!isSupported) return null;

    return (
        <button onClick={handleShare}>
            Поделиться результатом
        </button>
    );
}
```

---

## Requesting User Contact

Запрос номера телефона и имени пользователя (с его согласия).

```typescript
// src/hooks/useRequestContact.ts
import WebApp from '@twa-dev/sdk';

interface TelegramContact {
    phoneNumber: string;
    firstName: string;
    lastName?: string;
    userId: number;
}

export function useRequestContact() {
    const isSupported = WebApp.isVersionAtLeast('7.0');

    const request = (): Promise<TelegramContact | null> => {
        return new Promise(resolve => {
            if (!isSupported) { resolve(null); return; }

            WebApp.requestContact(result => {
                if (result === true) {
                    // Контакт предоставлен — доступен в WebApp.initDataUnsafe
                    const contact = (WebApp as any).requestedContact;
                    resolve({
                        phoneNumber: contact.phone_number,
                        firstName: contact.first_name,
                        lastName: contact.last_name,
                        userId: contact.user_id,
                    });
                } else {
                    resolve(null); // Пользователь отказал
                }
            });
        });
    };

    return { request, isSupported };
}

// Использование в форме регистрации
function RegistrationForm() {
    const { request, isSupported } = useRequestContact();
    const [phone, setPhone] = useState('');

    const autofillPhone = async () => {
        const contact = await request();
        if (contact) setPhone(contact.phoneNumber);
        else WebApp.showAlert('Заполните номер вручную');
    };

    return (
        <div>
            <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+7..." />
            {isSupported && (
                <button onClick={autofillPhone}>Использовать мой номер Telegram</button>
            )}
        </div>
    );
}
```

---

## Requesting Write Access

Запрос разрешения боту отправлять сообщения пользователю (вне контекста TMA).

```typescript
// src/hooks/useWriteAccess.ts
import WebApp from '@twa-dev/sdk';

export function useWriteAccess() {
    const request = (): Promise<boolean> => {
        return new Promise(resolve => {
            WebApp.requestWriteAccess(result => {
                resolve(result === true);
            });
        });
    };

    return { request };
}

// Сценарий: подписка на уведомления
function NotificationSetup() {
    const { request } = useWriteAccess();

    const enableNotifications = async () => {
        const granted = await request();
        if (granted) {
            // Сохранить на сервере что пользователь разрешил
            await fetch('/api/notifications/enable', {
                method: 'POST',
                body: JSON.stringify({ userId: WebApp.initDataUnsafe.user?.id }),
            });
            WebApp.showAlert('Уведомления включены!');
        } else {
            WebApp.showAlert('Без разрешения мы не сможем присылать уведомления');
        }
    };

    return (
        <button onClick={enableNotifications}>
            Включить уведомления от бота
        </button>
    );
}
```

---

## Fullscreen Mode (Bot API 8.0+)

Режим полного экрана — убирает статус-бар Telegram, дающий больше пространства для контента. Идеально для игр и медиа.

```typescript
// src/hooks/useFullscreen.ts
import WebApp from '@twa-dev/sdk';
import { useState, useEffect } from 'react';

export function useFullscreen() {
    const isSupported = WebApp.isVersionAtLeast('8.0');
    const [isFullscreen, setIsFullscreen] = useState(false);

    useEffect(() => {
        const onChanged = () => setIsFullscreen(WebApp.isFullscreen ?? false);
        WebApp.onEvent('fullscreenChanged', onChanged);
        WebApp.onEvent('fullscreenFailed', (error: any) => {
            console.warn('Fullscreen failed:', error.error);
        });
        return () => {
            WebApp.offEvent('fullscreenChanged', onChanged);
        };
    }, []);

    const enter = () => {
        if (isSupported) WebApp.requestFullscreen();
    };

    const exit = () => {
        if (isSupported) WebApp.exitFullscreen();
    };

    return { isFullscreen, enter, exit, isSupported };
}

// Пример для игры
function GameScreen() {
    const { enter, exit, isFullscreen } = useFullscreen();

    useEffect(() => {
        enter(); // Автоматически войти в полный экран при запуске игры
        return () => exit(); // Выйти при размонтировании
    }, []);

    return (
        <div style={{
            position: 'fixed', inset: 0,
            paddingTop: isFullscreen ? 'env(safe-area-inset-top)' : 0,
        }}>
            {/* Игровой контент */}
        </div>
    );
}
```

---

## Accelerometer & Gyroscope (Bot API 8.0+)

Данные с акселерометра и гироскопа устройства. Используется для игр с наклоном устройства.

```typescript
// src/hooks/useDeviceMotion.ts
import WebApp from '@twa-dev/sdk';
import { useState, useEffect, useCallback } from 'react';

interface AccelerometerData { x: number; y: number; z: number; }
interface GyroscopeData { x: number; y: number; z: number; }
interface OrientationData { absolute: boolean; alpha: number | null; beta: number | null; gamma: number | null; }

export function useAccelerometer(refreshRate: number = 100) {
    const [data, setData] = useState<AccelerometerData>({ x: 0, y: 0, z: 0 });
    const isSupported = WebApp.isVersionAtLeast('8.0');

    useEffect(() => {
        if (!isSupported) return;

        WebApp.Accelerometer.start({ refresh_rate: refreshRate });

        const handler = () => {
            setData({
                x: WebApp.Accelerometer.x ?? 0,
                y: WebApp.Accelerometer.y ?? 0,
                z: WebApp.Accelerometer.z ?? 0,
            });
        };

        WebApp.onEvent('accelerometerChanged', handler);

        return () => {
            WebApp.offEvent('accelerometerChanged', handler);
            WebApp.Accelerometer.stop();
        };
    }, [refreshRate, isSupported]);

    return { data, isSupported };
}

export function useGyroscope(refreshRate: number = 100) {
    const [data, setData] = useState<GyroscopeData>({ x: 0, y: 0, z: 0 });
    const isSupported = WebApp.isVersionAtLeast('8.0');

    useEffect(() => {
        if (!isSupported) return;

        WebApp.Gyroscope.start({ refresh_rate: refreshRate });

        const handler = () => {
            setData({
                x: WebApp.Gyroscope.x ?? 0,
                y: WebApp.Gyroscope.y ?? 0,
                z: WebApp.Gyroscope.z ?? 0,
            });
        };

        WebApp.onEvent('gyroscopeChanged', handler);

        return () => {
            WebApp.offEvent('gyroscopeChanged', handler);
            WebApp.Gyroscope.stop();
        };
    }, [refreshRate, isSupported]);

    return { data, isSupported };
}

export function useDeviceOrientation() {
    const [data, setData] = useState<OrientationData>({ absolute: false, alpha: null, beta: null, gamma: null });
    const isSupported = WebApp.isVersionAtLeast('8.0');

    useEffect(() => {
        if (!isSupported) return;

        (WebApp as any).DeviceOrientation?.start({ refresh_rate: 100, need_absolute: true });

        const handler = () => {
            const dev = (WebApp as any).DeviceOrientation;
            setData({ absolute: dev.absolute, alpha: dev.alpha, beta: dev.beta, gamma: dev.gamma });
        };

        WebApp.onEvent('deviceOrientationChanged' as any, handler);

        return () => {
            WebApp.offEvent('deviceOrientationChanged' as any, handler);
            (WebApp as any).DeviceOrientation?.stop();
        };
    }, [isSupported]);

    return { data, isSupported };
}
```

### Пример: управление игровым объектом наклоном

```typescript
// Простой мяч управляемый наклоном устройства
function TiltGame() {
    const { data: accel, isSupported } = useAccelerometer(50); // 50ms = 20fps
    const [ballPos, setBallPos] = useState({ x: 150, y: 150 });

    useEffect(() => {
        if (!isSupported) return;

        setBallPos(prev => ({
            x: Math.max(20, Math.min(280, prev.x + accel.x * 3)),
            y: Math.max(20, Math.min(480, prev.y - accel.y * 3)),
        }));
    }, [accel]);

    if (!isSupported) return <div>Акселерометр не поддерживается</div>;

    return (
        <div style={{ position: 'relative', width: 300, height: 500, background: '#1a1a2e', borderRadius: 16 }}>
            <div style={{
                position: 'absolute',
                left: ballPos.x - 20, top: ballPos.y - 20,
                width: 40, height: 40, borderRadius: '50%',
                background: '#e94560', transition: 'left 50ms, top 50ms',
            }} />
        </div>
    );
}
```

---

## Советы по совместимости версий

Всегда проверяйте версию Bot API перед использованием новых возможностей:

```typescript
// src/utils/featureDetection.ts
import WebApp from '@twa-dev/sdk';

export const features = {
    cloudStorage: WebApp.isVersionAtLeast('6.9'),
    biometric: WebApp.isVersionAtLeast('7.2'),
    qrScanner: WebApp.isVersionAtLeast('6.4'),
    storySharing: WebApp.isVersionAtLeast('7.8'),
    requestContact: WebApp.isVersionAtLeast('7.0'),
    writeAccess: WebApp.isVersionAtLeast('5.1'),
    fullscreen: WebApp.isVersionAtLeast('8.0'),
    accelerometer: WebApp.isVersionAtLeast('8.0'),
    gyroscope: WebApp.isVersionAtLeast('8.0'),
    homeScreenShortcut: WebApp.isVersionAtLeast('8.0'),
} as const;

// Компонент-обёртка для graceful degradation
function FeatureGate({ feature, fallback, children }: {
    feature: keyof typeof features;
    fallback?: React.ReactNode;
    children: React.ReactNode;
}) {
    if (!features[feature]) return <>{fallback ?? null}</>;
    return <>{children}</>;
}

// Использование:
// <FeatureGate feature="biometric" fallback={<PasswordInput />}>
//   <BiometricButton />
// </FeatureGate>
```

---

## Popup и нативные диалоги

```typescript
// Различные типы диалогов Telegram WebApp

// Простое уведомление
WebApp.showAlert('Сообщение пользователю', () => console.log('Закрыт'));

// Подтверждение действия
WebApp.showConfirm('Вы уверены?', (confirmed) => {
    if (confirmed) performAction();
});

// Кастомный попап с кнопками
WebApp.showPopup({
    title: 'Выберите действие',
    message: 'Что хотите сделать?',
    buttons: [
        { id: 'save', type: 'default', text: 'Сохранить' },
        { id: 'discard', type: 'destructive', text: 'Удалить' },
        { type: 'cancel' },
    ],
}, (buttonId) => {
    if (buttonId === 'save') save();
    else if (buttonId === 'discard') discard();
});

// Промис-обёртка для удобства
function showPopup(params: Parameters<typeof WebApp.showPopup>[0]): Promise<string | null> {
    return new Promise(resolve => WebApp.showPopup(params, resolve));
}
```
