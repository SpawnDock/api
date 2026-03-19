# Tolk — Справочник языка смарт-контрактов TON

Tolk — современный язык программирования смарт-контрактов для блокчейна TON. Является преемником FunC, сохраняя полный доступ к TVM, но с существенно улучшенным синтаксисом и безопасностью типов.

---

## Что такое Tolk

**Tolk** — это язык низкого/среднего уровня для написания смарт-контрактов на TON Virtual Machine (TVM). Создан командой TON Foundation как официальная замена FunC.

Основные цели:
- Сделать синтаксис знакомым разработчикам, знающим C/TypeScript/Rust
- Убрать неочевидные конструкции FunC (магические имена функций, `impure`, `~` операторы)
- Сохранить полный контроль над TVM-инструкциями
- Улучшить читаемость и поддерживаемость кода контрактов

Tolk компилируется в TVM байткод через FIFT-ассемблер, так же как FunC. Финальный результат идентичен.

---

## Ключевые отличия от FunC

### Функции и аннотации

В FunC специальные функции распознавались по магическим именам (`recv_internal`, `recv_external`) и модификаторам (`impure`, `inline`, `method_id`). В Tolk используются явные аннотации.

| FunC | Tolk | Описание |
|------|------|----------|
| `recv_internal(...)` | `@recv_internal fun onMessage(...)` | Обработчик входящих сообщений |
| `recv_external(...)` | `@recv_external fun onExternal(...)` | Обработчик внешних сообщений |
| `() fun() impure` | `fun name()` | `impure` не нужен, функции могут иметь side effects по умолчанию |
| `() fun() inline` | `@inline fun name()` | Явная аннотация inline |
| `int method_id fun get()` | `@get fun get(): int` | Get-методы через аннотацию |

### Объявление переменных

```
// FunC
int x = 5;
var y = 10;

// Tolk
val x: int = 5;   // неизменяемая (аналог const)
var y: int = 10;  // изменяемая
val z = 5;        // тип выводится автоматически
```

### Метод-синтаксис

```
// FunC — функциональный стиль
builder b = begin_cell();
b = store_uint(b, 42, 32);
b = store_ref(b, some_cell);
cell c = end_cell(b);

// Tolk — цепочки методов
val c = beginCell()
    .storeUint(42, 32)
    .storeRef(someCell)
    .endCell();
```

### Логические операторы

```
// FunC использует битовые операторы для логики
if (a & b) { ... }    ;; AND
if (a | b) { ... }    ;; OR
if (~ a)   { ... }    ;; NOT

// Tolk — стандартные логические операторы
if (a && b) { ... }   // AND
if (a || b) { ... }   // OR
if (!a)     { ... }   // NOT
```

### Импорты

```
// FunC — директива #include
#include "stdlib.fc";
#include "jetton-utils.fc";

// Tolk — стандартный import
import "@stdlib/tvm-dicts";
import "./jetton-utils.tolk";
```

---

## Типы данных

### Примитивные типы

**`int`** — 257-битное знаковое целое число. Основной числовой тип TVM. Используется для хранения количеств, флагов, опкодов, адресных хэшей.

```tolk
val amount: int = 1000000000;  // 1 TON в нанотонах
val flags: int = 0x0;
val MAX_SUPPLY: int = 1000000;
```

**`bool`** — булевый тип (обёртка над int, -1 = true, 0 = false).

```tolk
val isActive: bool = true;
val hasExpired: bool = (now() > deadline);
```

**`cell`** — неизменяемый контейнер данных. До 1023 бит данных и до 4 ссылок на другие ячейки. Хранилище всего состояния контракта.

```tolk
val storageCell: cell = getContractData();
```

**`slice`** — читатель ячейки. Указатель на позицию чтения внутри cell.

```tolk
val msgBody: slice = cs.loadRef().beginParse();
val op: int = msgBody.loadUint(32);
```

**`builder`** — построитель ячейки. Буфер для записи данных перед финализацией в cell.

