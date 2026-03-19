# Версии кошельков TON — история, отличия, выбор

В экосистеме TON существует несколько версий смарт-контракта кошелька. Выбор версии влияет на доступные функции, максимальное количество сообщений в транзакции, поддержку плагинов и возможность газовой спонсорской оплаты.

---

## История развития кошельков TON

### v1, v2 — первые версии (устаревшие)

- Выпущены в 2018–2019 годах во время первоначального запуска TON
- Базовая функциональность: хранение TON, подпись транзакций
- **Не используются** в современных приложениях
- v1 не поддерживает seqno-запросы, v2 добавил expire_at
- Не рекомендуется создавать кошельки этих версий

### v3 (v3r1, v3r2) — базовая версия

- v3r1 и v3r2 — минорные ревизии одной версии
- До 4 исходящих сообщений за одну транзакцию
- Поддержка seqno (счётчик транзакций для защиты от replay-атак)
- `v3r2` — более распространённая ревизия, используется на некоторых биржах
- Нет поддержки плагинов и расширений
- Нет gasless-транзакций

### v4 (v4r2) — с поддержкой плагинов

- Выпущен ~2022 год, до недавнего времени был стандартом Tonkeeper
- До 4 исходящих сообщений за транзакцию
- **Система плагинов**: сторонние контракты могут выполнять действия от имени кошелька
- Главное применение плагинов — **подписочные контракты** (автоматические регулярные платежи)
- v4r2 — единственная активно используемая ревизия

### v5r1 (W5) — современный стандарт

- Выпущен в 2024 году, текущий стандарт по умолчанию в Tonkeeper и TON Space
- **До 255 внутренних сообщений** за одну транзакцию (против 4 в v3/v4)
- **Gasless-транзакции**: платёж газа может покрыть третья сторона (relayer)
- Расширенные режимы аутентификации
- Подписанные расширения (signed extensions)
- Обратно совместим с v4 по базовому интерфейсу

### Agentic — кошелёк для ИИ-агентов

- Специализированный дизайн для автономных ИИ-агентов
- Основан на NFT-контрактах, а не стандартном контракте кошелька
- Двухключевая модель: Owner (владелец) + Operator (оператор)
- Развёртывается через коллекции контрактов
- Подробнее: `knowledge/guides/ton-agentic-wallets.md`

---

## Таблица сравнения функций

| Функция | v3r2 | v4r2 | v5r1 (W5) | Agentic |
|---------|------|------|-----------|---------|
| Макс. сообщений/транзакция | 4 | 4 | 255 | зависит от реализации |
| Плагины/расширения | Нет | Да | Да | Н/Д |
| Gasless-транзакции | Нет | Нет | Да | Нет |
| Подписанные расширения | Нет | Нет | Да | Н/Д |
| Защита от replay (seqno) | Да | Да | Да | Н/Д |
| Поддержка подписок | Нет | Да | Да | Нет |
| ИИ-агент поддержка | Нет | Нет | Нет | Да |
| Используется в Tonkeeper | Нет | Старые | Да (новые) | Н/Д |
| Статус | Устарел | Активен | Рекомендован | Специализированный |

---

## v5r1 (W5) — подробный разбор

### 255 сообщений за транзакцию

Главное технологическое преимущество v5r1 — возможность отправить до 255 внутренних сообщений в рамках одной транзакции. Это критично для:

- Сложных DeFi-операций (многошаговые свопы)
- Batch-операций (массовые переводы airdrop)
- Автоматизированных стратегий (ребалансировка портфеля)

### Gasless-транзакции

В v5r1 введён механизм **gasless-транзакций**: пользователь подписывает транзакцию, а gas (сетевую комиссию в TON) оплачивает relayer-сервис. Пользователь платит комиссию в jetton (например, USDT), а relayer конвертирует её и оплачивает газ.

Это позволяет новым пользователям работать с dApp без предварительной покупки TON.

### Создание кошелька v5r1 программно

