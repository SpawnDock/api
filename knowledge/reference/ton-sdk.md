# TON JavaScript/TypeScript SDK — Справочник

Основные библиотеки для работы с блокчейном TON в JavaScript/TypeScript окружении.

---

## @ton/ton (ton-core)

Основной SDK для взаимодействия с блокчейном TON. Объединяет бывшие пакеты `ton`, `ton-core` и `ton-crypto`.

### Установка

```bash
npm install @ton/ton @ton/crypto @ton/core
```

---

## TonClient — подключение к блокчейну

`TonClient` — основной класс для отправки запросов к TON блокчейну через HTTP API.

### Инициализация с TON Center

```typescript
import { TonClient } from '@ton/ton';

// Mainnet через toncenter.com
const client = new TonClient({
  endpoint: 'https://toncenter.com/api/v2/jsonRPC',
  apiKey: 'YOUR_TONCENTER_API_KEY', // бесплатный ключ на toncenter.com
});

// Testnet через toncenter.com
const testnetClient = new TonClient({
  endpoint: 'https://testnet.toncenter.com/api/v2/jsonRPC',
  apiKey: 'YOUR_TESTNET_API_KEY',
});
```

### Инициализация с TonHub (Orbs)

```typescript
import { TonClient4 } from '@ton/ton';

// TonClient4 использует более новый протокол
const client4 = new TonClient4({
  endpoint: 'https://mainnet-v4.tonhubapi.com',
});

// Testnet
const testnetClient4 = new TonClient4({
  endpoint: 'https://testnet-v4.tonhubapi.com',
});
```

### Базовые операции с TonClient

```typescript
import { TonClient, Address, toNano, fromNano } from '@ton/ton';

const client = new TonClient({
  endpoint: 'https://toncenter.com/api/v2/jsonRPC',
});

// Получить баланс адреса
async function getBalance(addressStr: string): Promise<string> {
  const address = Address.parse(addressStr);
  const balance = await client.getBalance(address);
  return fromNano(balance); // конвертация из nanoton в TON
}

// Проверить, существует ли контракт
async function isContractDeployed(addressStr: string): Promise<boolean> {
  const address = Address.parse(addressStr);
  return await client.isContractDeployed(address);
}

// Получить состояние аккаунта
async function getAccountState(addressStr: string) {
  const address = Address.parse(addressStr);
  const state = await client.getContractState(address);
  // state.balance, state.state ('active' | 'uninitialized' | 'frozen')
  return state;
}
```

---

## Address — работа с адресами TON

Адреса TON существуют в нескольких форматах: raw (hex), bounceable (EQ...) и non-bounceable (UQ...).

```typescript
import { Address } from '@ton/ton';

// Парсинг адреса из любого формата
const addr1 = Address.parse('EQBvI0aFLnw2QbZgjMPCLRdtRHxhUyinQudg6sdiohIwg5jL');
const addr2 = Address.parse('UQBvI0aFLnw2QbZgjMPCLRdtRHxhUyinQudg6sdiohIwg5jL');
const addr3 = Address.parse('0:6f2346852e7c3641b6608cc3c22d176d447c615328a742e760eac7626208398b');

// Все три — один и тот же адрес

// Форматирование адреса
const bounceable = addr1.toString(); // EQ... (по умолчанию bounceable)
const nonBounceable = addr1.toString({ bounceable: false }); // UQ...
const urlSafe = addr1.toString({ urlSafe: true }); // для URL

// Bounceable vs Non-bounceable:
// Bounceable (EQ...) — используется для смарт-контрактов
// Non-bounceable (UQ...) — используется для кошельков пользователей

// Проверка равенства адресов
const same = addr1.equals(addr2); // true, несмотря на разный формат строки

// Получить workchain и hash
const workchain = addr1.workChain; // 0 для основного, -1 для masterchain
const hash = addr1.hash; // Buffer

// Создать адрес из raw данных
const rawAddr = new Address(0, Buffer.from('...', 'hex'));

// Проверка валидности строки
function isValidAddress(str: string): boolean {
  try {
    Address.parse(str);
    return true;
  } catch {
    return false;
  }
}
```

---

## Cell, Builder, Slice — сериализация данных

TON использует структуру данных Cell (ячейка) для хранения и передачи данных. Builder используется для построения Cell, Slice — для чтения.

### Cell

```typescript
import { Cell, beginCell, BitString } from '@ton/ton';

// Создание пустой ячейки
const emptyCell = new Cell();

// Создание ячейки из BOC (base64)
const cellFromBoc = Cell.fromBase64('te6ccgEBAQEAAgAAAA==');

// Сравнение ячеек
const isEqual = cell1.equals(cell2);

// Вычисление хэша ячейки
const hash = cell1.hash();
```

### Builder — построение Cell

