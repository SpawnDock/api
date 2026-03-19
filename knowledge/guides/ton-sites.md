# TON Sites: Децентрализованный хостинг на TON

## Что такое TON Sites

**TON Sites** — веб-сайты, размещённые в сети TON и доступные через специальный транспортный уровень (ADNL/RLDP). В отличие от обычных сайтов, которые хостятся на серверах с IP-адресами, TON Sites адресуются **ADNL-адресами** и полностью независимы от традиционной инфраструктуры DNS и хостинга.

Пользователь обращается к TON Site примерно так же, как к обычному сайту, но в адресной строке используется `.ton`-домен или ADNL-адрес, а весь трафик проходит через TON Proxy/RLDP.

### Ключевые свойства

- **Цензуроустойчивость**: невозможно заблокировать по IP или домену через ICANN
- **Адресация по ADNL**: сайт идентифицируется криптографическим адресом, а не IP
- **Работа через TON DNS**: `.ton`-домены указывают на ADNL-адрес сайта через DNS-запись категории `site`
- **Не требует выделенного сервера**: ноды сети TON ретранслируют трафик
- **Статический и динамический контент**: RLDP-прокси транслирует HTTP-запросы

---

## Как работают TON Sites

### Стек протоколов

```
Пользователь (браузер)
    ↓
TON Proxy (локальный или публичный)
    ↓ ADNL (Abstract Datagram Network Layer)
    ↓ RLDP (Reliable Large Datagram Protocol)
Сервер TON Site
    ↓
rldp-http-proxy / tonutils-proxy
    ↓ HTTP/1.1
Веб-приложение (Nginx, статика, и т.д.)
```

### ADNL — транспортный уровень

**ADNL** (Abstract Datagram Network Layer) — базовый уровень сети TON. Работает поверх UDP:

- Каждый узел идентифицируется **256-битным ADNL-адресом** (открытый ключ ed25519)
- Пакеты шифруются и подписываются
- Узлы находят друг друга через DHT (Distributed Hash Table)

### RLDP — протокол для больших данных

**RLDP** (Reliable Large Datagram Protocol) — протокол надёжной передачи поверх ADNL:

- Реализует надёжную доставку крупных блоков данных (как TCP, но поверх UDP/ADNL)
- Использует **fountain codes** (RaptorQ) для восстановления данных
- Именно RLDP используется для передачи HTTP-трафика TON Sites

### HTTP через RLDP

Прокси (`rldp-http-proxy` или `tonutils-proxy`) делает трансляцию:

```
GET http://foundation.ton/
  → ADNL-адрес foundation.ton (через TON DNS)
  → RLDP-запрос к ноде
  → HTTP GET / к локальному веб-серверу
  ← HTTP ответ
  ← RLDP-ответ
  ← Браузеру
```

---

## Архитектура TON Sites

### Компоненты

```
┌─────────────────────────────────────────────┐
│  Пользователь (браузер + локальный прокси)  │
│  или публичный шлюз (ton.run, etc.)         │
└──────────────┬──────────────────────────────┘
               │ ADNL/RLDP
┌──────────────▼──────────────────────────────┐
│  Сервер TON Site                            │
│  ┌─────────────────┐   ┌──────────────────┐ │
│  │ rldp-http-proxy │   │  tonutils-proxy  │ │
│  │ (C++, официальный)  │  (Go, сторонний) │ │
│  └────────┬────────┘   └────────┬─────────┘ │
│           │                     │           │
│  ┌────────▼─────────────────────▼─────────┐ │
│  │  Веб-сервер (Nginx / Apache / Node.js) │ │
│  └────────────────────────────────────────┘ │
└─────────────────────────────────────────────┘
```

### TON DNS: связь домена с сайтом

Домен `.ton` содержит DNS-запись категории `site`, которая хранит ADNL-адрес:

```
foundation.ton
  └── DNS запись: site → ADNL:ABC123...XYZ
```

Когда пользователь открывает `http://foundation.ton`, прокси:
1. Резолвит `foundation.ton` через TON DNS
2. Находит ADNL-адрес в записи `site`
3. Устанавливает RLDP-соединение с этим ADNL-адресом
4. Передаёт HTTP-запрос

---

## Настройка TON Site

### Шаг 1: Генерация ADNL-ключа

Для хостинга TON Site нужна пара ключей ed25519. ADNL-адрес = хэш открытого ключа.

С помощью официального инструмента:

```bash
# Скачиваем generate-random-id из ton-blockchain/ton
./generate-random-id -m adnlid

# Вывод:
# Private key: <hex>
# ADNL address: <hex>
# ADNL address (base64url): <base64url>
```

С помощью tonutils-proxy (Go):

```bash
go install github.com/xssnick/tonutils-proxy@latest

# Создание ключа автоматически при первом запуске
tonutils-proxy
```

### Шаг 2: Конфигурация rldp-http-proxy (официальный)

Конфигурационный файл `config.json`:

```json
{
  "storage": {
    "root_path": "/var/ton-storage",
    "max_files_open": 1000
  },
  "adnl": {
    "listen_port": 3278,
    "keyring": {
      "keys": [
        {
          "id": "<ADNL_KEY_ID_HEX>",
          "private": "<PRIVATE_KEY_HEX>"
        }
      ]
    }
  },
  "http": {
    "local_address": "127.0.0.1:8080"
  }
}
```

Запуск:

```bash
rldp-http-proxy \
  --adnl-port 3278 \
  --address 0.0.0.0:3278 \
  --backend 127.0.0.1:8080 \
  --key /path/to/adnl.key
```

### Шаг 3: Настройка tonutils-proxy (Go, проще)

```bash
# Установка
go install github.com/xssnick/tonutils-proxy@latest

# Запуск в режиме сервера TON Site
tonutils-proxy \
  --mode server \
  --backend http://localhost:80 \
  --adnl-port 3278

# Утилита автоматически:
# 1. Сгенерирует ADNL ключ (сохранит в ./proxy.keys)
# 2. Подключится к TON сети
# 3. Начнёт принимать RLDP-соединения
# 4. Транслировать HTTP-запросы на localhost:80
```

Вывод при запуске:

```
Your ADNL address: a4b5c6...f0e1d2 (base64url)
Listening on ADNL port: 3278
Proxying HTTP to: http://localhost:80
TON Site ready!
```

### Шаг 4: Привязка TON DNS домена

После получения ADNL-адреса, его нужно прописать в TON DNS:

```typescript
import { TonClient, Address, beginCell } from "@ton/ton";

// ADNL-адрес сайта (32 байта, из generate-random-id или tonutils-proxy)
const ADNL_ADDRESS_HEX = "a4b5c6...f0e1d2";  // 64 hex chars = 32 bytes

// DNS-запись категории "site"
// Формат: sha256("site") -> ADNL-адрес
async function setTonSiteDnsRecord(
  domainNftAddress: string,
  adnlAddressHex: string
) {
  // DNS site record cell:
  // bits: prefix 0x01 (2 bits: addr type), then ADNL address (256 bits)
  const siteRecord = beginCell()
    .storeUint(0xad01, 16) // DNS_ADNL_ADDRESS_MAGIC
    .storeBuffer(Buffer.from(adnlAddressHex, "hex"))
    .storeUint(0, 8) // flags
    .endCell();

  // Отправляем транзакцию через кошелёк для обновления DNS
  // (используем TON Connect в TMA или wallet SDK)
  console.log("Site record:", siteRecord.toBoc().toString("base64"));
}
```

Практически проще использовать [dns.ton.org](https://dns.ton.org) или Tonkeeper/MyTonWallet для настройки DNS-записей через UI.

### Шаг 5: Деплой контента

TON Site обслуживает обычный HTTP-сервер (Nginx, Apache, Node.js). Разница только в том, что к нему подключается RLDP-прокси, а не клиент напрямую.

Пример Nginx конфигурации для TON Site:

```nginx
server {
    listen 127.0.0.1:8080;
    server_name localhost;

    root /var/www/ton-site;
    index index.html;

    # Для SPA (React, Vue)
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Статические ресурсы
    location ~* \.(js|css|png|jpg|gif|ico|svg|woff2)$ {
        expires 7d;
        add_header Cache-Control "public, immutable";
    }
}
```

---

## Инструменты

### tonutils-proxy (Go)

Наиболее удобный инструмент для хостинга и доступа к TON Sites:

- **Репозиторий:** https://github.com/xssnick/tonutils-proxy
- **Режимы:**
  - `--mode server` — хостинг TON Site
  - `--mode proxy` — локальный прокси для доступа к TON Sites
- Кросс-платформенный (Linux, macOS, Windows)
- Поддержка TLS и обычного HTTP на стороне бэкенда

```bash
# Для хостинга сайта
tonutils-proxy --mode server --backend http://localhost:80 --adnl-port 3278

# Для доступа к .ton сайтам (как прокси)
tonutils-proxy --mode proxy --proxy-port 8080
# Затем настройте браузер использовать HTTP proxy: localhost:8080
```

### rldp-http-proxy (C++, официальный)

Официальный прокси из репозитория ton-blockchain/ton:

- **Репозиторий:** https://github.com/ton-blockchain/ton
- Компилируется вместе с нодой TON
- Два режима: входящий (для хостинга) и исходящий (для доступа)
- Более сложная настройка, чем tonutils-proxy

### Публичные шлюзы

Для пользователей без настройки прокси доступны публичные шлюзы:

| Шлюз | URL шаблон | Примечания |
|------|-----------|------------|
| ton.run | `http://<domain>.ton.run` | Публичный |
| tonsites.io | `https://tonsites.io/<domain>` | Публичный |

Шлюзы централизованы и теряют преимущество децентрализации, но удобны для обычных пользователей.

---

## Доступ к TON Sites

### Через локальный прокси

1. Установить tonutils-proxy или rldp-http-proxy в режиме прокси
2. Настроить браузер на использование HTTP прокси `127.0.0.1:8080`
3. Открывать `http://foundation.ton` как обычные сайты

### Через публичный шлюз

Просто добавить `.run` или аналогичный суффикс:

```
http://foundation.ton.run
```

### Через TON Browser Extension

Расширения (например, от Tonkeeper) автоматически перехватывают `.ton`-домены и проксируют через TON Proxy.

### Из TMA (Telegram Mini App)

В TMA открытие TON Sites реализуется через `WebApp.openLink()`:

```typescript
import { useHapticFeedback } from "@tma.js/sdk-react";

function TonSiteLink({ domain }: { domain: string }) {
  const openTonSite = () => {
    // Открываем через публичный шлюз ton.run
    const gatewayUrl = `https://${domain}.run`;

    // Telegram WebApp API
    if (window.Telegram?.WebApp) {
      window.Telegram.WebApp.openLink(gatewayUrl);
    } else {
      window.open(gatewayUrl, "_blank");
    }
  };

  return (
    <button onClick={openTonSite} className="ton-site-link">
      Открыть {domain}
    </button>
  );
}

