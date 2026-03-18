# Смарт-контракты TON: Полное руководство

## Обзор модели смарт-контрактов TON

TON (The Open Network) использует **акторную модель** для смарт-контрактов. Каждый контракт — это независимый актор, который:

- Хранит собственное состояние (persistent storage)
- Обрабатывает входящие сообщения асинхронно
- Может отправлять исходящие сообщения другим контрактам
- Выполняется в изолированной среде TVM (TON Virtual Machine)

### Ключевые отличия от EVM (Ethereum)

| Характеристика | TON | Ethereum |
|---|---|---|
| Модель выполнения | Акторная, асинхронная | Синхронная |
| Хранилище | Дерево ячеек (Bag of Cells) | Key-value (patricia trie) |
| Межконтрактные вызовы | Всегда асинхронные | Синхронные (call) |
| Комиссии | Sender платит за исходящее сообщение | Caller платит за всю цепочку |
| Шардинг | Нативный (infinite sharding) | Нет |

### Асинхронная природа TON

В TON **нет синхронных вызовов** между контрактами. Вместо этого:

```
Контракт A → [сообщение] → Контракт B → [сообщение] → Контракт C
```

Каждый шаг обрабатывается в отдельной транзакции. Это означает:
- Нельзя "прочитать" состояние другого контракта напрямую в транзакции
- Нужно проектировать контракты с учётом многошагового взаимодействия
- Bounced-сообщения позволяют обрабатывать ошибки

---

## Три языка разработки TON

### 1. Tolk (рекомендуется для новых проектов)

**Tolk** — современный язык, преемник FunC. Появился в конце 2024 года.

Преимущества:
- Синтаксис похож на TypeScript/Kotlin
- Лучшая читаемость кода
- Встроенные проверки типов
- Поддерживается Blueprint

```tolk
// Пример на Tolk
fun onInternalMessage(msgValue: int, msgFull: cell, msgBody: slice) {
    var cs = msgFull.beginParse();
    var flags = cs.loadUint(4);
    if (flags & 1) { return; } // bounced

    var op = msgBody.loadUint(32);
    if (op == 0x7e8764ef) { // increment
        storage::counter += 1;
        storage::save();
    }
}
```

### 2. Tact (высокоуровневый)

**Tact** — высокоуровневый язык с акцентом на безопасность и читаемость. Компилируется в FunC.

Преимущества:
- Строгая типизация
- Встроенные примитивы для работы с сообщениями
- Автоматическая сериализация структур
- Отличная документация

```tact
// Пример на Tact
contract Counter {
    counter: Int as uint32;

    init() {
        self.counter = 0;
    }

    receive("increment") {
        self.counter += 1;
    }

    get fun value(): Int {
        return self.counter;
    }
}
```

### 3. FunC (низкоуровневый)

**FunC** — оригинальный язык TON, компилируется напрямую в TVM байткод. Используется в production-контрактах кошельков, Jetton, NFT.

```func
;; Пример на FunC
() recv_internal(int msg_value, cell in_msg_full, slice in_msg_body) impure {
    if (in_msg_body.slice_empty?()) { return (); }

    int op = in_msg_body~load_uint(32);

    if (op == op::increment) {
        (int counter) = load_data();
        save_data(counter + 1);
        return ();
    }
}
```

---

## Структура контракта

### Точки входа

Каждый контракт имеет несколько точек входа:

#### recv_internal (внутренние сообщения)

Вызывается при получении сообщения от другого контракта или кошелька. Основная функция контракта.

```func
() recv_internal(int my_balance, int msg_value, cell in_msg_full, slice in_msg_body) impure {
    ;; my_balance    - текущий баланс контракта в нanoTON
    ;; msg_value     - количество TON, прикреплённых к сообщению
    ;; in_msg_full   - полная ячейка сообщения (с флагами, адресами)
    ;; in_msg_body   - тело сообщения (slice)
}
```

#### recv_external (внешние сообщения)

Вызывается при получении сообщения извне блокчейна (от пользователя напрямую). Используется в контрактах кошельков.

```func
() recv_external(slice in_msg) impure {
    ;; Проверяем подпись, nonce и т.д.
    ;; Принимаем сообщение: accept_message()
    accept_message();
    ;; Выполняем действие
}
```

**Важно**: `recv_external` должен вызвать `accept_message()` перед любыми изменениями состояния, иначе транзакция будет отклонена без оплаты газа.

#### get-методы