```typescript
import { beginCell, Address, toNano } from '@ton/ton';

// Простое сообщение с текстом
const commentCell = beginCell()
  .storeUint(0, 32)          // opcode 0 = комментарий
  .storeStringTail('Hello')  // текст комментария
  .endCell();

// Сложная структура данных
const dataCell = beginCell()
  .storeUint(0x18, 6)        // флаги внутреннего сообщения
  .storeAddress(recipientAddress)
  .storeCoins(toNano('1.5')) // 1.5 TON в nanoton
  .storeUint(0, 107)         // прочие поля
  .storeRef(commentCell)     // ссылка на другую ячейку
  .endCell();

// Хранение различных типов
const builder = beginCell()
  .storeBit(1)                       // один бит
  .storeBits(new BitString(...))     // несколько бит
  .storeInt(-42, 8)                  // знаковое целое, 8 бит
  .storeUint(255, 8)                 // беззнаковое целое, 8 бит
  .storeCoins(toNano('0.1'))         // VarUint16 для TON значений
  .storeAddress(someAddress)        // адрес TON (267 бит)
  .storeBuffer(Buffer.from('...'))  // сырые байты
  .storeRef(anotherCell)            // ссылка на другую ячейку (до 4 ссылок)
  .endCell();
```

### Slice — чтение Cell

```typescript
import { Cell } from '@ton/ton';

const cell = Cell.fromBase64('...');
const slice = cell.beginParse();

// Чтение данных из slice
const opcode = slice.loadUint(32);
const flags = slice.loadUint(6);
const address = slice.loadAddress();
const amount = slice.loadCoins();
const ref = slice.loadRef(); // загружает ссылку как Cell

// Чтение строки
const text = slice.loadStringTail();

// Пропуск данных
slice.skip(32); // пропустить 32 бита

// Проверка оставшихся бит
const remainingBits = slice.remainingBits;
const remainingRefs = slice.remainingRefs;
```

---

## Contract — взаимодействие с контрактами

```typescript
import { Contract, ContractProvider, Address, Cell } from '@ton/ton';

// Описание интерфейса контракта
class MyContract implements Contract {
  constructor(
    readonly address: Address,
    readonly init?: { code: Cell; data: Cell }
  ) {}

  static createFromAddress(address: Address) {
    return new MyContract(address);
  }

  // Get-метод: читает данные с блокчейна
  async getCounter(provider: ContractProvider): Promise<bigint> {
    const result = await provider.get('get_counter', []);
    return result.stack.readBigNumber();
  }

  // Отправка внутреннего сообщения
  async sendIncrement(
    provider: ContractProvider,
    via: Sender,
    opts: { value: bigint }
  ) {
    await provider.internal(via, {
      value: opts.value,
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body: beginCell()
        .storeUint(0x37491f2f, 32) // opcode
        .storeUint(0, 64)           // query_id
        .endCell(),
    });
  }
}

// Использование с TonClient
const client = new TonClient({ endpoint: '...' });
const contractAddress = Address.parse('EQ...');
const contract = client.open(MyContract.createFromAddress(contractAddress));

const counter = await contract.getCounter();
console.log('Counter:', counter.toString());
```

---

## Wallet Contracts — кошельки

### WalletContractV4

```typescript
import { WalletContractV4, TonClient, internal, toNano } from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';

const mnemonic = 'word1 word2 ... word24'.split(' ');
const keyPair = await mnemonicToWalletKey(mnemonic);

const wallet = WalletContractV4.create({
  publicKey: keyPair.publicKey,
  workchain: 0,
});

const client = new TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC' });
const walletContract = client.open(wallet);

// Получить адрес кошелька
const address = wallet.address;
console.log('Wallet address:', address.toString());

// Получить баланс
const balance = await walletContract.getBalance();
console.log('Balance:', fromNano(balance), 'TON');

// Получить seqno (порядковый номер транзакции)
const seqno = await walletContract.getSeqno();
```

### WalletContractV5R1

```typescript
import { WalletContractV5R1 } from '@ton/ton';

// V5 — новейший стандарт с поддержкой нескольких подписей
// и расширенными возможностями
const walletV5 = WalletContractV5R1.create({
  publicKey: keyPair.publicKey,
  workchain: 0,
});
```

---

## Отправка транзакций программно

