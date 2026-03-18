# TVM (TON Virtual Machine): Внутреннее устройство

## Обзор TVM

**TVM (TON Virtual Machine)** — стековая виртуальная машина, разработанная специально для TON блокчейна. Основные характеристики:

- **Стековая архитектура**: все операции работают со стеком
- **Нативный тип Cell**: основная структура данных — дерево ячеек
- **257-битные целые**: все числа — знаковые 257-битные целые (Int257)
- **Продолжения (Continuations)**: механизм управления потоком выполнения
- **Регистры**: 7 специальных регистров (c0-c7) для хранения состояния VM

---

## Стековая машина

### Принцип работы

TVM использует операнды на стеке. Нет регистров общего назначения — данные помещаются на стек и извлекаются с него.

```
Стек TVM (верх слева):
┌──────┬──────┬──────┬──────┐
│  5   │  3   │ "hi" │ Cell │  ← top
└──────┴──────┴──────┴──────┘

PUSH 10:
┌───┬──────┬──────┬──────┬──────┐
│ 10│  5   │  3   │ "hi" │ Cell │
└───┴──────┴──────┴──────┴──────┘

ADD (берёт два верхних, кладёт результат):
┌─────┬──────┬──────┬──────┐
│  15 │  3   │ "hi" │ Cell │
└─────┴──────┴──────┴──────┘
```

### Типы значений на стеке

| Тип | Описание |
|-----|----------|
| `Integer` | 257-битное знаковое целое (-2^256 ... 2^256-1) |
| `Cell` | Иммутабельная ячейка (до 1023 бит + 4 ссылки) |
| `Slice` | Курсор чтения ячейки |
| `Builder` | Незавершённая ячейка для записи |
| `Continuation` | "Замороженный" фрагмент выполнения |
| `Tuple` | Упорядоченный набор значений (до 255 элементов) |
| `Null` | Специальное нулевое значение |

---

## Ячейки и Слайсы

### Структура ячейки

Ячейка (Cell) — основная единица хранения данных в TON:

```
Cell:
┌─────────────────────────────────────────────┐
│ bits: до 1023 бит произвольных данных        │
│ refs: до 4 ссылок на другие ячейки           │
│ type: обычная (0), pruned (1), library (2)   │
│ hash: SHA-256 от содержимого                 │
└─────────────────────────────────────────────┘
```

**Типы ячеек**:
- `Ordinary` (тип 0) — обычные данные
- `Pruned Branch` (тип 1) — обрезанная ветка (для Merkle доказательств)
- `Library Reference` (тип 2) — ссылка на библиотечную ячейку
- `Merkle Proof` (тип 3) — Merkle доказательство
- `Merkle Update` (тип 4) — обновление Merkle дерева

### Builder: Построение ячеек

```func
;; Builder создаётся функцией begin_cell()
builder b = begin_cell();
b~store_uint(42, 32);           ;; записываем 42 в 32 битах
b~store_int(-1, 8);             ;; знаковое 8-битное
b~store_bool(1);                ;; 1 бит (true)
b~store_coins(1000000000);      ;; VarUInteger 16 (для TON)
b~store_slice(some_slice);      ;; копируем биты из слайса
b~store_ref(other_cell);        ;; добавляем ссылку на ячейку
cell result = b.end_cell();     ;; финализируем
```

### Slice: Чтение ячеек

```func
;; Slice создаётся из Cell
slice s = my_cell.begin_parse();

int a = s~load_uint(32);        ;; читаем 32 бита, сдвигаем курсор
int b = s~load_int(8);          ;; знаковое 8-битное
int c = s~load_bool();          ;; 1 бит
int coins = s~load_coins();     ;; VarUInteger 16
slice addr = s~load_msg_addr(); ;; адрес (267 или 11 бит)
cell ref = s~load_ref();        ;; загружаем следующую ссылку

;; Проверяем, пуст ли слайс
if (s.slice_empty?()) {
    ;; слайс пустой
}

;; Проверяем количество оставшихся бит и ссылок
int bits_remaining = s.slice_bits();
int refs_remaining = s.slice_refs();
```

### Дерево ячеек (Bag of Cells)

```
Дерево ячеек:
         ┌───────┐
         │ Root  │
         │ bits  │
         │ ref→  ├──────────────┐
         │ ref→  ├──────┐       │
         └───────┘      │       │
                        ▼       ▼
                    ┌──────┐ ┌──────┐
                    │Child1│ │Child2│
                    │ bits │ │ bits │
                    └──────┘ │ ref→ ├──┐
                             └──────┘  │
                                       ▼
                                    ┌──────┐
                                    │Child3│
                                    └──────┘
```

Сериализованная форма — **BoC (Bag of Cells)**: плоский список всех ячеек с индексацией ссылок.

---

## Газ и оплата

