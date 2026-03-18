# Полные рабочие процессы разработки TMA

Шесть сквозных рабочих процессов от простого к сложному. Каждый включает постановку цели, предварительные требования, пошаговую инструкцию, примеры кода и инструкции по тестированию и деплою.

---

## Workflow 1 (Beginner): Counter TMA — смарт-контракт счётчика на TON testnet

### Цель
Создать TMA, которое взаимодействует со смарт-контрактом счётчика на TON testnet: отображает текущее значение, позволяет увеличивать его через транзакцию TON Connect.

### Предварительные требования
- Node.js 18+, установлен `npm` или `yarn`
- Telegram аккаунт, создан бот через @BotFather
- Установлен кошелёк Tonkeeper или TonHub (testnet режим)
- Базовые знания React + TypeScript

### Шаг 1: Инициализация проекта

```bash
npm create vite@latest counter-tma -- --template react-ts
cd counter-tma
npm install
npm install @twa-dev/sdk @tonconnect/ui-react @ton/ton @ton/crypto @ton/core
npm install -D @types/node
```

### Шаг 2: Смарт-контракт счётчика (FunC)

Создайте файл `contracts/counter.fc`:

```funC
#include "imports/stdlib.fc";

const op::increase = "op::increase"c;

global int ctx_counter;

() load_data() impure inline {
    var ds = get_data().begin_parse();
    ctx_counter = ds~load_uint(32);
    ds.end_parse();
}

() save_data() impure inline {
    set_data(begin_cell()
        .store_uint(ctx_counter, 32)
        .end_cell());
}

() recv_internal(int my_balance, int msg_value, cell in_msg_full, slice in_msg_body) impure {
    if (in_msg_body.slice_empty?()) { return (); }

    int op = in_msg_body~load_uint(32);

    load_data();

    if (op == op::increase) {
        int increment_by = in_msg_body~load_uint(32);
        ctx_counter += increment_by;
        save_data();
        return ();
    }

    throw(0xffff);
}

int get_counter() method_id {
    load_data();
    return ctx_counter;
}
```

### Шаг 3: Деплой контракта через Blueprint

```bash
npm install -g @ton/blueprint
npx blueprint new counter
# Выберите "An empty contract"
```

Файл `wrappers/Counter.ts`:

```typescript
import { Address, beginCell, Cell, Contract, contractAddress, ContractProvider, Sender, SendMode } from '@ton/core';

export type CounterConfig = { counter: number };

export function counterConfigToCell(config: CounterConfig): Cell {
    return beginCell().storeUint(config.counter, 32).endCell();
}

export class Counter implements Contract {
    constructor(readonly address: Address, readonly init?: { code: Cell; data: Cell }) {}

    static createFromConfig(config: CounterConfig, code: Cell, workchain = 0) {
        const data = counterConfigToCell(config);
        const init = { code, data };
        return new Counter(contractAddress(workchain, init), init);
    }

    async sendIncrease(provider: ContractProvider, via: Sender, opts: { increaseBy: number; value: bigint }) {
        await provider.internal(via, {
            value: opts.value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x37491f2f, 32) // op::increase
                .storeUint(0, 64)           // query_id
                .storeUint(opts.increaseBy, 32)
                .endCell(),
        });
    }

    async getCounter(provider: ContractProvider): Promise<number> {
        const result = await provider.get('get_counter', []);
        return result.stack.readNumber();
    }
}
```

Деплой в testnet:
```bash
npx blueprint run --testnet deployCounter
```

### Шаг 4: Frontend — подключение TON Connect

`src/main.tsx`:
```typescript
import React from 'react';
import ReactDOM from 'react-dom/client';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import App from './App';

const manifestUrl = 'https://your-domain.com/tonconnect-manifest.json';

ReactDOM.createRoot(document.getElementById('root')!).render(
    <TonConnectUIProvider manifestUrl={manifestUrl}>
        <App />
    </TonConnectUIProvider>
);
```

`src/hooks/useCounter.ts`:
```typescript
import { useState, useEffect, useCallback } from 'react';
import { useTonClient } from './useTonClient';
import { Counter } from '../contracts/Counter';
import { Address } from '@ton/core';

const CONTRACT_ADDRESS = 'EQD...'; // адрес задеплоенного контракта

export function useCounter() {
    const client = useTonClient();
    const [value, setValue] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);

    const fetchCounter = useCallback(async () => {
        if (!client) return;
        setLoading(true);
        try {
            const counter = client.open(Counter.createFromAddress(Address.parse(CONTRACT_ADDRESS)));
            const val = await counter.getCounter();
            setValue(val);
        } catch (e) {
            console.error('Failed to fetch counter:', e);
        } finally {
            setLoading(false);
        }
    }, [client]);

    useEffect(() => {
        fetchCounter();
        const interval = setInterval(fetchCounter, 5000);
        return () => clearInterval(interval);
    }, [fetchCounter]);

    return { value, loading, refetch: fetchCounter };
}
```

