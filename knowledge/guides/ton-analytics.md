# Аналитика TON блокчейна

Руководство по сбору, анализу и визуализации данных блокчейна TON: от базовых запросов к адресам до построения полноценных аналитических дашбордов внутри Telegram Mini Apps.

---

## Обзор аналитики на TON

TON — высокопроизводительный блокчейн с асинхронной моделью сообщений (actor model). Это накладывает особенности на аналитику:

- Транзакция в TON — это не одна запись, а **дерево сообщений** (internal messages)
- Один пользовательский action порождает цепочку: external → internal → internal → ...
- Анализировать нужно не только транзакции, но и **сообщения** (messages)
- Аккаунты существуют в разных **workchain** (0 = basechain, -1 = masterchain)

---

## Ключевые источники данных

### TON API (tonapi.io)

REST API с высокоуровневыми эндпойнтами. Поддерживает SSE для стриминга событий. Требует API-ключ для production-использования.

```
Base URL: https://tonapi.io/v2
Документация: https://docs.tonconsole.com/tonapi
```

**Сильные стороны:**
- Decoded данные (читаемые адреса, jetton-метаданные)
- Поддержка SSE/WebSocket для realtime
- NFT и Jetton API из коробки
- Высокий rate limit с API-ключом

### TON Center (toncenter.com)

JSON-RPC интерфейс к ноде TON. Более низкоуровневый, максимально близко к сырым данным блокчейна.

```
Base URL: https://toncenter.com/api/v2
Документация: https://toncenter.com/api/v2
```

### Dune Analytics

SQL-запросы поверх индексированных данных TON. Подходит для агрегированной аналитики: топ-холдеры, объёмы, тренды.

```
Dataset: dune.com → TON tables
Таблицы: ton.transactions, ton.messages, ton.jetton_transfers, ton.nft_transfers
```

### TON Index (кастомные индексеры)

Для специфических задач можно развернуть собственный индексер на базе [ton-index-worker](https://github.com/toncenter/ton-index-worker) или использовать готовые решения типа [re.pack](https://github.com/tonkeeper/tonapi).

---

## Анализ адресов

### Получение базовой информации об аккаунте

```typescript
const TONAPI_KEY = process.env.TONAPI_KEY!;

async function getAccountInfo(address: string) {
  const res = await fetch(
    `https://tonapi.io/v2/accounts/${encodeURIComponent(address)}`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );
  const data = await res.json();

  return {
    address: data.address,
    balance: Number(data.balance) / 1e9, // в TON
    status: data.status, // active | nonexist | frozen | uninit
    lastActivity: new Date(data.last_activity * 1000),
    interfaces: data.interfaces, // ["wallet_v4r2", "jetton_wallet", ...]
  };
}
```

### История транзакций с пагинацией

```typescript
interface Transaction {
  hash: string;
  lt: string;
  timestamp: number;
  totalFees: number;
  inMsg?: { value: number; source: string; comment?: string };
  outMsgs: { value: number; destination: string }[];
}

