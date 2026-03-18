# TON Connect in Telegram Mini Apps

TON Connect is the standard protocol for connecting TON wallets (Tonkeeper, MyTonWallet, etc.) to dApps. In a TMA context, it opens the user's Telegram wallet or a connected external wallet.

---

## Installation

```bash
npm install @tonconnect/ui-react
```

---

## tonconnect-manifest.json

Create `public/tonconnect-manifest.json` — this file is **required** and must be publicly accessible at a known URL:

```json
{
  "url": "https://your-app.pages.dev",
  "name": "My TMA App",
  "iconUrl": "https://your-app.pages.dev/icon-192.png",
  "termsOfUseUrl": "https://your-app.pages.dev/terms",
  "privacyPolicyUrl": "https://your-app.pages.dev/privacy"
}
```

- `url` must be the exact origin of your deployed app
- `iconUrl` must be 180×180px or 192×192px PNG, publicly accessible
- The manifest URL you pass to `TonConnectUIProvider` should be the full URL to this file

---

## TonConnectUIProvider Setup

Wrap your app with `TonConnectUIProvider` at the root level:

```tsx
// main.tsx
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import WebApp from '@twa-dev/sdk';
import ReactDOM from 'react-dom/client';
import App from './App';

WebApp.ready();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <TonConnectUIProvider manifestUrl="https://your-app.pages.dev/tonconnect-manifest.json">
    <App />
  </TonConnectUIProvider>
);
```

---

## useTonConnectUI Hook

The main hook for interacting with TON Connect programmatically:

```tsx
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';

export function WalletButton() {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  const handleConnect = async () => {
    await tonConnectUI.openModal();
  };

  const handleDisconnect = async () => {
    await tonConnectUI.disconnect();
  };

  if (!wallet) {
    return <button onClick={handleConnect}>Connect Wallet</button>;
  }

  const address = wallet.account.address;
  const shortAddress = `${address.slice(0, 6)}...${address.slice(-4)}`;

  return (
    <div>
      <span>{shortAddress}</span>
      <button onClick={handleDisconnect}>Disconnect</button>
    </div>
  );
}
```

---

## useTonWallet Hook

Check wallet connection status:

```tsx
import { useTonWallet } from '@tonconnect/ui-react';

export function useWalletAddress(): string | null {
  const wallet = useTonWallet();
  return wallet?.account?.address ?? null;
}
```

---

## Custom useWallet Hook

A comprehensive hook combining connect, disconnect, and status:

```tsx
// hooks/useWallet.ts
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';

export function useWallet() {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  const isConnected = !!wallet;
  const address = wallet?.account?.address ?? null;
  const network = wallet?.account?.chain; // '-239' = mainnet, '-3' = testnet

  const connect = () => tonConnectUI.openModal();
  const disconnect = () => tonConnectUI.disconnect();

  return { isConnected, address, network, connect, disconnect };
}
```

---

## Wallet Connection Flow

1. User taps "Connect Wallet"
2. `tonConnectUI.openModal()` shows wallet selector
3. User picks a wallet (Tonkeeper, MyTonWallet, etc.)
4. On mobile inside Telegram, Tonkeeper opens via deep link
5. User approves connection in the wallet app
6. App returns, `useTonWallet()` now has wallet data

---

## Sending Transactions

```tsx
import { useTonConnectUI } from '@tonconnect/ui-react';
import WebApp from '@twa-dev/sdk';

export function useTransaction() {
  const [tonConnectUI] = useTonConnectUI();

  const sendTon = async (recipientAddress: string, amountNanoton: string) => {
    try {
      WebApp.MainButton.showProgress();

      const result = await tonConnectUI.sendTransaction({
        validUntil: Math.floor(Date.now() / 1000) + 600, // 10 minutes
        messages: [
          {
            address: recipientAddress,
            amount: amountNanoton, // in nanotons (1 TON = 1_000_000_000 nanotons)
          },
        ],
      });

      WebApp.MainButton.hideProgress();
      WebApp.HapticFeedback.notificationOccurred('success');
      return result;
    } catch (err) {
      WebApp.MainButton.hideProgress();
      WebApp.HapticFeedback.notificationOccurred('error');
      WebApp.showAlert(`Transaction failed: ${(err as Error).message}`);
      throw err;
    }
  };

  return { sendTon };
}
```

### Sending with custom message payload

