# Agentic Wallets на TON: Руководство

## Что такое Agentic Wallets

**Agentic Wallet** — это смарт-контракт кошелёк на блокчейне TON, специально разработанный для управления AI-агентами. Он позволяет автономным агентам подписывать и отправлять транзакции без необходимости получать одобрение пользователя на каждую операцию.

Ключевое свойство: кошелёк реализован как **NFT-контракт** (по стандарту TEP-62), что даёт удобный способ управления коллекцией дочерних кошельков, отслеживания через маркетплейсы и инструменты TON.

### Зачем это нужно

AI-агенты, работающие с DeFi, торговыми ботами, игровыми экономиками или платёжными системами, должны выполнять транзакции автономно:

- Торговый бот не может ждать, пока пользователь подтвердит каждую сделку
- Агент по управлению портфелем должен реагировать на рыночные условия в реальном времени
- Игровой агент должен обрабатывать микроплатежи без задержек
- Платёжный процессор должен работать 24/7 без участия человека

Обычные подходы (хранить мнемонику, использовать кастодиальный сервис) небезопасны или противоречат принципу самохранения. Agentic Wallet решает эту проблему.

---

## Архитектура: двухключевая модель

Agentic Wallet использует **двухключевую систему управления**:

```
┌─────────────────────────────────────────────────────┐
│              Agentic Wallet (NFT-контракт)           │
│                                                      │
│  ┌─────────────────────┐  ┌────────────────────────┐ │
│  │   Owner Key (владелец) │  │  Operator Key (агент)  │ │
│  │                     │  │                        │ │
│  │ - Восстановление    │  │ - Подпись транзакций   │ │
│  │ - Отзыв доступа     │  │ - Автономные операции  │ │
│  │ - Смена оператора   │  │ - Работа в рамках      │ │
│  │ - Полный контроль   │  │   ограничений контракта│ │
│  └─────────────────────┘  └────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

### Owner Key (ключ владельца)

- Принадлежит **пользователю/владельцу** кошелька
- Хранится у пользователя, никогда не передаётся агенту
- Используется для: отзыва оператора, смены ключа оператора, восстановления доступа
- Не участвует в повседневных операциях агента

### Operator Key (ключ оператора)

- Принадлежит **AI-агенту**
- Передаётся агенту при настройке
- Используется для: подписи транзакций, выполнения операций
- Может быть отозван владельцем в любой момент
- Работает только в рамках ограничений смарт-контракта

### Модель безопасности самохранения

Agentic Wallet — это **некастодиальное решение**:

- Смарт-контракт развёрнут в блокчейне TON
- Никакая третья сторона не имеет доступа к средствам
- Пользователь всегда сохраняет полный контроль через owner key
- Агент не получает мнемонику или seed-фразу
- При компрометации operator key — владелец просто его ротирует

---

## Настройка Agentic Wallet

### 1. Генерация ключевой пары оператора

Агент генерирует Ed25519 ключевую пару для подписи транзакций:

```typescript
import { mnemonicNew, mnemonicToPrivateKey } from "@ton/crypto";

async function generateOperatorKeypair() {
  // Генерация новой мнемоники (24 слова)
  const mnemonic = await mnemonicNew(24);

  // Получение ключевой пары из мнемоники
  const keyPair = await mnemonicToPrivateKey(mnemonic);

  return {
    mnemonic, // Хранить безопасно! Это резервная копия
    publicKey: keyPair.publicKey, // Передать в dashboard
    secretKey: keyPair.secretKey, // Хранить у агента
  };
}

// Альтернативно — прямая генерация Ed25519
import { KeyPair, getSecureRandomBytes } from "@ton/crypto";
import nacl from "tweetnacl";