`src/App.tsx`:
```typescript
import WebApp from '@twa-dev/sdk';
import { TonConnectButton, useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { useCounter } from './hooks/useCounter';
import { toNano } from '@ton/core';

WebApp.ready();
WebApp.expand();

export default function App() {
    const { value, loading, refetch } = useCounter();
    const [tonConnectUI] = useTonConnectUI();
    const wallet = useTonWallet();

    const handleIncrement = async () => {
        if (!wallet) {
            tonConnectUI.openModal();
            return;
        }

        try {
            await tonConnectUI.sendTransaction({
                validUntil: Math.floor(Date.now() / 1000) + 60,
                messages: [{
                    address: 'EQD...', // CONTRACT_ADDRESS
                    amount: toNano('0.05').toString(),
                    payload: buildIncreasePayload(1), // base64 encoded cell
                }],
            });
            // Подождать подтверждения и обновить
            setTimeout(refetch, 5000);
            WebApp.showAlert('Транзакция отправлена! Обновление через 5 секунд.');
        } catch (e) {
            WebApp.showAlert('Ошибка транзакции');
        }
    };

    return (
        <div style={{ padding: 16, fontFamily: 'sans-serif' }}>
            <h1>TON Counter</h1>
            <TonConnectButton />

            <div style={{ marginTop: 24, textAlign: 'center' }}>
                {loading ? (
                    <p>Загрузка...</p>
                ) : (
                    <div style={{ fontSize: 64, fontWeight: 'bold' }}>{value ?? '—'}</div>
                )}
                <button onClick={handleIncrement} style={{ marginTop: 16, padding: '12px 32px', fontSize: 18 }}>
                    +1
                </button>
            </div>
        </div>
    );
}
```

### Шаг 5: Деплой и тестирование

```bash
# Сборка
npm run build

# Деплой на GitHub Pages или Vercel
npx vercel --prod

# Обновить URL в @BotFather:
# /newapp → выбрать бота → указать URL деплоя
```

Тестирование: открыть TMA в Telegram, убедиться что счётчик отображается, нажать кнопку, подтвердить транзакцию в кошельке, через 5–10 секунд значение должно обновиться.

---

## Workflow 2 (Beginner): Landing Page TMA — статический лендинг

### Цель
Создать привлекательный статический лендинг TMA с CTA-кнопкой, которая открывает Telegram-ссылку или внешний URL. Блокчейн не используется.

### Шаг 1: Инициализация

```bash
npm create vite@latest landing-tma -- --template react-ts
cd landing-tma
npm install @twa-dev/sdk
```

### Шаг 2: Структура компонента

`src/App.tsx`:
```typescript
import { useEffect, useState } from 'react';
import WebApp from '@twa-dev/sdk';
import './App.css';

WebApp.ready();
WebApp.expand();

const FEATURES = [
    { icon: '⚡', title: 'Быстрый старт', desc: 'Начните за 5 минут' },
    { icon: '🔒', title: 'Безопасность', desc: 'Ваши данные защищены' },
    { icon: '🎯', title: 'Простота', desc: 'Интуитивный интерфейс' },
];

export default function App() {
    const [theme, setTheme] = useState(WebApp.colorScheme);

    useEffect(() => {
        WebApp.onEvent('themeChanged', () => setTheme(WebApp.colorScheme));
        // Настроить цвет header под тему Telegram
        WebApp.setHeaderColor('secondary_bg_color');
        WebApp.setBackgroundColor('secondary_bg_color');

        return () => WebApp.offEvent('themeChanged', () => {});
    }, []);

    const handleCTA = () => {
        // Открыть канал / чат в Telegram
        WebApp.openTelegramLink('https://t.me/your_channel');
    };

    const handleExternalLink = () => {
        WebApp.openLink('https://your-website.com', { try_instant_view: true });
    };

    return (
        <div className={`app ${theme}`}>
            <header className="hero">
                <img src="/logo.png" alt="Logo" className="logo" />
                <h1>Добро пожаловать!</h1>
                <p className="subtitle">Откройте новые возможности с нашим сервисом</p>
                <button className="cta-button" onClick={handleCTA}>
                    Присоединиться
                </button>
            </header>

            <section className="features">
                {FEATURES.map((f) => (
                    <div key={f.title} className="feature-card">
                        <span className="feature-icon">{f.icon}</span>
                        <h3>{f.title}</h3>
                        <p>{f.desc}</p>
                    </div>
                ))}
            </section>

            <footer className="footer">
                <button className="link-button" onClick={handleExternalLink}>
                    Подробнее на сайте
                </button>
            </footer>
        </div>
    );
}
```