```tolk
val b: builder = beginCell();
b.storeUint(op, 32);
val result: cell = b.endCell();
```

**`tuple`** — динамический массив TVM. Может содержать элементы разных типов.

```tolk
val pair: tuple = createTuple(address, amount);
val first = pair.first();
```

**`continuation`** — исполняемый код TVM. Используется для продвинутых паттернов.

---

## Функции

### Обычные функции

```tolk
fun add(a: int, b: int): int {
    return a + b;
}

fun greet(name: slice): slice {
    return "Hello, " ~ name;  // конкатенация slice
}

// Функция без возвращаемого значения
fun throwIfNot(condition: bool, errorCode: int) {
    if (!condition) {
        throw(errorCode);
    }
}
```

### Get-методы (для внешнего чтения состояния)

Get-методы вызываются без транзакции — они читают состояние контракта. Не могут изменять хранилище.

```tolk
@get
fun getBalance(): int {
    val ds: slice = getContractData().beginParse();
    val balance: int = ds.loadUint(64);
    return balance;
}

@get
fun getOwner(): slice {
    val ds: slice = getContractData().beginParse();
    ds.loadUint(64);           // пропускаем balance
    return ds.loadAddress();   // читаем owner
}

@get
fun getJettonData(): (int, bool, slice, cell, cell) {
    val ds: slice = getContractData().beginParse();
    return (
        ds.loadCoins(),       // total_supply
        true,                  // mintable
        ds.loadAddress(),     // admin_address
        ds.loadRef(),         // jetton_content
        ds.loadRef()          // jetton_wallet_code
    );
}
```

### Точки входа (Entry Points)

```tolk
// Обработчик внутренних сообщений (от других контрактов или кошельков)
@recv_internal
fun onInternalMessage(myBalance: int, msgValue: int, msgFull: cell, msgBody: slice) {
    if (msgBody.isEnd()) { return; }  // простой перевод TON без данных

    val op: int = msgBody.loadUint(32);

    if (op == OP_TRANSFER) {
        handleTransfer(msgBody, msgValue);
        return;
    }

    if (op == OP_MINT) {
        handleMint(msgBody);
        return;
    }

    throw(0xffff);  // неизвестный op
}

// Обработчик внешних сообщений (от пользователя/клиента)
@recv_external
fun onExternalMessage(msgBody: slice) {
    // Только для кошельков — проверяем подпись
    acceptMessage();
    // ... обработка
}
```

### Inline-функции

`@inline` указывает компилятору встроить тело функции на место вызова. Уменьшает gas для часто вызываемых простых функций.

```tolk
@inline
fun loadData(): (int, slice) {
    val ds: slice = getContractData().beginParse();
    val counter: int = ds.loadUint(64);
    val owner: slice = ds.loadAddress();
    return (counter, owner);
}

@inline
fun saveData(counter: int, owner: slice) {
    setContractData(
        beginCell()
            .storeUint(counter, 64)
            .storeAddress(owner)
            .endCell()
    );
}
```

---

## Управляющие конструкции

### Условия

```tolk
if (amount > 0) {
    // ...
} else if (amount == 0) {
    // ...
} else {
    // ...
}
```

### Циклы

```tolk
// while
var i: int = 0;
while (i < 10) {
    i += 1;
}

// do/while
var count: int = 0;
do {
    count += 1;
} while (count < 5);

// repeat — выполнить N раз (TVM-оптимизированный цикл)
repeat (100) {
    // выполнится ровно 100 раз
}
```

### Исключения

```tolk
// Бросить исключение с кодом
throw(404);

// Бросить если условие ложно (аналог assert)
throwUnless(401, isOwner(sender));

// Бросить если условие истинно
throwIf(400, msgValue < MIN_AMOUNT);

// Исключение с дополнительным значением
throwWithArg(405, badOpcode);
```

---

## Работа с ячейками

### Построение ячеек (Builder)

