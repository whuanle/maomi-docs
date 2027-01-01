import { cache } from "react";
import fs from "node:fs/promises";
import path from "node:path";
import { unstable_noStore } from "next/cache";
import type { HeaderGroup } from "./header-navigation";
import type { DocumentLicense } from "@/contracts/docs";
import { LOCALES, type Locale, isLocale } from "./i18n";

export interface SiteLink {
  label: string;
  href: string;
  icon?: string;
  newTab?: boolean;
}

export interface SiteRecord {
  text: string;
  href?: string;
}

export interface SiteBeian {
  icp?: SiteRecord;
  police?: SiteRecord;
}

export interface SiteConfig {
  title: string;
  description: string;
  url?: string;
  docAliases?: Record<string, string>;
  author?: string;
  copyMarkdownAttribution: boolean;
  documentLicense?: DocumentLicense;
  keywords?: string[];
  headerGroups: HeaderGroup[];
  headerLinks: SiteLink[];
  footerLinks: SiteLink[];
  beian: SiteBeian;
  customHeadHtml?: string;
  /** 已开放的站点语言，zh 恒在首位。 */
  locales: Locale[];
  /** 各语言专属的站名与描述；zh 直接沿用顶层 title/description。 */
  localeSites: Partial<Record<Locale, { title?: string; description?: string }>>;
}

const DEFAULT_SITE_CONFIG: SiteConfig = {
  title: "技术文档",
  description: "探索技术文档和教程",
  url: undefined,
  author: undefined,
  copyMarkdownAttribution: true,
  keywords: undefined,
  headerGroups: [],
  headerLinks: [],
  footerLinks: [],
  beian: {
    icp: {
      text: "粤ICP备18051778号",
      href: "https://beian.miit.gov.cn/",
    },
    police: {
      text: "粤公网安备 44030902003257号",
      href: "http://www.beian.gov.cn/portal/registerSystemInfo",
    },
  },
  customHeadHtml: undefined,
  locales: ["zh"],
  localeSites: {},
};

const SITE_CONFIG_PATH = path.join(process.cwd(), "config", "site.json");

function normalizeText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeDocumentLicense(value?: DocumentLicense & { enabled?: boolean }): DocumentLicense | undefined {
  const name = normalizeText(value?.name);
  if (!name || value?.enabled === false) return undefined;
  const href = normalizeText(value?.url);
  const url = URL.canParse(href) ? new URL(href) : null;
  return url && (url.protocol === "https:" || url.protocol === "http:")
    ? { name, url: url.href }
    : { name };
}

function normalizeHtmlSnippet(value: unknown) {
  if (typeof value === "string") {
    const html = value.trim();
    return html || undefined;
  }

  if (!Array.isArray(value)) {
    return undefined;
  }

  const lines = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trimEnd())
    .filter(Boolean);

  if (lines.length === 0) {
    return undefined;
  }

  return lines.join("\n");
}

async function resolveCustomHeadHtml(
  inlineValue: unknown,
  fileValue: unknown,
) {
  const inlineHtml = normalizeHtmlSnippet(inlineValue);
  const filePath = normalizeText(fileValue);
  const parts: string[] = [];

  if (filePath) {
    // 文件名由运行时配置指定。避免构建时遍历整个工作区，包括正在写入的 DuckDB 日志。
    const resolvedPath = path.isAbsolute(filePath)
      ? filePath
      : path.join(/* turbopackIgnore: true */ process.cwd(), filePath);

    try {
      const fileHtml = (await fs.readFile(resolvedPath, "utf8")).trim();

      if (fileHtml) {
        parts.push(fileHtml);
      }
    } catch {}
  }

  if (inlineHtml) {
    parts.push(inlineHtml);
  }

  if (parts.length === 0) {
    return undefined;
  }

  return parts.join("\n");
}

function normalizeLink(value: unknown): SiteLink | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const link = value as Partial<SiteLink>;
  const label = normalizeText(link.label);
  const href = normalizeText(link.href);
  const icon = normalizeText(link.icon);

  if (!label || !href) {
    return null;
  }

  return {
    label,
    href,
    icon: icon || undefined,
    newTab: typeof link.newTab === "boolean" ? link.newTab : undefined,
  };
}

function normalizeLinks(value: unknown): SiteLink[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => normalizeLink(item))
    .filter((item): item is SiteLink => item !== null);
}

function normalizeHeaderGroups(value: unknown): HeaderGroup[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((group) => {
    const label = normalizeText(group?.label);
    if (!label || !Array.isArray(group.modules)) return [];
    const modules: string[] = group.modules.map(normalizeText).filter(Boolean);
    const normalizeLabels = (names?: Record<string, unknown>) =>
      Object.fromEntries(modules.map((id) => [id, normalizeText(names?.[id])]));
    return [{
      label, labelEn: normalizeText(group.labelEn), modules,
      labels: normalizeLabels(group.labels),
      labelsEn: normalizeLabels(group.labelsEn),
      description: normalizeText(group.description),
    }];
  });
}

