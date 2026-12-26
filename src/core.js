/**
 * 引文捕手 · 核心模块
 *
 * 只做三件事：
 *   1. 把一行中文参考文献拆出题名、作者、年份、DOI；
 *   2. 向 Crossref 查询公开元数据（不做任何生成式补全）；
 *   3. 把候选记录整理成一条可复制的人工复核建议。
 *
 * 原则：查不到 ≠ 造假。中文文献在 Crossref 的覆盖不完整，
 * 所以任何 "not_found" 都只表示“Crossref 没检到”，不代表文献不存在。
 */

export const CROSSREF_API = 'https://api.crossref.org';
export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_USER_AGENT = 'CitationCatcher/1.0 (DeepSeek Harness plugin)';
export const MAX_REFERENCES_PER_RUN = 50;

/** 国标文献类型标识 → 中文名 */
export const TYPE_NAMES = {
  J: '期刊论文',
  M: '图书',
  D: '学位论文',
  C: '会议论文',
  N: '报纸',
  P: '专利',
  S: '标准',
  R: '报告',
  G: '汇编',
  A: '析出文献',
  Z: '其他',
  EB: '电子资源',
  DB: '数据库',
  CP: '会议论文集',
};

/** Crossref work.type → 国标标识 */
export const CROSSREF_TYPE_MARKER = {
  'journal-article': 'J',
  'journal issue': 'J',
  'journal-issue': 'J',
  book: 'M',
  monograph: 'M',
  'edited-book': 'M',
  'reference-book': 'M',
  'book-section': 'M',
  'book-part': 'M',
  'book-chapter': 'C',
  'proceedings-article': 'C',
  proceedings: 'C',
  dissertation: 'D',
  report: 'R',
  'report-series': 'R',
  standard: 'S',
  dataset: 'DB',
  'posted-content': 'EB',
  peer_review: 'EB',
};

const NUMBERED = /^\s*(?:\[\s*\d+\s*\]|\(\s*\d+\s*\)|（\s*\d+\s*）|\d+\s*[.、．)）])\s*/;
const TYPE_MARKER = /\[\s*(EB\s*\/\s*OL|[A-Z]{1,2}(?:\s*\/\s*(?:OL|CD|MT))?)\s*\]/i;
const DOI_IN_TEXT = /10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i;

