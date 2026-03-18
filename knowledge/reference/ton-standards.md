# TON Enhancement Proposals (TEP) — Справочник стандартов

TON Enhancement Proposals определяют стандарты для смарт-контрактов TON. Соблюдение стандартов обеспечивает совместимость с кошельками, маркетплейсами и другими dApp.

---

## TEP-62: NFT Standard

Стандарт для невзаимозаменяемых токенов (Non-Fungible Tokens).

- Спецификация: https://github.com/ton-blockchain/TEPs/blob/master/text/0062-nft-standard.md

### Интерфейс NFT Collection

```
get_collection_data() returns (int next_item_index, cell collection_content, slice owner_address)
get_nft_address_by_index(int index) returns (slice address)
royalty_params() returns (int numerator, int denominator, slice destination)
get_nft_content(int index, cell individual_content) returns (cell full_content)
```

**get_collection_data:**
- `next_item_index` — следующий индекс для минта. -1 если не сериализованная коллекция.
- `collection_content` — Cell с метаданными коллекции (по TEP-64)
- `owner_address` — адрес администратора коллекции

**get_nft_address_by_index:**
- По индексу возвращает адрес NFT-айтема

### Интерфейс NFT Item

```
get_nft_data() returns (int init, int index, slice collection_address, slice owner_address, cell individual_content)
```

- `init` — 1 если инициализирован, 0 если нет
- `index` — индекс в коллекции
- `collection_address` — адрес коллекции (0 если standalone NFT)
- `owner_address` — текущий владелец
- `individual_content` — Cell с индивидуальным контентом (часть URI в off-chain модели)

### Opcodes NFT операций

```
Transfer (op = 0x5fcc3d14):
  query_id: uint64
  new_owner: address
  response_destination: address
  custom_payload: Maybe Cell
  forward_amount: Coins
  forward_payload: Either Cell ^Cell

Get Static Data (op = 0x2fcb26a2):
  query_id: uint64

Report Static Data (op = 0x8b771735) — ответ:
  query_id: uint64
  index: uint256
  collection: address

Ownership Assigned (op = 0x05138d91) — уведомление новому владельцу:
  query_id: uint64
  prev_owner: address
  forward_payload: Either Cell ^Cell

Excesses (op = 0xd53276db) — возврат избыточного газа:
  query_id: uint64
```

### TypeScript: отправка NFT Transfer

```typescript
import { beginCell, toNano, Address } from '@ton/ton';

function buildNftTransferPayload(
  newOwner: Address,
  responseDestination: Address,
  forwardAmount: bigint = toNano('0.01'),
  forwardPayload?: string // опциональный комментарий
): string {
  const builder = beginCell()
    .storeUint(0x5fcc3d14, 32)   // op: transfer
    .storeUint(0, 64)             // query_id
    .storeAddress(newOwner)
    .storeAddress(responseDestination)
    .storeBit(0)                  // no custom_payload
    .storeCoins(forwardAmount);

  if (forwardPayload) {
    builder
      .storeBit(0)                // forward_payload inline
      .storeUint(0, 32)           // text comment op
      .storeStringTail(forwardPayload);
  } else {
    builder.storeBit(0);          // no forward_payload
  }

  return builder.endCell().toBoc().toString('base64');
}

// Использование в TON Connect
const payload = buildNftTransferPayload(
  Address.parse('EQNewOwnerAddress...'),
  Address.parse('EQMyWalletAddress...')  // сюда вернётся Excesses
);

await tonConnectUI.sendTransaction({
  validUntil: Math.floor(Date.now() / 1000) + 600,
  messages: [{
    address: nftItemAddress,  // адрес NFT-айтема, а не коллекции!
    amount: toNano('0.05').toString(),
    payload,
  }],
});
```

---

## TEP-64: Token Data Standard (метаданные)

Стандарт кодирования метаданных для NFT и Jetton.

- Спецификация: https://github.com/ton-blockchain/TEPs/blob/master/text/0064-token-data-standard.md

### Форматы хранения

**Off-chain (рекомендуется для большинства случаев):**