async function generateRawKeypair(): Promise<KeyPair> {
  const seed = await getSecureRandomBytes(32);
  const pair = nacl.sign.keyPair.fromSeed(seed);
  return {
    publicKey: Buffer.from(pair.publicKey),
    secretKey: Buffer.from(pair.secretKey),
  };
}
```

### 2. Развёртывание через Dashboard

Перейдите на [agentic-wallets-dashboard.vercel.app](https://agentic-wallets-dashboard.vercel.app):

1. Подключите TON-кошелёк (через TON Connect)
2. Нажмите "Create Agentic Wallet"
3. Введите публичный ключ оператора (hex-строка)
4. Подтвердите транзакцию развёртывания
5. Запишите адрес развёрнутого кошелька

**Адрес коллекции (mainnet):** `EQByQ19qvWxW7VibSbGEgZiYMqilHY5y1a_eeSL2VaXhfy07`

### 3. Передача ключа агенту

После развёртывания агент получает:
- Адрес своего agentic wallet
- Приватный ключ оператора (secretKey)
- Адрес коллекции для валидации

```typescript
// Конфигурация агента
const AGENT_CONFIG = {
  walletAddress: "EQ...", // Адрес agentic wallet
  collectionAddress: "EQByQ19qvWxW7VibSbGEgZiYMqilHY5y1a_eeSL2VaXhfy07",
  operatorSecretKey: process.env.OPERATOR_SECRET_KEY!, // Из env
};
```

---

## Отправка транзакций агентом

### Подключение к кошельку

```typescript
import { TonClient, WalletContractV4, internal } from "@ton/ton";
import { mnemonicToPrivateKey } from "@ton/crypto";

const client = new TonClient({
  endpoint: "https://toncenter.com/api/v2/jsonRPC",
  apiKey: process.env.TON_API_KEY,
});

// Загрузка ключа оператора из переменной окружения
async function loadOperatorWallet(secretKeyHex: string) {
  const secretKey = Buffer.from(secretKeyHex, "hex");
  const publicKey = secretKey.slice(32); // Ed25519: последние 32 байта = публичный ключ

  // Для Agentic Wallet используется специальный интерфейс
  // (не стандартный WalletContractV4)
  const agenticWallet = client.open(
    AgenticWallet.createFromAddress(Address.parse(AGENT_CONFIG.walletAddress))
  );

  return { agenticWallet, secretKey, publicKey };
}
```

### Отправка TON

```typescript
import { Address, toNano, beginCell, internal } from "@ton/ton";

async function sendTon(
  toAddress: string,
  amount: string, // в TON, например "1.5"
  comment?: string
) {
  const { agenticWallet, secretKey } = await loadOperatorWallet(
    process.env.OPERATOR_SECRET_KEY!
  );

  const seqno = await agenticWallet.getSeqno();

  const body = comment
    ? beginCell().storeUint(0, 32).storeStringTail(comment).endCell()
    : undefined;

  await agenticWallet.sendTransfer({
    seqno,
    secretKey,
    messages: [
      internal({
        to: Address.parse(toAddress),
        value: toNano(amount),
        body,
      }),
    ],
  });

  console.log(`Транзакция отправлена. Seqno: ${seqno}`);
}
```

### Отправка Jetton (токенов)

```typescript
import { JettonMaster, JettonWallet } from "@ton/ton";
import { beginCell, Address, toNano } from "@ton/ton";