async function getTransactionHistory(
  address: string,
  limit = 50,
  beforeLt?: string
): Promise<Transaction[]> {
  const params = new URLSearchParams({
    limit: String(limit),
    ...(beforeLt ? { before_lt: beforeLt } : {}),
  });

  const res = await fetch(
    `https://tonapi.io/v2/blockchain/accounts/${address}/transactions?${params}`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );

  const { transactions } = await res.json();

  return transactions.map((tx: any) => ({
    hash: tx.hash,
    lt: tx.lt,
    timestamp: tx.utime,
    totalFees: Number(tx.total_fees) / 1e9,
    inMsg: tx.in_msg
      ? {
          value: Number(tx.in_msg.value) / 1e9,
          source: tx.in_msg.source?.address ?? "",
          comment: tx.in_msg.decoded_body?.text,
        }
      : undefined,
    outMsgs: (tx.out_msgs ?? []).map((m: any) => ({
      value: Number(m.value) / 1e9,
      destination: m.destination?.address ?? "",
    })),
  }));
}
```

### Jetton-портфель адреса

```typescript
async function getJettonBalances(address: string) {
  const res = await fetch(
    `https://tonapi.io/v2/accounts/${address}/jettons`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );
  const { balances } = await res.json();

  return balances.map((b: any) => ({
    name: b.jetton.name,
    symbol: b.jetton.symbol,
    balance: Number(b.balance) / 10 ** b.jetton.decimals,
    jettonAddress: b.jetton.address,
    price: b.price?.prices?.USD ?? null,
    usdValue:
      b.price?.prices?.USD != null
        ? (Number(b.balance) / 10 ** b.jetton.decimals) * b.price.prices.USD
        : null,
  }));
}
```

### NFT-портфель адреса

```typescript
async function getNftPortfolio(address: string) {
  const res = await fetch(
    `https://tonapi.io/v2/accounts/${address}/nfts?limit=100`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );
  const { nft_items } = await res.json();

  // Группируем по коллекциям
  const byCollection = new Map<string, { name: string; count: number; items: any[] }>();

  for (const item of nft_items) {
    const collAddr = item.collection?.address ?? "unknown";
    if (!byCollection.has(collAddr)) {
      byCollection.set(collAddr, {
        name: item.collection?.name ?? "Unknown",
        count: 0,
        items: [],
      });
    }
    const col = byCollection.get(collAddr)!;
    col.count++;
    col.items.push({
      address: item.address,
      name: item.metadata?.name,
      image: item.previews?.[0]?.url,
    });
  }

  return Array.from(byCollection.values()).sort((a, b) => b.count - a.count);
}
```

---

## Анализ транзакций

### Трассировка дерева сообщений

TON-транзакции формируют дерево. Для полного анализа одного пользовательского действия нужно получить всё дерево.

```typescript
async function traceTransaction(txHash: string) {
  const res = await fetch(
    `https://tonapi.io/v2/traces/${txHash}`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );
  const trace = await res.json();

  // Рекурсивно обходим дерево
  function flattenTrace(node: any, depth = 0): any[] {
    const current = {
      depth,
      hash: node.transaction.hash,
      account: node.transaction.account.address,
      inValue: Number(node.transaction.in_msg?.value ?? 0) / 1e9,
      opCode: node.transaction.in_msg?.op_code,
      success: node.transaction.success,
    };

    const children = (node.children ?? []).flatMap((child: any) =>
      flattenTrace(child, depth + 1)
    );

    return [current, ...children];
  }

  return flattenTrace(trace);
}
```

### Анализ комиссий

```typescript
async function analyzeFees(address: string, days = 7) {
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const txs = await getTransactionHistory(address, 200);
  const recent = txs.filter((tx) => tx.timestamp > since);

  const totalFees = recent.reduce((sum, tx) => sum + tx.totalFees, 0);
  const avgFee = totalFees / recent.length;
  const maxFee = Math.max(...recent.map((tx) => tx.totalFees));

  return {
    transactionCount: recent.length,
    totalFeesTon: totalFees,
    avgFeeTon: avgFee,
    maxFeeTon: maxFee,
    feePerDay: totalFees / days,
  };
}
```

---

## Аналитика токенов (Jetton)

### Топ-холдеры Jetton

```typescript
async function getTopJettonHolders(jettonMaster: string, limit = 100) {
  const res = await fetch(
    `https://tonapi.io/v2/jettons/${jettonMaster}/holders?limit=${limit}`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );
  const { addresses } = await res.json();

  return addresses.map((h: any, i: number) => ({
    rank: i + 1,
    address: h.address.address,
    balance: Number(h.balance),
    percentage: h.balance_percentage,
  }));
}
```

### Объём торгов через DeDust

```typescript
async function getJettonTradingVolume(jettonAddress: string) {
  // DeDust API для получения данных пула
  const res = await fetch(
    `https://api.dedust.io/v2/pools?jetton=${jettonAddress}`
  );
  const pools = await res.json();

  return pools.map((pool: any) => ({
    poolAddress: pool.address,
    volume24h: pool.stats?.volume_24h ?? 0,
    tvlUsd: pool.stats?.tvl_usd ?? 0,
    priceUsd: pool.stats?.price_usd ?? 0,
    priceChange24h: pool.stats?.price_change_24h ?? 0,
  }));
}
```

### Ценовые данные через Ston.fi

```typescript
async function getStonfiPrice(tokenAddress: string) {
  const res = await fetch(
    `https://api.ston.fi/v1/assets/${tokenAddress}`
  );
  const data = await res.json();

  return {
    priceUsd: data.asset?.dex_price_usd ?? null,
    priceChange24h: data.asset?.price_change_24h ?? null,
  };
}
```

---

## Аналитика NFT

### Статистика коллекции

```typescript
async function getNftCollectionStats(collectionAddress: string) {
  const res = await fetch(
    `https://tonapi.io/v2/nfts/collections/${collectionAddress}`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );
  const data = await res.json();

  return {
    name: data.metadata?.name,
    totalSupply: data.next_item_index,
    uniqueOwners: data.owner_count,
    floorPriceTon: data.floor_price ? Number(data.floor_price) / 1e9 : null,
  };
}
```

---

## Сетевые метрики

### Мониторинг TPS и сетевой активности

```typescript
async function getNetworkStats() {
  // Masterchain stats
  const res = await fetch("https://tonapi.io/v2/blockchain/masterchain/head");
  const head = await res.json();

  const statsRes = await fetch("https://tonapi.io/v2/stats");
  const stats = await statsRes.json();

  return {
    latestBlock: head.seqno,
    tps: stats.tps_10_seconds ?? null,
    activeAccounts24h: stats.active_accounts_24h ?? null,
    transactions24h: stats.transactions_24h ?? null,
    newContracts24h: stats.new_contracts_24h ?? null,
  };
}
```

---

## Realtime: SSE (Server-Sent Events)

TON API поддерживает стриминг событий через SSE — идеально для whale alert и live мониторинга.

### Whale Alert: мониторинг крупных переводов

```typescript
function watchLargeTransactions(
  minAmountTon: number,
  onWhale: (tx: { from: string; to: string; amount: number }) => void
) {
  const url = `https://tonapi.io/v2/sse/transactions?accounts=EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c`; // пример

  const sse = new EventSource(url + `&api_key=${TONAPI_KEY}`);

  sse.addEventListener("transaction", (event) => {
    const tx = JSON.parse(event.data);
    const amount = Number(tx.in_msg?.value ?? 0) / 1e9;

    if (amount >= minAmountTon) {
      onWhale({
        from: tx.in_msg?.source?.address ?? "external",
        to: tx.account.address,
        amount,
      });
    }
  });

  return () => sse.close();
}
```

### Подписка на события конкретного адреса

```typescript
function subscribeToAddress(
  address: string,
  onTransaction: (tx: any) => void
) {
  const url = `https://tonapi.io/v2/sse/accounts/transactions?accounts=${address}`;
  const sse = new EventSource(url, {
    headers: { Authorization: `Bearer ${TONAPI_KEY}` },
  } as any);

  sse.onmessage = (event) => {
    onTransaction(JSON.parse(event.data));
  };

  return () => sse.close();
}
```

---

## Построение аналитики в TMA

### Компонент: Portfolio Dashboard

```typescript
import { useEffect, useState } from "react";

