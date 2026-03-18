# TON Connect: Продвинутые паттерны

## Обзор продвинутых возможностей

Базовая интеграция TON Connect позволяет подключать кошелёк и отправлять простые TON-переводы. Продвинутые возможности включают:

- Взаимодействие со смарт-контрактами
- Чтение состояния контрактов (get-методы)
- Сложные транзакции с несколькими сообщениями
- Jetton и NFT переводы
- TON Proof (аутентификация через подпись кошелька)
- Оценка газа
- Поддержка нескольких кошельков

---

## Чтение состояния контракта (Get Methods)

Get-методы не создают транзакций и не требуют кошелька — это чистые read-only вызовы к узлу.

### Через TonClient4

```typescript
import { TonClient4 } from '@ton/ton';
import { Address } from '@ton/core';

const client = new TonClient4({
    endpoint: 'https://mainnet-v4.tonhubapi.com',
    // или для testnet:
    // endpoint: 'https://testnet-v4.tonhubapi.com'
});

// Простой get-метод: возвращает одно число
async function getCounter(contractAddress: string): Promise<bigint> {
    const addr = Address.parse(contractAddress);
    const result = await client.runMethod(addr, 'get_counter', []);
    return result.reader.readBigNumber();
}

// Get-метод с параметром
async function getJettonWallet(
    masterAddress: string,
    ownerAddress: string
): Promise<string> {
    const result = await client.runMethod(
        Address.parse(masterAddress),
        'get_wallet_address',
        [
            {
                type: 'slice',
                cell: beginCell()
                    .storeAddress(Address.parse(ownerAddress))
                    .endCell()
            }
        ]
    );
    return result.reader.readAddress().toString();
}

// Get-метод возвращающий несколько значений
async function getJettonData(masterAddress: string) {
    const result = await client.runMethod(
        Address.parse(masterAddress),
        'get_jetton_data',
        []
    );

    const totalSupply = result.reader.readBigNumber();
    const mintable = result.reader.readBoolean();
    const adminAddress = result.reader.readAddressOpt();
    const contentCell = result.reader.readCell();
    const walletCode = result.reader.readCell();

    return { totalSupply, mintable, adminAddress, contentCell, walletCode };
}
```

### Кастомный хук для get-методов

```typescript
import { useState, useEffect, useCallback } from 'react';
import { TonClient4 } from '@ton/ton';
import { Address, TupleReader } from '@ton/core';

type GetMethodResult<T> = {
    data: T | null;
    loading: boolean;
    error: Error | null;
    refetch: () => void;
};

function useGetMethod<T>(
    contractAddress: string | null,
    methodName: string,
    args: any[],
    parser: (reader: TupleReader) => T,
    deps: any[] = []
): GetMethodResult<T> {
    const [data, setData] = useState<T | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<Error | null>(null);

    const client = new TonClient4({ endpoint: 'https://mainnet-v4.tonhubapi.com' });

    const fetch = useCallback(async () => {
        if (!contractAddress) return;

        setLoading(true);
        setError(null);

        try {
            const result = await client.runMethod(
                Address.parse(contractAddress),
                methodName,
                args
            );
            setData(parser(result.reader));
        } catch (err) {
            setError(err instanceof Error ? err : new Error(String(err)));
        } finally {
            setLoading(false);
        }
    }, [contractAddress, methodName, ...deps]);

    useEffect(() => {
        fetch();
    }, [fetch]);

    return { data, loading, error, refetch: fetch };
}

// Использование
function CounterDisplay({ contractAddress }: { contractAddress: string }) {
    const { data: counter, loading, error, refetch } = useGetMethod(
        contractAddress,
        'get_counter',
        [],
        (reader) => reader.readBigNumber()
    );

    if (loading) return <span>Loading...</span>;
    if (error) return <span>Error: {error.message}</span>;

    return (
        <div>
            <span>Counter: {counter?.toString()}</span>
            <button onClick={refetch}>Refresh</button>
        </div>
    );
}
```

---

## Отправка сложных транзакций

