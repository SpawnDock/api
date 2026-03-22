terraform {
  required_providers {
    hcloud = {
      source  = "hetznercloud/hcloud"
      version = "~> 1.49"
    }
  }
}

provider "hcloud" {
  token = var.hcloud_token
}

resource "hcloud_ssh_key" "default" {
  name       = "mcp-deploy-key"
  public_key = file(var.ssh_public_key_path)
}

resource "hcloud_firewall" "mcp" {
  name = "mcp-firewall"

  rule {
    direction = "in"
    protocol  = "tcp"
    port      = "22"
    source_ips = ["0.0.0.0/0", "::/0"]
  }

  rule {
    direction = "in"
    protocol  = "tcp"
    port      = "3000"
    source_ips = ["0.0.0.0/0", "::/0"]
  }

  rule {
    direction = "in"
    protocol  = "tcp"
    port      = "80"
    source_ips = ["0.0.0.0/0", "::/0"]
  }

  rule {
    direction = "in"
    protocol  = "tcp"
    port      = "443"
    source_ips = ["0.0.0.0/0", "::/0"]
  }
}

resource "hcloud_server" "mcp" {
  name        = "mcp-server"
  server_type = var.server_type
  location    = var.location
  image       = "ubuntu-24.04"
  ssh_keys    = [hcloud_ssh_key.default.id]

  firewall_ids = [hcloud_firewall.mcp.id]

  user_data = templatefile("${path.module}/cloud-init.yml.tpl", {
    hf_token                    = var.hf_token
    telegram_bot_token          = var.telegram_bot_token
    telegram_bot_username       = var.telegram_bot_username
    telegram_mini_app_short_name = var.telegram_mini_app_short_name
    public_origin               = var.public_origin
  })
}
