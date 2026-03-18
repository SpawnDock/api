# TON Blueprint Framework — Справочник

Blueprint — официальный фреймворк для разработки, тестирования и деплоя смарт-контрактов TON.

---

## Установка и создание проекта

```bash
# Создать новый проект
npm create ton@latest

# В процессе установки выбрать:
# - Имя проекта
# - Язык контракта: Tolk / Tact / FunC
# - Шаблон: empty / counter / ...
```

### Ручная установка в существующий проект

```bash
npm install --save-dev @ton/blueprint @ton/sandbox @ton/test-utils
```

---

## Структура проекта

```
my-contract/
├── contracts/
│   ├── counter.tolk          # смарт-контракт (Tolk/Tact/FunC)
│   └── imports/              # вспомогательные файлы
├── wrappers/
│   └── Counter.ts            # TypeScript обёртка контракта
├── tests/
│   └── Counter.spec.ts       # тесты
├── scripts/
│   ├── deployCounter.ts      # скрипт деплоя
│   └── incrementCounter.ts  # скрипт взаимодействия
├── build/                    # скомпилированные контракты (auto)
├── blueprint.config.ts       # конфигурация Blueprint
└── package.json
```

---

## Конфигурация Blueprint

```typescript
// blueprint.config.ts
import { Config } from '@ton/blueprint';

export const config: Config = {
  network: {
    endpoint: 'https://testnet.toncenter.com/api/v2/jsonRPC',
    apiKey: process.env.TONCENTER_API_KEY,
    type: 'testnet', // 'testnet' | 'mainnet'
  },
};
```

---

## Разработка контрактов

### Tolk (рекомендуется — современный язык TON)

```tolk
// contracts/counter.tolk
tolk 0.6

import "@stdlib/tvm-dicts"

const OP_INCREMENT = 0x37491f2f;
const OP_RESET     = 0xc4e5a14c;

struct Storage {
    counter: uint64;
    owner: address;
}

fun loadStorage(): Storage {
    val cs = getContractData().beginParse();
    return Storage {
        counter: cs.loadUint(64),
        owner: cs.loadAddress(),
    };
}

fun saveStorage(storage: Storage) {
    setContractData(
        beginCell()
            .storeUint(storage.counter, 64)
            .storeAddress(storage.owner)
            .endCell()
    );
}

fun onInternalMessage(myBalance: int, msgValue: int, msgFull: cell, msgBody: slice) {
    val op = msgBody.loadUint(32);
    val storage = loadStorage();

    if (op == OP_INCREMENT) {
        storage.counter += 1;
        saveStorage(storage);
    } else if (op == OP_RESET) {
        throw_unless(401, sender() == storage.owner);
        storage.counter = 0;
        saveStorage(storage);
    }
}

get fun getCounter(): uint64 {
    return loadStorage().counter;
}

get fun getOwner(): address {
    return loadStorage().owner;
}
```

### Tact (высокоуровневый язык)

```tact
// contracts/counter.tact
import "@stdlib/deploy";

message Increment {}
message Reset {}

contract Counter with Deployable {
    counter: Int as uint64;
    owner: Address;

    init(owner: Address) {
        self.counter = 0;
        self.owner = owner;
    }

    receive(msg: Increment) {
        self.counter += 1;
    }

    receive(msg: Reset) {
        require(sender() == self.owner, "Not authorized");
        self.counter = 0;
    }

    get fun getCounter(): Int {
        return self.counter;
    }

    get fun getOwner(): Address {
        return self.owner;
    }
}
```

### FunC (традиционный язык TON)

```func
;; contracts/counter.fc
#include "imports/stdlib.fc";

const int op::increment = 0x37491f2f;

() recv_internal(int my_balance, int msg_value, cell in_msg_full, slice in_msg_body) impure {
    if (in_msg_body.slice_empty?()) { return (); }

    int op = in_msg_body~load_uint(32);
    int query_id = in_msg_body~load_uint(64);

    slice ds = get_data().begin_parse();
    int counter = ds~load_uint(64);

    if (op == op::increment) {
        counter += 1;
    }

    set_data(begin_cell().store_uint(counter, 64).end_cell());
}

int get_counter() method_id {
    slice ds = get_data().begin_parse();
    return ds~load_uint(64);
}
```

