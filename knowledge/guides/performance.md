# Оптимизация производительности TMA

Telegram Mini Apps работают внутри WebView с ограниченными ресурсами. Производительность критична для удержания пользователей.

---

## Метрики и цели

Целевые значения для TMA:

| Метрика | Хорошо | Отлично |
|---------|--------|---------|
| FCP (First Contentful Paint) | < 1.8s | < 1.0s |
| LCP (Largest Contentful Paint) | < 2.5s | < 1.5s |
| TTI (Time to Interactive) | < 3.8s | < 2.0s |
| Bundle size (gzip) | < 200KB | < 100KB |
| JS Parse time | < 500ms | < 200ms |

---

## Оптимизация размера бандла

### Анализ бандла

```bash
npm install -D rollup-plugin-visualizer

# vite.config.ts
import { visualizer } from 'rollup-plugin-visualizer';

export default defineConfig({
    plugins: [
        react(),
        visualizer({ open: true, gzipSize: true, filename: 'stats.html' }),
    ],
});

npm run build
# Откроется stats.html с интерактивным treemap бандла
```

### Tree shaking — импортировать только нужное

```typescript
// Плохо — импортирует всю библиотеку (~200KB)
import _ from 'lodash';
const result = _.groupBy(items, 'category');

// Хорошо — только нужная функция (~2KB)
import groupBy from 'lodash/groupBy';

// Для @ton/ton — именованные импорты работают правильно
import { Address, beginCell, toNano } from '@ton/core'; // OK
// НЕ: import TonCore from '@ton/core'; // плохо

// Для date-fns:
import { format, parseISO } from 'date-fns'; // OK
import { ru } from 'date-fns/locale'; // OK
```

### Замена тяжёлых зависимостей

```typescript
// Тяжёлые → лёгкие альтернативы:

// moment.js (67KB) → date-fns (tree-shakeable, ~2KB per function)
// import moment from 'moment' → import { format } from 'date-fns'

// axios (11KB) → ky (4KB) или нативный fetch
// import axios from 'axios' → const data = await fetch(url).then(r => r.json())

// react-icons (все иконки, ~1MB) → только нужные пакеты
// import { FaHome } from 'react-icons/fa' // OK — tree-shaking работает

// qrcode (45KB) → qrcode.react (25KB) или сервер-генерация
```

### Vite оптимизации

```typescript
// vite.config.ts
export default defineConfig({
    build: {
        target: 'es2020',      // современные браузеры, меньше полифилов
        minify: 'terser',      // лучшая минификация чем esbuild
        terserOptions: {
            compress: {
                drop_console: true,   // убрать console.log в проде
                drop_debugger: true,
                pure_funcs: ['console.info', 'console.debug'],
            },
        },
        rollupOptions: {
            output: {
                // Разделить по логическим чанкам
                manualChunks: {
                    'ton': ['@ton/core', '@ton/ton', '@ton/crypto'],
                    'tonconnect': ['@tonconnect/ui-react', '@tonconnect/ui'],
                    'vendor': ['react', 'react-dom'],
                },
            },
        },
        // Не встраивать ассеты больше 4KB в JS
        assetsInlineLimit: 4096,
    },
});
```

---

## Динамические импорты и Code Splitting

Делить код по маршрутам или редко используемым функциям.

### React.lazy + Suspense для маршрутов

```typescript
// src/App.tsx
import React, { Suspense, lazy } from 'react';

// Тяжёлые страницы загружаются только при переходе
const Catalog = lazy(() => import('./pages/Catalog'));
const Cart = lazy(() => import('./pages/Cart'));
const NFTGallery = lazy(() => import('./pages/NFTGallery'));
const DeFiDashboard = lazy(() => import('./pages/DeFiDashboard'));

function LoadingScreen() {
    return (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
            <div className="skeleton-spinner" />
        </div>
    );
}

export default function App() {
    const [page, setPage] = useState<'catalog' | 'cart' | 'nft' | 'defi'>('catalog');

    return (
        <Suspense fallback={<LoadingScreen />}>
            {page === 'catalog' && <Catalog />}
            {page === 'cart' && <Cart />}
            {page === 'nft' && <NFTGallery />}
            {page === 'defi' && <DeFiDashboard />}
        </Suspense>
    );
}
```

### Динамический импорт тяжёлых утилит

```typescript
// Не импортировать @ton/ton до момента использования
async function getBalance(address: string) {
    // Импорт происходит только когда нужен
    const { TonClient, Address } = await import('@ton/ton');
    const client = new TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC' });
    // ...
}

// Eruda только в dev
async function loadDevTools() {
    if (import.meta.env.DEV) {
        const { default: eruda } = await import('eruda');
        eruda.init();
    }
}
```