async function sendJetton(
  jettonMasterAddress: string,
  toAddress: string,
  amount: bigint, // в наименьших единицах
  comment?: string
) {
  const { agenticWallet, secretKey } = await loadOperatorWallet(
    process.env.OPERATOR_SECRET_KEY!
  );

  // Получить адрес Jetton-кошелька агента
  const jettonMaster = client.open(
    JettonMaster.create(Address.parse(jettonMasterAddress))
  );

  const agentJettonWalletAddress = await jettonMaster.getWalletAddress(
    Address.parse(AGENT_CONFIG.walletAddress)
  );

  const agentJettonWallet = client.open(
    JettonWallet.create(agentJettonWalletAddress)
  );

  const forwardPayload = comment
    ? beginCell().storeUint(0, 32).storeStringTail(comment).endCell()
    : beginCell().endCell();

  const transferBody = beginCell()
    .storeUint(0xf8a7ea5, 32) // transfer op
    .storeUint(0, 64) // query_id
    .storeCoins(amount) // jetton amount
    .storeAddress(Address.parse(toAddress)) // destination
    .storeAddress(Address.parse(AGENT_CONFIG.walletAddress)) // response destination
    .storeBit(0) // no custom payload
    .storeCoins(toNano("0.01")) // forward_ton_amount
    .storeBit(0) // forward payload inline
    .storeSlice(forwardPayload.beginParse())
    .endCell();

  const seqno = await agenticWallet.getSeqno();

  await agenticWallet.sendTransfer({
    seqno,
    secretKey,
    messages: [
      internal({
        to: agentJettonWalletAddress,
        value: toNano("0.05"),
        body: transferBody,
      }),
    ],
  });
}
```

---

## Дочерние кошельки (Sub-wallets)

### Концепция иерархии кошельков

Root Agentic Wallet может деплоить **дочерние кошельки** для изоляции задач и средств:

```
Root Agentic Wallet (EQByQ19...)
├── Sub-wallet #1: Торговый бот (DEX операции)
├── Sub-wallet #2: Платёжный процессор
├── Sub-wallet #3: Игровая экономика
└── Sub-wallet #4: Стейкинг/DeFi
```

Каждый дочерний кошелёк:
- Имеет собственный адрес в блокчейне
- Может иметь отдельный operator key (или наследовать от root)
- Изолирует риски: компрометация одного не затрагивает остальные
- Реализован как NFT-айтем коллекции

### Деплой дочернего кошелька

```typescript
import { Address, toNano, beginCell } from "@ton/ton";

async function deploySubWallet(
  parentWallet: AgenticWallet,
  subOperatorPublicKey: Buffer, // Ed25519 публичный ключ для дочернего кошелька
  secretKey: Buffer
) {
  const seqno = await parentWallet.getSeqno();

  // TEP-64 метаданные для дочернего кошелька
  const metadata = buildSubWalletMetadata({
    name: "Trading Bot Sub-wallet",
    description: "Isolated wallet for DEX trading operations",
    image: "https://example.com/bot-avatar.png",
  });

  // Данные для деплоя нового NFT-айтема (дочернего кошелька)
  const deployBody = beginCell()
    .storeUint(1, 32) // deploy_sub_wallet op
    .storeUint(0, 64) // query_id
    .storeBuffer(subOperatorPublicKey) // 32 байта публичного ключа
    .storeRef(metadata) // TEP-64 метаданные
    .endCell();

  await parentWallet.sendTransfer({
    seqno,
    secretKey,
    messages: [
      internal({
        to: Address.parse(AGENT_CONFIG.collectionAddress),
        value: toNano("0.1"), // комиссия за деплой
        body: deployBody,
      }),
    ],
  });

  console.log("Дочерний кошелёк деплоится...");
}

function buildSubWalletMetadata(params: {
  name: string;
  description: string;
  image?: string;
}) {
  // TEP-64: Snake format метаданные
  return beginCell()
    .storeUint(0x00, 8) // snake format prefix
    .storeStringRefTail(
      JSON.stringify({
        name: params.name,
        description: params.description,
        image: params.image,
      })
    )
    .endCell();
}
```

---

## Ротация ключей (Key Rotation)

### Когда нужна ротация

- Подозрение на компрометацию operator key
- Плановая смена ключей по политике безопасности
- Передача управления другому агенту
- Обновление агентской инфраструктуры

### Важно: адрес кошелька не меняется

При ротации operator key адрес agentic wallet остаётся **неизменным**. Смена прозрачна для внешних отправителей.

### Процесс ротации

```
1. Генерация новой ключевой пары оператора
        ↓
