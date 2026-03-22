#cloud-config
package_update: true

packages:
  - ca-certificates
  - curl
  - git

runcmd:
  # Install Docker
  - install -m 0755 -d /etc/apt/keyrings
  - curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  - chmod a+r /etc/apt/keyrings/docker.asc
  - echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" > /etc/apt/sources.list.d/docker.list
  - apt-get update
  - apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin

  # Clone repo
  - git clone https://github.com/SpawnDock/MCP.git /opt/mcp

  # Create .env (after clone so /opt/mcp exists)
  - |
    printf '%s\n' \
      'PORT=3000' \
      'QWEN_API_URL=https://router.huggingface.co/hf-inference/v1' \
      'HF_TOKEN=${hf_token}' \
      'QWEN_MODEL=Qwen/Qwen3-Coder' \
      'QWEN_TIMEOUT_MS=60000' \
      'RATE_LIMIT_RPS=10' \
      'PUBLIC_ORIGIN=${public_origin}' \
      'PUBLIC_HOST=${public_host}' \
      'TELEGRAM_BOT_TOKEN=${telegram_bot_token}' \
      'TELEGRAM_BOT_USERNAME=${telegram_bot_username}' \
      'TELEGRAM_MINI_APP_SHORT_NAME=${telegram_mini_app_short_name}' \
      'STATE_FILE=/app/.spawndock/state.json' \
      'QWEN_KNOWLEDGE_HOST_PATH=/opt/mcp/knowledge' \
      > /opt/mcp/.env
  - chmod 0600 /opt/mcp/.env

  # Start services
  - cd /opt/mcp && docker compose -f docker-compose.prod.yml up -d --build

  # Smoke test
  - |
    for i in $(seq 1 15); do
      if curl -sf http://localhost/health > /dev/null 2>&1; then
        echo "MCP server is up" >> /var/log/cloud-init-mcp.log
        break
      fi
      sleep 2
    done
