#!/bin/bash
# diy-part2.sh
set -euo pipefail

# 1. 修改默认 IP 为 192.168.2.1
CONFIG_FILE="package/base-files/files/bin/config_generate"
if [ -f "$CONFIG_FILE" ]; then
  sed -i 's/192\.168\.1\.1/192.168.2.1/g; s/192\.168\.6\.1/192.168.2.1/g' "$CONFIG_FILE"
  echo "✅ 默认 IP 已更新为 192.168.2.1"
fi

# 2. 修改源码默认主题为 luci-theme-proton2025
LUCI_CFG="feeds/luci/modules/luci-base/root/etc/config/luci"
if [ -f "$LUCI_CFG" ]; then
  sed -i 's/luci-theme-bootstrap/luci-theme-proton2025/g' "$LUCI_CFG" 2>/dev/null || true
  sed -i 's/luci-theme-argon/luci-theme-proton2025/g' "$LUCI_CFG" 2>/dev/null || true
  sed -i 's/luci-theme-aurora/luci-theme-proton2025/g' "$LUCI_CFG" 2>/dev/null || true
  echo "✅ 默认主题已配置为 luci-theme-proton2025"
fi
