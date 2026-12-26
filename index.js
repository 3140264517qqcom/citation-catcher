/**
 * 引文捕手 · Host 入口
 *
 * - webServer 路由：给侧栏面板逐条调用（见 src/host-routes.js）
 * - agent tool `citation_check`：用户也可以直接在对话里让助手核对（不消耗模型生成“文献”，只查 Crossref）
 */
import { registerCitationRoutes } from './src/host-routes.js';
import { splitReferences, verifyReference, MAX_REFERENCES_PER_RUN } from './src/core.js';

export const name = 'dsh-citation-catcher';
export const inject = { tools: true };

const STATUS_TEXT = {
  verified: '已核实',
  warning: '有出入',
  likely: '可能匹配',
  uncertain: '待确认',
  not_found: '未找到',
  mismatch: 'DOI 不符',
  unreadable: '无法解析',
  error: '查询失败',
};

function countStatuses(results) {
  const counts = { verified: 0, warning: 0, likely: 0, uncertain: 0, not_found: 0, mismatch: 0, unreadable: 0, error: 0 };
  for (const r of results) {
    if (Object.hasOwn(counts, r.status)) counts[r.status] += 1;
  }
  return counts;
}

function toToolResult(result, index) {
  const c = result.candidate;
  return {
    index: index + 1,
    status: result.status,
    statusLabel: STATUS_TEXT[result.status] ?? result.status,
    message: result.message,
    input: result.input,
    parsed: {
      title: result.parsed?.title ?? '',
      authors: result.parsed?.authors ?? '',
      year: result.parsed?.year ?? null,
      doi: result.parsed?.doi ?? null,
      marker: result.parsed?.marker ?? null,
    },
    candidate: c ? {
      title: c.title,
      authors: c.authors,
      year: c.year,
      container: c.container,
      doi: c.doi,
      similarity: c.similarity,
      url: c.url,
    } : null,
    discrepancies: result.discrepancies ?? [],
    suggestion: result.suggestion ?? null,
  };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

export function apply(ctx) {
  ctx.inject(['webServer'], (webCtx) => registerCitationRoutes(webCtx));

  ctx.effect(() => ctx.tools.register({
    name: 'citation_check',
    description:
      '逐条核对参考文献是否真实存在。把用户给出的参考文献原文（一行一条，可带 [1] 编号）传给 references；'
      + '会解析题名/作者/年份/DOI，查询 Crossref 公开元数据，返回每条状态、候选文献和 GB/T 7714 风格建议。'
      + '未找到只表示 Crossref 未检到，不等于造假；不要编造未返回的文献或 DOI。',
    parameters: {
      type: 'object',
      properties: {
        references: {
          type: 'string',
          description: `参考文献原文，一行一条，最多 ${MAX_REFERENCES_PER_RUN} 条。`,
        },
      },
      required: ['references'],
      additionalProperties: false,
    },
    execute: async ({ references }) => {
      const list = splitReferences(references);
      if (list.length === 0) return { total: 0, counts: countStatuses([]), results: [], note: '没有可核对的参考文献。' };
      const capped = list.slice(0, MAX_REFERENCES_PER_RUN);
      const results = await mapLimit(capped, 2, (ref) => verifyReference(ref));
      return {
        total: results.length,
        truncated: list.length > capped.length,
        totalInput: list.length,
        counts: countStatuses(results),
        results: results.map(toToolResult),
      };
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
  }));
}
