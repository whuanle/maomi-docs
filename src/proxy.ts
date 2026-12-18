import { NextResponse, type NextRequest } from "next/server";

/**
 * 从 URL 首段识别语言，放进请求头供根布局设置 <html lang> 与 WebSite schema。
 * 只标注语言，不做重定向；语言的合法性仍由各页面按站点配置校验。
 * （Next 16 起 middleware.ts 更名为 proxy.ts。）
 */
export default function proxy(request: NextRequest) {
  const segment = request.nextUrl.pathname.split("/")[1] ?? "";
  const locale = segment === "en" ? "en" : "zh";
  const headers = new Headers(request.headers);
  headers.set("x-doc-locale", locale);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // 页面路由才需要语言标注；API、原文、静态资源与输出文件跳过。注意源表达式不允许捕获组。
  matcher: ["/((?!api/|docs/|mcp|healthz|_next/|favicon\\.ico|robots\\.txt|sitemap\\.xml|llms(?:-full)?\\.txt)(?:.*))"],
};
