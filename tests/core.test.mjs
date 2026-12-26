import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitReferences,
  parseReference,
  normalizeTitle,
  titleSimilarity,
  formatGbt7714,
  makeCandidate,
  verifyReference,
  lookupDoi,
  searchWorks,
} from '../src/core.js';

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

const NATURE = {
  DOI: '10.1038/nature14539',
  title: ['Deep <i>learning</i>'],
  author: [
    { given: 'Yann', family: 'LeCun' },
    { given: 'Yoshua', family: 'Bengio' },
    { given: 'Geoffrey', family: 'Hinton' },
  ],
  issued: { 'date-parts': [[2015, 5, 27]] },
  'container-title': ['Nature'],
  volume: '521',
  issue: '7553',
  page: '436-444',
  type: 'journal-article',
  publisher: 'Springer',
  URL: 'https://doi.org/10.1038/nature14539',
};

const CN = {
  DOI: '10.3788/aosol250454',
  title: ['基于深度学习的单目深度估计方法综述'],
  author: [
    { given: '吴一全', family: 'Wu Yiquan' },
    { given: '谢浩博', family: 'Xie Haobo' },
  ],
  issued: { 'date-parts': [[2025]] },
  'container-title': ['Acta Optica Sinica (Online)'],
  volume: '2',
  issue: '13',
  page: '1305001',
  type: 'journal-article',
  URL: 'https://doi.org/10.3788/aosol250454',
};

test('splitReferences: 编号 + 续行合成一条', () => {
  const list = splitReferences('[1] 甲. 题名[J]. 刊名, 2024.\n[2] 乙. 题名二[J].\n 刊名, 2025.\n[3] 丙.');
  assert.equal(list.length, 3);
  assert.match(list[1], /题名二\[J\]\. 刊名, 2025\./);
});

test('splitReferences: 无编号逐行，各自成条', () => {
  const list = splitReferences('甲. 题名一[J]. 刊名, 2024.\n乙. 题名二[M]. 出版社, 2025.');
  assert.equal(list.length, 2);
  assert.equal(splitReferences('   \n ').length, 0);
});

test('parseReference: 中文期刊条目', () => {
  const p = parseReference('吴一全, 谢浩博. 基于深度学习的单目深度估计方法综述[J]. 光学学报, 2025, 45(13): 1305001. DOI: 10.3788/aosol250454.');
  assert.equal(p.title, '基于深度学习的单目深度估计方法综述');
  assert.equal(p.authors, '吴一全, 谢浩博');
  assert.equal(p.year, 2025);
  assert.equal(p.doi, '10.3788/aosol250454');
  assert.equal(p.marker, 'J');
  assert.equal(p.type, 'J');
  assert.equal(p.source, '光学学报');
  assert.equal(p.structured, true);
});

test('parseReference: 英文三条作者 + 编号和全角标点', () => {
  const p = parseReference('[1] LeCun Y, Bengio Y, Hinton G．Deep learning［J］. Nature, 2015, 521(7553): 436-444. DOI: 10.1038/nature14539.');
  assert.equal(p.title, 'Deep learning');
  assert.equal(p.year, 2015);
  assert.equal(p.type, 'J');
  assert.equal(p.doi, '10.1038/nature14539');
});

test('parseReference: [M] [D] [EB/OL] 类型识别', () => {
  assert.equal(parseReference('张三. 人工智能导论[M]. 北京: 高等教育出版社, 2020.').type, 'M');
  assert.equal(parseReference('李四. 某问题研究[D]. 某大学, 2023.').type, 'D');
  const online = parseReference('王五. 在线资料[EB/OL]. https://example.org/data, 2024.');
  assert.equal(online.type, 'EB');
  assert.equal(online.marker, 'EB/OL');
});

test('parseReference: 只有 DOI 的条目', () => {
  const p = parseReference('https://doi.org/10.1038/nature14539');
  assert.equal(p.doi, '10.1038/nature14539');
  assert.equal(p.title, '');
});

test('parseReference: 无类型标识时仍能给出检索题名', () => {
  const p = parseReference('1. Deep learning. Nature, 2015, 521: 436-444. doi:10.1038/nature14539');
  assert.equal(p.structured, false);
  assert.match(p.title, /Deep learning/);
  assert.equal(p.doi, '10.1038/nature14539');
  assert.equal(p.year, 2015);
});