```typescript
import { WalletContractV5R1, TonClient, internal } from '@ton/ton';
import { mnemonicNew, mnemonicToPrivateKey } from '@ton/crypto';
import { toNano } from '@ton/core';

async function createWalletV5R1() {
  // 1. Генерация мнемоники и ключей
  const mnemonic = await mnemonicNew(24);
  const keyPair = await mnemonicToPrivateKey(mnemonic);

  // 2. Создание объекта контракта кошелька
  const wallet = WalletContractV5R1.create({
    publicKey: keyPair.publicKey,
    workchain: 0, // основная цепочка (0 = basechain)
  });

  console.log('Мнемоника:', mnemonic.join(' '));
  console.log('Адрес кошелька:', wallet.address.toString({
    urlSafe: true,
    bounceable: false, // non-bounceable для кошельков
  }));

  // 3. Подключение к сети
  const client = new TonClient({
    endpoint: 'https://toncenter.com/api/v2/jsonRPC',
    apiKey: process.env.TONCENTER_API_KEY,
  });

  // 4. Проверка: задеплоен ли кошелёк
  const isDeployed = await client.isContractDeployed(wallet.address);
  console.log('Задеплоен:', isDeployed);

  // 5. Кошелёк деплоится автоматически при первом входящем переводе
  // Отправьте любой TON на адрес выше, затем сделайте первую исходящую транзакцию

  return { mnemonic, wallet, keyPair };
}

// Отправка транзакции от имени v5r1 кошелька
async function sendFromV5R1(
  client: TonClient,
  wallet: WalletContractV5R1,
  keyPair: KeyPair,
  to: string,
  amount: bigint
) {
  const contract = client.open(wallet);
  const seqno = await contract.getSeqno();

  await contract.sendTransfer({
    seqno,
    secretKey: keyPair.secretKey,
    messages: [
      internal({
        to,
        value: amount,
        body: 'Перевод',
      }),
    ],
    sendMode: 3, // PAY_GAS_SEPARATELY + IGNORE_ERRORS
  });
}
```

---

## v4r2 — подробный разбор

### Система плагинов

Плагины в v4r2 — это сторонние смарт-контракты, которые могут быть авторизованы кошельком для выполнения действий от его имени. Основное применение — **подписочные платежи**:

1. Пользователь устанавливает плагин-подписку
2. Сервис периодически вызывает плагин
3. Плагин снимает оплату без дополнительного подтверждения пользователя

### Создание кошелька v4r2

```typescript
import { WalletContractV4, TonClient, internal } from '@ton/ton';
import { mnemonicNew, mnemonicToPrivateKey } from '@ton/crypto';

async function createWalletV4R2() {
  const mnemonic = await mnemonicNew(24);
  const keyPair = await mnemonicToPrivateKey(mnemonic);

  // WalletContractV4 по умолчанию = v4r2
  const wallet = WalletContractV4.create({
    publicKey: keyPair.publicKey,
    workchain: 0,
  });

  console.log('Адрес v4r2:', wallet.address.toString({
    urlSafe: true,
    bounceable: false,
  }));

  return { mnemonic, wallet, keyPair };
}

// Отправка нескольких сообщений (до 4) за одну транзакцию
async function batchSendV4R2(
  client: TonClient,
  wallet: WalletContractV4,
  keyPair: KeyPair
) {
  const contract = client.open(wallet);
  const seqno = await contract.getSeqno();

  await contract.sendTransfer({
    seqno,
    secretKey: keyPair.secretKey,
    messages: [
      internal({ to: 'EQD...addr1', value: toNano('0.1') }),
      internal({ to: 'EQD...addr2', value: toNano('0.2') }),
      internal({ to: 'EQD...addr3', value: toNano('0.3') }),
      internal({ to: 'EQD...addr4', value: toNano('0.4') }),
      // Максимум 4 сообщения для v4r2
    ],
  });
}
```

---

## Agentic кошелёк — специальный дизайн для агентов

### Концепция

