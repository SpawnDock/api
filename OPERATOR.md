# Инструкция оператора: SpawnDock API (Docker Compose)

Документ описывает **продакшен-разворот** из `docker-compose.prod.yml`, режимы Qwen, доступ к Docker socket для `QWEN_MODE=container`, и **HTTPS** через Caddy.

## Состав стека

| Сервис | Назначение |
|--------|------------|
| `qwen-search` | Одноразовый job: собирает образ `spawndock/qwen-search:prod` для вызовов `docker run` из MCP. |
| `mcp-server` | Control plane, MCP (`/sse`), туннель preview, поиск по базе знаний. |
| `bot` | Telegram polling-бот; `CONTROL_PLANE_URL=http://mcp-server:3000`. |
| `caddy` | Только при подключении `docker-compose.https.yml`: TLS и прокси на `mcp-server:3000`. |

## Быстрый старт (HTTP, порт 3000)

```bash
cd /path/to/repo/api
cp .env.example .env
# заполните секреты и HF_TOKEN / Qwen при необходимости
mkdir -p data/state
docker compose -f docker-compose.prod.yml up -d --build
curl -fsS http://127.0.0.1:3000/health
```

## Режимы Qwen (`QWEN_MODE`)

| Значение | Где выполняется LLM | Требования в Compose |
|----------|---------------------|----------------------|
| `http` (по умолчанию) | Внешний API (`QWEN_API_URL`, HF/OpenRouter) | Только `mcp-server` + сеть. |
| `cli` | Бинарь `qwen` **внутри** образа `mcp-server` | Обычно не используется в prod-образе (нет CLI в slim-сборке). |
| `container` | Каждый запрос: `docker run --rm` образа `QWEN_CONTAINER_IMAGE` | **Обязательны** смонтированный `docker.sock` и собранный образ `qwen-search` (делает одноразовый сервис в compose). |

Для `container` в `.env`:

```env
QWEN_MODE=container
QWEN_CONTAINER_IMAGE=spawndock/qwen-search:prod
QWEN_CONTAINER_RUNTIME=docker
QWEN_KNOWLEDGE_HOST_PATH=
```

В **docker-compose.prod.yml** каталог `./knowledge` с хоста монтируется в `/app/knowledge`. Для **`QWEN_MODE=container`** переменная **`QWEN_KNOWLEDGE_HOST_PATH` обязательна** и должна быть **тем же абсолютным путём на хосте**, что и каталог знаний (например `/opt/mcp/knowledge` или `/srv/spawndock-api/knowledge`), потому что `docker run -v` интерпретирует путь относительно демона Docker на хосте, а не пути внутри контейнера API.

### Безопасность Docker socket

`mcp-server` запускается от **root** (`user: "0:0"`), чтобы стабильно ходить в `/var/run/docker.sock`. Это даёт контроль над Docker на хосте с точки зрения возможностей API. Ограничьте доступ к API (firewall, TLS, ключи MCP). Для усиления можно заменить на `group_add` + GID группы `docker` на хосте и непривилегированного пользователя — см. раздел «Ужесточение» ниже.

## HTTPS (Caddy, Let’s Encrypt)

1. Запись DNS **A/AAAA** для `PUBLIC_HOST` должна указывать на эту машину.
2. Открыть **80/tcp** и **443/tcp** на firewall (см. `infra/main.tf` — правила добавлены для типового деплоя).
3. Запуск:

```bash
export PUBLIC_HOST=api.example.com
docker compose -f docker-compose.prod.yml -f docker-compose.https.yml up -d --build
```

4. В `.env` выставьте публичный URL с **https**:

```env
PUBLIC_ORIGIN=https://api.example.com
```

Проверка:

```bash
curl -fsS https://${PUBLIC_HOST}/health
```

Сертификаты хранятся в томе `caddy_data`. Для staging-тестов ACME можно временно добавить в `deploy/Caddyfile` глобальный блок `acme_ca https://acme-staging-v02.api.letsencrypt.org/directory` (не коммитить в прод без необходимости).

## Обновление только документации (`knowledge/`)

- При **HTTP / без отдельного тома**: пересоберите образ API и поднимите заново:  
  `docker compose -f docker-compose.prod.yml up -d --build`
- При **bind-mount** каталога знаний на хост: обновите файлы на диске и при `QWEN_MODE=container` убедитесь, что `QWEN_KNOWLEDGE_HOST_PATH` указывает на этот каталог; перезапуск контейнера обычно не обязателен для чтения с хоста.

## Полезные команды

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f mcp-server
docker compose -f docker-compose.prod.yml logs -f bot
docker images spawndock/qwen-search:prod
```

## Ужесточение (опционально)

- Убрать `user: "0:0"` у `mcp-server`, добавить в compose:

```yaml
group_add:
  - "${DOCKER_GID}"
```

На хосте: `getent group docker | cut -d: -f3` → записать в `.env` как `DOCKER_GID=…`.

- Ограничить `docker.sock` правами и использовать только read-only образы для поиска (текущий `qwen-search` уже монтирует корпус `:ro`).

## Связанные документы

- [DEPLOY.md](./DEPLOY.md) — Hetzner / OpenTofu / cloud-init.
- [docker/qwen-search/README.md](./docker/qwen-search/README.md) — образ Qwen CLI.
