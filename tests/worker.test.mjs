/**
 * Worker 行为测试（无需 wrangler / 网络）。
 *
 * 做法：把 `_worker.js` 复制成临时 .mjs 后动态导入（仓库无 package.json，
 * 直接 import .js 会被当成 CommonJS），再用内存 KV + 全局 fetch 桩驱动 `fetch()`。
 *
 * 运行：node --test tests/
 */

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "warp-test-"));
const file = join(dir, "worker.mjs");
writeFileSync(file, readFileSync(new URL("../_worker.js", import.meta.url), "utf8"));
const worker = (await import(pathToFileURL(file).href)).default;

const ADMIN = "test-password";
const WG_PRIVATE_KEY = Buffer.from(new Uint8Array(32).fill(7)).toString("base64");

/** 内存 KV + 可注入的 ASSETS */
function makeEnv(extra = {}) {
    const store = new Map();
    const KV = {
        get: async (key) => (store.has(key) ? store.get(key) : null),
        put: async (key, value) => {
            store.set(key, String(value));
        },
        delete: async (key) => {
            store.delete(key);
        },
    };
    return { env: { ADMIN, KV, ...extra }, store };
}

/** 全局 fetch 桩：一律 404，模拟上游 ips.json / VPN Gate 不可达 → 走内置回退 */
globalThis.fetch = async () => new Response("not found", { status: 404 });

