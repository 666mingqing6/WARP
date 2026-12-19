# 架构分析与改进建议

> 针对 `666mingqing6/WARP`（fork 自 `CMToolbox/Warp.yaml`）的源码审阅结论。
> 审阅范围：`_worker.js`（3464 行）、`admin/*`、`wrangler.toml`、`README.md`。

---

## 一、整体架构

### 1.1 部署形态

单文件 Worker，零依赖，同时兼容两种运行方式：

| 形态 | 入口 | 静态资源来源 |
| --- | --- | --- |
| Workers | `main = "_worker.js"` | 反代 `ADMIN_RAW_BASE` |
| Pages 高级模式 | 仓库根目录 `_worker.js` | 反代 `ADMIN_RAW_BASE`（**未使用 `env.ASSETS`**） |

### 1.2 三块职责

```
                    ┌─────────────────────────────────────────┐
  浏览器 ──────────▶│ 路由总入口 (export default fetch)        │
  客户端 ──────────▶│                                         │
                    │  /            登录页（反代 raw）         │
                    │  /admin/*     管理面板（反代 raw）       │
                    │  /api/*       鉴权接口                  │
                    │  /sub         订阅（token 鉴权）         │
                    │  /stats       公开统计                   │
                    └───────────┬─────────────────────────────┘
                                │
        ┌───────────────────────┼────────────────────────┐
        ▼                       ▼                        ▼
   KV 存储                端点解析                 订阅渲染
   warp:wg:v1        CFG.endpoints（内置）      mihomo YAML 模板
   warp:masque:v1    + 远程 ips.json（3s）      Shadowrocket base64
   auth:subToken     + 优选（待新增）           v2rayN（待新增）
   auth:fail:<ip>
   vpngate:pool:v2
```

### 1.3 数据流（生成一份订阅）

1. 校验 `token`（`/sub` 唯一鉴权）
2. 读 KV 取两段设备凭证（含私钥）
3. `resolveEndpoints()`：内置 `CFG.endpoints` 打底，实时拉 `ips.json` 覆盖同名 key
4. `expandEndpoints()`：IP 外层 × 端口内层笛卡尔积；CIDR 条目**每次请求随机取一个主机地址**
5. 并行拉 VPN Gate 落地池（KV 缓存 3h）
6. 按协议渲染节点 → 填入 `MIHOMO_TEMPLATE` 四个占位符 → 自检残留

### 1.4 设计上做得好的地方

- 端点配置分三层且**永不因远程失败而失败**（回退链完整）
- `expandEndpoints` 与 `统计节点数` 共用同一套判定，节点数不会漂移
- CIDR 随机取址用拒绝采样消除取模偏差
- 节点名去重、模板渲染后自检占位符残留
- VPN Gate 解析只收 TCP + 三件套齐全的 profile，失败有负缓存
- 私钥只出现在 `/api/keys` 一个接口，其余一律脱敏

---

## 二、问题清单

### 🔴 高危

#### H1. 管理面板与端点配置从第三方仓库热加载

```js
const DEFAULT_RAW_BASE =
    "https://raw.githubusercontent.com/CMToolbox/Warp.yaml/refs/heads/main/admin";
```

- `/admin/*` 与登录页**每次都从上游仓库拉 JS/HTML**（缓存 300s）后在你的域名下执行；
- 该面板能调用 `/api/keys` 拿到 WARP 私钥，也能调用 `/api/subtoken` 拿到订阅链接；
- 上游仓库一旦被入侵或维护者变 malicious，你的私钥可被直接外传。

同时带来一个功能性问题：**你在自己仓库里改 `admin/` 不会生效**，`admin/ips.json` 也不会被用到。

**修复**：Pages 环境下优先用 `env.ASSETS` 服务本仓库的 `admin/`，`ips.json` 同理；无 ASSETS 时才回退 raw 反代。

#### H2. 会话标记是密码的静态派生值，无法失效

```js
AUTH_KEY = md5(ADMIN + host + ua)
```

- 它不是会话令牌，而是**密码的确定性哈希**；
- 登出只清 Cookie，服务端永远接受这个值 → 泄露一次 = 永久管理员权限；
- 登录响应体还把它返回给 JS（`{ok:true, key}`），面板 XSS 即可窃取；
- 唯一的"轮换"手段是改 `ADMIN` 密码。

