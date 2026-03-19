# TON DNS: Децентрализованная система доменных имён

## Что такое TON DNS

**TON DNS** — децентрализованная система доменных имён, встроенная в блокчейн TON. Позволяет привязывать человекочитаемые имена (например, `foundation.ton`) к адресам кошельков, смарт-контрактам, ADNL-адресам (TON Sites) и другим ресурсам экосистемы TON.

В отличие от традиционного DNS (централизованного ICANN), TON DNS полностью децентрализован: записи хранятся в смарт-контрактах блокчейна, а разрешение имён происходит через вызовы get-методов контрактов.

### Стандарт: TEP-81

TON DNS реализован по стандарту [TEP-81](https://github.com/ton-blockchain/TEPs/blob/master/text/0081-dns-standard.md), который определяет:

- Интерфейс DNS-резолвера (`dnsresolve` get-метод)
- Форматы записей (категории доменов)
- Алгоритм рекурсивного разрешения

---

## Типы доменов

### .ton домены

Основные домены экосистемы TON. Пример: `foundation.ton`, `wallet.ton`

- Регистрируются через DNS-аукционы в смарт-контрактах
- Регистрация на 1 год, затем продление
- Поддерживают все типы DNS-записей
- Корневой контракт: `EQCA14o1-VWhS2efqoh_9M1b_A9DtKTuoqfmkn83AbJzwnPi`

### .t.me домены

Домены, привязанные к Telegram-аккаунтам и каналам. Пример: `durov.t.me`

- Создаются автоматически при регистрации Telegram-аккаунта/@юзернейм
- Интеграция: Telegram Fragment и TON DNS
- Позволяют отправлять TON напрямую через @username в некоторых кошельках
- Корневой контракт отличается от .ton

### Сравнение

| Параметр          | .ton                     | .t.me                        |
|-------------------|--------------------------|------------------------------|
| Регистрация       | DNS аукцион              | Автоматически через Telegram |
| Стоимость         | Платная (аукцион/продление) | Бесплатно                 |
| Обновление записей| Владелец домена          | Владелец Telegram-аккаунта  |
| Поддержка субдоменов | Да                   | Ограничено                   |

---

## Как работает разрешение имён

### Алгоритм рекурсивного разрешения

Разрешение имени `foundation.ton` происходит так:

```
1. Запрос к Root DNS контракту
   → dnsresolve("foundation.ton", category)
   → Возвращает: адрес контракта foundation.ton

2. Запрос к контракту foundation.ton
   → dnsresolve("", category)  // пустая строка — конечный узел
   → Возвращает: DNS-запись (адрес кошелька и т.д.)
```

Для субдомена `sub.foundation.ton`:

```
1. Root → dnsresolve("sub.foundation.ton") → адрес foundation.ton контракта
2. foundation.ton → dnsresolve("sub") → адрес sub-контракта или конечная запись
```

### Кодирование доменного имени

Доменные имена в TON DNS кодируются в **байты с нулевым терминатором**:

```
"foundation.ton" → байты + 0x00 терминатор
```

Части имени разделяются нулевыми байтами и идут в **обратном порядке** (от корня к листу):

```
"foundation.ton" → [0x00]["ton"][0x00]["foundation"][0x00]
```

### Get-метод dnsresolve

Каждый DNS-контракт реализует:

```
dnsresolve(domain: Slice, category: int) → (int prefix_len, Cell dns_record)
```

- `domain` — остаток имени для разрешения (bytes)
- `category` — тип запрашиваемой записи (SHA256 от имени категории)
- `prefix_len` — сколько байт домена был разрешён
- `dns_record` — Cell с данными записи

---

## Типы DNS-записей

| Категория       | SHA256 hex                  | Описание                              |
|-----------------|-----------------------------|---------------------------------------|
| `wallet`        | `e8d44050873dba865aa7c170ab4cce64d90839a34dcfd6cf71d14e0205443b1b` | Адрес TON-кошелька |
| `site`          | `fbae041b02c41ed0fd8a4efb039bc780dd6af4a1f0c420f42561ae705dda575f` | ADNL-адрес TON Site |
| `storage`       | `b6f9f4a21f5b74a8b90b10b61d6f9efef2e24f4d3c0e7e4c3a4f5e6b9c8d7a2` | TON Storage bag |
| `dns`           | `19f02441edd2e9ae6c4d0ab6a4af64b61d4e9e4f8fa7d4d8e7c6b5a4c3b2a1f0` | Субдомен резолвер |

---

## Регистрация .ton доменов

### Через DNS аукцион

Регистрация происходит через контракт DNS аукциона:

1. Проверить доступность домена на [dns.ton.org](https://dns.ton.org) или [getgems.io/collection/ton-dns](https://getgems.io)
2. Участвовать в аукционе (ставки в TON)
3. После победы — домен деплоится как NFT
4. Настроить DNS-записи через интерфейс

Домены торгуются на NFT маркетплейсах (GetGems, TON Diamonds) как обычные NFT.

---

## Прямое разрешение: домен → адрес

### Через @ton/ton SDK

```typescript
import { TonClient, Address, DNS_CATEGORY_WALLET } from "@ton/ton";
import { toNano } from "@ton/ton";

const client = new TonClient({
  endpoint: "https://toncenter.com/api/v2/jsonRPC",
  apiKey: process.env.TON_API_KEY,
});

// Разрешение .ton домена в адрес кошелька
async function resolveTonDomain(domain: string): Promise<Address | null> {
  try {
    const dns = client.open(
      DNSResolver.create() // Корневой DNS резолвер
    );

    const resolvedAddress = await dns.getWalletAddress(domain);
    return resolvedAddress;
  } catch (error) {
    console.error(`Ошибка разрешения домена ${domain}:`, error);
    return null;
  }
}

// Использование
const address = await resolveTonDomain("foundation.ton");
if (address) {
  console.log(`foundation.ton → ${address.toString()}`);
}
```

### Через TON API (HTTP)

```typescript
async function resolveDomainViaAPI(domain: string): Promise<string | null> {
  const response = await fetch(
    `https://tonapi.io/v2/dns/${encodeURIComponent(domain)}/resolve`
  );

  if (!response.ok) return null;

  const data = await response.json();
  // data.wallet.address — адрес кошелька
  return data.wallet?.address ?? null;
}

