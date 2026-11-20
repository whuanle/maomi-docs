import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { buildDocCatalogIndex, formatDocContent, resolveDoc } from "@/lib/docs-api";
import { sanitizeLocale, searchDocs } from "@/lib/search";
import {
  checkMcpRateLimit,
  createRateLimitHeaders,
  extractClientIp,
  readJsonBody,
  RequestBodyTooLargeError,
  runDocReadTask,
  runSearchTask,
  ServerBusyError,
} from "@/lib/server-protection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SERVER_INFO = {
  name: "maomi-docs-mcp",
  version: "1.1.0",
};
const MCP_PROTOCOL_VERSION = "2025-06-18";
const SEARCH_TOOL_NAME = "search_docs";
const LIST_MODULES_TOOL_NAME = "list_modules";
const GET_DOC_TOOL_NAME = "get_doc";
const TOOL_NAMES = [SEARCH_TOOL_NAME, LIST_MODULES_TOOL_NAME, GET_DOC_TOOL_NAME];
// JSON-RPC 请求里只有 query/locale/limit/path 等短参数，超过这个体积一定是异常流量
const MAX_BODY_BYTES = 64 * 1024;

export async function GET() {
  return NextResponse.json(
    {
      name: SERVER_INFO.name,
      version: SERVER_INFO.version,
      protocolVersion: MCP_PROTOCOL_VERSION,
      endpoint: "/mcp",
      auth: process.env.MCP_AUTH_TOKEN ? "bearer" : "optional",
      tools: TOOL_NAMES,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}

export async function POST(request: NextRequest) {
  const authError = validateAuth(request);
  if (authError) {
    return authError;
  }

  const clientIp = extractClientIp(request.headers);
  const rateLimit = checkMcpRateLimit(clientIp);

  if (!rateLimit.allowed) {
    return createJsonRpcErrorResponse(
      null,
      -32002,
      "Rate limit exceeded",
      429,
      {
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      },
      createRateLimitHeaders(rateLimit),
    );
  }

  let body: unknown;

  try {
    body = await readJsonBody(request, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return createJsonRpcErrorResponse(
        null,
        -32600,
        "Request body too large",
        413,
        undefined,
        createRateLimitHeaders(rateLimit),
      );
    }

    return createJsonRpcErrorResponse(null, -32700, "Parse error", 400, undefined, createRateLimitHeaders(rateLimit));
  }

  if (Array.isArray(body)) {
    return createJsonRpcErrorResponse(null, -32600, "Batch requests are not supported", 400, undefined, createRateLimitHeaders(rateLimit));
  }

  if (!isJsonRpcRequest(body)) {
    return createJsonRpcErrorResponse(null, -32600, "Invalid request", 400, undefined, createRateLimitHeaders(rateLimit));
  }

  const requestId = body.id ?? null;
  const rateLimitHeaders = createRateLimitHeaders(rateLimit);

  try {
    switch (body.method) {
      case "initialize":
        return createJsonRpcResultResponse(
          requestId,
          {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: {
              tools: {
                listChanged: false,
              },
            },
            serverInfo: SERVER_INFO,
          },
          rateLimitHeaders,
        );
      case "notifications/initialized":
        return new NextResponse(null, {
          status: 202,
          headers: {
            ...rateLimitHeaders,
            "Cache-Control": "no-store",
          },
        });
      case "ping":
        return createJsonRpcResultResponse(requestId, {}, rateLimitHeaders);
      case "tools/list":
        return createJsonRpcResultResponse(
          requestId,
          {
            tools: [
              createSearchToolDefinition(),
              createListModulesToolDefinition(),
              createGetDocToolDefinition(),
            ],
          },
          rateLimitHeaders,
        );
      case "tools/call":
        return await handleToolCall(requestId, body.params, rateLimitHeaders);
      default:
        return createJsonRpcErrorResponse(
          requestId,
          -32601,
          `Method not found: ${body.method}`,
          404,
          undefined,
          rateLimitHeaders,
        );
    }
  } catch (error) {
    if (error instanceof ServerBusyError) {
      return createJsonRpcErrorResponse(
        requestId,
        -32001,
        "Search server is busy, try again later",
        503,
        undefined,
        rateLimitHeaders,
      );
    }

    console.error("MCP request error:", error);
    return createJsonRpcErrorResponse(
      requestId,
      -32603,
      "Internal error",
      500,
      undefined,
      rateLimitHeaders,
    );
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      Allow: "GET, POST, OPTIONS",
      "Cache-Control": "no-store",
    },
  });
}

