// “Kafka消费者”与“Kafka 消费者”都可以跨模块名、标题和正文匹配，保留 C# 等技术词。
export function searchTerms(query: string) {
  return [...new Set(query.toLowerCase().match(/[\u3400-\u9fff]+|[^\s\u3400-\u9fff]+/g))];
}
