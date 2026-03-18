# Jetton (Fungible Tokens) на TON: Полное руководство

## Обзор стандарта TEP-74

**TEP-74** — стандарт взаимозаменяемых токенов (Jetton) в экосистеме TON. Аналог ERC-20 в Ethereum, но с принципиальными архитектурными отличиями из-за шардинга и асинхронной природы TON.

### Ключевые характеристики

- Каждый держатель токенов имеет **собственный кошелёк-контракт**
- Операции асинхронны (перевод — многошаговая транзакция)
- Поддержка нотификаций (transfer_notification)
- Возможность кастомной логики при получении токенов

---

## Архитектура Jetton

### Двухуровневая структура

```
┌─────────────────────────────────────────┐
│           Jetton Master                  │
│  (jetton-minter.fc / JettonMaster.tact)  │
│  - Общий supply                          │
│  - Метаданные токена                     │
│  - Минтинг новых токенов                 │
│  - Адрес кода кошельков                  │
└──────────────┬──────────────────────────┘
               │ деплоит
       ┌───────┴───────┐
       ▼               ▼
┌────────────┐   ┌────────────┐
│  Jetton    │   │  Jetton    │
│  Wallet   │   │  Wallet   │
│  (Alice)   │   │  (Bob)     │
│  50 USDT  │   │  150 USDT  │
└────────────┘   └────────────┘
```

**Jetton Master (Minter)**:
- Один контракт на весь токен
- Хранит metadata токена (name, symbol, decimals)
- Управляет total supply
- Деплоит Jetton Wallet для каждого нового держателя

**Jetton Wallet**:
- Отдельный контракт для каждого адреса-держателя
- Хранит баланс конкретного пользователя
- Обрабатывает операции перевода и сжигания
- Адрес вычисляется детерминированно (owner + master + wallet_code)

---

## Операции с Jetton

### Схема перевода токенов

```
Alice's Wallet  →  transfer(to=Bob, amount=100)  →  Bob's Wallet
                                                         │
                                                         ▼
                                               transfer_notification
                                                    →  Bob's dApp
                                                         │
                                                         ▼
                                                    (excesses)
                                               →  Alice's Wallet
```

### Op-коды стандарта TEP-74

```typescript
// Стандартные op-коды
const OP_TRANSFER = 0x0f8a7ea5;
const OP_TRANSFER_NOTIFICATION = 0x7362d09c;
const OP_INTERNAL_TRANSFER = 0x178d4519;
const OP_EXCESSES = 0xd53276db;
const OP_BURN = 0x595f07bc;
const OP_BURN_NOTIFICATION = 0x7bdd97de;
const OP_PROVIDE_WALLET_ADDRESS = 0x2c76b973;
const OP_TAKE_WALLET_ADDRESS = 0xd1735400;
```

---

## Jetton Master на Tact

```tact
import "@stdlib/deploy";
import "@stdlib/ownable";

struct JettonMasterState {
    totalSupply: Int as coins;
    mintable: Bool;
    owner: Address;
    content: Cell;
    walletCode: Cell;
}

message(0x642b7d07) Mint {
    queryId: Int as uint64;
    amount: Int as coins;
    receiver: Address;
    responseAddress: Address;
    forwardAmount: Int as coins;
    forwardPayload: Slice as remaining;
}

message(0x595f07bc) BurnNotification {
    queryId: Int as uint64;
    amount: Int as coins;
    sender: Address;
    responseAddress: Address?;
}

contract JettonMaster with Deployable, Ownable {
    totalSupply: Int as coins;
    mintable: Bool;
    owner: Address;
    content: Cell;

    init(owner: Address, content: Cell) {
        self.totalSupply = 0;
        self.mintable = true;
        self.owner = owner;
        self.content = content;
    }

    receive(msg: Mint) {
        let ctx = context();
        require(ctx.sender == self.owner, "Only owner can mint");
        require(self.mintable, "Minting disabled");

        self.totalSupply += msg.amount;

        // Деплоим/отправляем на кошелёк получателя
        let walletInit = self.getWalletInit(msg.receiver);
        let walletAddr = contractAddress(walletInit);

        send(SendParameters{
            to: walletAddr,
            value: 0,
            mode: SendRemainingValue,
            bounce: true,
            body: JettonInternalTransfer{
                queryId: msg.queryId,
                amount: msg.amount,
                from: self.address,
                responseAddress: msg.responseAddress,
                forwardAmount: msg.forwardAmount,
                forwardPayload: msg.forwardPayload
            }.toCell(),
            code: walletInit.code,
            data: walletInit.data
        });
    }

    receive(msg: BurnNotification) {
        // Принимаем только от верифицированных кошельков
        let expectedWallet = contractAddress(self.getWalletInit(msg.sender));
        require(sender() == expectedWallet, "Invalid wallet");

        self.totalSupply -= msg.amount;

        // Возвращаем излишек газа
        if (msg.responseAddress != null) {
            send(SendParameters{
                to: msg.responseAddress!!,
                value: 0,
                mode: SendRemainingValue | SendIgnoreErrors,
                body: Excesses{ queryId: msg.queryId }.toCell()
            });
        }
    }

    fun getWalletInit(owner: Address): StateInit {
        return initOf JettonWallet(owner, self.address);
    }

    get fun walletAddress(owner: Address): Address {
        return contractAddress(self.getWalletInit(owner));
    }

    get fun jettonData(): JettonMasterState {
        return JettonMasterState{
            totalSupply: self.totalSupply,
            mintable: self.mintable,
            owner: self.owner,
            content: self.content,
            walletCode: initOf JettonWallet(self.address, self.address).code
        };
    }
}
```

