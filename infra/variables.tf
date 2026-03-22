variable "hcloud_token" {
  description = "Hetzner Cloud API token"
  type        = string
  sensitive   = true
}

variable "hf_token" {
  description = "Hugging Face Inference API token"
  type        = string
  sensitive   = true
}

variable "ssh_public_key_path" {
  description = "Path to SSH public key file"
  type        = string
  default     = "~/.ssh/id_ed25519.pub"
}

variable "server_type" {
  description = "Hetzner server type"
  type        = string
  default     = "cx22"
}

variable "location" {
  description = "Hetzner datacenter location"
  type        = string
  default     = "fsn1"
}

variable "telegram_bot_token" {
  description = "Telegram Bot API token"
  type        = string
  sensitive   = true
}

variable "telegram_bot_username" {
  description = "Telegram bot username used for Mini App deep links"
  type        = string
}

variable "telegram_mini_app_short_name" {
  description = "Telegram Mini App short name configured in BotFather"
  type        = string
}

variable "public_origin" {
  description = "Public origin URL for the server (e.g. http://IP or https://api.example.com — must match how users reach Caddy on 80/443)"
  type        = string
}

variable "public_host" {
  description = "Caddy site address from .env PUBLIC_HOST: use :80 for plain HTTP on all interfaces, or the public FQDN (e.g. api.example.com) for automatic HTTPS"
  type        = string
  default     = ":80"
}
