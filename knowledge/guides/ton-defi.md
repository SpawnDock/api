# DeFi паттерны на TON: Полное руководство

## AMM и DEX: Основы

### Constant Product AMM (x * y = k)

Автоматический маркет-мейкер (AMM) по модели Uniswap v2 использует формулу:

```
x * y = k

где:
x = резерв токена A
y = резерв токена B
k = константа (инвариант пула)
```

**Вычисление выходной суммы:**

```
Δy = (y * Δx) / (x + Δx)

где:
Δx = входная сумма токена A
Δy = выходная сумма токена B (с учётом комиссии)
```

С комиссией (например, 0.3%):

```
Δy = (y * Δx * 997) / (x * 1000 + Δx * 997)
```

### Слиппаж (Slippage) и Price Impact

```typescript
// Расчёт price impact
function calculatePriceImpact(
    amountIn: bigint,
    reserveIn: bigint,
    reserveOut: bigint
): number {
    // Цена до свопа
    const priceBefore = Number(reserveOut) / Number(reserveIn);

    // Цена после свопа
    const newReserveIn = reserveIn + amountIn;
    const amountOut = getAmountOut(amountIn, reserveIn, reserveOut);
    const newReserveOut = reserveOut - amountOut;
    const priceAfter = Number(newReserveOut) / Number(newReserveIn);

    return Math.abs((priceBefore - priceAfter) / priceBefore * 100);
}

// Расчёт выходной суммы (с комиссией 0.3%)
function getAmountOut(
    amountIn: bigint,
    reserveIn: bigint,
    reserveOut: bigint
): bigint {
    const amountInWithFee = amountIn * 997n;
    const numerator = amountInWithFee * reserveOut;
    const denominator = reserveIn * 1000n + amountInWithFee;
    return numerator / denominator;
}

// Минимальное количество токенов на выходе (защита от слиппажа)
function getMinAmountOut(amountOut: bigint, slippagePct: number): bigint {
    return (amountOut * BigInt(Math.floor((1 - slippagePct / 100) * 1000))) / 1000n;
}
```

---

## Пул ликвидности на Tact

