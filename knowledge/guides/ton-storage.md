# TON Storage: Децентрализованное файловое хранилище

## Что такое TON Storage

**TON Storage** — децентрализованная система хранения файлов, встроенная в экосистему TON. Работает по принципу, похожему на BitTorrent: файлы разбиваются на части, распределяются по узлам сети (провайдерам хранения), а доступ к ним осуществляется через криптографически верифицируемые идентификаторы.

В отличие от IPFS (который использует свою P2P-сеть), TON Storage работает поверх нативной overlay-сети TON (ADNL) и интегрирован с блокчейном TON для управления контрактами хранения и оплаты.

### Ключевые свойства

- **Децентрализованность**: файлы хранятся на множестве узлов-провайдеров
- **Контентная адресация**: каждый набор файлов (Bag) идентифицируется BagID — хэшем Merkle-дерева
- **Встроенные смарт-контракты**: управление сделками хранения и оплатой на уровне блокчейна
- **Верификация целостности**: любой фрагмент данных можно проверить через Merkle proof
- **Интеграция с TON DNS**: можно привязать BagID к `storage`-записи TON DNS

---

## Архитектура

### Bag of Cells и Merkle-деревья

TON Storage использует нативную структуру данных TON — **Bag of Cells**:

```
Bag (набор файлов)
├── Merkle root (BagID = хэш корня)
├── Файл 1
│   ├── Чанк 1 (128 КБ)
│   ├── Чанк 2 (128 КБ)
│   └── ...
├── Файл 2
│   └── ...
└── Метаданные (имена файлов, размеры)
```

**BagID** — это SHA256-хэш корневой ячейки Merkle-дерева. Зная BagID, можно:
1. Запросить файлы у любого провайдера
2. Верифицировать каждый полученный чанк через Merkle proof
3. Убедиться, что данные не были подменены

### Overlay-сеть

TON Storage работает в **overlay-сети** TON — отдельном слое P2P поверх ADNL:

```
Узел A (скачивает Bag)
    ↓ ADNL
DHT (поиск узлов с нужным BagID)
    ↓
Узлы B, C, D (хранят части Bag)
    ↓ RLDP
Чанки данных + Merkle proofs → Узел A
```

### Компоненты системы

```
┌────────────────────────────────────────────┐
│           TON Storage Ecosystem            │
│                                            │
│  ┌──────────────┐   ┌───────────────────┐  │
│  │ storage-daemon│   │  tonstorage-cli   │  │
│  │ (официальный) │   │ (Node.js, SDK)    │  │
│  └──────────────┘   └───────────────────┘  │
│                                            │
│  ┌──────────────┐   ┌───────────────────┐  │
│  │tonutils-storage  │  Storage Contracts │  │
│  │ (Go)         │   │ (FunC, on-chain)   │  │
│  └──────────────┘   └───────────────────┘  │
│                                            │
│  ┌──────────────────────────────────────┐  │
│  │      TON Overlay Network (ADNL)      │  │
│  └──────────────────────────────────────┘  │
└────────────────────────────────────────────┘
```

---

## Ключевые концепции

### Bag

**Bag** — базовая единица TON Storage, аналог торрент-раздачи:

- Может содержать один или несколько файлов
- Идентифицируется **BagID** (32 байта, hex-строка)
- Хранит метаданные: имена файлов, их размеры, описание
- Неизменяем: при изменении любого файла BagID меняется

```
BagID: a3f7c2...e901b4  (64 hex символа = 32 байта)
Файлы: index.html, app.js, style.css, logo.png
Размер: 1.2 МБ
Описание: "MyDApp frontend v1.0"
```

### Storage Providers (Провайдеры хранения)

**Storage Provider** — нода TON Storage, которая:

- Хранит Bag'и на диске
- Раздаёт файлы по запросу через ADNL/RLDP
- Получает оплату в TON за хранение через смарт-контракт

Провайдеры публикуют свои условия в блокчейне:

| Параметр | Описание |
|----------|----------|
| Максимальный размер файла | Лимит одного Bag |
| Цена (nanoTON/МБ/день) | Стоимость хранения |
| Минимальный срок | Минимальный период контракта |
| Максимальный срок | Максимальный период |

### Storage Contracts

**Storage Contract** — смарт-контракт на блокчейне TON, управляющий сделкой хранения:

```
Клиент ─── депозит TON ──→ Storage Contract
                                  │
                          провайдер хранит Bag
                          и периодически доказывает
                          наличие данных (Merkle proof)
                                  │
                   TON выплачивается провайдеру
```