`src/App.css`:
```css
.app { min-height: 100vh; background: var(--tg-theme-bg-color); color: var(--tg-theme-text-color); }
.hero { padding: 40px 20px; text-align: center; background: var(--tg-theme-secondary-bg-color); }
.logo { width: 80px; height: 80px; border-radius: 20px; }
h1 { font-size: 28px; margin: 16px 0 8px; }
.subtitle { color: var(--tg-theme-hint-color); margin-bottom: 24px; }
.cta-button { background: var(--tg-theme-button-color); color: var(--tg-theme-button-text-color);
    border: none; border-radius: 12px; padding: 14px 40px; font-size: 16px; cursor: pointer; }
.features { display: grid; grid-template-columns: 1fr; gap: 12px; padding: 20px; }
.feature-card { background: var(--tg-theme-secondary-bg-color); border-radius: 12px; padding: 16px; }
.feature-icon { font-size: 32px; }
.footer { padding: 20px; text-align: center; }
.link-button { background: transparent; color: var(--tg-theme-link-color); border: none; font-size: 15px; cursor: pointer; }
```

### Шаг 3: MainButton для закрытия

```typescript
// В useEffect после WebApp.ready()
WebApp.MainButton.setText('Закрыть');
WebApp.MainButton.show();
WebApp.MainButton.onClick(() => WebApp.close());
```

### Шаг 4: Деплой

```bash
npm run build
# Залить dist/ на любой статический хостинг: Vercel, Netlify, GitHub Pages
# В Vercel: vercel --prod
```

---

## Workflow 3 (Intermediate): Jetton TMA — баланс и переводы токенов

### Цель
TMA показывает баланс Jetton пользователя, позволяет переводить токены другим адресам через TON Connect.

### Шаг 1: Зависимости

```bash
npm install @twa-dev/sdk @tonconnect/ui-react @ton/ton @ton/core
```

### Шаг 2: Получение баланса Jetton

```typescript
// src/hooks/useJettonBalance.ts
import { useEffect, useState } from 'react';
import { Address, JettonMaster, JettonWallet } from '@ton/ton';
import { TonClient } from '@ton/ton';

const JETTON_MASTER = 'EQD...'; // адрес мастер-контракта Jetton
const client = new TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC', apiKey: '...' });

export function useJettonBalance(userAddress: string | null) {
    const [balance, setBalance] = useState<bigint | null>(null);
    const [decimals, setDecimals] = useState(9);
    const [symbol, setSymbol] = useState('TOKEN');

    useEffect(() => {
        if (!userAddress) return;

        async function fetch() {
            const master = client.open(JettonMaster.create(Address.parse(JETTON_MASTER)));

            // Получить метаданные
            const data = await master.getJettonData();
            // data.content содержит cell с метаданными — парсим

            // Получить адрес кошелька пользователя
            const walletAddr = await master.getWalletAddress(Address.parse(userAddress));

            try {
                const wallet = client.open(JettonWallet.create(walletAddr));
                const walletData = await wallet.getWalletData();
                setBalance(walletData.balance);
            } catch {
                setBalance(0n); // кошелёк не инициализирован = баланс 0
            }
        }

        fetch();
    }, [userAddress]);

    return { balance, decimals, symbol };
}
```

### Шаг 3: Перевод Jetton

