"use client";

import { createContext, useContext, type ReactNode } from "react";
import { UI_STRINGS, type Locale, type UiStrings } from "./i18n";

/** 语言上下文：由 [locale] 布局注入，客户端组件免逐层透传 locale。 */
const LocaleContext = createContext<Locale>("zh");

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

/** 客户端组件取当前语言的 UI 文案。 */
export function useUi(): UiStrings {
  return UI_STRINGS[useContext(LocaleContext)];
}

/** 客户端组件取当前语言（如 API 指南等含长文案的页面按语言切换文案）。 */
export function useLocale(): Locale {
  return useContext(LocaleContext);
}