async function handleToolCall(
  requestId: string | number | null,
  params: unknown,
  rateLimitHeaders: Record<string, string>,
) {
  const toolCall =
    params && typeof params === "object" && !Array.isArray(params)
      ? (params as Record<string, unknown>)
      : null;
  const name = typeof toolCall?.name === "string" ? toolCall.name : "";

  if (!TOOL_NAMES.includes(name)) {
    return createJsonRpcErrorResponse(
      requestId,
      -32602,
      `Unsupported tool: ${name || "(empty)"}`,
      400,
      undefined,
      rateLimitHeaders,
    );
  }

  const rawArguments =
    toolCall?.arguments && typeof toolCall.arguments === "object" && !Array.isArray(toolCall.arguments)
      ? (toolCall.arguments as Record<string, unknown>)
      : toolCall?.args && typeof toolCall.args === "object" && !Array.isArray(toolCall.args)
        ? (toolCall.args as Record<string, unknown>)
        : {};

  switch (name) {
    case SEARCH_TOOL_NAME:
      return handleSearchTool(requestId, rawArguments, rateLimitHeaders);
    case LIST_MODULES_TOOL_NAME:
      return handleListModulesTool(requestId, rawArguments, rateLimitHeaders);
    case GET_DOC_TOOL_NAME:
      return handleGetDocTool(requestId, rawArguments, rateLimitHeaders);
    default:
      // TOOL_NAMES 已校验，理论上到不了这里
      return createJsonRpcErrorResponse(
        requestId,
        -32601,
        "Method not found",
        404,
        undefined,
        rateLimitHeaders,
      );
  }
}

async function handleSearchTool(
  requestId: string | number | null,
  args: Record<string, unknown>,
  rateLimitHeaders: Record<string, string>,
) {
  const query = typeof args.query === "string" ? args.query.trim() : "";
  // locale 是搜索索引缓存的 key，必须过白名单形态校验，防止任意值撑爆缓存
  const locale = sanitizeLocale(args.locale);
  const limitValue = typeof args.limit === "number" ? args.limit : Number(args.limit);
  const limit = Number.isFinite(limitValue) ? Math.min(Math.max(Math.trunc(limitValue), 1), 20) : 8;

  if (!query) {
    return createJsonRpcErrorResponse(
      requestId,
      -32602,
      "Missing required argument: query",
      400,
      undefined,
      rateLimitHeaders,
    );
  }

  if (query.length > 200) {
    return createJsonRpcErrorResponse(
      requestId,
      -32602,
      "Query is too long",
      400,
      undefined,
      rateLimitHeaders,
    );
  }

  const results = await runSearchTask(() => searchDocs({ query, locale, limit }));

  return createToolResultResponse(
    requestId,
    { query, locale, count: results.length, results },
    rateLimitHeaders,
  );
}

async function handleListModulesTool(
  requestId: string | number | null,
  args: Record<string, unknown>,
  rateLimitHeaders: Record<string, string>,
) {
  const locale = sanitizeLocale(args.locale);
  const catalog = await runDocReadTask(() => buildDocCatalogIndex(locale));
  return createToolResultResponse(requestId, catalog, rateLimitHeaders);
}

