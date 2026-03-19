# TON AppKit — унифицированный SDK для dApp на TON

`@ton/appkit` и `@ton/appkit-react` — официальный инструментарий для разработки децентрализованных приложений (dApp) в экосистеме TON. Он предоставляет стандартизированные паттерны для подключения кошельков, получения данных блокчейна, выполнения транзакций и интеграции DEX-свопов.

---

## Что такое TON AppKit

AppKit — это слой абстракции поверх `@tonconnect/ui-react` и других низкоуровневых библиотек TON. Вместо написания однотипного кода для каждой операции (подключение кошелька, запрос баланса, отправка jetton) разработчик использует декларативные хуки и компоненты.

### Ключевые принципы

- **Actions** — стандартизированные операции блокчейна (sendTon, sendJetton, sendNft)
- **Connectors** — управление подключением кошелька
- **Queries** — интеграция с TanStack Query для реактивного получения данных
- **Swap Providers** — подключение DEX-протоколов (Omniston и др.)

### Когда использовать AppKit вместо raw @tonconnect/ui-react

| Сценарий | Рекомендация |
|----------|-------------|
| Простая TMA с одной кнопкой «Подключить кошелёк» | `@tonconnect/ui-react` достаточно |
| dApp с балансами, jetton, NFT, свопами | AppKit |
| Нужна кастомная логика коннектора | AppKit + extend |
| Максимальный контроль над UI | Raw TonConnect |
| Продакшн dApp с несколькими операциями | AppKit |

---

## Установка

```bash
npm install @ton/appkit @ton/appkit-react @tonconnect/ui-react
```

Дополнительно для работы с TanStack Query (уже входит в AppKit, но полезно явно):

```bash
npm install @tanstack/react-query
```

---

## Быстрый старт — структура проекта

```
src/
  main.tsx          # AppKitProvider обёртка
  App.tsx           # корневой компонент
  components/
    WalletSection.tsx
    BalanceSection.tsx
    SendSection.tsx
    SwapSection.tsx
public/
  tonconnect-manifest.json
```

---

## Настройка AppKitProvider

`AppKitProvider` — корневой провайдер, который объединяет TonConnect, TanStack Query и конфигурацию сети.

```typescript
// main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { AppKitProvider } from '@ton/appkit-react';
import { App } from './App';

const manifestUrl = 'https://your-app.com/tonconnect-manifest.json';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppKitProvider
      manifestUrl={manifestUrl}
      network="mainnet"          // 'mainnet' | 'testnet'
      walletsListConfiguration={{
        includeWallets: ['telegram-wallet', 'tonkeeper', 'mytonwallet'],
      }}
    >
      <App />
    </AppKitProvider>
  </React.StrictMode>
);
```

### Параметры AppKitProvider

```typescript
interface AppKitProviderProps {
  manifestUrl: string;              // URL манифеста TonConnect
  network?: 'mainnet' | 'testnet'; // по умолчанию 'mainnet'
  walletsListConfiguration?: {
    includeWallets?: string[];      // показывать только эти кошельки
    excludeWallets?: string[];      // исключить конкретные кошельки
  };
  queryClient?: QueryClient;        // кастомный TanStack Query клиент
  uiPreferences?: {
    theme?: 'SYSTEM' | 'DARK' | 'LIGHT';
    colorsSet?: Record<string, string>;
  };
}
```

### tonconnect-manifest.json

```json
{
  "url": "https://your-app.com",
  "name": "My TON dApp",
  "iconUrl": "https://your-app.com/icon-192.png",
  "termsOfUseUrl": "https://your-app.com/terms",
  "privacyPolicyUrl": "https://your-app.com/privacy"
}
```

---

## Connectors — управление подключением кошелька

### useConnect — основной хук подключения

```typescript
import { useConnect } from '@ton/appkit-react';

function ConnectSection() {
  const {
    connect,           // функция открытия модального окна
    disconnect,        // функция отключения
    isConnected,       // boolean
    isConnecting,      // boolean — идёт процесс подключения
    address,           // string | undefined — адрес кошелька
    wallet,            // полный объект кошелька
  } = useConnect();

  if (isConnected) {
    return (
      <div>
        <p>Кошелёк: {address}</p>
        <button onClick={disconnect}>Отключить</button>
      </div>
    );
  }

  return (
    <button onClick={connect} disabled={isConnecting}>
      {isConnecting ? 'Подключение...' : 'Подключить кошелёк'}
    </button>
  );
}
```

### Состояния подключения