```typescript
import {
  WalletContractV4,
  TonClient,
  internal,
  toNano,
  SendMode,
  beginCell,
} from '@ton/ton';
import { mnemonicToWalletKey } from '@ton/crypto';

async function sendTransaction() {
  const mnemonic = process.env.MNEMONIC!.split(' ');
  const keyPair = await mnemonicToWalletKey(mnemonic);

  const client = new TonClient({
    endpoint: 'https://toncenter.com/api/v2/jsonRPC',
    apiKey: process.env.TONCENTER_API_KEY,
  });

  const wallet = WalletContractV4.create({
    publicKey: keyPair.publicKey,
    workchain: 0,
  });
  const contract = client.open(wallet);

  const seqno = await contract.getSeqno();

  // Отправка одного сообщения
  await contract.sendTransfer({
    seqno,
    secretKey: keyPair.secretKey,
    messages: [
      internal({
        to: Address.parse('EQRecipientAddress...'),
        value: toNano('0.1'), // 0.1 TON
        body: beginCell()
          .storeUint(0, 32)
          .storeStringTail('Hello from SDK')
          .endCell(),
        bounce: false,
      }),
    ],
    sendMode: SendMode.PAY_GAS_SEPARATELY | SendMode.IGNORE_ERRORS,
  });

  // Ожидание подтверждения транзакции
  let currentSeqno = seqno;
  while (currentSeqno === seqno) {
    await new Promise((r) => setTimeout(r, 1500));
    currentSeqno = await contract.getSeqno();
  }
  console.log('Transaction confirmed!');
}
```

### Отправка нескольких сообщений за одну транзакцию

```typescript
await contract.sendTransfer({
  seqno,
  secretKey: keyPair.secretKey,
  messages: [
    internal({
      to: Address.parse('EQ...address1...'),
      value: toNano('0.5'),
      bounce: true,
    }),
    internal({
      to: Address.parse('EQ...address2...'),
      value: toNano('0.3'),
      body: 'Payment 2',
      bounce: false,
    }),
    internal({
      to: Address.parse('EQ...address3...'),
      value: toNano('0.2'),
      bounce: false,
    }),
  ],
  sendMode: SendMode.PAY_GAS_SEPARATELY,
});
// Максимум 4 сообщения за одну транзакцию через WalletV4
// WalletV5 поддерживает до 255 сообщений
```

---

## Internal Message — конструирование сообщений

```typescript
import { internal, external, comment, toNano, Address } from '@ton/ton';

// Простое внутреннее сообщение с комментарием
const msg1 = internal({
  to: Address.parse('EQ...'),
  value: toNano('1'),
  body: comment('Оплата за услуги'),
  bounce: false,
});

// Сообщение к смарт-контракту (например, Jetton transfer)
const jettonTransferBody = beginCell()
  .storeUint(0xf8a7ea5, 32)      // opcode: transfer
  .storeUint(0, 64)               // query_id
  .storeCoins(toNano('10'))       // jetton amount
  .storeAddress(recipientAddr)   // to
  .storeAddress(responseAddr)    // response destination
  .storeBit(0)                   // no custom payload
  .storeCoins(toNano('0.01'))    // forward amount
  .storeBit(0)                   // no forward payload
  .endCell();

const msg2 = internal({
  to: Address.parse('EQJettonWalletAddress...'),
  value: toNano('0.05'),
  body: jettonTransferBody,
  bounce: true,
});
```

---

## Reading Contract State — вызов get-методов

```typescript
import { TonClient, Address, TupleBuilder } from '@ton/ton';

const client = new TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC' });

// Вызов get-метода без параметров
async function getJettonData(masterAddress: string) {
  const address = Address.parse(masterAddress);
  const result = await client.runMethod(address, 'get_jetton_data', []);

  const totalSupply = result.stack.readBigNumber();
  const mintable = result.stack.readBoolean();
  const adminAddress = result.stack.readAddress();
  const content = result.stack.readCell();
  const walletCode = result.stack.readCell();

  return { totalSupply, mintable, adminAddress, content, walletCode };
}

// Вызов get-метода с параметрами
async function getJettonWalletAddress(
  masterAddress: string,
  ownerAddress: string
): Promise<Address> {
  const master = Address.parse(masterAddress);
  const owner = Address.parse(ownerAddress);

  const tb = new TupleBuilder();
  tb.writeAddress(owner);

  const result = await client.runMethod(master, 'get_wallet_address', tb.build());
  return result.stack.readAddress();
}

// Вызов с числовым параметром
async function getNftItemData(nftAddress: string) {
  const address = Address.parse(nftAddress);
  const result = await client.runMethod(address, 'get_nft_data', []);

  const initialized = result.stack.readBoolean();
  const index = result.stack.readBigNumber();
  const collection = result.stack.readAddress();
  const owner = result.stack.readAddress();
  const content = result.stack.readCell();

  return { initialized, index, collection, owner, content };
}
```

---

## Working with BOC (Bag of Cells)

BOC — основной формат сериализации данных в TON. Используется для передачи Cell через API.