function normalizeKeywords(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const keywords = value
    .map((item) => normalizeText(item))
    .filter(Boolean);

  return keywords.length > 0 ? keywords : undefined;
}

function normalizeRecord(value: unknown): SiteRecord | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const record = value as Partial<SiteRecord>;
  const text = normalizeText(record.text);
  const href = normalizeText(record.href);

  if (!text) {
    return undefined;
  }

  return href ? { text, href } : { text };
}

export const getSiteConfig = cache(async function getSiteConfig(): Promise<SiteConfig> {
  unstable_noStore();

  try {
    const raw = await fs.readFile(SITE_CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<SiteConfig> & {
      beian?: Partial<SiteBeian>;
      customHeadHtmlFile?: string;
      localeSites?: Partial<Record<Locale, { title?: string; description?: string }>>;
    };

    const title = normalizeText(parsed.title) || DEFAULT_SITE_CONFIG.title;
    const description =
      normalizeText(parsed.description) || DEFAULT_SITE_CONFIG.description;
    const url = normalizeText(parsed.url) || undefined;
    const author = normalizeText(parsed.author) || undefined;
    const keywords = normalizeKeywords(parsed.keywords);
    const customHeadHtml = await resolveCustomHeadHtml(
      parsed.customHeadHtml,
      parsed.customHeadHtmlFile,
    );
    // 语言白名单内且配置了对应的挂载目录才有意义；zh 恒可用并排首位。
    const extraLocales = Array.isArray(parsed.locales)
      ? parsed.locales.map(normalizeText).filter((v): v is Locale => isLocale(v) && v !== "zh")
      : [];
    const locales: Locale[] = ["zh", ...LOCALES.filter((l) => l !== "zh" && extraLocales.includes(l))];
    const localeSites: SiteConfig["localeSites"] = {};
    for (const locale of locales) {
      const site = parsed.localeSites?.[locale];
      if (site && (normalizeText(site.title) || normalizeText(site.description))) {
        localeSites[locale] = {
          title: normalizeText(site.title) || undefined,
          description: normalizeText(site.description) || undefined,
        };
      }
    }

    return {
      title,
      description,
      url,
      author,
      copyMarkdownAttribution: parsed.copyMarkdownAttribution !== false,
      documentLicense: normalizeDocumentLicense(parsed.documentLicense),
      keywords,
      // 别名校验按已开放语言放行前缀，避免旧地址表混入未开放语言。
      docAliases: Object.fromEntries(Object.entries(parsed.docAliases ?? {}).filter(([from, to]) =>
        [from, to].every((v) => typeof v === "string"
          && new RegExp(`^\\/(?:${locales.join("|")})\\/[a-z0-9_-]+(?:\\/[\\w.-]+)*$`, "i").test(v)
          && !v.split("/").some((part) => part === "." || part === "..")))),
      headerGroups: normalizeHeaderGroups(parsed.headerGroups),
      headerLinks: normalizeLinks(parsed.headerLinks),
      footerLinks: normalizeLinks(parsed.footerLinks),
      beian: {
        icp: normalizeRecord(parsed.beian?.icp),
        police: normalizeRecord(parsed.beian?.police),
      },
      customHeadHtml,
      locales,
      localeSites,
    };
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
});

export async function isSupportedLocale(locale: string) {
  const siteConfig = await getSiteConfig();
  return isLocale(locale) && siteConfig.locales.includes(locale);
}

export function normalizeLocales(locales: readonly string[]): Locale[] {
  const seen = new Set<Locale>();
  for (const value of locales) {
    if (isLocale(value)) seen.add(value);
  }
  return LOCALES.filter((locale) => seen.has(locale));
}

/** 各语言下的站名与描述：优先语言专属配置，回退中文站点配置。 */
export async function getSiteInfo(locale: string) {
  const siteConfig = await getSiteConfig();
  const override = localeSitesOverride(siteConfig, locale);
  return {
    title: override?.title || siteConfig.title,
    description: override?.description || siteConfig.description,
    siteConfig,
  };
}

function localeSitesOverride(siteConfig: SiteConfig, locale: string) {
  return isLocale(locale) ? siteConfig.localeSites[locale] : undefined;
}

export async function getLocaleTitle(locale: string) {
  if (!(await isSupportedLocale(locale))) {
    return DEFAULT_SITE_CONFIG.title;
  }

  const { title } = await getSiteInfo(locale);
  return title;
}