```tolk
// Базовые типы
val cell1: cell = beginCell()
    .storeUint(42, 32)       // 32-битное беззнаковое
    .storeInt(-100, 64)      // 64-битное знаковое
    .storeBool(true)          // 1 бит
    .storeCoins(toNano(1))   // VarUInt (для amount)
    .storeAddress(ownerAddr) // MsgAddress (267 бит)
    .endCell();

// Ссылки на другие ячейки
val nested: cell = beginCell()
    .storeRef(innerCell1)    // вложенная ячейка
    .storeRef(innerCell2)
    .endCell();

// Slice данных
val withSlice: cell = beginCell()
    .storeSlice(someSlice)
    .endCell();
```

### Чтение ячеек (Slice)

```tolk
val s: slice = storedCell.beginParse();

val op: int = s.loadUint(32);        // читаем 32 бита
val amount: int = s.loadCoins();     // читаем VarUInt
val addr: slice = s.loadAddress();   // читаем адрес
val flag: bool = s.loadBool();       // читаем 1 бит
val ref: cell = s.loadRef();         // читаем ссылку на ячейку

// Предпросмотр без продвижения позиции
val peeked: int = s.preloadUint(32);

// Проверка конца
if (s.isEnd()) {
    // slice прочитан полностью
}
```

### Словари (Dict) — ключевая структура данных

```tolk
import "@stdlib/tvm-dicts";

// Создать словарь
var dict: cell = newDict();

// Записать
dict = dict.uDictSet(256, keyHash, valueCell);
dict = dict.iDictSet(32, opcode, dataSlice);

// Прочитать
val (value, found) = dict.uDictGet(256, keyHash);
if (found) {
    val amount: int = value.loadCoins();
}

// Удалить
val (newDict, deletedValue, existed) = dict.uDictDelete(256, keyHash);
```

---

## Паттерны контрактов

### Счётчик (базовый пример)

```tolk
// counter.tolk

const OP_INCREMENT: int = 1;
const OP_RESET: int = 2;

@inline
fun loadCounter(): int {
    return getContractData().beginParse().loadUint(64);
}

@inline
fun saveCounter(value: int) {
    setContractData(beginCell().storeUint(value, 64).endCell());
}

@recv_internal
fun onInternalMessage(myBalance: int, msgValue: int, msgFull: cell, msgBody: slice) {
    if (msgBody.isEnd()) { return; }

    val cs: slice = msgFull.beginParse();
    val flags: int = cs.loadUint(4);
    if (flags & 1) { return; }  // bounced message — игнорируем

    val op: int = msgBody.loadUint(32);

    if (op == OP_INCREMENT) {
        val current: int = loadCounter();
        saveCounter(current + 1);
        return;
    }

    if (op == OP_RESET) {
        saveCounter(0);
        return;
    }

    throw(0xffff);
}

@get
fun getCount(): int {
    return loadCounter();
}
```

### Обработка опкодов с проверкой отправителя

```tolk
// jetton-wallet.tolk (упрощённый фрагмент)

const OP_TRANSFER: int = 0x0f8a7ea5;
const OP_BURN: int = 0x595f07bc;
const ERROR_UNAUTHORIZED: int = 705;

@recv_internal
fun onInternalMessage(myBalance: int, msgValue: int, msgFull: cell, msgBody: slice) {
    val cs: slice = msgFull.beginParse();
    val flags: int = cs.loadUint(4);
    if (flags & 1) { return; }  // bounced

    val sender: slice = cs.loadAddress();
    val op: int = msgBody.loadUint(32);
    val queryId: int = msgBody.loadUint(64);

    if (op == OP_TRANSFER) {
        val (balance, owner, jettonMaster, walletCode) = loadData();
        throwUnless(ERROR_UNAUTHORIZED, equalSlices(sender, owner));

        val transferAmount: int = msgBody.loadCoins();
        // ... остальная логика transfer
        return;
    }

    if (op == OP_BURN) {
        // ... логика burn
        return;
    }

    throw(0xffff);
}
```

### Отправка сообщений из контракта

