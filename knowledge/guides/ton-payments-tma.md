# Платежи в Telegram Mini Apps (TMA)

Полное руководство по интеграции различных платёжных систем в Telegram Mini Apps: от нативных TON-переводов до Telegram Stars и TON Pay SDK.

---

## Обзор платёжных опций в TMA

Для монетизации Telegram Mini Apps доступно несколько подходов:

| Метод | Валюта | Сложность | Комиссия |
|---|---|---|---|
| TON native transfer | TON | Средняя | ~0.005 TON gas |
| Jetton transfer | USDT, NOT, и др. | Средняя | ~0.05 TON gas |
| Telegram Stars | Stars (XTR) | Низкая | 30% Telegram |
| TON Pay SDK | TON / Jetton | Низкая | зависит от провайдера |
| Invoice (Bot API) | Фиат / Stars | Низкая | зависит от провайдера |

Выбор метода зависит от аудитории (крипто vs обычные пользователи), суммы транзакций и требований к децентрализации.

---

## 1. TON Native Transfer (через TON Connect)

### Архитектура платёжного флоу

```
Пользователь → вводит сумму → TMA формирует транзакцию
→ TON Connect отправляет в кошелёк → пользователь подтверждает
→ транзакция в блокчейне → сервер верифицирует → доступ к товару
```

### Валидация адреса TON

```typescript
import { Address } from "@ton/core";

export function isValidTonAddress(address: string): boolean {
  try {
    Address.parse(address);
    return true;
  } catch {
    return false;
  }
}

export function normalizeTonAddress(address: string): string {
  return Address.parse(address).toString({ bounceable: false });
}
```

### Компонент платёжной кнопки

```typescript
import { useTonConnectUI, useTonWallet } from "@tonconnect/ui-react";
import { toNano } from "@ton/core";
import { useState } from "react";

interface TonPayButtonProps {
  recipientAddress: string;
  amountTon: number;
  comment?: string;
  onSuccess?: (txHash: string) => void;
  onError?: (error: Error) => void;
}

export function TonPayButton({
  recipientAddress,
  amountTon,
  comment,
  onSuccess,
  onError,
}: TonPayButtonProps) {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
  const [loading, setLoading] = useState(false);

  const handlePay = async () => {
    if (!wallet) {
      tonConnectUI.openModal();
      return;
    }

    setLoading(true);
    try {
      const result = await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 300, // 5 минут
        messages: [
          {
            address: recipientAddress,
            amount: toNano(amountTon).toString(),
            payload: comment
              ? Buffer.from(comment, "utf-8").toString("base64")
              : undefined,
          },
        ],
      });

      // result.boc содержит BoC транзакции для верификации
      onSuccess?.(result.boc);
    } catch (error) {
      onError?.(error as Error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <button onClick={handlePay} disabled={loading}>
      {loading ? "Отправка..." : `Оплатить ${amountTon} TON`}
    </button>
  );
}
```

### Верификация платежа на сервере

```typescript
import TonWeb from "tonweb";

async function verifyTonPayment(params: {
  senderAddress: string;
  recipientAddress: string;
  expectedAmount: bigint;
  comment: string; // уникальный идентификатор заказа
  timeWindowSeconds?: number;
}): Promise<boolean> {
  const tonweb = new TonWeb(
    new TonWeb.HttpProvider("https://toncenter.com/api/v2/jsonRPC")
  );

  const transactions = await tonweb.getTransactions(
    params.recipientAddress,
    20
  );

  const now = Math.floor(Date.now() / 1000);
  const window = params.timeWindowSeconds ?? 600;

  for (const tx of transactions) {
    if (now - tx.utime > window) break;

    const incoming = tx.in_msg;
    if (
      incoming?.source === params.senderAddress &&
      BigInt(incoming.value) >= params.expectedAmount &&
      incoming.message === params.comment
    ) {
      return true;
    }
  }

  return false;
}
```

---

## 2. Jetton Transfer (токены, например USDT)

### Адреса популярных Jetton-мастеров (Mainnet)