### Несколько сообщений в одной транзакции

TonConnect позволяет отправить до **4 сообщений** в одной транзакции кошелька:

```typescript
import { useTonConnectUI } from '@tonconnect/ui-react';
import { beginCell, toNano, Address } from '@ton/core';

function useMultiMessage() {
    const [tonConnectUI] = useTonConnectUI();

    // Отправка нескольких сообщений одновременно
    const sendMultiple = async (messages: Array<{
        to: string;
        value: string;
        payload?: string;
    }>) => {
        if (messages.length > 4) {
            throw new Error('TON wallet supports max 4 messages per transaction');
        }

        await tonConnectUI.sendTransaction({
            validUntil: Math.floor(Date.now() / 1000) + 300,
            messages
        });
    };

    // Пример: минт NFT + отправка уведомления
    const mintAndNotify = async (
        collectionAddress: string,
        notifyAddress: string,
        itemIndex: number
    ) => {
        const mintBody = beginCell()
            .storeUint(1, 32)          // op::mint
            .storeUint(0, 64)
            .storeUint(itemIndex, 64)
            .storeCoins(toNano('0.03'))
            .storeRef(beginCell()
                .storeAddress(Address.parse(tonConnectUI.account!.address))
                .storeRef(beginCell().endCell())
                .endCell())
            .endCell();

        const notifyBody = beginCell()
            .storeUint(0, 32)  // text comment
            .storeStringTail(`Minted NFT #${itemIndex}`)
            .endCell();

        await tonConnectUI.sendTransaction({
            validUntil: Math.floor(Date.now() / 1000) + 300,
            messages: [
                {
                    address: collectionAddress,
                    amount: toNano('0.08').toString(),
                    payload: mintBody.toBoc().toString('base64')
                },
                {
                    address: notifyAddress,
                    amount: toNano('0.01').toString(),
                    payload: notifyBody.toBoc().toString('base64')
                }
            ]
        });
    };

    return { sendMultiple, mintAndNotify };
}
```

### Транзакция с stateInit (деплой)

```typescript
import { beginCell, Cell, contractAddress, StateInit } from '@ton/core';

async function deployContract(
    tonConnectUI: TonConnectUI,
    code: Cell,
    data: Cell,
    value: bigint,
    body?: Cell
) {
    const stateInit: StateInit = { code, data };
    const contractAddr = contractAddress(0, stateInit);

    // Сериализуем StateInit
    const stateInitCell = beginCell()
        .storeWritable(stateInit)
        .endCell();

    await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 300,
        messages: [
            {
                address: contractAddr.toString(),
                amount: value.toString(),
                stateInit: stateInitCell.toBoc().toString('base64'),
                payload: body ? body.toBoc().toString('base64') : undefined
            }
        ]
    });

    return contractAddr;
}
```

---

## Jetton-переводы через TonConnect

### Полный хелпер для Jetton операций

```typescript
import { useTonConnectUI, useTonAddress } from '@tonconnect/ui-react';
import { beginCell, Address, toNano } from '@ton/core';
import { TonClient4 } from '@ton/ton';

export class JettonHelper {
    constructor(
        private client: TonClient4,
        private tonConnectUI: TonConnectUI
    ) {}

    // Получить адрес Jetton Wallet пользователя
    async getWalletAddress(jettonMaster: string, owner: string): Promise<string> {
        const result = await this.client.runMethod(
            Address.parse(jettonMaster),
            'get_wallet_address',
            [{
                type: 'slice',
                cell: beginCell()
                    .storeAddress(Address.parse(owner))
                    .endCell()
            }]
        );
        return result.reader.readAddress().toString();
    }

    // Получить баланс Jetton Wallet
    async getBalance(walletAddress: string): Promise<bigint> {
        try {
            const result = await this.client.runMethod(
                Address.parse(walletAddress),
                'get_wallet_data',
                []
            );
            return result.reader.readBigNumber();
        } catch {
            return 0n;
        }
    }

