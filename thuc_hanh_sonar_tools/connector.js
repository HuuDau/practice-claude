// Connector SonarQube: lớp DUY NHẤT được gọi mạng. Mọi chính sách an toàn nằm ở đây, trước fetch:
//   - chỉ HTTPS tới host trong allowlist (chặn SSRF / đổi SONAR_URL sang host lạ)
//   - chỉ endpoint ĐỌC trong allowlist, chỉ tham số đã khai báo (không có đường ghi lên SonarQube)
//   - token chỉ đi trong header, không bao giờ vào log, lỗi hay context của model
//   - timeout + giới hạn kích thước phản hồi
//   - mọi quyết định (allow / deny) ghi audit
// Xem THREAT_MODEL.md.

export const LANG_INPUTS = ["html", "js", "jsx", "ts", "tsx", "java", "css", "scss"];
// Sonar gộp: jsx vào JavaScript, tsx vào TypeScript, scss/less vào CSS; HTML là ngôn ngữ "web".
export const LANG_MAP = { html: "web", js: "js", jsx: "js", ts: "ts", tsx: "ts", java: "java", css: "css", scss: "css" };
export const toSonarLangs = (langs) => [...new Set(langs.map((l) => LANG_MAP[l]))];

export class DeniedError extends Error {
  constructor(msg) { super(msg); this.name = "DeniedError"; }
}
export class SonarHttpError extends Error {
  constructor(status, msg) { super(msg); this.name = "SonarHttpError"; this.status = status; }
}

// Endpoint được phép → tham số được phép. Không có POST nào: connector chỉ đọc.
export const ENDPOINTS = {
  "GET api/rules/search": ["languages", "q", "types", "severities", "p", "ps", "f", "facets", "organization", "s", "asc"],
  "GET api/rules/show": ["key", "organization"],
};

export const DEFAULTS = {
  baseUrl: process.env.SONAR_URL ?? "https://sonarcloud.io",
  organization: process.env.SONAR_ORG ?? "sonarsource",
  allowedHosts: ["sonarcloud.io", ...(process.env.SONAR_ALLOWED_HOSTS ?? "").split(",").filter(Boolean)],
  timeoutMs: 20000,
  maxBytes: 3_000_000,
};

export function createConnector(opts = {}) {
  const cfg = { ...DEFAULTS, ...opts };
  const token = opts.token ?? process.env.SONAR_TOKEN ?? null;
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  const audit = opts.audit ?? (() => {});
  const host = () => { try { return new URL(cfg.baseUrl).hostname; } catch { return String(cfg.baseUrl); } };

  function deny(reason, detail) {
    audit({ ts: new Date().toISOString(), layer: "connector", decision: "deny", reason, ...detail });
    throw new DeniedError(reason);
  }

  async function request(method, endpoint, params = {}) {
    const id = `${method} ${endpoint}`;
    if (!ENDPOINTS[id]) {
      deny(`Từ chối: ${id} không nằm trong allowlist của connector. Connector này chỉ ĐỌC rule (api/rules/search, api/rules/show); mọi thao tác ghi lên SonarQube (kích hoạt rule, sửa quality profile...) phải làm trên giao diện SonarQube bởi người có quyền.`, { endpoint: id });
    }
    const extra = Object.keys(params).filter((k) => !ENDPOINTS[id].includes(k));
    if (extra.length) deny(`Từ chối: tham số ${extra.join(", ")} không được khai báo cho ${id}.`, { endpoint: id, params: extra });

    let url;
    try { url = new URL(endpoint, cfg.baseUrl.endsWith("/") ? cfg.baseUrl : cfg.baseUrl + "/"); }
    catch { deny(`Từ chối: SONAR_URL "${cfg.baseUrl}" không phải URL hợp lệ.`, { endpoint: id }); }
    if (url.protocol !== "https:" || !cfg.allowedHosts.includes(url.hostname)) {
      deny(`Từ chối: host ${url.protocol}//${url.hostname} không nằm trong allowlist (${cfg.allowedHosts.join(", ")}). Thêm host vào SONAR_ALLOWED_HOSTS nếu đó là SonarQube của công ty.`, { endpoint: id, host: url.hostname });
    }
    const q = { ...(cfg.organization ? { organization: cfg.organization } : {}), ...params };
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));

    const t0 = Date.now();
    let res;
    try {
      res = await fetchImpl(url, {
        method,
        headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (e) {
      audit({ ts: new Date().toISOString(), layer: "connector", decision: "allow", endpoint: id, params, status: "network_error", ms: Date.now() - t0 });
      throw new SonarHttpError(0, `Không kết nối được ${host()} (${e.name === "TimeoutError" ? `quá ${cfg.timeoutMs} ms` : "lỗi mạng"}). Thử lại sau, hoặc kiểm tra mạng/proxy.`);
    }
    audit({ ts: new Date().toISOString(), layer: "connector", decision: "allow", endpoint: id, params, status: res.status, ms: Date.now() - t0 });

    const text = await res.text();
    if (text.length > cfg.maxBytes) throw new SonarHttpError(res.status, `Phản hồi quá lớn (${text.length} byte > ${cfg.maxBytes}). Thu hẹp bộ lọc hoặc giảm page_size.`);
    if (res.status === 401 || res.status === 403) {
      throw new SonarHttpError(res.status, `SonarQube từ chối (${res.status}): token thiếu, sai hoặc không đủ quyền đọc rule. Đặt SONAR_TOKEN (token User, quyền Browse) rồi chạy lại.`);
    }
    if (res.status === 404) throw new SonarHttpError(404, "not_found");
    if (res.status === 429) throw new SonarHttpError(429, "SonarQube giới hạn tần suất (429). Đợi khoảng 1 phút rồi gọi lại, đừng gọi lặp ngay.");
    if (res.status >= 400) {
      // Thông điệp lỗi của Sonar là dữ liệu ngoài: chỉ lấy trường msg, cắt ngắn.
      let msg = "";
      try { msg = (JSON.parse(text).errors ?? []).map((e) => e.msg).join("; ").slice(0, 300); } catch { /* không phải JSON */ }
      throw new SonarHttpError(res.status, `SonarQube trả ${res.status}${msg ? `: ${msg}` : ""}.`);
    }
    try { return JSON.parse(text); }
    catch { throw new SonarHttpError(res.status, "SonarQube trả về dữ liệu không phải JSON. Kiểm tra SONAR_URL có trỏ đúng server SonarQube không."); }
  }

  return { request, host, config: { baseUrl: cfg.baseUrl, organization: cfg.organization, allowedHosts: cfg.allowedHosts, hasToken: Boolean(token) } };
}
