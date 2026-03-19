# Агентные паттерны транзакций на TON

Руководство по тому, как AI-агенты взаимодействуют с блокчейном TON — три модели взаимодействия, критерии выбора, примеры реализации и интеграция с MCP.

---

## Обзор: три модели взаимодействия AI-агента с блокчейном

В экосистеме TON сложились три устойчивых паттерна работы AI-агентов с блокчейном. Каждый отвечает на разные задачи и имеет свой профиль безопасности.

```
┌──────────────────────────────────────────────────────────────────┐
│           Модели AI-агент ↔ TON блокчейн                         │
│                                                                  │
│  1. Propose + Approve    2. Agentic Wallet    3. Read Only       │
│  ┌──────────────────┐   ┌────────────────┐   ┌──────────────┐   │
│  │ Агент → payload  │   │ Агент → подпись│   │ Агент → запрос│  │
│  │ Пользователь ✓   │   │ Авто-отправка  │   │ Только чтение│   │
│  │ Кошелёк → TX     │   │ Operator key   │   │ Нет TX       │   │
│  └──────────────────┘   └────────────────┘   └──────────────┘   │
└──────────────────────────────────────────────────────────────────┘
```

---

## Паттерн 1: Agent proposes, user approves (Propose + Approve)

### Описание

Агент формирует транзакцию (payload), но не может её отправить самостоятельно. Он передаёт запрос пользователю через TON Connect, пользователь видит детали в кошельке (Tonkeeper, TON Space, MyTonWallet) и принимает решение — одобрить или отклонить.

### Когда использовать

- **Стандарт для TMA** — большинство мини-приложений в Telegram
- Операции с высокой стоимостью: переводы, покупки NFT, DeFi-депозиты
- Там, где важно, что пользователь осознаёт каждую операцию
- Первый запуск продукта: создаёт доверие к приложению

### Инструменты

- `ton-connect-mcp` — MCP сервер для управления TON Connect
- `@tonconnect/ui-react` — React-компонент кнопки подключения
- `@tonconnect/sdk` — низкоуровневый SDK протокола
- `@ton/ton` — сборка transaction payload

### Поток данных

```
AI Agent
   │
   ├─ builds transaction payload (cell + params)
   │
   ▼
TMA Frontend (React)
   │
   ├─ useTonConnectUI().sendTransaction(tx)
   │
   ▼
TON Connect Protocol
   │
   ├─ deep link / QR code → Tonkeeper / TON Space
   │
   ▼
User Wallet
   │
   ├─ Shows: recipient, amount, comment, fees
   ├─ User: APPROVE or REJECT
   │
   ▼
TON Blockchain
   │
   └─ Transaction confirmed
```

### Реализация в React TMA

```typescript
import { useTonConnectUI, useTonAddress } from '@tonconnect/ui-react';
import { beginCell, toNano } from '@ton/ton';

interface AgentTransactionRequest {
  to: string;
  amount: string;  // в TON
  comment?: string;
  payload?: string; // base64 encoded cell
}

export function useAgentTransaction() {
  const [tonConnectUI] = useTonConnectUI();
  const userAddress = useTonAddress();

  const proposeTransaction = async (request: AgentTransactionRequest) => {
    if (!userAddress) {
      throw new Error('Wallet not connected');
    }

    // Строим payload если нужен (например, для jetton transfer)
    let payload: string | undefined = request.payload;

    if (request.comment && !payload) {
      const cell = beginCell()
        .storeUint(0, 32)    // op = 0 → text comment
        .storeStringTail(request.comment)
        .endCell();
      payload = cell.toBoc().toString('base64');
    }

    const transaction = {
      validUntil: Math.floor(Date.now() / 1000) + 300, // 5 минут
      messages: [
        {
          address: request.to,
          amount: toNano(request.amount).toString(),
          payload,
        },
      ],
    };

    try {
      const result = await tonConnectUI.sendTransaction(transaction);
      // result.boc — подписанная транзакция в base64
      return { success: true, boc: result.boc };
    } catch (err: any) {
      if (err?.message?.includes('User rejected')) {
        return { success: false, reason: 'rejected' };
      }
      throw err;
    }
  };

  return { proposeTransaction };
}
```

### Отслеживание транзакции после подтверждения

