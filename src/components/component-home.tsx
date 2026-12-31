import { maomiStrings } from "@/lib/maomi-ui";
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
  const m = maomiStrings[moduleRoot.startsWith("/en/") ? "en" : "zh"];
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

        <nav className={styles.guides} aria-label={m.guides}>
          {guides.map(({ href, title }) => (
            <Link key={href} href={href}>{title}</Link>
          ))}
        </nav>

        <ComponentCatalog items={items}>
          <section className={styles.benchmark}>
            <div className={styles.summary}>
              <h2>{m.benchmark}</h2>
              <p>
                <Link href={`${moduleRoot}/DataTable#${m.benchmarkAnchor}`}>DataTable</Link>
                {" "}{m.benchmarkText}
              </p>
            </div>
            <dl className={styles.metrics}>
              <div><dt>{m.total}</dt><dd>1,000,000 <span>{m.rows}</span></dd></div>
              <div><dt>{m.batch}</dt><dd>256 <span>{m.rows}</span></dd></div>
              <div><dt>{m.p95}</dt><dd>1.41 <span>ms</span></dd></div>
              <div><dt>{m.memory}</dt><dd>96.85 <span>MB</span></dd></div>
            </dl>
          </section>

          <div className={styles.heading} id="components">
            <h2><Link href={moduleRoot + "/overview"}>{m.overview}</Link></h2>
          </div>
        </ComponentCatalog>
      </div>
    </main>
  );
}