    // Перевод Jetton
    async transfer(params: {
        jettonMaster: string;
        recipient: string;
        amount: bigint;
        forwardAmount?: bigint;
        forwardPayload?: Cell;
        comment?: string;
        gasAmount?: bigint;
    }): Promise<void> {
        const sender = this.tonConnectUI.account?.address;
        if (!sender) throw new Error('Wallet not connected');

        const walletAddress = await this.getWalletAddress(params.jettonMaster, sender);

        let forwardPayload = beginCell().endCell();

        if (params.comment) {
            forwardPayload = beginCell()
                .storeUint(0, 32)
                .storeStringTail(params.comment)
                .endCell();
        } else if (params.forwardPayload) {
            forwardPayload = params.forwardPayload;
        }

        const body = beginCell()
            .storeUint(0x0f8a7ea5, 32)              // op::transfer
            .storeUint(Date.now(), 64)               // query_id
            .storeCoins(params.amount)               // amount
            .storeAddress(Address.parse(params.recipient)) // destination
            .storeAddress(Address.parse(sender))    // response_address
            .storeBit(false)                         // no custom_payload
            .storeCoins(params.forwardAmount ?? toNano('0.000000001'))
            .storeBit(false)                         // inline forward_payload
            .endCell();

        await this.tonConnectUI.sendTransaction({
            validUntil: Math.floor(Date.now() / 1000) + 300,
            messages: [{
                address: walletAddress,
                amount: (params.gasAmount ?? toNano('0.05')).toString(),
                payload: body.toBoc().toString('base64')
            }]
        });
    }

    // Сжигание Jetton
    async burn(params: {
        jettonMaster: string;
        amount: bigint;
        gasAmount?: bigint;
    }): Promise<void> {
        const sender = this.tonConnectUI.account?.address;
        if (!sender) throw new Error('Wallet not connected');

        const walletAddress = await this.getWalletAddress(params.jettonMaster, sender);

        const body = beginCell()
            .storeUint(0x595f07bc, 32)  // op::burn
            .storeUint(Date.now(), 64)
            .storeCoins(params.amount)
            .storeAddress(Address.parse(sender))
            .storeBit(false)
            .endCell();

        await this.tonConnectUI.sendTransaction({
            validUntil: Math.floor(Date.now() / 1000) + 300,
            messages: [{
                address: walletAddress,
                amount: (params.gasAmount ?? toNano('0.05')).toString(),
                payload: body.toBoc().toString('base64')
            }]
        });
    }
}

// React hook
export function useJettonHelper(jettonMasterAddress: string) {
    const [tonConnectUI] = useTonConnectUI();
    const userAddress = useTonAddress();

    const client = new TonClient4({ endpoint: 'https://mainnet-v4.tonhubapi.com' });
    const helper = new JettonHelper(client, tonConnectUI);

    const [balance, setBalance] = useState<bigint>(0n);
    const [walletAddress, setWalletAddress] = useState<string | null>(null);

    useEffect(() => {
        if (!userAddress) return;

        const load = async () => {
            const addr = await helper.getWalletAddress(jettonMasterAddress, userAddress);
            setWalletAddress(addr);
            setBalance(await helper.getBalance(addr));
        };

        load();
        const timer = setInterval(load, 15_000);
        return () => clearInterval(timer);
    }, [userAddress, jettonMasterAddress]);

    return {
        balance,
        walletAddress,
        transfer: (recipient: string, amount: bigint, comment?: string) =>
            helper.transfer({ jettonMaster: jettonMasterAddress, recipient, amount, comment }),
        burn: (amount: bigint) =>
            helper.burn({ jettonMaster: jettonMasterAddress, amount })
    };
}
```

---

## NFT-переводы через TonConnect

```typescript
import { beginCell, Address, toNano } from '@ton/core';

