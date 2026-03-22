output "server_ip" {
  description = "Public IP address of the MCP server"
  value       = hcloud_server.mcp.ipv4_address
}

output "ssh_command" {
  description = "SSH command to connect to the server"
  value       = "ssh root@${hcloud_server.mcp.ipv4_address}"
}

output "mcp_url" {
  description = "MCP API base URL (HTTP on port 80 via Caddy)"
  value       = "http://${hcloud_server.mcp.ipv4_address}"
}