// TONAPI также предоставляет расширенную информацию
async function getDomainInfo(domain: string) {
  const response = await fetch(
    `https://tonapi.io/v2/dns/${encodeURIComponent(domain)}`
  );
  const data = await response.json();

  return {
    address: data.item?.address,
    expiringAt: data.item?.dns?.expiring_at,
    walletAddress: data.wallet?.address,
    sites: data.sites,
  };
}
```

### Низкоуровневое разрешение через dnsresolve

```typescript
import { Address, TupleReader, beginCell } from "@ton/ton";

// Корневой DNS-контракт TON
const ROOT_DNS_ADDRESS = "EQCA14o1-VWhS2efqoh_9M1b_A9DtKTuoqfmkn83AbJzwnPi";

// Категория wallet (SHA256 от строки "wallet")
const DNS_CATEGORY_WALLET =
  "e8d44050873dba865aa7c170ab4cce64d90839a34dcfd6cf71d14e0205443b1b";

async function resolveDNSLowLevel(domain: string): Promise<Address | null> {
  // Конвертация домена в байты
  function encodeDomain(domain: string): Buffer {
    // Разбиваем по точкам, переворачиваем, кодируем
    const parts = domain.toLowerCase().split(".").reverse();
    const bytes: number[] = [0]; // Начальный нулевой байт (корень)

    for (const part of parts) {
      bytes.push(...Buffer.from(part, "ascii"));
      bytes.push(0); // Разделитель
    }

    return Buffer.from(bytes);
  }

  const domainBytes = encodeDomain(domain);

  const result = await client.runMethod(
    Address.parse(ROOT_DNS_ADDRESS),
    "dnsresolve",
    [
      { type: "slice", cell: beginCell().storeBuffer(domainBytes).endCell() },
      {
        type: "int",
        value: BigInt("0x" + DNS_CATEGORY_WALLET),
      },
    ]
  );

  const reader = new TupleReader(result.stack);
  const prefixLen = reader.readNumber();
  const dnsRecord = reader.readCellOpt();

  if (!dnsRecord) return null;

  // Парсинг DNS-записи кошелька
  const slice = dnsRecord.beginParse();
  slice.loadUint(16); // prefix
  const address = slice.loadAddress();

  return address;
}
```

---

## Обратное разрешение: адрес → домен

```typescript
// Обратное разрешение через TONAPI
async function reverseResolve(walletAddress: string): Promise<string | null> {
  const response = await fetch(
    `https://tonapi.io/v2/accounts/${walletAddress}`
  );

  if (!response.ok) return null;

  const data = await response.json();
  // Поле name содержит привязанное доменное имя если есть
  return data.name ?? null;
}

