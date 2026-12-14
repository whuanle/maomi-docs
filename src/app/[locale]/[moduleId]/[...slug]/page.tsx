import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocLayout } from "@/components/doc-layout";
import { StructuredData, buildArticleSchema } from "@/components/structured-data";
import { getDocBySlug, getNeighbors, loadDocPage, normalizeSlugForLookup, documentDirectory } from "@/lib/docs";
import { getSiteConfig, isSupportedLocale } from "@/lib/site-config";
import { getAbsoluteUrl, getSiteUrl } from "@/lib/site-url";
import { ServerArticleStats } from "@/components/server-article-stats";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; moduleId: string; slug: string[] }>;
}): Promise<Metadata> {
  const { locale, moduleId, slug } = await params;

  if (!(await isSupportedLocale(locale))) {
    return {};
  }

  const [doc, siteConfig, absoluteUrl] = await Promise.all([
    getDocBySlug(locale, moduleId, slug),
    getSiteConfig(),
    getAbsoluteUrl(`/${locale}/${moduleId}/${slug.join("/")}`),
  ]);

  if (!doc) {
    return {};
  }

  const title = doc.frontmatter.title || doc.displayName;
  const description = doc.summary;

  return {
    title,
    description,
    alternates: absoluteUrl ? { canonical: absoluteUrl } : undefined,
    openGraph: absoluteUrl
      ? {
          type: "article",
          locale: "zh_CN",
          url: absoluteUrl,
          title,
          description,
          siteName: siteConfig.title,
        }
      : undefined,
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function DocPage({
  params,
}: {
  params: Promise<{ locale: string; moduleId: string; slug: string[] }>;
}) {
  const { locale, moduleId, slug } = await params;

  if (!(await isSupportedLocale(locale))) {
    notFound();
  }

  const page = await loadDocPage(locale, moduleId, normalizeSlugForLookup(slug));
  if (!page?.doc) notFound();

  const { doc, sidebarTree } = page;
  const currentPath = doc.urlPath;
  const [siteConfig, siteUrl, { prev, next }] = await Promise.all([
    getSiteConfig(),
    getSiteUrl(),
    getNeighbors(doc),
  ]);

  const articleSchema = siteUrl
    ? buildArticleSchema({
        title: doc.frontmatter.title || doc.displayName,
        description: doc.summary,
        url: `${siteUrl}${doc.urlPath}`,
        siteUrl,
        siteName: siteConfig.title,
        author: siteConfig.author,
        dateModified: typeof doc.frontmatter.updatedAt === "string" ? doc.frontmatter.updatedAt : undefined,
      })
    : null;

  return (
    <>
      {articleSchema && <StructuredData data={articleSchema} />}
      <DocLayout
        currentPath={currentPath}
        sidebarItems={sidebarTree}
        doc={{
          locale, moduleId, displayName: doc.displayName, frontmatter: doc.frontmatter,
          contentRaw: doc.contentRaw, directory: documentDirectory(doc.filePath),
        }}
        prev={prev}
        next={next}
        articleStats={<ServerArticleStats docPath={currentPath} variant="card" />}
      />
    </>
  );
}