---

## Компиляция

```bash
# Скомпилировать все контракты
npx blueprint build

# Скомпилировать конкретный контракт
npx blueprint build Counter

# Вывод: build/Counter.compiled.json (код + хэш)
```

Скомпилированный файл содержит:
- `hex` — байткод контракта в hex
- `hashBase64` — хэш для верификации

---

## Wrappers — TypeScript интерфейс контракта

Обёртки обеспечивают типизированный доступ к контракту из тестов и скриптов.

```typescript
// wrappers/Counter.ts
import {
  Address,
  beginCell,
  Cell,
  Contract,
  contractAddress,
  ContractProvider,
  Sender,
  SendMode,
  toNano,
} from '@ton/core';

// Типы сообщений
export type CounterConfig = {
  counter: bigint;
  owner: Address;
};

// Сериализация начальных данных
export function counterConfigToCell(config: CounterConfig): Cell {
  return beginCell()
    .storeUint(config.counter, 64)
    .storeAddress(config.owner)
    .endCell();
}

export class Counter implements Contract {
  constructor(
    readonly address: Address,
    readonly init?: { code: Cell; data: Cell }
  ) {}

  // Фабричный метод: создать из конфига (для деплоя)
  static createFromConfig(config: CounterConfig, code: Cell, workchain = 0) {
    const data = counterConfigToCell(config);
    const init = { code, data };
    return new Counter(contractAddress(workchain, init), init);
  }

  // Фабричный метод: создать из уже известного адреса
  static createFromAddress(address: Address) {
    return new Counter(address);
  }

  // Деплой контракта
  async sendDeploy(provider: ContractProvider, via: Sender, value: bigint) {
    await provider.internal(via, {
      value,
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body: beginCell().endCell(),
    });
  }

  // Отправить сообщение Increment
  async sendIncrement(
    provider: ContractProvider,
    via: Sender,
    opts: { value?: bigint; queryId?: bigint } = {}
  ) {
    await provider.internal(via, {
      value: opts.value ?? toNano('0.01'),
      sendMode: SendMode.PAY_GAS_SEPARATELY,
      body: beginCell()
        .storeUint(0x37491f2f, 32) // op: increment
        .storeUint(opts.queryId ?? 0n, 64)
        .endCell(),
    });
  }

  // Get-метод: получить счётчик
  async getCounter(provider: ContractProvider): Promise<bigint> {
    const result = await provider.get('getCounter', []);
    return result.stack.readBigNumber();
  }

  // Get-метод: получить владельца
  async getOwner(provider: ContractProvider): Promise<Address> {
    const result = await provider.get('getOwner', []);
    return result.stack.readAddress();
  }
}
```

---

## Sandbox тестирование

Blueprint использует `@ton/sandbox` — полноценную эмуляцию TON блокчейна в памяти.

### Базовый тест

```typescript
// tests/Counter.spec.ts
import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Cell, toNano } from '@ton/core';
import { Counter } from '../wrappers/Counter';
import { compile } from '@ton/blueprint';
import '@ton/test-utils'; // добавляет expect matchers для TON

describe('Counter', () => {
  let code: Cell;
  let blockchain: Blockchain;
  let deployer: SandboxContract<TreasuryContract>;
  let counter: SandboxContract<Counter>;

  // Компилируем один раз для всех тестов
  beforeAll(async () => {
    code = await compile('Counter');
  });

  // Создаём свежий блокчейн перед каждым тестом
  beforeEach(async () => {
    blockchain = await Blockchain.create();

    // Treasury — тестовый кошелёк с неограниченным балансом
    deployer = await blockchain.treasury('deployer');

    // Создать и задеплоить контракт
    counter = blockchain.openContract(
      Counter.createFromConfig(
        { counter: 0n, owner: deployer.address },
        code
      )
    );

    const deployResult = await counter.sendDeploy(
      deployer.getSender(),
      toNano('0.05')
    );

    expect(deployResult.transactions).toHaveTransaction({
      from: deployer.address,
      to: counter.address,
      deploy: true,
      success: true,
    });
  });

  it('should deploy', async () => {
    // Просто убеждаемся, что beforeEach не сломался
  });

  it('should increment counter', async () => {
    const before = await counter.getCounter();
    expect(before).toBe(0n);

    await counter.sendIncrement(deployer.getSender());

    const after = await counter.getCounter();
    expect(after).toBe(1n);
  });

  it('should increment counter multiple times', async () => {
    for (let i = 0; i < 5; i++) {
      await counter.sendIncrement(deployer.getSender());
    }
    expect(await counter.getCounter()).toBe(5n);
  });
});
```