```tsx
const result = await tonConnectUI.sendTransaction({
  validUntil: Math.floor(Date.now() / 1000) + 600,
  messages: [
    {
      address: contractAddress,
      amount: '50000000', // 0.05 TON
      payload: 'te6ccgEBAQEAAgAAAA==', // base64 encoded BOC (cell)
    },
  ],
});
```

---

## TonConnect Button Component

Use the built-in button from the library:

```tsx
import { TonConnectButton } from '@tonconnect/ui-react';

export function Header() {
  return (
    <header style={{ display: 'flex', justifyContent: 'space-between', padding: 16 }}>
      <h1>My App</h1>
      <TonConnectButton />
    </header>
  );
}
```

---

## Handling Wallet Events

```tsx
import { useTonConnectUI } from '@tonconnect/ui-react';
import { useEffect } from 'react';

export function WalletEventHandler() {
  const [tonConnectUI] = useTonConnectUI();

  useEffect(() => {
    const unsubscribe = tonConnectUI.onStatusChange((wallet) => {
      if (wallet) {
        console.log('Wallet connected:', wallet.account.address);
        WebApp.HapticFeedback.notificationOccurred('success');
      } else {
        console.log('Wallet disconnected');
      }
    });

    return () => unsubscribe();
  }, [tonConnectUI]);

  return null;
}
```

---

## TON Connect Checklist

- [ ] `tonconnect-manifest.json` created in `public/` with correct `url` (your deployed domain)
- [ ] `TonConnectUIProvider` wraps the entire app in `main.tsx`
- [ ] `manifestUrl` points to the deployed manifest (not localhost)
- [ ] Transaction amounts are in **nanotons** (multiply TON by 1,000,000,000)
- [ ] `validUntil` is set (usually `Date.now() / 1000 + 600`)
- [ ] Error handling implemented for rejected/failed transactions
- [ ] `MainButton.showProgress()` shown during transaction processing
- [ ] Tested on both testnet and mainnet

---

## Common Errors

| Error | Cause | Fix |
|---|---|---|
| "Manifest not found" | Wrong manifest URL or file not deployed | Deploy app first, use full URL |
| "User rejected" | User cancelled in wallet | Handle rejected promise gracefully |
| "Invalid amount" | Amount not in nanotons | Multiply by 1e9 |
| Wallet modal doesn't open | `TonConnectUIProvider` missing | Wrap app with provider |

---

## Взаимодействие со смарт-контрактами через TON Connect

TON Connect позволяет не только отправлять TON, но и вызывать методы смарт-контрактов, передавая произвольный payload в виде BOC.

### Вызов get-методов контракта (только чтение)

Get-методы не требуют транзакции — они выполняются локально на ноде. Для их вызова используйте `@ton/ton` напрямую, без TON Connect:

```typescript
import { TonClient, Address, TupleBuilder } from '@ton/ton';

const client = new TonClient({
  endpoint: 'https://toncenter.com/api/v2/jsonRPC',
});

// Получить счётчик из контракта
async function readContractCounter(contractAddress: string): Promise<bigint> {
  const address = Address.parse(contractAddress);
  const result = await client.runMethod(address, 'get_counter', []);
  return result.stack.readBigNumber();
}

// Вызвать get-метод с параметрами
async function getJettonWalletAddress(
  masterAddress: string,
  ownerAddress: string
): Promise<Address> {
  const master = Address.parse(masterAddress);
  const owner = Address.parse(ownerAddress);
  const tb = new TupleBuilder();
  tb.writeAddress(owner);
  const result = await client.runMethod(master, 'get_wallet_address', tb.build());
  return result.stack.readAddress();
}
```

### Отправка транзакции к контракту

Для записи данных в контракт используется `sendTransaction` с полем `payload` (base64-encoded BOC):

```typescript
import { useTonConnectUI } from '@tonconnect/ui-react';
import { beginCell, toNano } from '@ton/ton';

export function useContractInteraction() {
  const [tonConnectUI] = useTonConnectUI();

  // Отправить произвольный opcode к контракту
  const sendToContract = async (
    contractAddress: string,
    opcode: number,
    amount: string = '0.05'
  ) => {
    const payload = beginCell()
      .storeUint(opcode, 32)   // op code
      .storeUint(0, 64)        // query_id
      .endCell()
      .toBoc()
      .toString('base64');

    return await tonConnectUI.sendTransaction({
      validUntil: Math.floor(Date.now() / 1000) + 600,
      messages: [{
        address: contractAddress,
        amount: toNano(amount).toString(),
        payload,
      }],
    });
  };

  // Инкремент счётчика (конкретный пример)
  const incrementCounter = (contractAddress: string) =>
    sendToContract(contractAddress, 0x37491f2f, '0.01');

  return { sendToContract, incrementCounter };
}
```