```typescript
const JETTON_MASTERS = {
  USDT: "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs",
  NOT: "EQAvlWFDxGF2lXm67y4yzC17wYKD9A0guwPkMs1gOsM5a4SN",
  DOGS: "EQCvxJy4eG8hyHBFsZ7eePxrRsUQSFE_jpptRAYBmcG_DOGS",
} as const;
```

### Построение Jetton Transfer Payload

```typescript
import { Address, beginCell, toNano } from "@ton/core";
import { JettonMaster, JettonWallet } from "@ton/ton";
import { TonClient } from "@ton/ton";

async function buildJettonTransferPayload(params: {
  client: TonClient;
  senderAddress: string;
  jettonMasterAddress: string;
  recipientAddress: string;
  amount: bigint; // в наименьших единицах (например, 1 USDT = 1_000_000)
  forwardPayload?: string; // комментарий/идентификатор заказа
}) {
  const jettonMaster = JettonMaster.create(
    Address.parse(params.jettonMasterAddress)
  );
  const contract = params.client.open(jettonMaster);

  // Получаем адрес jetton-кошелька отправителя
  const senderJettonWallet = await contract.getWalletAddress(
    Address.parse(params.senderAddress)
  );

  // Формируем payload для transfer
  const forwardPayloadCell = params.forwardPayload
    ? beginCell()
        .storeUint(0, 32)
        .storeStringTail(params.forwardPayload)
        .endCell()
    : undefined;

  const transferPayload = beginCell()
    .storeUint(0x0f8a7ea5, 32) // op::transfer
    .storeUint(0, 64) // query_id
    .storeCoins(params.amount) // amount
    .storeAddress(Address.parse(params.recipientAddress)) // destination
    .storeAddress(Address.parse(params.senderAddress)) // response_destination
    .storeBit(false) // custom_payload = null
    .storeCoins(toNano("0.01")) // forward_ton_amount
    .storeMaybeRef(forwardPayloadCell)
    .endCell();

  return {
    to: senderJettonWallet.toString(),
    amount: toNano("0.05").toString(), // TON для газа
    payload: transferPayload.toBoc().toString("base64"),
  };
}
```

### Компонент USDT-оплаты

```typescript
import { useTonConnectUI } from "@tonconnect/ui-react";
import { TonClient } from "@ton/ton";

interface UsdtPayButtonProps {
  recipientAddress: string;
  amountUsdt: number; // например, 4.99
  orderId: string;
  onSuccess?: () => void;
}

export function UsdtPayButton({
  recipientAddress,
  amountUsdt,
  orderId,
  onSuccess,
}: UsdtPayButtonProps) {
  const [tonConnectUI] = useTonConnectUI();

  const handlePay = async () => {
    const client = new TonClient({
      endpoint: "https://toncenter.com/api/v2/jsonRPC",
    });

    const senderAddress = tonConnectUI.account?.address;
    if (!senderAddress) {
      tonConnectUI.openModal();
      return;
    }

    // USDT имеет 6 decimal
    const amountRaw = BigInt(Math.round(amountUsdt * 1_000_000));

    const txMessage = await buildJettonTransferPayload({
      client,
      senderAddress,
      jettonMasterAddress: JETTON_MASTERS.USDT,
      recipientAddress,
      amount: amountRaw,
      forwardPayload: orderId,
    });

    await tonConnectUI.sendTransaction({
      validUntil: Math.floor(Date.now() / 1000) + 300,
      messages: [txMessage],
    });

    onSuccess?.();
  };

  return (
    <button onClick={handlePay}>
      Оплатить {amountUsdt} USDT
    </button>
  );
}
```

---

## 3. Telegram Stars

### Что такое Telegram Stars

Telegram Stars (XTR) — это внутренняя валюта Telegram для покупки цифровых товаров внутри приложений. Пользователи покупают Stars через стандартный интерфейс Telegram за фиатные деньги. Telegram удерживает 30% комиссии.

**Ключевые особенности:**
- Не требует крипто-кошелька у пользователя
- Моментальные транзакции внутри Telegram
- Встроенная защита от фрода
- Возможность возврата средств через API

### Bot API: создание инвойса со Stars