```typescript
import { useConnect } from '@ton/appkit-react';

function ConnectionStatus() {
  const { isConnected, isConnecting, wallet, address } = useConnect();

  // Получение версии кошелька
  const walletVersion = wallet?.device?.appVersion;
  const walletName = wallet?.device?.appName;
  const platform = wallet?.device?.platform; // 'iphone' | 'android' | 'browser'

  if (isConnecting) return <Spinner />;

  return (
    <div>
      <p>Статус: {isConnected ? 'Подключён' : 'Не подключён'}</p>
      {isConnected && (
        <>
          <p>Адрес: {address}</p>
          <p>Кошелёк: {walletName} v{walletVersion}</p>
          <p>Платформа: {platform}</p>
        </>
      )}
    </div>
  );
}
```

---

## Actions — выполнение операций блокчейна

Actions — это высокоуровневые функции для отправки транзакций. Они автоматически форматируют payload, устанавливают корректные параметры и обрабатывают ошибки.

### sendTon — отправка TON

```typescript
import { useSendTon } from '@ton/appkit-react';
import { toNano } from '@ton/core';

function SendTonForm() {
  const { sendTon, isLoading, error, txHash } = useSendTon();

  const handleSend = async () => {
    await sendTon({
      to: 'EQD...recipient_address',
      amount: toNano('0.5'),        // 0.5 TON в нанотонах
      comment: 'Оплата за услуги',  // опциональный текстовый комментарий
    });
  };

  return (
    <div>
      <button onClick={handleSend} disabled={isLoading}>
        {isLoading ? 'Отправка...' : 'Отправить 0.5 TON'}
      </button>
      {error && <p style={{ color: 'red' }}>Ошибка: {error.message}</p>}
      {txHash && <p>Транзакция: {txHash}</p>}
    </div>
  );
}
```

### sendJetton — отправка жетонов

```typescript
import { useSendJetton } from '@ton/appkit-react';
import { toNano, Address } from '@ton/core';

function SendJettonForm() {
  const { sendJetton, isLoading, error } = useSendJetton();

  const handleSendUsdt = async () => {
    await sendJetton({
      // Адрес контракта мастера jetton (не кошелёк пользователя)
      jettonMaster: Address.parse('EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs'), // USDT
      to: 'EQD...recipient_address',
      amount: toNano('10'),   // 10 USDT (с учётом decimals жетона)
      comment: 'Перевод USDT',
      forwardAmount: toNano('0.05'), // TON для gas получателя
    });
  };

  return (
    <button onClick={handleSendUsdt} disabled={isLoading}>
      Отправить 10 USDT
    </button>
  );
}
```

### sendNft — передача NFT

```typescript
import { useSendNft } from '@ton/appkit-react';

function TransferNftButton({ nftAddress }: { nftAddress: string }) {
  const { sendNft, isLoading } = useSendNft();

  const handleTransfer = async () => {
    await sendNft({
      nftAddress,                           // адрес конкретного NFT item
      to: 'EQD...new_owner_address',
      forwardAmount: toNano('0.05'),
      comment: 'Передача NFT',
    });
  };

  return (
    <button onClick={handleTransfer} disabled={isLoading}>
      Передать NFT
    </button>
  );
}
```

### Кастомные actions

Для нестандартных операций используйте `useSendTransaction` из AppKit или напрямую TonConnect:

```typescript
import { useSendTransaction } from '@ton/appkit-react';
import { beginCell, toNano } from '@ton/core';

function CustomContractCall() {
  const { sendTransaction, isLoading } = useSendTransaction();

  const handleCall = async () => {
    // Кодирование payload вручную
    const payload = beginCell()
      .storeUint(0x12345678, 32)  // op code
      .storeUint(0, 64)           // query id
      .storeCoins(toNano('1'))    // amount
      .endCell()
      .toBoc()
      .toString('base64');

    await sendTransaction({
      messages: [
        {
          address: 'EQD...contract_address',
          amount: toNano('0.1').toString(),
          payload,
        },
      ],
      validUntil: Math.floor(Date.now() / 1000) + 300, // 5 минут
    });
  };

  return <button onClick={handleCall}>Вызвать контракт</button>;
}
```

---

## Queries — получение данных с TanStack Query

AppKit интегрируется с TanStack Query v5 для реактивного получения данных блокчейна с кешированием и автоматическим обновлением.

### useBalance — баланс TON