2. Отправка транзакции смены ключа (от owner key)
        ↓
3. On-chain подтверждение (1 блок ~5 сек)
        ↓
4. Старый operator key деактивирован
        ↓
5. Новый агент использует новый operator key
```

### Код ротации ключа

```typescript
import { mnemonicToPrivateKey, mnemonicNew } from "@ton/crypto";
import { WalletContractV4, TonClient, Address, toNano } from "@ton/ton";

async function rotateOperatorKey(
  ownerMnemonic: string[], // мнемоника ВЛАДЕЛЬЦА (не агента!)
  agenticWalletAddress: string,
  newOperatorPublicKey: Buffer
) {
  // Загружаем ключ ВЛАДЕЛЬЦА для авторизации смены
  const ownerKeyPair = await mnemonicToPrivateKey(ownerMnemonic);
  const ownerWallet = client.open(
    WalletContractV4.create({
      workchain: 0,
      publicKey: ownerKeyPair.publicKey,
    })
  );

  const agenticWallet = client.open(
    AgenticWallet.createFromAddress(Address.parse(agenticWalletAddress))
  );

  // Транзакция смены оператора — подписывается OWNER ключом
  const rotateBody = beginCell()
    .storeUint(0x4, 32) // rotate_operator op
    .storeUint(Date.now(), 64) // query_id (timestamp)
    .storeBuffer(newOperatorPublicKey) // новый публичный ключ оператора
    .endCell();

  const seqno = await ownerWallet.getSeqno();

  await ownerWallet.sendTransfer({
    seqno,
    secretKey: ownerKeyPair.secretKey,
    messages: [
      internal({
        to: Address.parse(agenticWalletAddress),
        value: toNano("0.02"),
        body: rotateBody,
      }),
    ],
  });

  console.log(
    "Запрос на ротацию ключа отправлен. Ожидание подтверждения..."
  );

  // Ожидание подтверждения
  await waitForSeqnoIncrease(ownerWallet, seqno);
  console.log("Ключ успешно ротирован!");
}

async function waitForSeqnoIncrease(wallet: any, seqno: number) {
  let currentSeqno = seqno;
  while (currentSeqno === seqno) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    currentSeqno = await wallet.getSeqno();
  }
}
```

---

## Отзыв доступа оператора

Владелец может в любой момент отозвать доступ агента:

```typescript
async function revokeOperatorAccess(
  ownerMnemonic: string[],
  agenticWalletAddress: string
) {
  const ownerKeyPair = await mnemonicToPrivateKey(ownerMnemonic);
  const ownerWallet = client.open(
    WalletContractV4.create({
      workchain: 0,
      publicKey: ownerKeyPair.publicKey,
    })
  );

  // op: revoke_operator (установить нулевой ключ)
  const revokeBody = beginCell()
    .storeUint(0x5, 32) // revoke_operator op
    .storeUint(Date.now(), 64)
    .endCell();

  const seqno = await ownerWallet.getSeqno();

  await ownerWallet.sendTransfer({
    seqno,
    secretKey: ownerKeyPair.secretKey,
    messages: [
      internal({
        to: Address.parse(agenticWalletAddress),
        value: toNano("0.02"),
        body: revokeBody,
      }),
    ],
  });

  console.log("Доступ оператора отозван.");
}
```

---

## Интеграция с @ton/mcp

Пакет `@ton/mcp` предоставляет MCP-инструменты для работы с Agentic Wallets в Claude/AI-агентах:

```typescript
// В MCP-сервере
import { AgenticWalletTool } from "@ton/mcp";

const agenticTool = new AgenticWalletTool({
  walletAddress: process.env.AGENTIC_WALLET_ADDRESS!,
  operatorSecretKey: process.env.OPERATOR_SECRET_KEY!,
  network: "mainnet",
});

