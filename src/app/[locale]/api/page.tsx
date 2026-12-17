import type { Metadata } from "next";
import { getAbsoluteUrl } from "@/lib/site-url";
import { headers } from "next/headers";
import { requestOrigin } from "@/lib/api-guide";
import { ApiGuide } from "./api-guide";

export async function generateMetadata(): Promise<Metadata> {
  const url = await getAbsoluteUrl("/zh/api");
  const title = "文档搜索、正文读取 API 与 MCP 接入指南";
  const description = "连接本站 MCP 服务，查看文档目录、站内搜索、正文读取和文本导出接口。";
  return {
    title, description, alternates: url ? { canonical: url } : undefined,
    openGraph: { title, description, url },
    twitter: { card: "summary", title, description },
  };
}

export default async function ApiPage() {
  return (
    <ApiGuide
      initialOrigin={requestOrigin(await headers())}
      needsToken={Boolean(process.env.MCP_AUTH_TOKEN)}
    />
  );
}
