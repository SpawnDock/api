# TON API Services — Справочник

Обзор основных API-сервисов для взаимодействия с блокчейном TON.

---

## Обзор доступных API

| Сервис | URL | Тип | Лучше для |
|--------|-----|-----|-----------|
| TON Center | toncenter.com | HTTP REST + JSON-RPC | Базовые операции, отправка транзакций |
| TON API | tonapi.io | REST + SSE | NFT, Jetton, события, индексация |
| TON HTTP API | ton.org | HTTP REST | Прямой доступ к lite-серверам |
| ADNL | — | Бинарный протокол | Прямое подключение к ноде (продвинутое) |

---

## TON Center API (toncenter.com)

Самый популярный HTTP API для TON. Предоставляет JSON-RPC интерфейс к полной ноде.

### Базовый URL

```
Mainnet: https://toncenter.com/api/v2/
Testnet: https://testnet.toncenter.com/api/v2/
```

### Получение API ключа

1. Написать боту @tonapibot в Telegram
2. Бесплатный ключ: 1 запрос/секунду
3. Платные планы: до 50+ запросов/секунду

### Аутентификация

```bash
# Через заголовок (предпочтительно)
curl -H "X-API-Key: YOUR_API_KEY" https://toncenter.com/api/v2/getAddressInformation?address=EQ...

# Через query parameter
curl https://toncenter.com/api/v2/getAddressInformation?address=EQ...&api_key=YOUR_API_KEY
```

---

### getAddressInformation

Получить основную информацию об аккаунте.

```typescript
interface AddressInformation {
  ok: boolean;
  result: {
    balance: string;          // баланс в nanoton
    state: 'active' | 'uninitialized' | 'frozen';
    code: string;             // base64 BOC кода контракта
    data: string;             // base64 BOC данных контракта
    last_transaction_id: {
      lt: string;
      hash: string;
    };
    block_id: {
      workchain: number;
      shard: string;
      seqno: number;
    };
    frozen_hash: string;
    sync_utime: number;
  };
}

async function getAddressInfo(address: string, apiKey?: string) {
  const params = new URLSearchParams({ address });
  const headers: Record<string, string> = {};
  if (apiKey) headers['X-API-Key'] = apiKey;

  const response = await fetch(
    `https://toncenter.com/api/v2/getAddressInformation?${params}`,
    { headers }
  );
  const data: AddressInformation = await response.json();
  return data.result;
}

// Использование
const info = await getAddressInfo('EQBvI0aFLnw2QbZgjMPCLRdtRHxhUyinQudg6sdiohIwg5jL');
console.log('Balance:', BigInt(info.balance) / BigInt(1e9), 'TON');
console.log('State:', info.state);
```

---

### getTransactions

Получить историю транзакций аккаунта.

```typescript
interface Transaction {
  utime: number;           // Unix timestamp
  transaction_id: {
    lt: string;
    hash: string;
  };
  in_msg: {
    source: string;
    destination: string;
    value: string;
    msg_data: {
      '@type': 'msg.dataText' | 'msg.dataRaw';
      text?: string;       // base64 закодированный текст
      body?: string;       // base64 BOC
    };
  };
  out_msgs: Array<{
    source: string;
    destination: string;
    value: string;
  }>;
  fee: string;
  storage_fee: string;
  other_fee: string;
}

async function getTransactions(
  address: string,
  limit: number = 10,
  lt?: string,
  hash?: string,
  apiKey?: string
): Promise<Transaction[]> {
  const params = new URLSearchParams({
    address,
    limit: limit.toString(),
  });
  if (lt && hash) {
    params.set('lt', lt);
    params.set('hash', hash);
  }

  const response = await fetch(
    `https://toncenter.com/api/v2/getTransactions?${params}`,
    { headers: apiKey ? { 'X-API-Key': apiKey } : {} }
  );
  const data = await response.json();
  return data.result;
}
```

---

### sendBoc

Отправить подписанную транзакцию (в формате BOC) в сеть.

```typescript
async function sendBoc(bocBase64: string, apiKey?: string): Promise<string> {
  const response = await fetch('https://toncenter.com/api/v2/sendBoc', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { 'X-API-Key': apiKey } : {}),
    },
    body: JSON.stringify({ boc: bocBase64 }),
  });

  const data = await response.json();
  if (!data.ok) {
    throw new Error(`sendBoc failed: ${data.error}`);
  }
  return data.result.hash; // хэш транзакции
}

