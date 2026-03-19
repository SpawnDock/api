# Платёжные каналы на TON (Payment Channels)

## Что такое платёжные каналы

**Платёжный канал** (Payment Channel) — это механизм для проведения множества транзакций между двумя сторонами **вне блокчейна** (off-chain), с финальным расчётом непосредственно в блокчейне. Обе стороны открывают канал, внося депозит в смарт-контракт, затем обмениваются подписанными обновлениями состояния напрямую (без участия блокчейна), и закрывают канал, публикуя финальное состояние.

Этот подход реализует **Layer 2** масштабирование поверх TON, позволяя проводить тысячи микро-транзакций в секунду с нулевой комиссией за каждую.

### Сравнение: on-chain vs payment channel

| Параметр | On-chain транзакция | Payment Channel |
|----------|---------------------|-----------------|
| Скорость | 5–15 секунд | Моментально |
| Комиссия | 0.003–0.02 TON | 0 (только открытие/закрытие) |
| Лимит TPS | ~100 tx/с (на шард) | Не ограничен |
| Участники | Любые | Только открывшие канал |
| Блокчейн | Каждая транзакция | Только открытие и закрытие |

---

## Как работают платёжные каналы на TON

### Жизненный цикл канала

```
1. Открытие (on-chain)
   Alice + Bob → депозит TON → Storage Contract
   [Alice: 10 TON, Bob: 10 TON]

2. Off-chain транзакции (мгновенно, бесплатно)
   Alice → Bob: 1 TON  (подписанный state update)
   Bob → Alice: 0.5 TON
   Alice → Bob: 0.3 TON
   ... тысячи транзакций ...

3. Совместное закрытие (on-chain)
   Alice + Bob → cooperative_close → Contract
   [Alice: 9.2 TON, Bob: 10.8 TON]
   Каждый получает свой финальный баланс
```

### Структура состояния

Каждое off-chain обновление — это **подписанное сообщение** с новыми балансами:

```typescript
interface ChannelState {
  balanceA: bigint;    // баланс Alice
  balanceB: bigint;    // баланс Bob
  seqnoA: bigint;      // счётчик транзакций от Alice
  seqnoB: bigint;      // счётчик транзакций от Bob
  signatureA?: Buffer; // подпись Alice под этим состоянием
  signatureB?: Buffer; // подпись Bob под этим состоянием
}
```

Каждая сторона хранит **актуальное состояние** с обеими подписями — это её доказательство права на финальный баланс.

### Полу-канал (Semi-channel)

В TON используется концепция **semi-channel**: у каждого участника есть своя "половина" канала с собственным seqno:

```
Канал Alice ↔ Bob
├── Semi-channel A (Alice → Bob)
│   seqno: 42, sent: 5 TON
│   Подпись Bob (подтверждает что Bob видел seqno=42)
└── Semi-channel B (Bob → Alice)
    seqno: 31, sent: 2 TON
    Подпись Alice (подтверждает что Alice видела seqno=31)
```

---

## Архитектура смарт-контракта

### Payment Channel Contract (FunC)

Контракт хранит состояние обоих участников и управляет жизненным циклом:

```func
;; Структура данных канала
;; channel_id: uint64    - уникальный ID канала
;; status: uint8         - 0=uninit, 1=open, 2=closing, 3=closed
;; key_A: uint256        - публичный ключ Alice
;; key_B: uint256        - публичный ключ Bob
;; balance_A: coins      - баланс Alice
;; balance_B: coins      - баланс Bob
;; min_A: coins          - минимальная гарантия Alice
;; min_B: coins          - минимальная гарантия Bob
;; init_timeout: uint32  - таймаут инициализации
;; close_timeout: uint32 - таймаут закрытия/challenge
;; commit_A: uint64      - seqno полу-канала A
;; commit_B: uint64      - seqno полу-канала B
```

### Операции контракта

#### init_channel

Инициализация канала при открытии:

```func
;; op::init_channel = 0x42d8d4f7
;; Оба участника вносят депозит, контракт активируется
() init_channel(int channel_id, int is_A, int min_A, int min_B,
                int init_timeout, int channel_state) impure {
    ;; Проверяем подписи обоих участников
    ;; Записываем балансы
    ;; Статус → open
}
```

#### cooperative_close

Совместное закрытие — обе стороны согласны с финальным состоянием:

```func
;; op::cooperative_close = 0x521c2537
;; Требует подписи обоих участников
;; Немедленно распределяет средства
() cooperative_close(slice msg_body) impure {
    ;; Проверяем подписи A и B
    ;; Распределяем balance_A и balance_B
    ;; Уничтожаем контракт
}
```

