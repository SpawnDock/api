# Популярные токены TON (Jettons): Справочник

Справочник наиболее используемых токенов в экосистеме TON. Включает нативный TON, стейблкоины, токены DEX-платформ и community-токены.

> Все адреса — **mainnet**. Для тестнета адреса отличаются.

---

## TON (нативная монета)

| Параметр    | Значение                       |
|-------------|-------------------------------|
| Название    | Toncoin                       |
| Символ      | TON                           |
| Decimals    | 9 (наноТОН)                   |
| Тип         | Нативная монета, **не Jetton** |
| Описание    | Нативная валюта блокчейна TON. Используется для оплаты газа, стейкинга, голосования в governance. |

**Особенности:**
- Не является Jetton — не имеет master-контракта
- Хранится непосредственно на адресе кошелька
- Минимальная единица: 1 nanoTON = 0.000000001 TON
- При работе используется `toNano("1")` = `1_000_000_000n`

```typescript
import { toNano, fromNano } from "@ton/ton";

// Конвертация
const amount = toNano("1.5");   // BigInt: 1500000000n
const display = fromNano(amount); // string: "1.5"
```

---

## USD₮ (USDT — Tether on TON)

| Параметр         | Значение                                                       |
|------------------|----------------------------------------------------------------|
| Название         | Tether USD                                                     |
| Символ           | USD₮ / USDT                                                    |
| Decimals         | 6                                                              |
| Master contract  | `EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs`           |
| Эмитент          | Tether Limited                                                 |
| Описание         | Официальный Tether USD на TON. Нативный bridge от Tether, не wrapped. Самый ликвидный стейблкоин в экосистеме TON. |

**Применение:** расчёты, хранение стабильной стоимости, DeFi пулы ликвидности, p2p торговля.

**Примечание:** decimals = 6, не 9 как у большинства токенов TON.

```typescript
const USDT_MASTER = "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";
const USDT_DECIMALS = 6;

// 1 USDT = 1_000_000 (6 знаков после запятой)
const oneUSDT = 1_000_000n;
const displayAmount = (amount: bigint) =>
  (Number(amount) / 10 ** USDT_DECIMALS).toFixed(2);
```

---

## NOT (Notcoin)

| Параметр         | Значение                                                       |
|------------------|----------------------------------------------------------------|
| Название         | Notcoin                                                        |
| Символ           | NOT                                                            |
| Decimals         | 9                                                              |
| Master contract  | `EQAvlWFDxGF2lXm67y4yzC17wYKD9A0guwPkMs1gOsM__NOT`          |
| Эмитент          | Notcoin Team                                                   |
| Описание         | Токен одноимённой tap-to-earn игры в Telegram. Один из первых mass-adoption токенов в экосистеме TON/Telegram. Котируется на крупных биржах (OKX, Bybit и др.). |

**Применение:** игровая экономика, торговля, листинги на CEX.

---

## DOGS

| Параметр         | Значение                                                       |
|------------------|----------------------------------------------------------------|
| Название         | Dogs                                                           |
| Символ           | DOGS                                                           |
| Decimals         | 0                                                              |
| Master contract  | `EQCvxJy4eG8hyHBFsZ7eePxrRsUQSFE_jpptRAYBmcG_DOGS`          |
| Описание         | Community meme-токен Telegram. Один из крупнейших airdrop в истории Telegram. Котируется на Binance, OKX и других биржах. |

**Особенность:** decimals = 0 (целые токены, нет дробных единиц).

```typescript
const DOGS_MASTER = "EQCvxJy4eG8hyHBFsZ7eePxrRsUQSFE_jpptRAYBmcG_DOGS";
const DOGS_DECIMALS = 0;
// Отправка 100 DOGS:
const amount = 100n; // Без decimals
```

---

## SCALE (DeDust Governance)

| Параметр         | Значение                                                       |
|------------------|----------------------------------------------------------------|
| Название         | SCALE                                                          |
| Символ           | SCALE                                                          |
| Decimals         | 9                                                              |
| Master contract  | `EQBlqsm144Dq6SjbPI4jjZvA1hqTIP3CvHovbIfW_t-SCALE`          |
| Описание         | Governance-токен DeDust DEX — крупнейшей децентрализованной биржи на TON. Держатели SCALE участвуют в голосованиях по развитию протокола. |

**Применение:** governance DeDust, стейкинг, фарминг ликвидности.

---

## GRAM

