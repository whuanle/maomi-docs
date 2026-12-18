import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { listModules } from "@/lib/docs";
import { buildHeaderNavigation } from "@/lib/header-navigation";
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

  const [modules, site] = await Promise.all([
    listModules(locale),
    getSiteInfo(locale),
  ]);

  const siteConfig = site.siteConfig;

  return (
    <LocaleProvider locale={isLocale(locale) ? locale : "zh"}>
      <div className="min-h-screen flex flex-col bg-[var(--bg-primary)]">
        <SiteHeader
          locale={locale}
          navigation={buildHeaderNavigation(modules, siteConfig.headerGroups)}
          siteTitle={site.title}
          headerLinks={siteConfig.headerLinks}
        />
        <div className="flex-1 w-full">{children}</div>
        <SiteFooter
          siteTitle={site.title}
          footerLinks={siteConfig.footerLinks}
          beian={siteConfig.beian}
        />
      </div>
    </LocaleProvider>
  );
}