---

## Blockchain.create() — настройка тестовой среды

```typescript
import { Blockchain } from '@ton/sandbox';

// Базовое создание
const blockchain = await Blockchain.create();

// С кастомными настройками
const blockchain = await Blockchain.create({
  storage: new MemoryStorage(), // по умолчанию in-memory
});

// Установить начальное время (Unix timestamp)
blockchain.now = Math.floor(Date.now() / 1000);

// Получить текущий блок
const lastBlock = await blockchain.getLastBlock();
```

---

## Treasury — тестовые кошельки

```typescript
import { Blockchain } from '@ton/sandbox';

const blockchain = await Blockchain.create();

// Создать тестовый кошелёк по имени (всегда один и тот же для одного имени)
const alice = await blockchain.treasury('alice');
const bob = await blockchain.treasury('bob');

// Баланс Treasury по умолчанию: 1 000 000 TON
const balance = await alice.getBalance();

// Получить Sender для отправки сообщений
const sender = alice.getSender();

// Отправить TON напрямую
await blockchain.sendMessage(internal({
  from: alice.address,
  to: bob.address,
  value: toNano('1'),
}));
```

---

## Проверка транзакций в тестах

```typescript
import '@ton/test-utils'; // добавляет expect.toHaveTransaction()

// Проверить успешную транзакцию
expect(result.transactions).toHaveTransaction({
  from: sender.address,
  to: contract.address,
  success: true,
});

// Проверить отклонённую транзакцию (например, неверный опкод)
expect(result.transactions).toHaveTransaction({
  from: sender.address,
  to: contract.address,
  success: false,
  exitCode: 401, // код ошибки из контракта
});

// Проверить деплой
expect(result.transactions).toHaveTransaction({
  deploy: true,
  success: true,
});

// Проверить исходящее сообщение
expect(result.transactions).toHaveTransaction({
  from: contract.address,
  to: recipientAddress,
  value: toNano('0.5'),
});

// Проверить количество транзакций (цепочки)
expect(result.transactions).toHaveLength(3);
```

---

## Управление временем в тестах

```typescript
// Установить время
blockchain.now = 1700000000; // Unix timestamp

// Сдвинуть время вперёд
blockchain.now += 86400; // +1 день

// Тест с истечением времени
it('should expire after deadline', async () => {
  // Деплой с дедлайном
  await contract.sendCreate(deployer.getSender(), {
    deadline: blockchain.now + 3600, // +1 час
  });

  // Сдвинуть время за дедлайн
  blockchain.now += 7200; // +2 часа

  // Попытка действия после дедлайна должна упасть
  const result = await contract.sendAction(user.getSender());
  expect(result.transactions).toHaveTransaction({
    success: false,
    exitCode: 500, // DEADLINE_EXCEEDED
  });
});
```

---

## Инспекция событий и логов

```typescript
// Получить все логи (print в FunC/Tolk)
const result = await counter.sendIncrement(deployer.getSender());

for (const tx of result.transactions) {
  // Логи TVM
  if (tx.debugLogs) {
    console.log('Debug logs:', tx.debugLogs);
  }
  // Эмиттированные события (через emit в Tact)
  if (tx.events) {
    for (const event of tx.events) {
      console.log('Event:', event);
    }
  }
}

// Проверить внутренние сообщения транзакции
const tx = result.transactions[1];
console.log('Compute phase exit code:', tx.description.computePhase?.exitCode);
console.log('Gas used:', tx.description.computePhase?.gasUsed);
```