```typescript
// src/hooks/useJettonTransfer.ts
import { useTonConnectUI } from '@tonconnect/ui-react';
import { Address, beginCell, toNano } from '@ton/core';
import { client } from './client';
import { JettonMaster } from '@ton/ton';

export function useJettonTransfer() {
    const [tonConnectUI] = useTonConnectUI();

    const transfer = async (
        fromAddress: string,
        toAddress: string,
        amount: bigint,
        comment?: string
    ) => {
        const master = client.open(JettonMaster.create(Address.parse(JETTON_MASTER)));
        const senderWalletAddr = await master.getWalletAddress(Address.parse(fromAddress));

        // Тело сообщения для перевода Jetton (TEP-74)
        const forwardPayload = comment
            ? beginCell().storeUint(0, 32).storeStringTail(comment).endCell()
            : beginCell().endCell();

        const body = beginCell()
            .storeUint(0xf8a7ea5, 32)  // op: transfer
            .storeUint(0, 64)           // query_id
            .storeCoins(amount)         // amount
            .storeAddress(Address.parse(toAddress))  // destination
            .storeAddress(Address.parse(fromAddress)) // response_destination (возврат комиссии)
            .storeBit(0)               // no custom payload
            .storeCoins(toNano('0.01')) // forward_ton_amount
            .storeBit(1)               // forward_payload as ref
            .storeRef(forwardPayload)
            .endCell();

        await tonConnectUI.sendTransaction({
            validUntil: Math.floor(Date.now() / 1000) + 300,
            messages: [{
                address: senderWalletAddr.toString(),
                amount: toNano('0.05').toString(), // газ для операции
                payload: body.toBoc().toString('base64'),
            }],
        });
    };

    return { transfer };
}
```

### Шаг 4: UI компонент

```typescript
// src/App.tsx
import WebApp from '@twa-dev/sdk';
import { TonConnectButton, useTonAddress } from '@tonconnect/ui-react';
import { useJettonBalance } from './hooks/useJettonBalance';
import { useJettonTransfer } from './hooks/useJettonTransfer';
import { useState } from 'react';
import { fromNano } from '@ton/core';

WebApp.ready();
WebApp.expand();

export default function App() {
    const userAddress = useTonAddress();
    const { balance, symbol, decimals } = useJettonBalance(userAddress);
    const { transfer } = useJettonTransfer();

    const [toAddr, setToAddr] = useState('');
    const [amount, setAmount] = useState('');
    const [sending, setSending] = useState(false);

    const handleTransfer = async () => {
        if (!userAddress) return WebApp.showAlert('Подключите кошелёк');
        if (!toAddr || !amount) return WebApp.showAlert('Заполните все поля');

        setSending(true);
        try {
            const amountBigInt = BigInt(Math.floor(parseFloat(amount) * 10 ** decimals));
            await transfer(userAddress, toAddr, amountBigInt, 'TMA Transfer');
            WebApp.showAlert('Перевод отправлен!');
            setToAddr('');
            setAmount('');
        } catch (e: any) {
            if (e.message !== 'Rejected by user') {
                WebApp.showAlert('Ошибка: ' + e.message);
            }
        } finally {
            setSending(false);
        }
    };

    return (
        <div style={{ padding: 16 }}>
            <TonConnectButton />

            <div style={{ marginTop: 24, textAlign: 'center' }}>
                <div style={{ fontSize: 14, color: 'var(--tg-theme-hint-color)' }}>Баланс</div>
                <div style={{ fontSize: 40, fontWeight: 'bold' }}>
                    {balance !== null ? (Number(balance) / 10 ** decimals).toFixed(4) : '—'}
                    <span style={{ fontSize: 20, marginLeft: 8 }}>{symbol}</span>
                </div>
            </div>

            <div style={{ marginTop: 32 }}>
                <h3>Перевести</h3>
                <input
                    placeholder="Адрес получателя (EQ...)"
                    value={toAddr}
                    onChange={e => setToAddr(e.target.value)}
                    style={{ width: '100%', padding: 12, marginBottom: 8, borderRadius: 8, border: '1px solid var(--tg-theme-hint-color)', background: 'var(--tg-theme-secondary-bg-color)', color: 'var(--tg-theme-text-color)', boxSizing: 'border-box' }}
                />
                <input
                    type="number"
                    placeholder={`Количество ${symbol}`}
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                    style={{ width: '100%', padding: 12, marginBottom: 16, borderRadius: 8, border: '1px solid var(--tg-theme-hint-color)', background: 'var(--tg-theme-secondary-bg-color)', color: 'var(--tg-theme-text-color)', boxSizing: 'border-box' }}
                />
                <button
                    onClick={handleTransfer}
                    disabled={sending || !userAddress}
                    style={{ width: '100%', padding: 14, background: 'var(--tg-theme-button-color)', color: 'var(--tg-theme-button-text-color)', border: 'none', borderRadius: 12, fontSize: 16, cursor: 'pointer' }}
                >
                    {sending ? 'Отправка...' : 'Перевести'}
                </button>
            </div>
        </div>
    );
}
```

---

## Workflow 4 (Intermediate): NFT Gallery TMA

### Цель
TMA отображает NFT-коллекцию пользователя из TON blockchain. Поддержка TON Connect, отображение метаданных NFT.

