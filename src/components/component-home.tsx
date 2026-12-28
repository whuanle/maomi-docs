import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { SidebarNode } from "@/lib/docs";
import { ComponentCatalog } from "./component-catalog";
import styles from "./component-home.module.css";

interface ComponentHomeProps {
  items: SidebarNode[];
  moduleRoot: string;
  children: ReactNode;
  articleStats: ReactNode;
}

export function ComponentHome({ items, moduleRoot, children, articleStats }: ComponentHomeProps) {
  const guides = items.flatMap(item => {
    const href = item.children?.[0]?.urlPath;
    return item.guide && href ? [{ href, title: item.displayName }] : [];
  });

  return (
    <main className={styles.home}>
      <div className={styles.container}>
        <section className={styles.hero}>
          <div className={styles.glow} aria-hidden="true" />
          <div className={styles.intro}>
            {children}
            <div className="mt-5 [--text-muted:var(--home-muted)]">{articleStats}</div>
          </div>
          <div className={styles.arch} aria-hidden="true">
            <div className={styles.rings}>
              {Array.from({ length: 9 }, (_, index) => (
                <span key={index} style={{ "--ring": index } as CSSProperties} />
              ))}
              <div className={styles.neon} />
            </div>
            <div className={styles.orb} />
          </div>
        </section>

        <nav className={styles.guides} aria-label="开发指南">
          {guides.map(({ href, title }) => (
            <Link key={href} href={href}>{title}</Link>
          ))}
        </nav>

        <ComponentCatalog items={items}>
          <section className={styles.benchmark}>
            <div className={styles.summary}>
              <h2>百万行表格，按需渲染</h2>
              <p>
                <Link href={`${moduleRoot}/DataTable#百万行基准`}>DataTable</Link>
                {" "}只加载可见行及其附近的数据。以下为 Windows 11 上的一次实测，使用 NSH 0.8.1，视口为 1280 × 800。
              </p>
            </div>
            <dl className={styles.metrics}>
              <div><dt>表格总行数</dt><dd>1,000,000 <span>行</span></dd></div>
              <div><dt>单次加载上限</dt><dd>256 <span>行</span></dd></div>
              <div><dt>滚动帧耗时 P95 峰值</dt><dd>1.41 <span>ms</span></dd></div>
              <div><dt>宿主进程峰值工作集</dt><dd>96.85 <span>MB</span></dd></div>
            </dl>
          </section>

          <div className={styles.heading} id="components">
            <h2><Link href={moduleRoot + "/overview"}>组件总览</Link></h2>
          </div>
        </ComponentCatalog>
      </div>
    </main>
  );
}