```typescript
import { TonClient } from '@ton/ton';
import { Cell } from '@ton/core';

async function trackTransaction(boc: string, client: TonClient) {
  // Вычисляем hash транзакции из BOC
  const cell = Cell.fromBase64(boc);
  const txHash = cell.hash().toString('hex');

  // Polling — ждём появления в блокчейне (обычно 5-15 секунд)
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 3000));

    try {
      // Проверяем через TonAPI / TonCenter
      const response = await fetch(
        `https://tonapi.io/v2/blockchain/transactions/${txHash}`
      );
      if (response.ok) {
        const tx = await response.json();
        return { confirmed: true, transaction: tx };
      }
    } catch {
      // Продолжаем ждать
    }
  }

  return { confirmed: false, reason: 'timeout' };
}
```

---

## Паттерн 2: Agent operates autonomously (Agentic Wallet)

### Описание

Агент имеет собственный operator key и может подписывать транзакции без подтверждения пользователя на каждую операцию. Пользователь сохраняет owner key для восстановления и отзыва доступа.

Подробная документация по Agentic Wallet: `guides/ton-agentic-wallets.md`

### Когда использовать

- **Торговые боты** — скорость критична, нельзя ждать подтверждения
- **Автоматические платежи** — подписки, регулярные переводы
- **DeFi-автоматизация** — rebalancing, claim rewards, compound
- **Игровые агенты** — микроплатежи в игровой экономике
- **Мониторинг + действие** — агент реагирует на рыночные события

### Инструменты

- `@ton/mcp` с поддержкой agentic wallet
- `@ton/ton` — SDK для подписи транзакций
- `@ton/crypto` — управление ключами

### Реализация

```typescript
import { WalletContractV4, internal, toNano } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';
import { TonClient4 } from '@ton/ton';

interface AgenticWalletConfig {
  operatorMnemonic: string[];  // 24 слова оператора
  network: 'mainnet' | 'testnet';
}

class AgenticWalletAgent {
  private wallet: WalletContractV4;
  private keyPair: { publicKey: Buffer; secretKey: Buffer };
  private client: TonClient4;

  async initialize(config: AgenticWalletConfig) {
    // Восстанавливаем ключевую пару из мнемоники оператора
    this.keyPair = await mnemonicToPrivateKey(config.operatorMnemonic);

    // Создаём экземпляр кошелька
    this.wallet = WalletContractV4.create({
      publicKey: this.keyPair.publicKey,
      workchain: 0,
    });

    const endpoint = config.network === 'mainnet'
      ? 'https://mainnet-v4.tonhubapi.com'
      : 'https://testnet-v4.tonhubapi.com';

    this.client = new TonClient4({ endpoint });
  }

  async sendTransaction(params: {
    to: string;
    amount: string;  // в TON
    comment?: string;
    bounce?: boolean;
  }) {
    const contract = this.client.open(this.wallet);

    // Получаем seqno для защиты от replay-атак
    const seqno = await contract.getSeqno();

    const transfer = contract.createTransfer({
      seqno,
      secretKey: this.keyPair.secretKey,
      messages: [
        internal({
          to: params.to,
          value: toNano(params.amount),
          bounce: params.bounce ?? true,
          body: params.comment || '',
        }),
      ],
    });

    await contract.send(transfer);

    // Ждём seqno+1 для подтверждения
    for (let i = 0; i < 10; i++) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const currentSeqno = await contract.getSeqno();
      if (currentSeqno > seqno) {
        return { success: true, newSeqno: currentSeqno };
      }
    }

    throw new Error('Transaction not confirmed within timeout');
  }
}
```

### Безопасность оператора

```typescript
// ПРАВИЛЬНО: operator key хранится в переменных окружения сервера
const operatorMnemonic = process.env.OPERATOR_MNEMONIC!.split(' ');

// НЕПРАВИЛЬНО: никогда не передавайте ключ в браузер
// const mnemonic = localStorage.getItem('mnemonic'); // ❌

// ПРАВИЛЬНО: ограничивайте суточный лимит расходов
const DAILY_LIMIT_TON = 10;
let dailySpent = 0;

