import type { Metadata } from "next";
import { getAbsoluteUrl } from "@/lib/site-url";
import { headers } from "next/headers";
import { requestOrigin } from "@/lib/api-guide";
import { getSiteInfo, isSupportedLocale } from "@/lib/site-config";
import { notFound } from "next/navigation";
import { ApiGuide } from "./api-guide";
import { SitePage } from "@/components/site-page";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const url = await getAbsoluteUrl(`/${locale}/api`);
  const en = locale === "en";
  const site = await getSiteInfo(locale);
  const title = en
    ? "Document search, content API and MCP access guide"
    : "文档搜索、正文读取 API 与 MCP 接入指南";
  const description = en
    ? `Connect to the MCP service of ${site.title}: document catalog, site search, content reading and text exports.`
    : "连接本站 MCP 服务，查看文档目录、站内搜索、正文读取和文本导出接口。";
  return {
    title, description, alternates: url ? { canonical: url } : undefined,
    openGraph: { title, description, url },
    twitter: { card: "summary", title, description },
  };
}

export default async function ApiPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!(await isSupportedLocale(locale))) notFound();
  return (
    <SitePage locale={locale}>
      <ApiGuide
        initialOrigin={requestOrigin(await headers())}
        needsToken={Boolean(process.env.MCP_AUTH_TOKEN)}
      />
    </SitePage>
  );
}