test('normalizeTitle / titleSimilarity', () => {
  assert.equal(normalizeTitle('  Deep  Learning. '), 'deeplearning');
  assert.equal(titleSimilarity('Deep learning', 'DEEP LEARNING!'), 1);
  assert.equal(titleSimilarity('基于深度学习的单目深度估计方法综述', '基于深度学习的单目深度估计方法综述'), 1);
  assert.ok(titleSimilarity('Deep learning', 'Deep learning for computer vision') > 0.75);
  assert.ok(titleSimilarity('人工智能导论', '量子猫料理的拓扑学原理') < 0.3);
  assert.equal(titleSimilarity('', 'Deep learning'), 0);
});

test('makeCandidate: 去 HTML、提年份、展示作者', () => {
  const c = makeCandidate(NATURE, 'Deep learning');
  assert.equal(c.title, 'Deep learning');
  assert.equal(c.year, 2015);
  assert.equal(c.authors, 'Yann LeCun, Yoshua Bengio, Geoffrey Hinton');
  assert.equal(c.container, 'Nature');
  assert.equal(c.marker, 'J');
  assert.equal(c.similarity, 1);
  const cn = makeCandidate(CN, CN.title[0]);
  assert.equal(cn.authors, '吴一全, 谢浩博');
});

test('formatGbt7714: 期刊条目、作者 >3 写“等”、DOI 结尾', () => {
  const out = formatGbt7714(NATURE);
  assert.equal(out, 'LECUN Y, BENGIO Y, HINTON G. Deep learning[J]. Nature, 2015, 521(7553): 436-444. DOI: 10.1038/nature14539.');
  const four = { ...NATURE, author: [...NATURE.author, { given: 'Ada', family: 'Lovelace' }] };
  assert.match(formatGbt7714(four), /^LECUN Y, BENGIO Y, HINTON G, 等\. /);
});

test('lookupDoi: 对 DOI 做 URL 编码并解析 message', async () => {
  let seen = '';
  const r = await lookupDoi('10.1038/nature14539', {
    fetchImpl: async (url) => {
      seen = url;
      return response(200, { message: NATURE });
    },
  });
  assert.equal(r.found, true);
  assert.equal(r.work.DOI, '10.1038/nature14539');
  assert.equal(seen, 'https://api.crossref.org/works/10.1038%2Fnature14539');
});

test('lookupDoi: 404 → notFound；429 → 可读错误', async () => {
  const missing = await lookupDoi('10.9999/not-real', { fetchImpl: async () => response(404, {}) });
  assert.equal(missing.found, false);
  assert.equal(missing.notFound, true);
  await assert.rejects(() => lookupDoi('10.1038/nature14539', { fetchImpl: async () => response(429, {}) }), /限流/);
});

test('searchWorks: 把题名和第一作者放进 query.bibliographic', async () => {
  let seen = '';
  const works = await searchWorks({ title: '基于深度学习的单目深度估计方法综述', authors: '吴一全, 谢浩博' }, {
    fetchImpl: async (url) => {
      seen = url;
      return response(200, { message: { items: [CN] } });
    },
  });
  assert.equal(works.length, 1);
  assert.ok(seen.includes('query.bibliographic='));
  assert.ok(decodeURIComponent(seen).includes('吴一全'));
});

test('verifyReference: DOI 命中 + 题名一致 → verified，并给建议', async () => {
  const r = await verifyReference('LeCun Y, Bengio Y, Hinton G. Deep learning[J]. Nature, 2015, 521(7553): 436-444. DOI: 10.1038/nature14539.', {
    fetchImpl: async (url) => url.includes('/works/10.1038') ? response(200, { message: NATURE }) : response(500, {}),
  });
  assert.equal(r.status, 'verified');
  assert.equal(r.candidate.similarity, 1);
  assert.match(r.suggestion, /^LECUN Y, BENGIO Y, HINTON G\. Deep learning\[J\]\. Nature, 2015, 521\(7553\): 436-444\. DOI: 10\.1038\/nature14539\.$/);
  assert.equal(r.discrepancies.length, 0);
});

