# Отслеживание транзакций на TON: Полное руководство

## Жизненный цикл транзакции на TON

### От отправки до финализации

```
[Пользователь отправляет сообщение]
         ↓
[Сообщение попадает в mempool ноды]
         ↓
[Валидатор включает сообщение в блок (~1–5 сек)]
         ↓
[Транзакция выполнена, результат записан в состояние аккаунта]
         ↓
[Блок финализирован (masterchain подтверждает)]
         ↓  (~3–5 сек суммарно)
[Транзакция доступна через API]
```

В TON нет понятия "подтверждений" как в Bitcoin/Ethereum. После включения в блок транзакция **финальна** — реорганизаций в TON практически не происходит благодаря BFT-консенсусу.

### Шардинг и многошаговые транзакции

```
Masterchain (mc) — координирует шардчейны
Basechain (wc=0) — большинство контрактов, включая кошельки
  ├── Shard 0x0000... — часть аккаунтов
  ├── Shard 0x4000... — другая часть аккаунтов
  └── Shard 0x8000... — ещё часть аккаунтов

Контракты в разных шардах взаимодействуют через inter-shard сообщения.
Один своп = 4–6 транзакций в разных шардах.
```

Для отслеживания сложного флоу (например, свопа) нужно следить не за одной транзакцией, а за **всей цепочкой сообщений** по `in_msg_hash` / `lt`.

### Логическое время (Logical Time, lt)

```typescript
// Каждая транзакция имеет lt — монотонно возрастающий счётчик
// lt уникален в рамках одного аккаунта
// Используется для пагинации в API

interface Transaction {
  lt: string;         // логическое время (bigint как строка)
  hash: string;       // хеш транзакции
  utime: number;      // Unix timestamp
}

// Получить транзакции "после" определённого lt:
// GET /getTransactions?address=...&lt=123456&hash=abc&limit=10
```

---

## Типы хешей транзакций

### BOC hash (до отправки)

```typescript
import { beginCell, storeMessage, Cell } from "@ton/core";

// Хеш сообщения ДО отправки — вычисляется из BOC
function getMessageHash(message: Cell): string {
  return message.hash().toString("hex");
}
```

Этот хеш **не совпадает** с хешем транзакции в блокчейне. До отправки мы можем вычислить только хеш самого сообщения, а не транзакции, которая его обработает.

### Normalized hash (основной для отслеживания)

```typescript
// После включения транзакции в блок появляется её "настоящий" хеш
// tonapi.io и большинство explorer'ов используют именно его

// TonConnect возвращает boc после отправки
// Из него можно извлечь hash:
import { Cell } from "@ton/core";

function extractHashFromBoc(bocBase64: string): string {
  const cell = Cell.fromBase64(bocBase64);
  return cell.hash().toString("hex");
}
```

### Tracking hash через TonConnect

```typescript
import { useTonConnectUI } from "@tonconnect/ui-react";

const [tonConnectUI] = useTonConnectUI();

async function sendAndTrack() {
  const result = await tonConnectUI.sendTransaction({
    validUntil: Math.floor(Date.now() / 1000) + 600,
    messages: [{ address: "...", amount: "100000000" }],
  });

  // result.boc — подписанный BOC, из него извлекаем хеш
  const cell = Cell.fromBase64(result.boc);
  const hash = cell.hash().toString("base64");

  console.log("Tracking hash:", hash);
  return hash;
}
```

---

## Методы отслеживания транзакций

### 1. Polling по хешу транзакции

Самый простой подход: периодически запрашивать статус транзакции по хешу.

```typescript
interface TxStatus {
  found: boolean;
  success?: boolean;
  exitCode?: number;
  lt?: string;
  hash?: string;
}

async function pollTransactionStatus(
  txHash: string,
  maxAttempts = 30,
  intervalMs = 3000
): Promise<TxStatus> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      // TON API (tonapi.io)
      const res = await fetch(
        `https://tonapi.io/v2/blockchain/transactions/${txHash}`,
        { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
      );

      if (res.status === 404) {
        // Ещё не найдено — ждём
        await delay(intervalMs);
        continue;
      }

      if (!res.ok) throw new Error(`API error: ${res.status}`);

      const tx = await res.json();
      const success = tx.description?.compute_phase?.success === true &&
                      tx.description?.action?.success !== false;

      return {
        found: true,
        success,
        exitCode: tx.description?.compute_phase?.exit_code,
        lt: tx.lt,
        hash: tx.hash,
      };
    } catch (err) {
      if (attempt === maxAttempts - 1) throw err;
      await delay(intervalMs);
    }
  }

  return { found: false };
}

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
```

### 2. Наблюдение за транзакциями аккаунта

Отслеживаем последнюю транзакцию аккаунта и ждём появления нашей:

```typescript
async function waitForNewTransaction(
  accountAddress: string,
  afterLt: string,
  timeoutMs = 60000
): Promise<any> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const res = await fetch(
      `https://tonapi.io/v2/blockchain/accounts/${accountAddress}/transactions?` +
        `after_lt=${afterLt}&limit=10`
    );
    const data = await res.json();

    if (data.transactions?.length > 0) {
      // Новые транзакции появились
      return data.transactions[0];
    }

    await delay(2000);
  }

  throw new Error("Transaction timeout");
}