### Модель газа

TVM использует **газ** как единицу вычислительной работы. Каждый опкод стоит определённое количество газа.

```
Стоимость газа в нanoTON:
gas_price = 1000 nanoTON за единицу газа (на базовой цепи)

Стоимость хранилища (за блок):
storage_fee = ceil(bits * bit_price + cells * cell_price) / 2^16
```

### Основные стоимости газа

| Операция | Газ |
|----------|-----|
| Базовый газ за транзакцию | 10 |
| Обработка ячейки | 100 |
| Бит данных сообщения | 1 |
| Создание ячейки (Builder→Cell) | 500 |
| Хэширование ячейки | 26 |
| Проверка подписи | 2600 |
| Отправка сообщения | 1000 |
| TVM инструкция (простая) | 18-26 |
| TVM инструкция (сложная) | 76+ |

### Газовый лимит

```func
;; Текущий оставшийся газ
int remaining = gas_remaining();

;; Установить лимит газа (только из recv_external через accept_message)
accept_message();  ;; принимает сообщение и снимает лимит газа

;; Потребить газ вручную (редко нужно)
commit();  ;; сохраняет изменения c4/c5 (хранилище и исходящие)
```

### Оптимизация газа

```func
;; ПЛОХО: многократный вызов get_data()
() expensive_func() impure {
    int a = get_data().begin_parse()~load_uint(32);
    int b = get_data().begin_parse()~load_uint(32);  ;; повторная десериализация
}

;; ХОРОШО: загружаем данные один раз
() cheap_func() impure {
    slice ds = get_data().begin_parse();
    int a = ds~load_uint(32);
    int b = ds~load_uint(32);
}

;; ПЛОХО: много ссылок в ячейке (медленное создание)
cell deep_cell = begin_cell()
    .store_ref(c1.store_ref(c2.store_ref(c3.store_ref(c4)...)))

;; ХОРОШО: плоская структура где возможно
;; Используйте несколько ссылок на одном уровне
```

---

## Регистры TVM

TVM имеет 8 специальных регистров:

| Регистр | Назначение |
|---------|------------|
| `c0` | Continuation — следующий код для выполнения (return) |
| `c1` | Alternative continuation |
| `c2` | Exception handler |
| `c3` | Текущий словарь (dispatch table) |
| `c4` | Persistent data (хранилище контракта) |
| `c5` | Исходящие действия (список сообщений для отправки) |
| `c6` | Счётчик газа |
| `c7` | Временный регистр (tuple с информацией о транзакции) |

### Регистр c4 — Persistent Storage

```func
;; Чтение хранилища
cell stored_data = get_data();          ;; читаем c4
slice ds = stored_data.begin_parse();

;; Запись хранилища
set_data(begin_cell()
    .store_uint(counter, 32)
    .store_slice(owner)
    .end_cell()
);                                       ;; записываем в c4
```

### Регистр c5 — Output Actions

Список действий выполняется ПОСЛЕ завершения транзакции:

```func
;; send_raw_message добавляет действие в c5
send_raw_message(msg, mode);

;; raw_reserve резервирует TON на балансе
raw_reserve(amount, mode);

;; Посмотреть текущие действия (редко нужно)
cell actions = get_actions();
```

### Регистр c7 — Transaction Context

```func
;; c7 содержит информацию о текущей транзакции
;; Доступ через встроенные функции:

int time = now();           ;; Unix timestamp
int balance = get_balance().pair_first();  ;; баланс в nanoTON
int logical_time = cur_lt();  ;; логическое время транзакции
cell rand_seed = randomize_lt(); ;; псевдослучайное начальное значение
```

---

## Продолжения и управление потоком

### Continuations

В TVM нет традиционных функций вызова со стеком. Вместо этого — **продолжения (continuations)**: замороженное состояние выполнения.

```
Вызов функции в TVM:
1. Текущий continuation (c0) сохраняется
2. Создаётся новый continuation из тела функции
3. Выполнение переходит в новый continuation
4. По завершении восстанавливается c0
```

### Условные переходы

```func
;; IF/ELSE реализуются через IFELSE опкод
;; В FunC это выглядит обычно:
if (condition) {
    ;; true branch
} else {
    ;; false branch
}

;; В TVM ассемблере:
IFELSE  ;; берёт condition, true-cont, false-cont со стека
```

### Циклы

```func
;; Обычный цикл
int i = 0;
repeat(10) {
    i += 1;
}

;; WHILE
while (condition) {
    ;; body
}

;; UNTIL (выполняется минимум один раз)
do {
    ;; body
} until (condition);
```

### Исключения

