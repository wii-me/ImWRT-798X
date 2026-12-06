# AI Agent Guardrails for `wii-me/ImmortalWrt-RAX3000M`

When modifying, building, verifying, or auditing firmware and router configs for this repository, strictly follow every rule below learned from prior builds and deployments.

## 1. Public Repo Secret-Safety Gate (Non-Negotiable)
- **Public Repository**: `wii-me/ImmortalWrt-RAX3000M` is a **PUBLIC** repository (`isPrivate: false`).
- **Forbidden Personal Files**: NEVER create, stage, or commit `files/etc/config/wireless` (contains personal Wi-Fi PSKs), `files/etc/crontabs/root`, or any file containing personal router configs, PPPoE usernames/passwords, WAN IPs, custom domains, proxy node URIs, or subscription URLs.
- **Pre-Push Verification**: Before every `git push` or release update:
  1. Assert `test ! -e files/etc/config/wireless && test ! -e files/etc/crontabs/root`.
  2. Scan modified/staged files to confirm ZERO passwords, personal SSIDs, proxy node URIs, or personal domains/IPs are present.

## 2. Build & Packaging Rules (`scripts/diy-part1.sh` & `mt7981-ax3000.config`)
- **No Inline Shell `$` Variables in `Build/Prepare`**: GNU Make expands `define Build/Prepare` twice. Never put shell variable assignments (`EXPECTED_SHA=...` / `$$(awk ...)`) inside `Build/Prepare` in `package/daeuniverse/honk/Makefile`. Put download/SHA256/extract logic into standalone `package/daeuniverse/honk/prepare-honk.sh` and invoke `sh "$(PKG_DIR)/prepare-honk.sh" "$(HONK_GIT_TAG)" "$(DL_DIR)" "$(PKG_BUILD_DIR)"` from the Makefile. Always dry-test `prepare-honk.sh` locally in `/tmp` and run a Makefile recipe TAB check before pushing.
- **Preserve Embedded eBPF ELF Sections**: Keep `RSTRIP:=:` and `STRIP:=:` in `package/daeuniverse/honk/Makefile` so OpenWrt's strip step never corrupts `honk-core`.
- **Preserve `luci.mk` Git Versioning**: Do NOT delete `package/daeuniverse/.git` in `scripts/diy-part1.sh` so OpenWrt's `feeds/luci/luci.mk` generates proper `YY.DDD.SSSSS~<hash>` versions for `luci-app-honk`, `luci-lib-daeuniverse`, and `luci-i18n-daeuniverse-zh-cn` instead of `0`.
- **Keep Packages Aligned**:
  - Built-in required: `luci-theme-proton2025`, `luci-theme-bootstrap`, `tailscale`, `luci-app-tailscale-community`, `luci-i18n-tailscale-community-zh-cn`, `honk`, `luci-app-honk`, `luci-lib-daeuniverse`, `luci-i18n-daeuniverse-zh-cn`, `vmlinux-btf-builtin`, `v2ray-geoip`, `v2ray-geosite`, `luci-app-turboacc-mtk`, `kmod-tcp-bbr`, `blockd`.
  - Trimmed / forbidden: `luci-theme-aurora`, `ksmbd-server`, `luci-app-ksmbd`, `wsdd2`, `miniupnpd`, `miniupnpd-nftables`, `luci-app-upnp`, `luci-app-eqos-mtk`, `mtkhqos_util`, and any `homeproxy` files.

## 3. GitHub Actions CI Rules (`.github/workflows/ImmortalWrt-25.12.yml`)
- **Manual Only**: Keep `workflow_dispatch` only (no daily `schedule` cron) so automated builds are driven intelligently on demand.
- **Harden `apt` Step**: Keep `timeout-minutes: 15`, `DEBIAN_FRONTEND=noninteractive`, and `-o Acquire::Retries=3 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30`. If the `apt` step ever exceeds ~10 minutes with no progress, cancel and re-trigger immediately instead of waiting.
- **Always Persist Real Compiler Caches**: OpenWrt writes `ccache` to `$(TOPDIR)/.ccache` and Go build cache to `CONFIG_GOLANG_BUILD_CACHE_DIR` (NOT `~/.ccache`). Keep `CONFIG_CCACHE_DIR="/workdir/openwrt/.ccache"`, `CONFIG_GOLANG_BUILD_CACHE_DIR="/workdir/openwrt/.go-build"`, and split `actions/cache/restore@v4` + `actions/cache/save@v4` (`if: success() || failure()`, `continue-on-error: true`) caching `/workdir/openwrt/.ccache`, `/workdir/openwrt/.go-build`, and `/workdir/openwrt/dl`.
- **Versioned Releases (Keep Latest 3)**: Each successful build publishes a dedicated tag `25.12-<YYYYMMDD_HHMM>-<rev>` and prunes releases/tags older than the latest 3 versions. Always resolve the latest tag dynamically with `gh release list -R wii-me/ImmortalWrt-RAX3000M -L 1 --json tagName -q '.[0].tagName'` instead of hardcoding a fixed tag name.
- **Expected Runtime**: Public GitHub runners provide **4 vCPUs** and unlimited free minutes (~45–70 min cold; substantially faster with warm `.ccache` and `.go-build`).

## 4. `files/` Sync & `uci-defaults` Ordering
- **Pulling Generic Router Scripts**: Always use `scp -O` (never scrape file contents from interactive PTY stdout, which injects `\r\n` and SSH banners), and never commit personal credentials.
- **Explicit File Permissions**: Explicitly restore `chmod 755` on `usr/bin/ipv6-switch` and `etc/uci-defaults/zz-99-custom-defaults` in the workflow's `files/` sync step.
- **Late `uci-defaults` Ordering**: Built-in scripts include `99-default-settings-chinese` and `turboacc`. Keep the `zz-` prefix on `files/etc/uci-defaults/zz-99-custom-defaults` so theme migration (`aurora`/`bootstrap` -> `/luci-static/proton2025`) and `distfeeds.list` (`video/packages.adb` comment-out) run **last**.

## 5. Mandatory Post-Build Release Verification
Before delivering any build:
1. Download assets to `dist/` and verify `sha256sum -c sha256sums` exits `0`.
2. Verify `*sysupgrade.itb` size is `< 70 MiB` (safe headroom on RAX3000M's `114 MiB` UBI partition).
3. Parse `immortalwrt-mediatek-filogic-cmcc_rax3000m.manifest` and assert all required packages are present (with non-`0` `luci-app-honk` / `luci-lib-daeuniverse` versions) and all trimmed packages are absent.

## 6. Post-Flash Router Health Audit Checklist
When auditing the live router after flashing:
- Check `uci get honk.config.enabled` equals `'1'` (do not rely solely on `pidof honk-core`).
- Check `ip addr show tailscale0` has its `100.x.x.x/32` IPv4 address and `ip route show table 52` is populated. Clicking LuCI's `自动配置防火墙` reloads `netifd`, which wipes `tailscale0`'s IPv4 and table `52`; always run `/etc/init.d/tailscale restart` afterward and verify LAN reachability.
- Verify `/etc/honk/config.dae` uses DoH/DoT for `remote_dns` (e.g. `https://1.1.1.1/dns-query`, never plain `udp://1.1.1.1:53` which causes `early eof` / `SERVFAIL`), keeps `dip(100.64.0.0/10) -> direct(must)`, and passes uncached overseas DNS tests with zero `SERVFAIL` in `logread`.
