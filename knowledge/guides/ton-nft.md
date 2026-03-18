# NFT на TON: Полное руководство

## Обзор стандарта TEP-62

**TEP-62** — стандарт невзаимозаменяемых токенов (NFT) в экосистеме TON. Аналог ERC-721, но адаптированный под шардинговую архитектуру TON.

### Ключевые особенности TON NFT

- Каждый NFT — **отдельный смарт-контракт** (NFT Item)
- NFT Collection — контракт, управляющий коллекцией
- Нумерация через `item_index` (uint64)
- Поддержка royalty (TEP-66)
- Поддержка Soulbound NFT (TEP-85)
- Метаданные: on-chain или off-chain (IPFS, HTTP)

---

## Архитектура NFT

```
┌─────────────────────────────────────┐
│         NFT Collection               │
│  (nft-collection.fc)                 │
│  - next_item_index                   │
│  - collection_content                │
│  - owner_address (для минтинга)      │
│  - royalty_params                    │
└──────────┬──────────────────────────┘
           │ деплоит (mint)
    ┌──────┴──────┐
    ▼             ▼
┌─────────┐  ┌─────────┐
│  NFT    │  │  NFT    │
│ Item #0 │  │ Item #1 │
│ owner=  │  │ owner=  │
│  Alice  │  │   Bob   │
└─────────┘  └─────────┘
```

### NFT Collection контракт

Хранит:
- `owner_address` — владелец коллекции (может минтить)
- `next_item_index` — счётчик NFT
- `content` — метаданные коллекции
- `nft_item_code` — код для деплоя новых NFT Item
- `royalty_params` — параметры роялти

### NFT Item контракт

Хранит:
- `index` — порядковый номер в коллекции
- `collection_address` — адрес родительской коллекции
- `owner` — текущий владелец
- `individual_content` — индивидуальные метаданные (или ссылка)
- `is_initialized` — инициализирован ли токен

---

## NFT Collection на Tact

```tact
import "@stdlib/deploy";
import "@stdlib/ownable";

struct RoyaltyParams {
    numerator: Int as uint16;    // например: 50 = 5%
    denominator: Int as uint16;  // всегда 1000
    destination: Address;
}

struct CollectionData {
    nextItemIndex: Int as uint64;
    collectionContent: Cell;
    ownerAddress: Address;
}

message(0x1) Mint {
    queryId: Int as uint64;
    itemIndex: Int as uint64;
    itemValue: Int as coins;    // TON для деплоя NFT Item
    itemOwner: Address;
    itemContent: Cell;
}

message(0x4) BatchMint {
    queryId: Int as uint64;
    items: map<Int, MintItem>;
}

struct MintItem {
    itemOwner: Address;
    itemContent: Cell;
}

message(0x5) ChangeOwner {
    queryId: Int as uint64;
    newOwner: Address;
}

message(0x6) ChangeContent {
    queryId: Int as uint64;
    newContent: Cell;
    royaltyParams: RoyaltyParams;
}

contract NftCollection with Deployable, Ownable {
    nextItemIndex: Int as uint64;
    owner: Address;
    collectionContent: Cell;
    royaltyParams: RoyaltyParams;

    init(
        owner: Address,
        collectionContent: Cell,
        royaltyParams: RoyaltyParams
    ) {
        self.nextItemIndex = 0;
        self.owner = owner;
        self.collectionContent = collectionContent;
        self.royaltyParams = royaltyParams;
    }

    receive(msg: Mint) {
        require(sender() == self.owner, "Only owner can mint");

        let nftInit = self.getNftItemInit(msg.itemIndex);
        let nftAddr = contractAddress(nftInit);

        // Деплоим NFT Item
        send(SendParameters{
            to: nftAddr,
            value: msg.itemValue,
            bounce: false,
            body: NftItemInit{
                queryId: msg.queryId,
                index: msg.itemIndex,
                collection: self.address,
                owner: msg.itemOwner,
                content: msg.itemContent
            }.toCell(),
            code: nftInit.code,
            data: nftInit.data
        });

        self.nextItemIndex = msg.itemIndex + 1;
    }

    receive(msg: BatchMint) {
        require(sender() == self.owner, "Only owner can mint");

        let i: Int = 0;
        repeat(msg.items.size()) {
            let item = msg.items.get(i)!!;
            let nftInit = self.getNftItemInit(self.nextItemIndex + i);
            let nftAddr = contractAddress(nftInit);

            send(SendParameters{
                to: nftAddr,
                value: toNano("0.03"),  // минимум для деплоя
                bounce: false,
                body: NftItemInit{
                    queryId: msg.queryId,
                    index: self.nextItemIndex + i,
                    collection: self.address,
                    owner: item.itemOwner,
                    content: item.itemContent
                }.toCell(),
                code: nftInit.code,
                data: nftInit.data
            });
            i += 1;
        }

        self.nextItemIndex += i;
    }

    fun getNftItemInit(index: Int): StateInit {
        return initOf NftItem(index, self.address);
    }

    get fun collectionData(): CollectionData {
        return CollectionData{
            nextItemIndex: self.nextItemIndex,
            collectionContent: self.collectionContent,
            ownerAddress: self.owner
        };
    }

    get fun nftAddressByIndex(index: Int): Address {
        return contractAddress(self.getNftItemInit(index));
    }

    get fun royaltyParams(): RoyaltyParams {
        return self.royaltyParams;
    }

    get fun nftContent(index: Int, individualContent: Cell): Cell {
        // Формируем полный URI для метаданных
        let sb = beginCell();
        // Добавляем base URL из collectionContent
        // + individualContent (relative path)
        sb.storeRef(self.collectionContent);
        sb.storeRef(individualContent);
        return sb.endCell();
    }
}
```

