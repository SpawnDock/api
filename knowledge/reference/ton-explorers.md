# TON Blockchain Explorers — Справочник

Обозреватели блокчейна TON (block explorers) позволяют просматривать транзакции, аккаунты, смарт-контракты, NFT и жетоны. Каждый обозреватель имеет свои сильные стороны.

---

## Tonviewer — основной обозреватель

**URL:** https://tonviewer.com
**Testnet:** https://testnet.tonviewer.com

Tonviewer — наиболее современный и функциональный обозреватель TON. Разработан командой TON Foundation. Рекомендуется как основной инструмент для разработчиков.

### Возможности

**Информация об аккаунте:**
- Баланс TON и история его изменений
- Список входящих и исходящих транзакций
- Код и состояние смарт-контракта
- Верифицированный исходный код контракта (если загружен)
- Список установленных плагинов (для v4r2, v5r1)

**Транзакции:**
- Детальный просмотр каждой транзакции
- Дерево сообщений (message trace) — все внутренние сообщения
- Газ: потреблено, лимит, комиссия
- Exit code контракта
- Decoded payload (декодирование тела сообщения)

**Жетоны и NFT:**
- Просмотр жетонов (jettons) с балансами холдеров
- NFT коллекции и отдельные items
- История передачи токенов
- Метаданные из on-chain и off-chain источников

**Верификация контрактов:**
- Загрузка исходного кода FunC/Tolk
- Привязка к ABI (если опубликован)
- Метки (labels) для известных контрактов

### Примеры URL

```
# Аккаунт
https://tonviewer.com/EQD...address

# Транзакция
https://tonviewer.com/transaction/abc123...hash

# Жетон
https://tonviewer.com/EQD...jetton_master

# NFT коллекция
https://tonviewer.com/EQD...collection_address

# Testnet аккаунт
https://testnet.tonviewer.com/kQD...testnet_address
```

---

## TON Scan — альтернативный обозреватель

**URL:** https://tonscan.org
**Testnet:** https://testnet.tonscan.org

TON Scan — зрелый обозреватель с расширенными инструментами для разработчиков. Хорош для работы с сырыми данными блокчейна.

### Отличия от Tonviewer

- Более детальный вид сырых ячеек (cells) и BOC
- Инструмент декодирования BOC прямо в интерфейсе
- Просмотр блоков и шардов мастерчейна
- Исторические данные о валидаторах
- Статистика сети (TPS, блоки, комиссии)

### Уникальные инструменты

**BOC Decoder:**
Вставьте base64 BOC, получите структуру cells в виде дерева с типами и значениями.

**Address Converter:**
Конвертер между форматами адресов прямо на странице аккаунта.

**Блокчейн инспектор:**
Просмотр сырой структуры блоков, шардов, мастерчейна.

---

## TON API Explorer — инструмент для разработчиков

**URL:** https://tonapi.io
**API документация:** https://docs.tonconsole.com/tonapi

TONAPI — это одновременно REST API и его визуальный обозреватель. Идеален для разработчиков, которым нужно быстро протестировать API-запросы.

### Swagger UI

По адресу https://tonapi.io/v2 доступен интерактивный Swagger UI, где можно:
- Выполнять любые API-запросы прямо в браузере
- Просматривать схемы запросов и ответов
- Тестировать без написания кода

### Ключевые API-эндпоинты

```
# Информация об аккаунте
GET /v2/accounts/{account_id}

# Транзакции аккаунта
GET /v2/accounts/{account_id}/transactions

# Jettons аккаунта
GET /v2/accounts/{account_id}/jettons

# NFT аккаунта
GET /v2/accounts/{account_id}/nfts

# Trace транзакции
GET /v2/traces/{trace_id}

# Декодирование события
GET /v2/events/{event_id}

# Информация о жетоне
GET /v2/jettons/{account_id}

# Holders жетона
GET /v2/jettons/{account_id}/holders

# NFT item
GET /v2/nfts/{account_id}

# Emulate транзакции (без отправки)
POST /v2/wallet/emulate
```

### Получение API ключа

1. Перейти на https://tonconsole.com
2. Зарегистрироваться
3. Создать проект
4. Получить API ключ
5. Передавать в заголовке: `Authorization: Bearer YOUR_KEY`

