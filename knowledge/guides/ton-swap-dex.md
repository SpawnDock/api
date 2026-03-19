# Свопы и DEX-интеграция на TON: Полное руководство

## Обзор экосистемы DEX на TON

TON располагает несколькими зрелыми децентрализованными биржами (DEX). В отличие от EVM-цепочек, DEX на TON построены с учётом асинхронной, шардированной архитектуры, что влияет на механику свопов.

### Основные DEX-платформы

| Платформа | Сайт | Модель | SDK |
|-----------|------|--------|-----|
| **DeDust** | dedust.io | Constant product AMM (CL поддержка) | `@dedust/sdk` |
| **Ston.fi** | ston.fi | Constant product AMM | `@ston-fi/sdk` |
| **Omniston** | — | Агрегатор (по TON Connect) | `@tonconnect/omniston-sdk` |

#### DeDust

Крупнейший DEX на TON по объёму торгов и ликвидности. Реализует модель constant product AMM (x·y=k), поддерживает нативный TON, Jetton-пары и пулы с концентрированной ликвидностью. Контракты написаны на FunC, аудированы.

#### Ston.fi

Второй по размеру DEX. Работает по схожей AMM-модели, но с отличающейся архитектурой роутера. Популярен среди проектов как первая площадка для листинга токенов. Также поддерживает фарминг/стейкинг LP-токенов.

#### Omniston

Агрегатор ликвидности от команды TON Connect. Получает котировки из нескольких DEX и выбирает оптимальный маршрут. Позволяет проводить свопы с минимальным проскальзыванием без привязки к конкретной платформе.

---

## Как работают свопы на TON

### Принципиальное отличие от EVM

В Ethereum своп — это один вызов функции контракта. В TON архитектура иная:

```
EVM:   User → DEX.swap() → result (один атомарный вызов)

TON:   User → Jetton Wallet (transfer) →
       DEX Pool (swap_notification) →
       Output Jetton Wallet (transfer) →
       User Jetton Wallet (transfer_notification)
```

**Каждый шаг — отдельное сообщение и отдельная транзакция.** Своп — это цепочка из 4–6 транзакций, которые выполняются асинхронно в течение нескольких секунд.

### Типы пулов

```
Нативный TON ↔ Jetton:
  User отправляет TON напрямую в пул с payload swap

Jetton ↔ Jetton:
  User отправляет Jetton transfer с destination = адрес пула
  В payload — инструкции для свопа

Jetton ↔ Jetton (через TON как промежуточный):
  Роутер сам организует двухшаговый своп
```

### Слиппаж и защита

Из-за асинхронности пользователь не знает финальную цену в момент отправки транзакции. Поэтому в payload свопа всегда указывается `min_out` — минимальное количество токенов, которое должно прийти. Если цена изменилась и условие не выполнено, пул делает **bounce** — возвращает токены обратно.

---

## Интеграция DeDust

### Установка

```bash
npm install @dedust/sdk @ton/ton @ton/core
```

### Архитектура DeDust

```
Factory (единый) → создаёт → Pool (пара токенов)
                 → создаёт → Vault (хранилище TON или Jetton)

Своп TON→Jetton:  User → NativeVault → Pool → JettonVault → User
Своп Jetton→TON:  User → JettonVault → Pool → NativeVault → User
Своп J→J:         User → JettonVault A → Pool → JettonVault B → User
```

### Получение адреса пула

```typescript
import { Factory, MAINNET_FACTORY_ADDR, Asset, PoolType } from "@dedust/sdk";
import { Address, TonClient4 } from "@ton/ton";

const client = new TonClient4({
  endpoint: "https://mainnet-v4.tonhubapi.com",
});

const factory = client.open(Factory.createFromAddress(MAINNET_FACTORY_ADDR));

// Адреса мастер-контрактов Jetton
const USDT_MASTER = Address.parse("EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs");
const SCALE_MASTER = Address.parse("EQBlqsm144Dq6SjbPI4jjZvA1hqTIP3CvHovbIfW_t-SCALE");

async function getPool(tokenA: Address, tokenB: Address) {
  const assetA = Asset.jetton(tokenA);
  const assetB = Asset.jetton(tokenB);

  const pool = await factory.getPool(PoolType.VOLATILE, [assetA, assetB]);
  console.log("Pool address:", pool.address.toString());
  return pool;
}

// Для пары TON/Jetton
async function getTonJettonPool(jettonMaster: Address) {
  const assetTon = Asset.native();
  const assetJetton = Asset.jetton(jettonMaster);

  const pool = await factory.getPool(PoolType.VOLATILE, [assetTon, assetJetton]);
  return pool;
}
```