export function useNftOperations() {
    const [tonConnectUI] = useTonConnectUI();
    const userAddress = useTonAddress();

    const transferNft = async (
        nftAddress: string,
        newOwner: string,
        forwardPayload?: Cell,
        gasAmount: bigint = toNano('0.05')
    ) => {
        if (!userAddress) throw new Error('Wallet not connected');

        const body = beginCell()
            .storeUint(0x5fcc3d14, 32)              // op::transfer
            .storeUint(Date.now(), 64)               // query_id
            .storeAddress(Address.parse(newOwner))   // new_owner
            .storeAddress(Address.parse(userAddress)) // response_destination
            .storeBit(false)                          // no custom_payload
            .storeCoins(forwardPayload ? toNano('0.01') : 0n) // forward_amount
            .storeBit(forwardPayload ? true : false)  // forward_payload exists
            ...(forwardPayload ? [forwardPayload] : [])
            .endCell();

        await tonConnectUI.sendTransaction({
            validUntil: Math.floor(Date.now() / 1000) + 300,
            messages: [{
                address: nftAddress,
                amount: gasAmount.toString(),
                payload: body.toBoc().toString('base64')
            }]
        });
    };

    // Получить данные NFT для верификации
    const getNftOwner = async (nftAddress: string): Promise<string | null> => {
        const client = new TonClient4({ endpoint: 'https://mainnet-v4.tonhubapi.com' });
        try {
            const result = await client.runMethod(
                Address.parse(nftAddress),
                'get_nft_data',
                []
            );
            result.reader.readBoolean();  // initialized
            result.reader.readNumber();   // index
            result.reader.readAddress();  // collection
            const owner = result.reader.readAddressOpt();
            return owner?.toString() ?? null;
        } catch {
            return null;
        }
    };

    return { transferNft, getNftOwner };
}
```

---

## TON Proof: Аутентификация через кошелёк

TON Proof — механизм аутентификации, при котором пользователь подписывает специальное сообщение своим приватным ключом. Сервер может верифицировать подпись и убедиться, что пользователь действительно владеет кошельком.

### Frontend: Запрос TON Proof

```typescript
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { useEffect, useCallback } from 'react';

const BACKEND_URL = 'https://api.yourapp.com';

