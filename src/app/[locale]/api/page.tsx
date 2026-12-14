import type { Metadata } from "next";
import { headers } from "next/headers";
import { requestOrigin } from "@/lib/api-guide";
import { ApiGuide } from "./api-guide";

export const metadata: Metadata = {
  title: "API 与 MCP",
  description: "连接本站 MCP 服务，查看文档目录、站内搜索、正文读取和文本导出接口。",
};

export default async function ApiPage() {
  return (
    <ApiGuide
      initialOrigin={requestOrigin(await headers())}
      needsToken={Boolean(process.env.MCP_AUTH_TOKEN)}
    />
  );
}