---

## Jetton Transfer из TMA

Перевод Jetton требует двух шагов: получить адрес Jetton-кошелька отправителя, затем отправить сообщение к нему.

```typescript
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { TonClient, Address, beginCell, toNano, TupleBuilder } from '@ton/ton';

const client = new TonClient({
  endpoint: 'https://toncenter.com/api/v2/jsonRPC',
});

export function useJettonTransfer() {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  const transferJetton = async (opts: {
    jettonMasterAddress: string;  // адрес master-контракта
    recipientAddress: string;     // кому отправить
    amount: bigint;               // кол-во jetton (с учётом decimals)
    comment?: string;             // опциональный комментарий
  }) => {
    if (!wallet) throw new Error('Wallet not connected');

    const senderAddress = wallet.account.address;

    // Шаг 1: найти Jetton-кошелёк отправителя
    const master = Address.parse(opts.jettonMasterAddress);
    const owner = Address.parse(senderAddress);
    const tb = new TupleBuilder();
    tb.writeAddress(owner);
    const result = await client.runMethod(master, 'get_wallet_address', tb.build());
    const senderJettonWallet = result.stack.readAddress().toString();

    // Шаг 2: построить transfer payload
    const forwardPayloadBuilder = beginCell()
      .storeUint(0xf8a7ea5, 32)       // op: jetton transfer
      .storeUint(0, 64)                // query_id
      .storeCoins(opts.amount)         // количество jetton
      .storeAddress(Address.parse(opts.recipientAddress))   // to
      .storeAddress(Address.parse(senderAddress))            // response_destination (Excesses)
      .storeBit(0);                    // no custom_payload

    if (opts.comment) {
      forwardPayloadBuilder
        .storeCoins(toNano('0.01'))   // forward_ton_amount
        .storeBit(0)                  // forward_payload inline
        .storeUint(0, 32)             // text comment opcode
        .storeStringTail(opts.comment);
    } else {
      forwardPayloadBuilder
        .storeCoins(0n)               // forward_ton_amount = 0
        .storeBit(0);                 // no forward_payload
    }

    const payload = forwardPayloadBuilder.endCell().toBoc().toString('base64');

    // Шаг 3: отправить через TON Connect
    return await tonConnectUI.sendTransaction({
      validUntil: Math.floor(Date.now() / 1000) + 600,
      messages: [{
        address: senderJettonWallet,
        amount: toNano('0.05').toString(), // газ для транзакции
        payload,
      }],
    });
  };

  return { transferJetton };
}
```

### Использование

```tsx
const { transferJetton } = useJettonTransfer();

await transferJetton({
  jettonMasterAddress: 'EQAvDfWFG0oYX19jwNDNBBL1rKNT9XfaGP9HyTb5nb2Eml6y',
  recipientAddress: 'EQRecipientAddress...',
  amount: 10_000_000_000n, // 10 USDT (decimals=9 → multiply by 1e9)
  comment: 'Оплата за товар',
});
```

---

## NFT Transfer из TMA

```typescript
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { Address, beginCell, toNano } from '@ton/ton';

export function useNftTransfer() {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  const transferNft = async (opts: {
    nftItemAddress: string;   // адрес конкретного NFT-айтема (не коллекции!)
    recipientAddress: string;
    forwardComment?: string;
  }) => {
    if (!wallet) throw new Error('Wallet not connected');

    const senderAddress = wallet.account.address;

    const bodyBuilder = beginCell()
      .storeUint(0x5fcc3d14, 32)                    // op: nft transfer
      .storeUint(0, 64)                              // query_id
      .storeAddress(Address.parse(opts.recipientAddress))  // new_owner
      .storeAddress(Address.parse(senderAddress))   // response_destination (Excesses вернутся сюда)
      .storeBit(0)                                   // no custom_payload
      .storeCoins(opts.forwardComment ? toNano('0.01') : 0n); // forward_ton_amount

    if (opts.forwardComment) {
      bodyBuilder
        .storeBit(0)                // forward_payload inline
        .storeUint(0, 32)           // text comment
        .storeStringTail(opts.forwardComment);
    } else {
      bodyBuilder.storeBit(0);      // no forward_payload
    }

    const payload = bodyBuilder.endCell().toBoc().toString('base64');

    return await tonConnectUI.sendTransaction({
      validUntil: Math.floor(Date.now() / 1000) + 600,
      messages: [{
        address: opts.nftItemAddress,  // ВАЖНО: адрес самого NFT, не коллекции
        amount: toNano('0.05').toString(),
        payload,
      }],
    });
  };

  return { transferNft };
}
```