---

## NFT Item на Tact

```tact
message NftItemInit {
    queryId: Int as uint64;
    index: Int as uint64;
    collection: Address;
    owner: Address;
    content: Cell;
}

message(0x5fcc3d14) NftTransfer {
    queryId: Int as uint64;
    newOwner: Address;
    responseDestination: Address?;
    customPayload: Cell?;
    forwardAmount: Int as coins;
    forwardPayload: Slice as remaining;
}

message(0x05138d91) NftOwnershipAssigned {
    queryId: Int as uint64;
    prevOwner: Address;
    forwardPayload: Slice as remaining;
}

message(0xd53276db) Excesses {
    queryId: Int as uint64;
}

message(0x2fcb26a2) GetStaticData {
    queryId: Int as uint64;
}

message(0x8b771735) ReportStaticData {
    queryId: Int as uint64;
    index: Int as uint256;
    collection: Address;
}

contract NftItem {
    initialized: Bool;
    index: Int as uint64;
    collection: Address;
    owner: Address?;
    content: Cell?;

    init(index: Int, collection: Address) {
        self.initialized = false;
        self.index = index;
        self.collection = collection;
        self.owner = null;
        self.content = null;
    }

    // Инициализация при минте
    receive(msg: NftItemInit) {
        require(!self.initialized, "Already initialized");
        require(sender() == self.collection, "Only collection can init");

        self.initialized = true;
        self.owner = msg.owner;
        self.content = msg.content;
    }

    // Перевод NFT
    receive(msg: NftTransfer) {
        require(self.initialized, "Not initialized");
        require(sender() == self.owner, "Only owner can transfer");

        let ctx = context();
        let prevOwner = self.owner!!;

        self.owner = msg.newOwner;

        // Отправляем нотификацию новому владельцу
        if (msg.forwardAmount > 0) {
            send(SendParameters{
                to: msg.newOwner,
                value: msg.forwardAmount,
                bounce: false,
                body: NftOwnershipAssigned{
                    queryId: msg.queryId,
                    prevOwner: prevOwner,
                    forwardPayload: msg.forwardPayload
                }.toCell()
            });
        }

        // Возвращаем излишек газа
        if (msg.responseDestination != null) {
            send(SendParameters{
                to: msg.responseDestination!!,
                value: 0,
                mode: SendRemainingValue | SendIgnoreErrors,
                body: Excesses{ queryId: msg.queryId }.toCell()
            });
        }
    }

    receive(msg: GetStaticData) {
        require(self.initialized, "Not initialized");

        send(SendParameters{
            to: sender(),
            value: 0,
            mode: SendRemainingValue,
            body: ReportStaticData{
                queryId: msg.queryId,
                index: self.index,
                collection: self.collection
            }.toCell()
        });
    }

    get fun nftData(): NftData {
        return NftData{
            initialized: self.initialized,
            index: self.index,
            collection: self.collection,
            owner: self.owner,
            content: self.content
        };
    }
}

struct NftData {
    initialized: Bool;
    index: Int as uint64;
    collection: Address;
    owner: Address?;
    content: Cell?;
}
```