```
Cell:
  prefix byte: 0x01 (off-chain)
  uri: snake-encoded UTF-8 строка с HTTPS URL
```

```typescript
import { beginCell } from '@ton/ton';

// Создать off-chain метаданные
function buildOffChainMetadata(url: string): Cell {
  return beginCell()
    .storeUint(0x01, 8)       // off-chain prefix
    .storeStringTail(url)     // URL к JSON метаданным
    .endCell();
}

// URL должен возвращать JSON по стандарту NFT metadata:
// {
//   "name": "My NFT #1",
//   "description": "Description",
//   "image": "https://...",
//   "attributes": [{"trait_type": "Color", "value": "Red"}]
// }
```

**On-chain метаданные (словарь ключ-значение):**

```
Cell:
  prefix byte: 0x00 (on-chain)
  dict: HashmapE 256 ^ContentData
```

Ключи — SHA256 хэши имён полей в виде uint256:
- `name` → sha256("name")
- `description` → sha256("description")
- `image` → sha256("image")
- `symbol` → sha256("symbol") — для Jetton
- `decimals` → sha256("decimals") — для Jetton

```typescript
import { beginCell, Dictionary, DictionaryValue, Cell } from '@ton/ton';
import { sha256_sync } from '@ton/crypto';

// Создать on-chain метаданные
function buildOnChainMetadata(fields: Record<string, string>): Cell {
  const dict = Dictionary.empty(
    Dictionary.Keys.BigUint(256),
    Dictionary.Values.Cell()
  );

  for (const [key, value] of Object.entries(fields)) {
    const keyHash = BigInt('0x' + sha256_sync(key).toString('hex'));
    // snake-encoded строка (для коротких значений — просто 0x00 + bytes)
    const valueCell = beginCell()
      .storeUint(0x00, 8)   // snake-encoding prefix
      .storeStringTail(value)
      .endCell();
    dict.set(keyHash, valueCell);
  }

  return beginCell()
    .storeUint(0x00, 8)     // on-chain prefix
    .storeDict(dict)
    .endCell();
}

const metadata = buildOnChainMetadata({
  name: 'My Token',
  symbol: 'MTK',
  decimals: '9',
  description: 'My awesome token',
  image: 'https://example.com/logo.png',
});
```

---

## TEP-74: Fungible Tokens (Jettons)

Стандарт взаимозаменяемых токенов (аналог ERC-20 в Ethereum).

- Спецификация: https://github.com/ton-blockchain/TEPs/blob/master/text/0074-jettons-standard.md

### Интерфейс Jetton Master контракта

```
get_jetton_data() returns (
  int total_supply,
  int mintable,
  slice admin_address,
  cell jetton_content,   -- метаданные по TEP-64
  cell jetton_wallet_code
)

get_wallet_address(slice owner_address) returns (slice jetton_wallet_address)
```

### Интерфейс Jetton Wallet контракта

```
get_wallet_data() returns (
  int balance,
  slice owner,
  slice jetton,    -- адрес master контракта
  cell jetton_wallet_code
)
```

### Opcodes Jetton операций

```
Transfer (op = 0xf8a7ea5):
  query_id: uint64
  amount: Coins               -- количество jetton (с учётом decimals)
  destination: address        -- кому отправляем
  response_destination: address -- куда вернуть Excesses
  custom_payload: Maybe Cell
  forward_ton_amount: Coins   -- TON для forward_payload
  forward_payload: Either Cell ^Cell  -- передаётся в destination

Transfer Notification (op = 0x7362d09c) — уведомление получателю:
  query_id: uint64
  amount: Coins
  sender: address             -- кто отправил jetton
  forward_payload: Either Cell ^Cell

Burn (op = 0x595f07bc):
  query_id: uint64
  amount: Coins
  response_destination: address

Excesses (op = 0xd53276db):
  query_id: uint64

Internal Transfer (op = 0x178d4519) — внутренний между wallet контрактами:
  query_id: uint64
  amount: Coins
  from: address
  response_address: address
  forward_ton_amount: Coins
  forward_payload: Either Cell ^Cell
```