```tact
import "@stdlib/deploy";

message AddLiquidity {
    queryId: Int as uint64;
    minLpOut: Int as coins;
}

message RemoveLiquidity {
    queryId: Int as uint64;
    lpAmount: Int as coins;
    minAmountA: Int as coins;
    minAmountB: Int as coins;
}

message Swap {
    queryId: Int as uint64;
    minOut: Int as coins;
    referral: Address?;
}

struct PoolData {
    reserveA: Int as coins;
    reserveB: Int as coins;
    lpSupply: Int as coins;
    fee: Int as uint16;       // в базисных пунктах (300 = 0.3%)
    tokenA: Address;
    tokenB: Address;
}

contract LiquidityPool {
    reserveA: Int as coins;
    reserveB: Int as coins;
    lpSupply: Int as coins;
    fee: Int as uint16;       // базисные пункты
    tokenA: Address;
    tokenB: Address;
    owner: Address;

    // Балансы LP токенов (упрощённо, для prod используйте отдельный LP токен)
    lpBalances: map<Address, Int>;

    init(tokenA: Address, tokenB: Address, fee: Int, owner: Address) {
        self.reserveA = 0;
        self.reserveB = 0;
        self.lpSupply = 0;
        self.fee = fee;
        self.tokenA = tokenA;
        self.tokenB = tokenB;
        self.owner = owner;
    }

    // Добавление ликвидности (вызывается при получении Jetton transfer_notification)
    receive(msg: JettonTransferNotification) {
        let ctx = context();

        // Определяем какой токен получили
        let isTokenA = (sender() == self.getJettonWallet(self.tokenA));

        if (self.reserveA == 0 && self.reserveB == 0) {
            // Первое добавление ликвидности
            if (isTokenA) {
                self.reserveA = msg.amount;
            } else {
                self.reserveB = msg.amount;
            }
            return;
        }

        // Рассчитываем LP токены
        let lpAmount: Int = 0;
        if (isTokenA) {
            // Добавляем tokenA, рассчитываем сколько B нужно
            let requiredB = (msg.amount * self.reserveB) / self.reserveA;
            lpAmount = (msg.amount * self.lpSupply) / self.reserveA;
            self.reserveA += msg.amount;
            // self.reserveB += requiredB; // B должен прийти отдельно
        }

        // Минтим LP токены
        self.lpSupply += lpAmount;
        let currentBalance = self.lpBalances.get(msg.sender) ?? 0;
        self.lpBalances.set(msg.sender, currentBalance + lpAmount);
    }

    // Своп (вызывается через Jetton transfer)
    fun executeSwap(
        tokenIn: Address,
        amountIn: Int,
        minOut: Int,
        recipient: Address
    ): Int {
        let amountOut: Int = 0;

        if (tokenIn == self.tokenA) {
            amountOut = self.getAmountOut(amountIn, self.reserveA, self.reserveB);
            require(amountOut >= minOut, "Slippage exceeded");
            self.reserveA += amountIn;
            self.reserveB -= amountOut;
        } else {
            amountOut = self.getAmountOut(amountIn, self.reserveB, self.reserveA);
            require(amountOut >= minOut, "Slippage exceeded");
            self.reserveB += amountIn;
            self.reserveA -= amountOut;
        }

        // Отправляем выходные токены получателю
        // send(...)

        return amountOut;
    }

    fun getAmountOut(amountIn: Int, reserveIn: Int, reserveOut: Int): Int {
        require(amountIn > 0, "Invalid input");
        require(reserveIn > 0 && reserveOut > 0, "Invalid reserves");

        let amountInWithFee = amountIn * (10000 - self.fee);
        let numerator = amountInWithFee * reserveOut;
        let denominator = reserveIn * 10000 + amountInWithFee;
        return numerator / denominator;
    }

    fun getJettonWallet(jettonMaster: Address): Address {
        // Вычисляем адрес Jetton Wallet этого контракта
        return contractAddress(initOf JettonWallet(self.address, jettonMaster));
    }

    // Вычисление добавляемого количества токенов
    fun getLiquidityAmounts(amountA: Int): (Int, Int) {
        if (self.reserveA == 0) {
            return (amountA, amountA); // при первом добавлении
        }
        let amountB = (amountA * self.reserveB) / self.reserveA;
        return (amountA, amountB);
    }

    get fun poolData(): PoolData {
        return PoolData{
            reserveA: self.reserveA,
            reserveB: self.reserveB,
            lpSupply: self.lpSupply,
            fee: self.fee,
            tokenA: self.tokenA,
            tokenB: self.tokenB
        };
    }

    get fun getAmountOutView(amountIn: Int, tokenIn: Address): Int {
        if (tokenIn == self.tokenA) {
            return self.getAmountOut(amountIn, self.reserveA, self.reserveB);
        }
        return self.getAmountOut(amountIn, self.reserveB, self.reserveA);
    }

    get fun lpBalance(owner: Address): Int {
        return self.lpBalances.get(owner) ?? 0;
    }
}
```

---

## Стейкинг контракт

### Архитектура стейкинга с наградами

```
Пользователь → stake(amount) → Staking Contract
                                     │
                              Начисление наград
                              (по времени или эпохам)
                                     │
Пользователь ← unstake(amount) ←────┘
Пользователь ← claim() ← reward_amount
```