Жизненный цикл контракта:

1. **Создание**: клиент указывает BagID и переводит депозит
2. **Активный период**: провайдер регулярно присылает доказательства хранения
3. **Завершение**: по истечении срока или явному закрытию контракта

---

## Инструменты

### storage-daemon (официальный, C++)

Официальная реализация из репозитория ton-blockchain/ton:

```bash
# Запуск с конфигом
storage-daemon \
  --global-config /path/to/global.config.json \
  --db /var/ton-storage/db \
  --port 3000 \
  --control-port 5555

# После запуска управляем через storage-daemon-cli
storage-daemon-cli \
  --port 5555 \
  --timeout 3
```

Основные команды storage-daemon-cli:

```bash
# Создать Bag из директории
> create /path/to/files --copy

# Вывод:
# BagID: a3f7c2...e901b4
# Size: 1.2 MB

# Загрузить Bag по BagID
> add-by-hash a3f7c2...e901b4 --download

# Список Bag'ов
> list

# Информация о Bag
> get a3f7c2...e901b4

# Удалить Bag из локального хранилища
> remove a3f7c2...e901b4
```

### tonstorage-cli (Node.js)

Node.js клиент с TypeScript поддержкой:

- **Репозиторий:** https://github.com/ton-community/tonstorage-cli
- Взаимодействует с запущенным `storage-daemon` через Control API

```bash
npm install -g tonstorage-cli

# Или как зависимость
npm install tonstorage-cli
```

```typescript
import StorageDaemon from "tonstorage-cli";

const daemon = new StorageDaemon({
  host: "127.0.0.1",
  port: 5555,
  timeoutMs: 5000,
});

async function main() {
  // Создание нового Bag из директории
  const createResult = await daemon.createBag("/path/to/my-files", {
    description: "My DApp frontend",
    copy: true, // копировать файлы в хранилище
  });

  console.log("BagID:", createResult.bagId);
  console.log("Size:", createResult.size);

  // Список всех Bag'ов
  const list = await daemon.getBags();
  for (const bag of list) {
    console.log(`${bag.bagId}: ${bag.description} (${bag.size} bytes)`);
  }

  // Скачать Bag по ID
  await daemon.addByHash("a3f7c2...e901b4", {
    download: true,
    rootDir: "/path/to/download",
  });
}

main();
```

### tonutils-storage (Go)

Go-реализация хранилища и провайдера:

- **Репозиторий:** https://github.com/xssnick/tonutils-storage
- Включает провайдер с веб-интерфейсом
- Проще в настройке, чем официальный daemon

```bash
go install github.com/xssnick/tonutils-storage@latest

# Запуск провайдера
tonutils-storage provider \
  --listen :3000 \
  --ui-listen :8090  # Веб-интерфейс
```

---

## Работа с TON Storage

### Создание Bag (загрузка файлов)

```typescript
import StorageDaemon from "tonstorage-cli";
import path from "path";

const daemon = new StorageDaemon({ host: "127.0.0.1", port: 5555 });

async function uploadTonStorage(
  filesDir: string,
  description: string
): Promise<string> {
  // Создаём Bag из директории
  const result = await daemon.createBag(filesDir, {
    description,
    copy: true,
  });

  const bagId = result.bagId;
  console.log(`Bag создан: ${bagId}`);
  console.log(`Размер: ${(result.size / 1024 / 1024).toFixed(2)} МБ`);

  return bagId;
}

// Загрузка папки с фронтендом
const bagId = await uploadTonStorage("./dist", "MyDApp v2.0 frontend");
// → "a3f7c2...e901b4"
```

### Получение BagID для уже загруженных файлов

```bash
# Вычислить BagID без загрузки (только хэш)
storage-daemon-cli> hash /path/to/files

# Вывод:
# BagID: a3f7c2...e901b4
```

### Скачивание файлов по BagID

```typescript
async function downloadFromStorage(
  bagId: string,
  outputDir: string
): Promise<void> {
  // Начинаем загрузку
  await daemon.addByHash(bagId, {
    download: true,
    rootDir: outputDir,
  });

  // Ждём завершения загрузки
  let bag = await daemon.getBag(bagId);
  while (!bag.downloadFinished) {
    await new Promise((r) => setTimeout(r, 1000));
    bag = await daemon.getBag(bagId);

    const progress =
      bag.totalSize > 0
        ? ((bag.downloadedSize / bag.totalSize) * 100).toFixed(1)
        : "0";
    console.log(`Загрузка: ${progress}%`);
  }

  console.log(`Загрузка завершена: ${outputDir}`);
}

await downloadFromStorage("a3f7c2...e901b4", "./downloaded");
```