### Своп TON → Jetton через DeDust

```typescript
import {
  Factory,
  MAINNET_FACTORY_ADDR,
  Asset,
  PoolType,
  VaultNative,
  ReadinessStatus,
} from "@dedust/sdk";
import { toNano, Address, SendMode } from "@ton/core";
import { TonClient4, WalletContractV4 } from "@ton/ton";

const USDT_MASTER = Address.parse("EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs");

async function swapTonToUsdt(
  wallet: WalletContractV4,
  keyPair: { secretKey: Buffer },
  amountTon: bigint,       // в наноТОН
  minAmountOut: bigint      // минимум USDT (с учётом слиппажа)
) {
  const client = new TonClient4({ endpoint: "https://mainnet-v4.tonhubapi.com" });
  const factory = client.open(Factory.createFromAddress(MAINNET_FACTORY_ADDR));

  const tonVault = client.open(await factory.getNativeVault());
  const pool = client.open(
    await factory.getPool(PoolType.VOLATILE, [Asset.native(), Asset.jetton(USDT_MASTER)])
  );

  // Проверяем что пул и vault готовы
  if ((await pool.getReadinessStatus()) !== ReadinessStatus.READY) {
    throw new Error("Pool is not ready");
  }
  if ((await tonVault.getReadinessStatus()) !== ReadinessStatus.READY) {
    throw new Error("TON vault is not ready");
  }

  const walletContract = client.open(wallet);
  const sender = walletContract.sender(keyPair.secretKey);

  // Отправляем TON в NativeVault с инструкцией для свопа
  await tonVault.sendSwap(sender, {
    poolAddress: pool.address,
    amount: amountTon,
    limit: minAmountOut,        // min_out: защита от проскальзывания
    gasAmount: toNano("0.25"),  // газ для цепочки сообщений
  });

  console.log("Swap initiated: TON →", amountTon, "→ USDT, min out:", minAmountOut);
}

// Расчёт slippage
function applySlippage(amount: bigint, slippageBps: number): bigint {
  // slippageBps: 50 = 0.5%, 100 = 1%
  return (amount * BigInt(10000 - slippageBps)) / BigInt(10000);
}
```

### Своп Jetton → TON через DeDust

```typescript
import { Factory, MAINNET_FACTORY_ADDR, Asset, PoolType, VaultJetton } from "@dedust/sdk";
import { Address, toNano, beginCell } from "@ton/core";

async function swapUsdtToTon(
  wallet: WalletContractV4,
  keyPair: { secretKey: Buffer },
  amountUsdt: bigint,
  minTonOut: bigint
) {
  const client = new TonClient4({ endpoint: "https://mainnet-v4.tonhubapi.com" });
  const factory = client.open(Factory.createFromAddress(MAINNET_FACTORY_ADDR));

  const usdtVault = client.open(await factory.getJettonVault(USDT_MASTER));
  const pool = client.open(
    await factory.getPool(PoolType.VOLATILE, [Asset.native(), Asset.jetton(USDT_MASTER)])
  );

  const walletContract = client.open(wallet);
  const sender = walletContract.sender(keyPair.secretKey);

  // Получаем Jetton Wallet пользователя
  const userUsdtWallet = await getJettonWallet(USDT_MASTER, wallet.address);

  // Jetton transfer с payload для свопа в destination = usdtVault
  await userUsdtWallet.sendTransfer(sender, {
    amount: toNano("0.3"),              // прикреплённые TON для газа
    destination: usdtVault.address,
    responseAddress: wallet.address,   // возврат излишка газа
    forwardTonAmount: toNano("0.25"),   // газ для forward payload
    forwardPayload: VaultJetton.createSwapPayload({
      poolAddress: pool.address,
      limit: minTonOut,                 // min TON out
    }),
    jettonAmount: amountUsdt,
  });
}
```

### Получение котировки DeDust (симуляция)