Read-only функции, которые можно вызывать снаружи (не тратят газ, не создают транзакций):

```func
int get_counter() method_id {
    (int counter) = load_data();
    return counter;
}

(int, slice) get_wallet_data() method_id {
    return load_data();
}
```

### Формат операционных кодов (op-codes)

По соглашению, первые 32 бита тела сообщения — это `op` (операционный код):

```func
;; Стандартные op-коды
const int op::transfer = 0x0f8a7ea5;          ;; Jetton transfer
const int op::transfer_notification = 0x7362d09c;
const int op::excesses = 0xd53276db;
const int op::burn = 0x595f07bc;

;; Кастомные op-коды (произвольные uint32)
const int op::increment = 1;
const int op::decrement = 2;
const int op::reset = 3;
```

---

## Типы сообщений

### Внутренние сообщения (internal messages)

Отправляются между контрактами внутри блокчейна:

```func
;; Отправка внутреннего сообщения
cell msg = begin_cell()
    .store_uint(0x18, 6)        ;; flags: non-bounceable
    .store_slice(to_address)    ;; адрес получателя
    .store_coins(amount)        ;; количество TON
    .store_uint(0, 1 + 4 + 4 + 64 + 32 + 1 + 1) ;; стандартные поля
    .store_slice(msg_body)      ;; тело сообщения
    .end_cell();

send_raw_message(msg, mode); ;; mode: 0, 64, 128, etc.
```

**Режимы отправки (send mode)**:
- `0` — обычная отправка
- `1` — оплатить комиссию из стоимости сообщения
- `2` — игнорировать ошибки при отправке
- `64` — вернуть весь оставшийся баланс отправителю сообщения
- `128` — отправить весь баланс контракта
- `32` — уничтожить контракт при отправке (+ `128`)

### Bounceable vs Non-bounceable

```func
;; Bounceable (флаг 0x18): если контракт не существует или произошла ошибка,
;; сообщение вернётся отправителю
cell bounceable_msg = begin_cell()
    .store_uint(0x18, 6)  ;; bounceable
    ...

;; Non-bounceable (флаг 0x10): не возвращается при ошибке
cell non_bounceable_msg = begin_cell()
    .store_uint(0x10, 6)  ;; non-bounceable
    ...
```

### Обработка bounced-сообщений

```func
() recv_internal(int my_balance, int msg_value, cell in_msg_full, slice in_msg_body) impure {
    slice cs = in_msg_full.begin_parse();
    int flags = cs~load_uint(4);

    ;; Проверяем, является ли сообщение bounced
    if (flags & 1) {
        ;; Это bounced-сообщение
        int op = in_msg_body~load_uint(32); ;; 0xFFFFFFFF для bounce
        int original_op = in_msg_body~load_uint(32); ;; оригинальный op
        ;; Обрабатываем ошибку
        return ();
    }

    ;; Обычная логика...
}
```

---

## Ячейки и Слайсы (Cells and Slices)

### Структура данных TON

TON использует **Bag of Cells (BoC)** — дерево ячеек как основную структуру данных.

**Ячейка (Cell)**:
- До 1023 бит данных
- До 4 ссылок на другие ячейки
- Иммутабельная (создаётся один раз)
- Идентифицируется по хэшу содержимого

**Слайс (Slice)** — курсор для чтения ячейки:

```func
;; Создание ячейки через Builder
cell my_cell = begin_cell()
    .store_uint(42, 32)           ;; 32-битное беззнаковое целое
    .store_int(-1, 8)             ;; 8-битное знаковое целое
    .store_coins(1000000000)      ;; количество TON (varuint16)
    .store_slice(some_address)    ;; адрес или другой слайс
    .store_ref(another_cell)      ;; ссылка на другую ячейку
    .end_cell();

;; Чтение ячейки через Slice
slice s = my_cell.begin_parse();
int value = s~load_uint(32);     ;; читаем и сдвигаем курсор
int signed = s~load_int(8);
int coins = s~load_coins();
slice addr = s~load_msg_addr();
cell ref = s~load_ref();
```

### Хранение данных адресов

```func
;; MsgAddress — стандартный тип адреса TON
;; Внешний адрес: addr_std$10 workchain:int8 address:uint256
;; Внутренний: addr_std$10 anycast:(Maybe Anycast) workchain_id:int8 address:bits256

;; Разбор адреса
(int wc, int addr) = parse_std_addr(some_slice);
;; wc = workchain (-1 для masterchain, 0 для basechain)
;; addr = 256-битный адрес
```