### Шаг 1: Получение NFT через TON API

```typescript
// src/hooks/useNFTs.ts
import { useEffect, useState } from 'react';
import { useTonAddress } from '@tonconnect/ui-react';

interface NFTItem {
    address: string;
    name: string;
    description: string;
    image: string;
    collection?: { address: string; name: string };
    sale?: { price: { value: string } };
}

export function useNFTs() {
    const userAddress = useTonAddress();
    const [nfts, setNfts] = useState<NFTItem[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!userAddress) return;

        async function fetchNFTs() {
            setLoading(true);
            try {
                // TON API v2 (tonapi.io) — бесплатный доступ
                const response = await fetch(
                    `https://tonapi.io/v2/accounts/${userAddress}/nfts?limit=100&offset=0&indirect_ownership=false`
                );
                const data = await response.json();

                const items: NFTItem[] = data.nft_items.map((item: any) => ({
                    address: item.address,
                    name: item.metadata?.name ?? 'Unknown NFT',
                    description: item.metadata?.description ?? '',
                    image: item.previews?.[1]?.url ?? item.metadata?.image ?? '',
                    collection: item.collection ? {
                        address: item.collection.address,
                        name: item.collection.name,
                    } : undefined,
                }));

                setNfts(items);
            } catch (e) {
                console.error(e);
            } finally {
                setLoading(false);
            }
        }

        fetchNFTs();
    }, [userAddress]);

    return { nfts, loading };
}
```

### Шаг 2: NFT Grid компонент

```typescript
// src/components/NFTCard.tsx
interface Props { nft: NFTItem; onClick: () => void; }

export function NFTCard({ nft, onClick }: Props) {
    return (
        <div onClick={onClick} style={{
            borderRadius: 12, overflow: 'hidden', cursor: 'pointer',
            background: 'var(--tg-theme-secondary-bg-color)',
            transition: 'transform 0.1s',
        }}>
            <img
                src={nft.image}
                alt={nft.name}
                loading="lazy"
                style={{ width: '100%', aspectRatio: '1', objectFit: 'cover' }}
                onError={e => { (e.target as HTMLImageElement).src = '/placeholder.png'; }}
            />
            <div style={{ padding: '8px 12px' }}>
                <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nft.name}</div>
                {nft.collection && (
                    <div style={{ fontSize: 11, color: 'var(--tg-theme-hint-color)', marginTop: 2 }}>{nft.collection.name}</div>
                )}
            </div>
        </div>
    );
}
```

### Шаг 3: Детальный просмотр NFT

```typescript
// src/components/NFTDetail.tsx
export function NFTDetail({ nft, onClose }: { nft: NFTItem; onClose: () => void }) {
    useEffect(() => {
        WebApp.BackButton.show();
        WebApp.BackButton.onClick(onClose);
        return () => { WebApp.BackButton.hide(); WebApp.BackButton.offClick(onClose); };
    }, [onClose]);

    const handleViewOnGetgems = () => {
        WebApp.openLink(`https://getgems.io/nft/${nft.address}`);
    };

    return (
        <div style={{ padding: 0 }}>
            <img src={nft.image} alt={nft.name} style={{ width: '100%', maxHeight: 360, objectFit: 'cover' }} />
            <div style={{ padding: 16 }}>
                <h2 style={{ margin: '0 0 8px' }}>{nft.name}</h2>
                {nft.collection && <p style={{ color: 'var(--tg-theme-hint-color)', margin: '0 0 12px' }}>Коллекция: {nft.collection.name}</p>}
                {nft.description && <p style={{ margin: '0 0 16px', lineHeight: 1.5 }}>{nft.description}</p>}
                <button onClick={handleViewOnGetgems} style={{ width: '100%', padding: 14, background: 'var(--tg-theme-button-color)', color: 'var(--tg-theme-button-text-color)', border: 'none', borderRadius: 12, fontSize: 16, cursor: 'pointer' }}>
                    Просмотр на Getgems
                </button>
            </div>
        </div>
    );
}
```

---

## Workflow 5 (Advanced): E-commerce TMA с TON Payments

### Цель
Полноценный магазин: каталог товаров, корзина, оформление заказа с оплатой в TON. Данные товаров из REST API, оплата через TON Connect.

### Архитектура
- Frontend: React TMA (Vite)
- Backend: Node.js/Express (или любой) для хранения заказов и проверки транзакций
- TON Connect для оплаты
- Webhook от TON для подтверждения

### Шаг 1: Типы данных

```typescript
// src/types/shop.ts
export interface Product {
    id: string;
    name: string;
    description: string;
    price: number;    // в нано-TON
    priceDisplay: string; // "1.5 TON"
    image: string;
    category: string;
    inStock: boolean;
}