---

## Скрипты деплоя

```typescript
// scripts/deployCounter.ts
import { toNano } from '@ton/core';
import { Counter } from '../wrappers/Counter';
import { compile, NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
  const code = await compile('Counter');

  const counter = provider.open(
    Counter.createFromConfig(
      {
        counter: 0n,
        owner: provider.sender().address!,
      },
      code
    )
  );

  await counter.sendDeploy(provider.sender(), toNano('0.05'));

  // Ждать деплоя
  await provider.waitForDeploy(counter.address);

  console.log('Counter deployed to:', counter.address.toString());

  // Верификация: прочитать состояние после деплоя
  const counterValue = await counter.getCounter();
  console.log('Initial counter value:', counterValue.toString());
}
```

---

## NetworkProvider — деплой в сеть

```typescript
// Запуск деплоя
npx blueprint run deployCounter --testnet
npx blueprint run deployCounter --mainnet

// Внутри run(provider: NetworkProvider):

// Отправитель
const sender = provider.sender();
const senderAddress = sender.address!;

// Открыть контракт (подключиться к существующему или создать новый)
const contract = provider.open(MyContract.createFromAddress(address));

// Деплой
await contract.sendDeploy(sender, toNano('0.1'));

// Ждать деплоя (polling по состоянию контракта)
await provider.waitForDeploy(contract.address, 20); // 20 попыток

// Проверить, задеплоен ли контракт
const isDeployed = await provider.isContractDeployed(contract.address);

// UI хелперы
const inputAddress = await provider.ui().input('Enter contract address:');
const choice = await provider.ui().choose('Select network:', ['mainnet', 'testnet'], (x) => x);
provider.ui().write('Deployment complete!');

// Ссылки на эксплореры
// После деплоя Blueprint автоматически выводит ссылку на tonviewer.com
```

---

## Верификация контракта на эксплорере

После деплоя исходный код можно верифицировать, чтобы он стал публично виден на tonviewer.com.

```bash
# Верификация через Blueprint
npx blueprint verify --testnet
# Или
npx blueprint verify --mainnet

# Указать конкретный контракт
npx blueprint verify Counter --mainnet
```

Верификация загружает исходный код на verifier.ton.org, который связывает его с хэшем кода контракта.

---

## Полезные команды Blueprint

```bash
# Создать новый контракт
npx blueprint create MyToken

# Скомпилировать
npx blueprint build

# Запустить тесты
npx blueprint test

# Запустить конкретный тест
npx blueprint test Counter

# Запустить скрипт
npx blueprint run scriptName --testnet

# Запустить в режиме отладки (verbose)
npx blueprint test --verbose
```

---

## Конфигурация тестовой сети

```bash
# .env файл (не коммитить в git!)
WALLET_MNEMONIC="word1 word2 ... word24"
TONCENTER_API_KEY="your_api_key"

# blueprint.config.ts автоматически читает .env через dotenv
```

---

## Типичные паттерны тестирования

### Тест с несколькими пользователями

```typescript
it('should handle multiple users', async () => {
  const alice = await blockchain.treasury('alice');
  const bob = await blockchain.treasury('bob');
  const charlie = await blockchain.treasury('charlie');

  // Каждый инкрементирует счётчик
  await counter.sendIncrement(alice.getSender());
  await counter.sendIncrement(bob.getSender());
  await counter.sendIncrement(charlie.getSender());

  expect(await counter.getCounter()).toBe(3n);
});
```

### Тест с проверкой баланса

```typescript
it('should charge correct fee', async () => {
  const user = await blockchain.treasury('user');
  const balanceBefore = await user.getBalance();

  await myContract.sendAction(user.getSender(), { value: toNano('1') });

  const balanceAfter = await user.getBalance();
  const spent = balanceBefore - balanceAfter;

  // Убеждаемся, что потратили около 0.01 TON (с погрешностью)
  expect(spent).toBeGreaterThan(toNano('0.009'));
  expect(spent).toBeLessThan(toNano('0.02'));
});
```