#### cooperative_commit

Обновление состояния с согласия обеих сторон (без закрытия):

```func
;; op::cooperative_commit = 0x7a9bd8a2
;; Фиксирует промежуточное состояние в блокчейне
;; Полезно для "чекпоинтов"
() cooperative_commit(slice msg_body) impure {
    ;; Проверяем подписи A и B
    ;; Обновляем seqno_A, seqno_B в хранилище
}
```

#### start_uncooperative_close

Принудительное закрытие (если партнёр не отвечает):

```func
;; op::start_uncooperative_close = 0x09e22a89
;; Запускает challenge period
() start_uncooperative_close(slice msg_body) impure {
    ;; Проверяем подпись инициатора
    ;; Публикуем последнее известное состояние
    ;; Статус → closing
    ;; Устанавливаем deadline для challenge
}
```

#### challenge_quarantined_state

Оспаривание опубликованного состояния:

```func
;; op::challenge_quarantined_state = 0x9f71d8f3
;; Позволяет предоставить более актуальное состояние
() challenge_quarantined_state(slice msg_body) impure {
    ;; Проверяем что seqno нового состояния > опубликованного
    ;; Заменяем "карантинное" состояние на более актуальное
    ;; Перезапускаем challenge period
}
```

#### settle_conditionals

Выполнение условных платежей (HTLC и т.п.):

```func
;; op::settle_conditionals = 0x7bcd1f4e
;; Выполняет условные переводы по истечении challenge period
```

#### finish_uncooperative_close

Финализация принудительного закрытия после таймаута:

```func
;; op::finish_uncooperative_close = 0x25432a91
;; Вызывается после окончания challenge period
;; Распределяет средства по последнему состоянию
```

---

## Реализация

### Официальный репозиторий

- **ton-blockchain/payment-channels**: https://github.com/ton-blockchain/payment-channels
- Содержит FunC-контракт, тесты, TypeScript-обёртку
- Контракт задеплоен в mainnet и testnet

### Установка TypeScript SDK

```bash
npm install ton-payment-channels @ton/ton @ton/crypto
```

### Открытие канала

```typescript
import { TonClient, WalletContractV4, toNano } from "@ton/ton";
import { mnemonicToPrivateKey } from "@ton/crypto";
import { PaymentChannel, ChannelConfig } from "ton-payment-channels";

async function openPaymentChannel(
  mnemonicA: string[],
  mnemonicB: string[],
  depositA: bigint,
  depositB: bigint
) {
  const client = new TonClient({
    endpoint: "https://toncenter.com/api/v2/jsonRPC",
    apiKey: process.env.TON_API_KEY,
  });

  const keysA = await mnemonicToPrivateKey(mnemonicA);
  const keysB = await mnemonicToPrivateKey(mnemonicB);

  const channelConfig: ChannelConfig = {
    channelId: BigInt(Math.floor(Math.random() * 2 ** 32)),
    addressA: WalletContractV4.create({ publicKey: keysA.publicKey, workchain: 0 }).address,
    addressB: WalletContractV4.create({ publicKey: keysB.publicKey, workchain: 0 }).address,
    initBalanceA: depositA,
    initBalanceB: depositB,
    closeTimeout: 3600, // 1 час на challenge period
    initTimeout: 60,    // 1 минута на инициализацию
  };

  const channel = PaymentChannel.create(channelConfig);
  const contractAddress = channel.address;

  console.log("Channel contract address:", contractAddress.toString());
  console.log("Channel ID:", channelConfig.channelId.toString());

  // Alice вносит депозит
  const walletA = client.open(
    WalletContractV4.create({ publicKey: keysA.publicKey, workchain: 0 })
  );

  await walletA.sendTransfer({
    secretKey: keysA.secretKey,
    seqno: await walletA.getSeqno(),
    messages: [
      {
        info: { type: "internal", dest: contractAddress, value: depositA + toNano("0.05") },
        body: channel.createInitMessage(keysA.secretKey, true), // isA = true
      },
    ],
  });

  return { channel, contractAddress };
}
```

### Off-chain транзакция: подписание обновления состояния