export interface CartItem { product: Product; quantity: number; }

export interface Order {
    id: string;
    items: CartItem[];
    totalTon: bigint;
    buyerAddress: string;
    status: 'pending' | 'paid' | 'delivered';
    txHash?: string;
}
```

### Шаг 2: Состояние корзины

```typescript
// src/store/cartStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CartItem, Product } from '../types/shop';

interface CartStore {
    items: CartItem[];
    addItem: (product: Product) => void;
    removeItem: (productId: string) => void;
    updateQuantity: (productId: string, quantity: number) => void;
    clear: () => void;
    total: () => bigint;
}

export const useCartStore = create<CartStore>()(
    persist(
        (set, get) => ({
            items: [],
            addItem: (product) => set(state => {
                const existing = state.items.find(i => i.product.id === product.id);
                if (existing) {
                    return { items: state.items.map(i => i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i) };
                }
                return { items: [...state.items, { product, quantity: 1 }] };
            }),
            removeItem: (id) => set(state => ({ items: state.items.filter(i => i.product.id !== id) })),
            updateQuantity: (id, qty) => set(state => ({
                items: qty === 0 ? state.items.filter(i => i.product.id !== id) :
                    state.items.map(i => i.product.id === id ? { ...i, quantity: qty } : i),
            })),
            clear: () => set({ items: [] }),
            total: () => get().items.reduce((sum, item) => sum + BigInt(item.product.price) * BigInt(item.quantity), 0n),
        }),
        { name: 'cart-storage' }
    )
);
```

### Шаг 3: Checkout с TON оплатой

```typescript
// src/components/Checkout.tsx
import { useTonConnectUI, useTonAddress } from '@tonconnect/ui-react';
import { useCartStore } from '../store/cartStore';
import WebApp from '@twa-dev/sdk';
import { beginCell } from '@ton/core';

const MERCHANT_ADDRESS = 'EQD...'; // адрес магазина для приёма платежей

export function Checkout() {
    const [tonConnectUI] = useTonConnectUI();
    const buyerAddress = useTonAddress();
    const { items, total, clear } = useCartStore();
    const [ordering, setOrdering] = useState(false);

    const handlePayment = async () => {
        if (!buyerAddress) return tonConnectUI.openModal();

        setOrdering(true);
        try {
            // 1. Создать заказ на бэкенде
            const orderRes = await fetch('/api/orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    items: items.map(i => ({ id: i.product.id, qty: i.quantity })),
                    buyerAddress,
                    initData: WebApp.initData, // для верификации пользователя
                }),
            });
            const { orderId } = await orderRes.json();

            // 2. Payload с orderId для идентификации платежа
            const payload = beginCell()
                .storeUint(0, 32)
                .storeStringTail(`order:${orderId}`)
                .endCell()
                .toBoc()
                .toString('base64');

            // 3. Отправить транзакцию
            const result = await tonConnectUI.sendTransaction({
                validUntil: Math.floor(Date.now() / 1000) + 600,
                messages: [{
                    address: MERCHANT_ADDRESS,
                    amount: total().toString(),
                    payload,
                }],
            });

            // 4. Уведомить бэкенд о tx hash
            await fetch(`/api/orders/${orderId}/payment`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ boc: result.boc }),
            });

            clear();
            WebApp.showAlert(`Заказ #${orderId} оформлен! Ожидайте подтверждения.`);
        } catch (e: any) {
            if (e.message !== 'Rejected by user') {
                WebApp.showAlert('Ошибка оформления заказа');
            }
        } finally {
            setOrdering(false);
        }
    };

    return (
        <div style={{ padding: 16 }}>
            <h2>Корзина ({items.length} товар)</h2>
            {items.map(item => (
                <div key={item.product.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid var(--tg-theme-hint-color)' }}>
                    <span>{item.product.name} × {item.quantity}</span>
                    <span>{(Number(BigInt(item.product.price) * BigInt(item.quantity)) / 1e9).toFixed(2)} TON</span>
                </div>
            ))}
            <div style={{ marginTop: 16, fontWeight: 'bold', fontSize: 18 }}>
                Итого: {(Number(total()) / 1e9).toFixed(2)} TON
            </div>
            <button onClick={handlePayment} disabled={ordering || items.length === 0} style={{ width: '100%', marginTop: 20, padding: 14, background: 'var(--tg-theme-button-color)', color: 'var(--tg-theme-button-text-color)', border: 'none', borderRadius: 12, fontSize: 16, cursor: 'pointer' }}>
                {ordering ? 'Обработка...' : `Оплатить ${(Number(total()) / 1e9).toFixed(2)} TON`}
            </button>
        </div>
    );
}
```

### Шаг 4: Backend верификация платежа

```javascript
// server/routes/orders.js (Node.js/Express)
const TonWeb = require('tonweb');
const { validateInitData } = require('../utils/telegram');