---

## Jetton Wallet на Tact

```tact
message(0x0f8a7ea5) JettonTransfer {
    queryId: Int as uint64;
    amount: Int as coins;
    destination: Address;
    responseAddress: Address?;
    customPayload: Cell?;
    forwardAmount: Int as coins;
    forwardPayload: Slice as remaining;
}

message(0x178d4519) JettonInternalTransfer {
    queryId: Int as uint64;
    amount: Int as coins;
    from: Address;
    responseAddress: Address?;
    forwardAmount: Int as coins;
    forwardPayload: Slice as remaining;
}

message(0x7362d09c) JettonTransferNotification {
    queryId: Int as uint64;
    amount: Int as coins;
    sender: Address;
    forwardPayload: Slice as remaining;
}

message(0xd53276db) Excesses {
    queryId: Int as uint64;
}

message(0x595f07bc) JettonBurn {
    queryId: Int as uint64;
    amount: Int as coins;
    responseAddress: Address?;
    customPayload: Cell?;
}

contract JettonWallet {
    balance: Int as coins;
    owner: Address;
    jettonMaster: Address;

    init(owner: Address, jettonMaster: Address) {
        self.balance = 0;
        self.owner = owner;
        self.jettonMaster = jettonMaster;
    }

    // Инициирование перевода (вызывается owner'ом)
    receive(msg: JettonTransfer) {
        let ctx = context();
        require(ctx.sender == self.owner, "Only owner can transfer");
        require(self.balance >= msg.amount, "Insufficient balance");

        // Минимальный газ для форвард-нотификации
        let fwdFee = ctx.readForwardFee();
        let requiredValue = fwdFee * 3 + msg.forwardAmount + 30000000; // ~0.03 TON
        require(ctx.value >= requiredValue, "Insufficient gas");

        self.balance -= msg.amount;

        // Получаем адрес кошелька получателя
        let destWalletInit = initOf JettonWallet(msg.destination, self.jettonMaster);
        let destWallet = contractAddress(destWalletInit);

        // Отправляем internal transfer на кошелёк получателя
        send(SendParameters{
            to: destWallet,
            value: msg.forwardAmount + fwdFee * 2 + 20000000,
            bounce: true,
            body: JettonInternalTransfer{
                queryId: msg.queryId,
                amount: msg.amount,
                from: self.owner,
                responseAddress: msg.responseAddress,
                forwardAmount: msg.forwardAmount,
                forwardPayload: msg.forwardPayload
            }.toCell(),
            code: destWalletInit.code,
            data: destWalletInit.data
        });
    }

    // Получение токенов (от другого Jetton Wallet или от Master при минте)
    receive(msg: JettonInternalTransfer) {
        let ctx = context();
        // Проверяем, что отправитель — легитимный Jetton Wallet или Master
        if (ctx.sender != self.jettonMaster) {
            let expectedSenderWallet = contractAddress(
                initOf JettonWallet(msg.from, self.jettonMaster)
            );
            require(ctx.sender == expectedSenderWallet, "Invalid sender");
        }

        self.balance += msg.amount;

        // Отправляем нотификацию владельцу (если forwardAmount > 0)
        if (msg.forwardAmount > 0) {
            send(SendParameters{
                to: self.owner,
                value: msg.forwardAmount,
                bounce: false,
                body: JettonTransferNotification{
                    queryId: msg.queryId,
                    amount: msg.amount,
                    sender: msg.from,
                    forwardPayload: msg.forwardPayload
                }.toCell()
            });
        }

        // Возвращаем излишек газа
        if (msg.responseAddress != null) {
            send(SendParameters{
                to: msg.responseAddress!!,
                value: 0,
                mode: SendRemainingValue | SendIgnoreErrors,
                body: Excesses{ queryId: msg.queryId }.toCell()
            });
        }
    }

    // Сжигание токенов
    receive(msg: JettonBurn) {
        require(sender() == self.owner, "Only owner can burn");
        require(self.balance >= msg.amount, "Insufficient balance");

        self.balance -= msg.amount;

        // Уведомляем Master о сжигании
        send(SendParameters{
            to: self.jettonMaster,
            value: 0,
            mode: SendRemainingValue,
            bounce: true,
            body: BurnNotification{
                queryId: msg.queryId,
                amount: msg.amount,
                sender: self.owner,
                responseAddress: msg.responseAddress
            }.toCell()
        });
    }

    get fun balance(): Int {
        return self.balance;
    }

    get fun walletData(): JettonWalletData {
        return JettonWalletData{
            balance: self.balance,
            owner: self.owner,
            jettonMaster: self.jettonMaster,
            walletCode: (initOf JettonWallet(self.owner, self.jettonMaster)).code
        };
    }
}
```