// Через toncenter API
async function reverseResolveToncenter(
  address: string
): Promise<string | null> {
  const response = await fetch(
    `https://toncenter.com/api/v3/accountDnsBackResolve?address=${address}`
  );

  const data = await response.json();
  return data.domain ?? null;
}

// Пример использования
const domain = await reverseResolve("EQD...addresshere...");
console.log(domain); // "foundation.ton" или null
```

---

## Использование DNS в TMA

### React hook для разрешения доменов

```typescript
import { useState, useEffect } from "react";
import { useTonClient } from "@tonconnect/ui-react";

interface DomainResolution {
  address: string | null;
  isLoading: boolean;
  error: string | null;
}

export function useDomainResolution(input: string): DomainResolution {
  const [state, setState] = useState<DomainResolution>({
    address: null,
    isLoading: false,
    error: null,
  });

  useEffect(() => {
    if (!input) {
      setState({ address: null, isLoading: false, error: null });
      return;
    }

    // Если введён обычный адрес TON — возвращаем как есть
    if (input.match(/^(EQ|UQ|0:)/)) {
      setState({ address: input, isLoading: false, error: null });
      return;
    }

    // Если домен .ton или .t.me
    if (input.endsWith(".ton") || input.endsWith(".t.me")) {
      setState((s) => ({ ...s, isLoading: true, error: null }));

      resolveDomainViaAPI(input)
        .then((address) => {
          if (address) {
            setState({ address, isLoading: false, error: null });
          } else {
            setState({
              address: null,
              isLoading: false,
              error: `Домен ${input} не найден`,
            });
          }
        })
        .catch(() => {
          setState({
            address: null,
            isLoading: false,
            error: "Ошибка разрешения домена",
          });
        });
    }
  }, [input]);

  return state;
}
```

### Компонент ввода адреса с DNS

```typescript
import React, { useState } from "react";
import { useDomainResolution } from "./hooks/useDomainResolution";

export function AddressInput({
  onResolve,
}: {
  onResolve: (address: string) => void;
}) {
  const [input, setInput] = useState("");
  const { address, isLoading, error } = useDomainResolution(input);

  // Уведомляем родительский компонент когда адрес разрешён
  React.useEffect(() => {
    if (address) onResolve(address);
  }, [address, onResolve]);

  return (
    <div className="address-input-container">
      <input
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Адрес или домен (например: wallet.ton)"
        className={error ? "error" : ""}
      />

      {isLoading && <span className="hint loading">Разрешение домена...</span>}

      {address && input !== address && (
        <span className="hint success">
          ✓ {input} → {address.slice(0, 8)}...{address.slice(-6)}
        </span>
      )}

      {error && <span className="hint error">{error}</span>}
    </div>
  );
}
```

### Отправка на доменное имя через TON Connect

```typescript
import { useTonConnectUI } from "@tonconnect/ui-react";
import { beginCell, toNano } from "@ton/ton";

