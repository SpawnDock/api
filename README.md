# mcp-tma-builder

MCP-сервер знаний по разработке Telegram Mini Apps. AI-агент (внутри docker-git) спрашивает — сервер отвечает, используя Qwen Code и базу документации.

## Архитектура

```
AI-агент (docker-git у пользователя)
    |
    MCP tool: search({ query: "..." })
    |
    mcp-tma-client (npm-пакет, stdio-to-SSE bridge)
    | HTTP
    v
Express сервер (VPS)
    |-- Rate limit (10 req/s по IP)
    |-- /sse -> MCP SSE Transport
    |             |
    v             v
         Qwen Code (Docker-контейнер)
              |
              Файлы документации (knowledge/)
```

## Требования

- Node.js 20+
- Docker + Docker Compose
- GPU или достаточно RAM для Qwen Code

## Установка

```bash
git clone https://github.com/SpawnDock/MCP.git
cd MCP
npm install
cp .env.example .env
```

## Переменные окружения

```
PORT=3000
RATE_LIMIT_RPS=10
QWEN_API_URL=http://localhost:8080
QWEN_TIMEOUT_MS=60000
```

## Запуск (разработка)

```bash
npm run build
npm start
```

Или:

```bash
npm run dev
```

## Запуск (продакшен, Docker)

```bash
npm run build
docker compose up -d
```

Поднимаются два контейнера:
- `mcp-server` — Express + MCP SSE на порту 3000
- `qwen` — Qwen Code с примонтированной `knowledge/`

Qwen стартует долго (загрузка модели). Сервер ждёт готовности через healthcheck.

## Тесты

```bash
npm test
```

## Tool: search

Единственный MCP tool. Принимает запрос на естественном языке, Qwen ищет по документации и формирует ответ.

**Input:**
```json
{
  "query": "как реализовать корзину в TMA"
}
```

**Output:**
```json
{
  "answer": "Для корзины используйте React-контекст...",
  "sources": [
    { "file": "templates/shop/components.md", "section": "Cart" },
    { "file": "guides/webapp-api.md", "section": "MainButton" }
  ]
}
```

Ограничения: query не пустой, максимум 2000 символов.

## База знаний (knowledge/)

```
knowledge/
  guides/
    getting-started.md      -- начало разработки TMA
    webapp-api.md           -- WebApp API (MainButton, BackButton, HapticFeedback...)
    navigation.md           -- роутинг, BackButton, deep linking
    theming.md              -- темы, CSS-переменные, dark/light
    ton-connect.md          -- TON Connect интеграция
    common-mistakes.md      -- типичные ошибки
    deploy/
      cloudflare-pages.md
      vercel.md
      github-pages.md
  templates/
    shop/                   -- промпт + компоненты для магазина
    game/                   -- игра (Canvas/Phaser)
    landing/                -- лендинг
    quiz/                   -- квиз
    menu/                   -- ресторанное меню
    portfolio/              -- портфолио
  reference/
    twa-sdk.md              -- справочник @twa-dev/sdk
    telegram-bot-api.md     -- Bot API (WebApp часть)
```

## MCP-клиент (для пользователей)

npm-пакет `mcp-tma-client` в `packages/mcp-tma-client/`. Работает как stdio-to-SSE bridge — AI-агент видит его как локальный MCP-сервер, а он проксирует запросы на бэкенд.

Конфигурация в проекте пользователя (`.mcp.json`):

```json
{
  "mcpServers": {
    "tma-knowledge": {
      "command": "npx",
      "args": ["mcp-tma-client"],
      "env": {
        "MCP_SERVER_URL": "https://tma-api.example.com/sse"
      }
    }
  }
}
```

## Структура проекта

```
src/
  index.ts          -- точка входа, запуск Express
  server.ts         -- Express: CORS, rate limit, health, SSE
  mcp.ts            -- MCP server, tool search
  config.ts         -- env-переменные
  qwen/
    client.ts       -- HTTP-клиент к Qwen API
    parser.ts       -- парсинг ответа, fallback
    prompts.ts      -- системный промпт
packages/
  mcp-tma-client/   -- npm-пакет тонкого клиента
knowledge/          -- база знаний (markdown)
Dockerfile
docker-compose.yml
```