```typescript
async function getQuoteDeDust(
  amountIn: bigint,
  jettonMaster: Address,
  direction: "ton_to_jetton" | "jetton_to_ton"
): Promise<{ amountOut: bigint; priceImpact: number }> {
  const client = new TonClient4({ endpoint: "https://mainnet-v4.tonhubapi.com" });
  const factory = client.open(Factory.createFromAddress(MAINNET_FACTORY_ADDR));
  const pool = client.open(
    await factory.getPool(PoolType.VOLATILE, [Asset.native(), Asset.jetton(jettonMaster)])
  );

  const { reserves, fees } = await pool.getEstimatedSwapOut({
    assetIn: direction === "ton_to_jetton" ? Asset.native() : Asset.jetton(jettonMaster),
    amountIn,
  });

  return {
    amountOut: reserves.amountOut,
    priceImpact: Number(reserves.priceImpact) / 10000,
  };
}
```

---

## Интеграция Ston.fi

### Установка

```bash
npm install @ston-fi/sdk @ton/ton @ton/core
```

### Архитектура Ston.fi

```
Router (единый) — маршрутизирует свопы
  ↓ деплоит
Pool (каждая пара) — хранит резервы
  ↓ деплоит (опционально)
LP Wallet — LP-токены пользователя
```

### Своп Jetton → Jetton через Ston.fi

```typescript
import { DEX, pTON } from "@ston-fi/sdk";
import { TonClient, WalletContractV4, toNano, Address } from "@ton/ton";
import { mnemonicToPrivateKey } from "@ton/crypto";

const ROUTER_ADDRESS = "EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTDSDN0kVJCU-i-7Xy"; // v1 mainnet
const USDT_MASTER  = Address.parse("EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs");
const SCALE_MASTER = Address.parse("EQBlqsm144Dq6SjbPI4jjZvA1hqTIP3CvHovbIfW_t-SCALE");

async function swapJettonToJetton(
  client: TonClient,
  wallet: WalletContractV4,
  secretKey: Buffer,
  amountIn: bigint,        // в единицах токена (с учётом decimals)
  minAmountOut: bigint
) {
  const router = client.open(new DEX.v1.Router(ROUTER_ADDRESS));

  // Строим транзакции для двухшагового свопа (USDT → pTON → SCALE)
  // Ston.fi использует pTON как обёртку для TON
  const txParams = await router.getSwapJettonToJettonTxParams({
    userWalletAddress: wallet.address,
    offerJettonAddress: USDT_MASTER,
    askJettonAddress: SCALE_MASTER,
    offerAmount: amountIn,
    minAskAmount: minAmountOut,
    referralAddress: undefined,
  });

  const walletContract = client.open(wallet);
  await walletContract.sendTransfer({
    seqno: await walletContract.getSeqno(),
    secretKey,
    messages: [txParams],
  });

  console.log("Ston.fi swap initiated");
}

// Своп TON → Jetton через Ston.fi
async function swapTonToJetton(
  client: TonClient,
  wallet: WalletContractV4,
  secretKey: Buffer,
  amountTon: bigint,
  minJettonOut: bigint
) {
  const router = client.open(new DEX.v1.Router(ROUTER_ADDRESS));

  const txParams = await router.getSwapTONToJettonTxParams({
    userWalletAddress: wallet.address,
    proxyTon: new pTON.v1(),
    offerAmount: amountTon,
    askJettonAddress: USDT_MASTER,
    minAskAmount: minJettonOut,
  });

  const walletContract = client.open(wallet);
  await walletContract.sendTransfer({
    seqno: await walletContract.getSeqno(),
    secretKey,
    messages: [txParams],
  });
}
```

### Получение котировки Ston.fi через API

```typescript
// Ston.fi предоставляет REST API для котировок
async function getStonfiQuote(
  tokenIn: string,
  tokenOut: string,
  amountIn: string
): Promise<{ amountOut: string; priceImpact: string }> {
  const url = new URL("https://api.ston.fi/v1/swap/simulate");
  url.searchParams.set("offer_address", tokenIn);
  url.searchParams.set("ask_address", tokenOut);
  url.searchParams.set("units", amountIn);
  url.searchParams.set("slippage_tolerance", "0.01"); // 1%

  const res = await fetch(url.toString());
  if (!res.ok) throw new Error(`Ston.fi API error: ${res.status}`);

  const data = await res.json();
  return {
    amountOut: data.ask_units,
    priceImpact: data.price_impact,
  };
}
```

---

## Omniston — агрегатор DEX

Omniston запрашивает котировки у нескольких DEX и выбирает лучший маршрут. Разработан командой TON Connect.

### Установка

```bash
npm install @tonconnect/omniston-sdk
```

### Получение котировки и выполнение свопа

