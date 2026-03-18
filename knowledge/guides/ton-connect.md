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