### Prefetch на hover

```typescript
// Предзагрузить страницу при наведении на кнопку
function NavButton({ page, label }: { page: string; label: string }) {
    const handleMouseEnter = () => {
        // Начать загрузку чанка заранее
        switch (page) {
            case 'nft': import('./pages/NFTGallery'); break;
            case 'defi': import('./pages/DeFiDashboard'); break;
        }
    };

    return <button onMouseEnter={handleMouseEnter}>{label}</button>;
}
```

---

## Оптимизация изображений

### WebP с fallback

```typescript
// src/components/OptimizedImage.tsx
interface Props {
    src: string;       // оригинал (JPEG/PNG)
    webpSrc?: string;  // WebP версия
    alt: string;
    width?: number;
    height?: number;
    lazy?: boolean;
}

export function OptimizedImage({ src, webpSrc, alt, width, height, lazy = true }: Props) {
    return (
        <picture>
            {webpSrc && <source srcSet={webpSrc} type="image/webp" />}
            <img
                src={src}
                alt={alt}
                width={width}
                height={height}
                loading={lazy ? 'lazy' : 'eager'}
                decoding="async"
                style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
            />
        </picture>
    );
}
```

### Адаптивные изображения для NFT

```typescript
// Tonapi.io предоставляет разные размеры превью
function NFTImage({ address, name }: { address: string; name: string }) {
    // Tonapi превью в 3 размерах: 100px, 500px, 1500px
    const base = `https://cache.tonapi.io/imgproxy/`;

    return (
        <img
            // Маленькое для грида, большое для детального просмотра
            src={`${base}nft/${address}?w=200`}
            srcSet={`${base}nft/${address}?w=200 200w, ${base}nft/${address}?w=400 400w`}
            sizes="(max-width: 400px) 150px, 200px"
            alt={name}
            loading="lazy"
            width={200}
            height={200}
        />
    );
}
```

### Skeleton screens вместо spinners

```typescript
// src/components/Skeleton.tsx
export function ProductCardSkeleton() {
    return (
        <div className="skeleton-card">
            <div className="skeleton-image" />
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-subtitle" />
        </div>
    );
}

/* CSS: */
/* .skeleton-image { width: 100%; aspect-ratio: 1; background: var(--tg-theme-hint-color); opacity: 0.15; border-radius: 8px; } */
/* .skeleton-line { height: 14px; background: var(--tg-theme-hint-color); opacity: 0.15; border-radius: 4px; margin-top: 8px; } */
/* .skeleton-title { width: 70%; } */
/* .skeleton-subtitle { width: 40%; } */
/* @keyframes shimmer { 0% { opacity: 0.1; } 50% { opacity: 0.2; } 100% { opacity: 0.1; } } */
/* .skeleton-image, .skeleton-line { animation: shimmer 1.5s ease-in-out infinite; } */
```

---

## Виртуализация длинных списков

Для списков > 50 элементов обязательно использовать виртуализацию.

```bash
npm install @tanstack/react-virtual
```

```typescript
// src/components/VirtualNFTGrid.tsx
import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef } from 'react';

const ITEM_SIZE = 180; // высота карточки + отступ
const COLUMNS = 2;