// Использование:
async function trackSwapCompletion(
  userAddress: string,
  sentTxLt: string
) {
  // Ждём появления результирующей транзакции на аккаунте пользователя
  const resultTx = await waitForNewTransaction(userAddress, sentTxLt);

  // Проверяем что это входящий Jetton transfer (результат свопа)
  const inMsg = resultTx.in_msg;
  if (inMsg?.decoded_op_name === "jetton_transfer_notification") {
    console.log("Swap completed! Received:", inMsg.decoded_body?.amount);
  }
}
```

### 3. SSE / WebSocket стриминг (tonapi.io)

Наиболее эффективный метод для real-time отслеживания:

```typescript
// SSE — Server-Sent Events (однонаправленный стрим)
async function streamAccountTransactions(
  accountAddress: string,
  onTransaction: (tx: any) => void
): Promise<() => void> {
  const url = `https://tonapi.io/v2/sse/accounts/transactions?accounts=${accountAddress}`;
  const eventSource = new EventSource(url);

  eventSource.onmessage = (event) => {
    const tx = JSON.parse(event.data);
    onTransaction(tx);
  };

  eventSource.onerror = (err) => {
    console.error("SSE error:", err);
    eventSource.close();
  };

  // Возвращаем функцию для остановки стрима
  return () => eventSource.close();
}

// WebSocket (альтернатива)
function subscribeAccountWS(
  accountAddress: string,
  onTransaction: (tx: any) => void
): WebSocket {
  const ws = new WebSocket("wss://tonapi.io/v2/websocket");

  ws.onopen = () => {
    ws.send(JSON.stringify({
      id: 1,
      method: "subscribe_account",
      params: [accountAddress],
    }));
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === "account_transaction") {
      onTransaction(msg.params);
    }
  };

  return ws;
}
```

---

## TON Center API: работа с транзакциями

### getTransactions — получение истории

```typescript
const TON_CENTER_URL = "https://toncenter.com/api/v2";

interface TonCenterTransaction {
  transaction_id: { lt: string; hash: string };
  utime: number;
  in_msg: {
    source: string;
    destination: string;
    value: string;
    msg_data: { body: string };
    message?: string;
  };
  out_msgs: Array<{
    destination: string;
    value: string;
    message?: string;
  }>;
  description: {
    compute_ph: {
      success: boolean;
      exit_code: number;
      gas_used: number;
    };
    action: {
      success: boolean;
      result_code: number;
      tot_msg_size: { cells: number; bits: number };
    };
  };
  storage_ph: {
    status_change: string;
    storage_fees_collected: string;
  };
}

async function getTransactions(
  address: string,
  limit = 10,
  lt?: string,
  hash?: string
): Promise<TonCenterTransaction[]> {
  const params = new URLSearchParams({
    address,
    limit: limit.toString(),
    ...(lt && { lt }),
    ...(hash && { hash }),
  });

  const res = await fetch(`${TON_CENTER_URL}/getTransactions?${params}`, {
    headers: { "X-API-Key": TON_CENTER_API_KEY },
  });

  const data = await res.json();
  if (!data.ok) throw new Error(data.error);
  return data.result;
}
```

### Структура транзакции: фазы исполнения

```
Транзакция TON состоит из фаз:

1. Storage phase (storage_ph)
   - Списание платы за хранение контракта
   - status_change: "unchanged" / "frozen" / "deleted"

2. Credit phase (credit_ph)
   - Зачисление входящих TON на счёт

3. Compute phase (compute_ph)
   - Выполнение TVM (кода контракта)
   - exit_code: 0 = успех, иное = ошибка
   - gas_used: потреблённый газ
   - success: true/false