/** 去掉 HTML 标签（Crossref 题名里偶有 <i> 等） */
export function stripTags(value) {
  return String(value ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

/** 题名归一化：全半角、大小写、标点、空白全部抹平，只留心字母数字和汉字。 */
export function normalizeTitle(value) {
  return stripTags(value)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** 中文/英文都可用的题名相似度（字符二元组 Dice + 包含关系）。0..1 */
export function titleSimilarity(a, b) {
  const x = normalizeTitle(a);
  const y = normalizeTitle(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const counts = (s) => {
    const out = new Map();
    if (s.length < 2) {
      out.set(s, 1);
      return out;
    }
    for (let i = 0; i < s.length - 1; i += 1) {
      const gram = s.slice(i, i + 2);
      out.set(gram, (out.get(gram) ?? 0) + 1);
    }
    return out;
  };
  const cx = counts(x);
  const cy = counts(y);
  let hit = 0;
  for (const [gram, n] of cx) hit += Math.min(n, cy.get(gram) ?? 0);
  const dice = (2 * hit) / (x.length + y.length);
  let best = dice;
  const short = x.length <= y.length ? x : y;
  const long = x.length <= y.length ? y : x;
  if (short.length >= 6 && long.includes(short)) {
    // 副标题/多出几个词：承认包含关系，但短题名不能白拿高分
    best = Math.max(best, 0.78 + 0.22 * (short.length / long.length));
  }
  return Math.min(1, Math.max(0, best));
}

/** 把粘贴文本拆成逐条参考文献。支持 [1] / 1. / (1) 编号与无编号逐行两种写法。 */
export function splitReferences(text) {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const hasNumbering = lines.some((line) => NUMBERED.test(line));
  if (!hasNumbering) return lines;
  const out = [];
  for (const line of lines) {
    if (NUMBERED.test(line) || out.length === 0) out.push(line);
    else out[out.length - 1] = `${out[out.length - 1]} ${line}`;
  }
  return out;
}

/** 解析一条参考文献。返回的是“原文里的字段”，不保证是对的。 */
export function parseReference(rawInput) {
  const original = typeof rawInput === 'string' ? rawInput.trim() : '';
  let s = original.normalize('NFKC').replace(/\s+/g, ' ').trim();
  s = s.replace(NUMBERED, '').trim();

  const doiMatch = s.match(DOI_IN_TEXT);
  let doi = doiMatch ? doiMatch[0] : null;
  if (doi) {
    doi = doi.replace(/[.,;:]$/g, '');
    while (doi.endsWith(')') && (doi.match(/\(/g)?.length ?? 0) < (doi.match(/\)/g)?.length ?? 0)) {
      doi = doi.slice(0, -1);
    }
    doi = doi.toLowerCase();
  }

  const markerMatch = s.match(TYPE_MARKER);
  let marker = null;
  let type = null;
  let prefix = s;
  let tail = '';
  if (markerMatch) {
    const whole = markerMatch[0].replace(/[\s\[\]]/g, '').toUpperCase();
    const base = whole.split('/')[0];
    marker = whole;
    type = TYPE_NAMES[base] ? base : 'Z';
    prefix = s.slice(0, markerMatch.index).trim();
    tail = s.slice(markerMatch.index + markerMatch[0].length).trim();
  }

  let authors = '';
  let title = '';
  if (markerMatch) {
    const parts = prefix.split(/\s*[.。]\s*/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      title = parts[parts.length - 1];
      authors = parts.slice(0, -1).join('. ').replace(/[.。\s]+$/, '').trim();
    } else if (parts.length === 1) {
      title = parts[0];
    }
    title = title.replace(/^["“”'‘’《]+|["“”'‘’》]+$/g, '').replace(/[.。]$/, '').trim();
  } else {
    // 没有 [J]/[M] 这类标识：整行去掉 DOI/URL 当检索词，尽量救一把。
    title = s
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/doi\s*[:：]?\s*10\.\S+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.。]$/, '');
    tail = s;
  }

  let year = null;
  const yearSource = markerMatch ? tail : s;
  const ym = yearSource.match(/(?:19|20)\d{2}/) ?? s.match(/(?:19|20)\d{2}/);
  if (ym) year = Number(ym[0]);

  let source = '';
  if (markerMatch) {
    let rest = tail.replace(/^[.。\s]+/, '');
    if (doi) {
      const di = rest.indexOf(doi);
      if (di >= 0) rest = rest.slice(0, di);
    } else {
      const dm = rest.match(DOI_IN_TEXT);
      if (dm?.index !== undefined) rest = rest.slice(0, dm.index);
    }
    rest = rest.replace(/https?:\/\/\S+/g, ' ').trim();
    const yIdx = rest.search(/(?:19|20)\d{2}/);
    if (yIdx > 0) rest = rest.slice(0, yIdx);
    source = rest.split(/[;,，；]/)[0] ?? '';
    source = source.replace(/^[.。:：\s]+|[.。:：\s]+$/g, '').trim();
  }

  return {
    raw: original,
    title: title.slice(0, 600),
    authors,
    year,
    doi,
    marker,
    type,
    source: source.slice(0, 200),
    structured: Boolean(markerMatch),
  };
}

function firstDateYear(part) {
  const v = part?.['date-parts']?.[0]?.[0];
  return Number.isFinite(Number(v)) ? Number(v) : null;
}

/** 从 Crossref work 里取年份（issued 优先，其次 print/online/created）。 */
export function crossrefYear(work) {
  return (
    firstDateYear(work?.issued) ??
    firstDateYear(work?.['published-print']) ??
    firstDateYear(work?.['published-online']) ??
    firstDateYear(work?.created) ??
    null
  );
}

function cjk(value) {
  return /[\u3400-\u9fff]/.test(value);
}

/** 列表展示用：中日韩作者显示原文，拉丁作者显示 "Given Family"。 */
export function displayAuthors(work) {
  const authors = Array.isArray(work?.author) ? work.author : [];
  const names = authors.map((a) => {
    if (a?.name) return String(a.name);
    const given = String(a?.given ?? '').trim();
    const family = String(a?.family ?? '').trim();
    if (cjk(given)) return given;
    if (cjk(family)) return `${family}${given}`;
    return [given, family].filter(Boolean).join(' ').trim();
  }).filter(Boolean);
  if (names.length === 0) return '';
  if (names.length <= 3) return names.join(', ');
  return `${names.slice(0, 3).join(', ')}, 等`;
}

/** GB/T 7714 风格的作者：拉丁姓全大写 + 名首字母；中文保留姓名；超过 3 人写“等”。 */
function gbtAuthors(work) {
  const authors = Array.isArray(work?.author) ? work.author : [];
  const names = authors.map((a) => {
    if (a?.name) return String(a.name);
    const family = String(a?.family ?? '').trim();
    const given = String(a?.given ?? '').trim();
    if (cjk(given)) return given;
    if (cjk(family)) return `${family}${given}`;
    const initials = given
      .replace(/[.\-]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0].toUpperCase())
      .join(' ');
    return `${family.toUpperCase()}${initials ? ` ${initials}` : ''}`.trim();
  }).filter(Boolean);
  if (names.length === 0) return '';
  if (names.length <= 3) return names.join(', ');
  return `${names.slice(0, 3).join(', ')}, 等`;
}

/** 取题名。 */
export function workTitle(work) {
  const t = work?.title;
  if (Array.isArray(t)) return stripTags(t[0] ?? '');
  return stripTags(t ?? '');
}

/** 校验 CID 是否长得像 DOI（只做形状检查）。 */
export function isDoiLike(value) {
  return /^10\.\d{4,9}\/\S+$/.test(String(value ?? '').trim());
}

/** 把 Crossref work 化成界面/测试用的 candidate。 */
export function makeCandidate(work, queryTitle = '') {
  const title = workTitle(work);
  const year = crossrefYear(work);
  const marker = CROSSREF_TYPE_MARKER[String(work?.type ?? '')] ?? null;
  const container = stripTags(Array.isArray(work?.['container-title']) ? work['container-title'][0] : work?.['container-title']) || '';
  const sim = queryTitle ? titleSimilarity(queryTitle, title) : null;
  let url = String(work?.URL ?? '').trim();
  if (!/^https?:\/\//i.test(url)) url = work?.DOI ? `https://doi.org/${work.DOI}` : '';
  return {
    title,
    authors: displayAuthors(work),
    year,
    container,
    volume: String(work?.volume ?? '').trim(),
    issue: String(work?.issue ?? '').trim(),
    page: String(work?.page ?? '').trim(),
    doi: String(work?.DOI ?? '').trim(),
    type: String(work?.type ?? ''),
    marker,
    publisher: String(work?.publisher ?? '').trim(),
    url,
    similarity: sim === null ? null : Number(sim.toFixed(3)),
  };
}

/** 按 Crossref 元数据拼一条 GB/T 7714 风格的建议条目（不是官方校验）。 */
export function formatGbt7714(work) {
  const marker = CROSSREF_TYPE_MARKER[String(work?.type ?? '')] ?? 'Z';
  const title = workTitle(work) || '(无题名)';
  const year = crossrefYear(work);
  const authors = gbtAuthors(work);
  const container = stripTags(Array.isArray(work?.['container-title']) ? work['container-title'][0] : work?.['container-title']);
  const publisher = stripTags(work?.publisher ?? '');
  const volume = String(work?.volume ?? '').trim();
  const issue = String(work?.issue ?? '').trim();
  const page = String(work?.page ?? '').trim();
  const doi = String(work?.DOI ?? '').trim();

  let body;
  if (marker === 'J') {
    const tail = [container, year].filter(Boolean).join(', ');
    let rest = tail;
    if (volume) rest += `, ${volume}${issue ? `(${issue})` : ''}`;
    else if (issue) rest += `(${issue})`;
    if (page) rest += `: ${page}`;
    body = rest;
  } else if (marker === 'M') {
    body = [publisher, year].filter(Boolean).join(', ');
  } else if (marker === 'C') {
    const where = container || publisher;
    body = [where, year].filter(Boolean).join(', ');
    if (page) body += `: ${page}`;
  } else if (marker === 'D' || marker === 'R') {
    body = [publisher, year].filter(Boolean).join(', ');
  } else {
    body = [container || publisher, year].filter(Boolean).join(', ');
  }

  let out = `${authors ? `${authors}. ` : ''}${title}[${marker}]`;
  if (body) out += `. ${body}`;
  out = out.replace(/\s+\./g, '.').replace(/\.\s*\./g, '.');
  out = out.replace(/\.+$/, '');
  if (doi) out += `. DOI: ${doi}`;
  out += '.';
  return out;
}

/** 把各种网络错误人话化。 */
export function describeError(error) {
  const name = error?.name ?? '';
  if (name === 'AbortError' || name === 'TimeoutError') return '请求超时（Crossref 没有及时回复）';
  const msg = String(error?.message ?? error ?? '').slice(0, 200);
  return msg || '网络错误';
}

/** 可注入的 sleep（测试里可以直接传 0 延迟）。 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Crossref 会按来源 IP 突发限流（429）。这里对“限流”做指数退避重试，
 * 其它错误（404/AUTH/超时）不重试。测试可以传 retryDelayMs: 0 / maxRetries。
 */
export async function withRateLimitRetry(operation, options = {}) {
  const maxRetries = Number.isInteger(options.maxRetries) ? Math.max(0, Math.min(5, options.maxRetries)) : 2;
  const baseDelay = Number.isFinite(options.retryDelayMs) ? Math.max(0, options.retryDelayMs) : 1200;
  let retries = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      if (error?.code !== 'RATE_LIMIT' || retries >= maxRetries) throw error;
      const jitter = Math.floor(Math.random() * Math.max(1, baseDelay * 0.25));
      await sleep(baseDelay * (2 ** retries) + jitter);
      retries += 1;
    }
  }
}

/**
 * 发一个带超时的 JSON 请求。fetchImpl 可注入，便于测试。
 * @returns {Promise<{ok:boolean,status:number,data:any,error?:string}>}
 */
async function jsonRequest(fetchImpl, url, { timeoutMs = DEFAULT_TIMEOUT_MS, userAgent = DEFAULT_USER_AGENT, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': userAgent },
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: Boolean(res.ok), status: Number(res.status), data };
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

/** 按 DOI 查 Crossref。返回 {found, notFound, work}；网络错误会 throw。 */
export async function lookupDoi(doi, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const clean = String(doi ?? '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  if (!isDoiLike(clean)) return { found: false, notFound: true, invalid: true };
  const url = `${options.apiBase ?? CROSSREF_API}/works/${encodeURIComponent(clean)}`;
  const res = await jsonRequest(fetchImpl, url, options);
  if (res.status === 404) return { found: false, notFound: true };
  if (!res.ok) {
    if (res.status === 429) throw Object.assign(new Error('Crossref 限流了（HTTP 429），请稍后再试'), { code: 'RATE_LIMIT' });
    throw new Error(`Crossref 返回 HTTP ${res.status}`);
  }
  const work = res.data?.message;
  if (!work || typeof work !== 'object') throw new Error('Crossref 返回了无法解析的数据');
  return { found: true, work };
}

/** 按题名+作者做 Crossref 书目检索，返回最多 5 条 work。 */
export async function searchWorks(parsedOrTitle, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const parsed = typeof parsedOrTitle === 'string' ? { title: parsedOrTitle, authors: '' } : parsedOrTitle;
  const title = String(parsed?.title ?? '').trim();
  if (!title) return [];
  let query = title;
  // 作者姓氏能帮检索消歧（不带整段作者串，避免把格式标点带进查询）
  if (parsed?.authors) {
    const first = String(parsed.authors).split(/[,，;；]/)[0].trim();
    if (first && first.length <= 40) query = `${title} ${first}`;
  }
  const url = `${options.apiBase ?? CROSSREF_API}/works?query.bibliographic=${encodeURIComponent(query)}&rows=5&select=DOI,title,author,issued,container-title,volume,issue,page,type,publisher,URL`;
  const res = await jsonRequest(fetchImpl, url, options);
  if (res.status === 429) throw Object.assign(new Error('Crossref 限流了（HTTP 429），请稍后再试'), { code: 'RATE_LIMIT' });
  if (!res.ok) throw new Error(`Crossref 返回 HTTP ${res.status}`);
  return Array.isArray(res.data?.message?.items) ? res.data.message.items : [];
}

/**
 * 核对一条参考文献。
 * @param {string} reference
 * @param {{fetchImpl?: Function, timeoutMs?: number, userAgent?: string, apiBase?: string, signal?: AbortSignal}} [options]
 */
export async function verifyReference(reference, options = {}) {
  const parsed = parseReference(reference);
  const checkedAt = new Date().toISOString();
  const base = {
    input: parsed.raw || String(reference ?? '').trim(),
    parsed,
    checkedAt,
    source: 'crossref',
    status: 'error',
    message: '',
    candidate: null,
    candidates: [],
    discrepancies: [],
    suggestion: null,
  };
  if (!parsed.title && !parsed.doi) {
    return { ...base, status: 'unreadable', message: '没有解析出题名或 DOI：请贴完整的一条参考文献，例如：作者. 题名[J]. 刊名, 2025, 1(1): 1-8.' };
  }

  let doiWork = null;
  let doiMissing = false;
  let doiLookupFailed = null;
  let top = null;
  let candidates = [];
  const rawByCandidate = new WeakMap();

  try {
    if (parsed.doi) {
      const lookup = await withRateLimitRetry(() => lookupDoi(parsed.doi, options), options);
      if (lookup.found) doiWork = lookup.work;
      else doiMissing = true;
    }

    if (doiWork) {
      top = makeCandidate(doiWork, parsed.title);
      rawByCandidate.set(top, doiWork);
      candidates = [top];
    } else if (parsed.title) {
      const items = await withRateLimitRetry(() => searchWorks(parsed, options), options);
      candidates = items
        .map((w) => {
          const c = makeCandidate(w, parsed.title);
          rawByCandidate.set(c, w);
          return c;
        })
        .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
      top = candidates[0] ?? null;
    }

    const discrepancies = [];
    if (doiMissing) {
      discrepancies.push({
        field: 'doi',
        message: `原条目的 DOI（${parsed.doi}）在 Crossref 查不到，可能写错或未注册。`,
      });
    }
    const topSim = top?.similarity ?? 0;
    const topRelevant = Boolean(doiWork) || topSim >= 0.62;
    if (topRelevant && top?.year && parsed.year && top.year !== parsed.year) {
      discrepancies.push({
        field: 'year',
        original: parsed.year,
        matched: top.year,
        message: `年份不一致：原文 ${parsed.year}，Crossref ${top.year}。`,
      });
    }

    let status = 'not_found';
    let message = 'Crossref 没有找到足够相似的记录。中文文献 / 新论文可能未被收录；未找到不等于造假，请以原文数据库为准。';

    if (doiWork) {
      const sim = top?.similarity;
      if (sim !== null && sim < 0.55) {
        status = 'mismatch';
        message = 'DOI 能查到文献，但它的题名与原文明显不同：很可能 DOI 填错了。';
        discrepancies.push({ field: 'title', message: `DOI 指向的题名：“${top?.title ?? ''}”` });
      } else if (sim !== null && sim < 0.86) {
        status = 'warning';
        if (!discrepancies.some((d) => d.field === 'title')) {
          discrepancies.push({
            field: 'title',
            message: `题名有差异：原文“${parsed.title}” ↔ Crossref“${top?.title ?? ''}”。`,
          });
        }
        message = `DOI 查询成功，但题名相似度只有 ${Math.round(sim * 100)}%，请核对下列字段。`;
      } else if (discrepancies.length) {
        status = 'warning';
        message = `DOI 查询成功，但原文与 Crossref 记录有出入：${discrepancies.map((d) => d.message).join(' ')}`;
      } else {
        status = 'verified';
        message = sim === null ? 'DOI 查询成功。' : 'DOI 查询成功，题名与原文一致。';
      }
    } else if (top) {
      const sim = top.similarity ?? 0;
      if (sim >= 0.86) {
        status = doiMissing ? 'uncertain' : 'likely';
        message = doiMissing
          ? '填写的 DOI 查不到；题名检索到了高度相似的文献，请确认是否同一条。'
          : '题名检索到高度相似的文献，但原文没有 DOI，不能算“已核实”。';
      } else if (sim >= 0.62) {
        status = 'uncertain';
        message = '找到相似的候选，相似度不足以确认，请人工对照题名/作者/年份。';
      } else {
        status = 'not_found';
      }
    } else if (doiMissing) {
      status = 'not_found';
    }

    // 没 DOI 的“可能匹配”若有年份差异，降为待确认
    if (status === 'likely' && discrepancies.length) status = 'uncertain';

    const others = candidates
      .filter((c) => c !== top && (c.similarity ?? 0) >= 0.55)
      .slice(0, 3)
      .map((c) => ({
        title: c.title,
        authors: c.authors,
        year: c.year,
        container: c.container,
        doi: c.doi,
        similarity: c.similarity,
        url: c.url,
      }));

    const topWork = top ? rawByCandidate.get(top) : null;
    const suggestion = topWork && ['verified', 'warning', 'likely', 'uncertain'].includes(status)
      ? formatGbt7714(topWork)
      : null;

    return {
      ...base,
      status,
      message,
      candidate: top ?? null,
      candidates: others,
      discrepancies,
      suggestion,
      doiLookupFailed,
    };
  } catch (error) {
    return {
      ...base,
      status: 'error',
      message: `查询失败：${describeError(error)}。可以稍后重试，或检查网络（api.crossref.org）。`,
      errorCode: error?.code ?? null,
    };
  }
}