### Интеграция с Storage Provider

```typescript
import { TonClient, Address, toNano, beginCell } from "@ton/ton";

// Структура оффера провайдера
interface ProviderOffer {
  address: string;          // адрес контракта провайдера
  maxBagSize: bigint;       // максимальный размер Bag в байтах
  ratePerMbDay: bigint;     // цена в nanoTON за МБ в день
  maxSpan: number;          // максимальный срок (секунды)
  minSpan: number;          // минимальный срок (секунды)
}

// Запрос списка провайдеров через TONAPI
async function getStorageProviders(): Promise<ProviderOffer[]> {
  const response = await fetch("https://tonapi.io/v2/storage/providers");
  const data = await response.json();
  return data.providers ?? [];
}

// Расчёт стоимости хранения
function calculateStorageCost(
  sizeBytes: number,
  durationDays: number,
  ratePerMbDay: bigint
): bigint {
  const sizeMb = BigInt(Math.ceil(sizeBytes / (1024 * 1024)));
  return sizeMb * ratePerMbDay * BigInt(durationDays);
}

async function deployStorageContract(
  bagId: string,
  sizeBytes: number,
  durationDays: number
) {
  const providers = await getStorageProviders();
  if (providers.length === 0) throw new Error("No providers available");

  // Выбираем дешевейшего провайдера
  const cheapest = providers.reduce((a, b) =>
    a.ratePerMbDay < b.ratePerMbDay ? a : b
  );

  const cost = calculateStorageCost(sizeBytes, durationDays, cheapest.ratePerMbDay);
  console.log(`Стоимость хранения: ${cost} nanoTON за ${durationDays} дней`);
  console.log(`Провайдер: ${cheapest.address}`);

  // Транзакция заключения контракта отправляется на адрес провайдера
  // с телом, содержащим BagID и параметры
  const body = beginCell()
    .storeUint(0x18b7a14, 32)      // op: store_bag
    .storeUint(0, 64)              // query_id
    .storeBuffer(Buffer.from(bagId, "hex")) // BagID (32 байта)
    .storeUint(durationDays * 86400, 32)    // duration in seconds
    .endCell();

  return {
    providerAddress: cheapest.address,
    amount: cost + toNano("0.1"), // +0.1 TON на газ
    payload: body.toBoc().toString("base64"),
  };
}
```

---

## Storage Contracts на блокчейне

### Структура контракта

Официальный контракт TON Storage реализован на FunC. Основные операции:

```
op::store_bag (0x18b7a14)    — клиент запрашивает хранение
op::proof_request            — провайдер запрашивает Merkle proof у клиента
op::proof_reply              — клиент предоставляет Merkle proof
op::close_deal               — закрытие сделки (провайдер получает оплату)
```

### Get-методы Storage Contract

```typescript
// Получение состояния контракта хранения
async function getStorageContractInfo(contractAddress: string) {
  const client = new TonClient({
    endpoint: "https://toncenter.com/api/v2/jsonRPC",
  });

  // get_info возвращает: bagId, size, client, provider, rate, maxSpan, etc.
  const result = await client.runMethod(
    Address.parse(contractAddress),
    "get_info",
    []
  );

  const stack = result.stack;
  return {
    bagId: stack.readBigNumber().toString(16).padStart(64, "0"),
    size: stack.readBigNumber(),
    clientAddress: stack.readAddress(),
    providerAddress: stack.readAddress(),
    ratePerMbDay: stack.readBigNumber(),
    maxSpan: stack.readNumber(),
    startTime: stack.readNumber(),
  };
}
```

### Модель ценообразования

```
Стоимость = (Размер в МБ) × (Цена за МБ/день) × (Количество дней)

Пример:
- Размер Bag: 100 МБ
- Провайдер: 100 nanoTON/МБ/день
- Срок: 30 дней
- Итого: 100 × 100 × 30 = 300,000 nanoTON = 0.0003 TON
```

---

## Ограничения и рекомендации

### Ограничения

- **Нет гарантии доступности**: если все провайдеры прекратили хранение, файл недоступен
- **Задержки**: первый запрос к Bag требует времени на поиск провайдеров в DHT
- **Изменяемость**: изменение файлов создаёт новый BagID (не обновляет старый)
- **Размер**: провайдеры устанавливают лимиты на размер Bag (обычно 1–100 ГБ)