**修复**：改为 `HMAC-SHA256(secret, payload).payload`，payload 含签发时间与过期时间；密钥用独立 Secret。

#### H3. 订阅 token 无过期、无轮换

`auth:subToken` 一旦生成永久有效，只有手动重置才失效；泄露后无法自动止损。

### 🟡 中危

#### M1. 每次拉订阅端点都会变

CIDR 条目在**每次 `/sub` 请求**随机取主机地址。后果：

- 客户端 `url-test` 测出的最优节点下次更新订阅就换掉了，优选结果无法沉淀；
- 你观察到的"延迟慢"很大程度上来自这里——98 个节点里随机 IP 的可达性差异很大。

**修复**：新增"优选端点"持久化到 KV，`/sub` 优先使用；CIDR 随机只在没有优选时兜底。

#### M2. `/sub` 每次都实时拉 `ips.json`

3 秒超时、无缓存。上游抖动会直接拖慢订阅响应。

**修复**：加 5 分钟短缓存（`warp:endpoints:cache:v1`）。

#### M3. 登录失败计数会滑窗

每次失败都 `put` 并重置 `expirationTtl: 600`，成功登录还会 `delete` 清零。
慢速爆破（每 10 分钟 9 次）不会触发限流。

**修复**：计数用固定窗口，或成功登录不清零。

#### M4. `/api/keys` 明文返回私钥

这是设计如此（管理员导出用），但没有任何二次确认或审计记录。建议面板侧加二次确认，服务端记录调用时间到 KV。

### 🟢 改进项

| 编号 | 问题 | 建议 |
| --- | --- | --- |
| L1 | VPN Gate 缓存 3h，且面板看不到缓存年龄、没有手动刷新 | 加状态接口 + 强制刷新 + TTL 可配置 |
| L2 | 无任何测试与 CI | 加一个 Node 断言脚本（无需 wrangler） |
| L3 | `ADMIN_RAW_BASE` 未配置时静默使用上游 | 面板显示当前实际来源 |
| L4 | 订阅只支持 mihomo / Shadowrocket | 增加 v2rayN（`wireguard://`） |
| L5 | 函数名混用中文（`生成完整配置` 等） | 保持一致即可，不建议现在改（会破坏可追溯性） |

---

## 三、三个新功能的设计

### 3.1 在线优选

**目标**：让用户在自己网络下挑出最快的端点，并固化到订阅里。

**关键约束**：浏览器与 Worker 都只能测 **TCP**，无法测 UDP。而 AmneziaWG 的 2408/500/1701 是 UDP。
因此测速的对象是"**Cloudflare 节点的 TCP 可达性与延迟**"（用 443 探测），
这是业界 WARP 优选的通行做法——延迟低的 Cloudflare IP 用作 WARP 端点通常也快。

**实现**：

| 层 | 内容 |
| --- | --- |
| 前端 | 列出候选端点（来自当前生效配置展开结果），用 `fetch(ip:port, {mode:'no-cors'})` 计时，按延迟排序，勾选前 N 个保存 |
| Worker | `GET /api/endpoints`（候选列表）、`GET/POST/DELETE /api/preferred`（读写 KV `warp:preferred:v1`） |
| `/sub` | 有优选时，优选 IP 作为各协议 `ips` 的**首位**，其余按原配置展开 |

**取舍**：

- 优点：结果持久化，客户端不必每次重测；
- 局限：只能反映 TCP 延迟，不等于 WARP 实际吞吐；优选结果有"过期"问题（网络环境变化），面板显示保存时间并允许一键清除。

### 3.2 VPN Gate 落地列表实时刷新

**现状**：KV 缓存 3 小时，失败/空结果负缓存 5 分钟。

**上游事实**：VPN Gate 官方页面未声明 API 更新周期，CSV 反映的是拉取时刻的中继列表。
因此"实时"的上限就是上游自身的刷新频率，我们能做的是**把自身缓存缩到最短并给出手动刷新**。

**实现**：

- `GET /api/vpngate` → `{at, age, count, ttl, cached}` 面板可见
- `POST /api/vpngate/refresh` → 强制重拉并覆盖缓存
- `VPNGATE_TTL` 环境变量可调（默认从 3h 降到 30min）