```typescript
import { ChannelState } from "ton-payment-channels";
import { sign } from "@ton/crypto";

// Формирование и подписание обновления состояния
async function createStateUpdate(
  channelId: bigint,
  balanceA: bigint,
  balanceB: bigint,
  seqnoA: bigint,
  seqnoB: bigint,
  privateKey: Buffer
): Promise<{ state: ChannelState; signature: Buffer }> {
  // Сериализуем состояние в байты для подписи
  const stateCell = PaymentChannel.channelStateToCell({
    balanceA,
    balanceB,
    seqnoA,
    seqnoB,
  });

  const stateHash = stateCell.hash();
  const signature = sign(stateHash, privateKey);

  return {
    state: { balanceA, balanceB, seqnoA, seqnoB },
    signature,
  };
}

// Пример: Alice отправляет 1 TON Bob'у
async function aliceSendsToBob(
  currentState: ChannelState,
  amount: bigint,
  alicePrivateKey: Buffer,
  bobPrivateKey: Buffer
) {
  const newState: ChannelState = {
    ...currentState,
    balanceA: currentState.balanceA - amount,
    balanceB: currentState.balanceB + amount,
    seqnoA: currentState.seqnoA + 1n,
    seqnoB: currentState.seqnoB,
  };

  // Alice подписывает новое состояние
  const { signature: sigA } = await createStateUpdate(
    channelId,
    newState.balanceA,
    newState.balanceB,
    newState.seqnoA,
    newState.seqnoB,
    alicePrivateKey
  );

  // Alice отправляет {newState, sigA} Bob'у через любой транспорт (WebSocket, HTTP)
  // Bob проверяет подпись и подписывает со своей стороны
  const { signature: sigB } = await createStateUpdate(
    channelId,
    newState.balanceA,
    newState.balanceB,
    newState.seqnoA,
    newState.seqnoB,
    bobPrivateKey
  );

  // Теперь у обоих есть состояние с обеими подписями
  return { ...newState, signatureA: sigA, signatureB: sigB };
}
```

### Совместное закрытие канала

```typescript
async function cooperativeClose(
  channel: PaymentChannel,
  finalState: ChannelState & { signatureA: Buffer; signatureB: Buffer },
  walletA: OpenedContract<WalletContractV4>,
  secretKeyA: Buffer
) {
  // Создаём сообщение cooperative_close
  const closeMsg = channel.createCooperativeCloseMessage(
    finalState.signatureA,
    finalState.signatureB,
    finalState.balanceA,
    finalState.balanceB,
    finalState.seqnoA,
    finalState.seqnoB
  );

  const seqno = await walletA.getSeqno();

  await walletA.sendTransfer({
    secretKey: secretKeyA,
    seqno,
    messages: [
      {
        info: { type: "internal", dest: channel.address, value: toNano("0.05") },
        body: closeMsg,
      },
    ],
  });

  console.log("Channel cooperative close initiated");
  // Средства распределяются немедленно
}
```

### Принудительное закрытие

```typescript
async function uncooperativeClose(
  channel: PaymentChannel,
  lastKnownState: ChannelState & { signatureA: Buffer; signatureB: Buffer },
  wallet: OpenedContract<WalletContractV4>,
  secretKey: Buffer,
  isA: boolean
) {
  // Шаг 1: Запустить принудительное закрытие
  const startCloseMsg = channel.createStartUncooperativeCloseMessage(
    lastKnownState.signatureA,
    lastKnownState.signatureB,
    lastKnownState.balanceA,
    lastKnownState.balanceB,
    lastKnownState.seqnoA,
    lastKnownState.seqnoB,
    isA
  );

  await wallet.sendTransfer({
    secretKey,
    seqno: await wallet.getSeqno(),
    messages: [
      {
        info: { type: "internal", dest: channel.address, value: toNano("0.05") },
        body: startCloseMsg,
      },
    ],
  });

  console.log("Uncooperative close started. Challenge period: 1 hour");

  // Шаг 2: После окончания challenge period — финализировать
  // (ждём closeTimeout секунд)
  await new Promise((resolve) =>
    setTimeout(resolve, channel.config.closeTimeout * 1000)
  );

  const finishMsg = channel.createFinishUncooperativeCloseMessage();

  await wallet.sendTransfer({
    secretKey,
    seqno: await wallet.getSeqno(),
    messages: [
      {
        info: { type: "internal", dest: channel.address, value: toNano("0.05") },
        body: finishMsg,
      },
    ],
  });

  console.log("Channel closed. Funds distributed.");
}
```

---

## Интеграция с TMA

### Открытие канала через TON Connect

