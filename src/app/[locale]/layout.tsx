import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { LocaleProvider } from "@/lib/i18n-context";
import { isLocale } from "@/lib/i18n";
import { getSiteInfo, isSupportedLocale } from "@/lib/site-config";

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!(await isSupportedLocale(locale))) {
    notFound();
  }

  const site = await getSiteInfo(locale);
  const siteConfig = site.siteConfig;

  return (
    <LocaleProvider locale={isLocale(locale) ? locale : "zh"}>
      <div className="min-h-screen flex flex-col bg-[var(--bg-primary)]">
        {children}
        <SiteFooter
          siteTitle={site.title}
          hasDocumentLicense={Boolean(siteConfig.documentLicense)}
          footerLinks={siteConfig.footerLinks}
          beian={siteConfig.beian}
        />
      </div>
    </LocaleProvider>
  );
}