---

## Управление состоянием (State Management)

### Persistent Storage

Состояние контракта хранится в `c4` регистре — одна корневая ячейка.

```func
;; Глобальные переменные для хранения данных
global int storage::counter;
global slice storage::owner;

;; Загрузка состояния из c4
() load_data() impure {
    slice ds = get_data().begin_parse();
    storage::counter = ds~load_uint(32);
    storage::owner = ds~load_msg_addr();
}

;; Сохранение состояния в c4
() save_data() impure {
    set_data(begin_cell()
        .store_uint(storage::counter, 32)
        .store_slice(storage::owner)
        .end_cell()
    );
}
```

### Паттерн инициализации

```func
;; При первом запуске (init state) контракт получает пустые данные
() load_data() impure {
    cell data = get_data();
    if (data.cell_null?()) {
        ;; Инициализация начальных значений
        storage::counter = 0;
        storage::owner = my_address();
        return ();
    }
    slice ds = data.begin_parse();
    storage::counter = ds~load_uint(32);
    storage::owner = ds~load_msg_addr();
}
```

---

## Примеры контрактов

### Counter на Tact

```tact
import "@stdlib/deploy";

message Increment {
    amount: Int as uint32;
}

message Decrement {
    amount: Int as uint32;
}

contract Counter with Deployable {
    counter: Int as uint32;
    owner: Address;

    init(owner: Address) {
        self.counter = 0;
        self.owner = owner;
    }

    receive(msg: Increment) {
        self.counter += msg.amount;

        // Отправляем событие
        emit(CounterChanged{
            newValue: self.counter
        }.toCell());
    }

    receive(msg: Decrement) {
        require(self.counter >= msg.amount, "Counter underflow");
        self.counter -= msg.amount;
    }

    receive("reset") {
        require(sender() == self.owner, "Only owner can reset");
        self.counter = 0;
    }

    get fun value(): Int {
        return self.counter;
    }

    get fun owner(): Address {
        return self.owner;
    }
}
```

### Counter на Tolk

```tolk
import "@stdlib/tvm-dicts"

// Константы op-кодов
const OP_INCREMENT: int = 1;
const OP_DECREMENT: int = 2;
const OP_RESET: int = 3;

// Структура хранилища
struct Storage {
    counter: uint32;
    owner: MsgAddressInt;
}

// Загрузка данных из c4
fun loadStorage(): Storage {
    val ds = getContractData().beginParse();
    return Storage {
        counter: ds.loadUint(32) as uint32,
        owner: ds.loadAddress()
    };
}

// Сохранение данных в c4
fun saveStorage(s: Storage) {
    setContractData(
        beginCell()
            .storeUint(s.counter, 32)
            .storeAddress(s.owner)
            .endCell()
    );
}

// Основной обработчик входящих сообщений
fun onInternalMessage(msgValue: int, msgFull: cell, msgBody: slice) {
    // Проверяем bounced-сообщения
    val cs = msgFull.beginParse();
    val flags = cs.loadUint(4);
    if (flags & 1) { return; }

    // Пустые сообщения игнорируем (это просто TON-переводы)
    if (msgBody.isEnd()) { return; }

    val op = msgBody.loadUint(32);
    var storage = loadStorage();

    if (op == OP_INCREMENT) {
        val amount = msgBody.loadUint(32);
        storage.counter += amount;
        saveStorage(storage);
        return;
    }

    if (op == OP_DECREMENT) {
        val amount = msgBody.loadUint(32);
        assert(storage.counter >= amount, 100); // error code 100
        storage.counter -= amount;
        saveStorage(storage);
        return;
    }

    if (op == OP_RESET) {
        val senderAddr = cs.loadAddress();
        assert(equalSlices(senderAddr, storage.owner), 101);
        storage.counter = 0;
        saveStorage(storage);
        return;
    }

    throw(0xffff); // unknown op
}

// Get-метод
get fun getCounter(): int {
    val storage = loadStorage();
    return storage.counter;
}
```

---

## Blueprint: Настройка проекта

### Создание проекта

```bash
npm create ton@latest my-contract
# Выбираем шаблон: Empty contract / Tact / Tolk / FunC

cd my-contract
npm install
```

### Структура проекта Blueprint

```
my-contract/
├── contracts/
│   └── my_contract.tact     # или .tolk / .fc
├── tests/
│   └── MyContract.spec.ts   # тесты
├── scripts/
│   ├── deployMyContract.ts  # деплой
│   └── incrementCounter.ts  # скрипты взаимодействия
├── wrappers/
│   └── MyContract.ts        # TypeScript обёртка
├── blueprint.config.ts
└── package.json
```