```tact
struct StakeInfo {
    amount: Int as coins;
    startTime: Int as uint32;
    rewardDebt: Int as coins;  // для алгоритма "награда на долю"
}

struct PoolInfo {
    totalStaked: Int as coins;
    rewardPerSecond: Int as coins;
    accRewardPerShare: Int;    // accumulated reward per share (scaled x10^12)
    lastUpdateTime: Int as uint32;
}

message Stake {
    queryId: Int as uint64;
    amount: Int as coins;
}

message Unstake {
    queryId: Int as uint64;
    amount: Int as coins;
}

message Claim {
    queryId: Int as uint64;
}

contract StakingPool {
    stakes: map<Address, StakeInfo>;
    totalStaked: Int as coins;
    rewardPerSecond: Int as coins;
    accRewardPerShare: Int;
    lastUpdateTime: Int as uint32;
    rewardToken: Address;
    stakeToken: Address;
    owner: Address;

    // Константа для масштабирования (избежание потери точности)
    const ACC_PRECISION: Int = 1000000000000; // 10^12

    init(
        stakeToken: Address,
        rewardToken: Address,
        rewardPerSecond: Int,
        owner: Address
    ) {
        self.stakes = emptyMap();
        self.totalStaked = 0;
        self.rewardPerSecond = rewardPerSecond;
        self.accRewardPerShare = 0;
        self.lastUpdateTime = now();
        self.rewardToken = rewardToken;
        self.stakeToken = stakeToken;
        self.owner = owner;
    }

    // Обновление пула наград
    fun updatePool() {
        if (self.totalStaked == 0) {
            self.lastUpdateTime = now();
            return;
        }

        let elapsed = now() - self.lastUpdateTime;
        let reward = elapsed * self.rewardPerSecond;

        self.accRewardPerShare += (reward * self.ACC_PRECISION) / self.totalStaked;
        self.lastUpdateTime = now();
    }

    // Вычисление накопленных наград пользователя
    fun pendingReward(user: Address): Int {
        let info = self.stakes.get(user);
        if (info == null) { return 0; }

        let accReward = self.accRewardPerShare;
        if (self.totalStaked > 0) {
            let elapsed = now() - self.lastUpdateTime;
            accReward += (elapsed * self.rewardPerSecond * self.ACC_PRECISION) / self.totalStaked;
        }

        return (info!!.amount * accReward / self.ACC_PRECISION) - info!!.rewardDebt;
    }

    // Стейкинг (вызывается через Jetton transfer_notification)
    receive(msg: JettonTransferNotification) {
        require(sender() == self.getStakeTokenWallet(), "Invalid token");

        self.updatePool();

        let existing = self.stakes.get(msg.sender);
        if (existing != null) {
            // Автоматически клеймим накопленные награды
            let pending = (existing!!.amount * self.accRewardPerShare / self.ACC_PRECISION)
                         - existing!!.rewardDebt;
            if (pending > 0) {
                self.sendReward(msg.sender, pending);
            }
        }

        let currentAmount = existing?.amount ?? 0;
        let newAmount = currentAmount + msg.amount;

        self.stakes.set(msg.sender, StakeInfo{
            amount: newAmount,
            startTime: now(),
            rewardDebt: newAmount * self.accRewardPerShare / self.ACC_PRECISION
        });

        self.totalStaked += msg.amount;
    }

    receive(msg: Unstake) {
        let info = self.stakes.get(sender());
        require(info != null, "No stake");
        require(info!!.amount >= msg.amount, "Insufficient stake");

        self.updatePool();

        // Клеймим награды
        let pending = (info!!.amount * self.accRewardPerShare / self.ACC_PRECISION)
                     - info!!.rewardDebt;
        if (pending > 0) {
            self.sendReward(sender(), pending);
        }

        // Обновляем стейк
        let newAmount = info!!.amount - msg.amount;
        if (newAmount == 0) {
            self.stakes.del(sender());
        } else {
            self.stakes.set(sender(), StakeInfo{
                amount: newAmount,
                startTime: info!!.startTime,
                rewardDebt: newAmount * self.accRewardPerShare / self.ACC_PRECISION
            });
        }

        self.totalStaked -= msg.amount;

        // Возвращаем stake-токены
        self.sendJetton(self.stakeToken, sender(), msg.amount, 0);
    }

    receive(msg: Claim) {
        let info = self.stakes.get(sender());
        require(info != null, "No stake");

        self.updatePool();

        let pending = (info!!.amount * self.accRewardPerShare / self.ACC_PRECISION)
                     - info!!.rewardDebt;
        require(pending > 0, "No rewards");

        self.sendReward(sender(), pending);

        self.stakes.set(sender(), StakeInfo{
            amount: info!!.amount,
            startTime: info!!.startTime,
            rewardDebt: info!!.amount * self.accRewardPerShare / self.ACC_PRECISION
        });
    }

    fun sendReward(to: Address, amount: Int) {
        self.sendJetton(self.rewardToken, to, amount, 0);
    }

    fun sendJetton(jettonMaster: Address, to: Address, amount: Int, forwardAmount: Int) {
        let walletAddr = self.getJettonWallet(jettonMaster);
        // Отправляем Jetton transfer...
    }

    fun getStakeTokenWallet(): Address {
        return self.getJettonWallet(self.stakeToken);
    }

    fun getJettonWallet(master: Address): Address {
        return contractAddress(initOf JettonWallet(self.address, master));
    }

    get fun pendingRewardView(user: Address): Int {
        return self.pendingReward(user);
    }

    get fun stakeInfo(user: Address): StakeInfo? {
        return self.stakes.get(user);
    }

    get fun totalStaked(): Int {
        return self.totalStaked;
    }
}
```