```typescript
import { Omniston, AssetType } from "@tonconnect/omniston-sdk";

const omniston = new Omniston({
  apiUrl: "https://omniston-api.tonconnect.com",
});

const USDT_ADDRESS = "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";
const TON_ADDRESS  = "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c"; // native

async function getBestQuote(
  fromToken: string,
  toToken: string,
  amountIn: string
) {
  const quote = await omniston.requestForQuote({
    askAsset: {
      type: AssetType.JETTON,
      address: toToken,
    },
    offerAsset: {
      type: AssetType.JETTON,
      address: fromToken,
    },
    offerUnits: amountIn,      // в наименьших единицах (nanotons / 6-decimal units)
    slippageTolerance: 50,     // 0.5% в bps
  });

  console.log("Best route:", quote.routes[0]);
  console.log("Expected out:", quote.routes[0]?.askUnits);
  return quote;
}

// Выполнение свопа через Omniston (нужен TonConnect кошелёк)
async function executeOmnistonSwap(tonConnectUI: any, fromToken: string, toToken: string, amount: string) {
  const quote = await getBestQuote(fromToken, toToken, amount);
  const bestRoute = quote.routes[0];

  if (!bestRoute) throw new Error("No routes available");

  // Получаем raw transaction параметры
  const txParams = await omniston.buildTransfer({
    route: bestRoute,
    senderAddress: tonConnectUI.account!.address,
    receiverAddress: tonConnectUI.account!.address,
  });

  // Отправляем через TonConnect
  await tonConnectUI.sendTransaction({
    validUntil: Math.floor(Date.now() / 1000) + 600,
    messages: txParams.messages.map((msg: any) => ({
      address: msg.address,
      amount: msg.amount,
      payload: msg.payload,
    })),
  });
}
```

---

## Управление ликвидностью (Liquidity)

### Добавление ликвидности в DeDust

```typescript
import { Factory, MAINNET_FACTORY_ADDR, Asset, PoolType } from "@dedust/sdk";

async function addLiquidity(
  wallet: WalletContractV4,
  keyPair: { secretKey: Buffer },
  tonAmount: bigint,
  jettonAmount: bigint,
  jettonMaster: Address
) {
  const client = new TonClient4({ endpoint: "https://mainnet-v4.tonhubapi.com" });
  const factory = client.open(Factory.createFromAddress(MAINNET_FACTORY_ADDR));
  const pool = client.open(
    await factory.getPool(PoolType.VOLATILE, [Asset.native(), Asset.jetton(jettonMaster)])
  );

  const walletContract = client.open(wallet);
  const sender = walletContract.sender(keyPair.secretKey);

  // Депозит TON-стороны
  const tonVault = client.open(await factory.getNativeVault());
  await tonVault.sendDepositLiquidity(sender, {
    poolAddress: pool.address,
    gasAmount: toNano("0.5"),
    amount: tonAmount,
  });

  // Депозит Jetton-стороны (нужно также отправить Jetton transfer)
  const jettonVault = client.open(await factory.getJettonVault(jettonMaster));
  // Аналогично через userJettonWallet.sendTransfer с payload depositLiquidity
}
```

### Механика LP-токенов

```
Когда вы добавляете ликвидность:
  1. Пул получает оба актива
  2. Пул минтит LP-токены (JettonMaster пула)
  3. LP-токены поступают на ваш Jetton Wallet

LP-токены = ваша доля в пуле:
  Доля = ваши LP / totalSupply LP
  Ваши активы = Доля × reserveA, Доля × reserveB

При удалении ликвидности:
  1. Отправляете LP-токены обратно в пул
  2. Получаете пропорциональную долю резервов
```

### Удаление ликвидности

```typescript
async function removeLiquidity(
  wallet: WalletContractV4,
  keyPair: { secretKey: Buffer },
  lpAmount: bigint,
  pool: Pool
) {
  const walletContract = client.open(wallet);
  const sender = walletContract.sender(keyPair.secretKey);

  // LP-токены — это обычный Jetton, их нужно отправить обратно в пул
  const userLpWallet = await getJettonWallet(pool.address, wallet.address);
  await userLpWallet.sendBurn(sender, {
    amount: toNano("0.5"),
    jettonAmount: lpAmount,
    responseAddress: wallet.address,
  });
}
```

---

## Своп в TMA: React-компонент

### Структура компонента

```
SwapWidget
├── TokenSelector (from)
├── AmountInput + balance display
├── SwapDirectionButton (↕)
├── TokenSelector (to)
├── QuoteDisplay (rate, price impact, min received)
├── SlippageSettings
└── SwapButton → TransactionStatus
```