```typescript
// server/payments/stars.ts
import { Telegraf } from "telegraf";

const bot = new Telegraf(process.env.BOT_TOKEN!);

// Создание инвойса
async function sendStarsInvoice(params: {
  chatId: number;
  title: string;
  description: string;
  payload: string; // уникальный идентификатор заказа
  amount: number; // в Stars (минимум 1)
}) {
  await bot.telegram.sendInvoice(params.chatId, {
    title: params.title,
    description: params.description,
    payload: params.payload,
    provider_token: "", // пустая строка для Stars
    currency: "XTR",
    prices: [{ label: params.title, amount: params.amount }],
  });
}

// Обработка pre_checkout_query (обязателен ответ в течение 10 секунд)
bot.on("pre_checkout_query", async (ctx) => {
  const query = ctx.preCheckoutQuery;

  // Проверяем актуальность заказа
  const order = await db.orders.findById(query.invoice_payload);
  if (!order || order.status !== "pending") {
    await ctx.answerPreCheckoutQuery(false, "Заказ недействителен");
    return;
  }

  await ctx.answerPreCheckoutQuery(true);
});

// Обработка successful_payment
bot.on("successful_payment", async (ctx) => {
  const payment = ctx.message?.successful_payment;
  if (!payment) return;

  await db.orders.updateStatus(payment.invoice_payload, "paid", {
    telegramPaymentChargeId: payment.telegram_payment_charge_id,
    providerPaymentChargeId: payment.provider_payment_charge_id,
    totalAmount: payment.total_amount,
    currency: payment.currency,
  });

  await ctx.reply("Оплата прошла успешно! Товар доставлен.");
});
```

### Возврат Stars через refundStarPayment

```typescript
async function refundStarPayment(params: {
  userId: number;
  telegramPaymentChargeId: string;
}) {
  await bot.telegram.callApi("refundStarPayment", {
    user_id: params.userId,
    telegram_payment_charge_id: params.telegramPaymentChargeId,
  });
}
```

### Открытие инвойса из TMA

```typescript
import { useCallback } from "react";
import WebApp from "@twa-dev/sdk";

export function useStarsPayment() {
  const openInvoice = useCallback(
    async (invoiceLink: string): Promise<"paid" | "cancelled" | "failed"> => {
      return new Promise((resolve) => {
        WebApp.openInvoice(invoiceLink, (status) => {
          resolve(status as "paid" | "cancelled" | "failed");
        });
      });
    },
    []
  );

  return { openInvoice };
}
```

---

## 4. TON Pay SDK

### Установка

```bash
npm install @ton-pay/api @ton-pay/ui-react
```

### Создание платёжного интента на сервере

```typescript
import { TonPayClient } from "@ton-pay/api";

const tonPay = new TonPayClient({
  apiKey: process.env.TON_PAY_API_KEY!,
  network: "mainnet",
});

async function createPaymentIntent(params: {
  amount: number; // в TON
  orderId: string;
  description: string;
  webhookUrl: string;
}) {
  const intent = await tonPay.createPaymentIntent({
    amount: params.amount,
    currency: "TON",
    externalId: params.orderId,
    description: params.description,
    webhookUrl: params.webhookUrl,
    ttl: 600, // 10 минут
  });

  return intent.id;
}
```

### Виджет оплаты в TMA

```typescript
import { TonPayButton } from "@ton-pay/ui-react";

interface CheckoutProps {
  paymentIntentId: string;
  onSuccess: () => void;
}

export function Checkout({ paymentIntentId, onSuccess }: CheckoutProps) {
  return (
    <TonPayButton
      intentId={paymentIntentId}
      onSuccess={onSuccess}
      onError={(err) => console.error("Payment error:", err)}
      theme="dark"
      buttonText="Оплатить"
    />
  );
}
```

### Обработка вебхука

