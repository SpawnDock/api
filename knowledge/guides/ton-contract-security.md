# Безопасность смарт-контрактов TON

## Почему безопасность критически важна в TON

Смарт-контракты в блокчейне TON — это **иммутабельный код**, управляющий реальными финансовыми активами. После деплоя исправить уязвимость практически невозможно без специально предусмотренного механизма обновления. Это делает предварительный аудит и следование паттернам безопасности обязательными условиями.

Особенности экосистемы TON, влияющие на безопасность:

- **Асинхронная модель выполнения** — сообщения между контрактами не выполняются атомарно, это принципиально отличается от Ethereum
- **Акторная модель** — каждый контракт изолирован, общение только через сообщения
- **Плата за хранение** — контракты могут быть заморожены или удалены при нехватке TON для оплаты storage
- **Газовая модель** — отправитель оплачивает вычисления; неправильное резервирование газа ломает логику
- **Cell-based хранилище** — ограничения на 1023 бита и 4 ссылки на ячейку требуют аккуратной сериализации

---

## Топ-10 уязвимостей в контрактах TON

### 1. Реентрантность через асинхронные сообщения

В отличие от Ethereum, реентрантность в TON возникает **между транзакциями**, а не внутри одной. Контракт отправляет сообщение B, продолжает работу, а затем B отвечает — состояние могло измениться.

**Уязвимый паттерн:**
```func
;; УЯЗВИМО: состояние обновляется после отправки сообщения
() process_withdrawal(slice sender, int amount) impure {
    send_tons(sender, amount);     ;; отправляем сначала
    update_balance(sender, -amount); ;; обновляем потом — уже поздно
}
```

**Безопасный паттерн:**
```func
;; БЕЗОПАСНО: сначала обновляем состояние, потом отправляем
() process_withdrawal(slice sender, int amount) impure {
    update_balance(sender, -amount); ;; сначала обновляем
    send_tons(sender, amount);       ;; потом отправляем
}
```

### 2. Переполнение и антипереполнение целых чисел

FunC использует 257-битные знаковые целые числа. Ошибки возникают при приведении к меньшим типам или при операциях с ограниченными диапазонами.

```func
;; УЯЗВИМО: не проверяем диапазон перед сохранением в uint32
int timestamp = now(); ;; может превысить 32 бита после 2038 года
store_uint(b, timestamp, 32);

;; БЕЗОПАСНО: проверяем или используем достаточный размер
throw_unless(ERROR_OVERFLOW, timestamp < (1 << 32));
store_uint(b, timestamp, 32);
```

В Tact используйте встроенные проверки и типы `Int as uint32` — компилятор генерирует проверки автоматически.

### 3. Отсутствие проверки отправителя (нет контроля доступа)

Самая распространённая уязвимость — критические функции доступны любому.

```func
;; УЯЗВИМО: любой может вызвать admin-функцию
() recv_internal(int msg_value, cell in_msg_full, slice in_msg_body) impure {
    int op = in_msg_body~load_uint(32);
    if (op == op::change_owner) {
        slice new_owner = in_msg_body~load_msg_addr();
        save_owner(new_owner); ;; нет проверки — кто угодно может сменить владельца!
    }
}

;; БЕЗОПАСНО: проверяем отправителя перед выполнением
() recv_internal(int msg_value, cell in_msg_full, slice in_msg_body) impure {
    slice cs = in_msg_full.begin_parse();
    int flags = cs~load_uint(4);
    slice sender = cs~load_msg_addr();

    int op = in_msg_body~load_uint(32);
    if (op == op::change_owner) {
        throw_unless(ERROR_NOT_OWNER, equal_slices(sender, get_owner()));
        slice new_owner = in_msg_body~load_msg_addr();
        save_owner(new_owner);
    }
}
```

### 4. Атаки на истощение газа

Злоумышленник отправляет сообщение с минимальным газом, вызывая откат транзакции. Или намеренно заставляет контракт расходовать весь газ, не оставляя ничего для ответного сообщения.

```func
;; УЯЗВИМО: не резервируем газ для ответа
() handle_request(...) impure {
    ;; ... тяжёлые вычисления ...
    send_response(sender, result); ;; газа может не хватить!
}

;; БЕЗОПАСНО: резервируем минимальный газ заранее
const int MIN_GAS_FOR_RESPONSE = 10000000; ;; 0.01 TON
() handle_request(int msg_value, ...) impure {
    throw_unless(ERROR_LOW_GAS, msg_value >= MIN_GAS_FOR_RESPONSE + compute_fee);
    raw_reserve(MIN_GAS_FOR_RESPONSE, 0); ;; резервируем для ответа
    ;; ... вычисления ...
    send_response(sender, result);
}
```