---

## Оценка комиссии транзакции

Перед отправкой транзакции можно оценить размер комиссии через TON Center API.

```typescript
import { TonClient, Address, beginCell, toNano } from '@ton/ton';

const client = new TonClient({
  endpoint: 'https://toncenter.com/api/v2/jsonRPC',
});

// Оценка через estimateFee (только TON Center v2)
async function estimateFee(
  sourceAddress: string,
  destinationAddress: string,
  amount: bigint,
  bodyBoc?: string  // base64 BOC тела сообщения
): Promise<{ sourceFees: bigint; destinationFees: bigint }> {
  const response = await fetch('https://toncenter.com/api/v2/estimateFee', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      address: sourceAddress,
      body: bodyBoc || 'te6ccgEBAQEAAgAAAA==', // пустой cell
      init_code: '',
      init_data: '',
      ignore_chksig: true,
    }),
  });

  const data = await response.json();
  if (!data.ok) throw new Error(data.error);

  const fees = data.result.source_fees;
  return {
    sourceFees: BigInt(fees.in_fwd_fee + fees.storage_fee + fees.gas_fee + fees.fwd_fee),
    destinationFees: BigInt(
      data.result.destination_fees.reduce((sum: number, f: any) =>
        sum + f.in_fwd_fee + f.storage_fee + f.gas_fee + f.fwd_fee, 0
      )
    ),
  };
}

// Практические ориентиры комиссий (актуальны для простых операций):
const FEE_ESTIMATES = {
  simpleTonTransfer: toNano('0.003'),   // простой перевод TON
  jettonTransfer: toNano('0.05'),       // перевод Jetton
  nftTransfer: toNano('0.05'),          // перевод NFT
  contractCall: toNano('0.01'),         // вызов контракта
} as const;
```

---

## Стратегии восстановления при ошибках

### Классификация ошибок

```typescript
import { useTonConnectUI } from '@tonconnect/ui-react';

type TransactionError =
  | { type: 'rejected' }        // пользователь отклонил
  | { type: 'timeout' }         // истекло время ожидания
  | { type: 'insufficient_balance'; available: bigint }
  | { type: 'unknown'; message: string };

function parseTransactionError(error: unknown): TransactionError {
  const message = (error as Error)?.message || String(error);

  if (message.includes('User rejects') || message.includes('Reject request')) {
    return { type: 'rejected' };
  }
  if (message.includes('timeout') || message.includes('Timeout')) {
    return { type: 'timeout' };
  }
  if (message.includes('Not enough') || message.includes('balance')) {
    return { type: 'insufficient_balance', available: 0n };
  }
  return { type: 'unknown', message };
}
```

### Хук с полной обработкой ошибок