```typescript
import { useBalance } from '@ton/appkit-react';

function TonBalance() {
  const {
    data: balance,
    isLoading,
    isError,
    refetch,
  } = useBalance();
  // Автоматически использует адрес подключённого кошелька

  // Или получить баланс конкретного адреса:
  // const { data: balance } = useBalance({ address: 'EQD...' });

  if (isLoading) return <p>Загрузка баланса...</p>;
  if (isError) return <p>Ошибка получения баланса</p>;

  return (
    <div>
      <p>Баланс: {balance?.formatted} TON</p>
      <p>В нанотонах: {balance?.value?.toString()}</p>
      <button onClick={() => refetch()}>Обновить</button>
    </div>
  );
}
```

### useJettons — список жетонов

```typescript
import { useJettons } from '@ton/appkit-react';

function JettonList() {
  const { data: jettons, isLoading } = useJettons();

  if (isLoading) return <p>Загрузка жетонов...</p>;

  return (
    <ul>
      {jettons?.map((jetton) => (
        <li key={jetton.address}>
          <img src={jetton.image} alt={jetton.symbol} width={32} />
          <span>{jetton.name} ({jetton.symbol})</span>
          <span>{jetton.balance} {jetton.symbol}</span>
        </li>
      ))}
    </ul>
  );
}
```

### useNfts — коллекция NFT

```typescript
import { useNfts } from '@ton/appkit-react';

function NftGallery() {
  const {
    data: nfts,
    isLoading,
    fetchNextPage,  // пагинация
    hasNextPage,
  } = useNfts();

  return (
    <div>
      <div className="nft-grid">
        {nfts?.pages.flatMap(page => page.items).map((nft) => (
          <div key={nft.address} className="nft-card">
            <img src={nft.image} alt={nft.name} />
            <p>{nft.name}</p>
            <p>Коллекция: {nft.collection?.name}</p>
          </div>
        ))}
      </div>
      {hasNextPage && (
        <button onClick={() => fetchNextPage()}>Загрузить ещё</button>
      )}
    </div>
  );
}
```

### Кастомные запросы через useQuery

```typescript
import { useQuery } from '@tanstack/react-query';
import { useTonClient } from '@ton/appkit-react';

function ContractData({ contractAddress }: { contractAddress: string }) {
  const { client } = useTonClient(); // TON HTTP клиент из AppKit

  const { data, isLoading } = useQuery({
    queryKey: ['contract-data', contractAddress],
    queryFn: async () => {
      if (!client) return null;
      const result = await client.runMethod(
        Address.parse(contractAddress),
        'get_data',
        []
      );
      return result.stack;
    },
    enabled: !!client,
    staleTime: 30_000,     // данные актуальны 30 секунд
    refetchInterval: 60_000, // обновление каждую минуту
  });

  return <div>{isLoading ? 'Загрузка...' : JSON.stringify(data)}</div>;
}
```

---

## Swap — интеграция DEX

AppKit поддерживает свопы через протокол Omniston (агрегатор ликвидности TON).

### Настройка SwapProvider

```typescript
// main.tsx
import { AppKitProvider, OmnistonSwapProvider } from '@ton/appkit-react';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <AppKitProvider
    manifestUrl={manifestUrl}
    swapProvider={new OmnistonSwapProvider()}
  >
    <App />
  </AppKitProvider>
);
```

### useSwap — выполнение свопа

```typescript
import { useSwap, useSwapQuote } from '@ton/appkit-react';
import { toNano } from '@ton/core';

const TON_ADDRESS = 'EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c'; // native TON
const USDT_ADDRESS = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs';

function SwapForm() {
  const [amount, setAmount] = useState('1');

  const { data: quote, isLoading: isQuoteLoading } = useSwapQuote({
    fromToken: TON_ADDRESS,
    toToken: USDT_ADDRESS,
    amount: toNano(amount || '0'),
  });

  const { swap, isLoading: isSwapping } = useSwap();

  const handleSwap = async () => {
    if (!quote) return;
    await swap(quote);
  };

  return (
    <div>
      <input
        type="number"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="Количество TON"
      />
      {isQuoteLoading ? (
        <p>Получение котировки...</p>
      ) : quote ? (
        <p>Вы получите: {quote.toAmount} USDT</p>
      ) : null}
      <button onClick={handleSwap} disabled={isSwapping || !quote}>
        {isSwapping ? 'Выполнение свопа...' : 'Обменять'}
      </button>
    </div>
  );
}
```

---

## Готовые компоненты

AppKit включает готовые React-компоненты для быстрого прототипирования.

### ConnectButton

```typescript
import { ConnectButton } from '@ton/appkit-react';

// Кнопка подключения с встроенным модальным окном выбора кошелька
function Header() {
  return (
    <header>
      <h1>My dApp</h1>
      <ConnectButton />
    </header>
  );
}
```

### WalletInfo