### TypeScript: перевод Jetton

```typescript
import { beginCell, toNano, Address } from '@ton/ton';

function buildJettonTransferPayload(opts: {
  queryId?: bigint;
  amount: bigint;           // в единицах jetton (с учётом decimals)
  destination: Address;
  responseDestination: Address;
  forwardAmount?: bigint;
  forwardPayload?: Cell | string;
}): string {
  const builder = beginCell()
    .storeUint(0xf8a7ea5, 32)          // op: transfer
    .storeUint(opts.queryId ?? 0n, 64) // query_id
    .storeCoins(opts.amount)           // jetton amount
    .storeAddress(opts.destination)
    .storeAddress(opts.responseDestination)
    .storeBit(0)                        // no custom_payload
    .storeCoins(opts.forwardAmount ?? toNano('0.01'));

  if (opts.forwardPayload) {
    if (typeof opts.forwardPayload === 'string') {
      // Текстовый комментарий
      builder
        .storeBit(0)
        .storeUint(0, 32)
        .storeStringTail(opts.forwardPayload);
    } else {
      // Cell payload
      builder.storeBit(1).storeRef(opts.forwardPayload);
    }
  } else {
    builder.storeBit(0);
  }

  return builder.endCell().toBoc().toString('base64');
}

// Получить адрес Jetton-кошелька отправителя
async function getJettonWalletAddress(
  tonClient: TonClient,
  masterAddress: string,
  ownerAddress: string
): Promise<string> {
  const master = Address.parse(masterAddress);
  const owner = Address.parse(ownerAddress);

  const tb = new TupleBuilder();
  tb.writeAddress(owner);

  const result = await tonClient.runMethod(master, 'get_wallet_address', tb.build());
  return result.stack.readAddress().toString();
}

// Полный пример отправки Jetton через TON Connect
async function transferJetton(
  tonConnectUI: TonConnectUI,
  tonClient: TonClient,
  opts: {
    jettonMasterAddress: string;
    senderAddress: string;
    recipientAddress: string;
    amount: bigint;      // в единицах jetton
    comment?: string;
  }
) {
  // 1. Найти Jetton-кошелёк отправителя
  const senderJettonWallet = await getJettonWalletAddress(
    tonClient,
    opts.jettonMasterAddress,
    opts.senderAddress
  );

  // 2. Построить payload
  const payload = buildJettonTransferPayload({
    amount: opts.amount,
    destination: Address.parse(opts.recipientAddress),
    responseDestination: Address.parse(opts.senderAddress),
    forwardAmount: toNano('0.01'),
    forwardPayload: opts.comment,
  });

  // 3. Отправить через TON Connect
  await tonConnectUI.sendTransaction({
    validUntil: Math.floor(Date.now() / 1000) + 600,
    messages: [{
      address: senderJettonWallet,
      amount: toNano('0.05').toString(), // газ для транзакции
      payload,
    }],
  });
}
```

### TypeScript: получение Jetton баланса

```typescript
async function getJettonBalance(
  tonClient: TonClient,
  masterAddress: string,
  ownerAddress: string
): Promise<bigint> {
  const walletAddress = await getJettonWalletAddress(
    tonClient,
    masterAddress,
    ownerAddress
  );

  try {
    const wallet = Address.parse(walletAddress);
    const result = await tonClient.runMethod(wallet, 'get_wallet_data', []);
    const balance = result.stack.readBigNumber();
    return balance;
  } catch {
    return 0n; // кошелёк не задеплоен = баланс 0
  }
}
```

---

## TEP-66: NFT Royalty Standard

Стандарт роялти для NFT коллекций.

- Спецификация: https://github.com/ton-blockchain/TEPs/blob/master/text/0066-nft-royalty-standard.md

### Get-метод

```
royalty_params() returns (int numerator, int denominator, slice destination)
```

- `numerator` / `denominator` — процент роялти (например, 50/1000 = 5%)
- `destination` — адрес получателя роялти

