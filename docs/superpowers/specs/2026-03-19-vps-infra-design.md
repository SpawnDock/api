# VPS Infrastructure Design — MCP Backend on Hetzner

## Context

Hackathon deployment of MCP backend (Node.js) with Qwen inference via Hugging Face Inference API on a single Hetzner CX22 VPS (2 vCPU, 4 GB RAM, 40 GB disk). Budget-minimal, reproducible, disposable.

GitHub repo `SpawnDock/MCP` is public.

## Approach

**OpenTofu + cloud-init** — single `tofu apply` creates the VPS and provisions it. Single `tofu destroy` tears everything down.

No Ansible, no Kubernetes, no remote state, no HTTPS/domain.

## File Structure

```
infra/
├── main.tf              # Hetzner VPS + firewall + SSH key
├── variables.tf         # hcloud_token, hf_token, ssh_public_key_path
├── outputs.tf           # Server IP address
├── cloud-init.yml.tpl   # cloud-init template
├── terraform.tfvars     # Secrets (gitignored)
└── .terraform.lock.hcl  # Provider lock
```

## OpenTofu Resources

| Resource | Purpose |
|----------|---------|
| `hcloud_ssh_key` | SSH access to VPS (reads key content via `file(var.ssh_public_key_path)`) |
| `hcloud_firewall` | Ports 22 (SSH), 3000 (MCP API) only |
| `hcloud_server` | CX22, Ubuntu 24.04, cloud-init attached |

**Provider:** `hetznercloud/hcloud`

**Secrets via variables:**
- `hcloud_token` — Hetzner API token
- `hf_token` — Hugging Face Inference API token
- `ssh_public_key_path` — file path to public SSH key (e.g. `~/.ssh/id_ed25519.pub`), read via `file()`

**State:** local `terraform.tfstate` only.

## cloud-init Flow

1. Install Docker + Docker Compose (official apt repo)
2. Clone `SpawnDock/MCP` (public repo) to `/opt/mcp`
3. Create `.env`:
   ```
   PORT=3000
   QWEN_API_URL=https://router.huggingface.co/hf-inference/v1
   HF_TOKEN=<injected from tofu variable>
   QWEN_MODEL=Qwen/Qwen3-Coder
   QWEN_TIMEOUT_MS=60000
   RATE_LIMIT_RPS=10
   ```
4. Run `docker compose -f docker-compose.prod.yml up -d --build`
5. Smoke test: retry `curl http://localhost:3000` up to 30s, log result

**Logs:** SSH into server, run `docker compose -f docker-compose.prod.yml logs -f` in `/opt/mcp`.

## Changes to Existing Code

| File | Change |
|------|--------|
| `src/qwen/client.ts` | Add `Authorization: Bearer ${HF_TOKEN}` header when `HF_TOKEN` is set; use `QWEN_MODEL` env var instead of hardcoded `"qwen3-coder"` |
| `src/config.ts` | Add `HF_TOKEN` (optional, default empty) and `QWEN_MODEL` (default `"qwen3-coder"`). Keep `QWEN_API_URL` default as `http://localhost:8080` so local dev is unaffected — production `.env` overrides it |
| `Dockerfile` | Multi-stage build: stage 1 `npm ci && npm run build`, stage 2 copies `dist/` and runs. Fixes current issue where `dist/` is gitignored but Dockerfile expects it |
| `docker-compose.prod.yml` | New file — only `mcp-server` service (build from Dockerfile), env_file `.env`, no `qwen` container |
| `docker-compose.yml` | Unchanged — stays for local dev with local Qwen |
| `.gitignore` | Add `infra/terraform.tfvars`, `infra/.terraform/`, `infra/*.tfstate*` |

## Deployment Flow

```
tofu apply
    → Hetzner creates CX22 (Ubuntu 24.04)
    → cloud-init: install docker, clone repo, create .env, docker compose up --build
    → MCP backend on :3000, Qwen via HF Inference API
    → smoke test confirms service is up

tofu destroy
    → VPS deleted, nothing left
```

## Out of Scope (YAGNI)

- HTTPS / domain setup
- CI/CD for deployment
- Remote state backend
- Ansible / Kubernetes / Helm
- Local Qwen inference on VPS (not enough RAM)