Agentic-кошелёк не является стандартным контрактом кошелька TON. Вместо этого он построен на основе NFT-инфраструктуры:

- Каждый агентный кошелёк — это **NFT item** из специальной коллекции
- **Owner** — исходный владелец, имеет полные права
- **Operator** — ключ оператора (агента), может выполнять ограниченные действия
- Коллекция управляет развёртыванием и обновлением контрактов

### Для чего нужен

- ИИ-агенты, которым нужен собственный кошелёк без доступа к полному приватному ключу
- Разделение ролей: пользователь владеет, агент управляет
- Возможность отзыва прав у агента без смены кошелька
- Коллекционирование и торговля правами агентов как NFT

Подробнее о реализации и API: `knowledge/guides/ton-agentic-wallets.md`

---

## Выбор версии кошелька

### Для конечных пользователей

- **v5r1 (W5)** — рекомендован для всех новых кошельков
- Tonkeeper и TON Space по умолчанию создают v5r1 с 2024 года
- Если пользователь использует старый Tonkeeper — скорее всего v4r2

### Для dApp-разработчиков

При подключении через TonConnect не нужно знать версию кошелька — TonConnect абстрагирует это.

Однако при прямой работе с кошельком через SDK:

```typescript
import { TonClient } from '@ton/ton';
import { Address } from '@ton/core';

// Определение версии кошелька по коду контракта
async function detectWalletVersion(address: string) {
  const client = new TonClient({
    endpoint: 'https://toncenter.com/api/v2/jsonRPC',
  });

  const addr = Address.parse(address);
  const state = await client.getContractState(addr);

  if (!state.code) return 'not_deployed';

  // Хеши кодов известных версий кошельков
  const codeHash = state.code.hash().toString('hex');

  const knownHashes: Record<string, string> = {
    'b61041a58a7980b946e8fb9e198e4c88db8c28832e4f5a8e3c1ad';: 'v3r2',
    'fe9530d3243853083e3c5cba82b50f6a5ef':                     'v4r2',
    ''; // добавьте актуальные хеши из документации TON
  };

  return knownHashes[codeHash] ?? 'unknown';
}
```

### Матрица решений

| Задача | Рекомендуемая версия |
|--------|---------------------|
| Новый кошелёк пользователя | v5r1 |
| Совместимость со старыми кошельками | v4r2 + v5r1 |
| Подписочные платежи | v4r2 (плагины) |
| Batch-транзакции (>4 сообщений) | v5r1 |
| Gasless UX для новых пользователей | v5r1 |
| ИИ-агент с автономными действиями | Agentic |
| Интеграция с биржами (legacy) | v3r2 поддержка |

---

## Адреса кошельков TON

### Bounceable vs Non-bounceable

TON использует два формата адресов:

- **Bounceable** (`EQ...`) — средства возвращаются отправителю при ошибке. Используется для смарт-контрактов.
- **Non-bounceable** (`UQ...`) — средства не возвращаются. **Используется для кошельков**.

При отправке TON на кошелёк пользователя всегда используйте non-bounceable формат. Это защищает пользователя от потери средств при попытке отправить на незадеплоенный кошелёк.

```typescript
import { Address } from '@ton/core';

const address = Address.parse('EQD...');

// Non-bounceable (для кошельков)
const userFriendly = address.toString({ urlSafe: true, bounceable: false });
// Результат: UQD...

// Bounceable (для контрактов)
const bounceableAddr = address.toString({ urlSafe: true, bounceable: true });
// Результат: EQD...

// Raw формат (для внутреннего использования)
const rawAddr = address.toRawString();
// Результат: 0:abcdef1234...
```

### Testnet vs Mainnet адреса

Адреса технически одинаковы, но сети полностью изолированы. Тестнет адреса имеют другой префикс:

- Testnet non-bounceable: `kQ...`
- Testnet bounceable: `kf...`