// Прямая ссылка на TON Site из описания бота
// В Telegram клиентах с поддержкой TON Proxy (Telegram X, и др.)
// ссылки http://something.ton открываются нативно
```

---

## Ограничения и особенности

### Производительность

- **Задержка**: RLDP поверх UDP/ADNL добавляет латентность по сравнению с HTTPS. Реальные задержки — 200–1000 мс на первый запрос
- **Пропускная способность**: Меньше, чем у CDN, но достаточно для статических сайтов
- **Нет HTTP/2 или HTTP/3**: RLDP эмулирует HTTP/1.1

### Серверная логика

- RLDP-прокси транслирует обычные HTTP-запросы — серверная логика (PHP, Node.js, Python) **работает**
- Динамические сайты возможны, но нужно учитывать задержки
- Рекомендуется кешировать статику на стороне сервера

### Доступность

- Сайт доступен только пока нода запущена (нет встроенного резервирования)
- Для высокой доступности нужно несколько нод с одним ADNL-ключом (или балансировщик)

### Размер контента

- RLDP эффективен для файлов до нескольких МБ
- Для крупных файлов лучше использовать TON Storage

---

## Варианты использования

### Децентрализованный фронтенд dApp

Самый популярный сценарий. Фронтенд DeFi/NFT-приложения на `.ton`-домене:

```
app.myproject.ton
  → ADNL-адрес сайта
  → rldp-http-proxy → Nginx
  → React/Next.js приложение
```

Смарт-контракты при этом в блокчейне, а фронтенд — в TON Site. Ни домен, ни сайт нельзя заблокировать традиционными методами.

### Цензуроустойчивые публикации

Медиа, блоги, новостные ресурсы, которые должны быть доступны без цензуры.

### Зеркала проектов

Дублирование HTTPS-сайтов в TON для обеспечения отказоустойчивости.

---

## Интеграция с другими компонентами TON

### TON Storage + TON Sites

Статические ресурсы (изображения, JS-бандлы) можно хранить в TON Storage и отдавать через TON Site:

```
TON Site (динамика, HTML)
  ↓ ссылки на ресурсы
TON Storage (статика по BagID)
```

### TON DNS субдомены

```
myproject.ton
├── app.myproject.ton    → TON Site (фронтенд)
├── api.myproject.ton    → ADNL-адрес API-прокси
└── wallet.myproject.ton → адрес для пожертвований
```

---

## Пример: Полный деплой TON Site

```bash
# 1. Устанавливаем tonutils-proxy
go install github.com/xssnick/tonutils-proxy@latest

# 2. Собираем фронтенд
cd my-dapp && npm run build
# → dist/

# 3. Настраиваем Nginx
sudo nano /etc/nginx/sites-available/ton-site
# listen 127.0.0.1:8080; root /path/to/dist; ...

sudo nginx -s reload

# 4. Запускаем TON Site сервер
tonutils-proxy \
  --mode server \
  --backend http://127.0.0.1:8080 \
  --adnl-port 3278 \
  --keys-path /etc/ton-site/proxy.keys

# При первом запуске выведет ADNL-адрес:
# ADNL: 7f3a9b2e... (hex)

# 5. Прописываем ADNL-адрес в DNS-запись .ton домена
# Через dns.ton.org или Tonkeeper UI

# 6. Проверяем (через шлюз)
curl https://myproject.ton.run/
```

---

## Ссылки

- **TON Site документация:** https://docs.ton.org/participate/web3/sites-and-proxy
- **tonutils-proxy (Go):** https://github.com/xssnick/tonutils-proxy
- **rldp-http-proxy (C++):** https://github.com/ton-blockchain/ton/tree/master/rldp-http-proxy
- **TON DNS:** https://dns.ton.org
- **Публичный шлюз:** https://ton.run
- **ADNL протокол:** https://docs.ton.org/learn/networking/adnl-udp
- **RLDP протокол:** https://docs.ton.org/learn/networking/rldp
