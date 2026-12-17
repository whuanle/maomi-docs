import { stripFrontmatter } from "./markdown";
export { stripFrontmatter };

export function truncateSummary(summary: string, limit: number) {
  const chars = Array.from(summary);
  if (chars.length <= limit) return summary;
  const prefix = chars.slice(0, limit).join("").trim();
  const end = Math.max(prefix.lastIndexOf("。"), prefix.lastIndexOf("！"), prefix.lastIndexOf("？"));
  return end >= limit * 0.55 ? prefix.slice(0, end + 1) : prefix + "…";
}

function plain(line: string) {
  return line.replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "").replace(/^[>\s+-]+/, "")
    .replace(/[*`~]/g, "").replace(/\s+/g, " ").trim();
}

export function summarize(raw: string, description?: string) {
  let heading = "";
  const topics: string[] = [];
  let fence = "";
  let code = false;
  let table = false;
  let length = 0;
  const paragraphs: string[] = [];
  const body = stripFrontmatter(raw).replace(/<!--[\s\S]*?-->/g, "");
  for (const line of body.split(/\r?\n/)) {
    const value = line.trim();
    if (!value) continue;
    if (fence) {
      if (value.startsWith(fence) && !value.split(fence[0]).join("").trim()) fence = "";
      else code = true;
      continue;
    }
    const marker = /^(`{3,}|~{3,})/.exec(value);
    if (marker) { fence = marker[1]; continue; }
    if (/^#{1,6}\s/.test(value)) {
      if (!heading && /^#\s/.test(value)) heading = plain(value.slice(1));
      if (/^##+\s/.test(value) && topics.length < 4) {
        const topic = plain(value.replace(/^#+\s+/, "")).replace(/^[^\p{L}\p{N}]+/u, "");
        if (topic.length >= 4 && topic.length < 24 && !/^(?:导读|参考|前言|注意事项|基本概念|学习目标)/.test(topic)) topics.push(topic);
      }
      continue;
    }
    if (/^\|.*\|/.test(value) && /[\p{L}\p{N}]/u.test(value)) table = true;
    if (length >= 110) {
      if (topics.length >= 4) break;
      continue;
    }
    const text = plain(value);
    if (/^.{0,40}(?:仓库|博客|地址)[：:]\s*https?:\/\//i.test(text)) continue;
    if (!text || !/[\p{L}\p{N}]/u.test(text) || /^(?:\[toc\]|本章待写|待补充|TODO|暂无内容)$/i.test(text)
      || /^(?:作者(?:博客地址)?|来源|日期|更新时间|created|updated|在线阅读|教程地址|原文地址)\s*[:：]/i.test(text)
      || /^(?:https?:\/\/|\||注意：本文使用 AI 撰写|[a-z]+:\/\/)/i.test(text)
      || (text.length < 30 && /暂时未完成[。.]?$/.test(text))
      || (text.length < 20 && /[:：]$/.test(text))) continue;
    // 很长的背景介绍容易覆盖文章主题。给第二段的具体内容留出空间。
    const firstSentence = text.indexOf("。");
    paragraphs.push(!paragraphs.length && text.length > 150 && firstSentence > 34 && firstSentence < 100
      ? text.slice(0, firstSentence + 1) : text);
    length += paragraphs[paragraphs.length - 1].length;
  }
  const summary = truncateSummary((description && plain(description)) || paragraphs.join(" "), 150);
  return { heading, topics, summary, indexable: Boolean(paragraphs.length || code || table || /!\[.*?\]\(|<(img|video|table)\b/i.test(body)) };
}