```typescript
async function getRoyaltyParams(tonClient: TonClient, collectionAddress: string) {
  const address = Address.parse(collectionAddress);
  const result = await tonClient.runMethod(address, 'royalty_params', []);

  const numerator = result.stack.readBigNumber();   // e.g. 50n
  const denominator = result.stack.readBigNumber(); // e.g. 1000n
  const destination = result.stack.readAddress();

  const percentage = Number(numerator) / Number(denominator) * 100;
  return { numerator, denominator, destination, percentage };
}

// Обработчик для маркетплейсов: вычислить сумму роялти
function calculateRoyalty(salePrice: bigint, numerator: bigint, denominator: bigint): bigint {
  return (salePrice * numerator) / denominator;
}
```

### Opcode Get Royalty Params

```
Get Royalty Params (op = 0x693d3950):
  query_id: uint64

Report Royalty Params (op = 0xa8cb00ad) — ответ:
  query_id: uint64
  numerator: uint16
  denominator: uint16
  destination: address
```

---

## TEP-81: DNS Standard

Стандарт для DNS-имён в TON (домены .ton).

- Спецификация: https://github.com/ton-blockchain/TEPs/blob/master/text/0081-dns-standard.md

### Интерфейс DNS контракта

```
dnsresolve(slice subdomain, int category) returns (int bits_resolved, cell result)
```

Категории DNS записей:
- `sha256("wallet")` — связанный кошелёк
- `sha256("site")` — ADNL адрес сайта
- `sha256("storage")` — TON Storage Bag ID
- `sha256("next_resolver")` — следующий DNS резолвер

```typescript
import { sha256_sync } from '@ton/crypto';

// Категории DNS
const DNS_CATEGORY_WALLET = BigInt('0x' + sha256_sync('wallet').toString('hex'));
const DNS_CATEGORY_SITE = BigInt('0x' + sha256_sync('site').toString('hex'));

// Резолвинг TON DNS имени
async function resolveTonDomain(
  tonClient: TonClient,
  domain: string // e.g. "foundation.ton"
): Promise<Address | null> {
  // Корневой DNS контракт TON
  const ROOT_DNS = Address.parse('EQCA14o1-VWhS2efqoh_9M1b_A9DtKTuoqfmkn83AbJzwnPi');

  // Преобразование домена в bytes для DNS запроса
  const domainBytes = encodeDomainToBytes(domain);

  const tb = new TupleBuilder();
  tb.writeSlice(beginCell().storeBuffer(domainBytes).endCell().beginParse());
  tb.writeNumber(DNS_CATEGORY_WALLET);

  try {
    const result = await tonClient.runMethod(ROOT_DNS, 'dnsresolve', tb.build());
    const bitsResolved = result.stack.readNumber();
    const resultCell = result.stack.readCell();
    // Парсинг resultCell для получения адреса кошелька
    const slice = resultCell.beginParse();
    return slice.loadAddress();
  } catch {
    return null;
  }
}

function encodeDomainToBytes(domain: string): Buffer {
  // Разбить на части, закодировать в обратном порядке
  const parts = domain.toLowerCase().split('.').reverse();
  const encoded = parts.join('\0') + '\0';
  return Buffer.from(encoded, 'ascii');
}
```

---

## TEP-85: SBT (Soulbound Tokens)

Soulbound токены — NFT, которые нельзя передать другому адресу. Используются для достижений, сертификатов, identity.

- Спецификация: https://github.com/ton-blockchain/TEPs/blob/master/text/0085-sbt-standard.md

### Отличия от обычных NFT

SBT расширяет TEP-62 NFT Standard:
- Операция `transfer` запрещена (возвращает ошибку)
- Добавлены операции `prove_ownership` и `destroy`

### Дополнительные opcodes SBT