---

## DAO Governance

### Архитектура DAO

```
Пользователи владеют Governance Token (gTOKEN)
        │
        ▼
DAO Contract
├── createProposal() - создание предложения
├── vote() - голосование
├── execute() - выполнение принятого предложения
└── cancel() - отмена (для owner)
```

```tact
struct Proposal {
    id: Int as uint64;
    proposer: Address;
    description: String;
    forVotes: Int as coins;
    againstVotes: Int as coins;
    abstainVotes: Int as coins;
    startTime: Int as uint32;
    endTime: Int as uint32;
    executed: Bool;
    canceled: Bool;
    // Действие при выполнении
    targetContract: Address;
    callData: Cell;
}

message CreateProposal {
    queryId: Int as uint64;
    description: String;
    votingPeriod: Int as uint32;   // секунды
    targetContract: Address;
    callData: Cell;
}

message Vote {
    queryId: Int as uint64;
    proposalId: Int as uint64;
    support: Int as uint8;  // 0=against, 1=for, 2=abstain
    reason: String;
}

message ExecuteProposal {
    queryId: Int as uint64;
    proposalId: Int as uint64;
}

contract DAO {
    proposals: map<Int, Proposal>;
    votes: map<Int, map<Address, Bool>>;   // proposalId -> voter -> hasVoted
    nextProposalId: Int as uint64;
    governanceToken: Address;
    owner: Address;
    quorum: Int as coins;               // минимальное кол-во голосов
    proposalThreshold: Int as coins;    // минимум токенов для создания предложения
    votingDelay: Int as uint32;         // задержка перед голосованием
    timelockDelay: Int as uint32;       // задержка перед выполнением

    init(
        governanceToken: Address,
        owner: Address,
        quorum: Int,
        proposalThreshold: Int
    ) {
        self.proposals = emptyMap();
        self.votes = emptyMap();
        self.nextProposalId = 0;
        self.governanceToken = governanceToken;
        self.owner = owner;
        self.quorum = quorum;
        self.proposalThreshold = proposalThreshold;
        self.votingDelay = 86400;    // 1 день
        self.timelockDelay = 172800; // 2 дня
    }

    // Создание предложения (вызывается через Jetton transfer_notification)
    receive(msg: JettonTransferNotification) {
        require(msg.amount >= self.proposalThreshold, "Insufficient tokens for proposal");

        // Декодируем payload как CreateProposal
        // ... (в реальности нужен кастомный форвард-пейлоад)

        let proposal = Proposal{
            id: self.nextProposalId,
            proposer: msg.sender,
            description: "...",  // из форвард-пейлоада
            forVotes: 0,
            againstVotes: 0,
            abstainVotes: 0,
            startTime: now() + self.votingDelay,
            endTime: now() + self.votingDelay + msg.forwardPayload.loadUint(32),
            executed: false,
            canceled: false,
            targetContract: self.address, // заглушка
            callData: beginCell().endCell()
        };

        self.proposals.set(self.nextProposalId, proposal);
        self.nextProposalId += 1;
    }

    // Голосование (вызывается через Jetton transfer для делегации весов)
    receive(msg: Vote) {
        let proposal = self.proposals.get(msg.proposalId);
        require(proposal != null, "Proposal not found");
        require(!proposal!!.executed, "Already executed");
        require(!proposal!!.canceled, "Canceled");
        require(now() >= proposal!!.startTime, "Voting not started");
        require(now() <= proposal!!.endTime, "Voting ended");

        let voterVotes = self.votes.get(msg.proposalId);
        require(voterVotes == null || !voterVotes!!.get(sender())!!, "Already voted");

        // Получаем вес голоса через get-метод governance токена
        // (в реальности нужен snapshot механизм)
        let voteWeight = toNano("1"); // упрощённо

        // Записываем голос
        if (msg.support == 1) {
            self.proposals.set(msg.proposalId, Proposal{
                ..proposal!!,
                forVotes: proposal!!.forVotes + voteWeight
            });
        } else if (msg.support == 0) {
            self.proposals.set(msg.proposalId, Proposal{
                ..proposal!!,
                againstVotes: proposal!!.againstVotes + voteWeight
            });
        }
    }

    receive(msg: ExecuteProposal) {
        let proposal = self.proposals.get(msg.proposalId);
        require(proposal != null, "Not found");
        require(!proposal!!.executed, "Already executed");
        require(now() > proposal!!.endTime + self.timelockDelay, "Timelock not passed");

        let totalVotes = proposal!!.forVotes + proposal!!.againstVotes + proposal!!.abstainVotes;
        require(totalVotes >= self.quorum, "Quorum not reached");
        require(proposal!!.forVotes > proposal!!.againstVotes, "Proposal rejected");

        self.proposals.set(msg.proposalId, Proposal{
            ..proposal!!,
            executed: true
        });

        // Выполняем действие через отправку сообщения
        send(SendParameters{
            to: proposal!!.targetContract,
            value: 0,
            mode: SendRemainingValue,
            body: proposal!!.callData
        });
    }

    get fun proposal(id: Int): Proposal? {
        return self.proposals.get(id);
    }

    get fun proposalState(id: Int): Int {
        let p = self.proposals.get(id);
        if (p == null) { return -1; }
        if (p!!.canceled) { return 0; }   // Canceled
        if (now() < p!!.startTime) { return 1; }  // Pending
        if (now() <= p!!.endTime) { return 2; }   // Active
        if (p!!.executed) { return 5; }   // Executed
        let totalVotes = p!!.forVotes + p!!.againstVotes;
        if (totalVotes < self.quorum) { return 3; } // Defeated (quorum)
        if (p!!.forVotes <= p!!.againstVotes) { return 3; } // Defeated
        return 4; // Succeeded (ready to execute)
    }
}
```