```tsx
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { TonClient, Address, fromNano } from '@ton/ton';
import WebApp from '@twa-dev/sdk';

export function useTransactionWithRecovery() {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();

  const sendWithRecovery = async (
    transaction: Parameters<typeof tonConnectUI.sendTransaction>[0],
    opts: {
      onSuccess?: (result: any) => void;
      onRejected?: () => void;
      onInsufficientBalance?: (available: bigint) => void;
      retryOnTimeout?: boolean;
    } = {}
  ) => {
    if (!wallet) {
      WebApp.showAlert('Пожалуйста, подключите кошелёк');
      return;
    }

    WebApp.MainButton.showProgress();

    try {
      const result = await tonConnectUI.sendTransaction(transaction);
      WebApp.HapticFeedback.notificationOccurred('success');
      opts.onSuccess?.(result);
      return result;
    } catch (error) {
      const parsed = parseTransactionError(error);

      switch (parsed.type) {
        case 'rejected':
          // Пользователь сам отклонил — не показываем ошибку
          WebApp.HapticFeedback.notificationOccurred('warning');
          opts.onRejected?.();
          break;

        case 'timeout':
          if (opts.retryOnTimeout) {
            // Предложить повторить
            WebApp.showConfirm(
              'Время ожидания истекло. Повторить транзакцию?',
              (confirmed) => {
                if (confirmed) sendWithRecovery(transaction, opts);
              }
            );
          } else {
            WebApp.showAlert('Время ожидания подтверждения истекло. Проверьте историю транзакций.');
          }
          break;

        case 'insufficient_balance':
          WebApp.HapticFeedback.notificationOccurred('error');
          WebApp.showAlert('Недостаточно TON для оплаты газа. Пополните баланс.');
          opts.onInsufficientBalance?.(parsed.available);
          break;

        default:
          WebApp.HapticFeedback.notificationOccurred('error');
          WebApp.showAlert(`Ошибка транзакции: ${parsed.message}`);
      }

      throw error;
    } finally {
      WebApp.MainButton.hideProgress();
    }
  };

  return { sendWithRecovery };
}
```

---

## TON Proof — аутентификация через кошелёк

TON Proof позволяет верифицировать на сервере, что пользователь владеет определённым TON-адресом. Используется для авторизации без пароля.

### Клиентская часть

```typescript
import { useTonConnectUI } from '@tonconnect/ui-react';
import { useEffect, useState } from 'react';

export function useTonProofAuth() {
  const [tonConnectUI] = useTonConnectUI();
  const [authToken, setAuthToken] = useState<string | null>(null);

  // Запросить proof при подключении кошелька
  useEffect(() => {
    tonConnectUI.setConnectRequestParameters({
      state: 'loading',
    });

    // Получить nonce с сервера
    fetchNonceFromServer().then((nonce) => {
      tonConnectUI.setConnectRequestParameters({
        state: 'ready',
        value: {
          tonProof: nonce, // строка-вызов от сервера
        },
      });
    });
  }, []);

  // Обработать подключение с proof
  useEffect(() => {
    const unsubscribe = tonConnectUI.onStatusChange(async (wallet) => {
      if (!wallet) {
        setAuthToken(null);
        return;
      }

      if (wallet.connectItems?.tonProof && 'proof' in wallet.connectItems.tonProof) {
        const proof = wallet.connectItems.tonProof.proof;

        // Отправить proof на сервер для верификации
        const token = await verifyProofOnServer({
          address: wallet.account.address,
          network: wallet.account.chain,
          publicKey: wallet.account.publicKey,
          proof: {
            timestamp: proof.timestamp,
            domain: proof.domain,
            signature: proof.signature,
            payload: proof.payload,
            stateInit: wallet.account.walletStateInit,
          },
        });

        setAuthToken(token);
      }
    });

    return () => unsubscribe();
  }, [tonConnectUI]);

  return { authToken };
}

async function fetchNonceFromServer(): Promise<string> {
  const res = await fetch('/api/auth/nonce');
  const data = await res.json();
  return data.nonce; // уникальная строка, например uuid
}

async function verifyProofOnServer(proofData: object): Promise<string> {
  const res = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(proofData),
  });
  const data = await res.json();
  return data.token; // JWT или session token
}
```

### Серверная верификация TON Proof