### 5. Неправильная обработка bounced-сообщений

Если контракт отправляет сообщение с флагом `bounce=1` и получатель отклоняет его, отправителю возвращается bounced-сообщение. Не обработав его, контракт может потерять деньги.

```func
;; УЯЗВИМО: не обрабатываем bounced-сообщения
() recv_internal(...) impure {
    ;; просто игнорируем bounce-флаг
}

;; БЕЗОПАСНО: проверяем флаг bounce и откатываем состояние
() recv_internal(int msg_value, cell in_msg_full, slice in_msg_body) impure {
    slice cs = in_msg_full.begin_parse();
    int flags = cs~load_uint(4);

    ;; Проверяем, является ли сообщение bounced
    if (flags & 1) {
        ;; это bounced-сообщение — откатываем изменения состояния
        int op = in_msg_body~load_uint(32); ;; пропускаем 0xFFFFFFFF
        int orig_op = in_msg_body~load_uint(32);
        handle_bounce(orig_op, in_msg_body);
        return ();
    }
    ;; ... обычная обработка ...
}
```

### 6. Утечка через плату за хранение

Контракты TON платят за хранение постоянно. Контракт без достаточного баланса будет **заморожен** (теряет state) или **удалён** (теряет код и state).

Стратегии защиты:
- Проектируйте контракты с минимальным storage (используйте lazy loading)
- Устанавливайте минимальный баланс при деплое (обычно 0.05–0.1 TON)
- Реализуйте механизм пополнения баланса
- Используйте `raw_reserve` для сохранения минимального количества для аренды

```func
const int MIN_STORAGE_RESERVE = 50000000; ;; 0.05 TON

() recv_internal(int msg_value, ...) impure {
    ;; Резервируем минимум для оплаты хранения
    raw_reserve(MIN_STORAGE_RESERVE, 0);
    ;; ... остаток доступен для операций
}
```

### 7. Переполнение ячейки (превышение 1023 бит)

Каждая ячейка TON вмещает максимум **1023 бита** данных и **4 ссылки**. Попытка записать больше вызывает исключение.

```func
;; УЯЗВИМО: не проверяем размер перед записью динамических данных
builder b = begin_cell();
b = b.store_slice(some_comment); ;; если comment > 1023 бит — crash!

;; БЕЗОПАСНО: используем вложенные ячейки или проверяем длину
builder b = begin_cell();
if (slice_bits(some_comment) > 900) {
    ;; сохраняем во вложенной ячейке
    b = b.store_ref(begin_cell().store_slice(some_comment).end_cell());
} else {
    b = b.store_slice(some_comment);
}
```

### 8. Манипуляции со словарями (hashmaps)

Некорректная работа с `dict` может привести к потере данных, DoS или неожиданному поведению.

```func
;; УЯЗВИМО: не проверяем успешность операции со словарём
(cell new_dict, _) = udict_set(dict, 256, key, value);
;; если ключ уже существовал и данные критичны — не обработали старое значение

;; БЕЗОПАСНО: явно обрабатываем результаты операций
(cell new_dict, slice old_value, int found) = udict_delete_get?(dict, 256, key);
if (found) {
    ;; обрабатываем старое значение перед удалением
    process_old_value(old_value);
}
```

### 9. Replay-атаки (отсутствие проверки seqno)

Для внешних сообщений (wallet contracts) обязательна защита от повторного воспроизведения через `seqno` или `expire_at`.

```func
;; УЯЗВИМО: нет проверки seqno во внешнем кошельке
() recv_external(slice in_msg_body) impure {
    var signature = in_msg_body~load_bits(512);
    ;; ... выполняем без проверки seqno — replay возможен!
}

;; БЕЗОПАСНО: проверяем seqno и время жизни
() recv_external(slice in_msg_body) impure {
    var signature = in_msg_body~load_bits(512);
    var cs = in_msg_body;
    int valid_until = cs~load_uint(32);
    int msg_seqno = cs~load_uint(32);

    throw_if(ERROR_EXPIRED, valid_until < now());
    (int stored_seqno, ...) = load_data();
    throw_unless(ERROR_WRONG_SEQNO, msg_seqno == stored_seqno);

    accept_message();
    ;; ... выполняем ...
    save_data(stored_seqno + 1, ...);
}
```