```typescript
import { Cell, beginCell } from '@ton/ton';

// Конвертация Cell в BOC (base64)
const cell = beginCell()
  .storeUint(0, 32)
  .storeStringTail('test')
  .endCell();

const bocBase64 = cell.toBoc().toString('base64');
// 'te6ccgEBAQEABwAADHRlc3Q='

// Конвертация BOC обратно в Cell
const restoredCell = Cell.fromBase64(bocBase64);

// BOC в hex
const bocHex = cell.toBoc().toString('hex');

// Из Buffer
const bocBuffer = cell.toBoc();
const cellFromBuffer = Cell.fromBoc(bocBuffer)[0];

// Отправка BOC через TON Center API
const response = await fetch('https://toncenter.com/api/v2/sendBoc', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ boc: bocBase64 }),
});
```

---

## @ton/crypto — управление ключами

```typescript
import {
  mnemonicNew,
  mnemonicToWalletKey,
  mnemonicValidate,
  keyPairFromSecretKey,
  sign,
  signVerify,
} from '@ton/crypto';

// Генерация новой мнемоники (24 слова)
const mnemonic: string[] = await mnemonicNew(24);
console.log(mnemonic.join(' '));

// Валидация мнемоники
const isValid = await mnemonicValidate(mnemonic);

// Получение ключевой пары из мнемоники
const keyPair = await mnemonicToWalletKey(mnemonic);
// keyPair.publicKey — Buffer (32 байта)
// keyPair.secretKey — Buffer (64 байта, включает publicKey)

// Получение ключевой пары из секретного ключа
const kp = keyPairFromSecretKey(keyPair.secretKey);

// Подпись данных
const data = Buffer.from('Hello, TON!');
const signature = sign(data, keyPair.secretKey);
// signature — Buffer (64 байта)

// Верификация подписи
const isValidSig = signVerify(data, signature, keyPair.publicKey);
console.log('Signature valid:', isValidSig); // true
```

### Безопасное хранение ключей

```typescript
// НИКОГДА не храните мнемонику в коде или git-репозитории
// Используйте переменные окружения или зашифрованное хранилище

// .env файл (добавить в .gitignore!)
// WALLET_MNEMONIC="word1 word2 ... word24"

const mnemonic = process.env.WALLET_MNEMONIC?.split(' ');
if (!mnemonic || mnemonic.length !== 24) {
  throw new Error('Invalid mnemonic in environment');
}
const keyPair = await mnemonicToWalletKey(mnemonic);
```

---

## tonweb — устаревший SDK

`tonweb` — более старая библиотека, по-прежнему широко используется в legacy-проектах.

### Установка

```bash
npm install tonweb
```

### Базовое использование

```javascript
const TonWeb = require('tonweb');

const tonweb = new TonWeb(
  new TonWeb.HttpProvider('https://toncenter.com/api/v2/jsonRPC', {
    apiKey: 'YOUR_API_KEY',
  })
);

// Получить баланс
const balance = await tonweb.getBalance('EQD...');
console.log(TonWeb.utils.fromNano(balance));

// Создать кошелёк v4
const WalletClass = tonweb.wallet.all['v4R2'];
const wallet = new WalletClass(tonweb.provider, {
  publicKey: keyPair.publicKey,
});
const address = await wallet.getAddress();
```

### Отправка транзакции через tonweb

```javascript
const seqno = await wallet.methods.seqno().call();

await wallet.methods
  .transfer({
    secretKey: keyPair.secretKey,
    toAddress: 'EQ...recipientAddress...',
    amount: TonWeb.utils.toNano('0.5'),
    seqno,
    payload: 'Hello!',
    sendMode: 3,
  })
  .send();
```

### Миграция с tonweb на @ton/ton

| tonweb | @ton/ton |
|--------|----------|
| `TonWeb.utils.toNano(x)` | `toNano(x)` |
| `TonWeb.utils.fromNano(x)` | `fromNano(x)` |
| `TonWeb.Address.isValid(x)` | `try { Address.parse(x) }` |
| `wallet.methods.seqno().call()` | `walletContract.getSeqno()` |
| `tonweb.getBalance(addr)` | `client.getBalance(address)` |
| `new TonWeb.boc.Cell()` | `beginCell().endCell()` |
| `cell.bits.writeUint(n, 32)` | `builder.storeUint(n, 32)` |
| `HttpProvider` | `TonClient` |

Основные отличия:
- `@ton/ton` имеет TypeScript типы из коробки
- API более явный и предсказуемый
- Поддержка новых версий кошельков (V5)
- Активная поддержка сообществом

---

## Утилиты

```typescript
import { toNano, fromNano } from '@ton/ton';

// Конвертация
const nanotons = toNano('1.5'); // bigint: 1500000000n
const tons = fromNano(1500000000n); // string: '1.5'

// Константы
const ONE_TON = toNano('1');
const STORAGE_FEE = toNano('0.003');

// Рабочий пример: вычислить стоимость в nanoton
function tonsToNanoton(amount: number): bigint {
  return BigInt(Math.round(amount * 1e9));
}
```