### Хук для котировок

```typescript
import { useEffect, useState, useCallback } from "react";
import { useTonConnectUI } from "@tonconnect/ui-react";
import { Address } from "@ton/core";

interface SwapQuote {
  amountOut: bigint;
  priceImpact: number;
  route: string;
  minAmountOut: bigint;
}

export function useSwapQuote(
  tokenIn: string | null,
  tokenOut: string | null,
  amountIn: string,
  slippageBps: number
) {
  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchQuote = useCallback(async () => {
    if (!tokenIn || !tokenOut || !amountIn || amountIn === "0") {
      setQuote(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Используем Ston.fi API как основной источник котировок
      const res = await fetch(
        `https://api.ston.fi/v1/swap/simulate?` +
          `offer_address=${tokenIn}&ask_address=${tokenOut}&` +
          `units=${amountIn}&slippage_tolerance=${slippageBps / 10000}`
      );

      if (!res.ok) throw new Error("Failed to fetch quote");
      const data = await res.json();

      const amountOut = BigInt(data.ask_units);
      setQuote({
        amountOut,
        priceImpact: parseFloat(data.price_impact) * 100,
        route: "Ston.fi",
        minAmountOut: (amountOut * BigInt(10000 - slippageBps)) / BigInt(10000),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Quote error");
    } finally {
      setLoading(false);
    }
  }, [tokenIn, tokenOut, amountIn, slippageBps]);

  useEffect(() => {
    const timer = setTimeout(fetchQuote, 500); // debounce 500ms
    return () => clearTimeout(timer);
  }, [fetchQuote]);

  return { quote, loading, error, refresh: fetchQuote };
}
```

### SwapWidget компонент

```typescript
import React, { useState } from "react";
import { useTonConnectUI, useTonWallet } from "@tonconnect/ui-react";
import { toNano, fromNano } from "@ton/core";

const TOKENS = [
  { symbol: "TON",  address: "native",                                           decimals: 9 },
  { symbol: "USDT", address: "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs", decimals: 6 },
  { symbol: "NOT",  address: "EQAvlWFDxGF2lXm67y4yzC17wYKD9A0guwPkMs1gOsM__NOT",  decimals: 9 },
];