4. Action phase (action)
   - Обработка исходящих сообщений (out_msgs)
   - result_code: 0 = успех
   - success: true/false

5. Bounce phase (bounce_ph, опционально)
   - Если compute или action фаза провалилась И сообщение bounцable
   - Отправляет bounce-сообщение обратно источнику
```

---

## TON API (tonapi.io): расширенные возможности

### Получение транзакции по хешу

```typescript
async function getTransactionByHash(hash: string): Promise<any> {
  // hash может быть base64 или hex
  const encodedHash = encodeURIComponent(hash);
  const res = await fetch(
    `https://tonapi.io/v2/blockchain/transactions/${encodedHash}`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );

  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`TonAPI error: ${res.status}`);
  return res.json();
}
```

### Трассировка цепочки сообщений

```typescript
// Получить полное дерево транзакций, порождённых одним сообщением
async function traceMessageChain(txHash: string): Promise<any> {
  const res = await fetch(
    `https://tonapi.io/v2/traces/${encodeURIComponent(txHash)}`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );

  if (!res.ok) throw new Error(`Trace error: ${res.status}`);
  return res.json();
  // Возвращает дерево с children: [] — все дочерние транзакции
}

// Проверка: все ли транзакции в трейсе успешны?
function isTraceSuccessful(trace: any): boolean {
  const checkNode = (node: any): boolean => {
    const tx = node.transaction;
    const computeOk = tx.description?.compute_phase?.success !== false;
    const actionOk  = tx.description?.action?.success !== false;

    if (!computeOk || !actionOk) return false;
    return (node.children ?? []).every(checkNode);
  };
  return checkNode(trace);
}
```

### Webhook-подписки (серверная сторона)

```typescript
// Регистрация webhook для получения уведомлений о транзакциях
async function registerWebhook(
  accountAddress: string,
  webhookUrl: string
): Promise<void> {
  const res = await fetch("https://tonapi.io/v2/webhooks", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TONAPI_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      endpoint: webhookUrl,
      subscriptions: [
        {
          account_id: accountAddress,
          operations: ["JettonTransfer", "TonTransfer", "NftTransfer"],
        },
      ],
    }),
  });

  if (!res.ok) throw new Error("Failed to register webhook");
}
```

---

## Типы транзакций и их распознавание

### TON-перевод

```typescript
function isTonTransfer(tx: any): boolean {
  const inMsg = tx.in_msg;
  // Входящее сообщение с value и пустым/простым body
  return inMsg?.value > 0 &&
    (inMsg?.decoded_op_name === undefined || inMsg?.decoded_op_name === "text_comment");
}
```

### Jetton-перевод (входящий)

```typescript
function isIncomingJettonTransfer(tx: any): boolean {
  return tx.in_msg?.decoded_op_name === "jetton_transfer_notification";
}

function parseJettonTransfer(tx: any) {
  const body = tx.in_msg?.decoded_body;
  return {
    amount:  body?.amount ?? "0",
    sender:  body?.sender?.address ?? "",
    comment: body?.comment ?? "",
    jettonMaster: tx.in_msg?.sender?.jetton_master?.address,
  };
}
```

### NFT-перевод

```typescript
function isNftTransfer(tx: any): boolean {
  return tx.in_msg?.decoded_op_name === "nft_ownership_assigned";
}
```

### Деплой контракта

```typescript
function isContractDeploy(tx: any): boolean {
  // Входящий external message + аккаунт перешёл в uninit→active
  return tx.in_msg?.source === null &&
    tx.account?.status === "active" &&
    tx.description?.compute_phase?.success === true;
}
```

### Своп (сложный флоу)

```typescript
// Своп определяется по цепочке сообщений:
// Транзакция содержит op из DEX-контракта
const DEX_OPS = new Set(["swap", "swap_ok", "excesses"]);

