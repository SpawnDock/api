# MCP TMA Knowledge Server — Design Spec

## Overview

MCP-сервер, выступающий как поисковик по базе знаний о разработке Telegram Mini Apps. AI-агент (внутри docker-git у пользователя) обращается к серверу через MCP-клиент, получает ответы на вопросы о TMA-разработке с ссылками на источники.

## Architecture

```
AI-агент (docker-git, у пользователя)
    |
    MCP tool: search({ query: "..." })
    |
    MCP-клиент (npm-пакет в шаблоне проекта)
    | HTTP
    v
Express сервер (VPS)
    |-- Rate limiter (10 req/s по IP)
    |-- CORS
    |-- /sse -> MCP SSE Transport
    |            |
    |            v
    |       MCP Server (один tool: search)
    |            |
    v            v
Docker-контейнер: Qwen Code
    |
    Локальные файлы документации (volume mount)
    |
    v
Ответ: текст + ссылки на источники
```

## Компоненты

### 1. Express HTTP-сервер

Обёртка над MCP-сервером. Обрабатывает HTTP-уровень.

- **Rate limiting:** 10 запросов в секунду по IP (настраивается через env)
- **CORS:** разрешает запросы от любых origin (MVP)
- **SSE endpoint:** `/sse` — MCP SSE транспорт для клиентов
- **Health check:** `GET /health` — для мониторинга

Env-переменные:
```
PORT=3000
RATE_LIMIT_RPS=10
QWEN_API_URL=http://localhost:8080
QWEN_TIMEOUT_MS=60000
```

Rate limiting реализуется через `express-rate-limit` с окном 1 секунда и лимитом `RATE_LIMIT_RPS` запросов. CORS: `Access-Control-Allow-Origin: *` без credentials — достаточно для MVP, SSE без auth-заголовков.

### 2. MCP Server

Один tool, без resources.

#### Tool: `search`

AI-агент формирует поисковый запрос на естественном языке. Бэкенд передаёт его Qwen Code, который ищет по локальным файлам документации и формирует ответ.

**Input:**
```json
{
  "query": "string — поисковый запрос на естественном языке"
}
```

**Output:**
```json
{
  "answer": "string — развёрнутый ответ от Qwen",
  "sources": [
    {
      "file": "string — путь к файлу-источнику",
      "section": "string — секция или заголовок"
    }
  ]
}
```

**Валидация input:**
- `query` обязателен, непустая строка, максимум 2000 символов

**Обработка ошибок (MCP tool result с `isError: true`):**
- Qwen недоступен: `{ content: [{ type: "text", text: '{"error": "Knowledge service unavailable"}' }], isError: true }`
- Таймаут (QWEN_TIMEOUT_MS): аналогично с `"error": "Search timeout"`
- Некорректный query: `"error": "Query is required and must be under 2000 characters"`
- Rate limit: HTTP 429 на уровне Express (до MCP не доходит)

**Fallback:** если Qwen вернул текст без структурированных sources, оборачиваем как `{ answer: <raw text>, sources: [] }`

### 3. Qwen Code контейнер

Docker-контейнер с Qwen Code, доступный по OpenAI-совместимому HTTP API. Файлы документации примонтированы как volume. Только Qwen читает файлы напрямую — MCP-сервер обращается к Qwen по HTTP.

**Docker image:** `qwenlm/qwen3-coder` (или актуальный образ Qwen Coder с OpenAI-compatible API). Требует GPU или достаточно RAM для CPU inference.

**API контракт (OpenAI-compatible):**

Запрос от MCP-сервера к Qwen:
```
POST {QWEN_API_URL}/v1/chat/completions
Content-Type: application/json

{
  "model": "qwen3-coder",
  "messages": [
    { "role": "system", "content": "<system prompt — см. ниже>" },
    { "role": "user", "content": "<query от пользователя>" }
  ],
  "temperature": 0.3,
  "response_format": { "type": "json_object" }  // опционально, если Qwen поддерживает
}
```

Ответ от Qwen:
```json
{
  "choices": [
    {
      "message": {
        "content": "{\"answer\": \"...\", \"sources\": [...]}"
      }
    }
  ]
}
```

**Системный промпт для Qwen:**
```
You are a knowledge assistant for Telegram Mini App (TMA) development.
You have access to documentation files in /data/knowledge/.

When answering questions:
1. Search the documentation files for relevant information
2. Provide a clear, actionable answer in Russian
3. Include code examples when applicable
4. Always respond with valid JSON in this format:
{
  "answer": "your detailed answer here",
  "sources": [
    {"file": "relative/path/to/file.md", "section": "Section Title"}
  ]
}

If you cannot find relevant information, set sources to an empty array
and answer based on your general knowledge about TMA development.
```

