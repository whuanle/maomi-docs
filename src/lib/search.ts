import { findCandidates, type SearchIndexEntry } from "@/lib/search-index";
import { searchTerms } from "@/lib/search-terms";
import { searchLimit, type SearchPage, type SearchResultItem } from "@/contracts/docs";
import { runSearchTask } from "@/lib/server-protection";

interface SearchOptions {
  query: string;
  locale?: string;
  limit?: number;
  signal?: AbortSignal;
}

export async function searchDocs(options: SearchOptions): Promise<SearchResultItem[]> {
  return (await searchDocsPage(options)).results;
}

export function searchDocsPage(options: SearchOptions & { offset?: number }): Promise<SearchPage> {
  return runSearchTask(() => searchPage(options));
}

async function searchPage({
  query,
  locale = "zh",
  limit = 10,
  offset = 0,
  signal,
}: SearchOptions & { offset?: number }) {
  const normalizedQuery = query.trim().replace(/\s+/g, " ").toLowerCase();
  if (!normalizedQuery) {
    return { results: [], total: 0 };
  }

  const safeLimit = searchLimit(limit, 10);
  const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
  const terms = searchTerms(normalizedQuery);
  // 索引按完整路径（含语言前缀）收录，查询只匹配当前语言。
  const prefix = `/${locale}/`;
  const entries = (await findCandidates(terms, signal)).filter((entry) => entry.path.startsWith(prefix));
  const matches: Array<{ entry: SearchIndexEntry; score: number }> = [];

  for (const entry of entries) {
    const score = scoreEntry(entry, normalizedQuery, terms);
    if (score > 0) matches.push({ entry, score });
  }

  // 同分保留目录顺序，只为当前页生成摘要。
  matches.sort((a, b) => b.score - a.score);
  const results = matches.slice(start, start + safeLimit).map(({ entry }) => ({
    title: entry.title,
    path: entry.path,
    module: entry.module,
    snippet: buildSnippet(entry, normalizedQuery, terms),
  }));
  return { results, total: matches.length };
}

function scoreEntry(entry: SearchIndexEntry, query: string, terms: string[]) {
  let score = 0;
  // 每个词都要命中，避免仅命中了模块名的整本手册挤掉具体章节。
  for (const term of terms) {
    const inTitle = entry.titles.some((title) => title.includes(term));
    const inCategory = entry.categories.some((name) => name.includes(term));
    const inHeading = entry.headings.some((heading) => heading.includes(term));
    const first = entry.contentLower.indexOf(term);
    if (!inTitle && !inCategory && !inHeading && first < 0) return 0;
    if (inTitle) score += entry.titles.includes(term) ? 80 : 40;
    if (inCategory) score += 20;
    if (inHeading) score += 12;
    // 限制词频加分，避免一篇很长的代码示例占据首位。
    let pos = first;
    for (let count = 0; pos >= 0 && count < 6; count++) {
      score++;
      pos = entry.contentLower.indexOf(term, pos + term.length);
    }
  }
  if (entry.titles.includes(query)) score += 120;
  else if (entry.titles.some((title) => title.includes(query))) score += 60;
  if (entry.categories.includes(query)) score += 30;
  if (entry.headings.includes(query)) score += 24;
  if (entry.contentLower.includes(query)) score += 10;
  return score;
}

function buildSnippet(entry: SearchIndexEntry, query: string, terms: string[]) {
  const { contentText, contentLower } = entry;
  // 组合搜索优先展示正文命中的词，跳过模块名等公共信息。
  const match = [query, ...terms.filter((term) => !entry.categories.some((name) => name.includes(term))), ...terms]
    .find((term) => contentLower.includes(term));
  const index = match ? contentLower.indexOf(match) : 0;
  const start = Math.max(0, index - 56);
  const end = Math.min(contentText.length, Math.max(120, index + (match?.length ?? 0) + 56));
  return `${start > 0 ? "…" : ""}${contentText.slice(start, end).trim()}${end < contentText.length ? "…" : ""}`;
}
