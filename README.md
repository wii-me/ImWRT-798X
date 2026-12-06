# ImWRT-798X (CMCC RAX3000M / ImmortalWrt 25.12)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Target](https://img.shields.io/badge/Target-CMCC_RAX3000M_NAND-orange)
![ImmortalWrt](https://img.shields.io/badge/ImmortalWrt-25.12_(Linux_6.12)-green)

基于 [chasey-dev/immortalwrt-mt798x-rebase](https://github.com/chasey-dev/immortalwrt-mt798x-rebase)（`25.12` 分支）构建的 **中国移动 CMCC RAX3000M (NAND 闪存版)** 精简开源固件仓库。

重点面向日常稳定路由 + **Honk (eBPF 透明代理)** + **Tailscale** + **IPv6 三模开关**场景做了深度开箱即用整合，并把核心大件直接打包进高压缩只读 `/rom`，在 `114 MiB` UBI 闪存上留出充足的可写 `/overlay` 空间。

---

## 一、固件特性与内置组件

### 1. 基础环境与硬件特性
- **目标机型**：`cmcc_rax3000m`（MT7981 NAND，`mediatek/filogic`，`aarch64_cortex-a53`；也支持手动触发选择 `xiaomi_mi-router-ax3000t`、`glinet_gl-mt3000`、`xiaomi_redmi-router-ax6000-stock`）
- **内核与无线**：Linux `6.12` + MTK 原厂闭源无线驱动 `kmod-mt_wifi` + `kmod-mediatek_hnat` 硬件加速
- **原生 BTF / eBPF 支持**：开启 `CONFIG_KERNEL_DEBUG_INFO_BTF=y`、`kmod-sched-bpf`、`kmod-veth`、`kmod-nft-queue`、`kmod-nfnetlink-queue`、`bpftool`，开箱直接支持 `honk` / `dae`
- **体积与空间**：采用 `1024K SquashFS` 高压缩；虽然内置了 `honk` 与 `tailscale`，成品 `.itb` 约 `43 MiB`（不额外增加运行内存），刷机后可写 `/overlay` 剩余空间接近 **49 MiB**（比先装精简固件再在线安装两套插件反而节省约 17 MiB 闪存）

### 2. 出厂默认参数
- **管理后台**：`http://192.168.2.1`（避开常见光猫 `192.168.1.1` 网段冲突）
- **管理员密码**：空密码（首次登录后请自行设置强密码）
- **默认 Wi-Fi**：`ImmortalWrt-2.4G` / `ImmortalWrt-5G`（无密码，国家码 `CN`，兼容升级时勾选「保留当前配置」可完全沿用你原有的 Wi-Fi 名称和密码）
- **TurboACC 默认值**：`fastpath='disabled'` + `tcpcca='bbr'`（出厂即兼容 `honk` 的 eBPF 转发路径，避免 HNAT 与透明代理冲突）

### 3. 已内置插件与开箱优化
- **默认主题**：[luci-theme-proton2025](https://github.com/ChesterGoodiny/luci-theme-proton2025)（保留约 15KB `luci-theme-bootstrap` 作为 LuCI 依赖兜底；从旧固件保留配置升级时，`zz-99-custom-defaults` 会自动将已移除的主题或 `bootstrap` 平滑迁移为 `proton2025`）
- **Honk 透明代理全家桶**：
  - `honk`（编译期拉取官方静态链接 `musl-full` 预编译二进制并通过校验封装为标准 `apk` 包，内嵌 `doona` Web 面板，禁用 `strip` 保留完整 eBPF ELF 段）
  - `luci-app-honk` + `luci-lib-daeuniverse` + `luci-i18n-daeuniverse-zh-cn`
  - `vmlinux-btf-builtin`（虚拟占位包，直接复用内核自带 `/sys/kernel/btf/vmlinux`）+ `v2ray-geoip` + `v2ray-geosite`
  - 预置 `@daeuniverse` 软件源与签名公钥，刷机后支持 `apk upgrade` 在线升级
- **Tailscale**：`tailscale` + `luci-app-tailscale-community` + 中文语言包
- **IPv6 三模开关（LuCI 集成）**：内置「全开 / 仅外网 IPv6（LAN 纯 IPv4）/ 彻底关闭」三模切换脚本（`/usr/bin/ipv6-switch`）与后台菜单「网络 → IPv6 开关」，支持联动 `honk` AAAA 拦截与 PPPoE `noipv6` 并完整保护虚拟网卡
- **软件源修复与保留清单**：首次启动自动注释 `distfeeds.list` 中失效的 `video/packages.adb` 行，避免 `apk update` 报退出码 99；`files/etc/sysupgrade.conf` 补充保留 `@daeuniverse` 源/公钥与 `tailscaled.state`
- **其他保留工具**：USB 存储自动挂载套件（`blockd`、exFAT/ext4/NTFS3/FAT32）、`luci-app-turboacc-mtk`、`luci-app-mtwifi-cfg`、`htop`、`nano`、`tcpdump`、`curl`、`openssh-sftp-server`、`zram-swap`

### 4. 已精简移除的组件（相对原上游模板）
- 移除：`KSMBD` / `wsdd2`、`UPnP`（`miniupnpd`）、`EQoS`（`mtkhqos_util`）、`luci-theme-aurora`、遗留 `homeproxy` 脚本及 `24.10` 旧分支工作流；关闭每日定时触发，改为按需手动编译。

---

## 二、仓库目录结构

```text
├── .github/workflows/
│   └── ImmortalWrt-25.12.yml            # 主构建工作流（workflow_dispatch，含 apt 防挂、真实缓存与保留最近 3 版 Release 清理）
├── files/                               # 编译时直接打包进固件 /rom 的自定义文件
│   ├── etc/
│   │   ├── apk/keys/daeuniverse.pem     # @daeuniverse 源签名公钥
│   │   ├── apk/repositories.d/daeuniverse.list
│   │   ├── config/turboacc              # 默认关闭 fastpath + 开启 BBR
│   │   ├── sysupgrade.conf              # 保留 @daeuniverse 源/公钥与 tailscaled.state
│   │   └── uci-defaults/zz-99-custom-defaults  # 切换 proton2025 主题 + 修复 distfeeds
│   ├── usr/bin/ipv6-switch              # IPv6 三模切换核心脚本
│   ├── usr/share/luci/menu.d/luci-app-ipv6.json
│   ├── usr/share/rpcd/acl.d/luci-app-ipv6.json
│   └── www/luci-static/resources/view/network/ipv6.js
├── scripts/
│   ├── diy-part1.sh                     # 拉取 proton2025 与 daeuniverse，生成 prepare-honk.sh 封装脚本
│   └── diy-part2.sh                     # 设置默认 IP 192.168.2.1 与默认主题 proton2025
├── mt7981-ax3000.config                 # 25.12 精简与新增包配置
├── feeds-25.12.conf.default             # 25.12 官方 5 个 feeds
├── feeds.conf.default                   # 上游基线 feeds 文件（25.12 构建不使用）
├── AGENTS.md                            # AI 助手构建/脱敏/校验规范
├── CHANGELOG.md                         # 版本更新日志
├── LICENSE                              # MIT 许可证
└── README.md
```

---

## 三、Fork 与云编译说明

1. Fork 本仓库后，进入 **Actions → `ImmortalWrt-25.12固件构建` → Run workflow**：
   - `device_model`：默认 `cmcc_rax3000m`
   - `enable_ebpf_kmods`：保持勾选 `true`
2. 构建产物以独立版本号发布至 **Releases**（Tag 形如 `25.12-YYYYMMDD_HHMM-r0-xxxxxxx`，自动保留最近 **3 个版本** 以便回滚并清理更早旧版）：
   - `*sysupgrade.itb`：系统升级页面刷入的固件文件
   - `sha256sums`：SHA256 校验文件
   - `immortalwrt-mediatek-filogic-cmcc_rax3000m.manifest`：内置软件包清单
   - `immortalwrt-mediatek-filogic-cmcc_rax3000m-nand-*.fip/bin`：底层 U-Boot / BL2 引导文件（日常系统升级**切勿刷入**）
3. **缓存加速**：工作流同时缓存 `/workdir/openwrt/.ccache`、`/workdir/openwrt/.go-build` 与 `/workdir/openwrt/dl`，并在编译失败时也能兜底保存进度，在公开仓库 4 核构建机上二次增量编译会明显提速。

---

## 四、刷机与刷后核验指南

### 1. 刷机步骤
1. **先备份**：在路由器后台 **系统 → 备份与升级** 生成并下载 `.tar.gz` 配置备份留底。
2. **上传刷入**：下载对应版本的 `*sysupgrade.itb` 并比对 `sha256sums`，在路由器后台上传：
   - **同为 ImmortalWrt 25.12 升级**：可勾选 **「保留当前配置」**，原有的宽带拨号、Wi-Fi 密码、端口转发、`honk` 与 `tailscale` 配置会完整保留；
   - **从其他分支/官方原版首次刷入**：建议**不勾选保留配置**，在局域网内刷完后按默认地址 `192.168.2.1` 重新配置。

### 2. 刷后必查清单
1. **`Tailscale` 网关与子网路由**：在 **服务 → Tailscale** 完成配对或配置后，如果点过 **「自动配置防火墙」**（会触发 `netifd` 重载清空运行时 `tailscale0` 地址与路由表 `52`），请在页面或 SSH 执行一次 **`/etc/init.d/tailscale restart`** 恢复子网访问。
2. **`Honk` 开机自启与 DNS 建议**：
   - 本固件默认内置 `honk`，首次使用需填写 `/etc/honk/config.dae`、开启开机自启（确认 `uci get honk.config.enabled` 为 `'1'`）并启动服务，面板默认监听 `9527` 端口。
   - 代理海外 DNS 上游推荐使用 DoH（例如 `'https://1.1.1.1/dns-query'`），避免部分节点转发 UDP/TCP 53 端口出现 `early eof` / `SERVFAIL`；同时建议路由规则里显式保留 `dip(100.64.0.0/10) -> direct(must)` 与 `pname(tailscaled) -> direct(must)`。
3. **快速体检命令**：
   ```sh
   uci get luci.main.mediaurlbase          # 应为 /luci-static/proton2025
   uci get honk.config.enabled             # 启用后应为 1
   ip addr show tailscale0                 # 启用后应有 100.x.x.x/32 地址
   /usr/bin/ipv6-switch status             # 查看当前 IPv6 模式
   apk update                              # 应退出 0 无 99 报错
   ```

---

## 五、致谢与上游项目

- 底层固件源码：[chasey-dev/immortalwrt-mt798x-rebase](https://github.com/chasey-dev/immortalwrt-mt798x-rebase)
- 初始构建模板：[hhCodingCat/ImWRT-798X](https://github.com/hhCodingCat/ImWRT-798X)
- 默认主题：[ChesterGoodiny/luci-theme-proton2025](https://github.com/ChesterGoodiny/luci-theme-proton2025)
- Honk 引擎与 LuCI：[daeuniverse/honk](https://github.com/daeuniverse/honk)、[daeuniverse/openwrt-packages](https://github.com/daeuniverse/openwrt-packages)
- Tailscale LuCI：[immortalwrt/luci (`luci-app-tailscale-community`)](https://github.com/immortalwrt/luci)