### 4. База знаний (knowledge/)

Markdown-файлы с документацией по TMA-разработке.

Структура:
```
knowledge/
  guides/
    getting-started.md      — начало разработки TMA
    webapp-api.md           — WebApp API: ready, MainButton, BackButton, HapticFeedback
    navigation.md           — паттерны навигации, роутинг
    theming.md              — тема, цвета, themeParams, themeChanged
    ton-connect.md          — интеграция TON Connect
    common-mistakes.md      — типичные ошибки
    deploy/
      cloudflare-pages.md   — деплой на Cloudflare Pages
      vercel.md             — деплой на Vercel
      github-pages.md       — деплой на GitHub Pages
  templates/
    shop/
      prompt.md             — системный промпт для AI-агента
      components.md         — описание компонентов (каталог, корзина, checkout)
    game/
      prompt.md
      components.md
    landing/
      prompt.md
      components.md
    quiz/
      prompt.md
      components.md
    menu/
      prompt.md
      components.md
    portfolio/
      prompt.md
      components.md
  reference/
    twa-sdk.md              — справочник TWA SDK API
    telegram-bot-api.md     — справочник Telegram Bot API (WebApp часть)
```

### 5. MCP-клиент (npm-пакет)

Отдельный npm-пакет `mcp-tma-client`. Работает как stdio-to-SSE bridge: AI-агент (docker-git) запускает его как subprocess по stdio, а клиент подключается к удалённому MCP-серверу по SSE и проксирует запросы/ответы.

- С точки зрения AI-агента — это локальный MCP-сервер (stdio)
- С точки зрения бэкенда — это SSE-клиент
- Настроен в шаблоне проекта, пользователь не пишет код

Конфигурация в шаблоне проекта (`.mcp.json` или аналог):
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

## User Flow

1. Пользователь получает шаблон проекта (npm-проект с настроенным MCP-клиентом)
2. Запускает docker-git, AI-агент начинает работу
3. Агент вызывает `search("как реализовать корзину в TMA")`
4. MCP-клиент отправляет запрос на бэкенд
5. Express проверяет rate limit, передаёт в MCP Server
6. MCP Server вызывает Qwen Code API с запросом
7. Qwen ищет по файлам документации, формирует ответ
8. Ответ + ссылки на источники возвращаются агенту
9. Агент использует знания для реализации

## Инфраструктура (VPS)

Один VPS, docker-compose:

```yaml
services:
  mcp-server:
    build:
      context: .
      dockerfile: Dockerfile
    ports:
      - "3000:3000"
    environment:
      - PORT=3000
      - QWEN_API_URL=http://qwen:8080
      - QWEN_TIMEOUT_MS=60000
      - RATE_LIMIT_RPS=10
    restart: unless-stopped
    depends_on:
      qwen:
        condition: service_healthy

  qwen:
    image: qwenlm/qwen3-coder
    # Порт НЕ проброшен на хост — доступ только через внутреннюю сеть Docker
    volumes:
      - ./knowledge:/data/knowledge
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8080/v1/models"]
      interval: 10s
      timeout: 5s
      retries: 30
      start_period: 120s
```

**Dockerfile (mcp-server):**
```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY dist/ ./dist/
EXPOSE 3000
CMD ["node", "dist/index.js"]
```

Файлы knowledge монтируются только в Qwen-контейнер. MCP-сервер не читает файлы напрямую — он отправляет запросы Qwen по HTTP.

## Scope MVP

**В MVP:**
- Express + MCP SSE сервер с одним tool `search`
- Qwen Code контейнер с API
- База знаний (markdown-файлы)
- npm-пакет mcp-tma-client
- Rate limit по IP
- docker-compose для деплоя

**Не в MVP (потом):**
- API-ключи и аутентификация
- Тиры подписок
- Telegram-бот для регистрации
- Оплата через Stars
- Метрики и аналитика запросов
- Кэширование ответов Qwen

## Deliverables

1. **mcp-tma-builder/** — бэкенд (Express + MCP + Qwen интеграция)
2. **mcp-tma-client/** — npm-пакет тонкого клиента
3. **knowledge/** — база знаний (markdown-файлы)
4. **docker-compose.yml** — инфраструктура

## Tech Stack

- **Бэкенд:** TypeScript, Express, `@modelcontextprotocol/sdk`
- **AI:** Qwen Code (Docker-контейнер)
- **Клиент:** TypeScript, `@modelcontextprotocol/sdk`
- **Инфра:** Docker, docker-compose, VPS