```typescript
// server/auth.ts (Node.js)
import { Address, Cell, beginCell } from '@ton/ton';
import { signVerify } from '@ton/crypto';

interface TonProofPayload {
  address: string;
  network: string;    // '-239' mainnet, '-3' testnet
  publicKey: string;  // hex
  proof: {
    timestamp: number;
    domain: { lengthBytes: number; value: string };
    signature: string;   // base64
    payload: string;     // nonce
    stateInit?: string;  // base64 BOC
  };
}

async function verifyTonProof(data: TonProofPayload): Promise<boolean> {
  const { address, proof, publicKey } = data;

  // 1. Проверить timestamp (не старше 5 минут)
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - proof.timestamp) > 300) {
    return false;
  }

  // 2. Верифицировать public key против адреса кошелька
  // (через stateInit или метод get_public_key)
  const addr = Address.parse(address);

  // 3. Собрать сообщение для верификации
  const wc = Buffer.alloc(4);
  wc.writeUInt32BE(addr.workChain >= 0 ? addr.workChain : 0xffffffff);

  const ts = Buffer.alloc(8);
  ts.writeBigUInt64LE(BigInt(proof.timestamp));

  const domainLen = Buffer.alloc(4);
  domainLen.writeUInt32LE(proof.domain.lengthBytes);

  const message = Buffer.concat([
    Buffer.from('ton-proof-item-v2/', 'utf-8'),
    wc,
    addr.hash,
    domainLen,
    Buffer.from(proof.domain.value, 'utf-8'),
    ts,
    Buffer.from(proof.payload, 'utf-8'),
  ]);

  // 4. Финальное сообщение для подписи
  const messageHash = require('crypto')
    .createHash('sha256')
    .update(message)
    .digest();

  const fullMessage = Buffer.concat([
    Buffer.from([0xff, 0xff]),
    Buffer.from('ton-connect', 'utf-8'),
    messageHash,
  ]);

  const finalHash = require('crypto')
    .createHash('sha256')
    .update(fullMessage)
    .digest();

  // 5. Проверить подпись
  const pubKey = Buffer.from(publicKey, 'hex');
  const signature = Buffer.from(proof.signature, 'base64');

  return signVerify(finalHash, signature, pubKey);
}
```

---

## Мультиообщения — несколько действий за одну транзакцию

TON позволяет включить до 4 сообщений в одну транзакцию (через WalletV4). Это позволяет выполнить несколько действий атомарно.

```typescript
import { useTonConnectUI } from '@tonconnect/ui-react';
import { toNano, beginCell, Address } from '@ton/ton';

export function useMultiActionTransaction() {
  const [tonConnectUI] = useTonConnectUI();

  // Пример: задеплоить NFT и установить royalty за одну транзакцию
  const sendMultipleMessages = async (messages: Array<{
    address: string;
    amount: string;
    payload?: string;
  }>) => {
    if (messages.length > 4) {
      throw new Error('Максимум 4 сообщения за транзакцию (WalletV4)');
    }

    return await tonConnectUI.sendTransaction({
      validUntil: Math.floor(Date.now() / 1000) + 600,
      messages,
    });
  };

  // Пример: перевести TON нескольким получателям
  const sendToMultipleRecipients = async (
    recipients: Array<{ address: string; amount: string; comment?: string }>
  ) => {
    const messages = recipients.map(({ address, amount, comment }) => {
      let payload: string | undefined;
      if (comment) {
        payload = beginCell()
          .storeUint(0, 32)
          .storeStringTail(comment)
          .endCell()
          .toBoc()
          .toString('base64');
      }
      return { address, amount: toNano(amount).toString(), payload };
    });

    return sendMultipleMessages(messages);
  };

  // Пример: перевести Jetton и уведомить смарт-контракт
  const jettonTransferAndNotify = async (opts: {
    jettonWalletAddress: string;
    jettonAmount: bigint;
    recipient: string;
    notifyContractAddress: string;
    notifyPayload: string; // base64 BOC
  }) => {
    const jettonPayload = beginCell()
      .storeUint(0xf8a7ea5, 32)
      .storeUint(0, 64)
      .storeCoins(opts.jettonAmount)
      .storeAddress(Address.parse(opts.recipient))
      .storeAddress(Address.parse(opts.recipient))
      .storeBit(0)
      .storeCoins(0n)
      .storeBit(0)
      .endCell()
      .toBoc()
      .toString('base64');

    return await tonConnectUI.sendTransaction({
      validUntil: Math.floor(Date.now() / 1000) + 600,
      messages: [
        // Сообщение 1: Jetton transfer
        {
          address: opts.jettonWalletAddress,
          amount: toNano('0.05').toString(),
          payload: jettonPayload,
        },
        // Сообщение 2: Уведомить контракт
        {
          address: opts.notifyContractAddress,
          amount: toNano('0.01').toString(),
          payload: opts.notifyPayload,
        },
      ],
    });
  };

  return { sendMultipleMessages, sendToMultipleRecipients, jettonTransferAndNotify };
}
```

### Ограничения мульти-транзакций

- WalletV4: максимум **4 сообщения** в одной транзакции
- WalletV5R1: максимум **255 сообщений** (через расширения)
- Все сообщения выполняются в одном блоке, но независимо — если одно упадёт, остальные всё равно выполнятся
- Для атомарных операций «все или ничего» используйте смарт-контракт-посредник