export function VirtualNFTGrid({ nfts }: { nfts: NFTItem[] }) {
    const parentRef = useRef<HTMLDivElement>(null);

    // Виртуализация строк (не элементов) для грида
    const rowCount = Math.ceil(nfts.length / COLUMNS);
    const virtualizer = useVirtualizer({
        count: rowCount,
        getScrollElement: () => parentRef.current,
        estimateSize: () => ITEM_SIZE,
        overscan: 3, // рендерить 3 строки за экраном
    });

    return (
        <div ref={parentRef} style={{ height: window.innerHeight - 100, overflow: 'auto' }}>
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                {virtualizer.getVirtualItems().map(row => {
                    const startIdx = row.index * COLUMNS;
                    const items = nfts.slice(startIdx, startIdx + COLUMNS);

                    return (
                        <div
                            key={row.key}
                            style={{
                                position: 'absolute',
                                top: row.start,
                                left: 0,
                                right: 0,
                                display: 'grid',
                                gridTemplateColumns: '1fr 1fr',
                                gap: 12,
                                padding: '0 16px',
                                height: ITEM_SIZE,
                            }}
                        >
                            {items.map(nft => <NFTCard key={nft.address} nft={nft} onClick={() => {}} />)}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
```

---

## React оптимизации рендеринга

### memo, useMemo, useCallback

```typescript
// Не рендерить карточку если данные не изменились
const NFTCard = React.memo(function NFTCard({ nft, onClick }: Props) {
    return ( /* ... */ );
}, (prev, next) => prev.nft.address === next.nft.address);

// Дорогие вычисления кэшируются между рендерами
function PortfolioSummary({ positions }: { positions: DefiPosition[] }) {
    const totalUSD = useMemo(() =>
        positions.reduce((sum, p) => sum + parseFloat(p.valueUSD), 0),
        [positions]  // пересчитывать только при изменении positions
    );

    const sortedByValue = useMemo(() =>
        [...positions].sort((a, b) => parseFloat(b.valueUSD) - parseFloat(a.valueUSD)),
        [positions]
    );

    return <div>Total: ${totalUSD.toFixed(2)}</div>;
}

// Стабильный callback для дочерних компонентов
function Parent() {
    const [items, setItems] = useState([]);

    // БЕЗ useCallback — новая функция каждый рендер, дочерний мемоизированный компонент ре-рендерится
    // С useCallback — стабильная ссылка
    const handleAdd = useCallback((item: Item) => {
        setItems(prev => [...prev, item]);
    }, []); // зависимостей нет — функция создаётся один раз

    return <ItemList onAdd={handleAdd} />;
}
```

### Избегать лишних re-renders от контекста

```typescript
// Плохо — любое изменение в контексте ре-рендерит всех потребителей
const AppContext = createContext({ user: null, theme: 'dark', cart: [], notifications: [] });

// Хорошо — разделить контексты по частоте изменений
const UserContext = createContext<User | null>(null);        // меняется редко
const ThemeContext = createContext<'light' | 'dark'>('dark'); // меняется редко
const CartContext = createContext<CartState>({ items: [], total: 0n }); // меняется часто

// Или использовать Zustand вместо Context для часто изменяемого состояния
```

---

## Сетевые оптимизации

### Параллельные запросы

```typescript
// Плохо — последовательно (медленно)
async function loadDashboard(address: string) {
    const balance = await getBalance(address);     // 300ms
    const nfts = await getNFTs(address);           // 400ms
    const staking = await getStaking(address);     // 350ms
    // Итого: ~1050ms
}

// Хорошо — параллельно (быстро)
async function loadDashboard(address: string) {
    const [balance, nfts, staking] = await Promise.all([
        getBalance(address),
        getNFTs(address),
        getStaking(address),
    ]);
    // Итого: ~400ms (максимум из трёх)
}
```

### Кэширование запросов через SWR / React Query

```bash
npm install swr  # или @tanstack/react-query
```

```typescript
// С SWR — автоматический кэш, дедупликация запросов, revalidate при фокусе
import useSWR from 'swr';

const fetcher = (url: string) => fetch(url).then(r => r.json());

function useNFTBalance(address: string | null) {
    const { data, error, isLoading } = useSWR(
        address ? `https://tonapi.io/v2/accounts/${address}/nfts` : null,
        fetcher,
        {
            refreshInterval: 30_000,  // обновлять каждые 30 секунд
            revalidateOnFocus: false, // не обновлять при возврате в приложение
            dedupingInterval: 5_000,  // дедупликация запросов за 5 секунд
        }
    );

    return { nfts: data?.nft_items ?? [], error, isLoading };
}
```

### Preload критических ресурсов

```html
<!-- index.html — предзагружать шрифты и критичные изображения -->
<head>
    <link rel="preconnect" href="https://tonapi.io" />
    <link rel="preconnect" href="https://toncenter.com" />
    <link rel="dns-prefetch" href="https://cdn.tonapi.io" />

    <!-- Предзагрузить tonconnect-manifest (нужен при старте) -->
    <link rel="preload" href="/tonconnect-manifest.json" as="fetch" crossOrigin="anonymous" />

    <!-- Критический CSS встроен или preload -->
    <link rel="preload" href="/src/main.css" as="style" />
</head>
```

---

## Service Worker и кэширование

### Базовая стратегия кэширования с Workbox

```bash
npm install -D vite-plugin-pwa
```

```typescript
// vite.config.ts
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
    plugins: [
        react(),
        VitePWA({
            registerType: 'autoUpdate',
            workbox: {
                runtimeCaching: [
                    {
                        // Кэшировать API ответы с tonapi.io на 5 минут
                        urlPattern: /^https:\/\/tonapi\.io\/v2\//,
                        handler: 'StaleWhileRevalidate',
                        options: {
                            cacheName: 'ton-api-cache',
                            expiration: { maxAgeSeconds: 300, maxEntries: 100 },
                        },
                    },
                    {
                        // NFT изображения кэшировать на 1 час
                        urlPattern: /^https:\/\/cache\.tonapi\.io\/imgproxy\//,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'nft-images',
                            expiration: { maxAgeSeconds: 3600, maxEntries: 500 },
                        },
                    },
                ],
            },
        }),
    ],
});
```

### CloudStorage как кэш для API данных

```typescript
// Кэшировать данные между сессиями (переживает закрытие TMA)
import { cloudStorage } from './cloudStorage';

async function getCachedOrFetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    ttlSeconds: number
): Promise<T> {
    const cached = await cloudStorage.getMany([key, `${key}:ts`]);

    if (cached[key] && cached[`${key}:ts`]) {
        const ageMs = Date.now() - parseInt(cached[`${key}:ts`]);
        if (ageMs < ttlSeconds * 1000) {
            return JSON.parse(cached[key]);
        }
    }

    const fresh = await fetcher();
    // Сохранить в фоне, не блокировать return
    Promise.all([
        cloudStorage.set(key, JSON.stringify(fresh)),
        cloudStorage.set(`${key}:ts`, Date.now().toString()),
    ]).catch(console.error);

    return fresh;
}

// Использование:
const balance = await getCachedOrFetch(
    `balance:${address}`,
    () => fetchBalance(address),
    60  // 60 секунд TTL
);
```

---

## Оптимизация запуска

### Critical CSS

Встроить критические стили прямо в HTML для предотвращения FOUC (Flash of Unstyled Content):

```html
<!-- index.html -->
<style>
    /* Критические стили — только то, что нужно для первого экрана */
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        background: var(--tg-theme-bg-color, #ffffff);
        color: var(--tg-theme-text-color, #000000);
        -webkit-font-smoothing: antialiased;
    }
    #root { min-height: 100vh; }
    /* Skeleton для первоначальной загрузки */
    .initial-skeleton {
        padding: 16px;
        animation: pulse 1.5s ease-in-out infinite;
    }
    @keyframes pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 0.8; } }
</style>
```

### Оптимизация WebApp.ready()

```typescript
// Вызывать WebApp.ready() как можно раньше, до загрузки данных
// main.tsx — самый первый код:
import WebApp from '@twa-dev/sdk';
WebApp.ready(); // <-- Telegram убирает loading spinner

// Только после этого начинать загрузку приложения
ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
```

### Prefetch данных до монтирования компонентов

```typescript
// src/prefetch.ts — запустить запросы до рендера React
import WebApp from '@twa-dev/sdk';

WebApp.ready();
WebApp.expand();

// Запустить загрузку данных немедленно
const userAddress = WebApp.initDataUnsafe.user?.id;
let prefetchedData: Promise<any> | null = null;

if (userAddress) {
    prefetchedData = Promise.all([
        fetch(`/api/user/${userAddress}/profile`).then(r => r.json()),
        fetch(`/api/products?limit=20`).then(r => r.json()),
    ]);
}

export { prefetchedData };

// В компоненте:
// const [profile, products] = await prefetchedData; // данные уже загружаются!
```

---

## Мониторинг производительности в production

### Web Vitals в контексте TMA

```typescript
// src/utils/vitals.ts
import { getCLS, getFID, getFCP, getLCP, getTTFB, type Metric } from 'web-vitals';

function sendToAnalytics(metric: Metric) {
    // Отправить в ваш бэкенд или analytics service
    fetch('/api/vitals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: metric.name,
            value: Math.round(metric.name === 'CLS' ? metric.value * 1000 : metric.value),
            id: metric.id,
            platform: WebApp.platform,
            tg_version: WebApp.version,
        }),
    });
}

export function measureVitals() {
    getCLS(sendToAnalytics);
    getFID(sendToAnalytics);
    getFCP(sendToAnalytics);
    getLCP(sendToAnalytics);
    getTTFB(sendToAnalytics);
}

// main.tsx
import { measureVitals } from './utils/vitals';
measureVitals();
```

### Lighthouse в контексте TMA

Telegram WebApp нельзя напрямую проверить Lighthouse так как требует Telegram авторизации. Используйте альтернативы:

1. **Проверить прямой URL** (без initData) — даст базовые метрики производительности
2. **`lighthouse-ci`** в CI/CD для отслеживания деградации
3. **Chrome DevTools Performance tab** через USB отладку на реальном устройстве

```bash
npm install -D @lhci/cli

# .lighthouserc.json
{
    "ci": {
        "collect": { "url": ["http://localhost:5173/"], "numberOfRuns": 3 },
        "assert": {
            "assertions": {
                "categories:performance": ["warn", { "minScore": 0.8 }],
                "first-contentful-paint": ["error", { "maxNumericValue": 2000 }],
                "largest-contentful-paint": ["error", { "maxNumericValue": 3000 }]
            }
        }
    }
}
```