function isSwapRelated(tx: any): boolean {
  return tx.in_msg?.decoded_op_name?.toLowerCase().includes("swap") ||
    tx.out_msgs?.some((m: any) =>
      m.decoded_op_name?.toLowerCase().includes("swap")
    );
}
```

---

## Коды выхода (exit codes) TVM

```typescript
const EXIT_CODE_MEANINGS: Record<number, string> = {
  0:   "Успех",
  1:   "Альтернативный успех",
  2:   "Stack underflow",
  3:   "Stack overflow",
  4:   "Integer overflow",
  5:   "Integer out of expected range",
  6:   "Invalid opcode",
  7:   "Type check error",
  8:   "Cell overflow",
  9:   "Cell underflow",
  10:  "Dictionary error",
  11:  "Unknown error",
  12:  "Fatal error (not in stdlib)",
  13:  "Out of gas error",
  14:  "Virtualization error",
  32:  "Action list is invalid",
  33:  "Action list too long",
  34:  "Invalid or unsupported action",
  35:  "Invalid source address",
  36:  "Invalid destination address",
  37:  "Not enough TON to send message",
  38:  "Not enough extra-currencies",
  40:  "Not enough funds for processing",
  43:  "Library not found in libraries collection",
  // Прикладные коды (контракт-специфичные, обычно >100)
  // Jetton: 705 = wrong amount, 706 = not enough gas
  // DEX: зависит от реализации
};

function describeExitCode(code: number): string {
  return EXIT_CODE_MEANINGS[code] ?? `Unknown exit code: ${code}`;
}

function isSuccessExitCode(code: number): boolean {
  return code === 0 || code === 1;
}
```

---

## React-хук для отслеживания транзакций

### useTransactionStatus

```typescript
import { useState, useEffect, useCallback, useRef } from "react";

type TxStatus = "pending" | "success" | "failed" | "timeout" | "not_found";

interface TransactionState {
  status: TxStatus;
  exitCode?: number;
  lt?: string;
  error?: string;
}

export function useTransactionStatus(
  txHash: string | null,
  options: {
    pollInterval?: number;
    timeout?: number;
    onSuccess?: (lt: string) => void;
    onFailed?: (exitCode: number) => void;
  } = {}
) {
  const { pollInterval = 3000, timeout = 60000 } = options;
  const [state, setState] = useState<TransactionState>({ status: "pending" });
  const stopRef = useRef(false);

  const poll = useCallback(async () => {
    if (!txHash) return;

    stopRef.current = false;
    const deadline = Date.now() + timeout;
    setState({ status: "pending" });

    while (!stopRef.current && Date.now() < deadline) {
      try {
        const res = await fetch(
          `https://tonapi.io/v2/blockchain/transactions/${encodeURIComponent(txHash)}`,
          { headers: { Authorization: `Bearer ${process.env.NEXT_PUBLIC_TONAPI_KEY}` } }
        );

        if (res.status === 200) {
          const tx = await res.json();
          const computePhase = tx.description?.compute_phase;
          const actionPhase  = tx.description?.action;

          const success =
            computePhase?.success !== false &&
            actionPhase?.success !== false;

          const exitCode = computePhase?.exit_code ?? 0;

          if (success) {
            setState({ status: "success", exitCode, lt: tx.lt });
            options.onSuccess?.(tx.lt);
            return;
          } else {
            setState({ status: "failed", exitCode, error: describeExitCode(exitCode) });
            options.onFailed?.(exitCode);
            return;
          }
        }

        // 404 — ещё не найдено, продолжаем polling
        if (res.status !== 404) {
          throw new Error(`API error: ${res.status}`);
        }
      } catch (err) {
        console.warn("Polling error:", err);
      }

      await new Promise(r => setTimeout(r, pollInterval));
    }

    setState({ status: "timeout", error: "Transaction not found within timeout" });
  }, [txHash, pollInterval, timeout]);

  useEffect(() => {
    if (txHash) {
      poll();
    }
    return () => { stopRef.current = true; };
  }, [txHash, poll]);

  return state;
}
```

### Компонент индикатора статуса

```typescript
import React from "react";

interface TransactionStatusProps {
  txHash: string | null;
  onClose?: () => void;
}