```typescript
import { WalletInfo } from '@ton/appkit-react';

// Отображает адрес, баланс и кнопку отключения
function Sidebar() {
  return <WalletInfo showBalance showDisconnect />;
}
```

### TokenList

```typescript
import { TokenList } from '@ton/appkit-react';

// Список всех жетонов пользователя с балансами
function Portfolio() {
  return (
    <TokenList
      onTokenClick={(token) => console.log('Выбран:', token.symbol)}
      showZeroBalances={false}
    />
  );
}
```

### SwapWidget

```typescript
import { SwapWidget } from '@ton/appkit-react';

// Полноценный виджет свопа с UI
function SwapPage() {
  return (
    <SwapWidget
      defaultFromToken="TON"
      defaultToToken="USDT"
      onSuccess={(txHash) => console.log('Своп выполнен:', txHash)}
    />
  );
}
```

---

## Полный пример dApp

```typescript
// App.tsx — комплексный пример dApp
import React, { useState } from 'react';
import {
  ConnectButton,
  useConnect,
  useBalance,
  useJettons,
  useSendTon,
  SwapWidget,
} from '@ton/appkit-react';
import { toNano } from '@ton/core';

export function App() {
  const { isConnected, address } = useConnect();
  const { data: balance } = useBalance();
  const { data: jettons } = useJettons();
  const { sendTon, isLoading: isSending } = useSendTon();
  const [recipient, setRecipient] = useState('');
  const [sendAmount, setSendAmount] = useState('');

  return (
    <div className="app">
      <header>
        <h1>TON dApp</h1>
        <ConnectButton />
      </header>

      {isConnected && (
        <main>
          {/* Баланс */}
          <section>
            <h2>Кошелёк</h2>
            <p>Адрес: {address}</p>
            <p>Баланс: {balance?.formatted ?? '...'} TON</p>
          </section>

          {/* Жетоны */}
          <section>
            <h2>Жетоны</h2>
            {jettons?.map((j) => (
              <div key={j.address}>
                {j.symbol}: {j.balance}
              </div>
            ))}
          </section>

          {/* Отправка TON */}
          <section>
            <h2>Отправить TON</h2>
            <input
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="Адрес получателя"
            />
            <input
              type="number"
              value={sendAmount}
              onChange={(e) => setSendAmount(e.target.value)}
              placeholder="Количество TON"
            />
            <button
              onClick={() =>
                sendTon({ to: recipient, amount: toNano(sendAmount) })
              }
              disabled={isSending || !recipient || !sendAmount}
            >
              {isSending ? 'Отправка...' : 'Отправить'}
            </button>
          </section>

          {/* Своп */}
          <section>
            <h2>Обмен токенов</h2>
            <SwapWidget />
          </section>
        </main>
      )}
    </div>
  );
}
```

---

## AppKit vs raw @tonconnect/ui-react

### Когда использовать @tonconnect/ui-react напрямую

- Только нужна кнопка подключения кошелька без дополнительной логики
- Полный контроль над UI и UX подключения
- Интеграция в существующий стейт-менеджмент (Redux, Zustand)
- Минимальный bundle size (AppKit добавляет ~50KB)

### Когда использовать AppKit

- dApp с множеством операций: балансы, переводы, жетоны, NFT
- Нужна интеграция со свопами
- Хочется готовых хуков вместо написания boilerplate
- Команда разработки предпочитает единый API
- Важна совместимость с обновлениями протокола (AppKit обновляется централизованно)

---

## Обработка ошибок

```typescript
import { useConnect, AppKitError } from '@ton/appkit-react';

function ErrorHandlingExample() {
  const { connect } = useConnect();

  const handleConnect = async () => {
    try {
      await connect();
    } catch (err) {
      if (err instanceof AppKitError) {
        switch (err.code) {
          case 'USER_REJECTED':
            console.log('Пользователь отменил подключение');
            break;
          case 'WALLET_NOT_FOUND':
            console.log('Кошелёк не установлен');
            break;
          case 'NETWORK_MISMATCH':
            console.log('Неверная сеть в кошельке');
            break;
          default:
            console.error('Неизвестная ошибка:', err.message);
        }
      }
    }
  };

  return <button onClick={handleConnect}>Подключить</button>;
}
```

---

## Дополнительные ссылки

- Официальная документация: https://docs.ton.org/develop/dapps/appkit
- GitHub репозиторий: https://github.com/ton-org/appkit
- Примеры проектов: https://github.com/ton-org/appkit/tree/main/examples
- TanStack Query документация: https://tanstack.com/query/latest
- Omniston (своп протокол): https://docs.omniston.io
