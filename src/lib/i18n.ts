/** 站点支持的语言。en 走 docs/en 挂载目录，zh 沿用 docs 根目录。 */
export const LOCALES = ["zh", "en"] as const;
export type Locale = (typeof LOCALES)[number];

const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{1,8})?$/;

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/** 路由段以外的语言标识（如 Accept-Language、代理头）归一到受支持的 locale。 */
export function normalizeLocale(value: string | null | undefined): Locale {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (LOCALE_PATTERN.test(raw) && isLocale(raw)) return raw;
  return "zh";
}

export function htmlLang(locale: Locale | string): string {
  return normalizeLocale(locale) === "zh" ? "zh-CN" : normalizeLocale(locale);
}

export function ogLocale(locale: Locale | string): string {
  return normalizeLocale(locale) === "zh" ? "zh_CN" : "en_US";
}

export interface UiStrings {
  openSearch: string;
  search: string;
  searchPlaceholder: string;
  searchRateLimited: string;
  searchUnavailable: string;
  searchFailed: string;
  retry: string;
  searching: string;
  noResults: string;
  resultCount: (total: number) => string;
  loadMore: (shown: number, total: number) => string;
  prevDoc: string;
  nextDoc: string;
  updatedOn: string;
  views: string;
  like: string;
  liked: string;
  likedToday: string;
  copyCode: string;
  copyMarkdown: string;
  copying: string;
  copyMarkdownSource: string;
  copied: string;
  tocTitle: string;
  modules: string;
  closeMenu: string;
  backToTop: string;
  backToModuleHome: string;
  backToHome: string;
  mermaidFailed: string;
  mermaidRendering: string;
  mermaidZoom: string;
  exportSvg: string;
  copySource: string;
  sourceCopied: string;
  copyFailed: string;
  closeMermaid: string;
  themeToggle: string;
  toLight: string;
  toDark: string;
  imageAlt: string;
  closeImage: string;
  apiLabel: string;
  apiDesc: string;
  switchLocale: string;
  switchLocaleTitle: string;
}

export const UI_STRINGS: Record<Locale, UiStrings> = {
  zh: {
    openSearch: "打开搜索",
    search: "搜索",
    searchPlaceholder: "搜索文档...",
    searchRateLimited: "搜索过于频繁，请稍后再试",
    searchUnavailable: "搜索服务暂时不可用，请稍后再试",
    searchFailed: "搜索失败，请检查网络后重试",
    retry: "重试",
    searching: "搜索中...",
    noResults: "未找到相关文档",
    resultCount: (total) => `共 ${total} 篇文档`,
    loadMore: (shown, total) => `加载更多（${shown} / ${total}）`,
    prevDoc: "上一篇",
    nextDoc: "下一篇",
    updatedOn: "更新于",
    views: "阅读",
    like: "点赞",
    liked: "已赞",
    likedToday: "今天已点赞",
    copyCode: "复制代码",
    copyMarkdown: "复制 Markdown",
    copying: "复制中…",
    copyMarkdownSource: "复制 Markdown 源码",
    copied: "已复制",
    tocTitle: "本页目录",
    modules: "专栏",
    closeMenu: "关闭目录",
    backToTop: "回到顶部",
    backToModuleHome: "返回模块首页",
    backToHome: "返回首页",
    mermaidFailed: "Mermaid 渲染失败",
    mermaidRendering: "正在渲染 Mermaid 图表...",
    mermaidZoom: "放大查看 Mermaid 图表",
    exportSvg: "导出 SVG",
    copySource: "复制源码",
    sourceCopied: "源码已复制",
    copyFailed: "复制失败",
    closeMermaid: "关闭 Mermaid 放大预览",
    themeToggle: "主题切换",
    toLight: "切换到亮色主题",
    toDark: "切换到暗色主题",
    imageAlt: "图片",
    closeImage: "关闭图片预览",
    apiLabel: "API 与 MCP",
    apiDesc: "查看本站接口地址、MCP 客户端配置和调用示例。",
    switchLocale: "English",
    switchLocaleTitle: "Switch to English",
  },
  en: {
    openSearch: "Open search",
    search: "Search",
    searchPlaceholder: "Search docs...",
    searchRateLimited: "Too many searches, please try again later",
    searchUnavailable: "Search is temporarily unavailable, please try again later",
    searchFailed: "Search failed, check your network and retry",
    retry: "Retry",
    searching: "Searching...",
    noResults: "No matching documents",
    resultCount: (total) => `${total} document${total === 1 ? "" : "s"}`,
    loadMore: (shown, total) => `Load more (${shown} / ${total})`,
    prevDoc: "Previous",
    nextDoc: "Next",
    updatedOn: "Updated",
    views: "Views",
    like: "Like",
    liked: "Liked",
    likedToday: "Already liked today",
    copyCode: "Copy code",
    copyMarkdown: "Copy Markdown",
    copying: "Copying…",
    copyMarkdownSource: "Copy Markdown source",
    copied: "Copied",
    tocTitle: "On this page",
    modules: "Topics",
    closeMenu: "Close contents",
    backToTop: "Back to top",
    backToModuleHome: "Back to module home",
    backToHome: "Back to home",
    mermaidFailed: "Mermaid rendering failed",
    mermaidRendering: "Rendering Mermaid diagram...",
    mermaidZoom: "Zoom in on Mermaid diagram",
    exportSvg: "Export SVG",
    copySource: "Copy source",
    sourceCopied: "Source copied",
    copyFailed: "Copy failed",
    closeMermaid: "Close Mermaid zoom preview",
    themeToggle: "Toggle theme",
    toLight: "Switch to light theme",
    toDark: "Switch to dark theme",
    imageAlt: "Image",
    closeImage: "Close image preview",
    apiLabel: "API & MCP",
    apiDesc: "Endpoint addresses, MCP client configuration and call examples.",
    switchLocale: "中文",
    switchLocaleTitle: "切换到中文",
  },
};

export function uiStrings(locale: Locale | string): UiStrings {
  return UI_STRINGS[normalizeLocale(locale)];
}

/** 泛称文章标题：正文已有主标题时不再重复输出 H1。中英站点共用。 */
export const GENERIC_TITLE_PATTERN = /^(导读|文档说明|README|简介|目录|引言|前言|introduction|overview|guide|contents|getting started|about(?: these docs)?)$/i;

/** 模块首页搜索标题的固定后缀，按语言输出。 */
export const ROOT_DOC_TAGLINE: Record<Locale, string> = {
  zh: "技术文档与使用指南",
  en: "Documentation and Usage Guide",
};