Без ключа API работает с ограничением по rate limit (~1 запрос/сек).

---

## TON Whales Explorer

**URL:** https://tonwhales.com/explorer

Обозреватель от команды TON Whales (создателей Tonkeeper и ряда DeFi-протоколов).

### Особенности

- Удобный просмотр подписочных контрактов (плагины v4r2)
- Информация о стейкинг-пулах TON Whales
- Исторические данные по пулам ликвидности
- Продвинутый просмотр трейсов транзакций

---

## Тестнет обозреватели

При разработке важно использовать тестнет-версии обозревателей, так как адреса и транзакции mainnet и testnet полностью разделены.

| Обозреватель | Testnet URL |
|-------------|-------------|
| Tonviewer | https://testnet.tonviewer.com |
| TON Scan | https://testnet.tonscan.org |
| TONAPI | https://testnet.tonapi.io |

### Получение тестовых TON

- Официальный фаусет: https://t.me/testgiver_ton_bot
- Отправьте боту testnet адрес, получите тестовые TON

---

## Полезные инструменты обозревателей

### Конвертер адресов

Адреса TON существуют в нескольких форматах (см. `knowledge/guides/ton-wallet-versions.md`). Обозреватели предоставляют онлайн-конвертеры:

- **Tonviewer:** кнопка переключения формата на странице аккаунта
- **TON Scan:** инструмент на https://tonscan.org/address-converter
- **TON API:** эндпоинт `GET /v2/address/{account_id}/parse`

Форматы адресов:
```
Raw:              0:abcdef1234...
Bounceable:       EQAb...        (для контрактов)
Non-bounceable:   UQAb...        (для кошельков)
Testnet bounce:   kfAb...
Testnet non-b:    kQAb...
```

### BOC декодер

BOC (Bag of Cells) — бинарный формат данных TON. Используется для сообщений, транзакций, состояния контрактов.

**Онлайн-инструменты:**
- TON Scan: https://tonscan.org/tools/boc-decoder
- Tonviewer: вкладка "Raw" на странице транзакции

**Что можно декодировать:**
- Тело (body) входящего/исходящего сообщения
- Данные инициализации контракта (StateInit)
- Состояние хранилища контракта
- Блоки и шарды

### Message Trace Viewer

Один из главных инструментов отладки в TON — просмотр дерева сообщений (message trace). Транзакция в TON может порождать каскад внутренних сообщений.

**Tonviewer:**
1. Откройте транзакцию
2. Вкладка "Message trace" — дерево всех порождённых сообщений
3. Для каждого сообщения: адрес, тип, газ, exit code, тело

**TONAPI:**
```
GET https://tonapi.io/v2/traces/{trace_id}
```
Возвращает полное дерево в виде JSON с каждым шагом исполнения.

**Как читать trace:**
- `exit_code: 0` — успешное выполнение
- `exit_code: -1` — транзакция отклонена bounce-ом
- `exit_code: 65535` — контракт не задеплоен
- Стрелки показывают направление потока TON и сообщений

### Просмотр кода контракта

**Tonviewer:**
1. Откройте страницу контракта
2. Вкладка "Contract" → "Code"
3. Если верифицирован: показывается исходный код FunC/Tolk
4. Если нет: показывается дизассемблированный TVM bytecode

**Верификация контракта:**
1. Зайдите на https://verifier.ton.org
2. Вставьте адрес контракта
3. Загрузите исходный код FunC
4. Укажите версию компилятора и флаги
5. После верификации источник отображается во всех обозревателях

---

## Верификация смарт-контрактов

### Зачем верифицировать

- Пользователи могут видеть исходный код контракта, которому доверяют средства
- dApp-ы получают доверие аудитории
- Проще отлаживать взаимодействие с контрактом
- Автоматическое декодирование сообщений в обозревателях

### Как верифицировать через TON Verifier

```bash
# Установка CLI верификатора
npm install -g @ton-community/contract-verifier-cli

# Верификация контракта
ton-verify \
  --address EQD...your_contract \
  --network mainnet \
  --sources ./contracts \
  --compiler-version v2024.04
```

Или через веб-интерфейс: https://verifier.ton.org

### Что проверяет верификатор