---

## Мультисиг кошелёк

```tact
struct PendingTransaction {
    id: Int as uint64;
    to: Address;
    value: Int as coins;
    body: Cell?;
    confirmations: map<Address, Bool>;
    confirmationCount: Int as uint8;
    executed: Bool;
    expiry: Int as uint32;
}

message SubmitTransaction {
    to: Address;
    value: Int as coins;
    body: Cell?;
    expiry: Int as uint32;
}

message ConfirmTransaction {
    txId: Int as uint64;
}

message ExecuteTransaction {
    txId: Int as uint64;
}

contract MultiSig {
    owners: map<Address, Bool>;
    ownerCount: Int as uint8;
    required: Int as uint8;         // необходимое количество подписей
    transactions: map<Int, PendingTransaction>;
    nextTxId: Int as uint64;

    init(owners: map<Address, Bool>, ownerCount: Int, required: Int) {
        require(required <= ownerCount, "Required > owner count");
        require(required >= 1, "Required must be >= 1");
        self.owners = owners;
        self.ownerCount = ownerCount;
        self.required = required;
        self.transactions = emptyMap();
        self.nextTxId = 0;
    }

    receive(msg: SubmitTransaction) {
        require(self.owners.get(sender()) == true, "Not an owner");

        let tx = PendingTransaction{
            id: self.nextTxId,
            to: msg.to,
            value: msg.value,
            body: msg.body,
            confirmations: emptyMap(),
            confirmationCount: 0,
            executed: false,
            expiry: msg.expiry
        };

        self.transactions.set(self.nextTxId, tx);
        self.nextTxId += 1;
    }

    receive(msg: ConfirmTransaction) {
        require(self.owners.get(sender()) == true, "Not an owner");

        let tx = self.transactions.get(msg.txId);
        require(tx != null, "Transaction not found");
        require(!tx!!.executed, "Already executed");
        require(now() < tx!!.expiry, "Expired");
        require(tx!!.confirmations.get(sender()) != true, "Already confirmed");

        let updatedConfirmations = tx!!.confirmations;
        updatedConfirmations.set(sender(), true);

        self.transactions.set(msg.txId, PendingTransaction{
            ..tx!!,
            confirmations: updatedConfirmations,
            confirmationCount: tx!!.confirmationCount + 1
        });
    }

    receive(msg: ExecuteTransaction) {
        let tx = self.transactions.get(msg.txId);
        require(tx != null, "Not found");
        require(!tx!!.executed, "Already executed");
        require(tx!!.confirmationCount >= self.required, "Not enough confirmations");
        require(now() < tx!!.expiry, "Expired");

        self.transactions.set(msg.txId, PendingTransaction{
            ..tx!!,
            executed: true
        });

        send(SendParameters{
            to: tx!!.to,
            value: tx!!.value,
            mode: SendIgnoreErrors,
            body: tx!!.body
        });
    }

    get fun transaction(id: Int): PendingTransaction? {
        return self.transactions.get(id);
    }

    get fun isConfirmed(id: Int): Bool {
        let tx = self.transactions.get(id);
        if (tx == null) { return false; }
        return tx!!.confirmationCount >= self.required;
    }
}
```