export function useSendToAddress() {
  const [tonConnectUI] = useTonConnectUI();

  const sendToAddressOrDomain = async (
    recipient: string, // Адрес или домен
    amount: string,   // В TON
    comment?: string
  ): Promise<void> => {
    // Разрешаем домен если нужно
    let resolvedAddress = recipient;

    if (recipient.endsWith(".ton") || recipient.endsWith(".t.me")) {
      const resolved = await resolveDomainViaAPI(recipient);
      if (!resolved) {
        throw new Error(`Домен ${recipient} не найден или не имеет wallet записи`);
      }
      resolvedAddress = resolved;
    }

    // Формируем тело с комментарием
    const body = comment
      ? beginCell()
          .storeUint(0, 32)
          .storeStringTail(comment)
          .endCell()
          .toBoc()
          .toString("base64")
      : undefined;

    // Отправляем через TON Connect
    await tonConnectUI.sendTransaction({
      validUntil: Math.floor(Date.now() / 1000) + 300,
      messages: [
        {
          address: resolvedAddress,
          amount: toNano(amount).toString(),
          ...(body ? { payload: body } : {}),
        },
      ],
    });
  };

  return { sendToAddressOrDomain };
}
```

---

## Субдомены

### Настройка субдоменов

Владелец .ton домена может настроить субдомены, указав DNS-резолвер контракт в записи типа `dns`:

```
root.ton
├── api.root.ton   → адрес бэкенда
├── app.root.ton   → TON Site ADNL
└── pay.root.ton   → адрес кошелька для платежей
```

Для управления субдоменами деплоится отдельный **subdomain manager** контракт.

### Пример резолвинга субдомена

```typescript
async function resolveSubdomain(subdomain: string): Promise<string | null> {
  // "pay.myproject.ton" разрешается поэтапно:
  // 1. Root DNS → myproject.ton контракт
  // 2. myproject.ton → запись "pay" субдомена
  const result = await resolveDomainViaAPI(subdomain);
  return result;
}
```

---

## Отображение доменов в UI

### Получение доменного имени аккаунта

```typescript
interface AccountInfo {
  address: string;
  displayName: string; // домен или сокращённый адрес
  domain: string | null;
}

async function getAccountDisplayInfo(address: string): Promise<AccountInfo> {
  const domain = await reverseResolve(address);

  return {
    address,
    displayName: domain ?? shortenAddress(address),
    domain,
  };
}

function shortenAddress(address: string, chars = 6): string {
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

// В компоненте
function AccountCard({ address }: { address: string }) {
  const [info, setInfo] = useState<AccountInfo | null>(null);

  useEffect(() => {
    getAccountDisplayInfo(address).then(setInfo);
  }, [address]);

  if (!info) return <span>Загрузка...</span>;

  return (
    <div className="account-card">
      <strong>{info.displayName}</strong>
      {info.domain && <small>{info.address.slice(0, 8)}...</small>}
    </div>
  );
}
```

---

## Deep Linking с DNS

TON DNS интегрирован с deep link протоколом `ton://`:

```
ton://transfer/foundation.ton?amount=1000000000&text=Hello
```

```typescript
function createDomainTransferLink(
  domain: string,
  amountNano: string,
  comment?: string
): string {
  const params = new URLSearchParams({
    amount: amountNano,
    ...(comment ? { text: comment } : {}),
  });

  return `ton://transfer/${domain}?${params.toString()}`;
}

// Например
const link = createDomainTransferLink("foundation.ton", "1000000000", "Donation");
// → "ton://transfer/foundation.ton?amount=1000000000&text=Donation"
```

---

## Ссылки

- **TEP-81 DNS Standard:** https://github.com/ton-blockchain/TEPs/blob/master/text/0081-dns-standard.md
- **TON DNS сайт:** https://dns.ton.org
- **TONAPI DNS методы:** https://tonapi.io/api-v2#tag/DNS
- **TON DNS NFT (GetGems):** https://getgems.io/collection/ton-dns
- **@ton/ton SDK:** https://github.com/ton-org/ton