// Полный пример: подписать и отправить транзакцию
import { WalletContractV4, internal, toNano, beginCell } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';

async function sendTransactionViaTonCenter(
  mnemonic: string[],
  to: string,
  amount: string,
  comment: string,
  apiKey: string
) {
  const keyPair = await mnemonicToWalletKey(mnemonic);
  const wallet = WalletContractV4.create({ publicKey: keyPair.publicKey, workchain: 0 });

  // Получить seqno через TON Center
  const seqnoRes = await fetch(
    `https://toncenter.com/api/v2/runGetMethod`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': apiKey },
      body: JSON.stringify({
        address: wallet.address.toString(),
        method: 'seqno',
        stack: [],
      }),
    }
  );
  const seqnoData = await seqnoRes.json();
  const seqno = parseInt(seqnoData.result.stack[0][1], 16);

  // Построить транзакцию
  const transfer = wallet.createTransfer({
    seqno,
    secretKey: keyPair.secretKey,
    messages: [
      internal({
        to,
        value: toNano(amount),
        body: beginCell().storeUint(0, 32).storeStringTail(comment).endCell(),
        bounce: false,
      }),
    ],
  });

  const bocBase64 = transfer.toBoc().toString('base64');
  return await sendBoc(bocBase64, apiKey);
}
```

---

### runGetMethod

Вызов get-метода смарт-контракта.

```typescript
interface RunGetMethodRequest {
  address: string;
  method: string;
  stack: Array<['num' | 'cell' | 'slice', string]>;
}

async function runGetMethod(
  address: string,
  method: string,
  stack: Array<['num' | 'cell' | 'slice', string]> = [],
  apiKey?: string
) {
  const response = await fetch('https://toncenter.com/api/v2/runGetMethod', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { 'X-API-Key': apiKey } : {}),
    },
    body: JSON.stringify({ address, method, stack }),
  });

  const data = await response.json();
  if (!data.ok) {
    throw new Error(`runGetMethod failed: ${data.error}`);
  }
  return data.result;
}

// Получить seqno кошелька
const seqnoResult = await runGetMethod('EQ...walletAddr...', 'seqno', []);
const seqno = parseInt(seqnoResult.stack[0][1], 16);

// Получить адрес Jetton кошелька
const walletAddrResult = await runGetMethod(
  'EQ...jettonMaster...',
  'get_wallet_address',
  [['slice', 'EQ...ownerAddr...']] // адрес в формате slice
);
```

---

## TON API (tonapi.io)

Расширенный REST API с индексацией. Поддерживает запросы к NFT, Jetton, событиям.

### Базовый URL

```
Mainnet: https://tonapi.io/v2/
Testnet: https://testnet.tonapi.io/v2/
```

### Получение токена

Зарегистрироваться на https://tonconsole.com/ и создать API токен.

```bash
# Заголовок авторизации
Authorization: Bearer YOUR_API_TOKEN
```

---

### Аккаунты

```typescript
const BASE_URL = 'https://tonapi.io/v2';
const headers = { Authorization: `Bearer ${API_TOKEN}` };

// Получить информацию об аккаунте
async function getAccount(address: string) {
  const res = await fetch(`${BASE_URL}/accounts/${address}`, { headers });
  const data = await res.json();
  return {
    balance: data.balance,
    status: data.status,     // 'active' | 'uninit' | 'frozen'
    name: data.name,         // имя (если есть в DNS)
    icon: data.icon,
    interfaces: data.interfaces, // ['wallet_v4r2', ...]
  };
}

// Получить транзакции аккаунта
async function getAccountTransactions(address: string, limit = 20) {
  const params = new URLSearchParams({ limit: limit.toString() });
  const res = await fetch(
    `${BASE_URL}/accounts/${address}/transactions?${params}`,
    { headers }
  );
  const data = await res.json();
  return data.transactions; // полноформатные транзакции с декодированными данными
}