```typescript
import { useTonConnectUI, useTonWallet } from "@tonconnect/ui-react";
import { beginCell } from "@ton/ton";

export function usePaymentChannel() {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  const openChannel = async (
    partnerAddress: string,
    myDeposit: bigint,
    partnerDeposit: bigint
  ) => {
    if (!wallet) throw new Error("Wallet not connected");

    const channelId = BigInt(Date.now());

    // Создаём init сообщение
    // В реальном приложении: оба участника согласовывают параметры заранее
    const initBody = beginCell()
      .storeUint(0x42d8d4f7, 32) // op::init_channel
      .storeUint(0, 64)          // query_id
      .storeUint(channelId, 64)  // channel_id
      .storeUint(1, 1)           // is_A = true
      .storeCoins(myDeposit)     // min_A
      .storeCoins(partnerDeposit) // min_B
      .storeUint(60, 32)         // init_timeout
      .storeUint(3600, 32)       // close_timeout
      .endCell();

    // Деплоим контракт канала + вносим депозит
    const channelContractAddress = computeChannelAddress(channelId, wallet.account.address, partnerAddress);

    await tonConnectUI.sendTransaction({
      validUntil: Math.floor(Date.now() / 1000) + 300,
      messages: [
        {
          address: channelContractAddress,
          amount: (myDeposit + toNano("0.1")).toString(),
          stateInit: channelStateInit, // TL-B сериализованный StateInit
          payload: initBody.toBoc().toString("base64"),
        },
      ],
    });

    return channelId;
  };

  return { openChannel };
}
```

### Управление off-chain состоянием в React

```typescript
import { useState, useCallback } from "react";
import { KeyPair } from "@ton/crypto";

interface ChannelStateManager {
  channelId: bigint;
  state: ChannelState;
  myRole: "A" | "B";
  keyPair: KeyPair;
}

export function useChannelState(manager: ChannelStateManager) {
  const [state, setState] = useState<ChannelState>(manager.state);
  const [pendingState, setPendingState] = useState<ChannelState | null>(null);

  // Отправить платёж (я → партнёр)
  const sendPayment = useCallback(
    async (amount: bigint) => {
      const isA = manager.myRole === "A";
      const newState: ChannelState = {
        ...state,
        balanceA: isA ? state.balanceA - amount : state.balanceA + amount,
        balanceB: isA ? state.balanceB + amount : state.balanceB - amount,
        seqnoA: isA ? state.seqnoA + 1n : state.seqnoA,
        seqnoB: isA ? state.seqnoB : state.seqnoB + 1n,
      };

      // Проверяем что баланс не отрицательный
      if (newState.balanceA < 0n || newState.balanceB < 0n) {
        throw new Error("Insufficient channel balance");
      }

      // Подписываем новое состояние
      const mySignature = await signChannelState(
        manager.channelId,
        newState,
        manager.keyPair.secretKey
      );

      // Отправляем партнёру через сервер (WebSocket / HTTP)
      const signedUpdate = {
        state: newState,
        signature: mySignature.toString("base64"),
        from: manager.myRole,
      };

      await sendToPartner(signedUpdate);
      setPendingState(newState);

      return signedUpdate;
    },
    [state, manager]
  );

  // Принять платёж от партнёра
  const receivePayment = useCallback(
    async (update: { state: ChannelState; signature: string; from: "A" | "B" }) => {
      const partnerKey = update.from === "A" ? channelConfig.keyA : channelConfig.keyB;

      // Верифицируем подпись партнёра
      const isValid = await verifyChannelSignature(
        manager.channelId,
        update.state,
        Buffer.from(update.signature, "base64"),
        partnerKey
      );

      if (!isValid) throw new Error("Invalid partner signature");

      // Проверяем seqno (защита от replay)
      const isA = update.from === "A";
      if (isA && update.state.seqnoA <= state.seqnoA) {
        throw new Error("Stale state update (replay attack)");
      }
      if (!isA && update.state.seqnoB <= state.seqnoB) {
        throw new Error("Stale state update (replay attack)");
      }

      // Подписываем со своей стороны
      const mySignature = await signChannelState(
        manager.channelId,
        update.state,
        manager.keyPair.secretKey
      );

      // Обновляем состояние
      setState(update.state);
      setPendingState(null);

      return mySignature;
    },
    [state, manager]
  );

  return { state, sendPayment, receivePayment, pendingState };
}
```

### Закрытие через TMA UI

```typescript
function ChannelCloseButton({
  channelAddress,
  finalState,
}: {
  channelAddress: string;
  finalState: SignedChannelState;
}) {
  const [tonConnectUI] = useTonConnectUI();
  const [closing, setClosing] = useState(false);

  const handleClose = async () => {
    setClosing(true);
    try {
      const closeMsg = PaymentChannel.createCooperativeCloseMessage(
        finalState.signatureA,
        finalState.signatureB,
        finalState.balanceA,
        finalState.balanceB,
        finalState.seqnoA,
        finalState.seqnoB
      );

      await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 300,
        messages: [
          {
            address: channelAddress,
            amount: toNano("0.05").toString(),
            payload: closeMsg.toBoc().toString("base64"),
          },
        ],
      });

      // Уведомляем пользователя через Telegram WebApp
      window.Telegram?.WebApp.showAlert("Канал успешно закрыт. Средства зачислены.");
    } finally {
      setClosing(false);
    }
  };

  return (
    <button onClick={handleClose} disabled={closing} className="close-channel-btn">
      {closing ? "Закрытие..." : "Закрыть канал"}
    </button>
  );
}
```

