"use client";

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
      {children && <nav className={styles.categories} aria-label="组件分类">
        {sections.map(group => (
          <a key={group.name} href={`#group-${group.displayName}`} onClick={() => {
            // 清空筛选后再让浏览器定位到原先被隐藏的分组。
            if (query) flushSync(() => setQuery(""));
          }}>
            {group.displayName}
            <span lang="en">{categories[group.displayName]}</span>
          </a>
        ))}
      </nav>}
      <div className={styles.catalog}>
        <div className={styles.search}>
          <Search size={20} aria-hidden />
          <input aria-label="搜索组件" placeholder="搜索组件名称或分类" value={query}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => { if (event.key === "Escape") setQuery(""); }} />
          {query && <button type="button" aria-label="清空搜索" onClick={() => setQuery("")}><X size={18} /></button>}
          <span role="status">{count} 个组件</span>
        </div>
        {count === 0 && <p>没有找到匹配的组件。试试「滚动」或「Scroll」。</p>}
        {groups.map(group => (
          <section key={group.title} id={`group-${group.title}`}>
            <h3>{group.title}<span>{group.entries.length}</span></h3>
            <div className={styles.grid}>
              {group.entries.map(item => {
                const [name, label] = item.displayName.split(" ");
                return (
                  <Link key={item.name} href={item.urlPath!} prefetch={false} className={styles.card}>
                    <div><strong>{name}</strong><span>{label}</span></div>
                    <Image src={`/nsh__maomiui/previews/${name}.png`} alt="" unoptimized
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