// Получить события аккаунта (человекочитаемые)
async function getAccountEvents(address: string, limit = 20) {
  const params = new URLSearchParams({ limit: limit.toString() });
  const res = await fetch(
    `${BASE_URL}/accounts/${address}/events?${params}`,
    { headers }
  );
  const data = await res.json();
  return data.events; // [{event_id, actions: [...], ...}]
}
```

---

### NFT

```typescript
// Получить NFT аккаунта
async function getAccountNFTs(address: string) {
  const res = await fetch(`${BASE_URL}/accounts/${address}/nfts`, { headers });
  const data = await res.json();
  return data.nft_items; // массив NFT с метаданными
}

// Получить конкретный NFT
async function getNFTItem(nftAddress: string) {
  const res = await fetch(`${BASE_URL}/nfts/${nftAddress}`, { headers });
  const data = await res.json();
  return {
    address: data.address,
    index: data.index,
    owner: data.owner?.address,
    collection: data.collection?.address,
    metadata: data.metadata,  // уже декодированные метаданные
    previews: data.previews,  // массив URL изображений разных размеров
    sale: data.sale,          // информация о продаже (если есть)
  };
}

// Получить коллекцию NFT
async function getNFTCollection(collectionAddress: string) {
  const res = await fetch(
    `${BASE_URL}/nfts/collections/${collectionAddress}`,
    { headers }
  );
  return await res.json();
}

// Получить все NFT коллекции
async function getCollectionNFTs(collectionAddress: string, limit = 100) {
  const params = new URLSearchParams({ limit: limit.toString() });
  const res = await fetch(
    `${BASE_URL}/nfts/collections/${collectionAddress}/items?${params}`,
    { headers }
  );
  const data = await res.json();
  return data.nft_items;
}
```

---

### Jettons

```typescript
// Получить Jetton мастер-контракт
async function getJettonInfo(masterAddress: string) {
  const res = await fetch(`${BASE_URL}/jettons/${masterAddress}`, { headers });
  const data = await res.json();
  return {
    mintable: data.mintable,
    totalSupply: data.total_supply,
    adminAddress: data.admin?.address,
    metadata: data.metadata,  // {name, symbol, decimals, image, ...}
    verification: data.verification, // 'whitelist' | 'blacklist' | 'none'
  };
}

// Получить Jetton балансы аккаунта
async function getAccountJettons(address: string) {
  const res = await fetch(`${BASE_URL}/accounts/${address}/jettons`, { headers });
  const data = await res.json();
  return data.balances.map((b: any) => ({
    jetton: b.jetton,           // информация о jetton мастере
    balance: b.balance,         // строка с балансом (с учётом decimals)
    walletAddress: b.wallet_address?.address,
  }));
}

// Получить трансферы Jetton аккаунта
async function getJettonTransfers(address: string) {
  const res = await fetch(
    `${BASE_URL}/accounts/${address}/jettons/transfers`,
    { headers }
  );
  const data = await res.json();
  return data.events;
}
```

---

### Event Streaming (SSE)

TON API поддерживает Server-Sent Events для получения событий в реальном времени.

```typescript
// Подписка на транзакции аккаунта
function subscribeToAccountTransactions(address: string, apiToken: string) {
  const url = `https://tonapi.io/v2/sse/accounts/transactions?accounts=${address}`;

  const eventSource = new EventSource(url, {
    headers: { Authorization: `Bearer ${apiToken}` },
  });

  eventSource.addEventListener('message', (event) => {
    const transaction = JSON.parse(event.data);
    console.log('New transaction:', transaction.tx_hash);
  });

  eventSource.addEventListener('error', (error) => {
    console.error('SSE error:', error);
    eventSource.close();
  });

  return eventSource; // вызвать .close() для отписки
}

// Подписка на несколько аккаунтов
function subscribeToMultipleAccounts(addresses: string[], apiToken: string) {
  const accountsParam = addresses.join(',');
  const url = `https://tonapi.io/v2/sse/accounts/transactions?accounts=${accountsParam}`;

  const eventSource = new EventSource(url, {
    headers: { Authorization: `Bearer ${apiToken}` },
  });

  eventSource.addEventListener('message', (event) => {
    const data = JSON.parse(event.data);
    // data.account_id — адрес аккаунта
    // data.lt, data.tx_hash — идентификатор транзакции
  });

  return eventSource;
}
```

---

### Индексер API (TON API v2)

```typescript
// Поиск транзакций по хэшу
async function getTransactionByHash(txHash: string) {
  const res = await fetch(`${BASE_URL}/transactions/${txHash}`, { headers });
  return await res.json();
}

