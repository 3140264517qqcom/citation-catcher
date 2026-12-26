// 真实 Crossref 冒烟测试：4 条演示文献，联网运行。
// 用法：node tools/network-smoke.mjs
import { verifyReference } from '../src/core.js';

const samples = [
  '吴一全, 谢浩博. 基于深度学习的单目深度估计方法综述[J]. 光学学报, 2025, 45(13): 1305001. DOI: 10.3788/aosol250454.',
  '吴一全, 谢浩博. 基于深度学习的单目深度估计方法综述[J]. 光学学报, 2025, 45(13): 1305001.',
  'LeCun Y, Bengio Y, Hinton G. Deep learning[J]. Nature, 2015, 521(7553): 436-444. DOI: 10.1038/nature14539.',
  '张三. 量子猫料理的拓扑学原理[J]. 不存在学报, 2024, 1(1): 1-8.',
];

let ok = 0;
for (const reference of samples) {
  const started = Date.now();
  const r = await verifyReference(reference);
  console.log('\n' + '─'.repeat(78));
  console.log(`${r.status}  (${Date.now() - started} ms)  ${r.parsed.title}`);
  console.log(`  ${r.message}`);
  if (r.candidate) console.log(`  候选：${r.candidate.title} | ${r.candidate.year ?? '?'} | ${r.candidate.doi ?? 'no DOI'} | sim=${r.candidate.similarity}`);
  if (r.discrepancies?.length) for (const d of r.discrepancies) console.log(`  ! ${d.message}`);
  if (r.suggestion) console.log(`  建议：${r.suggestion}`);
  if (['verified', 'likely', 'warning', 'not_found'].includes(r.status)) ok += 1;
  if (r.status === 'error') process.exitCode = 1;
}
console.log(`\n${ok}/4 条得到了预期类型的结果（联网结果可能随 Crossref 收录变化）。`);
if (ok < 3) process.exitCode = 1;