// Инструменты доступны агенту через MCP
// - send_ton: отправка TON
// - send_jetton: отправка токенов
// - get_balance: получение баланса
// - deploy_sub_wallet: деплой дочернего кошелька
```

### Переменные окружения

```bash
# .env для агента
AGENTIC_WALLET_ADDRESS=EQ...         # Адрес agentic wallet
OPERATOR_SECRET_KEY=hex_string...    # Приватный ключ оператора (64 байта hex)
COLLECTION_ADDRESS=EQByQ19qvWxW7VibSbGEgZiYMqilHY5y1a_eeSL2VaXhfy07
TON_NETWORK=mainnet                   # или testnet
TON_API_KEY=your_toncenter_api_key   # Опционально, для rate limits
```

---

## Кейсы использования

### Торговый бот (DEX Arbitrage)

```typescript
class ArbitrageAgent {
  private wallet: AgenticWallet;

  async executeTrade(
    fromToken: string,
    toToken: string,
    amount: bigint
  ): Promise<void> {
    // Агент самостоятельно выполняет своп без подтверждения пользователя
    const swapParams = await this.calculateOptimalSwap(fromToken, toToken, amount);

    if (swapParams.profitBps > 50) { // Только если прибыль > 0.5%
      await this.wallet.executeSwap(swapParams);
      console.log(`Сделка выполнена: ${swapParams.profit} TON прибыль`);
    }
  }
}
```

### Платёжный процессор

```typescript
class PaymentProcessor {
  async processPayment(invoice: Invoice): Promise<void> {
    // Автоматическая обработка платежей без участия человека
    await this.agenticWallet.sendJetton({
      to: invoice.merchantAddress,
      amount: invoice.amount,
      jettonMaster: USDT_MASTER,
      comment: `Invoice #${invoice.id}`,
    });
  }
}
```

### Игровая экономика

```typescript
class GameEconomyAgent {
  async rewardPlayer(
    playerAddress: string,
    rewardAmount: bigint
  ): Promise<void> {
    // Автоматические награды игрокам
    await this.subWallet.sendJetton({
      to: playerAddress,
      amount: rewardAmount,
      jettonMaster: GAME_TOKEN_MASTER,
      comment: "Game reward",
    });
  }
}
```

---

## Безопасность

### Что агент МОЖЕТ делать

- Отправлять транзакции в рамках баланса кошелька
- Взаимодействовать со смарт-контрактами (DEX, DeFi)
- Деплоить дочерние кошельки (если разрешено контрактом)
- Получать TON и Jettons

### Что агент НЕ МОЖЕТ делать

- Изменить owner key (только владелец)
- Передать контроль над кошельком третьей стороне
- Работать за пределами ограничений смарт-контракта
- Получить мнемонику/seed-фразу владельца

### Рекомендации

1. **Лимиты операций:** Настройте daily/per-transaction лимиты на уровне контракта
2. **Whitelist адресов:** Ограничьте список адресов, на которые агент может отправлять средства
3. **Мониторинг:** Отслеживайте транзакции через TON API
4. **Изоляция:** Используйте отдельный sub-wallet для каждого агента/задачи
5. **Ротация:** Регулярно меняйте operator key по расписанию

---

## Ссылки

- **Dashboard:** https://agentic-wallets-dashboard.vercel.app
- **Адрес коллекции:** `EQByQ19qvWxW7VibSbGEgZiYMqilHY5y1a_eeSL2VaXhfy07`
- **TON Connect Kit:** https://docs.ton.org/develop/dapps/ton-connect/overview
- **TEP-62 (NFT Standard):** https://github.com/ton-blockchain/TEPs/blob/master/text/0062-nft-standard.md
- **TEP-64 (Token Data Standard):** https://github.com/ton-blockchain/TEPs/blob/master/text/0064-token-data-standard.md
- **@ton/crypto:** https://www.npmjs.com/package/@ton/crypto