| Параметр         | Значение                                                                    |
|------------------|-----------------------------------------------------------------------------|
| Название         | GRAM                                                                        |
| Символ           | GRAM                                                                        |
| Decimals         | 9                                                                           |
| Master contract  | `EQC47093oX5Xhb0xuk2lCr2RhS8rj-vul61u4W2UH5ORmG_O`                       |
| Описание         | Community-токен с отсылкой к оригинальному названию TON (Gram). Популярен как культурный символ в TON-сообществе. |

---

## STON (Ston.fi)

| Параметр         | Значение                                         |
|------------------|--------------------------------------------------|
| Название         | STON                                             |
| Символ           | STON                                             |
| Decimals         | 9                                                |
| Master contract  | `EQA2kCVNwVsil2EM2mB0SkXytxCqQjS4mttjDpnXmn32llPf` |
| Описание         | Governance-токен Ston.fi DEX — одной из ведущих децентрализованных бирж на TON. Используется для управления протоколом и получения части комиссий. |

---

## jUSDT (Bridged USDT)

| Параметр         | Значение                                                       |
|------------------|----------------------------------------------------------------|
| Название         | Bridged USDT (Orbit Bridge)                                    |
| Символ           | jUSDT                                                          |
| Decimals         | 6                                                              |
| Master contract  | `EQBynBO23ywHy_CgarY9NK9FTz0yDsG82PtcbSTQgGoXwiuA`           |
| Описание         | USDT, перемещённый через Orbit Bridge с Ethereum/BSC. Отличается от нативного USD₮ Tether. При интеграции важно различать jUSDT и USD₮. |

---

## jUSDC (Bridged USDC)

| Параметр         | Значение                                                       |
|------------------|----------------------------------------------------------------|
| Название         | Bridged USDC (Orbit Bridge)                                    |
| Символ           | jUSDC                                                          |
| Decimals         | 6                                                              |
| Master contract  | `EQB-ajMyi5-WKIgOHnbOGApfckUmYnYBYyvImQo4Rnh8HOB-`           |
| Описание         | USD Coin, перемещённый через Orbit Bridge. Используется в DeFi протоколах, предпочитающих USDC. |

---

## BOLT (Gaming Ecosystem)

| Параметр         | Значение                                                       |
|------------------|----------------------------------------------------------------|
| Название         | BOLT                                                           |
| Символ           | BOLT                                                           |
| Decimals         | 9                                                              |
| Описание         | Токен игровой экосистемы на TON. Используется в Telegram-играх для внутриигровых транзакций и наград. |

---

## DUST (DeDust Emissions)

| Параметр         | Значение                                                       |
|------------------|----------------------------------------------------------------|
| Название         | DUST                                                           |
| Символ           | DUST                                                           |
| Decimals         | 9                                                              |
| Описание         | Emissions-токен экосистемы DeDust. Используется в программах ликвидного майнинга и фарминга на DeDust DEX. |

---

## Программная работа с Jettons

### Получение информации о токене

```typescript
import { TonClient, JettonMaster, Address } from "@ton/ton";

const client = new TonClient({
  endpoint: "https://toncenter.com/api/v2/jsonRPC",
  apiKey: process.env.TON_API_KEY,
});

// get_jetton_data — основной метод получения данных
async function getJettonInfo(masterAddress: string) {
  const jettonMaster = client.open(
    JettonMaster.create(Address.parse(masterAddress))
  );

  const data = await jettonMaster.getJettonData();

  return {
    totalSupply: data.totalSupply,   // BigInt — общий supply
    mintable: data.mintable,          // boolean — можно ли минтить
    adminAddress: data.adminAddress,  // Address | null
    content: data.content,            // Cell с метаданными (TEP-64)
    walletCode: data.walletCode,      // Cell — код Jetton-кошелька
  };
}

// Пример
const usdtInfo = await getJettonInfo(
  "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs"
);
console.log("USDT total supply:", usdtInfo.totalSupply);
```

### Получение баланса Jetton для адреса

