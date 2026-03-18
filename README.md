# mcp-tma-builder

MCP-сервер для генерации Telegram Mini Apps. Принимает параметры, создает проект из шаблона, кастомизирует через AI, деплоит на Cloudflare Pages и настраивает Telegram-бота.

## Требования

- Node.js 20+
- Docker (для docker-git)
- Аккаунт Supabase
- Аккаунт Cloudflare

## Установка

```bash
git clone https://github.com/SpawnDock/MCP.git
cd MCP
npm install
cp .env.example .env
```

Заполни `.env`:

```
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_KEY=your-service-role-key
CLOUDFLARE_API_TOKEN=your-cf-token
CLOUDFLARE_ACCOUNT_ID=your-account-id
ENCRYPTION_KEY=32-byte-hex-key-for-aes256
WORKSPACE_DIR=/tmp/mcp-tma-workspaces
```

## Таблицы в Supabase

```sql
create table users (
  id bigint primary key,
  tier text not null default 'free',
  tma_created int not null default 0,
  tma_limit int not null default 1,
  expires_at timestamptz
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  user_id bigint references users(id),
  status text not null,
  template_type text not null,
  project_path text not null,
  deploy_url text,
  bot_token_ref text,
  error_message text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table bot_tokens (
  ref text primary key,
  user_id bigint references users(id),
  encrypted_token text not null
);

create or replace function increment_tma_count(p_user_id bigint)
returns void as $$
  update users set tma_created = tma_created + 1 where id = p_user_id;
$$ language sql;
```

## Сборка и запуск

```bash
npm run build
npm start
```

Или для разработки:

```bash
npm run dev
```

## Тесты

```bash
npm test
```

## Подключение к Claude Desktop

Добавь в `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "tma-builder": {
      "command": "node",
      "args": ["D:/Projects/MCP/mcp-tma-builder/dist/index.js"],
      "env": {
        "SUPABASE_URL": "...",
        "SUPABASE_KEY": "...",
        "CLOUDFLARE_API_TOKEN": "...",
        "CLOUDFLARE_ACCOUNT_ID": "...",
        "ENCRYPTION_KEY": "...",
        "WORKSPACE_DIR": "/tmp/mcp-tma-workspaces"
      }
    }
  }
}
```

## Tools

### scaffold_tma

Создает проект из шаблона.

```json
{
  "user_id": 123456,
  "type": "shop",
  "name": "Sneakers Store",
  "theme": "dark",
  "colors": { "primary": "#fff", "secondary": "#ccc", "background": "#111" },
  "locale": "ru",
  "features": ["catalog", "cart", "checkout"]
}
```

Шаблоны: `landing`, `shop`, `game`, `quiz`, `menu`, `portfolio`.

### inject_ton

Добавляет TON Connect в проект.

```json
{
  "user_id": 123456,
  "project_id": "uuid",
  "features": ["wallet", "payments"],
  "network": "testnet"
}
```

### customize_in_docker

Запускает AI-агента для кастомизации и сборки.

```json
{
  "user_id": 123456,
  "project_id": "uuid",
  "agent": "claude",
  "prompt": "Сделай магазин кроссовок с каталогом Nike и Adidas",
  "playwright": false
}
```

### deploy_to_cloudflare

Деплоит собранный проект.

```json
{
  "user_id": 123456,
  "project_id": "uuid",
  "project_name": "sneakers-store"
}
```

### setup_bot

Настраивает Telegram-бота.

```json
{
  "user_id": 123456,
  "project_id": "uuid",
  "bot_token": "123:ABC-DEF",
  "webapp_url": "https://sneakers-store.pages.dev",
  "description": "Магазин кроссовок"
}
```

## Подписки

| | Free | Pro | Business |
|---|---|---|---|
| Шаблоны | landing, portfolio | + shop, menu, quiz | + game |
| TON | нет | wallet, payments | + nft, jettons |
| Лимит TMA | 1 | 10/мес | безлимит |
| AI-агент | codex | claude, codex | + gemini |
| Кастомный домен | нет | нет | да |