### 10. Незащищённые административные функции

Функции обновления кода, изменения параметров, вывода средств должны быть строго защищены.

```func
;; УЯЗВИМО: upgrade доступен любому
() upgrade_code(cell new_code) impure {
    set_code(new_code); ;; катастрофа!
}

;; БЕЗОПАСНО: многоуровневая защита
() upgrade_code(slice sender, cell new_code, int query_id) impure {
    throw_unless(ERROR_NOT_ADMIN, equal_slices(sender, get_admin()));
    throw_unless(ERROR_UPGRADE_LOCKED, is_upgrade_allowed());
    set_code(new_code);
    ;; emit event для мониторинга
    emit_upgrade_event(query_id);
}
```

---

## TON-специфичные паттерны безопасности

### Всегда проверяйте sender в recv_internal

```func
() recv_internal(int msg_value, cell in_msg_full, slice in_msg_body) impure {
    ;; Обязательный парсинг заголовка сообщения
    slice cs = in_msg_full.begin_parse();
    int flags = cs~load_uint(4);

    ;; Пропускаем bounced-сообщения или обрабатываем их
    if (flags & 1) { return (); }

    slice sender_address = cs~load_msg_addr();

    ;; Теперь можно использовать sender_address для access control
    int op = in_msg_body~load_uint(32);
    dispatch_op(op, sender_address, msg_value, in_msg_body);
}
```

### Правильное использование bounce-флагов

```func
;; Отправка с bounce (деньги вернутся при ошибке получателя)
send_raw_message(msg_cell, SEND_MODE_PAY_FEES_SEPARATELY); ;; bounce=1 по умолчанию

;; Отправка без bounce (для кошельков пользователей, чтобы не терять газ)
builder msg = begin_cell()
    .store_uint(0x10, 6) ;; flags: no-bounce
    ...
```

### Резервирование газа для ответных сообщений

```func
;; Паттерн: резервируем минимум, отправляем остаток обратно
() handle_with_response(int msg_value, slice sender, ...) impure {
    int MIN_RESERVE = 50000000; ;; 0.05 TON для storage
    raw_reserve(MIN_RESERVE, 0);

    ;; ... выполняем операцию ...

    ;; Отправляем сдачу отправителю
    var msg = begin_cell()
        .store_uint(0x10, 6)
        .store_slice(sender)
        .store_coins(0) ;; 0 = весь остаток после reserve
        ...
    send_raw_message(msg.end_cell(), SEND_MODE_CARRY_ALL_BALANCE);
}
```

### Обработка bounced-сообщений

```func
;; Стандартный шаблон обработки bounce
() handle_bounce(int orig_op, slice body) impure {
    if (orig_op == op::transfer_jettons) {
        ;; Откатываем списание — токены не ушли
        int amount = body~load_coins();
        slice recipient = body~load_msg_addr();
        restore_balance(recipient, amount);
    }
    if (orig_op == op::deploy_child) {
        ;; Деплой не удался — освобождаем слот
        clear_pending_deployment();
    }
}
```

### Защита от Storage Drain через raw_reserve

```func
;; Используйте режимы raw_reserve:
;; 0 = резервировать ровно X nanoton
;; 1 = резервировать не менее X nanoton
;; 2 = резервировать весь баланс минус X

raw_reserve(MIN_BALANCE, 0); ;; гарантируем минимальный баланс
```

---

## Чеклист аудита смарт-контракта TON

Используйте этот список перед деплоем в мейннет:

### Контроль доступа
- [ ] Все административные функции проверяют `sender_address`
- [ ] Владелец/администратор корректно инициализируется при деплое
- [ ] Механизм передачи прав владения (ownership transfer) реализован безопасно
- [ ] Нет функций, доступных без авторизации, которые изменяют критическое состояние

### Обработка сообщений
- [ ] Флаг bounce проверяется в начале `recv_internal`
- [ ] Bounced-сообщения обрабатываются (откат состояния, если необходимо)
- [ ] Внешние сообщения (recv_external) защищены от replay-атак
- [ ] Тип сообщения (op-код) валидируется перед выполнением

### Газ и TON
- [ ] Резервирование газа (`raw_reserve`) перед отправкой ответов
- [ ] Минимальный баланс для хранения учтён
- [ ] Входящий `msg_value` достаточен для выполнения операции
- [ ] Неиспользованный газ возвращается отправителю

