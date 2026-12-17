import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { DocLayout } from "./doc-layout";
import { Sidebar } from "./sidebar";
import { DocContent } from "./doc-content";
import { ServerArticleStats } from "./server-article-stats";
import { StructuredData, buildArticleSchema } from "./structured-data";
import { documentDirectory, getNeighbors, loadDocPage, normalizeSlugForLookup } from "@/lib/docs";
import { getSiteConfig, isSupportedLocale } from "@/lib/site-config";
import { getSiteUrl } from "@/lib/site-url";

interface Props {
  params: Promise<{ locale: string; moduleId: string; slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function lookup({ locale, moduleId, slug }: Awaited<Props["params"]>) {
  if (!(await isSupportedLocale(locale))) return null;
  return loadDocPage(locale, moduleId, slug ? normalizeSlugForLookup(slug) : undefined);
}

export async function documentMetadata({ params }: Props): Promise<Metadata> {
  const page = await lookup(await params);
  if (!page?.doc) return { robots: { index: false } };
  const { doc } = page;
  const [site, base] = await Promise.all([getSiteConfig(), getSiteUrl()]);
  const url = base ? base + doc.urlPath : undefined;
  const title = doc.searchTitle;
  const description = doc.summary || page.moduleMeta.description;
  return {
    title, description,
    ...(doc.indexable ? {} : { robots: { index: false, follow: true } }),
    alternates: url ? { canonical: url, types: { "text/markdown": base + doc.markdownPath } } : undefined,
    openGraph: { type: "article", locale: "zh_CN", siteName: site.title, title, description, url },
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
  const [page, site, base] = await Promise.all([lookup(route), getSiteConfig(), getSiteUrl()]);
  if (!page) notFound();
  const { doc, sidebarTree, published } = page;
  if (!doc) {
    const alias = site.docAliases?.[requestPath.replace(/\.md$/i, "")];
    if (alias && published.includes(alias)) return redirectTo(alias, searchParams);
    notFound();
  }
  if (doc.urlPath !== requestPath) return redirectTo(doc.urlPath, searchParams);

  const url = base + doc.urlPath;
  const links = { siteUrl: base, moduleRoot, published, aliases: site.docAliases ?? {} };
  const directory = documentDirectory(doc.filePath);
  const schema = base && doc.indexable && <StructuredData data={[
    buildArticleSchema({
      title: doc.searchTitle, description: doc.summary, url, siteUrl: base,
      siteName: site.title, author: site.author, dateModified: doc.frontmatter.updatedAt,
    }),
    { "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: [
        { name: site.title, item: base + "/" + locale },
        { name: doc.moduleTitle, item: base + moduleRoot },
        ...(slug ? [{ name: doc.title, item: url }] : []),
      ].map((item, i) => ({ "@type": "ListItem", position: i + 1, ...item })),
    },
  ]} />;

  // 模块首页延用原 README 的统计键，避免历史阅读量、点赞和去重标识失效。
  if (!slug) return (
    <div className="flex w-full">
      {schema}
      <Sidebar items={sidebarTree} currentPath={moduleRoot} />
      <main className="flex-1 min-w-0">
        <article className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="mb-6"><ServerArticleStats docPath={doc.sourcePath} /></div>
          <DocContent content={doc.contentRaw} directory={directory} currentPath={moduleRoot}
            title={doc.title} links={links} />
        </article>
      </main>
    </div>
  );
  const { prev, next } = await getNeighbors(doc);
  return (
    <>
      {schema}
      <DocLayout currentPath={doc.urlPath} sidebarItems={sidebarTree}
        doc={{ locale, moduleId, title: doc.title, moduleTitle: doc.moduleTitle,
          frontmatter: doc.frontmatter, contentRaw: doc.contentRaw, directory, links }}
        prev={prev} next={next}
        articleStats={<ServerArticleStats docPath={doc.sourcePath} variant="card" />} />
    </>
  );
}