function useTonProofAuth() {
    const [tonConnectUI] = useTonConnectUI();
    const wallet = useTonWallet();

    // Устанавливаем payload для TON Proof при инициализации
    useEffect(() => {
        tonConnectUI.setConnectRequestParameters({
            state: 'loading'
        });

        // Получаем challenge от сервера
        fetch(`${BACKEND_URL}/auth/challenge`)
            .then(r => r.json())
            .then(data => {
                tonConnectUI.setConnectRequestParameters({
                    state: 'ready',
                    value: {
                        tonProof: data.payload  // challenge строка от сервера
                    }
                });
            })
            .catch(() => {
                tonConnectUI.setConnectRequestParameters(null);
            });
    }, []);

    // Верифицируем TON Proof после подключения
    useEffect(() => {
        if (!wallet) return;

        if (wallet.connectItems?.tonProof &&
            'proof' in wallet.connectItems.tonProof) {

            const proof = wallet.connectItems.tonProof.proof;

            // Отправляем доказательство на сервер
            verifyProofOnBackend({
                address: wallet.account.address,
                network: wallet.account.chain,
                proof: {
                    timestamp: proof.timestamp,
                    domain: proof.domain,
                    payload: proof.payload,
                    signature: proof.signature,
                    stateInit: wallet.account.walletStateInit
                }
            });
        }
    }, [wallet]);

    const verifyProofOnBackend = async (data: {
        address: string;
        network: string;
        proof: {
            timestamp: number;
            domain: { lengthBytes: number; value: string };
            payload: string;
            signature: string;
            stateInit?: string;
        };
    }) => {
        const response = await fetch(`${BACKEND_URL}/auth/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });

        if (response.ok) {
            const { token } = await response.json();
            localStorage.setItem('auth_token', token);
            console.log('Successfully authenticated!');
        }
    };
}
```

### Backend: Верификация TON Proof

```typescript
import { Address, Cell, contractAddress, loadStateInit } from '@ton/core';
import { TonClient4 } from '@ton/ton';
import nacl from 'tweetnacl';
import crypto from 'crypto';

const TON_PROOF_PREFIX = 'ton-proof-item-v2/';
const TON_CONNECT_PREFIX = 'ton-connect';

interface TonProofPayload {
    address: string;
    network: '-239' | '-3'; // -239 mainnet, -3 testnet
    proof: {
        timestamp: number;
        domain: { lengthBytes: number; value: string };
        payload: string;
        signature: string;
        stateInit?: string;
    };
}

async function verifyTonProof(data: TonProofPayload): Promise<boolean> {
    const { address, network, proof } = data;

    // 1. Проверяем время (не старше 5 минут)
    const now = Math.floor(Date.now() / 1000);
    if (Math.abs(now - proof.timestamp) > 300) {
        console.log('Proof expired');
        return false;
    }

    // 2. Проверяем домен
    const expectedDomain = process.env.APP_DOMAIN!;
    if (proof.domain.value !== expectedDomain) {
        console.log('Invalid domain');
        return false;
    }

    // 3. Получаем публичный ключ кошелька
    const parsedAddress = Address.parse(address);
    const client = new TonClient4({
        endpoint: network === '-239'
            ? 'https://mainnet-v4.tonhubapi.com'
            : 'https://testnet-v4.tonhubapi.com'
    });

    let publicKey: Buffer;

    try {
        // Пробуем получить публичный ключ из контракта
        const result = await client.runMethod(parsedAddress, 'get_public_key', []);
        const pubkeyInt = result.reader.readBigNumber();
        publicKey = Buffer.from(pubkeyInt.toString(16).padStart(64, '0'), 'hex');
    } catch {
        // Кошелёк ещё не деплоен, получаем ключ из stateInit
        if (!proof.stateInit) {
            console.log('No stateInit for undeployed wallet');
            return false;
        }

        const stateInitCell = Cell.fromBase64(proof.stateInit);
        const stateInit = loadStateInit(stateInitCell.beginParse());

        // Вычисляем адрес из stateInit и сравниваем
        const computedAddress = contractAddress(parsedAddress.workChain, stateInit);
        if (!computedAddress.equals(parsedAddress)) {
            console.log('StateInit address mismatch');
            return false;
        }

        // Извлекаем публичный ключ из данных кошелька
        const data = stateInit.data!.beginParse();
        data.loadUint(32); // seqno
        data.loadUint(32); // subwallet_id (или другое)
        publicKey = Buffer.from(data.loadBuffer(32));
    }

    // 4. Формируем сообщение для верификации
    const wc = BigInt(parsedAddress.workChain);
    const addrHash = parsedAddress.hash;

    // ton-proof-item-v2/ || workchain || address_hash || domain_length || domain || timestamp || payload
    const message = Buffer.concat([
        Buffer.from(TON_PROOF_PREFIX),
        Buffer.alloc(4),  // workchain as int32 LE
        addrHash,
        Buffer.alloc(4),  // domain length as uint32 LE
        Buffer.from(proof.domain.value),
        Buffer.alloc(8),  // timestamp as uint64 LE
        Buffer.from(proof.payload)
    ]);

    // Записываем числа в little-endian
    message.writeInt32LE(Number(wc), TON_PROOF_PREFIX.length);
    message.writeUInt32LE(proof.domain.lengthBytes, TON_PROOF_PREFIX.length + 4 + 32);
    message.writeBigUInt64LE(BigInt(proof.timestamp), TON_PROOF_PREFIX.length + 4 + 32 + 4 + proof.domain.lengthBytes);

    // 5. Формируем финальное сообщение (с prefixами)
    const msgHash = crypto.createHash('sha256').update(message).digest();
    const finalMsg = Buffer.concat([
        Buffer.from([0xff, 0xff]),
        Buffer.from(TON_CONNECT_PREFIX),
        msgHash
    ]);
    const finalHash = crypto.createHash('sha256').update(finalMsg).digest();

    // 6. Верифицируем подпись Ed25519
    const signature = Buffer.from(proof.signature, 'base64');
    const isValid = nacl.sign.detached.verify(
        finalHash,
        signature,
        publicKey
    );

    return isValid;
}
```

---

## Оценка комиссий и Gas

### Эмуляция транзакции

```typescript
import { TonClient4 } from '@ton/ton';
import { beginCell, Address, toNano } from '@ton/core';

async function estimateTransactionFee(
    contractAddress: string,
    message: Cell,
    value: bigint
): Promise<{ totalFee: bigint; gasUsed: bigint; success: boolean }> {
    const client = new TonClient4({ endpoint: 'https://mainnet-v4.tonhubapi.com' });

    try {
        // Используем эмуляцию через API
        const response = await fetch('https://mainnet-v4.tonhubapi.com/block/latest', {});
        const blockData = await response.json();

        const emulateResult = await fetch(
            `https://mainnet-v4.tonhubapi.com/block/${blockData.last.seqno}/account/tx/emulate`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    boc: message.toBoc().toString('base64')
                })
            }
        );

        const result = await emulateResult.json();

        return {
            totalFee: BigInt(result.transaction?.totalFees?.coins ?? 0),
            gasUsed: BigInt(result.transaction?.description?.computePhase?.gasUsed ?? 0),
            success: result.transaction?.description?.computePhase?.success ?? false
        };
    } catch (err) {
        console.error('Emulation failed:', err);
        return { totalFee: 0n, gasUsed: 0n, success: false };
    }
}