function req(path, { method = "GET", body, token, ua } = {}) {
    const headers = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;
    if (ua) headers["user-agent"] = ua;
    return new Request(`https://warp.example.com${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}

async function login(env, password = ADMIN) {
    return worker.fetch(req("/api/login", { method: "POST", body: { password } }), env);
}

function seedCredentials(store, { subToken = "tok123" } = {}) {
    store.set("warp:wg:v1", JSON.stringify({
        privateKey: WG_PRIVATE_KEY,
        serverPublicKey: "bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wPfgyo=",
        deviceId: "device-1234",
    }));
    store.set("warp:masque:v1", JSON.stringify({
        publicKey: "-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE\n-----END PUBLIC KEY-----",
        privateKey: "-----BEGIN EC PRIVATE KEY-----\nMHcCAQEEI\n-----END EC PRIVATE KEY-----",
        addressV4: "172.16.0.2/32",
    }));
    store.set("auth:subToken", JSON.stringify({ token: subToken, ts: Date.now() }));
}

/* ------------------------------------------------------------------ 公开接口 */

test("/stats 免鉴权且不读 KV，返回内置默认节点数", async () => {
    const { env } = makeEnv();
    const res = await worker.fetch(req("/stats"), env);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.AmneziaWG, 42);
    assert.equal(data.MASQUE_H2, 28);
    assert.equal(data.MASQUE_H3, 28);
    assert.equal(data.total, 98);
});

/* ------------------------------------------------------------------ 鉴权 */

test("登录：密码正确签发 HMAC 会话令牌，错误返回 401", async () => {
    const { env } = makeEnv();

    const wrong = await login(env, "nope");
    assert.equal(wrong.status, 401);

    const ok = await login(env);
    const data = await ok.json();
    assert.equal(ok.status, 200);
    assert.match(data.key, /^[A-Za-z0-9_-]+\.[0-9a-f]{64}$/);
    assert.ok(data.expiresAt > Date.now());
});

test("受保护接口：无令牌 / 篡改令牌一律 401", async () => {
    const { env } = makeEnv();

    const noToken = await worker.fetch(req("/api/status"), env);
    assert.equal(noToken.status, 401);

    const { key } = await (await login(env)).json();
    const tampered = `${key.slice(0, -4)}ffff`;
    const res = await worker.fetch(req("/api/status", { token: tampered }), env);
    assert.equal(res.status, 401);

    const good = await worker.fetch(req("/api/status", { token: key }), env);
    assert.equal(good.status, 200);
});

test("会话令牌绑定 host：换域名复用被拒", async () => {
    const { env } = makeEnv();
    const { key } = await (await login(env)).json();
    const res = await worker.fetch(
        new Request("https://evil.example.com/api/status", { headers: { authorization: `Bearer ${key}` } }),
        env
    );
    assert.equal(res.status, 401);
});

/* ------------------------------------------------------------------ 优选端点 */

test("优选：候选列表可用，保存后 /sub 改用优选 IP", async () => {
    const { env, store } = makeEnv();
    seedCredentials(store);
    const { key } = await (await login(env)).json();

    const candidates = await (await worker.fetch(req("/api/endpoints", { token: key }), env)).json();
    assert.equal(candidates.ok, true);
    assert.ok(candidates.candidates.length > 0);
    assert.equal(candidates.preferred, null);

    // 保存优选（含一条非法值，应被过滤）
    const saved = await (await worker.fetch(
        req("/api/preferred", { method: "POST", token: key, body: { ips: ["1.2.3.4", "5.6.7.8", "bad ip", "1.2.3.4"] } }),
        env
    )).json();
    assert.deepEqual(saved.ips, ["1.2.3.4", "5.6.7.8"]);

    const read = await (await worker.fetch(req("/api/preferred", { token: key }), env)).json();
    assert.deepEqual(read.ips, ["1.2.3.4", "5.6.7.8"]);

    // v2ray 订阅：2 个优选 IP × 3 个 AWG 端口 = 6 条
    const sub = await worker.fetch(req("/sub?token=tok123&format=v2ray"), env);
    assert.equal(sub.status, 200);
    const links = Buffer.from(await sub.text(), "base64").toString("utf8").trim().split("\n");
    assert.equal(links.length, 6);
    assert.ok(links.every((line) => line.startsWith("wireguard://")));
    assert.ok(links.some((line) => line.includes("@1.2.3.4:2408")));

    // 清除优选后回到内置 14 CIDR × 3 端口 = 42 条
    await worker.fetch(req("/api/preferred", { method: "DELETE", token: key }), env);
    const sub2 = await worker.fetch(req("/sub?token=tok123&format=v2ray"), env);
    const links2 = Buffer.from(await sub2.text(), "base64").toString("utf8").trim().split("\n");
    assert.equal(links2.length, 42);
});

test("优选：非法条目全部被拒时返回 400", async () => {
    const { env } = makeEnv();
    const { key } = await (await login(env)).json();
    const res = await worker.fetch(
        req("/api/preferred", { method: "POST", token: key, body: { ips: ["bad ip", "1.2.3.4/24"] } }),
        env
    );
    assert.equal(res.status, 400);
});

/* ------------------------------------------------------------------ 订阅格式 */

test("订阅：token 缺失或错误一律 404", async () => {
    const { env, store } = makeEnv();
    seedCredentials(store);
    assert.equal((await worker.fetch(req("/sub"), env)).status, 404);
    assert.equal((await worker.fetch(req("/sub?token=wrong"), env)).status, 404);
    assert.equal((await worker.fetch(req("/sub?token=tok123"), env)).status, 200);
});

test("订阅：UA 识别 v2rayN / 小火箭，显式 format 优先", async () => {
    const { env, store } = makeEnv();
    seedCredentials(store);

    const v2rayByUa = await worker.fetch(req("/sub?token=tok123", { ua: "v2rayN/7.25" }), env);
    assert.ok(Buffer.from(await v2rayByUa.text(), "base64").toString("utf8").startsWith("wireguard://"));

    const srByUa = await worker.fetch(req("/sub?token=tok123", { ua: "Shadowrocket/2.2" }), env);
    assert.ok(Buffer.from(await srByUa.text(), "base64").toString("utf8").startsWith("wg://"));

    // 显式 format 覆盖 UA
    const forced = await worker.fetch(req("/sub?token=tok123&format=v2ray", { ua: "Shadowrocket/2.2" }), env);
    assert.ok(Buffer.from(await forced.text(), "base64").toString("utf8").startsWith("wireguard://"));
});

test("订阅：mihomo YAML 仍可生成（落地池为空时只剩默认分组）", async () => {
    const { env, store } = makeEnv();
    seedCredentials(store);
    const res = await worker.fetch(req("/sub?token=tok123"), env);
    const body = await res.text();
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /yaml/);
    assert.ok(body.includes("🚀 节点选择"));
    assert.ok(body.includes("type: wireguard"));
    // 模板注释行会保留占位符说明（按行替换、注释行不动），只校验非注释行
    const activeLines = body.split("\n").filter((line) => !line.trim().startsWith("#"));
    assert.ok(!activeLines.some((line) => line.includes("__")), "非注释行不应残留模板占位符");
});

/* ------------------------------------------------------------------ VPN Gate */

test("VPN Gate：状态接口只读 KV，TTL 可用环境变量覆盖", async () => {
    const { env, store } = makeEnv({ VPNGATE_TTL: "600" });
    seedCredentials(store);
    const { key } = await (await login(env)).json();

    const empty = await (await worker.fetch(req("/api/vpngate", { token: key }), env)).json();
    assert.equal(empty.ok, true);
    assert.equal(empty.count, 0);
    assert.equal(empty.ttl, 600);
    assert.equal(empty.cached, false);

    // 预置一份缓存，验证年龄与节点数
    store.set("vpngate:pool:v2", JSON.stringify({
        at: Date.now() - 60_000,
        nodes: [{ name: "JP住宅-1" }],
    }));
    const cached = await (await worker.fetch(req("/api/vpngate", { token: key }), env)).json();
    assert.equal(cached.cached, true);
    assert.equal(cached.count, 1);
    assert.ok(cached.age >= 60_000);
});

/* ------------------------------------------------------------------ 私钥导出 */

test("私钥导出：必须 confirm=1，且会写审计记录", async () => {
    const { env, store } = makeEnv();
    seedCredentials(store);
    const { key } = await (await login(env)).json();

    const denied = await worker.fetch(req("/api/keys", { token: key }), env);
    assert.equal(denied.status, 400);

    const ok = await worker.fetch(req("/api/keys?confirm=1", { token: key }), env);
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.wg.privateKey, WG_PRIVATE_KEY);

    const audit = JSON.parse(store.get("auth:keysAudit"));
    assert.equal(audit.items.length, 1);
    assert.ok(audit.items[0].at > 0);
});

test("状态接口带出设备公钥（面板无需为看公钥而导出私钥）", async () => {
    const { env, store } = makeEnv();
    seedCredentials(store);
    store.set("warp:wg:v1", JSON.stringify({
        privateKey: WG_PRIVATE_KEY,
        publicKey: "device-public-key",
        deviceId: "device-1234",
    }));
    const { key } = await (await login(env)).json();
    const status = await (await worker.fetch(req("/api/status", { token: key }), env)).json();
    assert.equal(status.wg.publicKey, "device-public-key");
    assert.equal(status.wg.privateKey, undefined, "状态接口不得包含私钥");
});

/* ------------------------------------------------------------------ 端点缓存 */

test("端点配置短缓存：5 分钟内只拉一次上游 ips.json", async () => {
    const { env, store } = makeEnv();
    seedCredentials(store);
    const original = globalThis.fetch;
    let hits = 0;
    globalThis.fetch = async (url) => {
        if (String(url).includes("ips.json")) {
            hits += 1;
            return new Response(
                JSON.stringify({ MASQUE: { ips: ["162.159.198.1"], ports: [443] } }),
                { status: 200, headers: { "content-type": "application/json" } }
            );
        }
        return new Response("not found", { status: 404 });
    };

    try {
        await worker.fetch(req("/sub?token=tok123&format=v2ray"), env);
        await worker.fetch(req("/sub?token=tok123&format=v2ray"), env);
        assert.equal(hits, 1, "第二次应命中缓存，不再打上游");
        assert.ok(store.has("warp:endpoints:cache:v1"), "应写入端点缓存");
    } finally {
        globalThis.fetch = original;
    }
});

/* ------------------------------------------------------------------ 静态资源 */

test("管理面板：优先用本部署的 env.ASSETS，缺失时回退 raw 反代", async () => {
    const assets = {
        fetch: async (request) => {
            const path = new URL(request.url).pathname;
            if (path === "/admin/index.html") return new Response("<h1>own panel</h1>", { status: 200 });
            return new Response("nope", { status: 404 });
        },
    };
    const { env } = makeEnv({ ASSETS: assets });
    const { key } = await (await login(env)).json();

    const own = await worker.fetch(req("/admin/", { token: key }), env);
    assert.equal(own.status, 200);
    assert.equal(await own.text(), "<h1>own panel</h1>");

    // 登录页同样优先用本部署资产
    const loginPage = await worker.fetch(req("/"), env);
    assert.equal(loginPage.status, 200);
});

test("管理面板静态资源：重建响应头，不透传 content-length / content-encoding", async () => {
    // 模拟上游给出一个「长度头与正文不一致」的响应（运行时已解码正文，但头仍写着压缩长度）。
    // 若原样透传，浏览器会按 content-length 截断，app.js 直接解析失败 —— 表现为面板点击无反应。
    const assets = {
        fetch: async () =>
            new Response("<h1>own panel</h1>", {
                status: 200,
                headers: {
                    "content-length": "3",
                    "content-encoding": "gzip",
                    "content-type": "text/html",
                },
            }),
    };
    const { env } = makeEnv({ ASSETS: assets });
    const { key } = await (await login(env)).json();

    const res = await worker.fetch(req("/admin/", { token: key }), env);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-length"), null, "不应透传上游长度头");
    assert.equal(res.headers.get("content-encoding"), null, "不应透传上游编码头");
    assert.equal(await res.text(), "<h1>own panel</h1>", "正文必须完整，不能被截断");
});

test("未鉴权访问 /admin：浏览器跳转登录页，脚本返回 401", async () => {
    const { env } = makeEnv();
    const browser = await worker.fetch(
        new Request("https://warp.example.com/admin/", { headers: { accept: "text/html" } }),
        env
    );
    assert.equal(browser.status, 302);
    assert.equal(browser.headers.get("location"), "/");

    const script = await worker.fetch(req("/admin/"), env);
    assert.equal(script.status, 401);
});