```typescript
import { JettonMaster, JettonWallet, Address } from "@ton/ton";

async function getJettonBalance(
  masterAddress: string,
  ownerAddress: string
): Promise<bigint> {
  const jettonMaster = client.open(
    JettonMaster.create(Address.parse(masterAddress))
  );

  // Шаг 1: получить адрес Jetton-кошелька владельца
  const jettonWalletAddress = await jettonMaster.getWalletAddress(
    Address.parse(ownerAddress)
  );

  // Шаг 2: запросить баланс из Jetton-кошелька
  try {
    const jettonWallet = client.open(
      JettonWallet.create(jettonWalletAddress)
    );
    const data = await jettonWallet.getWalletData();
    return data.balance; // BigInt
  } catch {
    // Кошелёк не деплоен — баланс 0
    return 0n;
  }
}

// Баланс USDT для адреса
const balance = await getJettonBalance(
  "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs",
  "EQ...адрес кошелька..."
);

// Форматирование с учётом decimals
const displayBalance = (Number(balance) / 10 ** 6).toFixed(2); // USDT: 6 decimals
console.log(`USDT balance: ${displayBalance}`);
```

### Получение балансов нескольких токенов

```typescript
const POPULAR_TOKENS = {
  USDT: {
    address: "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs",
    decimals: 6,
    symbol: "USD₮",
  },
  NOT: {
    address: "EQAvlWFDxGF2lXm67y4yzC17wYKD9A0guwPkMs1gOsM__NOT",
    decimals: 9,
    symbol: "NOT",
  },
  DOGS: {
    address: "EQCvxJy4eG8hyHBFsZ7eePxrRsUQSFE_jpptRAYBmcG_DOGS",
    decimals: 0,
    symbol: "DOGS",
  },
  SCALE: {
    address: "EQBlqsm144Dq6SjbPI4jjZvA1hqTIP3CvHovbIfW_t-SCALE",
    decimals: 9,
    symbol: "SCALE",
  },
  GRAM: {
    address: "EQC47093oX5Xhb0xuk2lCr2RhS8rj-vul61u4W2UH5ORmG_O",
    decimals: 9,
    symbol: "GRAM",
  },
} as const;

type TokenSymbol = keyof typeof POPULAR_TOKENS;

interface TokenBalance {
  symbol: string;
  balance: bigint;
  decimals: number;
  formatted: string;
}

async function getAllTokenBalances(
  ownerAddress: string
): Promise<TokenBalance[]> {
  const results = await Promise.allSettled(
    Object.entries(POPULAR_TOKENS).map(async ([key, token]) => {
      const balance = await getJettonBalance(token.address, ownerAddress);
      return {
        symbol: token.symbol,
        balance,
        decimals: token.decimals,
        formatted: formatTokenAmount(balance, token.decimals),
      };
    })
  );

  return results
    .filter((r): r is PromiseFulfilledResult<TokenBalance> => r.status === "fulfilled")
    .map((r) => r.value)
    .filter((t) => t.balance > 0n); // Только ненулевые балансы
}

function formatTokenAmount(amount: bigint, decimals: number): string {
  if (decimals === 0) return amount.toString();
  const divisor = 10 ** decimals;
  const whole = amount / BigInt(divisor);
  const fraction = amount % BigInt(divisor);
  const fractionStr = fraction.toString().padStart(decimals, "0");
  // Убираем незначимые нули
  const trimmed = fractionStr.replace(/0+$/, "");
  return trimmed ? `${whole}.${trimmed}` : whole.toString();
}
```

### Получение данных через TONAPI

```typescript
// TONAPI возвращает балансы всех Jetton одним запросом
async function getTokenBalancesViaAPI(ownerAddress: string) {
  const response = await fetch(
    `https://tonapi.io/v2/accounts/${ownerAddress}/jettons?supported_extensions=custom_payload&currencies=usd,ton`
  );

  const data = await response.json();

  // data.balances — массив с балансами всех Jettons
  return data.balances.map((item: any) => ({
    address: item.jetton.address,
    symbol: item.jetton.symbol,
    name: item.jetton.name,
    decimals: item.jetton.decimals,
    balance: item.balance,          // строка в наименьших единицах
    price_usd: item.price?.prices?.USD, // цена в USD если доступна
  }));
}
```

---

## Работа с decimals

### Правила форматирования

```typescript
// Большинство токенов TON: 9 decimals (как nanoTON)
const TON_DECIMALS = 9;

// Стейблкоины (USDT, USDC): 6 decimals (как в Ethereum)
const STABLECOIN_DECIMALS = 6;

// Некоторые токены: 0 decimals (DOGS)
const DOGS_DECIMALS = 0;