export function TransactionStatus({ txHash, onClose }: TransactionStatusProps) {
  const { status, exitCode, error } = useTransactionStatus(txHash, {
    onSuccess: (lt) => console.log("TX confirmed at lt:", lt),
  });

  const statusConfig = {
    pending: { icon: "⏳", text: "Транзакция отправлена, ожидаем подтверждения...", color: "#FFA500" },
    success: { icon: "✅", text: "Транзакция подтверждена!", color: "#00C853" },
    failed:  { icon: "❌", text: `Ошибка: ${error ?? "неизвестная ошибка"} (код ${exitCode})`, color: "#F44336" },
    timeout: { icon: "⚠️", text: "Превышено время ожидания. Проверьте транзакцию вручную.", color: "#FF6F00" },
    not_found: { icon: "🔍", text: "Транзакция не найдена.", color: "#9E9E9E" },
  };

  if (!txHash) return null;

  const config = statusConfig[status];

  return (
    <div className="tx-status" style={{ borderColor: config.color }}>
      <span className="tx-icon">{config.icon}</span>
      <span className="tx-text">{config.text}</span>

      {status === "success" && txHash && (
        <a
          href={`https://tonviewer.com/transaction/${txHash}`}
          target="_blank"
          rel="noreferrer"
          className="tx-link"
        >
          Смотреть в Explorer
        </a>
      )}

      {(status === "success" || status === "failed" || status === "timeout") && (
        <button onClick={onClose} className="tx-close">Закрыть</button>
      )}

      {status === "pending" && (
        <div className="tx-progress">
          <div className="tx-progress-bar" />
        </div>
      )}
    </div>
  );
}
```

---

## Верификация платежей на сервере

### Проверка входящего TON-платежа

```typescript
// Серверный код (Node.js / Next.js API route)
interface PaymentVerificationResult {
  verified: boolean;
  amount?: bigint;
  sender?: string;
  comment?: string;
  error?: string;
}

async function verifyTonPayment(
  recipientAddress: string,
  expectedAmountNano: bigint,
  expectedComment: string,
  afterTimestamp: number  // Unix timestamp — когда был создан инвойс
): Promise<PaymentVerificationResult> {
  const res = await fetch(
    `https://tonapi.io/v2/blockchain/accounts/${recipientAddress}/transactions?` +
      `limit=20&sort_order=desc`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );

  const data = await res.json();
  const transactions: any[] = data.transactions ?? [];

  for (const tx of transactions) {
    // Пропускаем старые транзакции
    if (tx.utime < afterTimestamp) break;

    // Ищем входящий TON transfer с нужным комментарием
    if (tx.in_msg?.decoded_op_name === "text_comment" ||
        tx.in_msg?.decoded_op_name === undefined) {

      const value = BigInt(tx.in_msg?.value ?? 0);
      const comment = tx.in_msg?.decoded_body?.text ?? "";

      if (value >= expectedAmountNano && comment === expectedComment) {
        return {
          verified: true,
          amount: value,
          sender: tx.in_msg.source?.address,
          comment,
        };
      }
    }
  }

  return { verified: false, error: "Payment not found" };
}
```

### Верификация Jetton-платежа

```typescript
async function verifyJettonPayment(
  recipientAddress: string,
  jettonMasterAddress: string,
  expectedAmount: bigint,
  senderAddress: string,
  afterTimestamp: number
): Promise<PaymentVerificationResult> {
  // Получаем Jetton Wallet адрес получателя
  const jwRes = await fetch(
    `https://tonapi.io/v2/accounts/${recipientAddress}/jettons/${jettonMasterAddress}`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );
  const jw = await jwRes.json();
  const jettonWalletAddress = jw.wallet_address?.address;

  if (!jettonWalletAddress) {
    return { verified: false, error: "Recipient jetton wallet not found" };
  }

  // Ищем транзакции на кошельке
  const txRes = await fetch(
    `https://tonapi.io/v2/blockchain/accounts/${jettonWalletAddress}/transactions?limit=20`,
    { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
  );
  const txData = await txRes.json();

  for (const tx of txData.transactions ?? []) {
    if (tx.utime < afterTimestamp) break;

    // Jetton transfer notification
    if (tx.in_msg?.decoded_op_name === "jetton_transfer_notification") {
      const body = tx.in_msg.decoded_body;
      const amount = BigInt(body?.amount ?? 0);
      const sender = body?.sender?.address ?? "";

      // Нормализуем адреса для сравнения (raw format)
      if (amount >= expectedAmount &&
          normalizeAddress(sender) === normalizeAddress(senderAddress)) {
        return { verified: true, amount, sender };
      }
    }
  }

  return { verified: false, error: "Jetton payment not found" };
}

// Нормализация адреса TON (убираем флаги, приводим к raw)
function normalizeAddress(address: string): string {
  try {
    return Address.parse(address).toRawString();
  } catch {
    return address;
  }
}
```

### Обработка edge cases: bounce и частичные платежи

```typescript
interface PaymentStatus {
  type: "received" | "bounced" | "partial" | "not_found";
  actualAmount?: bigint;
}

async function checkPaymentWithEdgeCases(
  txHash: string
): Promise<PaymentStatus> {
  const tx = await getTransactionByHash(txHash);
  if (!tx) return { type: "not_found" };

  // Проверяем bounce — если транзакция вернулась обратно
  // Bounce = входящее сообщение с флагом bounce + compute failed
  const isBounced = tx.description?.bounce !== undefined &&
    tx.out_msgs?.some((m: any) => m.bounce === true);

  if (isBounced) {
    return { type: "bounced" };
  }

  // Проверяем partial — если отправлено меньше ожидаемого
  const receivedAmount = BigInt(tx.in_msg?.value ?? 0);

  return {
    type: "received",
    actualAmount: receivedAmount,
  };
}
```

---

## Типичные проблемы и их решение

### Транзакция не найдена (слишком рано)

```
Причина: API возвращает 404, хотя транзакция отправлена
Норма: До 5–10 секунд после отправки транзакция может отсутствовать в API

Решение: Polling с retry (см. useTransactionStatus выше)
         Не считайте 404 ошибкой — просто ждите

Дополнительно: Убедитесь что используете правильный hash
               TonConnect возвращает BOC hash ≠ transaction hash
               Используйте трейс по BOC через tonapi.io/v2/traces/...boc
```

### Неверный тип хеша

```typescript
// Проблема: BOC hash ≠ transaction hash
// TonConnect даёт boc — это BOC подписанного external message

// Правильный способ найти транзакцию по BOC:
async function findTransactionByBoc(bocBase64: string): Promise<any> {
  const res = await fetch(
    `https://tonapi.io/v2/blockchain/transactions/boc`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TONAPI_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ boc: bocBase64 }),
    }
  );

  if (!res.ok) return null;
  return res.json();
}
```

### Таймаут: транзакция не подтверждается

```typescript
// Транзакция с истёкшим validUntil никогда не будет включена в блок
// Нужно проверить validUntil ДО отправки