// Проверить транзакцию в сети TON
async function verifyTonPayment(expectedAmount, merchantAddress, orderId, boc) {
    const tonweb = new TonWeb(new TonWeb.HttpProvider('https://toncenter.com/api/v2/jsonRPC'));
    // Декодировать BOC, получить tx hash, проверить через API
    const cell = TonWeb.boc.Cell.fromBoc(Buffer.from(boc, 'base64'))[0];
    const txHash = Buffer.from(await cell.hash()).toString('hex');

    // Подождать подтверждения (poll)
    for (let i = 0; i < 10; i++) {
        const txs = await tonweb.getTransactions(merchantAddress, 10);
        const tx = txs.find(t => t.transaction_id.hash === txHash);
        if (tx && tx.in_msg.value >= expectedAmount) {
            return true;
        }
        await new Promise(r => setTimeout(r, 3000));
    }
    return false;
}

router.post('/orders/:id/payment', async (req, res) => {
    const order = await Order.findById(req.params.id);
    const verified = await verifyTonPayment(order.totalAmount, MERCHANT_ADDRESS, order.id, req.body.boc);

    if (verified) {
        order.status = 'paid';
        await order.save();
        // Отправить уведомление через бота
        await bot.sendMessage(order.telegramUserId, `✅ Заказ #${order.id} оплачен!`);
    }

    res.json({ verified });
});
```

---

## Workflow 6 (Advanced): DeFi Dashboard TMA

### Цель
Отображение DeFi-позиций пользователя: стейкинг TON, LP-токены на DEX, доходность. Возможность внести/вывести средства.

### Шаг 1: Получение DeFi позиций через DeDust API

```typescript
// src/hooks/useDefiPositions.ts
import { useEffect, useState } from 'react';
import { useTonAddress } from '@tonconnect/ui-react';

interface StakingPosition {
    protocol: string;
    asset: string;
    staked: string;
    apy: number;
    rewards: string;
}

interface LPPosition {
    protocol: string;
    pool: string;
    token0: string;
    token1: string;
    value: string;
    share: number;
}

export function useDefiPositions() {
    const address = useTonAddress();
    const [staking, setStaking] = useState<StakingPosition[]>([]);
    const [lpPositions, setLpPositions] = useState<LPPosition[]>([]);

    useEffect(() => {
        if (!address) return;

        // Получить данные из нескольких протоколов параллельно
        Promise.all([
            fetchTonWhalesStaking(address),
            fetchDedustLPs(address),
            fetchStonFiLPs(address),
        ]).then(([stakingData, dedustLPs, stonFiLPs]) => {
            setStaking(stakingData);
            setLpPositions([...dedustLPs, ...stonFiLPs]);
        });
    }, [address]);

    return { staking, lpPositions };
}

async function fetchTonWhalesStaking(address: string): Promise<StakingPosition[]> {
    const res = await fetch(`https://tonapi.io/v2/staking/nominal/${address}`);
    const data = await res.json();
    return data.pools?.map((pool: any) => ({
        protocol: pool.pool_name,
        asset: 'TON',
        staked: (pool.amount / 1e9).toFixed(2),
        apy: pool.apy,
        rewards: (pool.pending_deposit / 1e9).toFixed(4),
    })) ?? [];
}
```

### Шаг 2: Dashboard UI с вкладками

```typescript
// src/App.tsx — основная структура DeFi Dashboard
import { useState } from 'react';
import { TonConnectButton, useTonAddress } from '@tonconnect/ui-react';
import { useDefiPositions } from './hooks/useDefiPositions';
import WebApp from '@twa-dev/sdk';

WebApp.ready();
WebApp.expand();

type Tab = 'overview' | 'staking' | 'liquidity';