interface PortfolioData {
  tonBalance: number;
  usdValue: number;
  jettons: Array<{ symbol: string; balance: number; usdValue: number | null }>;
  nftCount: number;
}

export function PortfolioDashboard({ address }: { address: string }) {
  const [data, setData] = useState<PortfolioData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const [account, jettons, nfts] = await Promise.all([
        getAccountInfo(address),
        getJettonBalances(address),
        getNftPortfolio(address),
      ]);

      const jettonUsdTotal = jettons.reduce(
        (sum, j) => sum + (j.usdValue ?? 0),
        0
      );

      setData({
        tonBalance: account.balance,
        usdValue: jettonUsdTotal, // + TON в USD через rate
        jettons: jettons.slice(0, 10),
        nftCount: nfts.reduce((sum, col) => sum + col.count, 0),
      });
      setLoading(false);
    }

    load();
  }, [address]);

  if (loading) return <div>Загрузка портфеля...</div>;
  if (!data) return <div>Ошибка загрузки</div>;

  return (
    <div className="portfolio">
      <h2>{data.tonBalance.toFixed(2)} TON</h2>
      <p>NFT: {data.nftCount} предметов</p>
      <div className="jettons">
        {data.jettons.map((j) => (
          <div key={j.symbol} className="jetton-row">
            <span>{j.symbol}</span>
            <span>{j.balance.toFixed(2)}</span>
            {j.usdValue && <span>${j.usdValue.toFixed(2)}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
```

### Компонент: История транзакций с категоризацией

```typescript
type TxCategory = "receive" | "send" | "swap" | "nft" | "contract" | "unknown";

function categorizeTx(tx: Transaction, userAddress: string): TxCategory {
  if (!tx.inMsg) return "send";
  if (tx.inMsg.source === "") return "contract"; // external message

  const isIncoming = tx.inMsg.value > 0 && tx.outMsgs.length === 0;
  if (isIncoming) return "receive";

  // Если есть входящее и исходящее — likely swap или contract call
  if (tx.inMsg && tx.outMsgs.length > 0) return "contract";

  return "unknown";
}

export function TransactionList({
  address,
}: {
  address: string;
}) {
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [lastLt, setLastLt] = useState<string | undefined>();

  const loadMore = async () => {
    const more = await getTransactionHistory(address, 20, lastLt);
    if (more.length > 0) {
      setTxs((prev) => [...prev, ...more]);
      setLastLt(more[more.length - 1].lt);
    }
  };

  useEffect(() => {
    loadMore();
  }, []);

  return (
    <div>
      {txs.map((tx) => {
        const category = categorizeTx(tx, address);
        return (
          <div key={tx.hash} className={`tx-row tx-${category}`}>
            <span>{new Date(tx.timestamp * 1000).toLocaleDateString()}</span>
            <span>{category}</span>
            <span>
              {tx.inMsg?.value
                ? `+${tx.inMsg.value.toFixed(4)}`
                : tx.outMsgs[0]
                ? `-${tx.outMsgs[0].value.toFixed(4)}`
                : "0"}{" "}
              TON
            </span>
          </div>
        );
      })}
      <button onClick={loadMore}>Загрузить ещё</button>
    </div>
  );
}
```

---

## Dune Analytics: SQL-запросы для TON

### Распределение холдеров Jetton

```sql
-- Dune: распределение холдеров по размеру позиции
WITH holder_buckets AS (
  SELECT
    address,
    balance / 1e6 AS balance_usdt,
    CASE
      WHEN balance / 1e6 < 100 THEN '< 100 USDT'
      WHEN balance / 1e6 < 1000 THEN '100 - 1K USDT'
      WHEN balance / 1e6 < 10000 THEN '1K - 10K USDT'
      WHEN balance / 1e6 < 100000 THEN '10K - 100K USDT'
      ELSE '> 100K USDT'
    END AS bucket
  FROM ton.jetton_balances
  WHERE jetton_master = '{{jetton_address}}'
    AND balance > 0
)
SELECT
  bucket,
  COUNT(*) AS holder_count,
  SUM(balance_usdt) AS total_balance,
  ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 2) AS pct_holders
FROM holder_buckets
GROUP BY bucket
ORDER BY MIN(balance_usdt);
```

### Ежедневный объём транзакций

```sql
-- Dune: ежедневный объём переводов TON за последние 30 дней
SELECT
  DATE_TRUNC('day', block_time) AS day,
  COUNT(*) AS tx_count,
  SUM(value / 1e9) AS volume_ton,
  COUNT(DISTINCT source) AS unique_senders
FROM ton.messages
WHERE block_time >= NOW() - INTERVAL '30 days'
  AND direction = 'in'
  AND value > 0
GROUP BY 1
ORDER BY 1;
```

---

## Инструменты и ресурсы

| Инструмент | URL | Назначение |
|---|---|---|
| Tonviewer | tonviewer.com | Эксплорер с аналитикой адресов |
| TON API | tonapi.io | REST API + SSE |
| TON Center | toncenter.com | JSON-RPC нода |
| Dune Analytics | dune.com | SQL-аналитика |
| TON Console | tonconsole.com | API-ключи + управление |
| re.ton | re.ton.org | Аналитика DeFi |
| GeckoTerminal | geckoterminal.com/ton | DEX-аналитика |

---

## Дополнительные ресурсы

- [TON API v2 документация](https://docs.tonconsole.com/tonapi/rest-api)
- [TON Center API](https://toncenter.com/api/v2/)
- [Dune TON таблицы](https://dune.com/docs/data-tables/ton/)
- [TON блокчейн: структура сообщений](https://docs.ton.org/develop/smart-contracts/messages)
- [ton-index-worker](https://github.com/toncenter/ton-index-worker)