function createTransaction(messages: any[], validSeconds = 600) {
  const validUntil = Math.floor(Date.now() / 1000) + validSeconds;

  if (validSeconds < 30) {
    console.warn("validUntil слишком короткий, возможен таймаут");
  }

  return { validUntil, messages };
}

// Если таймаут произошёл:
// 1. Проверьте что validUntil был в будущем
// 2. Проверьте seqno кошелька — если вырос, транзакция прошла
// 3. Ищите транзакцию по временному диапазону, не по hash
```

### Реорганизация (теоретически)

```
TON: BFT-консенсус делает реорги крайне редкими
     После 2–3 блоков транзакция практически необратима

Для платёжных систем: проверяйте транзакцию только после masterchain confirmation
Через TonAPI: поле "mc_block_seqno" — если заполнено, транзакция в masterchain
```

### Отслеживание Jetton свопа (многошаговый флоу)

```typescript
// Для свопа нужно отслеживать не одну транзакцию, а весь трейс
async function waitForSwapCompletion(
  initialTxHash: string,
  userAddress: string,
  timeoutMs = 60000
): Promise<{ success: boolean; receivedAmount?: bigint }> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      // Получаем полный трейс исходной транзакции
      const trace = await fetch(
        `https://tonapi.io/v2/traces/${encodeURIComponent(initialTxHash)}`,
        { headers: { Authorization: `Bearer ${TONAPI_KEY}` } }
      ).then(r => r.json());

      // Ищем в трейсе транзакцию с jetton_transfer_notification к нашему адресу
      const resultTx = findSwapResult(trace, userAddress);

      if (resultTx) {
        const amount = BigInt(resultTx.in_msg?.decoded_body?.amount ?? 0);
        return { success: true, receivedAmount: amount };
      }

      // Проверяем провал — bounce обратно к пользователю
      if (isTraceFailed(trace)) {
        return { success: false };
      }
    } catch {
      // Трейс ещё не готов
    }

    await new Promise(r => setTimeout(r, 3000));
  }

  return { success: false };
}

function findSwapResult(trace: any, userAddress: string): any | null {
  const tx = trace.transaction;
  if (tx?.in_msg?.decoded_op_name === "jetton_transfer_notification") {
    const dest = tx.account?.address;
    if (normalizeAddress(dest) === normalizeAddress(userAddress)) {
      return tx;
    }
  }

  for (const child of trace.children ?? []) {
    const found = findSwapResult(child, userAddress);
    if (found) return found;
  }

  return null;
}

function isTraceFailed(trace: any): boolean {
  const tx = trace.transaction;
  const computeFailed = tx?.description?.compute_phase?.success === false;
  const hasBounce = tx?.out_msgs?.some((m: any) => m.bounce === true);

  if (computeFailed && hasBounce) return true;
  return (trace.children ?? []).some(isTraceFailed);
}
```