// Получить блок
async function getBlock(workchain: number, shard: string, seqno: number) {
  const res = await fetch(
    `${BASE_URL}/blockchain/blocks/${workchain}:${shard}:${seqno}`,
    { headers }
  );
  return await res.json();
}

// Трассировка транзакции
async function traceTransaction(txHash: string) {
  const res = await fetch(`${BASE_URL}/traces/${txHash}`, { headers });
  return await res.json();
}
```

---

## TON HTTP API vs ADNL

### TON HTTP API (рекомендуется для большинства задач)

- Работает через обычный HTTP/HTTPS
- Прост в использовании из любого языка
- Кешируется и масштабируется
- Небольшая задержка (100-500ms)
- Идеален для: TMA, ботов, dApp фронтендов

### ADNL (TON Abstract Datagram Networking Layer)

- Прямое подключение к узлам TON
- Минимальная задержка
- Требует специальных клиентских библиотек (ton-lite-client)
- Сложная настройка (нужны конфигурационные файлы сети)
- Идеален для: серверных индексеров, высоконагруженных сервисов

```typescript
// Использование lite-client через @ton/ton
import { LiteClient, LiteRoundRobinEngine, LiteSingleEngine } from 'ton-lite-client';

// Требует глобального конфига сети TON
const engine = new LiteRoundRobinEngine(liteServers.map(server =>
  new LiteSingleEngine({
    host: server.ip,
    port: server.port,
    publicKey: Buffer.from(server.id.key, 'base64'),
  })
));

const client = new LiteClient({ engine });
// Низкоуровневый API, обычно не нужен для TMA
```

---

## Выбор правильного API

### Сценарии и рекомендации

**TMA / dApp фронтенд:**
- Читать баланс → TON Center или TON API
- Отправить транзакцию → через TON Connect (не напрямую через API)
- Показать NFT коллекцию → TON API (лучше индексация и метаданные)
- Показать Jetton баланс → TON API

**Бэкенд бот / сервис:**
- Слушать входящие платежи → TON API SSE или polling по TON Center
- Массовые рассылки → TON Center с API ключом
- Верификация транзакций → TON Center `getTransactions` по lt/hash

**Мониторинг / аналитика:**
- TON API Indexer (исторические данные, поиск)

### Лимиты запросов

| Сервис | Без ключа | С бесплатным ключом | Платный |
|--------|-----------|---------------------|---------|
| TON Center | ~0.3 RPS | 1 RPS | 5-50 RPS |
| TON API | 1 RPS | 10 RPS | 50+ RPS |

### Обработка rate limit ошибок

```typescript
async function fetchWithRetry(
  url: string,
  options: RequestInit,
  maxRetries = 3
): Promise<Response> {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const response = await fetch(url, options);

    if (response.status === 429) {
      // Too Many Requests — ждём и повторяем
      const retryAfter = parseInt(response.headers.get('Retry-After') || '1');
      await new Promise((r) => setTimeout(r, retryAfter * 1000));
      continue;
    }

    return response;
  }
  throw new Error('Max retries exceeded');
}
```

---

## Практические примеры

### Проверка, получена ли транзакция

```typescript
// Метод 1: polling по seqno (для кошельков)
async function waitForTransaction(
  walletAddress: string,
  initialSeqno: number,
  timeoutMs = 60000,
  apiKey?: string
): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await runGetMethod(walletAddress, 'seqno', [], apiKey);
    const currentSeqno = parseInt(result.stack[0][1], 16);
    if (currentSeqno > initialSeqno) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

// Метод 2: мониторинг через TON API SSE
function waitForIncomingPayment(
  address: string,
  expectedAmount: bigint,
  apiToken: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const eventSource = new EventSource(
      `https://tonapi.io/v2/sse/accounts/transactions?accounts=${address}`,
      { headers: { Authorization: `Bearer ${apiToken}` } }
    );

    const timeout = setTimeout(() => {
      eventSource.close();
      reject(new Error('Payment timeout'));
    }, 300000); // 5 минут

    eventSource.addEventListener('message', (event) => {
      const tx = JSON.parse(event.data);
      // Проверить сумму входящего сообщения
      if (BigInt(tx.in_msg?.value || 0) >= expectedAmount) {
        clearTimeout(timeout);
        eventSource.close();
        resolve(tx.tx_hash);
      }
    });
  });
}
```
