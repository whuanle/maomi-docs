import { cache } from "react";
import fs from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { unstable_noStore } from "next/cache";
import { normalizeLocale } from "./i18n";

const BUILTIN_HOMEPAGE_MDX_PATH = path.join(process.cwd(), "src", "content", "default-homepage.mdx");

export interface HomePageFrontmatter {
  title?: string;
  description?: string;
}

/** 语言专属首页 config/index.<locale>.mdx 优先，zh 与缺失时回退 config/index.mdx。 */
function configHomepagePath(locale: string) {
  return locale === "zh"
    ? path.join(process.cwd(), "config", "index.mdx")
    : path.join(process.cwd(), "config", `index.${locale}.mdx`);
}

async function resolveHomePageSource(locale: string) {
  try {
    return await fs.readFile(configHomepagePath(locale), "utf8");
  } catch (error) {
    const isNotFound =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT";
    if (!isNotFound || locale === "zh") {
      throw error;
    }
    // 语言没有专属首页时回退中文首页。
    return fs.readFile(configHomepagePath("zh"), "utf8");
  }
}

export const loadHomePageMdx = cache(async function loadHomePageMdx(localeInput?: string) {
  unstable_noStore();

  const locale = normalizeLocale(localeInput);
  const source = await resolveHomePageSource(locale);
  const parsed = matter(source, {});
  const frontmatter = parsed.data as HomePageFrontmatter;
  const content = parsed.content;

  return {
    content,
    frontmatter,
    locale,
  };
});