```typescript
import { Address } from '@ton/core';

// Проверка: тот же приватный ключ, но сеть другая
const wallet = WalletContractV5R1.create({
  publicKey: keyPair.publicKey,
  workchain: 0,
});

// Mainnet адрес
const mainnetAddr = wallet.address.toString({
  urlSafe: true,
  bounceable: false,
  testOnly: false,
});

// Testnet адрес
const testnetAddr = wallet.address.toString({
  urlSafe: true,
  bounceable: false,
  testOnly: true,
});

console.log('Mainnet:', mainnetAddr); // UQ...
console.log('Testnet:', testnetAddr); // kQ...
```

### Raw формат

Raw-адрес используется в API и внутренних операциях:

```
0:abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890
^-- workchain (0 = basechain, -1 = masterchain)
```

```typescript
import { Address } from '@ton/core';

// Конвертация raw → user-friendly
const raw = '0:abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890';
const addr = Address.parseRaw(raw);
console.log(addr.toString({ urlSafe: true, bounceable: false })); // UQ...

// Из user-friendly → raw
const addr2 = Address.parse('UQD...');
console.log(addr2.toRawString()); // 0:...
```

---

## Деплой кошелька и первичное финансирование

Кошелёк в TON **не существует в блокчейне** до первого деплоя. Деплой происходит автоматически при:

1. Получении первого входящего TON (кошелёк становится `uninit` → получает баланс)
2. Первой исходящей транзакции (деплоится код контракта, `uninit` → `active`)

```typescript
import { WalletContractV5R1, TonClient, internal } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';

async function deployAndFundWallet() {
  const mnemonic = ['word1', 'word2', /* ... 24 слова */];
  const keyPair = await mnemonicToPrivateKey(mnemonic);

  const wallet = WalletContractV5R1.create({
    publicKey: keyPair.publicKey,
    workchain: 0,
  });

  const client = new TonClient({
    endpoint: 'https://toncenter.com/api/v2/jsonRPC',
    apiKey: process.env.TONCENTER_API_KEY,
  });

  const contract = client.open(wallet);

  // Проверяем статус
  const isDeployed = await client.isContractDeployed(wallet.address);
  console.log('Статус деплоя:', isDeployed ? 'активен' : 'не задеплоен');

  if (!isDeployed) {
    console.log('Отправьте минимум 0.05 TON на адрес:', wallet.address.toString({
      urlSafe: true,
      bounceable: false,
    }));

    // После получения TON выполните первую транзакцию для деплоя
    // (можно отправить самому себе)
    const seqno = await contract.getSeqno();
    await contract.sendTransfer({
      seqno,
      secretKey: keyPair.secretKey,
      messages: [
        internal({
          to: wallet.address, // отправка самому себе для деплоя
          value: toNano('0.01'),
          bounce: false,
        }),
      ],
    });

    console.log('Транзакция деплоя отправлена');
  }
}
```

---

## Работа с несколькими версиями в одном приложении

При разработке dApp рекомендуется поддерживать как v4r2, так и v5r1:

```typescript
import {
  WalletContractV4,
  WalletContractV5R1,
} from '@ton/ton';

type WalletVersion = 'v4r2' | 'v5r1';

function createWallet(publicKey: Buffer, version: WalletVersion = 'v5r1') {
  switch (version) {
    case 'v4r2':
      return WalletContractV4.create({ publicKey, workchain: 0 });
    case 'v5r1':
      return WalletContractV5R1.create({ publicKey, workchain: 0 });
    default:
      throw new Error(`Неизвестная версия кошелька: ${version}`);
  }
}
```

---

## Дополнительные ссылки

- Спецификация v5r1 (W5): https://github.com/ton-blockchain/wallet-contract-v5
- Спецификация v4r2: https://github.com/ton-blockchain/wallet-contract
- TON Wallet Contracts на NPM: `@ton/ton` включает все версии
- Tonkeeper блог о переходе на W5: https://blog.tonkeeper.com
- Agentic кошельки: `knowledge/guides/ton-agentic-wallets.md`