### Деплой контракта

```typescript
// scripts/deployCounter.ts
import { toNano } from '@ton/core';
import { Counter } from '../wrappers/Counter';
import { compile, NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const counter = provider.open(
        Counter.createFromConfig(
            { owner: provider.sender().address! },
            await compile('Counter')
        )
    );

    await counter.sendDeploy(provider.sender(), toNano('0.05'));
    await provider.waitForDeploy(counter.address);

    console.log('Deployed at:', counter.address.toString());
    console.log('Counter value:', await counter.getCounter());
}
```

```bash
# Деплой в testnet
npx blueprint run --testnet

# Деплой в mainnet
npx blueprint run --mainnet
```

---

## Тестирование с Blueprint Sandbox

### Настройка тестов

```typescript
// tests/Counter.spec.ts
import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { Cell, toNano } from '@ton/core';
import { Counter } from '../wrappers/Counter';
import '@ton/test-utils';
import { compile } from '@ton/blueprint';

describe('Counter', () => {
    let code: Cell;

    beforeAll(async () => {
        code = await compile('Counter');
    });

    let blockchain: Blockchain;
    let deployer: SandboxContract<TreasuryContract>;
    let counter: SandboxContract<Counter>;

    beforeEach(async () => {
        blockchain = await Blockchain.create();
        deployer = await blockchain.treasury('deployer');

        counter = blockchain.openContract(
            Counter.createFromConfig(
                { owner: deployer.address },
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

    it('should deploy with counter = 0', async () => {
        expect(await counter.getCounter()).toBe(0n);
    });

    it('should increment counter', async () => {
        const result = await counter.sendIncrement(
            deployer.getSender(),
            toNano('0.05'),
            1n
        );

        expect(result.transactions).toHaveTransaction({
            from: deployer.address,
            to: counter.address,
            success: true,
        });

        expect(await counter.getCounter()).toBe(1n);
    });

    it('should not allow non-owner to reset', async () => {
        const alice = await blockchain.treasury('alice');

        const result = await counter.sendReset(
            alice.getSender(),
            toNano('0.05')
        );

        expect(result.transactions).toHaveTransaction({
            from: alice.address,
            to: counter.address,
            success: false,
            exitCode: 101, // наш код ошибки
        });
    });
});
```

### TypeScript обёртка

```typescript
// wrappers/Counter.ts
import {
    Address, beginCell, Cell, Contract, contractAddress,
    ContractProvider, Sender, SendMode
} from '@ton/core';

export type CounterConfig = {
    owner: Address;
};

export function counterConfigToCell(config: CounterConfig): Cell {
    return beginCell()
        .storeUint(0, 32)           // counter = 0
        .storeAddress(config.owner)  // owner
        .endCell();
}

export class Counter implements Contract {
    constructor(
        readonly address: Address,
        readonly init?: { code: Cell; data: Cell }
    ) {}

    static createFromConfig(config: CounterConfig, code: Cell, workchain = 0) {
        const data = counterConfigToCell(config);
        const init = { code, data };
        return new Counter(contractAddress(workchain, init), init);
    }

    async sendDeploy(provider: ContractProvider, via: Sender, value: bigint) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().endCell(),
        });
    }

    async sendIncrement(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        amount: bigint
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(1, 32)   // op::increment
                .storeUint(amount, 32)
                .endCell(),
        });
    }

    async sendReset(provider: ContractProvider, via: Sender, value: bigint) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(3, 32)   // op::reset
                .endCell(),
        });
    }

    async getCounter(provider: ContractProvider): Promise<bigint> {
        const result = await provider.get('get_counter', []);
        return result.stack.readBigNumber();
    }
}
```

---

## Распространённые паттерны

### Паттерн: Пересылка сообщений

```func
;; Пересылаем сообщение с частью TON другому контракту
() forward_message(slice dest_addr, int amount, int op, cell body) impure {
    var msg = begin_cell()
        .store_uint(0x18, 6)
        .store_slice(dest_addr)
        .store_coins(amount)
        .store_uint(0, 1 + 4 + 4 + 64 + 32 + 1 + 1)
        .store_uint(op, 32)
        .store_slice(body.begin_parse())
        .end_cell();

    send_raw_message(msg, 1); ;; mode=1: оплатить комиссию из суммы
}
```