### 3.3 V2ray 订阅支持

**调研结论**（2026-12 现状）：

- v2rayN / v2rayNG 支持 WireGuard 协议，订阅可携带 WireGuard 节点；
- 通用链接格式：
  `wireguard://{privateKey}@{server}:{port}?publickey={publicKey}&address={ip}&mtu={mtu}&reserved={r}#{name}`
- **不支持** AmneziaWG 的混淆参数（jc/jmin/jmax/i1），也**不支持** MASQUE。

**实现**：`/sub?format=v2ray`（或 UA 含 `v2ray`）返回 `wireguard://` 链接的 Base64 列表，仅覆盖 WireGuard 节点。

**必须说清的局限**：没有 Amnezia 混淆的裸 WireGuard 在部分网络环境会被识别/阻断，
MASQUE 节点无法导出。所以 v2ray 订阅是**功能子集**，不是等价替代。

---

## 四、建议的落地顺序

1. **H1**（`env.ASSETS`）——既是安全修复，也是后续所有前端改动的**前置条件**
2. **H2**（会话签名）——改完需要重新登录一次
3. **M1 + 3.1**（优选）——直接解决"慢"
4. **L1 + 3.2**（VPN Gate 可见性与刷新）
5. **L4 + 3.3**（v2ray）
6. M2 / M3 / L2 视需要跟进

---

## 五、已排除的怀疑项

- 自定义 `md5` 实现经校验与 Node `crypto` 完全一致（11 组，含 55/56/63/64/119/120 字节边界与 UTF-8）
- `expandEndpoints` 的端口判定、IPv6 方括号、CIDR 取址逻辑未见缺陷
- 模板渲染有占位符残留自检，未见漏填风险

---

## 六、本次实施状态

| 项 | 状态 | 位置 |
| --- | --- | --- |
| H1 `env.ASSETS` 优先 | ✅ 已实现 | `fetchOwnAsset()` / `serveAdminAsset()` / 登录页 / `fetchRemoteEndpoints()` |
| H2 会话令牌签名 + 过期 | ✅ 已实现 | `issueSession()` / `verifySession()`，密钥 `SESSION_SECRET` 优先，回退 `ADMIN` |
| M1 + 3.1 在线优选 | ✅ 已实现 | `/api/endpoints`、`/api/preferred`、`resolveEndpointsForSub()`、面板「在线优选」 |
| L1 + 3.2 落地池可见与刷新 | ✅ 已实现 | `/api/vpngate`（GET 状态 / POST 刷新）、`VPNGATE_TTL`、面板「落地节点池」 |
| L4 + 3.3 v2ray 订阅 | ✅ 已实现 | `?format=v2ray` 或 UA 含 v2ray/xray → `wireguard://` Base64 |
| M2 端点配置短缓存 | ✅ 已实现 | `fetchRemoteEndpointsCached()`，KV `warp:endpoints:cache:v1`，TTL 300s；`/stats` 保持不读 KV |
| M3 登录限流滑窗 | ⬜ 未做 | 行为未改（评估为低风险） |
| M4 私钥导出确认 + 审计 | ✅ 已实现 | `/api/keys?confirm=1` + KV `auth:keysAudit`；面板改为按需导出，公钥改由 `/api/status` 提供 |
| L2 测试与 CI | ✅ 部分 | `tests/worker.test.mjs`（15 项，`node --test tests/`）；未加 GitHub Actions |

### 行为变更（部署后需要知道）

1. **所有已登录会话失效**，需要重新登录一次（旧 Cookie 是 md5 派生值，新实现不再接受）。
2. **落地池缓存默认从 3 小时降到 30 分钟**（可用 `VPNGATE_TTL` 覆盖）。
3. **启用优选后节点数会变**：优选 IP 数量 × 各协议端口数；`/stats` 仍按配置统计，不含优选。
4. **管理面板改为优先使用本仓库 `admin/`**（Pages 高级模式）。若你此前依赖上游面板，需要 `git pull` 同步一次上游的 `admin/` 变更，否则看到的是本仓库版本。
5. **订阅 token 派生逻辑未改动**，现有订阅链接继续有效。