---

## Минтинг токенов

### Деплой и минтинг через TypeScript

```typescript
import { Address, beginCell, toNano, Cell } from '@ton/core';
import { TonClient4, WalletContractV4, internal } from '@ton/ton';
import { mnemonicToPrivateKey } from '@ton/crypto';

async function deployJetton() {
    const mnemonic = process.env.MNEMONIC!.split(' ');
    const keys = await mnemonicToPrivateKey(mnemonic);

    const client = new TonClient4({ endpoint: 'https://mainnet-v4.tonhubapi.com' });
    const wallet = WalletContractV4.create({ publicKey: keys.publicKey, workchain: 0 });
    const contract = client.open(wallet);

    // Создаём metadata для токена
    const content = buildJettonContent({
        name: 'My Token',
        description: 'My awesome token',
        symbol: 'MTK',
        decimals: '9',
        image: 'https://example.com/token.png'
    });

    // Тело сообщения для деплоя Master контракта
    const deployBody = beginCell()
        .storeUint(0, 32)  // no op для деплоя
        .endCell();

    const seqno = await contract.getSeqno();

    await contract.sendTransfer({
        seqno,
        secretKey: keys.secretKey,
        messages: [
            internal({
                to: masterAddress,  // вычисленный адрес
                value: toNano('0.1'),
                body: deployBody,
                init: { code: masterCode, data: masterData }
            })
        ]
    });
}

// Минтинг токенов
async function mintTokens(
    masterAddress: Address,
    recipient: Address,
    amount: bigint
) {
    const mintBody = beginCell()
        .storeUint(0x642b7d07, 32)  // op::mint
        .storeUint(0, 64)            // query_id
        .storeAddress(recipient)
        .storeCoins(toNano('0.05'))  // forward amount
        .storeRef(
            beginCell()
                .storeUint(0x178d4519, 32)  // op::internal_transfer
                .storeUint(0, 64)
                .storeCoins(amount)          // amount to mint
                .storeAddress(masterAddress)  // from = master
                .storeAddress(null)           // response_address
                .storeCoins(0)               // forward_ton_amount
                .storeUint(0, 1)             // forward_payload empty
                .endCell()
        )
        .endCell();

    // Отправляем транзакцию...
}
```

---

## Перевод токенов из Frontend

### Через TonConnect

```typescript
import { useTonConnectUI } from '@tonconnect/ui-react';
import { beginCell, Address, toNano } from '@ton/core';

function useJettonTransfer() {
    const [tonConnectUI] = useTonConnectUI();

    const transferJetton = async (
        jettonWalletAddress: string,  // адрес КОШЕЛЬКА (не мастера!)
        recipientAddress: string,
        amount: bigint,               // в наименьших единицах (с учётом decimals)
        comment?: string
    ) => {
        // Форматируем forward payload (комментарий)
        let forwardPayload = beginCell().storeUint(0, 1).endCell().beginParse();
        if (comment) {
            const commentCell = beginCell()
                .storeUint(0, 32)  // text comment op
                .storeStringTail(comment)
                .endCell();
            forwardPayload = beginCell()
                .storeUint(1, 1)
                .storeRef(commentCell)
                .endCell()
                .beginParse();
        }

        // Тело сообщения Transfer (TEP-74)
        const body = beginCell()
            .storeUint(0x0f8a7ea5, 32)           // op::transfer
            .storeUint(BigInt(Date.now()), 64)     // query_id
            .storeCoins(amount)                    // amount
            .storeAddress(Address.parse(recipientAddress))  // destination
            .storeAddress(Address.parse(tonConnectUI.account!.address)) // response_address
            .storeBit(false)                       // no custom_payload
            .storeCoins(toNano('0.000000001'))     // forward_amount (минимум для нотификации)
            .storeBit(false)                       // inline forward_payload
            .endCell();

        await tonConnectUI.sendTransaction({
            validUntil: Math.floor(Date.now() / 1000) + 300,
            messages: [
                {
                    address: jettonWalletAddress,
                    amount: toNano('0.05').toString(), // 0.05 TON на газ
                    payload: body.toBoc().toString('base64')
                }
            ]
        });
    };

    return { transferJetton };
}
```