```
Prove Ownership (op = 0x04ded148):
  query_id: uint64
  dest: address        -- кому доказываем владение
  forward_payload: Cell
  with_content: int    -- 1 если включать содержимое

Ownership Proof (op = 0x0524c7ae) — ответ:
  query_id: uint64
  item_id: uint256
  owner: address
  data: Cell
  revoked_at: uint64
  content: Maybe Cell

Request Owner (op = 0xd0c3bfea):
  query_id: uint64
  dest: address
  forward_payload: Cell
  with_content: int

Owner Info (op = 0x0dd607e3):
  query_id: uint64
  item_id: uint256
  initiator: address
  owner: address
  data: Cell
  revoked_at: uint64
  content: Maybe Cell

Destroy (op = 0x1f04537a):
  query_id: uint64
```

### Дополнительный get-метод SBT

```
get_authority_address() returns (slice authority)
get_revoked_time() returns (int revoked_at)  -- 0 если не отозван
```

---

## TEP-89: Discoverable Jettons

Расширение TEP-74, позволяющее кошелькам автоматически находить Jetton master по адресу Jetton wallet.

- Спецификация: https://github.com/ton-blockchain/TEPs/blob/master/text/0089-jetton-wallet-discovery.md

### Опкоды

```
Provide Wallet Address (op = 0x2c76b973):
  query_id: uint64
  owner_address: address
  include_address: int   -- 1 если включить owner_address в ответ

Take Wallet Address (op = 0xd1735400) — ответ:
  query_id: uint64
  wallet_address: ^address  -- адрес jetton wallet
  owner_address: Maybe ^address
```

### Использование

```typescript
// Отправить запрос Provide Wallet Address к Jetton Master
async function discoverJettonWallet(
  tonClient: TonClient,
  senderWallet: WalletContract,
  jettonMaster: Address,
  ownerAddress: Address
): Promise<Address> {
  // Отправить сообщение и дождаться ответа
  // Это on-chain взаимодействие, обычно проще использовать get_wallet_address

  const body = beginCell()
    .storeUint(0x2c76b973, 32)  // op: provide_wallet_address
    .storeUint(0, 64)            // query_id
    .storeAddress(ownerAddress)
    .storeUint(1, 1)             // include_address = true
    .endCell();

  // ...отправить и дождаться ответного сообщения
  // На практике проще использовать get_wallet_address get-метод
  return jettonMaster; // placeholder
}
```

---

## Сводная таблица opcodes

| Операция | Opcode (hex) | Стандарт |
|----------|-------------|---------|
| NFT Transfer | `0x5fcc3d14` | TEP-62 |
| NFT Get Static Data | `0x2fcb26a2` | TEP-62 |
| NFT Report Static Data | `0x8b771735` | TEP-62 |
| NFT Ownership Assigned | `0x05138d91` | TEP-62 |
| Get Royalty Params | `0x693d3950` | TEP-66 |
| Report Royalty Params | `0xa8cb00ad` | TEP-66 |
| Jetton Transfer | `0xf8a7ea5` | TEP-74 |
| Jetton Transfer Notification | `0x7362d09c` | TEP-74 |
| Jetton Internal Transfer | `0x178d4519` | TEP-74 |
| Jetton Burn | `0x595f07bc` | TEP-74 |
| Excesses | `0xd53276db` | TEP-62/74 |
| SBT Prove Ownership | `0x04ded148` | TEP-85 |
| SBT Ownership Proof | `0x0524c7ae` | TEP-85 |
| SBT Request Owner | `0xd0c3bfea` | TEP-85 |
| SBT Owner Info | `0x0dd607e3` | TEP-85 |
| SBT Destroy | `0x1f04537a` | TEP-85 |
| Jetton Discover | `0x2c76b973` | TEP-89 |
| Jetton Take Wallet Address | `0xd1735400` | TEP-89 |

---

## Резервирование gas для операций

| Операция | Рекомендуемый газ |
|----------|-----------------|
| NFT Transfer | 0.05 TON |
| NFT Transfer с forward | 0.07–0.1 TON |
| Jetton Transfer | 0.05 TON |
| Jetton Transfer с forward | 0.07–0.1 TON |
| Jetton Burn | 0.05 TON |
| SBT Prove Ownership | 0.05 TON |
| Деплой NFT Item | 0.02–0.05 TON |