---

## Стандарт метаданных

### Off-chain метаданные (рекомендуется)

Метаданные хранятся в JSON на IPFS или HTTP сервере.

**Формат JSON для коллекции** (`collection.json`):
```json
{
    "name": "My NFT Collection",
    "description": "A collection of unique digital assets",
    "image": "ipfs://QmXxx.../logo.png",
    "cover_image": "ipfs://QmXxx.../cover.png",
    "social_links": [
        "https://twitter.com/mycollection",
        "https://discord.gg/mycollection"
    ]
}
```

**Формат JSON для NFT Item** (`1.json`):
```json
{
    "name": "My NFT #1",
    "description": "First NFT in the collection",
    "image": "ipfs://QmXxx.../1.png",
    "attributes": [
        {
            "trait_type": "Background",
            "value": "Blue"
        },
        {
            "trait_type": "Rarity",
            "value": "Rare"
        }
    ],
    "content_url": "ipfs://QmXxx.../1.mp4",
    "content_type": "video/mp4"
}
```

### Кодирование Content Cell

```typescript
// Off-chain: prefix 0x01 + URL
function buildOffChainContent(url: string): Cell {
    return beginCell()
        .storeUint(0x01, 8)  // off-chain flag
        .storeStringTail(url)
        .endCell();
}

// On-chain (snake-encoded): prefix 0x00 + данные
function buildOnChainContent(metadata: Record<string, string>): Cell {
    const b = beginCell().storeUint(0x00, 8); // on-chain flag

    // Создаём словарь ключ-значение
    // где ключи — sha256 хэши названий полей
    // значения — snake-encoded строки

    // Упрощённый пример
    for (const [key, value] of Object.entries(metadata)) {
        const keyHash = BigInt('0x' + sha256(key).toString('hex'));
        // ... добавляем в dict
    }

    return b.endCell();
}

// Парсинг адреса коллекции из content
function buildCollectionContentCell(baseUrl: string): Cell {
    // baseUrl — базовый URL, к которому добавляется item_index
    // Например: "https://nft.example.com/collection/"
    // Тогда item #5 будет иметь URL: "https://nft.example.com/collection/5.json"

    return beginCell()
        .storeUint(0x01, 8)
        .storeStringTail(baseUrl)
        .endCell();
}
```

---

## Royalty (TEP-66)

### Структура роялти

```tact
// TEP-66: роялти
message(0x693d3950) GetRoyaltyParams {
    queryId: Int as uint64;
}

message(0xa8cb00ad) ReportRoyaltyParams {
    queryId: Int as uint64;
    numerator: Int as uint16;
    denominator: Int as uint16;
    destination: Address;
}

// В контракте коллекции
receive(msg: GetRoyaltyParams) {
    send(SendParameters{
        to: sender(),
        value: 0,
        mode: SendRemainingValue,
        body: ReportRoyaltyParams{
            queryId: msg.queryId,
            numerator: self.royaltyParams.numerator,
            denominator: self.royaltyParams.denominator,
            destination: self.royaltyParams.destination
        }.toCell()
    });
}
```