### Получение адреса Jetton Wallet

```typescript
import { Address, TonClient4 } from '@ton/ton';

async function getJettonWalletAddress(
    client: TonClient4,
    jettonMasterAddress: string,
    ownerAddress: string
): Promise<string> {
    const master = Address.parse(jettonMasterAddress);
    const owner = Address.parse(ownerAddress);

    // Вызываем get-метод get_wallet_address на мастер-контракте
    const result = await client.runMethod(master, 'get_wallet_address', [
        {
            type: 'slice',
            cell: beginCell().storeAddress(owner).endCell()
        }
    ]);

    const walletAddress = result.reader.readAddress();
    return walletAddress.toString();
}

async function getJettonBalance(
    client: TonClient4,
    jettonWalletAddress: string
): Promise<bigint> {
    const wallet = Address.parse(jettonWalletAddress);

    try {
        const result = await client.runMethod(wallet, 'get_wallet_data', []);
        return result.reader.readBigNumber(); // balance
    } catch {
        return 0n; // кошелёк не существует = баланс 0
    }
}
```

---

## Чтение метаданных Jetton

### Стандарт метаданных (TEP-64)

```typescript
import { Address, Cell, Slice } from '@ton/core';

interface JettonMetadata {
    name: string;
    description?: string;
    symbol: string;
    decimals: number;
    image?: string;
    imageData?: string;
}

function buildJettonContent(meta: JettonMetadata): Cell {
    // Off-chain metadata (IPFS или HTTP URL)
    // Префикс 0x01 = off-chain
    const contentUrl = `https://example.com/token-meta.json`;

    return beginCell()
        .storeUint(0x01, 8)  // off-chain flag
        .storeStringTail(contentUrl)
        .endCell();
}

// Парсинг метаданных из контракта
async function getJettonData(client: TonClient4, masterAddress: string) {
    const master = Address.parse(masterAddress);
    const result = await client.runMethod(master, 'get_jetton_data', []);

    const totalSupply = result.reader.readBigNumber();
    const mintable = result.reader.readBoolean();
    const adminAddress = result.reader.readAddressOpt();
    const contentCell = result.reader.readCell();
    const walletCode = result.reader.readCell();

    // Парсим content cell
    const cs = contentCell.beginParse();
    const contentType = cs.loadUint(8);

    if (contentType === 0x01) {
        // Off-chain: читаем URL
        const url = cs.loadStringTail();
        const metaResponse = await fetch(url);
        const meta: JettonMetadata = await metaResponse.json();
        return { totalSupply, mintable, adminAddress, meta };
    }

    // On-chain (0x00): парсим Snake-encoded данные
    // ... более сложный парсинг
}
```

---

## Сжигание токенов

```typescript
async function burnJettons(
    tonConnectUI: TonConnectUI,
    jettonWalletAddress: string,
    amount: bigint
) {
    const body = beginCell()
        .storeUint(0x595f07bc, 32)  // op::burn
        .storeUint(BigInt(Date.now()), 64)  // query_id
        .storeCoins(amount)
        .storeAddress(Address.parse(tonConnectUI.account!.address))  // response_address
        .storeBit(false)  // no custom_payload
        .endCell();

    await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 300,
        messages: [
            {
                address: jettonWalletAddress,
                amount: toNano('0.05').toString(),
                payload: body.toBoc().toString('base64')
            }
        ]
    });
}
```

---

## Хук для работы с Jetton в React

```typescript
import { useState, useEffect } from 'react';
import { useTonConnectUI, useTonAddress } from '@tonconnect/ui-react';
import { Address, beginCell, toNano } from '@ton/core';
import { TonClient4 } from '@ton/ton';

const JETTON_MASTER = 'EQC...'; // адрес мастер-контракта
const DECIMALS = 9;