### Рекомендации

- Для критичных данных используйте нескольких провайдеров
- Храните BagID в смарт-контракте или TON DNS для постоянства ссылок
- Для часто обновляемых данных храните ссылку на BagID в изменяемом месте (DNS, контракт)
- Пин важных Bag'ов на собственной ноде как дополнительная страховка

---

## Интеграция с TMA

### Хранение NFT-медиа

```typescript
// При минтинге NFT — загружаем медиафайлы в TON Storage
// и записываем BagID в метаданные NFT

interface NftMetadata {
  name: string;
  description: string;
  image: string;      // ton-storage://BagID/image.png
  attributes: Array<{ trait_type: string; value: string }>;
}

function buildTonStorageUrl(bagId: string, filePath: string): string {
  return `ton-storage://${bagId}/${filePath}`;
}

// Метаданные NFT с TON Storage
const metadata: NftMetadata = {
  name: "My NFT #1",
  description: "A unique NFT",
  image: buildTonStorageUrl("a3f7c2...e901b4", "image.png"),
  attributes: [{ trait_type: "Rarity", value: "Legendary" }],
};
```

### Статические ресурсы dApp

```typescript
// Компонент для загрузки ресурсов из TON Storage через HTTP-шлюз
const TON_STORAGE_GATEWAY = "https://storage.ton.access.orbs.network";

function getTonStorageUrl(bagId: string, filePath: string): string {
  return `${TON_STORAGE_GATEWAY}/${bagId}/${filePath}`;
}

// Использование в React компоненте
function DAppAsset({ bagId, fileName }: { bagId: string; fileName: string }) {
  const url = getTonStorageUrl(bagId, fileName);

  return <img src={url} alt={fileName} loading="lazy" />;
}
```

### Отображение прогресса загрузки в TMA

```typescript
import { useTonStorageBag } from "./hooks/useTonStorage";

function StorageUploader() {
  const [bagId, setBagId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (files: FileList) => {
    setUploading(true);
    try {
      // Загрузка через API бэкенда, который использует storage-daemon
      const response = await fetch("/api/storage/upload", {
        method: "POST",
        body: new FormData(),
      });
      const { bagId: newBagId } = await response.json();
      setBagId(newBagId);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="storage-uploader">
      <input
        type="file"
        multiple
        onChange={(e) => e.target.files && handleUpload(e.target.files)}
        disabled={uploading}
      />

      {uploading && <p>Загрузка в TON Storage...</p>}

      {bagId && (
        <div className="bag-result">
          <p>BagID: <code>{bagId}</code></p>
          <a
            href={getTonStorageUrl(bagId, "index.html")}
            target="_blank"
            rel="noreferrer"
          >
            Открыть в TON Storage
          </a>
        </div>
      )}
    </div>
  );
}
```

---

## HTTP-шлюзы для TON Storage

Для доступа к TON Storage без запуска daemon'а существуют публичные HTTP-шлюзы:

| Шлюз | URL шаблон |
|------|-----------|
| Orbs | `https://storage.ton.access.orbs.network/<BagID>/<path>` |
| Tonwhales | `https://storage.tonwhales.com/<BagID>/<path>` |

Использование в коде:

```typescript
// Публичный HTTP-шлюз TON Storage
const STORAGE_GATEWAY = "https://storage.ton.access.orbs.network";

async function fetchFromTonStorage(bagId: string, filePath: string) {
  const url = `${STORAGE_GATEWAY}/${bagId}/${filePath}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch from TON Storage: ${response.status}`);
  }

  return response;
}

// Загрузка JSON-метаданных NFT из TON Storage
async function getNftMetadata(bagId: string): Promise<NftMetadata> {
  const response = await fetchFromTonStorage(bagId, "metadata.json");
  return response.json();
}
```

---

## Ссылки

- **Документация TON Storage:** https://docs.ton.org/participate/ton-storage/storage-daemon
- **storage-daemon (C++):** https://github.com/ton-blockchain/ton/tree/master/storage
- **tonstorage-cli (Node.js):** https://github.com/ton-community/tonstorage-cli
- **tonutils-storage (Go):** https://github.com/xssnick/tonutils-storage
- **Storage Contract FunC:** https://github.com/ton-blockchain/ton/tree/master/storage/storage-daemon/storage-provider
- **HTTP-шлюз Orbs:** https://storage.ton.access.orbs.network