// Компонент для отображения оценки газа
function TransactionPreview({
    contractAddress,
    message,
    value
}: {
    contractAddress: string;
    message: Cell;
    value: bigint;
}) {
    const [estimate, setEstimate] = useState<{
        fee: bigint;
        success: boolean;
    } | null>(null);

    useEffect(() => {
        estimateTransactionFee(contractAddress, message, value)
            .then(result => setEstimate({
                fee: result.totalFee,
                success: result.success
            }));
    }, [contractAddress]);

    if (!estimate) return <span>Estimating fees...</span>;

    return (
        <div>
            <div>Status: {estimate.success ? '✓ Will succeed' : '✗ Will fail'}</div>
            <div>Fee: ~{Number(estimate.fee) / 1e9} TON</div>
        </div>
    );
}
```

---

## Обработка ошибок и восстановление

### Типы ошибок TonConnect

```typescript
import { TonConnectError } from '@tonconnect/ui-react';

type TonConnectErrorCode =
    | 100  // Unknown error
    | 200  // Bad request payload
    | 300  // Unknown app
    | 400  // User rejects action
    | 500  // Method not supported

async function sendWithErrorHandling(
    tonConnectUI: TonConnectUI,
    transaction: SendTransactionRequest
): Promise<{ success: boolean; error?: string; boc?: string }> {
    try {
        const result = await tonConnectUI.sendTransaction(transaction);
        return {
            success: true,
            boc: result.boc  // base64 BOC транзакции
        };
    } catch (err) {
        if (err instanceof TonConnectError) {
            switch (err.code) {
                case 400:
                    return { success: false, error: 'User rejected the transaction' };
                case 300:
                    return { success: false, error: 'App not recognized by wallet' };
                default:
                    return { success: false, error: `TonConnect error: ${err.message}` };
            }
        }

        return { success: false, error: `Unknown error: ${String(err)}` };
    }
}

// Ожидание подтверждения транзакции
async function waitForTransaction(
    client: TonClient4,
    boc: string,
    timeout = 30_000
): Promise<boolean> {
    const cell = Cell.fromBase64(boc);
    const txHash = cell.hash().toString('hex');

    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
        // Проверяем через TonCenter API
        const response = await fetch(
            `https://toncenter.com/api/v2/getTransactions?address=...&limit=10`
        );
        const data = await response.json();

        const found = data.result?.some(
            (tx: any) => tx.transaction_id?.hash === txHash
        );

        if (found) return true;

        await new Promise(resolve => setTimeout(resolve, 2000));
    }

    return false;
}
```

### Toast-уведомления для транзакций

```tsx
import { useCallback } from 'react';
import { useTonConnectUI } from '@tonconnect/ui-react';
import toast from 'react-hot-toast';