```func
;; Бросить исключение с кодом
throw(42);           ;; бросает exception code 42
throw_unless(42, condition);  ;; бросает если condition = 0 (false)
throw_if(42, condition);      ;; бросает если condition != 0 (true)

;; Коды исключений
;; 0 = normal termination (не ошибка)
;; 2 = stack underflow
;; 3 = stack overflow
;; 4 = integer overflow
;; 5 = integer out of range
;; 6 = invalid opcode
;; 7 = type check error
;; 8 = cell overflow
;; 9 = cell underflow
;; 10 = dictionary error
;; 13 = out of gas
;; 32 = method_id not found
;; 34 = action invalid or not supported
;; 37 = not enough TON (not enough balance for message)
;; 38 = not enough extra-currencies

;; Пользовательские исключения: 32-65535 (кроме зарезервированных)
```

### TRY/CATCH

```func
;; В FunC нет try/catch напрямую
;; Используйте ifnot с проверкой условий

;; В Tact:
try {
    // опасный код
} catch (e) {
    // обработка ошибки
    // e - код ошибки
}
```

---

## Основные опкоды TVM

### Стековые операции

| Опкод | Действие | Описание |
|-------|----------|----------|
| `PUSH n` | → x | Копирует n-й элемент стека на вершину |
| `POP n` | x → | Перемещает вершину в позицию n |
| `XCHG n` | - | Меняет местами вершину и n-й элемент |
| `DROP` | x → | Удаляет верхний элемент |
| `NIP` | x y → y | Удаляет второй элемент |
| `DUP` | x → x x | Дублирует вершину |
| `SWAP` | x y → y x | Меняет два верхних местами |
| `OVER` | x y → x y x | Копирует второй элемент |
| `ROT` | x y z → y z x | Поворачивает три верхних |

### Арифметические операции

| Опкод | Стек | Описание |
|-------|------|----------|
| `ADD` | x y → x+y | Сложение |
| `SUB` | x y → x-y | Вычитание |
| `MUL` | x y → x*y | Умножение |
| `DIV` | x y → x/y | Деление (округление вниз) |
| `MOD` | x y → x%y | Остаток |
| `DIVMOD` | x y → q r | Частное и остаток |
| `LSHIFT n` | x → x<<n | Сдвиг влево |
| `RSHIFT n` | x → x>>n | Сдвиг вправо |
| `AND` | x y → x&y | Побитовое И |
| `OR` | x y → x\|y | Побитовое ИЛИ |
| `XOR` | x y → x^y | Побитовое XOR |
| `NOT` | x → ~x | Побитовое НЕ |
| `ABS` | x → \|x\| | Модуль числа |
| `NEG` | x → -x | Смена знака |

### Операции с ячейками

| Опкод | Стек | Описание |
|-------|------|----------|
| `NEWC` | → b | Создать Builder |
| `ENDC` | b → c | Завершить Builder → Cell |
| `STI n` | b x → b' | Записать x как n-битное знаковое |
| `STU n` | b x → b' | Записать x как n-битное беззнаковое |
| `STREF` | b c → b' | Добавить ссылку на ячейку |
| `STSLICE` | b s → b' | Скопировать слайс в builder |
| `CTOS` | c → s | Cell → Slice |
| `LDI n` | s → s' x | Прочитать n-битное знаковое |
| `LDU n` | s → s' x | Прочитать n-битное беззнаковое |
| `LDREF` | s → s' c | Прочитать ссылку |
| `ENDS` | s → | Проверить что слайс пуст |

### Операции сравнения

```
SGN  : x → sgn(x)   (-1, 0, 1)
LESS : x y → x<y
LEQ  : x y → x<=y
GTR  : x y → x>y
GEQ  : x y → x>=y
EQU  : x y → x=y
NEQ  : x y → x!=y
```

---

## Словари (Hashmaps)

Словари в TVM — это **префиксные деревья** (Patricia/Radix trie), хранящиеся в ячейках.

```func
;; Создание пустого словаря
cell dict = new_dict();   ;; или просто null

;; Запись в словарь (udict = ключ unsigned int)
dict~udict_set(256, key, value_slice);
dict~udict_set_ref(256, key, value_cell);

;; Чтение из словаря
(slice value, int found) = dict.udict_get?(256, key);
if (found) {
    int data = value~load_uint(32);
}

;; Удаление из словаря
dict~udict_delete?(256, key);

;; Итерация по словарю
(int key, slice value, int found) = dict.udict_get_min?(256);
while (found) {
    ;; обрабатываем key, value
    (key, value, found) = dict.udict_get_next?(256, key);
}

;; Словарь с signed int ключами
dict~idict_set(256, signed_key, value);

;; Словарь с произвольными ключами (slice)
dict~dict_set(key_len, key_slice, value_slice);
```

---

## Хранение данных и Storage Fees

### Модель хранения

Каждый контракт TON платит за хранение своего состояния:

```
storage_fee_per_second = (cells * cell_price + bits * bit_price) / 2^16

Примерные значения для базовой сети:
cell_price = 500 nanoTON/сек = ~43 TON/год за ячейку
bit_price  = 1 nanoTON/сек
```

### Frozen и Deleted состояния

```
Balance > 0:          ACTIVE
Balance < 0 (долг):   FROZEN (контракт не выполняется)
Frozen + долг > X:    DELETED (данные удаляются)
```

**Практические следствия**:
- Держите на контракте минимум **0.1-0.5 TON** для оплаты хранения
- Для долгоживущих контрактов увеличивайте резерв
- Используйте `raw_reserve` для резервирования минимального баланса:

```func
;; Резервируем минимальный баланс
const int MIN_BALANCE = 50000000; ;; 0.05 TON

raw_reserve(MIN_BALANCE, 0);  ;; mode=0: резервировать точную сумму
```

### Оптимизация хранилища

```func
;; ПЛОХО: хранение больших данных в контракте
cell user_data = begin_cell()
    .store_slice(long_description_1024_bytes) ;; не помещается в ячейку!
    .end_cell();

;; ХОРОШО: хранение хэша данных
cell user_data = begin_cell()
    .store_uint(cell_hash(data_cell), 256)   ;; только хэш
    .end_cell();

;; ХОРОШО: структурирование данных в поддерево
cell data = begin_cell()
    .store_uint(id, 64)
    .store_ref(extended_data)  ;; вынесено в отдельную ячейку
    .end_cell();
```

---

## Примеры TVM ассемблера

### Просмотр байткода FunC

```bash
# Компиляция FunC в fift
func -o output.fif -I /path/to/stdlib contract.fc

# Просмотр дизассемблированного кода
fift -s output.fif
```

### Inline Asm в FunC

```func
;; Встроенный TVM ассемблер в FunC
;; Полезно для оптимизации горячих путей

() inline_example() asm "SWAP ADD";  ;; берёт два числа, возвращает сумму

;; Обмен элементов стека через asm
forall X -> (X, X) dup(X x) asm "DUP";
forall X, Y -> (Y, X) swap(X x, Y y) asm "SWAP";

;; Более сложный пример: divide_by_pow2
int div_pow2(int x, int n) asm "RSHIFT";

;; DIVMOD одновременно
(int, int) divmod(int x, int y) asm "DIVMOD";
```

---

## Отладка и тестирование TVM

### Логирование в Sandbox

```typescript
import { Blockchain } from '@ton/sandbox';

const blockchain = await Blockchain.create();
blockchain.verbosity = {
    blockchainLogs: true,      // логи блокчейна
    vmLogs: 'vm_logs',         // логи TVM
    debugLogs: true            // отладочные логи
};

// Просмотр деталей транзакции
const result = await contract.sendMessage(msg);
for (const tx of result.transactions) {
    console.log('Compute phase:', tx.description.computePhase);
    console.log('Action phase:', tx.description.actionPhase);
    console.log('Gas used:', tx.description.computePhase.gasUsed);
    console.log('Exit code:', tx.description.computePhase.exitCode);
    console.log('VM logs:', tx.description.computePhase.vmLogs);
}
```

### Эмуляция транзакций

```typescript
import { ContractExecutor } from '@ton/sandbox';

// Эмулируем транзакцию без отправки в блокчейн
const result = await ContractExecutor.create(
    { code: contractCode, data: contractData },
    blockchain
).get('get_counter', []);

console.log('Return value:', result.stack.readNumber());
```

---

## TVM vs EVM: Сравнение

| Характеристика | TVM | EVM |
|----------------|-----|-----|
| Базовый тип данных | 257-bit integer, Cell | 256-bit integer |
| Стоимость хранилища | Per cell/bit/second | Per 32-byte slot (SSTORE) |
| Нативные структуры | Cells, Slices, Builders | Только bytes |
| Словари | Встроенные Hashmaps | Через contract storage |
| Случайность | RANDOMIZE opcode | Нет нативной |
| Биг инты | Нативные 257-bit | Через библиотеки |
| Газ при Out-of-gas | Реверт всей транзакции | То же |
| Криптография | Ed25519, BLS12-381 | secp256k1, others |

---

## Ресурсы

- [TVM Whitepaper](https://ton.org/tvm.pdf) — официальный документ
- [TVM Instructions](https://docs.ton.org/learn/tvm-instructions/instructions) — полный список опкодов
- [FunC Standard Library](https://github.com/ton-blockchain/ton/blob/master/crypto/smartcont/stdlib.fc)
- [TON Sandbox](https://github.com/ton-org/sandbox) — тестирование
- [Toncenter TVM Emulator](https://toncenter.com/api/v2/) — онлайн эмулятор
- [TVM Playground](https://tonviewer.com/playground) — интерактивный TVM