test('verifyReference: 年份写错 → warning 而不是 verified', async () => {
  const r = await verifyReference('LeCun Y, Bengio Y, Hinton G. Deep learning[J]. Nature, 2017, 521(7553): 436-444. DOI: 10.1038/nature14539.', {
    fetchImpl: async () => response(200, { message: NATURE }),
  });
  assert.equal(r.status, 'warning');
  assert.equal(r.discrepancies[0].field, 'year');
  assert.match(r.message, /年份/);
});

test('verifyReference: DOI 指向另一篇文献 → mismatch，不给错误建议', async () => {
  const other = { ...NATURE, title: ['Quantum cooking of topological cats'], DOI: '10.1038/other' };
  const r = await verifyReference('张三. 量子猫料理的拓扑学原理[J]. 刊名, 2015. DOI: 10.1038/other.', {
    fetchImpl: async () => response(200, { message: other }),
  });
  assert.ok(['mismatch', 'warning'].includes(r.status));
  assert.ok(r.message.includes('DOI'));
});

test('verifyReference: DOI 查无此号，题名搜索有高度候选 → uncertain + DOI 提示', async () => {
  const r = await verifyReference('吴一全, 谢浩博. 基于深度学习的单目深度估计方法综述[J]. 光学学报, 2025. DOI: 10.9999/wrong.', {
    fetchImpl: async (url) => {
      if (url.includes('/works/10.9999')) return response(404, {});
      return response(200, { message: { items: [CN] } });
    },
  });
  assert.equal(r.status, 'uncertain');
  assert.ok(r.discrepancies.some((d) => d.field === 'doi'));
  assert.equal(r.candidate.doi, CN.DOI);
});

test('verifyReference: 无 DOI + 标题检索高度相似 → likely（不冒充 verified）', async () => {
  const r = await verifyReference('吴一全, 谢浩博. 基于深度学习的单目深度估计方法综述[J]. 光学学报, 2025, 45(13): 1305001.', {
    fetchImpl: async () => response(200, { message: { items: [CN] } }),
  });
  assert.equal(r.status, 'likely');
  assert.match(r.message, /不能算|没有 DOI/);
  assert.match(r.suggestion, /\[J\]/);
});

test('verifyReference: 无候选 → not_found，不编造建议', async () => {
  const r = await verifyReference('张三. 量子猫料理的拓扑学原理[J]. 不存在学报, 2024, 1(1): 1-8.', {
    fetchImpl: async () => response(200, { message: { items: [] } }),
  });
  assert.equal(r.status, 'not_found');
  assert.equal(r.suggestion, null);
  assert.equal(r.candidate, null);
  assert.equal(r.discrepancies.length, 0);
  assert.match(r.message, /不等于造假/);
});

test('verifyReference: 网络异常 → error；空条目 → unreadable', async () => {
  const r = await verifyReference('张三. 某题名[J]. 某刊, 2020.', {
    fetchImpl: async () => { throw new Error('getaddrinfo ENOTFOUND api.crossref.org'); },
  });
  assert.equal(r.status, 'error');
  assert.match(r.message, /查询失败/);
  const empty = await verifyReference('   ');
  assert.equal(empty.status, 'unreadable');
});

test('verifyReference: 429 自动退避重试后成功（最多 2 次重试）', async () => {
  let calls = 0;
  const r = await verifyReference('LeCun Y, Bengio Y, Hinton G. Deep learning[J]. Nature, 2015, 521(7553): 436-444. DOI: 10.1038/nature14539.', {
    retryDelayMs: 1,
    fetchImpl: async () => {
      calls += 1;
      if (calls <= 2) return response(429, {});
      return response(200, { message: NATURE });
    },
  });
  assert.equal(calls, 3);
  assert.equal(r.status, 'verified');
});

test('verifyReference: 429 连续 3 次后如实体面报错，不编造结果', async () => {
  let calls = 0;
  const r = await verifyReference('LeCun Y, Bengio Y, Hinton G. Deep learning[J]. Nature, 2015. DOI: 10.1038/nature14539.', {
    retryDelayMs: 1,
    fetchImpl: async () => { calls += 1; return response(429, {}); },
  });
  assert.equal(calls, 3);
  assert.equal(r.status, 'error');
  assert.equal(r.errorCode, 'RATE_LIMIT');
  assert.match(r.message, /限流/);
});