```tolk
import "@stdlib/tvm-special";

// Отправить TON на адрес
fun sendTon(to: slice, amount: int, comment: slice) {
    val msgBody: cell = beginCell()
        .storeUint(0, 32)   // op = 0 → text comment
        .storeSlice(comment)
        .endCell();

    val msg: cell = beginCell()
        .storeUint(0x18, 6)     // flags: non-bounceable
        .storeAddress(to)
        .storeCoins(amount)
        .storeUint(1, 1 + 4 + 4 + 64 + 32 + 1 + 1)
        .storeRef(msgBody)
        .endCell();

    sendRawMessage(msg, 1);  // mode 1 = pay fees separately
}

// Отправить всё оставшееся (mode 128)
fun sendAllBalance(to: slice) {
    val msg: cell = beginCell()
        .storeUint(0x10, 6)
        .storeAddress(to)
        .storeCoins(0)
        .storeUint(0, 1 + 4 + 4 + 64 + 32 + 1 + 1)
        .endCell();

    sendRawMessage(msg, 128);  // mode 128 = all balance
}
```

---

## Компиляция и Blueprint

### Установка

```bash
npm create ton@latest my-contract -- --type tolk
cd my-contract
npm install
```

### Структура Blueprint проекта с Tolk

```
my-contract/
├── contracts/
│   └── my_contract.tolk    # исходный контракт
├── wrappers/
│   └── MyContract.ts       # TypeScript обёртка
├── tests/
│   └── MyContract.spec.ts  # тесты
├── scripts/
│   └── deployMyContract.ts # деплой-скрипт
└── blueprint.config.ts     # конфиг Blueprint
```

### Конфигурация Blueprint для Tolk

```typescript
// blueprint.config.ts
import { Config } from '@ton/blueprint';

export const config: Config = {
    compiler: {
        type: 'tolk',
    },
};
```

### Сборка

```bash
npx blueprint build          # собрать все контракты
npx blueprint build MyContract  # собрать конкретный
```

### Опции компилятора Tolk

```typescript
// в wrappers/MyContract.compile.ts
import { CompilerConfig } from '@ton/blueprint';

export const compile: CompilerConfig = {
    lang: 'tolk',
    entrypoint: 'contracts/my_contract.tolk',
};
```

---

## Миграция с FunC на Tolk

### Таблица соответствия синтаксиса

| Концепция | FunC | Tolk |
|-----------|------|------|
| Объявление функции | `() my_func() { }` | `fun myFunc() { }` |
| Возвращаемый тип | `int get_balance() method_id { }` | `@get fun getBalance(): int { }` |
| Вход. сообщения | `recv_internal(...)` | `@recv_internal fun onMessage(...)` |
| Внешние сообщения | `recv_external(...)` | `@recv_external fun onExternal(...)` |
| Inline | `() f() inline { }` | `@inline fun f() { }` |
| Константа | `const int X = 5;` | `const X: int = 5;` |
| Переменная | `int x = 5;` | `var x: int = 5;` |
| Неизменяемая | *(нет)* | `val x: int = 5;` |
| Логическое И | `a & b` | `a && b` |
| Логическое ИЛИ | `a \| b` | `a \|\| b` |
| Логическое НЕ | `~ a` | `!a` |
| Включение файла | `#include "file.fc";` | `import "./file.tolk";` |
| Стандартная библиотека | `#include "stdlib.fc";` | `import "@stdlib/tvm-dicts";` |
| beginCell | `begin_cell()` | `beginCell()` |
| endCell | `end_cell(b)` | `b.endCell()` |
| storeUint | `store_uint(b, x, n)` | `b.storeUint(x, n)` |
| loadUint | `cs~load_uint(n)` | `cs.loadUint(n)` |
| loadRef | `cs~load_ref()` | `cs.loadRef()` |
| loadAddress | `cs~load_msg_addr()` | `cs.loadAddress()` |
| throw_unless | `throw_unless(e, c)` | `throwUnless(e, c)` |
| equal_slices | `equal_slices(a, b)` | `equalSlices(a, b)` |

### Типичные ошибки при миграции

**1. Забытый `~` при мутирующих операциях**