// Универсальный форматтер
function formatAmount(
  rawAmount: bigint | string,
  decimals: number,
  displayDecimals?: number
): string {
  const amount = typeof rawAmount === "string" ? BigInt(rawAmount) : rawAmount;

  if (decimals === 0) return amount.toString();

  const divisor = BigInt(10 ** decimals);
  const wholePart = amount / divisor;
  const fracPart = amount % divisor;

  const fracStr = fracPart
    .toString()
    .padStart(decimals, "0")
    .slice(0, displayDecimals ?? decimals)
    .replace(/0+$/, "");

  return fracStr ? `${wholePart}.${fracStr}` : wholePart.toString();
}

// Парсинг пользовательского ввода в rawAmount
function parseAmount(humanAmount: string, decimals: number): bigint {
  if (decimals === 0) return BigInt(Math.round(parseFloat(humanAmount)));

  const [whole, frac = ""] = humanAmount.split(".");
  const fracPadded = frac.slice(0, decimals).padEnd(decimals, "0");
  return BigInt(whole) * BigInt(10 ** decimals) + BigInt(fracPadded);
}

// Примеры
console.log(formatAmount(1_500_000n, 6));           // "1.5" (USDT)
console.log(formatAmount(1_500_000_000n, 9));       // "1.5" (TON/NOT)
console.log(formatAmount(100n, 0));                 // "100" (DOGS)
console.log(parseAmount("1.5", 6));                 // 1500000n (USDT)
console.log(parseAmount("1.5", 9));                 // 1500000000n (TON)
```

---

## Где искать адреса токенов

### Рекомендуемые источники

1. **Tonviewer.com** — `https://tonviewer.com/`
   - Поиск по имени/символу токена
   - Страница токена содержит master contract address
   - Показывает держателей и объём

2. **TONAPI** — `https://tonapi.io/`
   - REST API с поиском по токенам
   - `GET /v2/jettons?search=USDT`

3. **CoinGecko / CoinMarketCap**
   - Для листинговых токенов указан адрес контракта на TON

4. **DeDust.io / Ston.fi**
   - Пулы ликвидности: каждый токен имеет ссылку на master contract

5. **Официальные репозитории**
   - GitHub проекта (pinned repo или ADDRESSES.md)

### Поиск через API

```typescript
// Поиск Jetton по названию через TONAPI
async function searchJetton(query: string) {
  const response = await fetch(
    `https://tonapi.io/v2/jettons?search=${encodeURIComponent(query)}&limit=10`
  );
  const data = await response.json();

  return data.jettons.map((j: any) => ({
    address: j.address,
    name: j.metadata?.name,
    symbol: j.metadata?.symbol,
    decimals: j.metadata?.decimals,
    totalSupply: j.total_supply,
    holders: j.holders_count,
    verified: j.verification === "whitelist",
  }));
}

// Верификация — важно использовать только верифицированные токены
const results = await searchJetton("USDT");
const verified = results.filter((j: any) => j.verified);
```

---

## Безопасность при работе с токенами

### Проверка адреса перед использованием

```typescript
// ВСЕГДА проверяйте адрес master contract из надёжного источника
// Не доверяйте адресам из непроверенных источников

const VERIFIED_TOKENS = {
  "USD₮": "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs",
  NOT:   "EQAvlWFDxGF2lXm67y4yzC17wYKD9A0guwPkMs1gOsM__NOT",
  DOGS:  "EQCvxJy4eG8hyHBFsZ7eePxrRsUQSFE_jpptRAYBmcG_DOGS",
  SCALE: "EQBlqsm144Dq6SjbPI4jjZvA1hqTIP3CvHovbIfW_t-SCALE",
  GRAM:  "EQC47093oX5Xhb0xuk2lCr2RhS8rj-vul61u4W2UH5ORmG_O",
  STON:  "EQA2kCVNwVsil2EM2mB0SkXytxCqQjS4mttjDpnXmn32llPf",
  jUSDT: "EQBynBO23ywHy_CgarY9NK9FTz0yDsG82PtcbSTQgGoXwiuA",
  jUSDC: "EQB-ajMyi5-WKIgOHnbOGApfckUmYnYBYyvImQo4Rnh8HOB-",
} as const;

function isVerifiedToken(address: string): boolean {
  return Object.values(VERIFIED_TOKENS).includes(address as any);
}
```

---

## Ссылки

- **Tonviewer:** https://tonviewer.com
- **TONAPI:** https://tonapi.io
- **DeDust DEX:** https://dedust.io
- **Ston.fi DEX:** https://ston.fi
- **TON-стандарт Jetton (TEP-74):** https://github.com/ton-blockchain/TEPs/blob/master/text/0074-jettons-standard.md
- **@ton/ton SDK (JettonMaster):** https://github.com/ton-org/ton