### Расчёт роялти

```typescript
// Роялти: numerator / denominator * 1000 = процент
// Например: numerator=50, denominator=1000 → 50/1000 = 5%
function calculateRoyalty(salePrice: bigint, numerator: number, denominator: number): bigint {
    return (salePrice * BigInt(numerator)) / BigInt(denominator);
}

// Пример
const salePrice = toNano('10');        // 10 TON
const royalty = calculateRoyalty(salePrice, 50, 1000);  // 0.5 TON (5%)
```

---

## Минтинг NFT из TypeScript

```typescript
import { Address, beginCell, Cell, toNano } from '@ton/core';
import { TonClient4, WalletContractV4 } from '@ton/ton';

async function mintNFT(
    collectionAddress: string,
    itemIndex: number,
    itemOwner: string,
    contentUrl: string,
    value: bigint = toNano('0.05')
) {
    const itemContent = buildOffChainContent(contentUrl);

    const mintBody = beginCell()
        .storeUint(1, 32)                       // op::mint
        .storeUint(0, 64)                        // query_id
        .storeUint(itemIndex, 64)                // item_index
        .storeCoins(value)                       // item_value (для деплоя)
        .storeRef(
            beginCell()
                .storeAddress(Address.parse(itemOwner))
                .storeRef(itemContent)
                .endCell()
        )
        .endCell();

    await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 300,
        messages: [{
            address: collectionAddress,
            amount: (value + toNano('0.05')).toString(),  // item_value + газ
            payload: mintBody.toBoc().toString('base64')
        }]
    });
}

// Batch mint (несколько NFT за раз)
async function batchMint(
    collectionAddress: string,
    items: Array<{ owner: string; contentUrl: string }>
) {
    const batchBody = beginCell()
        .storeUint(2, 32)   // op::batch_mint
        .storeUint(0, 64);  // query_id

    // Добавляем каждый элемент
    // (для production использовать HashMap/dict)
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const itemCell = beginCell()
            .storeCoins(toNano('0.03'))
            .storeRef(
                beginCell()
                    .storeAddress(Address.parse(item.owner))
                    .storeRef(buildOffChainContent(item.contentUrl))
                    .endCell()
            )
            .endCell();
        batchBody.storeRef(itemCell);
    }

    await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 300,
        messages: [{
            address: collectionAddress,
            amount: (toNano('0.05') * BigInt(items.length) + toNano('0.05')).toString(),
            payload: batchBody.endCell().toBoc().toString('base64')
        }]
    });
}
```

---

## Перевод NFT из Frontend

```typescript
import { useTonConnectUI, useTonAddress } from '@tonconnect/ui-react';
import { beginCell, Address, toNano } from '@ton/core';

function useNftTransfer() {
    const [tonConnectUI] = useTonConnectUI();
    const userAddress = useTonAddress();

    const transferNft = async (
        nftItemAddress: string,   // адрес NFT Item контракта
        newOwner: string,         // новый владелец
        comment?: string          // необязательный комментарий
    ) => {
        // Формируем forward payload
        let forwardPayload = beginCell().endCell();
        if (comment) {
            forwardPayload = beginCell()
                .storeUint(0, 32)
                .storeStringTail(comment)
                .endCell();
        }

        // TEP-62 Transfer body
        const body = beginCell()
            .storeUint(0x5fcc3d14, 32)              // op::transfer
            .storeUint(BigInt(Date.now()), 64)        // query_id
            .storeAddress(Address.parse(newOwner))    // new_owner
            .storeAddress(Address.parse(userAddress!)) // response_destination
            .storeBit(false)                           // no custom_payload
            .storeCoins(toNano('0.000000001'))         // forward_amount (минимум)
            .storeBit(false)                           // forward_payload не ref
            .endCell();

        await tonConnectUI.sendTransaction({
            validUntil: Math.floor(Date.now() / 1000) + 300,
            messages: [{
                address: nftItemAddress,
                amount: toNano('0.05').toString(),  // газ
                payload: body.toBoc().toString('base64')
            }]
        });
    };

    return { transferNft };
}
```

