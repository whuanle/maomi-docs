"use client";

import { maomiStrings } from "@/lib/maomi-ui";
import { useLocale } from "@/lib/i18n-context";

import Link from "next/link";
import Image from "next/image";
import { useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Search, X } from "lucide-react";
import type { SidebarNode } from "@/lib/docs";
import styles from "./component-catalog.module.css";

const categories: Record<string, string> = {
  通用: "General",
  布局与滚动: "Layout",
  导航: "Navigation",
  表单与输入: "Data Entry",
  数据展示: "Data Display",
  反馈与浮层: "Feedback",
  环境与主题: "Theming",
  编辑与绘图: "Editor & Graphics",
};

export function ComponentCatalog({ items, children }: { items: SidebarNode[]; children?: ReactNode }) {
  const locale = useLocale();
  const m = maomiStrings[locale];
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const sections = items.filter(group => !group.guide && group.children?.length);
  const groups = sections.flatMap(group => {
    const label = group.displayName + " " + (categories[group.displayName] ?? "");
    const entries = group.children!.filter(item =>
      item.urlPath && (label + " " + item.displayName).toLowerCase().includes(term)
    );
    return entries.length ? [{ title: group.displayName, entries }] : [];
  });
  const count = groups.reduce((total, group) => total + group.entries.length, 0);
  return (
    <>
      {children}
      {children && <nav className={styles.categories} aria-label={m.categories}>
        {sections.map(group => (
          <a key={group.name} href={`#group-${group.displayName}`} onClick={() => {
            // 清空筛选后再让浏览器定位到原先被隐藏的分组。
            if (query) flushSync(() => setQuery(""));
          }}>
            {group.displayName}
            {locale === "zh" && <span lang="en">{categories[group.displayName]}</span>}
          </a>
        ))}
      </nav>}
      <div className={styles.catalog}>
        <div className={styles.search}>
          <Search size={20} aria-hidden />
          <input aria-label={m.search} placeholder={m.placeholder} value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => { if (event.key === "Escape") setQuery(""); }} />
          {query && <button type="button" aria-label={m.clearSearch} onClick={() => setQuery("")}><X size={18} /></button>}
          <span role="status">{m.count(count)}</span>
        </div>
        {count === 0 && <p>{m.empty}</p>}
        {groups.map(group => (
          <section key={group.title} id={`group-${group.title}`}>
            <h3>{group.title}<span>{group.entries.length}</span></h3>
            <div className={styles.grid}>
              {group.entries.map(item => {
                const name = item.name.replace(/\.md$/, "");
                const label = item.displayName.slice(name.length).trim();
                return (
                  <Link key={item.name} href={item.urlPath!} prefetch={false} className={styles.card}>
                    <div><strong>{name}</strong>{label && <span>{label}</span>}</div>
                    <Image src={`/nsh__maomiui/previews/${locale === "en" ? "en/" : ""}${name}.png`} alt="" unoptimized
                      width={320} height={186} loading="lazy" />
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