В FunC методы, изменяющие значение, требовали `~` (tilde-prefix). В Tolk это не нужно — мутация происходит автоматически через цепочку методов.

```
// FunC
(slice, int) ~load_uint(slice s, int n);  ;; модифицирует s
cs~load_uint(32);

// Tolk
cs.loadUint(32);  // cs автоматически обновляется
```

**2. Не тот NOT-оператор**

```
// FunC — ~ это логическое NOT
if (~ condition) { }  ;; NOT

// Tolk — ~ это битовое NOT, ! — логическое
if (!condition) { }   // логическое NOT
if (~flags & 1) { }   // битовое NOT (редко нужно)
```

**3. Импорты stdlib**

```
// FunC
#include "stdlib.fc";

// Tolk — выбираем только нужные модули
import "@stdlib/tvm-dicts";   // для работы с dict
import "@stdlib/tvm-special"; // для sendRawMessage и др.
```

### Пошаговая миграция

1. Переименуй файлы `.fc` → `.tolk`
2. Замени `#include` на `import`
3. Добавь `fun` ко всем функциям
4. Замени `recv_internal` → `@recv_internal fun onInternalMessage`
5. Замени `recv_external` → `@recv_external fun onExternalMessage`
6. Убери `impure` из всех функций
7. Добавь `@get` к get-методам, убери `method_id`
8. Добавь `@inline` к inline-функциям, убери `inline`
9. Замени `int x = ...` → `var x: int = ...`
10. Замени `~` (NOT) → `!`
11. Замени `&`, `|` в условиях → `&&`, `||`
12. Переведи вызовы в dot-синтаксис: `store_uint(b, x, n)` → `b.storeUint(x, n)`
13. Замени функции-мутаторы с тильдой: `cs~load_uint(n)` → `cs.loadUint(n)`
14. Запусти `npx blueprint build` и исправляй ошибки компилятора

---

## Сравнение Tolk, FunC и Tact

| Характеристика | FunC | Tolk | Tact |
|----------------|------|------|------|
| Уровень | Низкий | Низкий/Средний | Высокий |
| Синтаксис | C-подобный, необычный | Современный, знакомый | ООП-подобный |
| Безопасность типов | Ручная | Улучшенная | Наибольшая |
| Порог вхождения | Высокий | Умеренный | Низкий |
| Доступ к TVM | Полный | Полный | Абстрагирован |
| Производительность | Максимальная | Максимальная | Небольшие накладные расходы |
| Стандартная библиотека | Минимальная | Расширенная | Богатая |
| Официальная поддержка | Устаревший (legacy) | Активная | Активная |
| Рекомендуется для | Старые контракты | Новые системные контракты | Приложения, DeFi |
| Пример | `int n = 5;` | `var n: int = 5;` | `let n: Int = 5;` |

### Когда выбирать Tolk

- Пишешь системные или низкоуровневые контракты
- Нужен полный контроль над TVM-инструкциями
- Мигрируешь существующий FunC-код
- Хочешь понять, как работают стандартные контракты TON (кошельки, jetton, NFT)

### Когда выбирать Tact

- Пишешь бизнес-логику DeFi-протокола
- Команда не имеет опыта с TVM
- Быстрый прототип или MVP
- Нужны встроенные паттерны (traits, inheritance)

---

## Полезные ссылки

- Официальная документация Tolk: https://docs.ton.org/v3/documentation/smart-contracts/tolk/overview
- Примеры контрактов Tolk: https://github.com/ton-blockchain/tolk-examples
- Blueprint (сборка и тесты): https://github.com/ton-org/blueprint
- Стандарты TEP: https://github.com/ton-blockchain/TEPs
- Связанные материалы в knowledge base:
  - `reference/ton-sdk.md` — TypeScript SDK для взаимодействия с контрактами
  - `guides/blueprint.md` — подробное руководство по Blueprint
  - `reference/ton-standards.md` — стандарты TON (TEP)
  - `guides/ton-smart-contracts.md` — общее руководство по смарт-контрактам