---

## Чтение данных NFT

```typescript
import { Address, Cell } from '@ton/core';
import { TonClient4 } from '@ton/ton';

interface NftItemData {
    initialized: boolean;
    index: number;
    collectionAddress: string;
    ownerAddress: string | null;
    contentUrl: string | null;
}

async function getNftItemData(
    client: TonClient4,
    nftAddress: string
): Promise<NftItemData> {
    const addr = Address.parse(nftAddress);

    try {
        const result = await client.runMethod(addr, 'get_nft_data', []);

        const initialized = result.reader.readBoolean();
        const index = result.reader.readNumber();
        const collection = result.reader.readAddressOpt();
        const owner = result.reader.readAddressOpt();
        const contentCell = result.reader.readCellOpt();

        let contentUrl: string | null = null;
        if (contentCell) {
            const cs = contentCell.beginParse();
            const flag = cs.loadUint(8);
            if (flag === 0x01) {  // off-chain
                contentUrl = cs.loadStringTail();
            }
        }

        return {
            initialized,
            index,
            collectionAddress: collection?.toString() ?? '',
            ownerAddress: owner?.toString() ?? null,
            contentUrl
        };
    } catch {
        return {
            initialized: false,
            index: 0,
            collectionAddress: '',
            ownerAddress: null,
            contentUrl: null
        };
    }
}

// Получение всех NFT коллекции (через API)
async function getCollectionNfts(collectionAddress: string): Promise<NftItemData[]> {
    // Используем TON API или Tonapi.io для эффективного получения данных
    const response = await fetch(
        `https://tonapi.io/v2/nfts/collections/${collectionAddress}/items?limit=100&offset=0`
    );
    const data = await response.json();
    return data.nft_items;
}

// Получение NFT пользователя
async function getUserNfts(userAddress: string, collectionAddress?: string) {
    let url = `https://tonapi.io/v2/accounts/${userAddress}/nfts?limit=100`;
    if (collectionAddress) {
        url += `&collection=${collectionAddress}`;
    }

    const response = await fetch(url);
    const data = await response.json();
    return data.nft_items;
}
```

---

## Компонент для отображения NFT в React

```tsx
import React, { useEffect, useState } from 'react';
import { useTonAddress } from '@tonconnect/ui-react';

interface NftItem {
    address: string;
    index: number;
    name: string;
    description?: string;
    image: string;
    attributes?: Array<{ trait_type: string; value: string }>;
}

function NftGallery() {
    const userAddress = useTonAddress();
    const [nfts, setNfts] = useState<NftItem[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!userAddress) return;

        const fetchNfts = async () => {
            setLoading(true);
            try {
                const response = await fetch(
                    `https://tonapi.io/v2/accounts/${userAddress}/nfts?limit=50`
                );
                const data = await response.json();

                const items: NftItem[] = data.nft_items.map((item: any) => ({
                    address: item.address,
                    index: item.index,
                    name: item.metadata?.name ?? `NFT #${item.index}`,
                    description: item.metadata?.description,
                    image: item.previews?.[1]?.url ?? item.metadata?.image ?? '',
                    attributes: item.metadata?.attributes
                }));

                setNfts(items);
            } catch (err) {
                console.error('Failed to fetch NFTs:', err);
            } finally {
                setLoading(false);
            }
        };

        fetchNfts();
    }, [userAddress]);

    if (loading) return <div>Loading NFTs...</div>;

    return (
        <div className="nft-gallery">
            {nfts.map(nft => (
                <NftCard key={nft.address} nft={nft} />
            ))}
            {nfts.length === 0 && <div>No NFTs found</div>}
        </div>
    );
}