export function SwapWidget() {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  const [tokenIn, setTokenIn]   = useState(TOKENS[0]);
  const [tokenOut, setTokenOut] = useState(TOKENS[1]);
  const [amountIn, setAmountIn] = useState("");
  const [slippage, setSlippage] = useState(50); // 0.5%
  const [txStatus, setTxStatus] = useState<"idle" | "pending" | "success" | "error">("idle");

  const { quote, loading } = useSwapQuote(
    tokenIn.address,
    tokenOut.address,
    amountIn ? String(parseFloat(amountIn) * 10 ** tokenIn.decimals) : "",
    slippage
  );

  const handleSwap = async () => {
    if (!wallet || !quote || !amountIn) return;

    setTxStatus("pending");

    try {
      const amountInNano = BigInt(Math.floor(parseFloat(amountIn) * 10 ** tokenIn.decimals));

      // Пример для Ston.fi
      const res = await fetch("https://api.ston.fi/v1/swap/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offer_address: tokenIn.address,
          ask_address: tokenOut.address,
          units: amountInNano.toString(),
          min_ask_units: quote.minAmountOut.toString(),
          user_wallet_address: wallet.account.address,
          slippage_tolerance: slippage / 10000,
        }),
      });

      const txData = await res.json();

      await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 600,
        messages: txData.messages,
      });

      setTxStatus("success");
    } catch {
      setTxStatus("error");
    }
  };

  const switchTokens = () => {
    setTokenIn(tokenOut);
    setTokenOut(tokenIn);
    setAmountIn("");
  };

  return (
    <div className="swap-widget">
      <div className="token-input">
        <select value={tokenIn.symbol} onChange={(e) =>
          setTokenIn(TOKENS.find(t => t.symbol === e.target.value)!)
        }>
          {TOKENS.map(t => <option key={t.symbol}>{t.symbol}</option>)}
        </select>
        <input
          type="number"
          placeholder="0.0"
          value={amountIn}
          onChange={(e) => setAmountIn(e.target.value)}
        />
      </div>

      <button onClick={switchTokens} className="switch-btn">↕</button>

      <div className="token-input">
        <select value={tokenOut.symbol} onChange={(e) =>
          setTokenOut(TOKENS.find(t => t.symbol === e.target.value)!)
        }>
          {TOKENS.map(t => <option key={t.symbol}>{t.symbol}</option>)}
        </select>
        <input
          readOnly
          value={quote ? (Number(quote.amountOut) / 10 ** tokenOut.decimals).toFixed(6) : ""}
          placeholder={loading ? "Загрузка..." : "0.0"}
        />
      </div>

      {quote && (
        <div className="quote-details">
          <div>Курс: 1 {tokenIn.symbol} = {(
            Number(quote.amountOut) / 10 ** tokenOut.decimals /
            parseFloat(amountIn)
          ).toFixed(4)} {tokenOut.symbol}</div>
          <div>Price Impact: {quote.priceImpact.toFixed(2)}%</div>
          <div>Минимум получите: {(Number(quote.minAmountOut) / 10 ** tokenOut.decimals).toFixed(6)} {tokenOut.symbol}</div>
          <div>Маршрут: {quote.route}</div>
        </div>
      )}

      <div className="slippage-settings">
        <span>Slippage:</span>
        {[25, 50, 100].map(bps => (
          <button
            key={bps}
            className={slippage === bps ? "active" : ""}
            onClick={() => setSlippage(bps)}
          >
            {bps / 100}%
          </button>
        ))}
      </div>

      <button
        onClick={handleSwap}
        disabled={!wallet || !quote || txStatus === "pending"}
        className={`swap-btn ${txStatus}`}
      >
        {!wallet      ? "Подключите кошелёк" :
         !amountIn    ? "Введите сумму"      :
         loading      ? "Расчёт..."          :
         txStatus === "pending" ? "Ожидание..." :
         txStatus === "success" ? "Выполнено!"  :
         "Обменять"}
      </button>
    </div>
  );
}
```

---

## Ценовые данные и котировки

### Получение текущей цены токена

```typescript
// Через DeDust API
async function getTokenPriceDeDust(jettonMaster: string): Promise<number> {
  const res = await fetch(`https://api.dedust.io/v2/prices`);
  const prices = await res.json();

  const entry = prices.find((p: any) => p.address === jettonMaster);
  return entry ? parseFloat(entry.price) : 0;
}

// Через Ston.fi API
async function getTokenPriceStonfi(jettonMaster: string): Promise<number> {
  const res = await fetch(`https://api.ston.fi/v1/assets/${jettonMaster}`);
  const data = await res.json();
  return parseFloat(data.asset?.dex_price_usd ?? "0");
}

// Через TonAPI
async function getTokenPriceTonAPI(jettonMaster: string): Promise<number> {
  const res = await fetch(
    `https://tonapi.io/v2/rates?tokens=${jettonMaster}&currencies=usd`
  );
  const data = await res.json();
  return data.rates?.[jettonMaster]?.prices?.USD ?? 0;
}
```

---

## Типичные ошибки и их решение

### Insufficient liquidity
```
Причина: В пуле недостаточно резервов для вашего объёма
Решение: Уменьшить объём свопа или использовать агрегатор (Omniston)
Код ошибки в exit_code транзакции: обычно bounce с сообщением об ошибке
```

### Slippage exceeded (min_out не выполнен)
```
Причина: Цена изменилась за время ожидания транзакции
Поведение: Пул делает bounce — токены возвращаются пользователю
Решение: Увеличить slippage tolerance (но осторожно — риск sandwich атаки)
Отслеживание: транзакция с op::excesses придёт обратно на ваш адрес
```

### Wrong pool / pool not found
```
Причина: Пул для данной пары не существует на выбранном DEX
Решение: Проверить существование пула через Factory.getPool()
         Если пул не готов (ReadinessStatus != READY) — своп невозможен
```

### Gas estimation error
```
Причина: Недостаточно TON прикреплено для оплаты цепочки сообщений
Правило: DeDust требует ~0.25 TON газа, Ston.fi ~0.3 TON
         Для Jetton→Jetton добавьте ещё 0.1 TON
Решение: Всегда прикладывайте с запасом; излишек вернётся как excesses
```

### Транзакция зависла / не подтверждается
```
Причина: Ноды заняты; нормально — TON обрабатывает ~5 секунд
Таймаут: Если через 30 секунд нет результата — проверьте tx hash в tonviewer.com
         Смотрите цепочку out_msgs: последнее сообщение = результат свопа
```