---

## Существующие DeFi протоколы TON

### DeDust (dedust.io)

Крупнейший DEX на TON. Использует модель пулов с фиксированной комиссией.

```typescript
// Интеграция с DeDust для свопа
import { Factory, MAINNET_FACTORY_ADDR, Asset, PoolType, JettonRoot } from '@dedust/sdk';

async function swapOnDeDust(
    client: TonClient4,
    tokenIn: Address,
    tokenOut: Address,
    amountIn: bigint,
    minAmountOut: bigint
) {
    const factory = client.open(Factory.createFromAddress(MAINNET_FACTORY_ADDR));

    const assetIn = Asset.jetton(tokenIn);
    const assetOut = Asset.jetton(tokenOut);

    // Получаем пул
    const pool = client.open(
        await factory.getPool(PoolType.VOLATILE, [assetIn, assetOut])
    );

    // Получаем ожидаемую выходную сумму
    const { amountOut } = await pool.getEstimatedSwapOut({
        assetIn,
        amountIn
    });

    // Отправляем своп-транзакцию
    // ...
}
```

### Ston.fi (ston.fi)

Второй по популярности DEX. API для получения котировок:

```typescript
async function getStonFiQuote(
    fromToken: string,
    toToken: string,
    amount: string
): Promise<{ toAmount: string; priceImpact: string }> {
    const response = await fetch(
        `https://api.ston.fi/v1/swap/simulate` +
        `?offer_address=${fromToken}` +
        `&ask_address=${toToken}` +
        `&units=${amount}` +
        `&slippage_tolerance=0.01`
    );

    const data = await response.json();
    return {
        toAmount: data.ask_units,
        priceImpact: data.price_impact
    };
}
```

### EVAA Protocol (evaa.finance)

Протокол кредитования на TON. Поддерживает залоговое кредитование.

```typescript
// Депозит в EVAA
async function depositToEVAA(
    jettonWalletAddress: string,
    amount: bigint,
    assetId: bigint  // ID актива в EVAA
) {
    const payload = beginCell()
        .storeUint(0x0f8a7ea5, 32)    // jetton transfer
        .storeUint(0, 64)              // query_id
        .storeCoins(amount)
        .storeAddress(EVAA_MASTER_ADDRESS)
        .storeAddress(userAddress)
        .storeBit(false)
        .storeCoins(toNano('0.3'))     // forward amount для EVAA
        .storeBit(false)
        .storeRef(
            beginCell()
                .storeUint(0x1, 32)   // EVAA supply op
                .storeUint(assetId, 256)
                .endCell()
        )
        .endCell();
    // отправляем транзакцию...
}
```

---

## Безопасность DeFi контрактов

### 1. Re-entrancy в TON

В TON нет синхронных вызовов, поэтому классический re-entrancy невозможен. Но есть похожие атаки:

```func
;; УЯЗВИМОСТЬ: обновляем баланс ПОСЛЕ отправки
() withdraw(int amount) impure {
    ;; Отправляем токены
    send_jetton(sender, amount);
    ;; Обновляем баланс (может быть вызвано повторно до обновления)
    set_balance(get_balance() - amount);  ;; ОПАСНО
}