function NftCard({ nft }: { nft: NftItem }) {
    const { transferNft } = useNftTransfer();
    const [transferTarget, setTransferTarget] = useState('');

    return (
        <div className="nft-card">
            <img src={nft.image} alt={nft.name} />
            <h3>{nft.name}</h3>
            {nft.description && <p>{nft.description}</p>}
            {nft.attributes && (
                <div className="attributes">
                    {nft.attributes.map(attr => (
                        <span key={attr.trait_type} className="trait">
                            {attr.trait_type}: {attr.value}
                        </span>
                    ))}
                </div>
            )}
            <div className="transfer-form">
                <input
                    placeholder="Recipient address"
                    value={transferTarget}
                    onChange={e => setTransferTarget(e.target.value)}
                />
                <button
                    onClick={() => transferNft(nft.address, transferTarget)}
                    disabled={!transferTarget}
                >
                    Transfer
                </button>
            </div>
        </div>
    );
}
```

---

## Soulbound NFT (TEP-85)

Soulbound NFT — необходимые NFT, которые нельзя передать (используются как сертификаты, бейджи и т.д.).

```tact
// Расширение: блокировка трансфера
contract SoulboundNftItem {
    initialized: Bool;
    index: Int as uint64;
    collection: Address;
    owner: Address?;
    content: Cell?;
    revokeTime: Int as uint64;  // время, когда NFT может быть отозвана

    // Переопределяем transfer: запрещаем перевод
    receive(msg: NftTransfer) {
        // Только owner может "уничтожить" soulbound путём отправки самому себе
        // или через destroy механизм
        require(msg.newOwner == self.owner, "Soulbound: cannot transfer");
    }

    // Revoke: возможность отозвать (только collection owner)
    receive(msg: Revoke) {
        require(sender() == self.collection, "Only collection");
        // Возвращаем NFT "в никуда" или сжигаем
        self.owner = null;
    }
}
```

---

## Советы и частые ошибки

### 1. Неправильный порядок полей при деплое

NFT Item ожидает строго определённый формат инициализационного сообщения. Проверяйте стандарт.

### 2. Недостаточный газ для минта

Деплой NFT Item требует минимум **0.03-0.05 TON**. При batch mint умножайте на количество.

```typescript
const mintValue = toNano('0.05');              // для одного NFT
const batchValue = mintValue * BigInt(count) + toNano('0.05'); // для batch
```

### 3. Metadata не индексируется

Marketplaces (Getgems, Fragment) требуют правильного формата metadata. Обязательные поля: `name`, `image`.

### 4. Проверка владельца перед трансфером

```typescript
// Всегда проверяйте, что пользователь владеет NFT
const nftData = await getNftItemData(client, nftAddress);
if (nftData.ownerAddress?.toLowerCase() !== userAddress?.toLowerCase()) {
    throw new Error('You do not own this NFT');
}
```

---

## Существующие маркетплейсы и инструменты

- **Getgems** (getgems.io) — основной NFT маркетплейс TON
- **Fragment** (fragment.com) — NFT для Telegram usernames
- **TON Diamonds** (tonfanz.com)
- **Tonapi** (tonapi.io) — API для работы с NFT
- **TON NFT Explorer** (tonscan.org/nft)

---

## Ресурсы

- [TEP-62 NFT Standard](https://github.com/ton-blockchain/TEPs/blob/master/text/0062-nft-standard.md)
- [TEP-66 Royalty Standard](https://github.com/ton-blockchain/TEPs/blob/master/text/0066-nft-royalty-standard.md)
- [TEP-85 Soulbound Tokens](https://github.com/ton-blockchain/TEPs/blob/master/text/0085-soulbound-tokens.md)
- [ton-blockchain/token-contract](https://github.com/ton-blockchain/token-contract) — официальная реализация
- [Getgems NFT Guide](https://docs.getgems.io)
- [TON NFT Processing](https://docs.ton.org/develop/dapps/asset-processing/nfts)