1. Компилирует предоставленный исходный код с указанными параметрами
2. Сравнивает хеш скомпилированного кода с кодом в блокчейне
3. При совпадении — публикует исходник в TON Storage (децентрализованное хранилище)
4. Обозреватели автоматически подхватывают верифицированный код

---

## Чтение трейсов транзакций

Трейс — полное дерево выполнения транзакции со всеми порождёнными сообщениями.

### Пример структуры трейса

```
[TX] Входящее сообщение от пользователя → DEX контракт
 ├─ [MSG] DEX → Router: swap request
 │   ├─ [MSG] Router → Pool: execute swap
 │   │   ├─ [MSG] Pool → Jetton Wallet: transfer out
 │   │   │   └─ [MSG] Jetton Wallet → User: transfer notification
 │   │   └─ [MSG] Pool → TON reserve: update
 │   └─ [MSG] Router → User: excess gas return
 └─ [MSG] DEX → Fee collector: protocol fee
```

### Типы сообщений в трейсе

| Тип | Описание |
|----|---------|
| `internal` | Сообщение между контрактами внутри TON |
| `external_in` | Входящее от пользователя (через TonConnect) |
| `external_out` | Лог-сообщение (emit event) |
| `bounce` | Возврат при ошибке на bounceable адрес |

### Как использовать трейсы для отладки

1. **Найдите транзакцию** по хешу или через историю аккаунта
2. **Откройте message trace** — выберите вкладку в Tonviewer
3. **Найдите узел с ненулевым exit_code** — там произошла ошибка
4. **Прочитайте exit_code** контракта — найдите его в исходнике (throw_if, throw_unless)
5. **Проверьте тело сообщения** — правильно ли отформатирован payload

---

## Доступ к данным через API обозревателей

### TONAPI (рекомендован для разработчиков)

```typescript
// Получение информации об аккаунте
const response = await fetch(
  `https://tonapi.io/v2/accounts/${address}`,
  {
    headers: {
      'Authorization': `Bearer ${process.env.TONAPI_KEY}`,
    },
  }
);
const account = await response.json();
/*
{
  address: "0:abc...",
  balance: 1234567890,
  status: "active",
  name: "Wallet",
  ...
}
*/

// Получение транзакций
const txResponse = await fetch(
  `https://tonapi.io/v2/accounts/${address}/transactions?limit=20`,
  { headers: { Authorization: `Bearer ${key}` } }
);
const { transactions } = await txResponse.json();

// Получение jettons кошелька
const jettonsResponse = await fetch(
  `https://tonapi.io/v2/accounts/${address}/jettons`,
  { headers: { Authorization: `Bearer ${key}` } }
);
const { balances } = await jettonsResponse.json();
```

### TON Center API

```typescript
// Получение баланса через TonCenter
const response = await fetch(
  `https://toncenter.com/api/v2/getAddressInformation?address=${address}`,
  {
    headers: { 'X-API-Key': process.env.TONCENTER_KEY ?? '' },
  }
);
const data = await response.json();
console.log(data.result.balance); // баланс в нанотонах
```

### Webhook через TONAPI

Для real-time уведомлений о транзакциях:

```typescript
// Подписка на события через WebSocket
const ws = new WebSocket(
  `wss://tonapi.io/v2/websocket`
);

ws.onopen = () => {
  ws.send(JSON.stringify({
    id: 1,
    method: 'subscribe_account',
    params: [address],
  }));
};

ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.method === 'account_transaction') {
    console.log('Новая транзакция:', data.params);
  }
};
```

---

## Быстрая шпаргалка

| Задача | Инструмент |
|--------|-----------|
| Посмотреть баланс и транзакции | Tonviewer |
| Отладить сложную транзакцию (trace) | Tonviewer → Message Trace |
| Декодировать BOC | TON Scan BOC Decoder |
| Конвертировать адрес | TON Scan Address Converter |
| Тестировать API | tonapi.io/v2 (Swagger UI) |
| Верифицировать контракт | verifier.ton.org |
| Получить тестовые TON | t.me/testgiver_ton_bot |
| Real-time мониторинг | TONAPI WebSocket / Webhooks |
| Просмотр кода контракта | Tonviewer → Contract → Code |
| Статистика сети | TON Scan главная страница |