async function safeTransfer(amount: string) {
  const amountNum = parseFloat(amount);
  if (dailySpent + amountNum > DAILY_LIMIT_TON) {
    throw new Error(`Daily limit exceeded: ${dailySpent}/${DAILY_LIMIT_TON} TON`);
  }
  dailySpent += amountNum;
  // ... выполняем транзакцию
}
```

---

## Паттерн 3: Agent reads only (Data Access)

### Описание

Агент не подписывает транзакции — только читает данные блокчейна: балансы, историю, состояние смарт-контрактов, NFT, jetton-балансы. Используется для аналитики, мониторинга, информационных ботов.

### Когда использовать

- **Portfolio tracker** — отслеживание активов пользователя
- **Analytics bot** — анализ DeFi-протоколов
- **Price monitor** — мониторинг цен на DEX
- **Notification agent** — уведомления о транзакциях
- **Research tools** — исследование блокчейна

### Инструменты

- `ton-api-mcp` — MCP сервер для TonAPI
- `tonapi.io` REST API — полный доступ к данным
- `toncenter.com` API — альтернативный источник
- `@ton/ton` TonClient — прямые запросы к узлам

### Реализация

```typescript
import { TonApiClient } from '@ton-api/client';

const tonapi = new TonApiClient({
  baseUrl: 'https://tonapi.io',
  apiKey: process.env.TONAPI_KEY,
});

// Получить все активы кошелька
async function getWalletPortfolio(address: string) {
  const [account, jettons, nfts] = await Promise.all([
    tonapi.accounts.getAccount(address),
    tonapi.accounts.getAccountJettonsBalances(address),
    tonapi.accounts.getAccountNftItems(address),
  ]);

  return {
    tonBalance: account.balance / 1e9,
    jettons: jettons.balances.map(j => ({
      symbol: j.jetton.symbol,
      balance: Number(j.balance) / Math.pow(10, j.jetton.decimals),
    })),
    nftCount: nfts.nftItems.length,
  };
}
```

---

## Таблица выбора паттерна

| Сценарий | Паттерн | Причина |
|----------|---------|---------|
| Платёж пользователя в TMA | Propose + Approve | Пользователь контролирует средства |
| Торговый бот | Agentic Wallet | Скорость, автоматизация |
| Трекер портфеля | Read Only | Транзакции не нужны |
| DeFi-автоматизация | Agentic Wallet | Время-критичные операции |
| NFT маркетплейс | Propose + Approve | Высокая стоимость транзакций |
| Аналитика on-chain | Read Only | Только данные |
| Подписной сервис | Agentic Wallet | Регулярные платежи без взаимодействия |
| Игровые микроплатежи | Agentic Wallet | Частые мелкие транзакции |
| Мультиподпись DAO | Propose + Approve | Требуется согласование |

---

## Соображения безопасности по каждому паттерну

### Propose + Approve

**Достоинства:**
- Пользователь видит каждую транзакцию
- Агент никогда не имеет доступа к ключам
- Стандартная модель безопасности кошелька

**Риски и митигация:**
- Фишинг — агент может предложить вредоносную транзакцию. **Митигация:** всегда показывай пользователю детали транзакции в UI перед запросом.
- Манипуляция payload — подмена адреса получателя. **Митигация:** валидация адреса на стороне TMA перед отправкой в TON Connect.

### Agentic Wallet

**Достоинства:**
- Полная автономность
- Пользователь сохраняет контроль через owner key

**Риски и митигация:**
- Компрометация operator key — агент может потерять доступ к средствам. **Митигация:** храни ключи в HSM или secure vault, ротируй ключи.
- Неограниченные расходы. **Митигация:** устанавливай дневные/месячные лимиты на уровне контракта или сервиса.
- Ошибки агента. **Митигация:** двойная проверка адресов, dry run при возможности.

### Read Only

**Достоинства:**
- Нулевой финансовый риск
- Можно передавать API-ключи с ограниченным доступом

**Риски и митигация:**
- Утечка данных пользователя. **Митигация:** не логируй адреса и балансы.
- Rate limiting. **Митигация:** кэшируй ответы, используй платный API-ключ.

---

## Интеграция с MCP

### Как MCP-инструменты соотносятся с паттернами

MCP (Model Context Protocol) позволяет AI-агентам вызывать инструменты для работы с блокчейном. Каждый паттерн имеет свой набор MCP-серверов.

**Паттерн 1 (Propose + Approve):**
```
Agent → ton-connect-mcp → TON Connect → User Wallet → TON
```

**Паттерн 2 (Agentic Wallet):**
```
Agent → @ton/mcp (agentic) → Operator Key → TON
```

**Паттерн 3 (Read Only):**
```
Agent → ton-api-mcp → TonAPI → TON
```

### Конфигурация `.mcp.json` для Propose + Approve

```json
{
  "mcpServers": {
    "ton-connect": {
      "command": "npx",
      "args": ["-y", "ton-connect-mcp"],
      "env": {
        "TON_CONNECT_MANIFEST_URL": "https://yourapp.com/tonconnect-manifest.json",
        "WALLET_CONNECT_PROJECT_ID": "your-project-id"
      }
    },
    "ton-api": {
      "command": "npx",
      "args": ["-y", "ton-api-mcp"],
      "env": {
        "TONAPI_KEY": "your-tonapi-key",
        "NETWORK": "mainnet"
      }
    }
  }
}
```

### Конфигурация `.mcp.json` для Agentic Wallet

```json
{
  "mcpServers": {
    "ton-agentic": {
      "command": "npx",
      "args": ["-y", "@ton/mcp"],
      "env": {
        "OPERATOR_MNEMONIC": "word1 word2 ... word24",
        "NETWORK": "mainnet",
        "DAILY_LIMIT_TON": "10",
        "TON_API_KEY": "your-key"
      }
    }
  }
}
```

### Конфигурация `.mcp.json` для Read Only

```json
{
  "mcpServers": {
    "ton-api": {
      "command": "npx",
      "args": ["-y", "ton-api-mcp"],
      "env": {
        "TONAPI_KEY": "your-tonapi-key",
        "NETWORK": "mainnet",
        "READ_ONLY": "true"
      }
    }
  }
}
```

### Доступные MCP-инструменты по паттернам

| Инструмент | Паттерн | Описание |
|------------|---------|----------|
| `ton_connect_request` | Propose + Approve | Запрос транзакции через TON Connect |
| `ton_send_transaction` | Agentic Wallet | Автономная отправка транзакции |
| `ton_get_balance` | Read Only / All | Получить баланс адреса |
| `ton_get_transactions` | Read Only / All | История транзакций |
| `ton_get_jetton_balance` | Read Only / All | Баланс jetton |
| `ton_get_nfts` | Read Only / All | NFT кошелька |
| `ton_run_get_method` | Read Only / All | Запрос get-метода контракта |
| `ton_decode_message` | Read Only / All | Декодирование сообщения |

---

## Пример: комбинирование паттернов в одном TMA

Реальные приложения часто используют несколько паттернов одновременно.

```typescript
// DeFi Dashboard TMA — три паттерна в одном приложении

