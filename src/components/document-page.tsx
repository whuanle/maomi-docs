import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SitePage } from "./site-page";
import { notFound, permanentRedirect } from "next/navigation";
import { DocLayout } from "./doc-layout";
import { Sidebar } from "./sidebar";
import { ComponentHome } from "./component-home";
import { DocContent } from "./doc-content";
import { ServerArticleStats } from "./server-article-stats";
import { StructuredData, buildArticleSchema } from "./structured-data";
import { documentDirectory, getDocNavigation, loadDocPage, normalizeSlugForLookup } from "@/lib/docs";
import { getSiteInfo, isSupportedLocale } from "@/lib/site-config";
import { getSiteUrl } from "@/lib/site-url";
import { ogLocale, type Locale } from "@/lib/i18n";

interface Props {
  params: Promise<{ locale: string; moduleId: string; slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function lookup({ locale, moduleId, slug }: Awaited<Props["params"]>) {
  if (!(await isSupportedLocale(locale))) return null;
  return loadDocPage(locale, moduleId, slug ? normalizeSlugForLookup(slug) : undefined);
}

/** 另一语言下同 slug 的已发布页面地址；没有翻译时返回 null，不参与 hreflang。 */
async function counterpartUrl(doc: { moduleId: string; locale: string; sourcePath: string }, base: string) {
  const other: Locale = doc.locale === "zh" ? "en" : "zh";
  const slug = doc.sourcePath.split("/").slice(3).join("/");
  const page = await loadDocPage(other, doc.moduleId, slug);
  return page?.doc?.indexable ? base + page.doc.urlPath : null;
}

export async function documentMetadata({ params }: Props): Promise<Metadata> {
  const page = await lookup(await params);
  if (!page?.doc) return { robots: { index: false } };
  const { doc } = page;
  const [site, base] = await Promise.all([getSiteInfo(doc.locale), getSiteUrl()]);
  const url = base ? base + doc.urlPath : undefined;
  const title = doc.searchTitle;
  const description = doc.summary || page.moduleMeta.description;

  // hreflang：两语言互指 + x-default 指站点主语言 zh；未翻译的一侧不输出。
  const languages: Record<string, string> = {};
  if (base && doc.indexable) {
    const zhUrl = doc.locale === "zh" ? url : await counterpartUrl(doc, base);
    const enUrl = doc.locale === "en" ? url : await counterpartUrl(doc, base);
    if (zhUrl) languages["zh-CN"] = zhUrl;
    if (enUrl) languages["en"] = enUrl;
    if (zhUrl) languages["x-default"] = zhUrl;
  }

  return {
    title, description,
    ...(doc.indexable ? {} : { robots: { index: false, follow: true } }),
    alternates: url ? { canonical: url, languages, types: { "text/markdown": base + doc.markdownPath } } : undefined,
    openGraph: { type: "article", locale: ogLocale(doc.locale), siteName: site.title, title, description, url },
    twitter: { card: "summary_large_image", title, description },
  };
}

async function redirectTo(target: string, query: Props["searchParams"]): Promise<never> {
  const params = new URLSearchParams();
  for (const [key, values] of Object.entries(await query)) {
    if (values !== undefined) for (const v of [values].flat()) params.append(key, v);
  }
  permanentRedirect(target + (params.size ? "?" + params : ""));
}

export default async function DocumentPage({ params, searchParams }: Props) {
  const route = await params;
  const { locale, moduleId, slug } = route;
  const moduleRoot = `/${locale}/${moduleId}`;
  const requestPath = slug ? moduleRoot + "/" + slug.join("/") : moduleRoot;
  const [page, site, base] = await Promise.all([lookup(route), getSiteInfo(locale), getSiteUrl()]);
  if (!page) notFound();
  const { doc, sidebarTree, published } = page;
  if (!doc) {
    const alias = site.siteConfig.docAliases?.[requestPath.replace(/\.md$/i, "")];
    if (alias && published.includes(alias)) return redirectTo(alias, searchParams);
    notFound();
  }
  if (doc.urlPath !== requestPath) return redirectTo(doc.urlPath, searchParams);

  const url = base + doc.urlPath;
  const attribution = {
    author: site.siteConfig.author || site.title, url,
    license: site.siteConfig.documentLicense, copy: site.siteConfig.copyMarkdownAttribution,
  };
  const links = { siteUrl: base, moduleRoot, published, aliases: site.siteConfig.docAliases ?? {} };
  const directory = documentDirectory(doc.filePath);
  const schema = base && doc.indexable && <StructuredData data={[
    buildArticleSchema({
      title: doc.searchTitle, description: doc.summary, url, siteUrl: base,
      siteName: site.title, author: site.siteConfig.author, dateModified: doc.frontmatter.updatedAt,
      license: attribution.license?.url,
    }),
    { "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: [
        { name: site.title, item: base + "/" + locale },
        { name: doc.moduleTitle, item: base + moduleRoot },
        ...(slug ? [{ name: doc.title, item: url }] : []),
      ].map((item, i) => ({ "@type": "ListItem", position: i + 1, ...item })),
    },
  ]} />;

  const renderPage = (content: ReactNode) => (
    <SitePage locale={locale} hideHeader={doc.hideHeader}>
      {schema}
      {content}
    </SitePage>
  );

  // 模块首页沿用原 README 的统计键，避免历史阅读量、点赞和去重标识失效。
  if (!slug && moduleId === "nsh__maomiui") return renderPage(
    <ComponentHome items={sidebarTree} moduleRoot={moduleRoot}
      articleStats={<ServerArticleStats docPath={doc.sourcePath} />}>
      <DocContent content={doc.contentRaw} directory={directory} currentPath={moduleRoot}
        title={doc.title} links={links} attribution={attribution} />
    </ComponentHome>
  );
  if (!slug) return renderPage(
    <div className="w-full lg:flex">
      <Sidebar items={sidebarTree} currentPath={moduleRoot} moduleTitle={doc.moduleTitle} />
      <main className="flex-1 min-w-0">
        <article className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8">
          <div className="mb-4 sm:mb-6"><ServerArticleStats docPath={doc.sourcePath} /></div>
          <DocContent content={doc.contentRaw} directory={directory} currentPath={moduleRoot}
            title={doc.title} links={links} attribution={attribution} />
        </article>
      </main>
    </div>
  );
  const { items, prev, next } = await getDocNavigation(doc);
  return renderPage(
    <DocLayout currentPath={doc.urlPath} sidebarItems={items}
      doc={{ locale, moduleId, title: doc.title, moduleTitle: doc.moduleTitle,
        attribution,
        frontmatter: doc.frontmatter, contentRaw: doc.contentRaw, directory, links }}
      prev={prev} next={next}
      articleStats={<ServerArticleStats docPath={doc.sourcePath} variant={moduleId === "nsh__maomiui" ? undefined : "card"} />} />
  );
}