```typescript
import { TonPayWebhook } from "@ton-pay/api";
import express from "express";

const app = express();
app.use(express.json());

app.post("/webhooks/ton-pay", async (req, res) => {
  const isValid = TonPayWebhook.verify(
    req.body,
    req.headers["x-ton-pay-signature"] as string,
    process.env.TON_PAY_WEBHOOK_SECRET!
  );

  if (!isValid) {
    res.status(400).json({ error: "Invalid signature" });
    return;
  }

  const { event, data } = req.body;

  if (event === "payment.completed") {
    await db.orders.updateStatus(data.externalId, "paid");
  }

  res.json({ ok: true });
});
```

---

## 5. Invoice-based Flow (Bot API)

```typescript
// Создание ссылки-инвойса
const invoiceLink = await bot.telegram.createInvoiceLink({
  title: "Premium подписка",
  description: "Доступ на 30 дней",
  payload: `sub_${userId}_${Date.now()}`,
  provider_token: "",
  currency: "XTR",
  prices: [{ label: "Premium", amount: 50 }],
});

// В TMA открываем через WebApp.openInvoice
WebApp.openInvoice(invoiceLink, (status) => {
  if (status === "paid") {
    // Обновляем UI, серверная верификация через webhook
    showSuccessScreen();
  }
});
```

---

## UX-паттерны для платежей

### Отображение цен в разных валютах

```typescript
function PriceDisplay({ amountTon }: { amountTon: number }) {
  const [usdRate, setUsdRate] = useState<number | null>(null);

  useEffect(() => {
    fetch("https://tonapi.io/v2/rates?tokens=ton&currencies=usd")
      .then((r) => r.json())
      .then((data) => setUsdRate(data.rates.TON.prices.USD));
  }, []);

  return (
    <div>
      <span className="primary">{amountTon} TON</span>
      {usdRate && (
        <span className="secondary">
          ≈ ${(amountTon * usdRate).toFixed(2)}
        </span>
      )}
    </div>
  );
}
```

### Состояния загрузки и результата

```typescript
type PaymentState = "idle" | "pending" | "success" | "error";

function PaymentScreen() {
  const [state, setState] = useState<PaymentState>("idle");

  return (
    <>
      {state === "idle" && <PaymentForm onSubmit={() => setState("pending")} />}
      {state === "pending" && <LoadingSpinner text="Ожидание подтверждения..." />}
      {state === "success" && <SuccessScreen />}
      {state === "error" && <ErrorScreen onRetry={() => setState("idle")} />}
    </>
  );
}
```

---

## Безопасность платежей

### Ключевые принципы

1. **Никогда не доверяйте клиенту.** Клиентское приложение может быть модифицировано. Вся верификация — только на сервере.

2. **Идемпотентные операции.** Используйте уникальные `orderId` и проверяйте повторные запросы, чтобы избежать двойного списания.

3. **Валидация суммы.** Сравнивайте полученную сумму с ожидаемой, учитывая допустимые отклонения (gas, slippage).

4. **Временное окно.** Принимайте транзакции только в разумном временном окне (например, 10 минут).

5. **Логирование.** Сохраняйте все платёжные события для аудита и поддержки.

```typescript
// Пример идемпотентной обработки платежа
async function processPayment(orderId: string, txHash: string) {
  // Атомарная операция: создаём запись или получаем существующую
  const [order, created] = await db.payments.findOrCreate({
    where: { orderId },
    defaults: { txHash, status: "processing" },
  });

  if (!created) {
    // Платёж уже обрабатывается или обработан
    return { alreadyProcessed: true, status: order.status };
  }

  try {
    const valid = await verifyOnChain(txHash, orderId);
    if (!valid) throw new Error("On-chain verification failed");

    await order.update({ status: "confirmed" });
    await fulfillOrder(orderId);

    return { success: true };
  } catch (error) {
    await order.update({ status: "failed" });
    throw error;
  }
}
```

---

## Дополнительные ресурсы

- [TON Connect документация](https://docs.ton.org/develop/dapps/ton-connect/overview)
- [Telegram Bot API: Payments](https://core.telegram.org/bots/payments)
- [Telegram Stars FAQ](https://telegram.org/blog/telegram-stars)
- [TON Pay SDK](https://github.com/ton-pay/sdk)
- [Jetton стандарт TEP-74](https://github.com/ton-blockchain/TEPs/blob/master/text/0074-jettons-standard.md)
