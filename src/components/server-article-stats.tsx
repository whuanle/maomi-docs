import { Suspense } from "react";
import { getStats } from "@/lib/stats-store";
import { ArticleStats } from "./article-stats";

type Props = { docPath: string; variant?: "inline" | "card" };

async function StatsSnapshot(props: Props) {
  const { view, like } = await getStats(props.docPath);
  return <ArticleStats {...props} initialViews={view} initialLikes={like} />;
}

// 统计独立流式返回。占位不挂载客户端组件，阅读只上报一次。
export function ServerArticleStats(props: Props) {
  return (
    <Suspense key={props.docPath} fallback={<div aria-hidden className="h-6" />}>
      <StatsSnapshot {...props} />
    </Suspense>
  );
}
