import { stripFrontmatter } from "./markdown";
export { stripFrontmatter };

export function truncateSummary(summary: string, limit: number) {
  const chars = Array.from(summary);
  if (chars.length <= limit) return summary;
  const prefix = chars.slice(0, limit).join("").trim();
  // 中英文句末标点都识别；英文取最后一个 ". "（句点后接空白）的位置，避免截断 Node.js 这类版本号。
  const dot = prefix.lastIndexOf(". ");
  const end = Math.max(
    prefix.lastIndexOf("。"), prefix.lastIndexOf("！"), prefix.lastIndexOf("？"),
    dot >= 0 ? dot : -1,
  );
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
        // 英文小节标题普遍更长，放宽到 48 字符；泛称（中英）不作为主题。
        if (topic.length >= 4 && topic.length < 48
          && !/^(?:导读|参考|前言|注意事项|基本概念|学习目标|introduction|reference|preface|foreword|basics?|objectives|prerequisites|getting started|appendix|faq|table of contents)$/i.test(topic)) topics.push(topic);
      }
      continue;
    }
    if (/^\|.*\|/.test(value) && /[\p{L}\p{N}]/u.test(value)) table = true;
    if (length >= 110) {
      if (topics.length >= 4) break;
      continue;
    }
    const text = plain(value);
    if (/^.{0,40}(?:仓库|博客|地址|repo(?:sitory)?|blog|homepage|address)[：:]\s*https?:\/\//i.test(text)) continue;
    if (!text || !/[\p{L}\p{N}]/u.test(text) || /^(?:\[toc\]|本章待写|待补充|TODO|暂无内容|to be (?:written|added|determined)|coming soon|no content(?: yet)?)$/i.test(text)
      || /^(?:作者(?:博客地址)?|来源|日期|更新时间|created|updated|在线阅读|教程地址|原文地址|author(?: blog(?: address)?)?|source|date|last updated|read online|tutorial|original(?: article)?)\s*[:：]/i.test(text)
      || /^(?:https?:\/\/|\||注意：本文使用 AI 撰写|note: this (?:article|document) (?:is|was) (?:written|generated) (?:with|by) AI|[a-z]+:\/\/)/i.test(text)
      || (text.length < 30 && /(?:暂时未完成|not (?:yet )?(?:finished|complete))[。.]?$/i.test(text))
      || (text.length < 20 && /[:：]$/.test(text))) continue;
    // 很长的背景介绍容易覆盖文章主题。给第二段的具体内容留出空间。英文按 ". " 找句界。
    const zhSentence = text.indexOf("。");
    const firstSentence = zhSentence >= 0 ? zhSentence : (text.indexOf(". ") >= 0 ? text.indexOf(". ") : -1);
    paragraphs.push(!paragraphs.length && text.length > 150 && firstSentence > 34 && firstSentence < 100
      ? text.slice(0, firstSentence + 1) : text);
    length += paragraphs[paragraphs.length - 1].length;
  }
  const summary = truncateSummary((description && plain(description)) || paragraphs.join(" "), 150);
  return { heading, topics, summary, indexable: Boolean(paragraphs.length || code || table || /!\[.*?\]\(|<(img|video|table)\b/i.test(body)) };
}