;; ПРАВИЛЬНО: обновляем баланс ДО отправки
() withdraw_safe(int amount) impure {
    int current_balance = get_balance();
    require(current_balance >= amount, "Insufficient");
    set_balance(current_balance - amount); ;; сначала обновляем
    send_jetton(sender, amount);           ;; потом отправляем
}
```

### 2. Oracle Manipulation

```tact
// Используем TWAP (Time-Weighted Average Price) вместо мгновенной цены
fun getTWAPPrice(): Int {
    // Читаем цены за последние N блоков
    // Вычисляем среднее взвешенное по времени
    // Защита от flash loan атак
    return self.cumulativePrice / (now() - self.priceLastUpdated);
}
```

### 3. Flash Loan защита

```tact
// Атомарные операции через флаг
receive("flashloan") {
    require(!self.inFlashLoan, "Reentrancy");
    self.inFlashLoan = true;
    // ... выполняем flash loan
    self.inFlashLoan = false; // не будет выполнено при ошибке!
}

// Лучше: check-effects-interactions паттерн
receive("flashloan") {
    let amount = self.availableLiquidity;
    self.availableLiquidity = 0;  // сначала блокируем

    // Отправляем токены
    self.sendTokens(sender(), amount);
    // После возврата проверяем
    // ...
}
```

### 4. Проверка источника Jetton Transfer

```func
;; ВСЕГДА проверяйте, что Jetton Transfer пришёл от правильного кошелька
() recv_internal(...) impure {
    ;; Получили transfer_notification
    if (op == op::transfer_notification) {
        slice sender_addr = in_msg_full.parse().load_msg_addr();

        ;; Вычисляем ожидаемый адрес кошелька
        cell wallet_state_init = calculate_jetton_wallet_state_init(
            my_address(),
            jetton_master_address
        );
        slice expected_wallet = calculate_address(0, wallet_state_init);

        ;; Проверяем, совпадает ли
        throw_unless(error::invalid_sender,
            equal_slices(sender_addr, expected_wallet)
        );
    }
}
```

### 5. Overflow Protection

```tact
// TON использует 257-битные целые (Int), но будьте осторожны с промежуточными результатами
fun calculateReward(amount: Int, rate: Int, duration: Int): Int {
    // amount * rate может переполниться если оба большие числа
    // Используйте промежуточные деления
    let reward = amount / 1000000 * rate * duration;  // сначала делим
    return reward;
}
```

---

## Расчёт комиссий для DeFi операций

```typescript
// Рекомендуемые суммы газа для разных операций
const GAS_FEES = {
    jettonTransfer: toNano('0.05'),       // простой перевод
    addLiquidity: toNano('0.2'),          // добавление ликвидности
    removeLiquidity: toNano('0.2'),       // вывод ликвидности
    swap: toNano('0.1'),                  // своп
    stake: toNano('0.1'),                 // стейкинг
    unstake: toNano('0.15'),              // анстейкинг
    claimRewards: toNano('0.1'),          // клейм наград
    createProposal: toNano('0.5'),        // создание предложения DAO
    vote: toNano('0.1'),                  // голосование
};

// Оценка газа перед транзакцией
async function estimateGas(
    client: TonClient4,
    contractAddress: string,
    message: Cell
): Promise<bigint> {
    // Используем emulateMessageOnBlockchain
    const result = await client.emulateMessageOnBlockchain(
        contractAddress,
        message
    );

    if (!result.success) {
        throw new Error(`Emulation failed: ${result.error}`);
    }

    return result.transaction.totalFees.coins;
}
```

---

## Ресурсы

- [DeDust SDK](https://github.com/dedust-io/sdk)
- [Ston.fi API Docs](https://docs.ston.fi)
- [EVAA Protocol](https://evaa.finance)
- [TON DeFi Security Guide](https://docs.ton.org/develop/smart-contracts/security)
- [TON Hack Challenge](https://github.com/ton-blockchain/hack-challenge)
