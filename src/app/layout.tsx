import type { Metadata } from "next";
import { headers } from "next/headers";
import { CustomHeadElements } from "@/components/custom-head-elements";
import { StructuredData, buildWebSiteSchema } from "@/components/structured-data";
import { ThemeProvider } from "@/components/theme-provider";
import { getSiteInfo } from "@/lib/site-config";
import { getSiteUrl, isSiteUrlConfigured } from "@/lib/site-url";
import { htmlLang, normalizeLocale, ogLocale } from "@/lib/i18n";
import "katex/dist/katex.min.css";
import "./globals.css";
import "./theme-presets.css";
import "./theme-settings.css";

// proxy.ts 把 URL 首段语言放进请求头；根布局据此输出 <html lang> 与站点级 schema。
async function requestLocale() {
  return normalizeLocale((await headers()).get("x-doc-locale"));
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  const [site, siteUrl, configured] = await Promise.all([
    getSiteInfo(locale),
    getSiteUrl(),
    isSiteUrlConfigured(),
  ]);

  return {
    metadataBase: configured ? new URL(siteUrl) : undefined,
    title: {
      default: site.title,
      template: `%s | ${site.title}`,
    },
    description: site.description,
    keywords: site.siteConfig.keywords,
    authors: site.siteConfig.author ? [{ name: site.siteConfig.author }] : undefined,
    applicationName: site.title,
    openGraph: {
      type: "website",
      locale: ogLocale(locale),
      siteName: site.title,
      title: site.title,
      description: site.description,
    },
    twitter: {
      card: "summary_large_image",
      title: site.title,
      description: site.description,
    },
    robots: {
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await requestLocale();
  const [site, siteUrl, configured] = await Promise.all([
    getSiteInfo(locale),
    getSiteUrl(),
    isSiteUrlConfigured(),
  ]);

  const websiteSchema = configured
    ? buildWebSiteSchema({
        siteUrl,
        title: site.title,
        description: site.description,
        author: site.siteConfig.author,
        locale,
      })
    : null;

  return (
    <html lang={htmlLang(locale)} suppressHydrationWarning>
      <head>
        <CustomHeadElements html={site.siteConfig.customHeadHtml} />
        {websiteSchema && <StructuredData data={websiteSchema} />}
      </head>
      <body className="antialiased">
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