// 1. READ ONLY — загружаем данные при открытии
async function loadDashboard(userAddress: string) {
  const portfolio = await readOnlyAgent.getPortfolio(userAddress);
  const prices = await readOnlyAgent.getDexPrices();
  return { portfolio, prices };
}

// 2. PROPOSE + APPROVE — пользователь делает депозит
async function userDeposit(amount: string) {
  const payload = buildDepositPayload(amount);
  await proposeApproveAgent.proposeTransaction({
    to: DEFI_CONTRACT_ADDRESS,
    amount,
    payload,
  });
}

// 3. AGENTIC WALLET — бот автоматически собирает награды
async function autoCompoundRewards() {
  const rewards = await readOnlyAgent.getPendingRewards();
  if (rewards > MIN_COMPOUND_AMOUNT) {
    await agenticWalletAgent.sendTransaction({
      to: DEFI_CONTRACT_ADDRESS,
      amount: '0.05',  // gas
      comment: 'compound',
    });
  }
}
```

---

## Частые ошибки при выборе паттерна

1. **Agentic Wallet для разовых платежей** — избыточно, создаёт ненужные риски. Используй Propose + Approve.

2. **Propose + Approve для высокочастотных операций** — пользователь быстро устанет подтверждать. Используй Agentic Wallet с лимитами.

3. **Read Only без кэширования** — быстро упрёшься в rate limits API. Добавь Redis или in-memory кэш.

4. **Не проверять seqno** при Agentic Wallet — транзакции могут потеряться или задублироваться. Всегда отслеживай seqno.

5. **Хранить operator mnemonic в коде** — катастрофическая ошибка безопасности. Только env vars или secrets manager.

---

## Ссылки и связанные материалы

- `guides/ton-agentic-wallets.md` — детальное руководство по Agentic Wallet
- `guides/ton-connect.md` — подключение кошелька через TON Connect
- `guides/ton-transaction-tracking.md` — отслеживание транзакций
- `reference/ton-sdk.md` — @ton/ton SDK справочник
- `reference/ton-apis.md` — TonAPI и TonCenter API
- TON Connect Protocol: https://docs.ton.org/develop/dapps/ton-connect/overview
- TonAPI Docs: https://docs.tonconsole.com/tonapi
