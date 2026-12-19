# 🛰️ Warp.yaml · 一键部署你自己的 WARP 订阅

把 Cloudflare WARP 变成一条能直接粘进 **Mihomo / Clash Meta** 的订阅链接。

![登录页面](./img/1.png)
![后台页面](./img/2.png)

---

### 🚀 一键部署

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/CMToolbox/WARP.yaml)

1. 设置变量并绑定 KV 命名空间：
  - 变量名称填写**ADMIN**，值则为你的管理员密码，后点击 `保存`即可。
  - 在 `绑定`选项卡中选择 `添加绑定 +` > `KV 命名空间` > `添加绑定`，然后选择一个已有的命名空间或创建一个新的命名空间进行绑定。
  - `变量名称`填写**KV**，然后点击 `添加绑定`即可。

2. 点 **Deploy**，等 1–2 分钟。完成后会给你 `https://warp-yaml.<你的子域>.workers.dev` 这样的地址。

3. 访问后台：
   - 访问 `https://warp-yaml.<你的子域>.workers.dev` 输入管理员密码即可登录后台。

---

### ⚙️ Worker 手动部署

1. 部署 CF Worker：
   - 在 CF Worker 控制台中创建一个新的 Worker。
   - 将 [worker.js](https://github.com/CMToolbox/Warp.yaml/blob/main/_worker.js) 的内容粘贴到 Worker 编辑器中。
   - 在 `设置`选项卡中，选择 `+ 添加变量`。
     变量名称填写**ADMIN**，值则为你的管理员密码，后点击 `保存`即可。
   - 在 `设置`选项卡中，选择 `+ 添加绑定` > `KV 命名空间` > `添加绑定`，然后选择一个已有的命名空间或创建一个新的命名空间进行绑定。
     `变量名称`填写**KV**，然后点击 `添加绑定`即可。

2. 给 Workers绑定 自定义域： 
   - 在 workers控制台的 `域`选项卡，下方点击 `添加域名`。
   - 填入你已转入 CF 域名解析服务的次级域名，例如:`warp.google.com`后 点击`添加自定义域`，等待证书生效即可。

3. 访问后台：
   - 访问 `https://warp.google.com` 输入管理员密码即可登录后台。

---

### 🛠 Pages 上传 部署方法 

1. 部署 CF Pages：
   - 下载 [main.zip](https://github.com/CMToolbox/Warp.yaml/archive/refs/heads/main.zip) 文件，并点上 Star !!!
   - 点击前往 [CF Pages 部署页](https://dash.cloudflare.com/?to=/:account/workers-and-pages/create/pages)，选择 `上传资产`后，为你的项目取名后点击 `创建项目`，然后上传你下载好的 [main.zip](https://github.com/CMToolbox/Warp.yaml/archive/refs/heads/main.zip) 文件后点击 `部署站点`。
   - 部署完成后点击 `继续处理站点` 后，选择 `设置` > `+ 添加`。
     变量名称填写**ADMIN**，值则为你的管理员密码，后点击 `保存`即可。

2. 绑定 KV 命名空间：
   - 在 `设置`选项卡中选择 `绑定` > `+ 添加` > `KV 命名空间`，然后选择一个已有的命名空间或创建一个新的命名空间进行绑定。
   - `变量名称`填写**KV**，然后点击 `保存`。
   - 点击右上角 `创建新部署` 后，重新上传 [main.zip](https://github.com/CMToolbox/Warp.yaml/archive/refs/heads/main.zip) 文件后点击 `保存并部署` 即可。

3. 访问后台：
   - 访问 `https://warp.pages.dev` 输入管理员密码即可登录后台。

---

## 📖 使用教程

### 1. 打开并登录

访问你的 Worker 地址（`https://<你的域名>/`），输入 `ADMIN` 的密码 → 点「登录并进入面板」。
登录态是 30 天有效的 Cookie；同一 IP 连续输错 10 次会被锁 10 分钟。
登录页实时请求公开接口 `/stats`（免鉴权、不读 KV），管理面板实时请求同义别名
`/api/stats`（同路由、免鉴权）；读取失败时保留页面内置默认值。

### 2. 初始化（第一次必须做）

在「**WARP 凭证**」卡片底部点 **「初始化注册」** → 确认。弹窗会自动走完 2 步：

1. 注册 WireGuard 凭证
2. 注册 MASQUE 凭证


### 3. 复制订阅链接

「**订阅分发**」面板里的「订阅地址」就是你的订阅链接：

- **复制链接**：粘到客户端里
- **右侧二维码**：手机扫一下直接导入
- **导入 Clash**：尝试用 `clash://install-config?...` 唤起本机 Clash 客户端
- **导入小火箭**：尝试用 `shadowrocket://add/sub://...` 唤起 Shadowrocket（小火箭）添加订阅

**其它客户端**：同一个 token 加 `&format=v2ray` 即得 v2rayN / v2rayNG 订阅（`wireguard://` 链接的 Base64），
也可以让客户端自己按 UA 识别（UA 含 `v2ray` / `xray` 自动返回 v2ray 格式）。

> v2ray 订阅是**功能子集**：Xray / v2rayN 不支持 AmneziaWG 的混淆参数，也不支持 MASQUE，
> 因此只导出裸 WireGuard 节点，在会识别 WireGuard 握手特征的网络里可能被阻断。

### 3.1 在线优选（让订阅只留快的端点）

「**在线优选**」面板 → **开始测速** → 按延迟排序 → 选「保留最快 N 个」→ **保存优选**。

保存后 `/sub` 会把优选 IP 作为各协议端点（端口仍用各协议自己的端口列表），
客户端不必每次更新订阅都重新测速。**清除优选**可回到内置端点池。

> 测速探测的是各端点的 **TCP 443 握手延迟**，能反映「离你近不近」，但不等于 WARP 实际吞吐；
> AmneziaWG 走 UDP，浏览器无法直接测。

### 3.2 落地节点池（VPN Gate）

「**落地节点池**」面板显示当前节点数、上次拉取时间与缓存时长，**立即刷新**可强制重拉上游。
缓存默认 30 分钟（`VPNGATE_TTL` 可调）。上游列表本身由志愿者提供、几小时才换一批。

### 3.3 导出私钥（需要确认）

私钥**不再**随面板刷新自动拉取：点凭证卡片上的「显示」→ 确认 → 才调用 `GET /api/keys?confirm=1`，
并在服务端写一条导出审计记录（KV `auth:keysAudit`，保留最近 10 条）。公钥由 `/api/status` 直接提供，无需导出。

### 4. 可选：换成住宅 IP 出口（🏠 落地选择）

订阅里的「**🏠 落地选择**」分组默认首项是「**🚀 节点选择**」——不套任何落地，出口就是 WARP，
行为和以前完全一样。把「🏠 落地选择」切到某个 `JP住宅-1` 这样的落地节点，就变成两跳链式出口：

```
客户端 → 🏠 落地选择（选 JP住宅-1）→ 🚀 节点选择（WARP 载体）→ 目标站点
```

### ❓ 常见问题

- **提示「注册服务暂时不可用，请稍后重试」**：上游注册服务偶发不可用或被限流（`error code: 1015`），
  等一会儿再点一次即可；面板里会显示本次已尝试的次数，方便判断是否真的发出过请求。
- **只能看到登录框、样式全没了**：管理面板的页面/样式/脚本是从 `ADMIN_RAW_BASE` 反代下来的，
  raw 拉不到时就只剩内置的精简登录页（依然能登录，接口可用 curl 调）。确认仓库是公开的，
  或把 `ADMIN_RAW_BASE` 改成你自己的仓库地址。
- **登录一直 401 / 429**：401 是密码错，429 是失败太多被限流 10 分钟。
- **订阅返回 404**：`token` 不对（或刚被重置过），回面板重新复制链接。

---

## ⚙️ 环境变量与绑定

| 名称 | 是否必需 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `ADMIN` | ✅ **必填**（机密 / Secret） | — | 管理员密码，一切鉴权的根基。没配时所有 `/api/*` 返回 `503 未配置 ADMIN`。请用强密码，**不要**写进 `wrangler.toml` |
| `KV` | ✅ **必需**（KV 绑定） | — | KV 命名空间，**变量名必须叫 `KV`**。存凭证与订阅 token。没绑时 `/api/*` 返回 `500 未绑定 KV 命名空间`，`/sub` 直接 404 |
| `SESSION_SECRET` | 建议（机密 / Secret） | 回退用 `ADMIN` 派生 | 会话令牌（HMAC-SHA256）的签名密钥。单独设置的好处：改 `ADMIN` 密码不会踢掉其他已登录设备；不设也能用，但改密码即全员下线 |
| `VPNGATE_TTL` | 可选（变量） | `1800`（30 分钟） | 落地节点池缓存时长（秒，60–86400）。设得越短越接近实时，但对上游请求也越频繁 |
| `ADMIN_RAW_BASE` | 可选（变量） | 上游仓库 raw 地址 | 仅在非 Pages 形态（无 `env.ASSETS`）时用于反代管理面板与 `ips.json` |

---

<details>
<summary>🔧 实现原理与技术细节（想深入的同学点开）</summary>

### 一个文件的后端

后端只有一个 `_worker.js`（ESM，零外部依赖），管理面板是纯原生 HTML / CSS / JS，没有框架也没有打包。

```
_worker.js         后端唯一入口（Worker 与 Pages 高级模式共用），含 mihomo 订阅模板
wrangler.toml      Workers 部署配置（KV 绑定 + 默认环境变量）
admin/login.html   登录页（反代自 ADMIN_RAW_BASE，拉不到时回退内置精简版）
admin/index.html   管理面板
admin/app.css      面板与登录页共用样式
admin/app.js       面板逻辑（原生 JS）
admin/qr.js        订阅链接二维码生成
.dev.vars.example  机密模板：一键部署时用于提示填 ADMIN，本地 wrangler dev 打底
README.md          本文档
```

`demo/`、`tools/`、`test/`、`api/` 是本地参考资料与本机脚本，不参与线上运行（已在 `.gitignore` 里）。

### 订阅是怎么生成的

`CFG.endpoints` 给每个协议配一组 `ips` 和一组 `ports`，生成时**交叉展开（笛卡尔积：IP 外层、端口内层）**，
节点名格式是 `协议-序号`（序号按协议各自从 1 递增，节点名不含端点，端点写在节点的 `server` / `port` 里）：

| 协议 | `CFG.endpoints` 配置 | IP × 端口 | 节点数 | 节点类型 |
| --- | --- | --- | --- | --- |
| `AmneziaWG` | 14 个 CIDR（`8.6.112.0/24`、`8.34.70.0/24`、`8.34.146.0/24`、`8.35.211.0/24`、`8.39.125.0/24`、`8.39.204.0/24`、`8.39.214.0/24`、`8.47.69.0/24`、`162.159.192.0/24`、`162.159.195.0/24`、`188.114.96.0/24`、`188.114.97.0/24`、`188.114.98.0/24`、`188.114.99.0/24`，每次生成订阅时在各自网段内随机取 1 个主机地址，排除 `.0` 与 `.255`）× 3 个端口（`2408, 500, 1701`） | 14 × 3 | 42 | `wireguard` + `amnezia-wg-option` 混淆参数 |
| `MASQUE_H2` | 4 个 IP（`162.159.198.1/.2`、`162.159.199.1/.2`）× 7 个端口（`443, 500, 1701, 4500, 4443, 8443, 8095`） | 4 × 7 | 28 | `masque` + `network: h2`（TCP） |
| `MASQUE_H3` | 与 `MASQUE_H2` 共用同一份 MASQUE 配置 | 4 × 7 | 28 | `masque` + `network: quic`（QUIC） |

WARP 系合计 **98 个节点**。缺省端口：AmneziaWG `2408`、MASQUE `443`；配置缺失或端口非法时自动回退缺省值。
节点名冲突时会追加 `-2` / `-3`（mihomo 不允许重名节点）。

此外，YAML 订阅还会附带最多 **24 个 VPN Gate OpenVPN 落地节点**（`JP住宅-1` 这类命名，见下方「住宅落地」），
所以一份完整 YAML 订阅的 `proxies` 通常是 **98 个 WARP 节点 + 最多 24 个落地节点 = 最多 122 个节点**；
拉不到 VPN Gate 时就是 98 个节点（与是否带落地节点无关，WARP 节点数不变）。

端点也可以在线更新：**每次生成订阅**（YAML 与小火箭两条分支都会）实时 `fetch` 一次上游 `ips.json`
（`${ADMIN_RAW_BASE}/ips.json`，默认 `https://raw.githubusercontent.com/CMToolbox/Warp.yaml/refs/heads/main/admin/ips.json`，
透传访问者请求的 `User-Agent`（请求未带 UA 时不主动设置），**3 秒超时**）。该文件与 `_worker.js` 内置的 `CFG.endpoints` 同结构：
`{"AmneziaWG":{"ips":[...],"ports":[...]},"MASQUE":{"ips":[...],"ports":[...]}}`。
合法协议的配置块按 key 覆盖内置同名项（只改 `MASQUE` 就只影响 H2 / H3，`AmneziaWG` 继续用内置值），
拉取失败（网络异常 / 超时 / 非 2xx / 非 JSON / 结构非法）或某个 key 非法时一律回退内置 `CFG.endpoints`，
**不会导致订阅失败**（和 VPN Gate 一样，不是生成订阅的前置条件）；并发请求各自解析，不修改全局内置配置。
所以节点数会随上游 `ips.json` 变化，默认配置仍是上面的 **98 个节点**
（`AmneziaWG: 42` / `MASQUE_H2: 28` / `MASQUE_H3: 28`），当前生效的数量可直接看公开 JSON 统计接口 `GET /stats`。

`ips` 的每个条目既可以是普通 IP（如 `162.159.198.1`，原样使用），也可以是 IPv4 CIDR（如
`162.159.192.0/24`）：CIDR 条目在**每次请求 `/sub` 时**于该网段内随机取 1 个主机地址（prefix ≤ 30
排除网络地址与广播地址，`/31`、`/32` 不过滤，`/32` 即该地址本身），但仍然只算 1 个 IP，节点数与
展开顺序不变；所以用 CIDR 配置的节点每次拉订阅拿到的 `server` 会不一样。非法 CIDR
（如 `999.1.1.1/24`、`1.2.3.4/33`）不会把带 `/` 的原始串写进节点，而是回退该协议缺省 IP。

**`ips` 条目自带端口时只出 1 个节点**：如果某个 `ips` 条目自己带了合法端口（`211.47.66.131:50044`、
`你的节点域名:4500`，以及 IPv6 带端口写法 `[2001:db8::1]:4500`，或 `{"ip":..,"port":..}`
对象），生成时**只使用该条目预设的端口、只生成 1 个节点**，**不再与 `ports` 列表交叉展开**；
不带端口的条目（普通 IP / 域名 / 裸 IPv6 / IPv4 CIDR）仍按上面的规则与 `ports` 交叉展开
（IP 外层、端口内层）；端口部分非法的条目（如 `host:abc`、`host:70000`、`host:`）按「没有显式端口」
处理，照旧与 `ports` 展开。CIDR 条目也可以带端口（如 `162.159.192.0/24:4500`）：随机取到的 IP +
固定 4500，同样只算 1 个节点。这条规则对 YAML 订阅、小火箭订阅、`/stats` 统计**完全一致**
（`expandEndpoints` 与 `统计节点数` 共用同一套判定）：例如上游 `ips.json` 在 AmneziaWG 的 14 个 CIDR
之后再加一个带端口的域名条目、在 MASQUE 的 4 个 IP 之后再加一个 `211.47.66.131:50044`，
节点数就是 `AmneziaWG: 14×3+1 = 43`、`MASQUE_H2: 4×7+1 = 29`、`MASQUE_H3: 29`、`total: 101`
（内置默认配置不含带端口条目，仍是 98 个节点）。

策略组共 **3 个**（分组名以 emoji 开头，便于在客户端里一眼区分用途）：

| 分组 | 类型 | 内容 |
| --- | --- | --- |
| `🚀 节点选择` | `select` | `⚡ 自动选择` + 全部 98 个 WARP 节点 + `DIRECT`（共 100 项） |
| `⚡ 自动选择` | `url-test` | 全部 98 个 WARP 节点（`interval: 150`、`tolerance: 50`、`url: https://www.gstatic.com/generate_204`） |
| `🏠 落地选择` | `select` | `🚀 节点选择` + 全部 VPN Gate 落地节点（最多 24 个），**默认第一项是 `🚀 节点选择`**（不套落地） |

`rules:` 里 `RULE-SET,proxy-domain,...` 与兜底 `MATCH,...` 指向 `🏠 落地选择`，其余规则不变
（内网 / 私有域名 / 国内域名 / 国内 IP / `GEOIP,CN` 一律 `DIRECT`，广告 `REJECT`）。
所以落地分组保持默认首项 `🚀 节点选择` 时，代理流量走「🏠 落地选择 → 🚀 节点选择 → ⚡ 自动选择」，
与只保留 WARP 时的行为等价；把「🏠 落地选择」切到某个 `JP住宅-1` 这类节点才是链式出口。

订阅正文由 `_worker.js` 内嵌的 `MIHOMO_TEMPLATE` 渲染，占位符只有四个：`__PROXIES__`（WARP 节点列表）、
`__NODE_NAMES__`（分组里的 WARP 节点名）、`__VPNGATE_PROXIES__`（落地节点列表，无节点时整行删除）、
`__LANDING_PROXIES__`（落地分组的成员，渲染为 `["🚀 节点选择"]` 或 `["🚀 节点选择", "JP住宅-1", ...]`），
**按行替换、注释行不动**；渲染完还会自检一遍，若仍有 `__XXX__` 残留会直接报错。
MASQUE 节点的 `sni` 从内置的域名池随机取（`随机SNI域名()`），所以每次拉订阅拿到的 `sni` 会不一样，属正常现象。

AmneziaWG 节点的 `amnezia-wg-option` 不写死全局值：`jc`（4–6）、`jmin`（10–50）、`jmax`（`jmin+20`–100）
与 `i1`（伪装 DNS A 应答；域名池为 Cloudflare 托管且国内可访问的站点，如 cloudflare / ifanr / made-in-china /
shopify / canva / udemy / paypal / digitalocean / namecheap / gitlab / shein，TTL 取常见档位）
按「设备私钥 + 端点」做 md5 派生——同一节点每次生成稳定，不同节点、不同账号各不相同，避免全网共用一套固定混淆指纹。
`s1/s2` 固定 0、`h1..h4` 固定 1–4，保持标准 WireGuard 握手类型字（改了 WARP 服务端不认）。

订阅响应头：

```
content-type: application/x-yaml; charset=utf-8
content-disposition: attachment; filename="Warp.yaml"
Profile-web-page-url: https://<当前请求的 host>
Cache-Control: no-store
profile-update-interval: 24
```

### 住宅落地（VPN Gate OpenVPN）

YAML 订阅在生成时同步取一份 VPN Gate 的公共中继列表，渲染成 mihomo **原生 openvpn 出站**节点
（`.ovpn` 里的 `ca` / `cert` / `key` 全部内联，所以不需要额外进程或 sidecar），放进「🏠 落地选择」分组：

- **来源**：`https://www.vpngate.net/api/iphone/` 的 CSV（第 14 列是整份 `.ovpn` 的 base64），请求带
  `User-Agent: Warp.yaml`，**6 秒超时**，只认 2xx 响应；CSV 最多解析 600 行。
- **解析与过滤**：解 base64 → 解析 `.ovpn`（行级指令 + 内联块 `ca/cert/key/tls-auth/tls-crypt/tls-crypt-v2`）。
  只保留 **TCP**（`proto` 归一：`tcp` / `tcp-client` / `tcp4` / `tcp6` 按 TCP；`udp` / `udp4` / `udp6` 直接丢弃；
  未知或缺失按 TCP）且 **`ca` / `cert` / `key` 三个内联块齐全** 的节点；`remote` 的第一条为落地地址
  （没写端口按 1194，写了非法端口则丢弃该节点）。按 `host|port` 去重。
- **分类与排序**：离线先验——`HostName` 以 `public-vpn` 开头视为**机房**（排后），其余按**家宽**（排前）；
  再按 `Score` 降序 → `Speed` 降序 → `Ping` 升序（≤0 / 缺失视为无穷）→ host 升序 → port 升序。
- **选点与命名**：最多 24 个。先按排序顺序取**每个国家的第一个**（保证国家覆盖），再按排序顺序补满；
  命名 `<国家代码>住宅-<序号>`（家宽节点，如 `JP住宅-1`、`KR住宅-1`）/
  `<国家代码>机房-<序号>`（`public-vpn` 前缀的机房节点，如 `JP机房-1`）；
  国家代码 = `CountryShort` 大写后只留 `[A-Z0-9]`，为空则 `XX`；序号按「国家代码 + 类别」在最终选点顺序里从 1 递增。
- **节点字段**：`type: openvpn`、`server`、`port`、`proto: tcp`、`dev: tun`（缺省）、`cipher`、`data-ciphers`
  （flow 列表）、`auth`、`ca`、`cert`、`key`、可选的 `tls-auth` / `tls-crypt` / `tls-crypt-v2`（三者互斥，按
  `tls-crypt-v2` > `tls-crypt` > `tls-auth` 只输出一个）、`key-direction`、`comp-lzo`（`no` 或缺省则不写）、
  `ping` / `ping-restart`（缺省 10 / 60；若 `ping-restart <= ping` 则取 `ping*6`）、`handshake-timeout: 30`、
  `udp: true`、以及固定指向「🚀 节点选择」的 `dialer-proxy`。字符串值一律双引号转义，PEM 的换行保留为 `\n`。
- **缓存**：KV `vpngate:pool:v2` 存 `{at, nodes}`。有节点时 **3 小时**内直接用缓存；拉到 0 个有效节点或拉取失败时
  写 `{at, nodes: []}` 做 **5 分钟**负缓存（避免每次拉订阅都打上游）。缓存内容损坏、节点字段不全
  或节点名不是新格式（`JP住宅-1` / `JP机房-1`）时视为未命中（旧 key `vpngate:pool:v1` 不再读取）。
- **降级**：拉取 / 解析 / KV 读写任何一步失败都不会让订阅失败——响应仍是 200 的正常 YAML，只是落地分组里只剩 `🚀 节点选择`。
- **仅 YAML**：小火箭订阅分支不请求 VPN Gate，也不含落地节点。
- **链路**：落地节点的 `dialer-proxy` 指向「🚀 节点选择」，所以选中某个落地节点后是
  「🚀 节点选择（WARP 载体）→ VPN Gate OpenVPN 出口」两跳；「🏠 落地选择」保持默认首项 `🚀 节点选择` 时不套落地。
- **限制（都是上游事实，不是配置问题）**：mihomo 的 openvpn 出站**只有 TCP**（UDP 中继一律不可用；节点块里的
  `udp: true` 只是 mihomo outbound 的能力宣告，不代表能走 UDP）；**只支持 IPv4**（VPN Gate 只发 v4，订阅里
  `ipv6: false`）；公共中继由志愿者提供，随时可能下线、限速或拒绝握手，列表本身也会几小时换一批，
  所以不要把它当稳定专线；分类靠 `HostName` 先验（`public-vpn` 前缀判机房），不排除任何节点、只影响排序。

### 接口一览

| 方法 | 路径 | 鉴权 | 作用 |
| --- | --- | --- | --- |
| GET | `/` | 否 | 登录页（反代 raw，失败回退内置页）；已持有有效会话时 302 → `/admin/` |
| POST | `/api/login` | 否 | `{"password":"..."}`，成功下发 Cookie 并返回 `key` |
| POST | `/api/logout` | 是 | 清除 Cookie |
| GET | `/api/status` | 是 | 面板状态（缺订阅 token 时自动创建，幂等） |
| GET | `/api/subtoken` | 是 | `{ok, token, subUrl}`（明文） |
| POST | `/api/subtoken/reset` | 是 | 重新生成订阅 token |
| POST | `/api/reg` | 是 | 注册凭证（`stage`: `wg` / `masque` / `all`） |
| GET | `/api/keys` | 是 | 导出完整凭证（**唯一含私钥的接口**） |
| GET | `/sub?token=...` | token | 订阅配置；token 缺失/错误一律 404，不返回任何提示。按请求 UA 分流：UA 小写包含 `shadowrocket` 返回小火箭订阅（`wg://` / `masque://` 链接的 Base64 列表，`text/plain`），其余 UA 返回 mihomo YAML |
| GET | `/stats` | 否 | 公开统计（免鉴权、不读 KV）：实时拉取 `ips.json`（透传访问者请求的 `User-Agent`，请求未带 UA 时不主动设置）后返回 JSON，示例 `{"ok":true,"AmneziaWG":42,"MASQUE_H2":28,"MASQUE_H3":28,"total":98}` —— `AmneziaWG` / `MASQUE_H2` / `MASQUE_H3` 为各协议节点数（字段名即协议原名），`total` 为合计（`application/json; charset=utf-8`、`Cache-Control: no-store`）；`/api/stats` 为同义别名，只接受 GET / HEAD（HEAD 同头无正文），其它方法 405 |
| GET | `/admin` | 是 | 301 → `/admin/` |
| GET | `/admin/*` | 是 | 反代 `ADMIN_RAW_BASE` 的静态资源（缓存 300s） |

除 `/api/keys` 外，任何响应体都不会出现 `privateKey` 或设备 `token`，`deviceId` 一律脱敏成「前 8 位 + `...`」。

### 鉴权与订阅 token

- 会话标记 `AUTH_KEY = md5(ADMIN + hostname + User-Agent)`，登录时比较 `md5(输入密码 + hostname + UA)`，
  用**常数时间比较**（逐字符异或累加，不提前返回）。
- 会话可从三处任取其一：`Cookie: warp_auth`（`HttpOnly; Secure; SameSite=Strict; Max-Age=2592000`）、
  `X-Auth-Key` 头、`Authorization: Bearer <key>`。后两者是给脚本 / curl 用的。
- 防爆破：同一 `CF-Connecting-IP` 连续失败 10 次后，接下来 10 分钟内一律 429。
- `/admin*` 未鉴权且 `Accept` 含 `text/html` 时 302 回 `/`，其余返回 401；`/api*`（除 `/api/login`）未鉴权一律 401。
- `/` 与 `/index.html`（登录页）在已持有有效会话时直接 `302` 到 `/admin/`，不再重复要求输入密码；
  该跳转与登录页响应均为 `Cache-Control: no-store`，不会被浏览器 / CDN 缓存后误发给未登录用户。

订阅 token 与管理员会话**解耦**：

```
token = md5(md5(ADMIN + host + UA) + String(Date.now()))   // 32 位小写 hex
```

所以 `/sub?token=...` 不需要 Cookie，可以喂给任意客户端；重置后旧链接立即 404。

### KV 键名

| Key | 值 | 说明 |
| --- | --- | --- |
| `warp:wg:v1` | JSON | AmneziaWG 设备凭证（含私钥） |
| `warp:masque:v1` | JSON | MASQUE 设备凭证（含私钥） |
| `auth:subToken` | `{token, ts}` | 订阅 token |
| `auth:fail:<IP>` | 失败次数 | 登录失败计数，TTL 600s |
| `vpngate:pool:v2` | `{at, nodes}` | VPN Gate 落地节点池快照：有节点缓存 3 小时，失败 / 空结果负缓存 5 分钟（TTL 10800s / 300s） |

### 注册链路

1. 注册请求通过项目在 `_worker.js` 中配置的注册入口发出，全部 `fetch()` 直连
   （入口地址属内部实现细节，不在文档中列出）。
2. **每次**注册 API 调用（WireGuard 的 `POST /reg`（以及可能需要的 `PATCH /reg/{id}`）、MASQUE 的 `POST /reg` + `PATCH /reg/{id}`）
   前都会先用 `crypto.getRandomValues` 做 Fisher-Yates 打乱入口顺序，先试第一个，让请求尽量分散。
3. 入口内部按 4 个版本端点依次降级（`/v0a4471`、`/v0a2158`、`/v0a1922`、`/v0i1909051800`，`CF-Client-Version` 与路径严格对应）：
   遇 429 / `error code: 1015`、其它非 2xx 或响应不是 JSON 就换下一个版本端点；
   网络异常（该入口当前整体不可达）则直接换下一个入口；一个入口的全部版本都失败后才换下一个入口。
4. 所有入口都失败则抛 `RegError`（被限流过是 `RATE_LIMITED`，返回 429；否则是 `FAILED`，返回 502），
   对外只给出中性文案（被限流：`注册服务繁忙，请稍后重试（已尝试 N 次）`；其它：`注册服务暂时不可用，请稍后重试（已尝试 N 次）`），
   不包含入口地址、路径与上游响应正文；响应里带 `tried`（上游请求次数）与 `tries`（各阶段失败记录）。
5. 同一 isolate 内重复点击会去重（`PENDING.wg` / `PENDING.masque`）。

### 已知限制

1. **注册依赖上游注册服务的可用性**。上游偶发不可用或被 Cloudflare 限流（`error code: 1015`）；
   代码会在多个入口间随机切换并在入口内降级版本，但仍需要接受偶发失败并重试。
2. **私钥保存在 KV 里**。`GET /api/keys` 会明文返回私钥，仅限管理员自用导出；请确保 `ADMIN` 足够强，并只在可信网络下调用。
3. **管理页静态资源依赖 `ADMIN_RAW_BASE`**。仓库未公开或 raw 不可达时，只有内置的精简登录页可用，完整面板加载不出来
   （登录仍可用，接口可用 curl 调）。
4. **订阅 token 没有过期时间**，只随「重置链接」变化；泄露后请立即重置。
5. **VPN Gate 落地节点是公共中继，不保证可用**。中继由志愿者提供、列表几小时换一批，节点可能随时下线、
   限速、端口不可达或握手被拒（`AUTH_FAILED`）。拉不到列表时落地分组里只剩 `🚀 节点选择`，订阅照常可用；
   分组默认首项就是 `🚀 节点选择`（不套落地），所以不选落地节点时完全不受影响。
6. **落地端点只支持 TCP，且只支持 IPv4**。mihomo 的 openvpn 出站只有 TCP 拨号路径，UDP 中继不会入池；
   VPN Gate 只发 IPv4 地址，订阅里 `ipv6: false`。
7. **家宽 / 机房只是按 `HostName` 做的离线先验**：`HostName` 以 `public-vpn` 开头判为机房（排序靠后），
   其余按家宽（排序靠前）。没有做 IP 画像交叉验证，也不排除机房节点，只影响排序。
8. **落地节点依赖 VPN Gate 公共 API**（`www.vpngate.net`），它的可用性、限流与字段变更不受本项目控制；
   请求超时 6 秒，失败会做 5 分钟负缓存，避免每次拉订阅都卡在超时上。
9. **FlClash 0.9.6+（Concord 内核）暂不兼容落地节点**。VPN Gate 发的是 **X.509 v1** 客户端证书，
   Concord 的 TLS 路径会报 `UnsupportedCertVersion` 并把全部落地节点 set aside，
   表现就是落地分组里只剩 `🚀 节点选择`——这属于内核兼容性问题，**不是订阅本身有问题**
   （同一份配置用 mihomo v1.19.35 `-t` 校验通过，122 个节点全部被接受）。
   在 Concord 修复前请用 mihomo 内核客户端（Clash Verge Rev / Clash Party / FlClash ≤ 0.9.5）。
   另外内核最低版本要求为 **v1.19.25**（`type: openvpn` 自该版本引入，低版本会拒绝整份配置），
   建议 **≥ v1.19.29**。

</details>

---

## 🙏 致谢

- [Cloudflare](https://www.cloudflare.com/) / [Cloudflare WARP](https://1.1.1.1/)
- [VPN Gate](https://www.vpngate.net/) 及其公共中继志愿者（含家宽节点提供者）
- [mihomo（Clash Meta）](https://github.com/MetaCubeX/mihomo)
- [AmneziaWG](https://github.com/amnezia-vpn/amneziawg-go)
- [WireGuard](https://www.wireguard.com/)

---

## ⚠️ 免责声明

1. 本项目仅供**教育、科学研究及个人安全测试**之目的。
2. 使用者在下载或使用本项目代码时，必须严格遵守所在地区的法律法规。
3. 作者 **cmliu** 对任何滥用本项目代码导致的行为或后果均不承担任何责任。
4. 本项目不对因使用代码引起的任何直接或间接损害负责。
5. 建议在测试完成后 24 小时内删除本项目相关部署。
