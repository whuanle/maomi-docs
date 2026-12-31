import type { ReactNode } from "react";
import { listModules } from "@/lib/docs";
import { buildHeaderNavigation } from "@/lib/header-navigation";
import { getSiteInfo } from "@/lib/site-config";
import { SiteHeader } from "./site-header";

interface SitePageProps {
  locale: string;
  hideHeader?: boolean;
  children: ReactNode;
}

// 语言布局会跨页面复用，在页面层根据当前文档决定是否渲染页头及其占位。
export async function SitePage({ locale, hideHeader, children }: SitePageProps) {
  if (hideHeader) {
    return <div className="flex-1 w-full [--site-header-height:0px]">{children}</div>;
  }

  const [modules, site] = await Promise.all([listModules(locale), getSiteInfo(locale)]);
  return (
    <>
      <SiteHeader
        locale={locale}
        navigation={buildHeaderNavigation(modules, site.siteConfig.headerGroups, locale)}
        siteTitle={site.title}
        headerLinks={site.siteConfig.headerLinks}
      />
      <div className="flex-1 w-full">{children}</div>
    </>
  );
}
