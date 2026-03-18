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
RATE_LIMIT_PER_SECOND=10
QWEN_API_URL=http://localhost:8080
KNOWLEDGE_DIR=/app/knowledge
```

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

**Обработка ошибок:**
- Qwen недоступен: `{ "error": "Knowledge service unavailable" }`
- Таймаут: `{ "error": "Search timeout" }`
- Rate limit: HTTP 429 на уровне Express (до MCP не доходит)

### 3. Qwen Code контейнер

Docker-контейнер с Qwen Code, доступный по HTTP API. Файлы документации примонтированы как volume.

- **API:** HTTP endpoint для запросов
- **Файлы:** директория `knowledge/` монтируется в контейнер
- **Задача:** получить запрос, найти релевантную информацию в файлах, сформировать ответ с указанием источников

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

Отдельный npm-пакет `mcp-tma-client`. Тонкий клиент, который:
- Подключается к бэкенду по SSE
- Предоставляет AI-агенту tool `search`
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
    build: .
    ports:
      - "3000:3000"
    environment:
      - QWEN_API_URL=http://qwen:8080
      - KNOWLEDGE_DIR=/app/knowledge
      - RATE_LIMIT_PER_SECOND=10
    volumes:
      - ./knowledge:/app/knowledge
    depends_on:
      - qwen

  qwen:
    image: qwen-code  # конкретный образ уточнить
    ports:
      - "8080:8080"
    volumes:
      - ./knowledge:/data/knowledge
```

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