async function handleGetDocTool(
  requestId: string | number | null,
  args: Record<string, unknown>,
  rateLimitHeaders: Record<string, string>,
) {
  const doc = await runDocReadTask(() =>
    resolveDoc({
      path: args.path,
      moduleId: args.moduleId,
      slug: args.slug,
      locale: args.locale,
    }),
  );

  if (!doc) {
    return createJsonRpcErrorResponse(
      requestId,
      -32602,
      "Document not found. Provide a valid path, or moduleId + slug. Use list_modules to discover them.",
      404,
      undefined,
      rateLimitHeaders,
    );
  }

  return createToolResultResponse(requestId, formatDocContent(doc), rateLimitHeaders);
}

function createToolResultResponse(
  id: string | number | null,
  payload: unknown,
  headers: Record<string, string>,
) {
  return createJsonRpcResultResponse(
    id,
    {
      content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
      structuredContent: payload,
    },
    headers,
  );
}

function validateAuth(request: NextRequest) {
  const token = process.env.MCP_AUTH_TOKEN;
  if (!token) {
    return null;
  }

  const authorization = request.headers.get("authorization") ?? "";
  // 恒定时间比较：避免通过响应耗时逐字符猜出 token
  if (safeEqual(authorization, `Bearer ${token}`)) {
    return null;
  }

  return NextResponse.json(
    {
      jsonrpc: "2.0",
      error: {
        code: -32003,
        message: "Unauthorized",
      },
      id: null,
    },
    {
      status: 401,
      headers: {
        "Cache-Control": "no-store",
        "WWW-Authenticate": 'Bearer realm="mcp"',
      },
    },
  );
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function createSearchToolDefinition() {
  return {
    name: SEARCH_TOOL_NAME,
    title: "Search documentation",
    description: "Search the mounted docs content and return the most relevant documents.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Keyword or phrase to search for.",
        },
        locale: {
          type: "string",
          description: "Locale code, default is zh.",
          default: "zh",
        },
        limit: {
          type: "integer",
          description: "Maximum number of results to return, 1-20.",
          minimum: 1,
          maximum: 20,
          default: 8,
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  };
}

function createListModulesToolDefinition() {
  return {
    name: LIST_MODULES_TOOL_NAME,
    title: "List documentation modules",
    description:
      "List all documentation modules with their document titles and paths. Use this to discover documents before calling get_doc.",
    inputSchema: {
      type: "object",
      properties: {
        locale: {
          type: "string",
          description: "Locale code used to build document paths, default is zh.",
          default: "zh",
        },
      },
      additionalProperties: false,
    },
  };
}

function createGetDocToolDefinition() {
  return {
    name: GET_DOC_TOOL_NAME,
    title: "Read a documentation page",
    description:
      "Read the full Markdown content of one documentation page. Provide either path (e.g. /zh/kubernetes/xxx) or moduleId + slug. Content is truncated when very long.",
    inputSchema: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Full document path, e.g. /zh/kubernetes/installation/xxx.",
        },
        moduleId: {
          type: "string",
          description: "Module id, e.g. kubernetes. Use together with slug.",
        },
        slug: {
          type: "string",
          description: "Document slug inside the module. Use together with moduleId.",
        },
        locale: {
          type: "string",
          description: "Locale code, default is zh. Only used when path is omitted.",
          default: "zh",
        },
      },
      additionalProperties: false,
    },
  };
}

function isJsonRpcRequest(value: unknown): value is {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
} {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;
  return record.jsonrpc === "2.0" && typeof record.method === "string";
}

function createJsonRpcResultResponse(
  id: string | number | null,
  result: unknown,
  headers?: Record<string, string>,
) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id,
      result,
    },
    {
      headers: {
        ...headers,
        "Cache-Control": "no-store",
      },
    },
  );
}

function createJsonRpcErrorResponse(
  id: string | number | null,
  code: number,
  message: string,
  status: number,
  data?: unknown,
  headers?: Record<string, string>,
) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id,
      error: {
        code,
        message,
        ...(data === undefined ? {} : { data }),
      },
    },
    {
      status,
      headers: {
        ...headers,
        "Cache-Control": "no-store",
      },
    },
  );
}