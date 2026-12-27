import type { Metadata } from "next";
import { HomepageMdxRenderer } from "@/components/homepage-mdx-renderer";
import { SitePage } from "@/components/site-page";
import { loadHomePageMdx } from "@/lib/homepage";
import { getSiteInfo, isSupportedLocale } from "@/lib/site-config";
import { getAbsoluteUrl } from "@/lib/site-url";
import { notFound } from "next/navigation";
import { ogLocale } from "@/lib/i18n";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const [home, site, absoluteUrl] = await Promise.all([
    loadHomePageMdx(locale),
    getSiteInfo(locale),
    getAbsoluteUrl(`/${locale}`),
  ]);

  const title = home.frontmatter.title || site.title;
  const description = home.frontmatter.description || site.description;
  return {
    title: { absolute: title },
    description,
    alternates: absoluteUrl ? { canonical: absoluteUrl } : undefined,
    openGraph: absoluteUrl
      ? {
          type: "website",
          locale: ogLocale(locale),
          url: absoluteUrl,
          siteName: site.title,
          title,
          description,
        }
      : undefined,
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!(await isSupportedLocale(locale))) notFound();
  const { content } = await loadHomePageMdx(locale);

  return (
    <SitePage locale={locale}>
      <div className="min-h-screen bg-[var(--bg-secondary)]">
        <HomepageMdxRenderer content={content} />
      </div>
    </SitePage>
  );
}
