#!/bin/bash
# diy-part1.sh
set -euo pipefail

# 1. 拉取 luci-theme-proton2025 主题
rm -rf package/luci-theme-proton2025
git clone --depth 1 https://github.com/ChesterGoodiny/luci-theme-proton2025.git package/luci-theme-proton2025
echo "✅ 已拉取 luci-theme-proton2025"

# 2. 拉取 daeuniverse/openwrt-packages，仅保留 honk / luci-app-honk / luci-lib-daeuniverse / vmlinux-btf-builtin
rm -rf package/daeuniverse
git clone --depth 1 https://github.com/daeuniverse/openwrt-packages.git package/daeuniverse
# 保留 .git 以便 luci.mk 为 luci-app-honk / luci-lib-daeuniverse 生成正确版本号
rm -rf \
  package/daeuniverse/dae \
  package/daeuniverse/luci-app-dae \
  package/daeuniverse/vmlinux-btf \
  package/daeuniverse/.github \
  package/daeuniverse/docs \
  package/daeuniverse/keys \
  package/daeuniverse/scripts \
  package/daeuniverse/src

# 提取上游版本与 tag（默认为 0.1.0_beta7 / v0.1.0-beta.7）
HONK_VER="$(sed -n 's/^PKG_VERSION:=\$(if \$(HONK_VERSION),\$(HONK_VERSION),\([^)]*\))/\1/p' package/daeuniverse/honk/Makefile | head -n1)"
HONK_TAG="$(sed -n 's/^HONK_GIT_TAG:=\$(if \$(HONK_GIT_TAG),\$(HONK_GIT_TAG),\([^)]*\))/\1/p' package/daeuniverse/honk/Makefile | head -n1)"
HONK_VER="${HONK_VER:-0.1.0_beta7}"
HONK_TAG="${HONK_TAG:-v0.1.0-beta.7}"
echo "✅ honk 目标版本: ${HONK_VER} (${HONK_TAG})"

# 3. 生成独立的 prepare-honk.sh（避免 Make Build/Prepare 二次展开 $$ 变量）
cat > package/daeuniverse/honk/prepare-honk.sh << 'EOF'
#!/bin/sh
set -eu
TAG="$1"
DL_DIR="$2"
PKG_BUILD_DIR="$3"

TARBALL="honk-core-${TAG}-aarch64-unknown-linux-musl-full.tar.gz"
DIR_NAME="honk-core-${TAG}-aarch64-unknown-linux-musl-full"
URL="https://github.com/daeuniverse/honk/releases/download/${TAG}/${TARBALL}"
SHA_URL="https://github.com/daeuniverse/honk/releases/download/${TAG}/SHA256SUMS"

mkdir -p "$DL_DIR" "$PKG_BUILD_DIR"
curl -fsSL --retry 3 "$SHA_URL" -o "$PKG_BUILD_DIR/SHA256SUMS"
EXPECTED_SHA="$(awk -v f="$TARBALL" '$2 == f {print $1}' "$PKG_BUILD_DIR/SHA256SUMS")"
test -n "$EXPECTED_SHA"

if [ ! -f "$DL_DIR/$TARBALL" ] || ! echo "$EXPECTED_SHA  $DL_DIR/$TARBALL" | sha256sum -c - >/dev/null 2>&1; then
  curl -fsSL --retry 3 "$URL" -o "$DL_DIR/$TARBALL.tmp"
  mv -f "$DL_DIR/$TARBALL.tmp" "$DL_DIR/$TARBALL"
fi
echo "$EXPECTED_SHA  $DL_DIR/$TARBALL" | sha256sum -c -

tar -xzf "$DL_DIR/$TARBALL" -C "$PKG_BUILD_DIR" "${DIR_NAME}/honk-core" "${DIR_NAME}/LICENSE"
mv -f "$PKG_BUILD_DIR/${DIR_NAME}/honk-core" "$PKG_BUILD_DIR/honk-core"
mv -f "$PKG_BUILD_DIR/${DIR_NAME}/LICENSE" "$PKG_BUILD_DIR/LICENSE"
rm -rf "$PKG_BUILD_DIR/${DIR_NAME}"
chmod +x "$PKG_BUILD_DIR/honk-core"
EOF
chmod 755 package/daeuniverse/honk/prepare-honk.sh