export function useTransaction() {
    const [tonConnectUI] = useTonConnectUI();

    const sendTransaction = useCallback(async (
        params: {
            messages: Array<{ address: string; amount: string; payload?: string }>;
            description?: string;
        }
    ) => {
        const toastId = toast.loading(
            params.description ?? 'Подтвердите транзакцию в кошельке...'
        );

        try {
            const result = await tonConnectUI.sendTransaction({
                validUntil: Math.floor(Date.now() / 1000) + 300,
                messages: params.messages
            });

            toast.success('Транзакция отправлена!', { id: toastId });

            // Ссылка на explorer
            const hash = Cell.fromBase64(result.boc).hash().toString('hex');
            console.log(`https://tonviewer.com/transaction/${hash}`);

            return result;
        } catch (err: any) {
            if (err?.code === 400) {
                toast.dismiss(toastId);
                // Пользователь отклонил — не показываем ошибку
                return null;
            }

            toast.error(
                `Ошибка: ${err?.message ?? 'Неизвестная ошибка'}`,
                { id: toastId }
            );
            return null;
        }
    }, [tonConnectUI]);

    return { sendTransaction };
}
```

---

## Поддержка нескольких кошельков

```tsx
import {
    useTonConnectUI,
    useTonWallet,
    useTonAddress,
    WalletInfo
} from '@tonconnect/ui-react';
import { useState } from 'react';

// Список поддерживаемых кошельков
const SUPPORTED_WALLETS = [
    'telegram-wallet',    // Wallet в Telegram
    'tonkeeper',          // Tonkeeper
    'mytonwallet',        // MyTonWallet
    'tonhub',             // Tonhub
];

function WalletSelector() {
    const [tonConnectUI] = useTonConnectUI();
    const wallet = useTonWallet();
    const [wallets, setWallets] = useState<WalletInfo[]>([]);

    useEffect(() => {
        tonConnectUI.getWallets().then(setWallets);
    }, []);

    if (wallet) {
        return (
            <div>
                <span>Connected: {wallet.name}</span>
                <span>{wallet.account.address.slice(0, 6)}...{wallet.account.address.slice(-4)}</span>
                <button onClick={() => tonConnectUI.disconnect()}>
                    Disconnect
                </button>
            </div>
        );
    }

    return (
        <div>
            {wallets
                .filter(w => SUPPORTED_WALLETS.includes(w.appName))
                .map(w => (
                    <button
                        key={w.appName}
                        onClick={() => tonConnectUI.openModal()}
                    >
                        <img src={w.imageUrl} alt={w.name} width={24} />
                        {w.name}
                    </button>
                ))}
            <button onClick={() => tonConnectUI.openModal()}>
                All Wallets
            </button>
        </div>
    );
}

// Определение типа подключённого кошелька
function getWalletType(wallet: ReturnType<typeof useTonWallet>) {
    if (!wallet) return null;

    // Встроенный в Telegram
    if (wallet.appName === 'telegram-wallet') {
        return 'telegram';
    }

    // Расширение браузера (injected)
    if ('injected' in wallet) {
        return 'extension';
    }

    // Мобильное приложение через deeplink
    return 'mobile';
}
```

---

## TonConnect Bridge Protocol

TonConnect использует протокол моста для связи dApp с мобильными кошельками.

### Схема работы

```
dApp (браузер)          Bridge Server          Wallet App
      │                      │                      │
      │──── subscribe ───────▶                      │
      │     (sessionId)       │                     │
      │                      │                      │
      │──── request ─────────▶                      │
      │     (encrypted msg)   │──── push notify ───▶│
      │                      │                      │
      │                      │◀───── response ──────│
      │◀──── response ────────│                      │
      │     (encrypted)       │                      │
```

### Кастомная конфигурация TonConnect

```typescript
import { TonConnectUI } from '@tonconnect/ui';