export function useJetton(jettonMasterAddress: string) {
    const userAddress = useTonAddress();
    const [tonConnectUI] = useTonConnectUI();
    const [balance, setBalance] = useState<bigint>(0n);
    const [walletAddress, setWalletAddress] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const client = new TonClient4({ endpoint: 'https://mainnet-v4.tonhubapi.com' });

    useEffect(() => {
        if (!userAddress) return;

        const fetchBalance = async () => {
            try {
                // 1. Получаем адрес кошелька
                const wAddr = await getJettonWalletAddress(
                    client, jettonMasterAddress, userAddress
                );
                setWalletAddress(wAddr);

                // 2. Получаем баланс
                const bal = await getJettonBalance(client, wAddr);
                setBalance(bal);
            } catch (err) {
                console.error('Failed to fetch jetton balance:', err);
                setBalance(0n);
            }
        };

        fetchBalance();
        const interval = setInterval(fetchBalance, 10000);
        return () => clearInterval(interval);
    }, [userAddress, jettonMasterAddress]);

    const transfer = async (to: string, amount: bigint) => {
        if (!walletAddress) throw new Error('No wallet address');
        setLoading(true);
        try {
            await transferJetton(tonConnectUI, walletAddress, to, amount);
        } finally {
            setLoading(false);
        }
    };

    return {
        balance,
        balanceFormatted: Number(balance) / 10 ** DECIMALS,
        walletAddress,
        transfer,
        loading
    };
}
```

---

## Распространённые ошибки

### 1. Неверный адрес для перевода

**Ошибка**: Отправка на адрес Jetton Master вместо Jetton Wallet.

```typescript
// НЕПРАВИЛЬНО: отправляем на мастер-контракт
const wrongTarget = JETTON_MASTER_ADDRESS;

// ПРАВИЛЬНО: сначала получаем адрес кошелька пользователя
const correctTarget = await getJettonWalletAddress(client, JETTON_MASTER, userAddress);
```

### 2. Недостаточный газ

Jetton transfer требует минимум **0.05-0.1 TON** для покрытия всей цепочки транзакций.

```typescript
// НЕПРАВИЛЬНО: мало газа
amount: toNano('0.01').toString()

// ПРАВИЛЬНО: достаточно газа
amount: toNano('0.1').toString()
```

### 3. Игнорирование decimals

```typescript
// НЕПРАВИЛЬНО: отправляем 100 вместо 100 токенов
const amount = 100n;

// ПРАВИЛЬНО: учитываем decimals (9 знаков)
const DECIMALS = 9;
const amount = BigInt(100) * BigInt(10 ** DECIMALS); // 100 * 10^9
```

### 4. Не проверяем существование кошелька

```typescript
// Кошелёк может не существовать (пользователь ещё не получал этот токен)
try {
    const result = await client.runMethod(walletAddr, 'get_wallet_data', []);
    balance = result.reader.readBigNumber();
} catch {
    balance = 0n; // кошелёк не задеплоен = баланс 0
}
```

### 5. Отсутствие forward_amount при DEX-интеграции

При отправке токенов на смарт-контракт (DEX, стейкинг) **обязательно** нужен `forward_amount > 0`, иначе контракт не получит нотификацию.

```typescript
const body = beginCell()
    .storeUint(0x0f8a7ea5, 32)
    .storeUint(queryId, 64)
    .storeCoins(amount)
    .storeAddress(dexPoolAddress)        // destination
    .storeAddress(userAddress)           // response_address
    .storeBit(false)
    .storeCoins(toNano('0.000000001'))   // forward_amount ОБЯЗАТЕЛЕН!
    .storeBit(true)                      // inline forward_payload
    .storeRef(customPayloadForDex)       // payload для DEX
    .endCell();
```

---

## Существующие стандартные контракты

Официальные имплементации для продакшна:

- [ton-blockchain/token-contract](https://github.com/ton-blockchain/token-contract) — официальный FunC
- [tact-lang/tact](https://github.com/tact-lang/tact/tree/main/examples/jetton) — пример на Tact
- [holytrade/jetton](https://github.com/HipoFinance/driver) — продвинутые паттерны

---

## Дополнительные ресурсы

- [TEP-74 Specification](https://github.com/ton-blockchain/TEPs/blob/master/text/0074-jettons-standard.md)
- [TEP-64 Token Data](https://github.com/ton-blockchain/TEPs/blob/master/text/0064-token-data-standard.md)
- [TON Jetton Processing Guide](https://docs.ton.org/develop/dapps/asset-processing/jettons)
- [Tonscan Jetton Explorer](https://tonscan.org/jettons)
