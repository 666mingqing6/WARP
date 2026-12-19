/* =============================================================================
 * WARP.yaml · 订阅控制台逻辑（原生 JS，无框架、无打包、零外部依赖）
 *
 * 约定
 *   - 所有请求都带 credentials: "same-origin"，鉴权靠 HttpOnly Cookie。
 *   - 任何接口返回 401 都视为会话失效：写日志后跳回登录页。
 *   - 日志统一放 state.logs，界面最多保留 300 条。
 *   - 初始化 = 确认弹窗 → 流程弹窗 → 真实调用 /api/reg（wg → masque）。
 *   - 代码风格沿用 ES5 语法（无箭头函数 / 无模块语法），便于直接反代上线。
 * ========================================================================== */

(function () {
    "use strict";

    var LOG_MAX = 300;
    var THEME_KEY = "warp.theme";
    var LAST_INIT_KEY = "warp.lastInit";
    var MASK = "••••••••";
    var SVG_NS = "http://www.w3.org/2000/svg";

    /* 初始化流程参数（与后端 /api/reg 的语义保持一致） */

    /* 流程两步：固定顺序，进度锚点为每步结束时的百分比 */
    var PHASES = ["wg", "masque"];
    var PHASE_PCT = { wg: 50, masque: 100 };
    var STEP_LABEL = {
        wg: "注册 WireGuard 凭证",
        masque: "注册 MASQUE 凭证"
    };

    var state = {
        status: null,        // /api/status 原样数据（wg / masque 为脱敏摘要）
        stats: null,         // /api/stats 公开统计（节点规模）；null = 保留页面内置默认值
        subUrl: "",          // /api/subtoken 返回的真实订阅链接
        // 只缓存公钥/私钥两个字段，/api/keys 返回的 token、deviceId 一律不进内存
        keys: { wg: null, masque: null },
        reveal: { wg: false, masque: false },
        logs: [],
        running: false,      // 初始化流程是否运行中
        activeStep: null,    // 当前步骤 id（wg / masque）
        redirected: false    // 已触发过会话失效跳转，避免重复跳转
    };

    /* ------------------------------ DOM 引用 ------------------------------ */

    function $(id) {
        return document.getElementById(id);
    }

    var el = {
        globalStatus: $("global-status"),
        globalStatusText: $("global-status-text"),
        btnRefresh: $("btn-refresh"),
        btnLogout: $("btn-logout"),

        statCredsCard: $("stat-creds-card"),
        statCredsValue: $("stat-creds-value"),
        statCredsUnit: $("stat-creds-unit"),
        statWg: $("stat-wg"),
        statMasque: $("stat-masque"),

        statSubCard: $("stat-sub-card"),
        statSubValue: $("stat-sub-value"),
        statSubText: $("stat-sub-text"),
        statSubMask: $("stat-sub-mask"),

        statInitCard: $("stat-init-card"),
        statInitValueWrap: $("stat-init-value-wrap"),
        statInitValue: $("stat-init-value"),
        statInitUnit: $("stat-init-unit"),
        statInitTime: $("stat-init-time"),

        statNodeTotal: $("stat-node-total"),
        statNodeAwg: $("stat-node-awg"),
        statNodeH2: $("stat-node-h2"),
        statNodeH3: $("stat-node-h3"),
        credWgNodes: $("cred-wg-nodes"),
        credMasqueNodes: $("cred-masque-nodes"),

        subBadge: $("sub-badge"),
        subBadgeText: $("sub-badge-text"),
        subUrl: $("sub-url"),
        btnCopySub: $("btn-copy-sub"),
        btnImportClash: $("btn-import-clash"),
        btnImportShadowrocket: $("btn-import-shadowrocket"),
        btnResetSub: $("btn-reset-sub"),
        qrFrame: $("qr-frame"),
        subQrBox: $("sub-qr-box"),
        qrCaptionText: $("qr-caption-text"),

        credBadge: $("cred-badge"),
        credBadgeText: $("cred-badge-text"),
        credActionNote: $("cred-action-note"),
        btnInit: $("btn-init"),
        btnInitIcon: $("btn-init-icon"),
        btnInitSpinner: $("btn-init-spinner"),
        btnInitText: $("btn-init-text"),

        logList: $("log-list"),
        logCount: $("log-count"),
        btnCopyLogs: $("btn-copy-logs"),
        btnClearLogs: $("btn-clear-logs"),

        modalBackdrop: $("modal-backdrop"),
        modal: $("modal"),
        modalClose: $("modal-close"),
        modalIcon: $("modal-icon"),
        modalIconUse: $("modal-icon-use"),
        modalKicker: $("modal-kicker"),
        modalTitle: $("modal-title"),
        modalDesc: $("modal-desc"),
        modalImpact: $("modal-impact"),
        modalImpactTitle: $("modal-impact-title"),
        modalImpactList: $("modal-impact-list"),
        modalCancel: $("modal-cancel"),
        modalConfirm: $("modal-confirm"),

        wfBackdrop: $("wf-backdrop"),
        wfModal: $("wf-modal"),
        wfTitle: $("wf-title"),
        wfDesc: $("wf-desc"),
        wfBadge: $("wf-badge"),
        wfBadgeText: $("wf-badge-text"),
        wfClose: $("wf-close"),
        wfSummary: $("wf-summary"),
        wfSummaryTitle: $("wf-summary-title"),
        wfPercent: $("wf-percent"),
        wfProgress: $("wf-progress"),
        wfProgressFill: $("wf-progress-fill"),
        wfStepCount: $("wf-step-count"),
        wfEstimate: $("wf-estimate"),
        wfSteps: $("wf-steps"),
        wfFootNote: $("wf-foot-note"),
        wfDone: $("wf-done"),
        wfDoneIcon: $("wf-done-icon"),
        wfDoneSpinner: $("wf-done-spinner"),
        wfDoneText: $("wf-done-text"),

        toastRegion: $("toast-region")
    };

    /* 两步流程步骤节点（按 data-step 索引） */
    var stepEls = {};
    (function () {
        var nodes = el.wfSteps ? el.wfSteps.querySelectorAll(".wf-step") : [];
        for (var i = 0; i < nodes.length; i++) {
            stepEls[nodes[i].getAttribute("data-step")] = nodes[i];
        }
    })();

    /* ------------------------------ 小工具 ------------------------------ */

    function pad2(n) {
        return n < 10 ? "0" + n : String(n);
    }

    function setClass(node, className) {
        if (node) node.className = className;
    }

    function fmtClock(ts) {
        var d = new Date(ts);
        return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds());
    }

    function fmtDateTime(ts) {
        var n = Number(ts);
        if (!n) return "—";
        var d = new Date(n);
        return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate())
            + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    }

    function fmtHHMM(ts) {
        var d = new Date(Number(ts));
        return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    }

    function fmtDate(ts) {
        var d = new Date(Number(ts));
        return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
    }

    function fmtShort(ts) {
        var d = new Date(Number(ts));
        return pad2(d.getMonth() + 1) + "-" + pad2(d.getDate())
            + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    }

    /** 订阅链接里的 token 末 4 位（仅用于界面显示，链接本身不进日志）。 */
    function tokenTail(url) {
        var idx = String(url || "").indexOf("token=");
        if (idx < 0) return "····";
        var token = String(url).slice(idx + 6);
        return token ? token.slice(-4) : "····";
    }

    /**
     * 密钥掩码：保留少量首尾字符便于用户核对，中段一律遮蔽。
     * 长度不足 12 时连首尾都不露出，避免整串被拼出来。
     * @param {string} key 明文密钥
     * @returns {string}
     */
    function maskKey(key) {
        if (typeof key !== "string" || !key || key.length < 12) return MASK;
        return key.slice(0, 6) + MASK + key.slice(-4);
    }

    /**
     * 复制文本：优先 clipboard API，失败回退 select + execCommand。
     * @param {string} textValue
     * @returns {Promise<boolean>}
     */
    async function copyText(textValue) {
        if (!textValue) return false;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(textValue);
                return true;
            }
        } catch (e) {
            /* 落到下面的回退分支 */
        }
        try {
            var ta = document.createElement("textarea");
            ta.value = textValue;
            ta.setAttribute("readonly", "readonly");
            ta.style.position = "fixed";
            ta.style.top = "-1000px";
            ta.style.left = "-1000px";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            ta.setSelectionRange(0, textValue.length);
            var ok = document.execCommand("copy");
            document.body.removeChild(ta);
            return !!ok;
        } catch (e) {
            return false;
        }
    }

    /** 复制成功后按钮短暂变为「已复制」。 */
    function flashCopied(btn) {
        if (!btn) return;
        var use = btn.querySelector("svg use");
        var span = btn.querySelector("span");
        var oldHref = use ? use.getAttribute("href") : null;
        var oldText = span ? span.textContent : null;
        btn.classList.add("is-copied");
        if (use) use.setAttribute("href", "#i-check");
        if (span) span.textContent = "已复制";
        window.setTimeout(function () {
            btn.classList.remove("is-copied");
            if (use && oldHref) use.setAttribute("href", oldHref);
            if (span && oldText !== null) span.textContent = oldText;
        }, 1300);
    }

    /* ------------------------------ Toast ------------------------------ */

    var TOAST_ICON = { ok: "i-check-circle", err: "i-alert-circle", info: "i-info" };

    /**
     * 右下角轻提示（最多同时 3 条，3.2 秒后自动消失）。
     * @param {string} message
     * @param {"ok"|"err"|"info"} [type]
     */
    function toast(message, type) {
        var kind = type === "err" || type === "info" ? type : "ok";
        if (!el.toastRegion) return;

        var node = document.createElement("div");
        node.className = "toast is-" + kind;
        node.setAttribute("role", kind === "err" ? "alert" : "status");

        var svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("class", "icon");
        svg.setAttribute("aria-hidden", "true");
        var use = document.createElementNS(SVG_NS, "use");
        use.setAttribute("href", "#" + TOAST_ICON[kind]);
        svg.appendChild(use);

        var text = document.createElement("span");
        text.textContent = String(message == null ? "" : message);

        node.appendChild(svg);
        node.appendChild(text);
        el.toastRegion.appendChild(node);

        while (el.toastRegion.children.length > 3) {
            el.toastRegion.removeChild(el.toastRegion.firstChild);
        }

        var timer = window.setTimeout(function () {
            node.classList.add("is-leaving");
            window.setTimeout(function () {
                if (node.parentNode) node.parentNode.removeChild(node);
            }, 200);
        }, 3200);
        node.addEventListener("click", function () {
            window.clearTimeout(timer);
            if (node.parentNode) node.parentNode.removeChild(node);
        });
    }

    /* ------------------------------ 日志 ------------------------------ */

    function logTag(level) {
        return level === "ok" ? "OK" : (level === "err" ? "ERR" : "INFO");
    }

    function buildLogRow(item) {
        var row = document.createElement("div");
        row.className = "log-row" + (item.level === "err" ? " is-err" : "");

        var time = document.createElement("span");
        time.className = "log-time";
        time.textContent = fmtClock(item.ts);

        var tag = document.createElement("span");
        tag.className = "log-tag is-" + item.level;
        tag.textContent = logTag(item.level);

        var msg = document.createElement("span");
        msg.className = "log-msg";
        msg.textContent = item.msg;

        row.appendChild(time);
        row.appendChild(tag);
        row.appendChild(msg);
        return row;
    }

    /**
     * 追加一行日志（保留最近 LOG_MAX 条）。
     * @param {string} msg 内容
     * @param {"info"|"ok"|"err"} [level] 级别（仅影响颜色）
     */
    function log(msg, level) {
        var item = {
            msg: String(msg == null ? "" : msg),
            level: level === "ok" || level === "err" ? level : "info",
            ts: Date.now()
        };
        state.logs.push(item);
        if (state.logs.length > LOG_MAX) state.logs.shift();

        if (el.logList) {
            el.logList.appendChild(buildLogRow(item));
            while (el.logList.children.length > LOG_MAX) {
                el.logList.removeChild(el.logList.firstChild);
            }
            el.logList.scrollTop = el.logList.scrollHeight;
        }
        if (el.logCount) el.logCount.textContent = state.logs.length + " 条";
    }

    function copyLogs() {
        if (!state.logs.length) {
            toast("暂无可复制的日志", "info");
            return;
        }
        var lines = [];
        for (var i = 0; i < state.logs.length; i++) {
            var item = state.logs[i];
            lines.push("[" + fmtClock(item.ts) + "] [" + logTag(item.level) + "] " + item.msg);
        }
        copyText(lines.join("\n")).then(function (ok) {
            if (ok) {
                toast("日志已复制", "ok");
                flashCopied(el.btnCopyLogs);
            } else {
                toast("复制失败，请手动选择日志复制", "err");
            }
        });
    }

    function clearLogs() {
        state.logs = [];
        if (el.logList) el.logList.textContent = "";
        if (el.logCount) el.logCount.textContent = "0 条";
        log("日志已清空", "info");
        toast("日志已清空", "info");
    }

    /* ------------------------------ 主题 ------------------------------ */

    function initTheme() {
        var root = document.documentElement;
        var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

        function isTheme(v) {
            return v === "light" || v === "dark";
        }

        function readStored() {
            try {
                var v = window.localStorage.getItem(THEME_KEY);
                return isTheme(v) ? v : null;
            } catch (e) {
                return null;
            }
        }

        function writeStored(theme) {
            try {
                window.localStorage.setItem(THEME_KEY, theme);
            } catch (e) {
                /* 隐私模式 / 缓存被禁用时仅本次会话生效 */
            }
        }

        function syncControls(theme) {
            var next = theme === "dark" ? "light" : "dark";
            var nextLabel = next === "dark" ? "夜间模式" : "日间模式";
            var buttons = document.querySelectorAll("[data-theme-toggle]");
            for (var i = 0; i < buttons.length; i++) {
                var btn = buttons[i];
                btn.setAttribute("aria-label", "切换到" + nextLabel);
                btn.setAttribute("title", "切换到" + nextLabel);
                var label = btn.querySelector("[data-theme-label]");
                if (label) label.textContent = nextLabel;
            }
        }

        function applyTheme(theme, persist) {
            if (!isTheme(theme)) return;
            root.setAttribute("data-theme", theme);
            root.style.colorScheme = theme;
            if (persist) writeStored(theme);
            syncControls(theme);
        }

        function toggleTheme() {
            var current = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
            applyTheme(current === "dark" ? "light" : "dark", true);
        }

        // 首次加载：缓存优先，没有缓存则跟随系统并立即写入缓存
        var initial = readStored();
        if (!initial) {
            initial = media && media.matches ? "dark" : "light";
            writeStored(initial);
        }
        applyTheme(initial, false);

        var buttons = document.querySelectorAll("[data-theme-toggle]");
        for (var i = 0; i < buttons.length; i++) {
            buttons[i].addEventListener("click", toggleTheme);
        }

        // 同源多标签页同步
        window.addEventListener("storage", function (event) {
            if (event.key !== THEME_KEY) return;
            if (isTheme(event.newValue)) applyTheme(event.newValue, false);
        });

        // 只有在没有显式记录时才跟随系统切换
        if (media) {
            var onChange = function (event) {
                if (readStored()) return;
                applyTheme(event.matches ? "dark" : "light", false);
            };
            if (media.addEventListener) media.addEventListener("change", onChange);
            else if (media.addListener) media.addListener(onChange);
        }
    }

    /* ------------------------------ 网络层 ------------------------------ */

    function sessionExpired() {
        if (state.redirected) return;
        state.redirected = true;
        log("会话已失效，请重新登录", "err");
        window.setTimeout(function () {
            location.replace("/");
        }, 900);
    }

    function errOf(r) {
        if (r && r.body && r.body.error) return r.body.error;
        return "HTTP " + (r ? r.status : "?");
    }

    /**
     * 统一请求封装（全文件唯一的 fetch 调用点）。
     * @param {string} path 接口路径（必须以 /api/ 开头）
     * @param {{method?: string, body?: object}} [options]
     * @returns {Promise<{status: number, ok: boolean, body: any}>}
     */
    async function api(path, options) {
        var opts = options || {};
        var init = {
            method: opts.method || "GET",
            credentials: "same-origin",
            headers: {}
        };
        if (opts.body !== undefined) {
            init.headers["content-type"] = "application/json";
            init.body = JSON.stringify(opts.body);
        }

        var res;
        try {
            res = await fetch(path, init);
        } catch (e) {
            throw new Error("网络请求失败：" + (e && e.message ? e.message : e));
        }

        var body = null;
        try {
            body = await res.json();
        } catch (e) {
            body = null;
        }

        if (res.status === 401) sessionExpired();

        return { status: res.status, ok: res.status >= 200 && res.status < 300, body: body };
    }

    /** 两段凭证是否都已就绪（以 /api/status 的脱敏摘要为准）。 */
    function allReady() {
        return !!(state.status && state.status.wg && state.status.masque);
    }

    function credCount() {
        var s = state.status || {};
        return (s.wg ? 1 : 0) + (s.masque ? 1 : 0);
    }

    /**
     * 从 /api/keys 的单段记录里只摘出公钥/私钥。
     * token、deviceId 等字段一律丢弃：token 属于订阅凭据，不该留在页面内存里。
     * @param {any} rec 接口返回的原始记录
     * @returns {{privateKey: string, publicKey: string}|null}
     */
    function pickKeyPair(rec) {
        if (!rec) return null;
        return {
            privateKey: typeof rec.privateKey === "string" ? rec.privateKey : "",
            publicKey: typeof rec.publicKey === "string" ? rec.publicKey : ""
        };
    }

    /**
     * 按需读取私钥（带 confirm=1，服务端会写审计记录）。
     * 失败只降级为「无密钥」并写日志，不打断状态刷新流程。
     * @returns {Promise<boolean>} 是否成功取到密钥
     */
    async function loadKeys() {
        var r = null;
        try {
            r = await api("/api/keys?confirm=1");
        } catch (e) {
            log("读取凭证密钥失败：" + (e && e.message ? e.message : e), "err");
            state.keys = { wg: null, masque: null };
            state.reveal = { wg: false, masque: false };
            return false;
        }

        if (!r.ok) {
            log("读取凭证密钥失败：" + errOf(r), "err");
            state.keys = { wg: null, masque: null };
            state.reveal = { wg: false, masque: false };
            return false;
        }

        var body = r.body || {};
        state.keys = {
            wg: pickKeyPair(body.wg),
            masque: pickKeyPair(body.masque)
        };
        // 取到的可能是新私钥（重新注册后），一律回到掩码态
        state.reveal = { wg: false, masque: false };
        return true;
    }

    /**
     * 读取 /api/status 并刷新界面。
     * 私钥**不再**随状态刷新自动拉取：只有用户点「显示」并确认后才调用 /api/keys?confirm=1。
     * 公钥来自 /api/status 的脱敏摘要，不受此影响。
     * @param {boolean} [quiet] 静默刷新（不写「状态已刷新」日志）
     * @returns {Promise<any|null>} 状态对象；失败返回 null
     */
    async function loadStatus(quiet) {
        var r = await api("/api/status");
        if (!r.ok) {
            log("读取状态失败：" + errOf(r), "err");
            return null;
        }
        state.status = r.body || {};

        // 每次刷新都回到「无私钥」状态：私钥只在用户显式确认后才加载
        state.keys = { wg: null, masque: null };
        state.reveal = { wg: false, masque: false };
        renderData();

        if (!quiet) {
            log("状态已刷新：initialized=" + (state.status.initialized ? "true" : "false")
                + "，rawBase=" + (state.status.rawBase || "-"), "info");
        }
        return state.status;
    }

    /** 读取真实订阅链接并刷新界面与二维码。 */
    async function loadSubToken() {
        var r = await api("/api/subtoken");
        if (!r.ok) {
            log("读取订阅链接失败：" + errOf(r), "err");
            return false;
        }
        state.subUrl = (r.body && r.body.subUrl) || "";
        renderData();
        renderQr();
        return true;
    }

    /**
     * 校验公开统计接口的响应体，产出只含四个节点数字段的对象。
     * 必须 ok === true，且四个字段都是非负有限数字，否则一律视为无效（返回 null）。
     * @param {any} body 接口响应体
     * @returns {{AmneziaWG: number, MASQUE_H2: number, MASQUE_H3: number, total: number}|null}
     */
    function pickStats(body) {
        if (!body || body.ok !== true) return null;
        var keys = ["AmneziaWG", "MASQUE_H2", "MASQUE_H3", "total"];
        var out = {};
        for (var i = 0; i < keys.length; i++) {
            var value = body[keys[i]];
            if (typeof value !== "number" || !isFinite(value) || value < 0) return null;
            out[keys[i]] = value;
        }
        return out;
    }

    /**
     * 读取公开统计接口（GET /api/stats，免鉴权、不读 KV）刷新节点规模数字。
     * 该接口不会 401，因此不涉及会话跳转；失败 / 字段非法时静默保留当前 state.stats
     * （首屏为 null 时页面保留内置静态默认值），不写日志、不阻断面板其它刷新。
     * @returns {Promise<void>}
     */
    async function loadStats() {
        var r = null;
        try {
            r = await api("/api/stats");
        } catch (e) {
            return;
        }
        if (!r || !r.ok) return;
        var stats = pickStats(r.body);
        if (!stats) return;
        state.stats = stats;
        renderData();
    }

    /** 状态 → 密钥 → 订阅链接 的整轮刷新。 */
    async function refreshAll(quiet) {
        await loadStatus(quiet);
        await loadSubToken();
        await loadStats();
        renderData();
    }

    /* ------------------------------ 数据渲染 ------------------------------ */

    /** 「最近初始化」这一张卡：运行中 / 本地记录的真实耗时 / 凭证时间戳 / 未初始化。 */
    function readLastInit() {
        try {
            var raw = window.localStorage.getItem(LAST_INIT_KEY);
            if (!raw) return null;
            var data = JSON.parse(raw);
            if (!data || typeof data !== "object") return null;
            var ms = Number(data.ms);
            var at = Number(data.at);
            if (!isFinite(ms) || ms <= 0 || !isFinite(at) || at <= 0) return null;
            return { ms: ms, at: at };
        } catch (e) {
            return null;
        }
    }

    /** 浏览器里成功跑完一次初始化后，把真实耗时落盘（无记录时界面回落到凭证时间戳）。 */
    function saveLastInit(ms) {
        if (!isFinite(ms) || ms <= 0) return;
        try {
            window.localStorage.setItem(LAST_INIT_KEY, JSON.stringify({ ms: Math.round(ms), at: Date.now() }));
        } catch (e) {
            /* 缓存不可写：本次仅在流程弹窗里展示耗时 */
        }
    }

    function stepSummary(step) {
        var idx = PHASES.indexOf(step);
        if (idx < 0) return "准备初始化流程…";
        return "第 " + (idx + 1) + " / 2 步 · " + STEP_LABEL[step];
    }

    /** 渲染某段凭证卡：设备 ID / 注册时间 / 公钥 / 私钥（默认掩码）与按钮可用性。 */
    function renderCred(stage) {
        var card = document.querySelector('.cred[data-cred="' + stage + '"]');
        if (!card) return;

        var summary = state.status ? state.status[stage] : null;
        var has = !!summary;
        var item = state.keys ? state.keys[stage] : null;
        // 公钥优先用已导出的凭证，其次用 /api/status 摘要里的公钥（无需为看公钥而导出私钥）
        var pubKey = (item && item.publicKey) || (summary && summary.publicKey) || "";
        var privKey = item ? item.privateKey : "";
        var revealed = has && privKey && !!state.reveal[stage];

        card.classList.toggle("is-empty", !has);

        var chip = card.querySelector("[data-cred-state]");
        var chipText = card.querySelector("[data-cred-state-text]");
        if (chip) setClass(chip, "chip " + (has ? "is-ok" : "is-warn"));
        if (chipText) chipText.textContent = has ? "已就绪" : "未注册";

        var devNode = card.querySelector('[data-field="device"]');
        if (devNode) {
            devNode.textContent = has ? (summary.deviceId || "—") : "未注册";
            devNode.classList.toggle("is-muted", !has);
        }

        var tsNode = card.querySelector('[data-field="ts"]');
        if (tsNode) {
            tsNode.textContent = has ? fmtDateTime(summary.ts) : "—";
            tsNode.classList.toggle("is-muted", !has);
        }

        var pubNode = card.querySelector('[data-field="pub"]');
        if (pubNode) {
            pubNode.textContent = has ? (pubKey || "—") : "未注册";
            pubNode.classList.toggle("is-empty", !has || !pubKey);
            /* 单行省略号展示，完整值挂在 title 悬停可见；无密钥时清空避免无意义提示 */
            if (has && pubKey) pubNode.title = pubKey;
            else pubNode.removeAttribute("title");
        }

        var privNode = card.querySelector('[data-field="priv"]');
        if (privNode) {
            var privText = "未注册";
            if (has && privKey) privText = revealed ? privKey : maskKey(privKey);
            else if (has) privText = "未导出（点「显示」加载）";
            privNode.textContent = privText;
            privNode.classList.toggle("is-empty", !has || !privKey);
            privNode.classList.toggle("is-masked", has && !!privKey && !revealed);
            /* 仅明文态暴露完整私钥；掩码/空态清除 title，避免悬停泄露或展示掩码串 */
            if (has && privKey && revealed) privNode.title = privKey;
            else privNode.removeAttribute("title");
        }

        var pubBtn = card.querySelector('[data-action="copy-pub"]');
        if (pubBtn) {
            pubBtn.hidden = !has;
            pubBtn.disabled = !(has && pubKey);
        }
        var privCopyBtn = card.querySelector('[data-action="copy-priv"]');
        if (privCopyBtn) {
            privCopyBtn.hidden = !has;
            privCopyBtn.disabled = !(has && privKey);
        }
        var privToggleBtn = card.querySelector('[data-action="toggle-priv"]');
        if (privToggleBtn) {
            privToggleBtn.hidden = !has;
            // 私钥未加载时也要可点：点击会先弹确认，再按需导出
            privToggleBtn.disabled = !has;
            privToggleBtn.classList.toggle("is-active", !!revealed);
            privToggleBtn.setAttribute("aria-pressed", revealed ? "true" : "false");
            var textNode = privToggleBtn.querySelector("[data-toggle-text]");
            if (textNode) textNode.textContent = revealed ? "隐藏" : "显示";
            var useNode = privToggleBtn.querySelector("[data-eye-icon] use");
            if (useNode) useNode.setAttribute("href", revealed ? "#i-eye-off" : "#i-eye");
            var label = (stage === "wg" ? "WireGuard" : "MASQUE") + " 私钥" + (revealed ? "隐藏" : "显示");
            privToggleBtn.setAttribute("aria-label", label);
            privToggleBtn.title = label;
        }
    }

    /** 全量渲染：状态胶囊 → 四张概览卡 → 凭证面板 → 订阅面板 → 初始化入口。 */
    function renderData() {
        var wg = state.status ? state.status.wg : null;
        var masque = state.status ? state.status.masque : null;
        var loaded = !!state.status;
        var count = (wg ? 1 : 0) + (masque ? 1 : 0);
        var ready = !!(wg && masque);
        var subReady = ready && !!state.subUrl;

        /* 页头标题旁的状态胶囊 */
        if (state.running) {
            setClass(el.globalStatus, "status-pill is-accent");
            el.globalStatusText.textContent = "初始化流程运行中";
        } else if (!loaded) {
            setClass(el.globalStatus, "status-pill");
            el.globalStatusText.textContent = "正在读取状态…";
        } else if (count === 0) {
            setClass(el.globalStatus, "status-pill is-warn");
            el.globalStatusText.textContent = "等待初始化";
        } else if (!ready) {
            setClass(el.globalStatus, "status-pill is-warn");
            el.globalStatusText.textContent = "凭证待补齐";
        } else {
            setClass(el.globalStatus, "status-pill is-ok");
            el.globalStatusText.textContent = "服务运行正常";
        }

        /* 概览 1：凭证状态 */
        if (!loaded && !state.running) {
            setClass(el.statCredsCard, "stat");
            el.statCredsValue.textContent = "— / 2";
            el.statCredsUnit.textContent = "读取中";
            setClass(el.statWg, "mini-state is-off");
            setClass(el.statMasque, "mini-state is-off");
        } else {
            setClass(el.statCredsCard, "stat" + (count === 2 ? " is-ok" : (state.running ? " is-accent" : " is-warn")));
            el.statCredsValue.textContent = count + " / 2";
            el.statCredsUnit.textContent = count === 2
                ? "已就绪"
                : (count === 1 ? "待补齐" : (state.running ? "注册中" : "未注册"));
            setClass(el.statWg, "mini-state" + (wg ? "" : " is-off"));
            setClass(el.statMasque, "mini-state" + (masque ? "" : " is-off"));
        }

        /* 概览 2：订阅链接（链接本身有效 ⇔ 两类凭证齐全且已拿到 subUrl） */
        if (subReady) {
            setClass(el.statSubCard, "stat is-ok");
            el.statSubValue.textContent = "有效";
            el.statSubText.textContent = "1 条生效中";
            el.statSubMask.textContent = "token ····" + tokenTail(state.subUrl);
        } else if (!loaded && !state.subUrl) {
            setClass(el.statSubCard, "stat");
            el.statSubValue.textContent = "读取中";
            el.statSubText.textContent = "正在读取订阅链接";
            el.statSubMask.textContent = "token ····";
        } else {
            setClass(el.statSubCard, "stat is-warn");
            el.statSubValue.textContent = "未就绪";
            el.statSubText.textContent = state.subUrl ? "凭证补齐后可拉取" : "初始化后生成";
            el.statSubMask.textContent = state.subUrl ? "token ····" + tokenTail(state.subUrl) : "token ····";
        }

        /* 概览 3：节点规模（/api/stats 的实时数字；未取到时保留 HTML 内置静态默认值） */
        if (state.stats) {
            if (el.statNodeTotal) el.statNodeTotal.textContent = String(state.stats.total);
            if (el.statNodeAwg) el.statNodeAwg.textContent = "AWG " + state.stats.AmneziaWG;
            if (el.statNodeH2) el.statNodeH2.textContent = "H2 " + state.stats.MASQUE_H2;
            if (el.statNodeH3) el.statNodeH3.textContent = "H3 " + state.stats.MASQUE_H3;
        }

        /* 概览 4：最近初始化（不写死任何耗时，只用真实数据） */
        var lastInit = readLastInit();
        var showDuration = !state.running && !!lastInit;
        if (el.statInitValueWrap) el.statInitValueWrap.classList.toggle("is-text", !showDuration);

        if (state.running) {
            setClass(el.statInitCard, "stat is-accent");
            el.statInitValue.textContent = "进行中";
            el.statInitUnit.textContent = "";
            el.statInitTime.textContent = stepSummary(state.activeStep);
        } else if (lastInit) {
            setClass(el.statInitCard, "stat");
            el.statInitValue.textContent = (lastInit.ms / 1000).toFixed(1);
            el.statInitUnit.textContent = "秒";
            el.statInitTime.textContent = fmtShort(lastInit.at) + " 完成";
        } else {
            var ts = Math.max(Number(wg && wg.ts) || 0, Number(masque && masque.ts) || 0);
            if (ts > 0) {
                // 没有本机记录时，用凭证自身的注册时间（取较新的一段）诚实回落
                setClass(el.statInitCard, "stat");
                el.statInitValue.textContent = fmtHHMM(ts);
                el.statInitUnit.textContent = "";
                el.statInitTime.textContent = fmtDate(ts) + " 注册";
            } else {
                setClass(el.statInitCard, "stat is-warn");
                el.statInitValue.textContent = "—";
                el.statInitUnit.textContent = "尚未初始化";
                el.statInitTime.textContent = "点击初始化开始";
            }
        }

        /* WARP 凭证面板 */
        if (!loaded && !state.running) {
            setClass(el.credBadge, "chip is-muted");
            el.credBadgeText.textContent = "读取中";
        } else {
            setClass(el.credBadge, "chip " + (count === 2 ? "is-ok" : (count === 1 || state.running ? "is-accent" : "is-warn")));
            el.credBadgeText.textContent = count + " / 2 " + (count === 2 ? "就绪" : (count === 1 ? "部分就绪" : "待注册"));
        }
        renderCred("wg");
        renderCred("masque");

        /* 凭证卡副标题的节点数来自同一份公开统计（未取到时保留 HTML 内置静态默认值） */
        if (state.stats) {
            if (el.credWgNodes) {
                el.credWgNodes.textContent = "AmneziaWG · " + state.stats.AmneziaWG + " 个节点";
            }
            if (el.credMasqueNodes) {
                el.credMasqueNodes.textContent = "MASQUE H2 / H3 · "
                    + (state.stats.MASQUE_H2 + state.stats.MASQUE_H3) + " 个节点";
            }
        }

        /* 订阅分发面板 */
        if (subReady) {
            setClass(el.subBadge, "chip is-ok");
            el.subBadgeText.textContent = "有效";
        } else if (!loaded && !state.subUrl) {
            setClass(el.subBadge, "chip is-muted");
            el.subBadgeText.textContent = "读取中";
        } else {
            setClass(el.subBadge, "chip is-warn");
            el.subBadgeText.textContent = "未就绪";
        }
        // 只有「凭证齐全 + 已拿到 subUrl」才展示 / 允许复制这条链接：
        // 否则 /api/subtoken 虽已生成 token，但 /sub 必然 404，展示出来自相矛盾。
        if (el.subUrl && document.activeElement !== el.subUrl) {
            el.subUrl.value = subReady ? state.subUrl : "";
        }
        el.subUrl.placeholder = "完成初始化后生成订阅链接";
        el.btnCopySub.disabled = !subReady;
        el.btnImportClash.disabled = !subReady;
        el.btnImportShadowrocket.disabled = !subReady;
        el.btnResetSub.disabled = state.running || !subReady;

        /* 初始化入口（位于 WARP 凭证面板底部） */
        if (state.running) {
            el.credActionNote.textContent = "初始化流程运行中，请在弹出的窗口中查看进度。";
        } else if (!loaded) {
            el.credActionNote.textContent = "正在读取实例状态…";
        } else if (ready) {
            el.credActionNote.textContent = "需要刷新凭证时再执行初始化，流程会重新注册并覆盖当前凭证。";
        } else {
            el.credActionNote.textContent = "尚未初始化：完成流程后会生成两类凭证与订阅链接。";
        }

        el.btnInit.disabled = state.running || !loaded;
        el.btnInitIcon.hidden = state.running;
        el.btnInitSpinner.hidden = !state.running;
        el.btnInitText.textContent = state.running ? "初始化中…" : (ready ? "重新初始化" : "初始化注册");
        el.btnInit.setAttribute("aria-busy", state.running ? "true" : "false");
    }

    /* ------------------------------ 二维码 ------------------------------ */

    var lastQrUrl = "";

    /**
     * 生成并展示订阅链接二维码（凭证齐全 + 链接就绪时才出图，否则显示空状态占位）。
     * 链接只交给 WarpQR 编码，不拼进任何 HTML 属性。
     * @param {boolean} [force] 强制重绘（链接未变但凭证状态变了时用）
     */
    function renderQr(force) {
        var qrReady = allReady() && !!state.subUrl;
        if (!qrReady) {
            lastQrUrl = "";
            el.qrFrame.classList.add("is-empty");
            el.subQrBox.textContent = "";
            el.qrCaptionText.textContent = "初始化后生成";
            return;
        }

        el.qrFrame.classList.remove("is-empty");
        el.qrCaptionText.textContent = "手机扫码导入";
        if (!force && lastQrUrl === state.subUrl) return;

        el.subQrBox.textContent = "";
        if (!window.WarpQR || typeof window.WarpQR.toSvg !== "function") {
            lastQrUrl = "";
            log("二维码组件未加载，已跳过二维码生成", "err");
            return;
        }
        try {
            var svg = window.WarpQR.toSvg(state.subUrl, {
                margin: 3,
                scale: 8,
                dark: "#11171e",
                light: "#ffffff"
            });
            el.subQrBox.innerHTML = svg;
            lastQrUrl = state.subUrl;
        } catch (e) {
            lastQrUrl = "";
            log("生成二维码失败：" + (e && e.message ? e.message : e), "err");
        }
    }

    /* ------------------------------ 确认弹窗 ------------------------------ */

    var modalState = { resolve: null, lastFocus: null, closeTimer: null };

    /* 可聚焦节点：显式用 a[href] 而不是 [href]，否则会命中 SVG 里的 <use href>（不可聚焦，
     * 把焦点送进去会直接掉到 body，焦点陷阱就失效了）。 */
    function modalFocusable() {
        var nodes = el.modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        var out = [];
        for (var i = 0; i < nodes.length; i++) {
            if (nodes[i].offsetParent !== null) out.push(nodes[i]);
        }
        return out;
    }

    function buildImpactItem(item) {
        var li = document.createElement("li");
        if (item.tone) li.className = item.tone;

        var svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("class", "icon");
        svg.setAttribute("aria-hidden", "true");
        var use = document.createElementNS(SVG_NS, "use");
        use.setAttribute("href", "#" + (item.icon || "i-info"));
        svg.appendChild(use);

        var span = document.createElement("span");
        span.textContent = item.text;

        li.appendChild(svg);
        li.appendChild(span);
        return li;
    }

    /**
     * 打开确认弹窗并等待用户选择（不用原生 confirm）。
     * @param {{kicker?: string, icon?: string, iconClass?: string, title?: string, desc?: string,
     *          impactTitle?: string, impact?: Array<{text: string, icon?: string, tone?: string}>,
     *          confirmText?: string, confirmClass?: string, cancelText?: string}} opts
     * @returns {Promise<boolean>} true = 确认，false = 取消 / 关闭
     */
    function openConfirm(opts) {
        return new Promise(function (resolve) {
            if (modalState.resolve) {
                var prev = modalState.resolve;
                modalState.resolve = null;
                prev(false);
            }
            window.clearTimeout(modalState.closeTimer);
            modalState.lastFocus = document.activeElement && typeof document.activeElement.focus === "function"
                ? document.activeElement : null;
            modalState.resolve = resolve;

            el.modalKicker.textContent = opts.kicker || "Confirm";
            el.modalTitle.textContent = opts.title || "确认操作";
            el.modalDesc.textContent = opts.desc || "";
            setClass(el.modalIcon, "modal-icon" + (opts.iconClass ? " " + opts.iconClass : ""));
            el.modalIconUse.setAttribute("href", "#" + (opts.icon || "i-alert-triangle"));

            el.modalImpactList.textContent = "";
            if (opts.impact && opts.impact.length) {
                el.modalImpact.hidden = false;
                el.modalImpactTitle.textContent = opts.impactTitle || "影响范围";
                for (var i = 0; i < opts.impact.length; i++) {
                    el.modalImpactList.appendChild(buildImpactItem(opts.impact[i]));
                }
            } else {
                el.modalImpact.hidden = true;
            }

            el.modalCancel.textContent = opts.cancelText || "取消";
            el.modalConfirm.textContent = opts.confirmText || "确认";
            setClass(el.modalConfirm, "btn " + (opts.confirmClass || "btn-primary"));
            el.modalConfirm.disabled = false;
            el.modalCancel.disabled = false;
            el.modalClose.disabled = false;

            el.modalBackdrop.hidden = false;
            document.body.classList.add("modal-open");
            // 触发过渡
            void el.modalBackdrop.offsetWidth;
            el.modalBackdrop.classList.add("is-open");
            window.setTimeout(function () {
                if (modalState.resolve && !el.modalCancel.disabled) {
                    try { el.modalCancel.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
                }
            }, 30);
        });
    }

    function closeModal(confirmed) {
        if (!modalState.resolve) return;
        var resolve = modalState.resolve;
        modalState.resolve = null;
        var lastFocus = modalState.lastFocus;
        el.modalBackdrop.classList.remove("is-open");
        document.body.classList.remove("modal-open");
        modalState.closeTimer = window.setTimeout(function () {
            el.modalBackdrop.hidden = true;
            // 确认后紧接初始化流程弹窗时，不再把焦点抢回后台按钮
            if (!wfModalState.open && lastFocus && document.contains(lastFocus)) {
                try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
            }
        }, 190);
        resolve(!!confirmed);
    }

    function bindModal() {
        el.modalConfirm.addEventListener("click", function () {
            closeModal(true);
        });
        el.modalCancel.addEventListener("click", function () {
            closeModal(false);
        });
        el.modalClose.addEventListener("click", function () {
            closeModal(false);
        });
        el.modalBackdrop.addEventListener("mousedown", function (ev) {
            if (ev.target === el.modalBackdrop) closeModal(false);
        });
        document.addEventListener("keydown", function (ev) {
            if (!modalState.resolve) return;
            if (ev.key === "Escape") {
                ev.preventDefault();
                closeModal(false);
                return;
            }
            if (ev.key !== "Tab") return;
            var list = modalFocusable();
            if (!list.length) {
                ev.preventDefault();
                el.modal.focus();
                return;
            }
            var first = list[0];
            var last = list[list.length - 1];
            var active = document.activeElement;
            if (ev.shiftKey) {
                if (active === first || !el.modal.contains(active)) {
                    ev.preventDefault();
                    last.focus();
                }
            } else if (active === last || !el.modal.contains(active)) {
                ev.preventDefault();
                first.focus();
            }
        });
    }

    /* ------------------------------ 初始化流程弹窗 ------------------------------ */

    var wfModalState = { open: false, done: false, closeTimer: null };

    function wfFocusable() {
        var nodes = el.wfModal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        var out = [];
        for (var i = 0; i < nodes.length; i++) {
            if (nodes[i].offsetParent !== null) out.push(nodes[i]);
        }
        return out;
    }

    function setStep(id, status, metricText, stateText) {
        var node = stepEls[id];
        if (!node) return;
        setClass(node, "wf-step is-" + status);
        var stateNode = node.querySelector(".wf-state");
        var metricNode = node.querySelector(".wf-metric");
        var defaults = { pending: "待执行", active: "进行中", done: "已完成", error: "失败" };
        if (stateNode) stateNode.textContent = stateText || defaults[status] || "待执行";
        if (metricNode && metricText !== undefined) metricNode.textContent = metricText;
    }

    function resetSteps() {
        setStep("wg", "pending", "等待开始");
        setStep("masque", "pending", "等待前一步完成");
    }

    function paintProgress(percent, title, stepCount, estimate) {
        var p = Math.max(0, Math.min(100, Math.round(percent)));
        el.wfPercent.textContent = p + "%";
        el.wfProgressFill.style.width = p + "%";
        el.wfProgress.setAttribute("aria-valuenow", String(p));
        if (title !== undefined) el.wfSummaryTitle.textContent = title;
        if (stepCount !== undefined) el.wfStepCount.textContent = stepCount;
        if (estimate !== undefined) el.wfEstimate.textContent = estimate;
    }

    function paintWfBadge(kind, text, running) {
        setClass(el.wfBadge, "chip is-" + kind);
        el.wfBadgeText.textContent = text;
        el.wfSummary.classList.toggle("is-running", !!running);
    }

    function setWfRunningChrome() {
        el.wfClose.hidden = true;
        el.wfDone.disabled = true;
        el.wfDoneIcon.hidden = true;
        el.wfDoneSpinner.hidden = false;
        el.wfDoneText.textContent = "执行中…";
    }

    function openWorkflowModal() {
        window.clearTimeout(wfModalState.closeTimer);
        wfModalState.open = true;
        wfModalState.done = false;

        el.wfTitle.textContent = "正在初始化";
        el.wfDesc.textContent = "依次注册 WireGuard 与 MASQUE 凭证。执行期间请保持页面打开。";
        el.wfFootNote.textContent = "流程约需 10–40 秒，请保持页面打开；完成后窗口会保留结果供你确认。";
        setWfRunningChrome();

        el.wfBackdrop.hidden = false;
        document.body.classList.add("modal-open");
        void el.wfBackdrop.offsetWidth;
        el.wfBackdrop.classList.add("is-open");
        window.setTimeout(function () {
            if (wfModalState.open) {
                try { el.wfModal.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
            }
        }, 30);
    }

    /**
     * 流程收尾：成功 → 显示耗时与「完成」；失败 → 展示失败阶段与原因、按钮变「关闭」。
     * 运行中（未 done）时窗口不可关闭：无 X、Esc / 遮罩无效。
     * @param {boolean} ok 是否全部成功
     * @param {{ms: number}|string|{message: string, partial: boolean, okCount: number, total: number, allFailed: boolean, ms?: number}} info
     *        成功时传 {ms}；失败时传错误文案，或带失败阶段汇总（含真实耗时）的明细对象
     */
    function finishWorkflowModal(ok, info) {
        wfModalState.done = true;
        el.wfClose.hidden = false;
        el.wfDone.disabled = false;
        el.wfDoneSpinner.hidden = true;

        if (ok) {
            var ms = info && typeof info.ms === "number" ? info.ms : 0;
            el.wfDoneIcon.hidden = false;
            var doneUse = el.wfDoneIcon.querySelector("use");
            if (doneUse) doneUse.setAttribute("href", "#i-check");
            el.wfDoneText.textContent = "完成";
            el.wfTitle.textContent = "初始化完成";
            el.wfDesc.textContent = "两类凭证与订阅链接均已就绪，可以关闭窗口继续使用。";
            el.wfFootNote.textContent = "流程已完成；关闭窗口后即可复制或扫码导入订阅。";
            paintWfBadge("ok", "已完成", false);
            paintProgress(100, "全部步骤已完成", "2 / 2 步", "耗时 " + (ms / 1000).toFixed(1) + " 秒");
        } else {
            // 兼容两种入参：字符串（中断原因）与明细对象（逐阶段注册后的汇总）
            var detail = info && typeof info === "object"
                ? info
                : { message: info || "未知错误", partial: false, okCount: 0, total: 0, allFailed: false };
            var message = detail.message || "未知错误";

            el.wfDoneIcon.hidden = true;
            el.wfDoneText.textContent = "关闭";
            el.wfTitle.textContent = "初始化未完成";

            if (typeof detail.ms === "number" && detail.ms > 0) {
                el.wfEstimate.textContent = "耗时 " + (detail.ms / 1000).toFixed(1) + " 秒";
            } else {
                el.wfEstimate.textContent = "已中断";
            }

            if (detail.partial) {
                // 部分阶段成功：如实说明本次已写入几个阶段，不把成功的结果说成没发生
                el.wfDesc.textContent = "部分阶段未完成：" + message + "。本次已成功写入 "
                    + detail.okCount + " / " + detail.total + " 个阶段；请关闭窗口查看运行日志后重试补齐。";
                el.wfFootNote.textContent = "可以关闭窗口，在运行日志中查看失败原因后重试补齐缺失阶段。";
                paintWfBadge("warn", "部分完成", false);
            } else {
                el.wfDesc.textContent = "流程中断：" + message + "。请关闭窗口查看运行日志后重试。";
                el.wfFootNote.textContent = "可以关闭窗口，在运行日志中查看失败原因后重试。";
                paintWfBadge("danger", detail.allFailed ? "未完成" : "已中断", false);
            }
        }

        window.setTimeout(function () {
            if (wfModalState.open) {
                try { el.wfDone.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
            }
        }, 40);
    }

    function closeWorkflowModal() {
        if (!wfModalState.open || !wfModalState.done) return;
        wfModalState.open = false;
        el.wfBackdrop.classList.remove("is-open");
        document.body.classList.remove("modal-open");
        wfModalState.closeTimer = window.setTimeout(function () {
            el.wfBackdrop.hidden = true;
            if (el.btnInit && typeof el.btnInit.focus === "function") {
                try { el.btnInit.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
            }
        }, 190);
    }

    function bindWorkflowModal() {
        el.wfDone.addEventListener("click", function () {
            if (wfModalState.done) closeWorkflowModal();
        });
        el.wfClose.addEventListener("click", function () {
            if (wfModalState.done) closeWorkflowModal();
        });
        el.wfBackdrop.addEventListener("mousedown", function (ev) {
            if (ev.target === el.wfBackdrop && wfModalState.done) closeWorkflowModal();
        });
        document.addEventListener("keydown", function (ev) {
            if (!wfModalState.open) return;
            if (ev.key === "Escape") {
                ev.preventDefault();
                if (wfModalState.done) closeWorkflowModal();
                return;
            }
            if (ev.key !== "Tab") return;
            var list = wfFocusable();
            if (!list.length) {
                ev.preventDefault();
                el.wfModal.focus();
                return;
            }
            var first = list[0];
            var last = list[list.length - 1];
            var active = document.activeElement;
            if (ev.shiftKey) {
                if (active === first || !el.wfModal.contains(active)) {
                    ev.preventDefault();
                    last.focus();
                }
            } else if (active === last || !el.wfModal.contains(active)) {
                ev.preventDefault();
                first.focus();
            }
        });
    }

    /* ------------------------------ 初始化流程（真实请求） ------------------------------ */

    /**
     * 注册单个阶段（POST /api/reg，body 只有 {stage}）。
     * 失败时把 error / tries 逐条写进日志，并抛出**原始失败原因**（不重复包前缀），
     * 由 autoInit 统一标记步骤 error 并拼成「WireGuard：<原因>」这样的汇总文案。
     * 注册链路细节由后端决定，这里只传阶段名。
     * @param {"wg"|"masque"} stage
     * @returns {Promise<any>} /api/reg 响应体
     */
    async function registerStage(stage) {
        log("开始注册阶段 " + stage, "info");

        var r;
        try {
            r = await api("/api/reg", {
                method: "POST",
                body: { stage: stage }
            });
        } catch (e) {
            // 只上抛原始原因，弹窗文案统一由 autoInit 拼成「WireGuard：<原因>」
            throw new Error(e && e.message ? e.message : String(e));
        }

        if (r.status === 401) throw new Error("会话已失效，请重新登录");

        if (!r.ok) {
            var msg = errOf(r);
            log("阶段 " + stage + " 失败：" + msg, "err");
            if (r.body && r.body.tries && r.body.tries.length) {
                for (var t = 0; t < r.body.tries.length; t++) {
                    log("尝试记录：" + r.body.tries[t], "err");
                }
            }
            throw new Error(msg);
        }

        var b = r.body || {};
        var summary = stage === "wg" ? b.wg : b.masque;
        var elapsed = Number(b.elapsed) || 0;
        log("阶段 " + stage + " 成功：deviceId=" + ((summary && summary.deviceId) || "?")
            + "，上游请求 " + (b.tried || 0) + " 次，耗时 " + elapsed + "ms", "ok");
        if (b.partial && b.errors && b.errors.length) {
            for (var k = 0; k < b.errors.length; k++) {
                log("部分失败[" + b.errors[k].stage + "]：" + b.errors[k].message, "err");
            }
        }
        return b;
    }

    /**
     * 初始化总流程：逐阶段注册（wg → masque）→ 刷新整个面板数据。
     * 注册阶段逐段容错（与原版 runRegister 语义一致）：某段注册失败仍会继续其余待注册阶段，
     * 最后按「全部成功 / 部分失败 / 全部失败」收尾。
     * 所有失败都在内部消化：标记出错步骤、更新流程弹窗、写日志，绝不向上抛未捕获异常。
     * @param {string[]} stages 需要注册的阶段（缺失哪段补哪段；两段齐全时是重新初始化）
     */
    async function autoInit(stages) {
        if (state.running) return;

        var stagesToRun = stages.slice();
        var startedAt = Date.now();
        var currentStep = "wg";

        state.running = true;
        state.activeStep = PHASES[0];
        renderData();
        resetSteps();
        openWorkflowModal();
        paintWfBadge("accent", "进行中", true);
        paintProgress(0, "准备初始化流程…", "0 / 2 步", "预计 10–40 秒");
        log("初始化流程开始：" + (stagesToRun.length === 2
            ? "重新注册全部凭证"
            : "补注册 " + (stagesToRun.length ? stagesToRun.join("、") : "无") + " 阶段"), "info");

        try {
            /* 两步逐阶段注册：单阶段失败不阻断另一段 */
            var regResults = [];
            for (var i = 0; i < PHASES.length; i++) {
                var st = PHASES[i];
                var stepNo = i + 1;
                var endPct = PHASE_PCT[st];

                if (stagesToRun.indexOf(st) < 0) {
                    // 该阶段已有可用凭证：跳过而不是重复注册
                    setStep(st, "done", "已有凭证，无需重复注册", "已存在");
                    paintProgress(endPct, undefined, stepNo + " / 2 步");
                    log("阶段 " + st + " 已有凭证，跳过注册", "info");
                    continue;
                }

                currentStep = st;
                state.activeStep = st;
                setStep(st, "active", "正在注册 "
                    + (st === "wg" ? "WireGuard" : "MASQUE") + " 凭证…");
                paintProgress(endPct - 25, "正在执行第 " + stepNo + " / 2 步：" + STEP_LABEL[st], (stepNo - 1) + " / 2 步");
                renderData();

                try {
                    var regBody = await registerStage(st);
                    var regMs = Number(regBody && regBody.elapsed) || 0;
                    setStep(st, "done", "已就绪 · 耗时 " + (regMs / 1000).toFixed(1) + " 秒");
                    regResults.push({ stage: st, ok: true, message: "" });
                    // 每完成一段就刷新一次，面板与日志同步反映真实进度
                    await loadStatus(true);
                    renderData();
                } catch (stepErr) {
                    // 会话已失效没有继续的意义：交给外层 catch 统一收尾（那里会跳回登录页）
                    if (state.redirected) throw stepErr;
                    var stepMsg = stepErr && stepErr.message ? stepErr.message : String(stepErr);
                    setStep(st, "error", "注册失败，详见运行日志");
                    regResults.push({ stage: st, ok: false, message: stepMsg });
                    log("阶段 " + st + "（" + (st === "wg" ? "WireGuard" : "MASQUE")
                        + "）未能完成：" + stepMsg + "；继续执行后续阶段", "err");
                }

                // 失败也推进到本阶段锚点，保证后续阶段进度不倒退
                paintProgress(endPct, undefined, stepNo + " / 2 步");
                renderData();
            }

            var failed = [];
            var succeeded = [];
            for (var r = 0; r < regResults.length; r++) {
                if (regResults[r].ok) succeeded.push(regResults[r].stage);
                else failed.push(regResults[r]);
            }
            var elapsedMs = Date.now() - startedAt;

            if (!failed.length) {
                /* 全部成功 */
                state.running = false;
                state.activeStep = null;
                saveLastInit(elapsedMs);
                finishWorkflowModal(true, { ms: elapsedMs });
                log("初始化流程完成：耗时 " + (elapsedMs / 1000).toFixed(1) + " 秒，凭证与订阅链接已刷新", "ok");
            } else {
                /* 部分或全部阶段失败：不写 warp.lastInit，如实展示已成功/失败的阶段 */
                state.running = false;
                state.activeStep = null;

                var failText = "";
                for (var f = 0; f < failed.length; f++) {
                    failText += (f ? "；" : "") + (failed[f].stage === "wg" ? "WireGuard" : "MASQUE")
                        + "：" + failed[f].message;
                }
                var okLabels = "";
                for (var k = 0; k < succeeded.length; k++) {
                    okLabels += (k ? "、" : "") + (succeeded[k] === "wg" ? "WireGuard" : "MASQUE");
                }

                paintProgress(100, "流程已结束，存在未完成的阶段", "2 / 2 步");
                log("初始化流程结束：成功 " + succeeded.length + " / " + regResults.length + " 阶段"
                    + (okLabels ? "（" + okLabels + "）" : "") + "，失败 " + failed.length + " 阶段，耗时 "
                    + (elapsedMs / 1000).toFixed(1) + " 秒", "err");
                finishWorkflowModal(false, {
                    message: failText,
                    partial: succeeded.length > 0,
                    okCount: succeeded.length,
                    total: regResults.length,
                    allFailed: succeeded.length === 0,
                    ms: elapsedMs
                });
            }

            // 收尾刷新单独兜底：它失败也不能把流程弹窗的结论改写成另一种状态
            try {
                await refreshAll(true);
                renderQr(true);
            } catch (e3) {
                log("刷新面板数据失败：" + (e3 && e3.message ? e3.message : e3), "err");
            }
            renderData();
        } catch (e) {
            var failMsg = e && e.message ? e.message : String(e);
            state.running = false;
            state.activeStep = null;
            setStep(currentStep, "error", "执行失败，请查看运行日志");
            el.wfSummaryTitle.textContent = "流程已中断，未完成";
            paintWfBadge("danger", "已中断", false);
            log("初始化流程中断：" + failMsg, "err");
            finishWorkflowModal(false, failMsg);
            try {
                await refreshAll(true);
                renderQr(true);
            } catch (e2) {
                log("刷新状态失败：" + (e2 && e2.message ? e2.message : e2), "err");
            }
            renderData();
        }
    }

    /**
     * 初始化入口：两类凭证齐全时按「重新初始化」二次确认；否则只补缺失阶段。
     * 状态未知时先补取一次状态，仍拿不到就提示并中止。
     */
    async function onInit() {
        if (state.running) return;

        if (!state.status) {
            try {
                await loadStatus(true);
            } catch (e) {
                /* 网络异常同样按状态未知处理，由下面统一提示 */
            }
            renderData();
        }
        if (!state.status) {
            log("无法读取当前状态，请稍后重试", "err");
            toast("无法读取当前状态，请稍后重试", "err");
            return;
        }

        var s = state.status;
        var stages = [];
        var ok = false;

        if (s.wg && s.masque) {
            ok = await openConfirm({
                kicker: "Critical Operation",
                icon: "i-refresh",
                iconClass: "is-accent",
                title: "重新初始化全部凭证？",
                desc: "覆盖当前的 WireGuard 与 MASQUE 凭证。",
                impactTitle: "影响范围",
                impact: [
                    { text: "WireGuard 与 MASQUE 凭证将被覆盖", icon: "i-key", tone: "is-danger" },
                    { text: "已导入的客户端需要重新拉取订阅", icon: "i-refresh", tone: "is-accent" },
                    { text: "流程约需 10–40 秒，取决于注册服务响应速度", icon: "i-clock", tone: "" }
                ],
                confirmText: "开始重新初始化",
                confirmClass: "btn-primary",
                cancelText: "取消"
            });
            if (!ok) return;
            stages = ["wg", "masque"];
        } else {
            if (!s.wg) stages.push("wg");
            if (!s.masque) stages.push("masque");

            ok = await openConfirm({
                kicker: "Initialization",
                icon: "i-zap",
                iconClass: "is-accent",
                title: "开始初始化注册？",
                desc: "将依次注册 WireGuard 与 MASQUE 凭证，注册请求会自动选择可用的注册服务。",
                impactTitle: "流程说明",
                impact: [
                    { text: "注册请求会自动切换可用通道，失败时自动重试", icon: "i-nodes", tone: "is-accent" },
                    { text: "注册 " + stages.length + " 个凭证，完成后生成订阅链接", icon: "i-shield", tone: "is-accent" },
                    { text: "通常需要 10–40 秒，页面会分步显示进度", icon: "i-clock", tone: "" }
                ],
                confirmText: "开始初始化",
                confirmClass: "btn-primary",
                cancelText: "取消"
            });
            if (!ok) return;
        }

        await autoInit(stages);
    }

    /* ------------------------------ 订阅操作 ------------------------------ */

    async function copySub() {
        if (!allReady() || !state.subUrl) {
            toast("订阅链接尚未就绪，请先完成初始化", "info");
            return;
        }
        var ok = await copyText(state.subUrl);
        if (ok) {
            log("订阅链接已复制到剪贴板", "ok");
            toast("订阅链接已复制", "ok");
            flashCopied(el.btnCopySub);
        } else {
            log("订阅链接复制失败，请手动选中输入框内容复制", "err");
            toast("复制失败，请手动选中链接复制", "err");
        }
    }

    function importClash() {
        if (!allReady() || !state.subUrl) {
            toast("订阅链接尚未就绪，请先完成初始化", "info");
            return;
        }
        // 走 clash:// 协议直接唤起客户端导入，不新开标签页
        window.location.href = "clash://install-config?url=" + encodeURIComponent(state.subUrl);
        log("正在唤起 Clash 客户端导入订阅", "info");
    }

    function importShadowrocket() {
        if (!allReady() || !state.subUrl) {
            toast("订阅链接尚未就绪，请先完成初始化", "info");
            return;
        }
        // 走 shadowrocket://add/sub:// 唤起小火箭添加订阅（同一订阅地址，服务端按 UA 返回小火箭格式）
        window.location.href = "shadowrocket://add/sub://" + window.btoa(state.subUrl);
        log("正在唤起小火箭（Shadowrocket）导入订阅", "info");
    }

    async function resetSub() {
        if (state.running) {
            toast("初始化流程运行中，请稍候再重置订阅", "info");
            return;
        }
        if (!allReady() || !state.subUrl) {
            toast("订阅链接尚未就绪，请先完成初始化", "info");
            return;
        }

        var ok = await openConfirm({
            kicker: "Critical Operation",
            icon: "i-alert-triangle",
            iconClass: "is-danger",
            title: "重置订阅链接？",
            desc: "当前订阅链接会立即失效，已导入的客户端将无法继续拉取配置。",
            impactTitle: "影响范围",
            impact: [
                { text: "旧链接立即失效，无法再拉取配置", icon: "i-alert-triangle", tone: "is-danger" },
                { text: "已导入的客户端需要重新添加新链接", icon: "i-refresh", tone: "is-danger" },
                { text: "新链接会立即生成，可重新复制或扫码", icon: "i-check-circle", tone: "is-accent" }
            ],
            confirmText: "确认重置",
            confirmClass: "btn-danger-solid",
            cancelText: "取消"
        });
        if (!ok) return;

        el.btnResetSub.disabled = true;
        var span = el.btnResetSub.querySelector("span");
        if (span) span.textContent = "正在重置…";
        log("正在重置订阅链接…", "info");

        try {
            var r = await api("/api/subtoken/reset", { method: "POST" });
            if (!r.ok) {
                log("重置订阅链接失败：" + errOf(r), "err");
                toast("重置订阅链接失败：" + errOf(r), "err");
                return;
            }
            state.subUrl = (r.body && r.body.subUrl) || "";
            renderData();
            renderQr(true);
            log("订阅链接已重置，旧链接已失效，新链接已生成", "ok");
            toast("订阅链接已重置，旧链接已失效", "ok");
            await loadStatus(true);
            renderData();
            renderQr(true);
        } catch (e) {
            log("重置订阅链接失败：" + (e && e.message ? e.message : e), "err");
            toast("重置订阅链接失败，请稍后重试", "err");
        } finally {
            if (span) span.textContent = "重置链接";
            el.btnResetSub.disabled = state.running || !state.subUrl;
        }
    }

    async function logout() {
        if (state.running) {
            toast("初始化流程运行中，请等待完成后再退出", "info");
            return;
        }

        var ok = await openConfirm({
            kicker: "Session",
            icon: "i-logout",
            iconClass: "is-neutral",
            title: "退出当前登录？",
            desc: "退出后需要重新输入管理员密码才能进入控制台。",
            impact: [],
            confirmText: "退出登录",
            confirmClass: "btn-dark",
            cancelText: "取消"
        });
        if (!ok) return;

        state.redirected = true; // 主动退出：不再触发会话失效的二次跳转
        try {
            await api("/api/logout", { method: "POST" });
        } catch (e) {
            /* 退出失败也照样跳转，Cookie 由服务端下发清除 */
        }
        location.replace("/");
    }

    /* ------------------------------ 凭证操作 ------------------------------ */

    /**
     * 复制某段凭证的公钥或私钥。密钥值只进剪贴板，日志只记动作与结果。
     * @param {"wg"|"masque"} stage 阶段名
     * @param {"pub"|"priv"} which 复制公钥还是私钥
     * @param {HTMLElement} [btn] 触发按钮（用于「已复制」反馈）
     */
    async function copyKey(stage, which, btn) {
        var item = state.keys ? state.keys[stage] : null;
        var label = (stage === "wg" ? "WireGuard" : "MASQUE") + (which === "pub" ? " 公钥" : " 私钥");
        var value = item ? (which === "pub" ? item.publicKey : item.privateKey) : "";
        if (!value) {
            log("尚未读取到 " + label + "，请先刷新状态", "err");
            toast("尚未读取到 " + label, "err");
            return;
        }
        var ok = await copyText(value);
        if (ok) {
            log(label + "已复制到剪贴板", "ok");
            toast(label + "已复制", "ok");
            flashCopied(btn);
        } else {
            log(label + "复制失败，请手动选中文本复制", "err");
            toast("复制失败，请手动选中文本复制", "err");
        }
    }

    /**
     * 切换某段私钥的明文 / 掩码显示。
     * 私钥未加载时：先弹确认，再调用 /api/keys?confirm=1 按需导出（服务端留审计）。
     * @param {"wg"|"masque"} stage 阶段名
     */
    async function toggleReveal(stage) {
        var label = stage === "wg" ? "WireGuard" : "MASQUE";
        var item = state.keys ? state.keys[stage] : null;

        if (!item || !item.privateKey) {
            var ok = await openConfirm({
                kicker: "Export",
                icon: "i-key",
                title: "导出 " + label + " 私钥",
                desc: "私钥等同于设备凭据，泄露后他人可直接使用你的 WARP 额度。",
                impactTitle: "本次操作会",
                impact: [
                    { text: "从服务端读取明文私钥到浏览器内存", icon: "i-key", tone: "warn" },
                    { text: "在服务端写入一条导出审计记录", icon: "i-clock", tone: "info" }
                ],
                confirmText: "确认导出",
                confirmClass: "btn-danger"
            });
            if (!ok) return;

            var loaded = await loadKeys();
            if (!loaded) return;

            item = state.keys ? state.keys[stage] : null;
            if (!item || !item.privateKey) {
                log(label + " 私钥不可用（可能尚未注册）", "warn");
                renderCred(stage);
                return;
            }
            state.reveal[stage] = true;
            renderCred(stage);
            log(label + " 私钥已显示", "info");
            return;
        }

        state.reveal[stage] = !state.reveal[stage];
        renderCred(stage);
        log(label + " 私钥已" + (state.reveal[stage] ? "显示" : "隐藏"), "info");
    }

    /* ------------------------------ 刷新 ------------------------------ */

    async function refreshStatus() {
        if (el.btnRefresh.disabled) return;
        if (state.running) {
            toast("初始化流程运行中，完成后会自动同步状态", "info");
            return;
        }

        var icon = el.btnRefresh.querySelector("svg");
        el.btnRefresh.disabled = true;
        if (icon) icon.classList.add("spin");

        try {
            await refreshAll(false);
            renderQr(true);
            var count = credCount();
            if (allReady()) {
                log("实例状态已刷新：凭证 " + count + " / 2 就绪，订阅链接有效", "ok");
            } else {
                log("实例状态已刷新：凭证 " + count + " / 2，尚未初始化完成", "info");
            }
            toast("状态已刷新", "ok");
        } catch (e) {
            log("刷新失败：" + (e && e.message ? e.message : e), "err");
            toast("刷新失败，请稍后重试", "err");
        } finally {
            if (icon) icon.classList.remove("spin");
            el.btnRefresh.disabled = false;
        }
    }

    /* ------------------------------ 事件绑定 ------------------------------ */

    /** 把异步处理函数包成永不向外抛错的点击回调。 */
    function runSafely(fn) {
        return function () {
            try {
                var out = fn();
                if (out && typeof out.then === "function") {
                    out.catch(function (e) {
                        log("操作异常：" + (e && e.message ? e.message : e), "err");
                    });
                }
            } catch (e) {
                log("操作异常：" + (e && e.message ? e.message : e), "err");
            }
        };
    }

    function bind() {
        bindModal();
        bindWorkflowModal();

        el.btnInit.addEventListener("click", runSafely(onInit));
        el.btnResetSub.addEventListener("click", runSafely(resetSub));
        el.btnLogout.addEventListener("click", runSafely(logout));
        el.btnRefresh.addEventListener("click", runSafely(refreshStatus));
        el.btnCopySub.addEventListener("click", runSafely(copySub));
        el.btnImportClash.addEventListener("click", runSafely(importClash));
        el.btnImportShadowrocket.addEventListener("click", runSafely(importShadowrocket));
        el.btnCopyLogs.addEventListener("click", runSafely(copyLogs));
        el.btnClearLogs.addEventListener("click", runSafely(clearLogs));

        var actions = document.querySelectorAll("[data-action]");
        for (var i = 0; i < actions.length; i++) {
            (function (btn) {
                var action = btn.getAttribute("data-action");
                var stage = btn.getAttribute("data-cred");
                btn.addEventListener("click", function () {
                    if (action === "copy-pub") copyKey(stage, "pub", btn);
                    else if (action === "copy-priv") copyKey(stage, "priv", btn);
                    else if (action === "toggle-priv") toggleReveal(stage);
                });
            })(actions[i]);
        }
    }

    /* ------------------------------ 启动 ------------------------------ */

    async function loadInitial() {
        try {
            var loaded = await Promise.all([loadStatus(false), loadStats()]);
            var body = loaded[0];
            if (body && body.wg && body.masque) {
                log("已检测到完整凭证，可直接拉取订阅", "ok");
            } else if (body && (body.wg || body.masque)) {
                log("凭证不完整，点击「初始化注册」补齐缺失阶段", "info");
            } else if (body) {
                log("凭证尚未注册，点击「初始化注册」开始初始化", "info");
            }
            await loadSubToken();
            renderQr(true);
            renderData();
        } catch (e) {
            log("加载面板数据失败：" + (e && e.message ? e.message : e), "err");
            renderData();
        }
    }

    /* ------------------------------ 在线优选 / 落地节点池 ------------------------------ */

    var PROBE_TIMEOUT_MS = 2000;   // 单个端点探测超时
    var PROBE_CONCURRENCY = 10;    // 并发探测数
    var SLOW_MS = 400;             // 超过该延迟标为"偏慢"

    var pref = { results: [], saved: [], testing: false };

    function byId(id) {
        return document.getElementById(id);
    }

    function esc(text) {
        return String(text === null || text === undefined ? "" : text).replace(/[&<>"']/g, function (ch) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
        });
    }

    function fmtAge(ms) {
        if (ms === null || ms === undefined) return "—";
        var seconds = Math.round(ms / 1000);
        if (seconds < 60) return seconds + " 秒前";
        if (seconds < 3600) return Math.round(seconds / 60) + " 分钟前";
        return Math.round(seconds / 3600) + " 小时前";
    }

    /** 面板内联状态行：空文本则隐藏，避免"失败无提示"。 */
    function setStatus(id, message, kind) {
        var node = byId(id);
        if (!node) return;
        if (!message) {
            node.hidden = true;
            node.textContent = "";
            return;
        }
        node.hidden = false;
        node.textContent = message;
        node.className = "pref-status" + (kind ? " is-" + kind : "");
    }

    /**
     * 探测单个端点的 TCP 443 握手延迟。
     *
     * 用 IP 直连必然因证书不匹配而失败，但"失败本身"说明 TCP + TLS 握手已经完成，
     * 因此耗时可以当作可达性与延迟的度量；只有超时才判为不可达。
     * 局限：测的是 TCP 443，AmneziaWG 走 UDP，浏览器无法直接测。
     */
    function probeEndpoint(ip) {
        return new Promise(function (resolve) {
            var started = performance.now();
            var controller = typeof AbortController === "function" ? new AbortController() : null;
            var settled = false;
            var timer = setTimeout(function () {
                if (settled) return;
                settled = true;
                if (controller) { try { controller.abort(); } catch (e) { /* 忽略 */ } }
                resolve({ ip: ip, ms: null, ok: false });
            }, PROBE_TIMEOUT_MS);

            var init = { mode: "no-cors", cache: "no-store" };
            if (controller) init.signal = controller.signal;

            fetch("https://" + ip + ":443/", init).then(finish, finish);

            function finish() {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve({ ip: ip, ms: Math.round(performance.now() - started), ok: true });
            }
        });
    }

    function renderPrefList() {
        var list = byId("pref-list");
        if (!list) return;
        var savedMap = {};
        pref.saved.forEach(function (ip) { savedMap[ip] = true; });

        var maxMs = 1;
        pref.results.forEach(function (r) { if (r.ok && r.ms > maxMs) maxMs = r.ms; });

        list.innerHTML = pref.results.map(function (r, index) {
            var cls = "pref-row";
            if (!r.ok) cls += " is-bad";
            else if (r.ms > SLOW_MS) cls += " is-slow";
            if (savedMap[r.ip]) cls += " is-saved";
            var pct = r.ok ? Math.max(4, Math.round(r.ms / maxMs * 100)) : 0;
            return '<div class="' + cls + '" role="listitem">' +
                '<span class="pref-rank">' + (index + 1) + "</span>" +
                '<code class="pref-ip">' + esc(r.ip) + "</code>" +
                '<span class="pref-bar"><span style="width:' + pct + '%"></span></span>' +
                '<span class="pref-ms">' + (r.ok ? r.ms + " ms" : "超时") + "</span>" +
                "</div>";
        }).join("");
    }

    function setPrefBadge(text, kind) {
        var badge = byId("pref-badge");
        var label = byId("pref-badge-text");
        if (label) label.textContent = text;
        if (badge) badge.className = "chip " + (kind || "is-muted");
    }

    async function loadPreferred() {
        try {
            var r = await api("/api/preferred");
            pref.saved = (r.ok && r.body && Array.isArray(r.body.ips)) ? r.body.ips : [];
            if (!r.ok) {
                setStatus("pref-status", "读取已保存的优选失败（HTTP " + r.status + "）。", "err");
            }
        } catch (e) {
            pref.saved = [];
            setStatus("pref-status", "读取已保存的优选失败：" + (e && e.message ? e.message : e), "err");
        }
        var savedEl = byId("pref-saved");
        if (pref.saved.length) {
            setPrefBadge("已启用 " + pref.saved.length + " 个", "is-ok");
            if (savedEl) savedEl.textContent = "已保存 " + pref.saved.length + " 个优选端点：" + pref.saved.join("、");
        } else {
            setPrefBadge("未启用", "is-muted");
            if (savedEl) savedEl.textContent = "当前未保存优选，订阅使用内置端点池。";
        }
        renderPrefList();
    }

    async function runPreferredTest() {
        if (pref.testing) return;
        pref.testing = true;

        var btn = byId("btn-pref-test");
        var text = byId("btn-pref-test-text");
        var progress = byId("pref-progress");
        var fill = byId("pref-progress-fill");
        var ptext = byId("pref-progress-text");
        var saveBtn = byId("btn-pref-save");
        if (btn) btn.disabled = true;
        if (text) text.textContent = "测速中…";
        if (saveBtn) saveBtn.disabled = true;
        if (progress) progress.hidden = false;
        if (fill) fill.style.width = "0%";
        if (ptext) ptext.textContent = "准备中…";
        setStatus("pref-status", "正在读取候选端点…", "");

        try {
            var r = await api("/api/endpoints");
            var candidates = (r.ok && r.body && Array.isArray(r.body.candidates)) ? r.body.candidates : null;
            if (!candidates) {
                var why = !r.ok ? ("接口返回 HTTP " + r.status) : "接口返回格式异常";
                setStatus("pref-status", "无法获取候选端点：" + why + "。若持续出现，请确认 Worker 已更新到最新版本。", "err");
                toast("获取候选端点失败", "err");
                log("获取候选端点失败：" + why, "err");
                return;
            }
            if (!candidates.length) {
                setStatus("pref-status", "当前端点配置没有可测速的候选。", "warn");
                log("没有可测速的候选端点", "warn");
                return;
            }

            pref.results = [];
            var total = candidates.length;
            var doneCount = 0;
            var queue = candidates.slice();
            setStatus("pref-status", "正在测速 " + total + " 个候选端点（并发 " + PROBE_CONCURRENCY + "，单项超时 " + (PROBE_TIMEOUT_MS / 1000) + " 秒）…", "");

            var worker = async function () {
                while (queue.length) {
                    var ip = queue.shift();
                    pref.results.push(await probeEndpoint(ip));
                    doneCount += 1;
                    if (fill) fill.style.width = Math.round(doneCount / total * 100) + "%";
                    if (ptext) ptext.textContent = doneCount + " / " + total;
                }
            };

            var workers = [];
            for (var i = 0; i < Math.min(PROBE_CONCURRENCY, total); i += 1) workers.push(worker());
            await Promise.all(workers);

            pref.results.sort(function (a, b) {
                if (a.ok !== b.ok) return a.ok ? -1 : 1;
                return (a.ms || 0) - (b.ms || 0);
            });
            renderPrefList();

            var reachable = pref.results.filter(function (x) { return x.ok; }).length;
            if (saveBtn) saveBtn.disabled = reachable === 0;
            if (reachable === 0) {
                setStatus("pref-status", "所有端点探测均超时。若你处于会拦截「直连 IP 的 HTTPS」的网络，这属于预期；可改用订阅里的「⚡ 自动选择」分组，由客户端自己测速选点。", "warn");
            } else {
                setStatus("pref-status", "测速完成：" + reachable + " / " + total + " 个端点可达，已按延迟排序。", "ok");
            }
            log("测速完成：" + reachable + " / " + total + " 个端点可达", reachable ? "ok" : "warn");
        } catch (e) {
            var message = e && e.message ? e.message : String(e);
            setStatus("pref-status", "测速失败：" + message, "err");
            toast("测速失败", "err");
            log("测速失败：" + message, "err");
        } finally {
            pref.testing = false;
            if (btn) btn.disabled = false;
            if (text) text.textContent = "重新测速";
        }
    }

    async function savePreferred() {
        var input = byId("pref-top-n");
        var n = Math.max(1, Math.min(32, parseInt(input && input.value, 10) || 6));
        var ips = pref.results.filter(function (r) { return r.ok; }).slice(0, n).map(function (r) { return r.ip; });
        if (!ips.length) {
            log("没有可保存的可达端点，请先测速", "warn");
            return;
        }
        var r = await api("/api/preferred", { method: "POST", body: { ips: ips } });
        if (r.ok) {
            log("已保存 " + ips.length + " 个优选端点，订阅将优先使用", "ok");
            await loadPreferred();
        } else {
            log("保存优选失败：" + ((r.body && r.body.error) || r.status), "err");
        }
    }

    async function clearPreferred() {
        var r = await api("/api/preferred", { method: "DELETE" });
        if (r.ok) {
            log("已清除优选，订阅回到内置端点池", "info");
            await loadPreferred();
        } else {
            log("清除优选失败", "err");
        }
    }

    async function loadVpnGate() {
        try {
            var r = await api("/api/vpngate");
            if (!r.ok || !r.body) {
                setStatus("vg-status", "读取落地池状态失败（HTTP " + r.status + "）。若持续出现，请确认 Worker 已更新到最新版本。", "err");
                return;
            }
            var count = byId("vg-count");
            var age = byId("vg-age");
            var ttl = byId("vg-ttl");
            if (count) count.textContent = r.body.count + " 个";
            if (age) age.textContent = r.body.cached ? fmtAge(r.body.age) : "尚未拉取";
            if (ttl) ttl.textContent = Math.round(r.body.ttl / 60) + " 分钟";
            setStatus("vg-status", "", "");
        } catch (e) {
            setStatus("vg-status", "读取落地池状态失败：" + (e && e.message ? e.message : e), "err");
        }
    }

    async function refreshVpnGate() {
        var btn = byId("btn-vg-refresh");
        var text = byId("btn-vg-refresh-text");
        if (btn) btn.disabled = true;
        if (text) text.textContent = "拉取中…";
        try {
            var r = await api("/api/vpngate", { method: "POST" });
            if (r.ok && r.body) {
                log("落地节点池已刷新：" + r.body.count + " 个节点", r.body.count ? "ok" : "warn");
            } else {
                log("刷新落地节点池失败", "err");
            }
        } catch (e) {
            log("刷新落地节点池失败：" + (e && e.message ? e.message : e), "err");
        } finally {
            if (btn) btn.disabled = false;
            if (text) text.textContent = "立即刷新";
            await loadVpnGate();
        }
    }

    /** 优选与落地池面板的事件绑定与首屏加载（页面不含这些元素时静默跳过）。 */
    function initExtras() {
        if (!byId("panel-preferred")) return;
        var testBtn = byId("btn-pref-test");
        if (testBtn) testBtn.addEventListener("click", runPreferredTest);
        var saveBtn = byId("btn-pref-save");
        if (saveBtn) saveBtn.addEventListener("click", savePreferred);
        var clearBtn = byId("btn-pref-clear");
        if (clearBtn) clearBtn.addEventListener("click", clearPreferred);
        var vgBtn = byId("btn-vg-refresh");
        if (vgBtn) vgBtn.addEventListener("click", refreshVpnGate);
        loadPreferred();
        loadVpnGate();
    }

    function boot() {
        initTheme();
        bind();
        initExtras();
        // 版本标记：面板日志里出现这一行，说明新版前端脚本已加载（排查「点了没反应」时先看这里）
        log("订阅控制台已加载 · build 2026-12-19（在线优选 / v2ray / 落地池）", "info");
        renderData();
        loadInitial();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