export default function DeFiDashboard() {
    const [activeTab, setActiveTab] = useState<Tab>('overview');
    const address = useTonAddress();
    const { staking, lpPositions } = useDefiPositions();

    const totalValueUSD = /* рассчитать из позиций */ 0;

    return (
        <div>
            <div style={{ padding: '16px 16px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>DeFi Portfolio</h2>
                <TonConnectButton />
            </div>

            {address && (
                <div style={{ margin: 16, padding: 20, background: 'var(--tg-theme-secondary-bg-color)', borderRadius: 16, textAlign: 'center' }}>
                    <div style={{ fontSize: 12, color: 'var(--tg-theme-hint-color)' }}>Общая стоимость</div>
                    <div style={{ fontSize: 36, fontWeight: 'bold' }}>${totalValueUSD.toFixed(2)}</div>
                </div>
            )}

            <div style={{ display: 'flex', borderBottom: '1px solid var(--tg-theme-hint-color)', margin: '0 16px' }}>
                {(['overview', 'staking', 'liquidity'] as Tab[]).map(tab => (
                    <button key={tab} onClick={() => setActiveTab(tab)} style={{
                        flex: 1, padding: '12px 0', background: 'transparent', border: 'none',
                        borderBottom: activeTab === tab ? '2px solid var(--tg-theme-button-color)' : '2px solid transparent',
                        color: activeTab === tab ? 'var(--tg-theme-button-color)' : 'var(--tg-theme-hint-color)',
                        cursor: 'pointer', fontSize: 14, fontWeight: activeTab === tab ? 600 : 400,
                    }}>
                        {tab === 'overview' ? 'Обзор' : tab === 'staking' ? 'Стейкинг' : 'Ликвидность'}
                    </button>
                ))}
            </div>

            <div style={{ padding: 16 }}>
                {activeTab === 'staking' && staking.map((pos, i) => (
                    <div key={i} style={{ padding: 16, background: 'var(--tg-theme-secondary-bg-color)', borderRadius: 12, marginBottom: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ fontWeight: 600 }}>{pos.protocol}</span>
                            <span style={{ color: '#4CAF50' }}>{pos.apy}% APY</span>
                        </div>
                        <div style={{ marginTop: 8, fontSize: 24, fontWeight: 'bold' }}>{pos.staked} {pos.asset}</div>
                        <div style={{ fontSize: 12, color: 'var(--tg-theme-hint-color)' }}>Доходность: {pos.rewards} {pos.asset}</div>
                    </div>
                ))}

                {activeTab === 'liquidity' && lpPositions.map((pos, i) => (
                    <div key={i} style={{ padding: 16, background: 'var(--tg-theme-secondary-bg-color)', borderRadius: 12, marginBottom: 12 }}>
                        <div style={{ fontWeight: 600 }}>{pos.protocol}: {pos.token0}/{pos.token1}</div>
                        <div style={{ marginTop: 8, fontSize: 20, fontWeight: 'bold' }}>≈ ${pos.value}</div>
                        <div style={{ fontSize: 12, color: 'var(--tg-theme-hint-color)' }}>Доля в пуле: {(pos.share * 100).toFixed(4)}%</div>
                    </div>
                ))}
            </div>
        </div>
    );
}
```

### Шаг 3: Операция стейкинга через TON Connect

```typescript
// src/hooks/useStaking.ts
import { useTonConnectUI } from '@tonconnect/ui-react';
import { beginCell, toNano } from '@ton/core';

// Адреса пулов TON Whales / Bemo
const STAKING_POOLS = {
    tonwhales: 'Ef8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAU',
    bemo: 'EQDNhy-nxYFgisHWPbh7JcBrAB7xEETDq_lE5B8hVi9sTJTN',
};

export function useStaking() {
    const [tonConnectUI] = useTonConnectUI();

    const stake = async (pool: keyof typeof STAKING_POOLS, amountTon: number) => {
        const body = beginCell()
            .storeUint(0x47d54391, 32) // op: stake
            .storeUint(0, 64)           // query_id
            .endCell();

        await tonConnectUI.sendTransaction({
            validUntil: Math.floor(Date.now() / 1000) + 300,
            messages: [{
                address: STAKING_POOLS[pool],
                amount: toNano(amountTon + 1).toString(), // +1 TON на газ
                payload: body.toBoc().toString('base64'),
            }],
        });
    };

    return { stake };
}
```

---

## Общие советы по деплою

```bash
# Vercel (рекомендуется)
npm i -g vercel
vercel --prod

# GitHub Pages
npm run build
npx gh-pages -d dist

# Самостоятельный хостинг (nginx)
# Скопировать dist/ на сервер, настроить SSL (обязательно для TMA)
```

**Требования для TMA:**
- HTTPS обязателен (Telegram не откроет HTTP)
- `tonconnect-manifest.json` должен быть доступен по URL
- Сайт должен открываться без CORS ошибок