### Целочисленная арифметика
- [ ] Нет переполнений при сложении/умножении
- [ ] Нет деления на ноль (проверки делителя)
- [ ] Корректная работа с нулевыми суммами (zero-amount edge cases)
- [ ] Приведение типов не теряет данные

### Сериализация данных
- [ ] Размер записываемых данных не превышает 1023 бита на ячейку
- [ ] Количество ссылок в ячейке не превышает 4
- [ ] Парсинг данных защищён от некорректного ввода
- [ ] Словари (dict) обрабатывают случаи "ключ не найден"

### Стандарты TEP
- [ ] Для Jetton (TEP-74): реализованы `get_wallet_data`, `get_jetton_data`, правильные op-коды
- [ ] Для NFT (TEP-62): реализованы `get_nft_data`, `get_collection_data`, правильный формат metadata
- [ ] Для SBT (TEP-85): transfer заблокирован, проверена non-transferability
- [ ] Ответные сообщения отправляются с правильными op-кодами (excesses, transfer_notification)

### Плата за хранение
- [ ] Контракт не хранит неограниченно растущие данные
- [ ] Предусмотрен механизм очистки устаревших данных (если применимо)
- [ ] Минимальный баланс для оплаты аренды задокументирован

---

## Тестирование безопасности

### Blueprint Sandbox для edge case тестирования

Blueprint предоставляет `Blockchain` sandbox — локальную эмуляцию блокчейна TON для тестирования.

```typescript
import { Blockchain, SandboxContract } from '@ton/sandbox';
import { MyContract } from '../wrappers/MyContract';

describe('Security tests', () => {
    let blockchain: Blockchain;
    let contract: SandboxContract<MyContract>;

    beforeEach(async () => {
        blockchain = await Blockchain.create();
        const deployer = await blockchain.treasury('deployer');
        contract = blockchain.openContract(
            await MyContract.fromInit(deployer.address)
        );
        await contract.send(deployer.getSender(), { value: toNano('1') }, 'Deploy');
    });

    test('should reject unauthorized admin call', async () => {
        const attacker = await blockchain.treasury('attacker');
        const result = await contract.send(
            attacker.getSender(),
            { value: toNano('0.1') },
            { $$type: 'ChangeOwner', newOwner: attacker.address }
        );
        expect(result.transactions).toHaveTransaction({
            exitCode: /* ERROR_NOT_OWNER */ 403,
        });
    });

    test('should handle bounce correctly', async () => {
        // Тестируем сценарий с bounced-сообщением
        const result = await contract.send(
            deployer.getSender(),
            { value: toNano('0.5') },
            { $$type: 'TransferToInvalid', amount: toNano('0.1') }
        );
        // Проверяем, что состояние откатилось
        const balance = await contract.getBalance();
        expect(balance).toBeGreaterThan(toNano('0.4')); // деньги вернулись
    });

    test('should reject zero amount', async () => {
        const result = await contract.send(
            user.getSender(),
            { value: toNano('0.1') },
            { $$type: 'Transfer', amount: 0n }
        );
        expect(result.transactions).toHaveTransaction({ exitCode: /* ERROR_ZERO_AMOUNT */ 400 });
    });
});
```

### Стратегии фаззинга

1. **Случайные op-коды** — отправляйте неизвестные op-коды, контракт должен игнорировать их без краша
2. **Граничные значения** — тестируйте `amount = 0`, `amount = MAX_INT`, `amount = -1`
3. **Некорректные адреса** — нулевые адреса, адреса неправильной длины
4. **Переполнение storage** — попытки записать данные за пределы ячейки
5. **Повторные сообщения** — отправка одного сообщения дважды

```typescript
// Фаззинг op-кодов
for (let op = 0; op < 100; op++) {
    const result = await contract.send(attacker.getSender(), { value: toNano('0.1') },
        beginCell().storeUint(op, 32).endCell()
    );
    // Контракт не должен оставить деньги у себя незапланированно
}
```

### Формальная верификация (обзор)

Для критических контрактов (DeFi, bridges) рассматривайте формальную верификацию:
- **TVM Symbolic Execution** — анализ всех путей выполнения
- **Invariant checking** — автоматическая проверка инвариантов (баланс ≥ 0, totalSupply = сумма балансов)
- Инструменты: исследовательские проекты на базе Z3/SMT-solvers, пока не зрелые для TON

---

## Инструменты безопасности

### @tesserae/ton-dev-skills

MCP-сервер с функциями статического анализа безопасности TON-контрактов:

```json
{
    "tool": "security_scan",
    "params": {
        "contractPath": "./contracts/MyJetton.tact",
        "checks": ["access_control", "reentrancy", "gas_handling", "tep_compliance"]
    }
}
```

Функции:
- Поиск незащищённых administrative endpoints
- Проверка TEP-стандартов (TEP-62, TEP-74, TEP-85)
- Анализ газовых паттернов
- Скаффолдинг безопасных шаблонов

### Паттерны ручного аудита

**Чеклист за 30 минут:**
1. Найти все места, где читается `sender_address` — проверяется ли он?
2. Найти все `send_raw_message` — есть ли `raw_reserve` перед ними?
3. Найти все места изменения state — возможна ли реентрантность?
4. Найти все `store_*` операции — возможно ли переполнение ячейки?
5. Прочитать `recv_external` — есть ли seqno и expire?

### Статический анализ

- **Tact compiler warnings** — компилятор Tact выдаёт предупреждения о потенциальных проблемах
- **Blueprint lint** — встроенные проверки при `npx blueprint build`
- **Code review** — ревью кода с фокусом на список уязвимостей выше

---

## Проверка соответствия стандартам TEP

### TEP-74: Jetton Standard

Обязательные get-методы:
```func
(int, int, slice, cell, cell) get_jetton_data() method_id;
(int, slice, slice, cell) get_wallet_data() method_id;
```

Обязательные op-коды:
- `0xf8a7ea5` — `transfer` (Jetton Wallet)
- `0x178d4519` — `internal_transfer`
- `0x7362d09c` — `transfer_notification`
- `0xd53276db` — `excesses`
- `0x595f07bc` — `burn`

### TEP-62: NFT Standard

Обязательные интерфейсы:
```func
(int, int, slice, slice, cell) get_nft_data() method_id;
(int, cell, slice) get_collection_data() method_id;
(slice) get_nft_address_by_index(int index) method_id;
```

Формат метаданных — offchain JSON или onchain cell. Обязательные поля: `name`, `image`.

### TEP-85: SBT (Soul Bound Token)

Расширение TEP-62. Ключевое отличие — transfer **запрещён**:
```func
() transfer(...) impure {
    throw(ERROR_TRANSFER_DISABLED); ;; SBT не может быть передан
}
```

---

## Безопасность после деплоя

### Верификация контракта на обозревателях

Верифицируйте исходный код на [tonscan.org](https://tonscan.org) и [tonviewer.com](https://tonviewer.com):
1. Загрузите исходники и конфигурацию компилятора
2. Обозреватель компилирует и сравнивает хэш байткода
3. Пользователи могут убедиться, что исходник соответствует задеплоенному коду

### Мониторинг необычной активности

- Настройте алерты через TON API на крупные транзакции
- Мониторьте изменения баланса контракта
- Следите за частотой вызовов административных функций
- Используйте [tonapi.io](https://tonapi.io) webhooks для real-time уведомлений

### Реагирование на найденную уязвимость

**Если у вас есть механизм upgrade (admin key):**
1. Немедленно приостановите функции депозита/вывода
2. Задеплойте исправленную версию через upgrade
3. Уведомите пользователей через официальные каналы
4. Опубликуйте post-mortem

**Если контракт иммутабельный:**
1. Публично раскройте уязвимость (ответственное раскрытие)
2. Дайте пользователям инструкции по выводу средств
3. При необходимости задеплойте новый контракт и проведите миграцию

**Whitelist-based pause (рекомендуемый паттерн):**
```tact
message Pause {}
message Resume {}

contract SafeContract {
    paused: Bool = false;
    admin: Address;

    receive(msg: Pause) {
        require(sender() == self.admin, "Not admin");
        self.paused = true;
    }

    receive(msg: Transfer) {
        require(!self.paused, "Contract is paused");
        // ... логика transfer
    }
}
```

---

## Ресурсы и дальнейшее изучение

- [TON Smart Contract Guidelines](https://docs.ton.org/develop/smart-contracts/guidelines)
- [FunC Security Best Practices](https://docs.ton.org/develop/smart-contracts/security/secure-programming)
- [Tact Language Reference](https://docs.tact-lang.org)
- [Blueprint Testing Framework](https://github.com/ton-org/blueprint)
- [TON Audit Reports (публичные)](https://github.com/ton-blockchain/ton/tree/master/crypto)
- Telegram: @tondev, @tact_lang — сообщества разработчиков TON