### Паттерн: State Machine

```tact
// Контракт с машиной состояний
contract Auction {
    state: Int as uint8;  // 0=inactive, 1=active, 2=ended
    highestBid: Int as coins;
    highestBidder: Address?;
    endTime: Int as uint32;

    const STATE_INACTIVE: Int = 0;
    const STATE_ACTIVE: Int = 1;
    const STATE_ENDED: Int = 2;

    init() {
        self.state = self.STATE_INACTIVE;
        self.highestBid = 0;
        self.highestBidder = null;
        self.endTime = 0;
    }

    receive("start") {
        require(self.state == self.STATE_INACTIVE, "Already active");
        self.state = self.STATE_ACTIVE;
        self.endTime = now() + 3600; // 1 час
    }

    receive(msg: Slice) {
        require(self.state == self.STATE_ACTIVE, "Auction not active");
        require(now() < self.endTime, "Auction ended");

        let bid = context().value;
        require(bid > self.highestBid, "Bid too low");

        // Возвращаем предыдущему участнику
        if (self.highestBidder != null) {
            send(SendParameters{
                to: self.highestBidder!!,
                value: self.highestBid,
                mode: SendIgnoreErrors
            });
        }

        self.highestBid = bid;
        self.highestBidder = sender();
    }

    receive("end") {
        require(self.state == self.STATE_ACTIVE, "Not active");
        require(now() >= self.endTime, "Not ended yet");
        self.state = self.STATE_ENDED;
    }
}
```

### Паттерн: Контроль доступа

```tact
trait Ownable {
    owner: Address;

    fun requireOwner() {
        require(sender() == self.owner, "Only owner");
    }

    receive(msg: ChangeOwner) {
        self.requireOwner();
        self.owner = msg.newOwner;
    }

    get fun owner(): Address {
        return self.owner;
    }
}

message ChangeOwner {
    newOwner: Address;
}

contract MyContract with Ownable {
    owner: Address;
    value: Int as uint64;

    init(owner: Address) {
        self.owner = owner;
        self.value = 0;
    }

    receive("setValue") {
        self.requireOwner();
        // ...
    }
}
```

### Паттерн: Protect against replay attacks

```func
;; Используем query_id для защиты от повторного воспроизведения
() recv_internal(int msg_value, cell in_msg_full, slice in_msg_body) impure {
    int op = in_msg_body~load_uint(32);
    int query_id = in_msg_body~load_uint(64);

    ;; Обрабатываем op...

    ;; Отвечаем с тем же query_id (для отслеживания)
    var reply = begin_cell()
        .store_uint(op::excesses, 32)
        .store_uint(query_id, 64)
        .end_cell();

    send_raw_message(build_message(sender, 0, reply), 64);
}
```

---

## Газ и оплата

### Расчёт газа

```func
;; Проверяем, достаточно ли TON для операции
const int MIN_TON_FOR_STORAGE = 50000000;  ;; 0.05 TON
const int GAS_CONSUMPTION = 15000000;       ;; 0.015 TON

() recv_internal(int my_balance, int msg_value, ...) impure {
    ;; Проверяем минимальный баланс
    throw_unless(error::insufficient_funds,
        msg_value >= GAS_CONSUMPTION + MIN_TON_FOR_STORAGE
    );
    ...
}
```

### Возврат избытка TON

```func
;; Возвращаем излишек отправителю
() return_excess(slice sender_addr, int query_id) impure {
    var msg = begin_cell()
        .store_uint(0x10, 6)        ;; non-bounceable
        .store_slice(sender_addr)
        .store_coins(0)             ;; 0 = отправить весь остаток
        .store_uint(0, 1 + 4 + 4 + 64 + 32 + 1 + 1)
        .store_uint(op::excesses, 32)
        .store_uint(query_id, 64)
        .end_cell();

    send_raw_message(msg, 64 + 2); ;; 64: вернуть остаток сообщения, 2: игнорировать ошибки
}
```

---

## Полезные ресурсы

- [Документация TON](https://docs.ton.org)
- [Tact Language](https://tact-lang.org)
- [Blueprint Framework](https://github.com/ton-org/blueprint)
- [TON SDK TypeScript](https://github.com/ton-org/ton)
- [FunC Reference](https://docs.ton.org/develop/func/overview)
- [Tolk Documentation](https://docs.ton.org/develop/tolk/overview)
- [TON Cookbook](https://docs.ton.org/develop/dapps/cookbook)
