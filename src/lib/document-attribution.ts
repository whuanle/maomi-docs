import type { DocumentLicense } from "@/contracts/docs";

export interface DocumentAttribution {
  author: string;
  url: string;
  license?: DocumentLicense;
  copy: boolean;
}

export function attributionLabels(locale: string) {
  return locale === "en"
    ? { author: "Author: ", link: "Document link: ", license: "License: " }
    : { author: "作者：", link: "文档链接：", license: "授权协议：" };
}

export function formatAttribution(locale: string, author: string, license?: DocumentLicense, url?: string) {
  const labels = attributionLabels(locale);
  const lines = [labels.author + author];
  if (url) lines.push(labels.link + (url.startsWith("/") ? url : `<${url}>`));
  if (license) lines.push(labels.license + license.name + (license.url ? ` <${license.url}>` : ""));
  return lines.join("  \n");
}

export function copyNotice(attribution: DocumentAttribution, locale: string, origin: string) {
  if (!attribution.copy) return "";
  const { author, license, url } = attribution;
  return formatAttribution(locale, author, license, new URL(url, origin).href);
}

export function appendNotice(content: string, notice: string) {
  return notice && content ? `${content.trimEnd()}\n\n---\n\n${notice}\n` : content;
}