const tonConnectUI = new TonConnectUI({
    manifestUrl: 'https://yourapp.com/tonconnect-manifest.json',

    // Кастомный UI
    uiPreferences: {
        theme: 'SYSTEM', // 'DARK' | 'LIGHT' | 'SYSTEM'
        colorsSet: {
            [THEME.DARK]: {
                connectButton: {
                    background: '#7B61FF'
                }
            }
        }
    },

    // Актуальные кошельки (фильтрация)
    walletsListConfiguration: {
        includeWallets: [
            {
                appName: 'myCustomWallet',
                name: 'Custom Wallet',
                imageUrl: 'https://...',
                aboutUrl: 'https://...',
                universalLink: 'https://wallet.example.com/ton-connect',
                bridgeUrl: 'https://bridge.example.com/bridge',
                platforms: ['ios', 'android', 'chrome', 'firefox', 'safari']
            }
        ]
    }
});
```

### Manifest файл

```json
{
    "url": "https://yourapp.com",
    "name": "Your dApp Name",
    "iconUrl": "https://yourapp.com/icon.png",
    "termsOfUseUrl": "https://yourapp.com/terms",
    "privacyPolicyUrl": "https://yourapp.com/privacy"
}
```

---

## Реактивная синхронизация состояния

```typescript
import { useTonConnectUI, useTonWallet, useTonAddress } from '@tonconnect/ui-react';
import { useEffect, useState, createContext, useContext } from 'react';

interface WalletState {
    isConnected: boolean;
    address: string | null;
    balance: bigint;
    network: 'mainnet' | 'testnet' | null;
    walletName: string | null;
}

const WalletContext = createContext<WalletState & {
    connect: () => void;
    disconnect: () => void;
}>({
    isConnected: false,
    address: null,
    balance: 0n,
    network: null,
    walletName: null,
    connect: () => {},
    disconnect: () => {}
});

export function WalletProvider({ children }: { children: React.ReactNode }) {
    const [tonConnectUI] = useTonConnectUI();
    const wallet = useTonWallet();
    const address = useTonAddress();
    const [balance, setBalance] = useState<bigint>(0n);

    const network = wallet?.account?.chain === '-239' ? 'mainnet'
        : wallet?.account?.chain === '-3' ? 'testnet' : null;

    useEffect(() => {
        if (!address) {
            setBalance(0n);
            return;
        }

        const client = new TonClient4({
            endpoint: network === 'mainnet'
                ? 'https://mainnet-v4.tonhubapi.com'
                : 'https://testnet-v4.tonhubapi.com'
        });

        const fetchBalance = async () => {
            try {
                const account = await client.getAccount(
                    (await client.getLastBlock()).last.seqno,
                    Address.parse(address)
                );
                setBalance(BigInt(account.account.balance.coins));
            } catch {
                setBalance(0n);
            }
        };

        fetchBalance();
        const timer = setInterval(fetchBalance, 15_000);
        return () => clearInterval(timer);
    }, [address, network]);

    return (
        <WalletContext.Provider value={{
            isConnected: !!wallet,
            address: address ?? null,
            balance,
            network,
            walletName: wallet?.name ?? null,
            connect: () => tonConnectUI.openModal(),
            disconnect: () => tonConnectUI.disconnect()
        }}>
            {children}
        </WalletContext.Provider>
    );
}

export const useWallet = () => useContext(WalletContext);
```

---

## Ресурсы

- [TonConnect Documentation](https://docs.ton.org/develop/dapps/ton-connect/overview)
- [TonConnect UI React](https://github.com/ton-connect/sdk/tree/main/packages/ui-react)
- [TonConnect Protocol](https://github.com/ton-connect/docs)
- [TON Proof Examples](https://github.com/ton-connect/demo-dapp-with-backend)
- [TonConnect Bridge](https://github.com/ton-connect/bridge)
- [TON SDK (@ton/ton)](https://github.com/ton-org/ton)
- [TON Core (@ton/core)](https://github.com/ton-org/ton-core)
