import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/**
 * 图片白名单：文档正文里的外链图片会被 CSP 拦下，新增图床时在这里追加域名，
 * 或用 IMG_SRC_ALLOWLIST 环境变量（逗号分隔，构建期生效）扩展。
 */
const DEFAULT_IMG_SOURCES = ["https://images.cnblogs.com", "http://1.12.70.39:36006"];

function getExtraImgSources() {
  return (process.env.IMG_SRC_ALLOWLIST ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Content-Security-Policy。
 *
 * 说明：
 * - script-src 必须带 'unsafe-inline'：Next 的 hydration 引导脚本和 config/custom-head.html
 *   里的 GA/Clarity 统计代码都是内联的。真正的 XSS 防线在 lib/rehype-sanitize-html.ts，
 *   CSP 在这里负责第二层——限制脚本外连和数据外带（connect-src / img-src 都是白名单）。
 * - frame-src 保留 https:，文档里嵌了 B 站播放器。
 * - 不加 upgrade-insecure-requests：会打断文档里少数 http 外链图片。
 */
function buildContentSecurityPolicy() {
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    "https://www.googletagmanager.com",
    "https://www.clarity.ms",
  ];

  const connectSrc = [
    "'self'",
    "https://www.google-analytics.com",
    "https://*.google-analytics.com",
    "https://*.analytics.google.com",
    "https://www.googletagmanager.com",
    "https://*.clarity.ms",
    ...(isDev ? ["ws:", "wss:"] : []),
  ];

  const imgSrc = [
    "'self'",
    "data:",
    "blob:",
    ...DEFAULT_IMG_SOURCES,
    ...getExtraImgSources(),
  ];

  return [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSrc.join(" ")}`,
    "media-src 'self' blob: https:",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(" ")}`,
    "frame-src 'self' https:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function buildSecurityHeaders() {
  return [
    { key: "Content-Security-Policy", value: buildContentSecurityPolicy() },
    // 已被 frame-ancestors 覆盖，保留给不认 CSP 的老浏览器
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
    // HSTS 只在生产下发：本地 http 调试不受影响；不带 includeSubDomains，避免误伤未上 https 的子域
    ...(isDev
      ? []
      : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
  ];
}

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  output: "standalone",
  // 旧版开发资源曾被标记为一年内不可变。换用带版本的 URL，避免普通刷新复用旧脚本。
  ...(isDev && !process.env.NEXT_DEPLOYMENT_ID ? { deploymentId: "dev-v2" } : {}),
  poweredByHeader: false,
  // DuckDB 是带原生绑定的模块，不能交给 webpack 打包：
  // 其绑定加载代码会动态 require 各平台的可选包，打包阶段会解析失败。
  serverExternalPackages: ["@duckdb/node-api", "@duckdb/node-bindings"],
  // 统计与搜索库均为运行时文件，不能把本机数据库及 WAL 打进 standalone。
  outputFileTracingExcludes: {
    "/*": ["./docs/.stats/**/*"],
  },
  // standalone 输出需要带上原生绑定（docker 构建另有显式 COPY 兜底）
  outputFileTracingIncludes: {
    "/*": ["./config/**/*"],
    "/api/indexnow": ["./node_modules/@duckdb/**/*"],
    "/api/stats": ["./node_modules/@duckdb/**/*"],
    "/api/search": ["./node_modules/@duckdb/**/*"],
    "/mcp": ["./node_modules/@duckdb/**/*"],
    "/[locale]/[moduleId]": ["./node_modules/@duckdb/**/*"],
    "/[locale]/[moduleId]/[...slug]": ["./node_modules/@duckdb/**/*"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: buildSecurityHeaders(),
      },
      // 仅允许本站嵌入随应用发布的 NSH 演示页。运行时动态写入 import map 并加载 Blob 模块。
      {
        source: "/nsh__maomiui/:demo([A-Za-z][A-Za-z0-9]*).html",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline' blob:",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' blob: data:",
              "object-src 'none'",
              "base-uri 'none'",
              "frame-ancestors 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
  async redirects() {
    return [
      ...Object.entries({
        "08-baseline": "appendix/04-benchmarks",
        "09-ocr-eval": "04-ocr",
        "11-translation-eval": "06-translation",
        "12-reproduce": "appendix/04-benchmarks",
        "13-deploy": "appendix/05-deploy",
        "14-extend": "03-runtime",
      }).flatMap(([from, to]) => [
        ...["", ".md"].map((suffix) => ({
          source: `/zh/maomi_runtime/${from}${suffix}`,
          destination: `/zh/maomi_runtime/${to}`,
          permanent: true,
        })),
        ...["/docs", "/api/docs"].map((prefix) => ({
          source: `${prefix}/maomi_runtime/${from}.md`,
          destination: `${prefix}/maomi_runtime/${to}.md`,
          permanent: true,
        })),
      ]),
      ...["/zh/api/README", "/zh/api/README.md"].map((source) => ({
        source,
        destination: "/zh/api",
        permanent: true,
      })),
      ...["/zh", "/docs", "/api/docs"].map((prefix) => ({
        source: `${prefix}/maomi_llm/:project(maomi_tomarkdown|maomi_runtime)/:path*`,
        destination: `${prefix}/:project/:path*`,
        permanent: true,
      })),
      ...["/zh/maomi_llm", "/zh/maomi_llm/README", "/zh/maomi_llm/README.md"].map((source) => ({
        source,
        destination: "/zh#maomi-llm",
        permanent: true,
      })),
    ];
  },
  async rewrites() {
    return [
      {
        source: "/:key([a-zA-Z0-9-]{8,128}).txt",
        destination: "/api/indexnow/:key",
      },
      {
        source: "/docs/:path*",
        destination: "/api/docs/:path*",
      },
    ];
  },
};

export default nextConfig;