---

## Варианты использования

### Игровые микроплатежи

```
Пользователь открывает канал с игрой (депозит: 10 TON)
├── Ставка за уровень: 0.001 TON (мгновенно)
├── Покупка бустера: 0.01 TON (мгновенно)
├── Тысячи игровых транзакций без задержек
└── Закрытие канала → финальный расчёт в блокчейне
```

### Потоковые платежи (Streaming Payments)

```typescript
// Платёж за просмотр контента: X nanoTON в секунду
class StreamingPayment {
  private intervalId: ReturnType<typeof setInterval> | null = null;

  startStream(
    ratePerSecond: bigint,
    sendPayment: (amount: bigint) => Promise<void>
  ) {
    this.intervalId = setInterval(async () => {
      await sendPayment(ratePerSecond);
    }, 1000);
  }

  stopStream() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}

// 100 nanoTON в секунду = 0.0001 TON/с ≈ 8.64 TON/день
const streaming = new StreamingPayment();
streaming.startStream(100n, channel.sendPayment);
```

### Микро-чаевые в TMA

```typescript
// Быстрые чаевые без on-chain транзакций
function TipButton({ creator, channel }: { creator: string; channel: ChannelStateManager }) {
  const { sendPayment } = useChannelState(channel);

  const TIP_AMOUNTS = [
    { label: "☕ 0.01 TON", amount: toNano("0.01") },
    { label: "🍕 0.1 TON", amount: toNano("0.1") },
    { label: "🚀 1 TON", amount: toNano("1") },
  ];

  return (
    <div className="tip-buttons">
      {TIP_AMOUNTS.map(({ label, amount }) => (
        <button
          key={label}
          onClick={() => sendPayment(amount)}
          className="tip-btn"
        >
          {label}
        </button>
      ))}
    </div>
  );
}
```

---

## Безопасность

### Защита от мошенничества

**Правило**: никогда не принимать состояние с меньшим seqno. Если партнёр пытается закрыть канал с устаревшим состоянием — использовать `challenge_quarantined_state` с актуальным состоянием.

```typescript
// Мониторинг попытки мошенничества
async function monitorChannel(channelAddress: string, myBestState: SignedChannelState) {
  // Подписка на события контракта
  const client = new TonClient({ endpoint: "..." });

  setInterval(async () => {
    const contractState = await getChannelContractState(channelAddress);

    if (contractState.status === "closing") {
      // Партнёр начал принудительное закрытие
      // Проверяем актуальность опубликованного состояния
      const published = contractState.quarantinedState;

      if (
        published.seqnoA < myBestState.seqnoA ||
        published.seqnoB < myBestState.seqnoB
      ) {
        // Публикуем более актуальное состояние!
        await challengeQuarantinedState(channelAddress, myBestState);
        console.log("Challenge sent with more recent state!");
      }
    }
  }, 30_000); // Проверяем каждые 30 секунд
}
```

### Хранение состояния

- **Никогда не теряйте** подписанные состояния канала
- Храните последнее состояние с подписями обеих сторон (на сервере + локально)
- Регулярно делайте cooperative_commit для "чекпоинтов"

### Ограничения

- **Только двусторонние**: каналы работают между двумя конкретными сторонами. Для сети каналов (как Lightning Network) нужна более сложная маршрутизация.
- **Оба участника должны быть онлайн** для off-chain транзакций
- **Таймаут challenge period**: нужно мониторить контракт и реагировать на попытки мошенничества в течение `close_timeout`
- **Ликвидность заблокирована**: задепозированные TON недоступны пока канал открыт

---

## Ссылки

- **Официальный репозиторий:** https://github.com/ton-blockchain/payment-channels
- **Документация TON:** https://docs.ton.org/develop/dapps/asset-processing/payment-channels
- **FunC контракт:** https://github.com/ton-blockchain/payment-channels/tree/main/func
- **TypeScript SDK:** https://github.com/ton-blockchain/payment-channels/tree/main/src
- **TEP-0 спецификация:** https://github.com/ton-blockchain/TEPs
- **xssnick/payment-channel-contract:** https://github.com/xssnick/payment-channel-contract