# 4. 重写 honk/Makefile：直接封装官方静态链接的 musl-full 预编译包，跳过 Rust/nightly 编译并保留完整 eBPF ELF 段
cat > package/daeuniverse/honk/Makefile << 'EOF'
# OpenWrt package: honk (prebuilt static musl-full binary wrapper)

PKG_DIR:=$(patsubst %/,%,$(dir $(abspath $(lastword $(MAKEFILE_LIST)))))

include $(TOPDIR)/rules.mk

RSTRIP:=:
STRIP:=:

PKG_NAME:=honk
PKG_VERSION:=__HONK_VER__
PKG_RELEASE:=1
HONK_GIT_TAG:=__HONK_TAG__

PKG_LICENSE:=GPL-3.0-only
PKG_LICENSE_FILES:=LICENSE
PKG_BUILD_DIR:=$(BUILD_DIR)/$(PKG_NAME)-$(PKG_VERSION)

include $(INCLUDE_DIR)/package.mk

define Package/honk
  SECTION:=net
  CATEGORY:=Network
  SUBMENU:=Web Servers/Proxies
  TITLE:=eBPF transparent proxy engine (honk-core) with embedded UI
  URL:=https://github.com/daeuniverse/honk
  LICENSE:=GPL-3.0-only
  DEPENDS:=+libstdcpp +kmod-veth +kmod-sched-core +kmod-sched-bpf \
           +kmod-nft-core +kmod-nft-queue +kmod-nfnetlink-queue \
           +kmod-nf-conntrack +vmlinux-btf-builtin +v2ray-geoip +v2ray-geosite
endef

define Package/honk/description
 honk is an eBPF transparent proxy engine (prebuilt static musl-full binary
 with Clash API, native API, and embedded doona dashboard).
endef

define Build/Prepare
	sh "$(PKG_DIR)/prepare-honk.sh" "$(HONK_GIT_TAG)" "$(DL_DIR)" "$(PKG_BUILD_DIR)"
endef

define Build/Compile
	true
endef

define Package/honk/conffiles
/etc/config/honk
/etc/honk/config.dae
endef

define Package/honk/preinst
#!/bin/sh
[ -z "$${IPKG_INSTROOT}" ] || exit 0
enabled="$$(uci -q get honk.config.enabled)"
[ -z "$$enabled" ] || echo "$$enabled" > /tmp/honk-autostart
exit 0
endef

define Package/honk/postinst
#!/bin/sh
[ -z "$${IPKG_INSTROOT}" ] || exit 0
case "$$(uci -q get honk.config.enabled)" in
1|on|true|yes|enabled) /etc/init.d/honk restart ;;
esac
exit 0
endef

define Package/honk/install
	$(INSTALL_DIR) $(1)/usr/bin
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/honk-core $(1)/usr/bin/honk-core
	$(INSTALL_DIR) $(1)/usr/share/licenses/honk
	$(INSTALL_DATA) $(PKG_BUILD_DIR)/LICENSE $(1)/usr/share/licenses/honk/LICENSE
	$(INSTALL_DIR) $(1)/etc/init.d
	$(INSTALL_BIN) $(PKG_DIR)/files/honk.init $(1)/etc/init.d/honk
	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) $(PKG_DIR)/files/honk.config $(1)/etc/config/honk
	$(INSTALL_DIR) $(1)/etc/uci-defaults
	$(INSTALL_BIN) $(PKG_DIR)/files/honk.uci-defaults $(1)/etc/uci-defaults/90-honk-autostart
	$(INSTALL_DIR) $(1)/etc/honk
	$(INSTALL_CONF) $(PKG_DIR)/files/config.dae $(1)/etc/honk/config.dae
	$(INSTALL_DIR) $(1)/lib/upgrade/keep.d
	printf '%s\n' '/etc/honk/data/' > $(1)/lib/upgrade/keep.d/honk
	$(INSTALL_DIR) $(1)/usr/share/honk
	$(LN) ../v2ray/geoip.dat $(1)/usr/share/honk/geoip.dat
	$(LN) ../v2ray/geosite.dat $(1)/usr/share/honk/geosite.dat
endef

$(eval $(call BuildPackage,honk))
EOF

sed -i "s/__HONK_VER__/${HONK_VER}/g; s/__HONK_TAG__/${HONK_TAG}/g" package/daeuniverse/honk/Makefile
echo "✅ 已生成 honk 预编译封装 Makefile"
