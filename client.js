window.__ModuleLoader__.load({
  id: 'dsh-citation-catcher',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useRef, useEffect, useMemo } = React;

    const PANEL_ID = 'citationcatcher';
    const MAX_REFS = 50;
    const API = '/api/citationcatcher/check';
    const SAMPLE = [
      '吴一全, 谢浩博. 基于深度学习的单目深度估计方法综述[J]. 光学学报, 2025, 45(13): 1305001. DOI: 10.3788/aosol250454.',
      '吴一全, 谢浩博. 基于深度学习的单目深度估计方法综述[J]. 光学学报, 2025, 45(13): 1305001.',
      'LeCun Y, Bengio Y, Hinton G. Deep learning[J]. Nature, 2015, 521(7553): 436-444. DOI: 10.1038/nature14539.',
      '张三. 量子猫料理的拓扑学原理[J]. 不存在学报, 2024, 1(1): 1-8.',
    ].join('\n');

    const STATUS = {
      verified: { label: '已核实', tone: 'ok' },
      warning: { label: '有出入', tone: 'warn' },
      likely: { label: '可能匹配', tone: 'info' },
      uncertain: { label: '待确认', tone: 'warn' },
      not_found: { label: '未找到', tone: 'muted' },
      mismatch: { label: 'DOI 不符', tone: 'bad' },
      unreadable: { label: '无法解析', tone: 'muted' },
      error: { label: '查询失败', tone: 'bad' },
      pending: { label: '核对中…', tone: 'muted' },
    };
    const FILTERS = [
      { key: 'all', label: '全部' },
      { key: 'attention', label: '需要关注' },
      { key: 'verified', label: '已核实' },
      { key: 'likely', label: '可能匹配' },
    ];

    const CSS = `
      .cc-page { --cc-ink: var(--dsw-alias-label-primary); --cc-muted: var(--dsw-alias-label-secondary); --cc-line: var(--dsw-alias-border-l1); --cc-strong: var(--dsw-alias-border-l2); --cc-card: var(--dsw-alias-bg-layer-1); --cc-sunk: var(--dsw-alias-bg-layer-2); --cc-brand: var(--dsw-alias-brand-primary); --cc-ok: var(--dsw-alias-state-success-primary); --cc-warn: var(--dsw-alias-state-warn-primary); --cc-bad: var(--dsw-alias-state-error-primary); --cc-idle: var(--dsw-alias-state-idle-primary); color: var(--cc-ink); background: var(--dsw-alias-bg-base); min-height: 100%; overflow: auto; }
      .cc-page * { box-sizing: border-box; }
      .cc-wrap { width: min(100%, 1080px); margin: 0 auto; padding: 32px clamp(16px, 3vw, 36px) 64px; }
      .cc-hero { display: flex; align-items: flex-start; gap: 14px; margin-bottom: 22px; }
      .cc-mark { flex: none; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 14px; color: #1f5f8b; background: color-mix(in srgb, #3b9acb 15%, var(--cc-card)); border: 1px solid color-mix(in srgb, #3b9acb 30%, var(--cc-line)); }
      .cc-eyebrow { color: var(--cc-muted); font-size: 12px; letter-spacing: .11em; font-weight: 650; margin: 2px 0 3px; }
      .cc-hero h1 { margin: 0; font-size: clamp(24px, 2.6vw, 32px); letter-spacing: -.035em; line-height: 1.25; }
      .cc-lede { color: var(--cc-muted); margin: 7px 0 0; font-size: 14px; line-height: 1.65; }
      .cc-card { background: var(--cc-card); border: 1px solid var(--cc-line); border-radius: 16px; padding: clamp(14px, 2vw, 22px); box-shadow: 0 1px 2px color-mix(in srgb, var(--cc-ink) 6%, transparent); }
      .cc-card + .cc-card { margin-top: 14px; }
      .cc-headrow { display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px 14px; margin-bottom: 10px; }
      .cc-label { font-weight: 650; font-size: 15px; }
      .cc-small { color: var(--cc-muted); font-size: 12px; }
      .cc-right { margin-left: auto; }
      .cc-textarea { display: block; width: 100%; min-height: 190px; resize: vertical; line-height: 1.75; font: inherit; font-size: 14px; color: var(--cc-ink); background: var(--dsw-alias-bg-base); border: 1px solid var(--cc-strong); border-radius: 11px; padding: 12px 14px; outline: none; }
      .cc-textarea:focus { border-color: var(--cc-brand); box-shadow: 0 0 0 3px color-mix(in srgb, var(--cc-brand) 18%, transparent); }
      .cc-textarea:disabled { opacity: .7; }
      .cc-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; margin-top: 12px; }
      .cc-btn { appearance: none; font: inherit; font-size: 14px; font-weight: 600; color: var(--cc-ink); border: 1px solid var(--cc-strong); background: var(--cc-card); border-radius: 9px; padding: 7px 14px; cursor: pointer; min-height: 36px; }
      .cc-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--cc-ink) 7%, var(--cc-card)); }
      .cc-btn:focus-visible, .cc-tab:focus-visible, .cc-linkbtn:focus-visible { outline: 2px solid var(--cc-brand); outline-offset: 2px; }
      .cc-btn:disabled { cursor: not-allowed; opacity: .48; }
      .cc-primary { color: var(--dsw-alias-bg-base); background: var(--cc-ink); border-color: transparent; }
      .cc-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--cc-ink) 84%, var(--dsw-alias-bg-base)); }
      .cc-count { margin-left: auto; color: var(--cc-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
      .cc-hint { margin: 12px 0 0; color: var(--cc-muted); font-size: 12px; line-height: 1.7; }
      .cc-steps { display: flex; flex-wrap: wrap; gap: 8px 20px; list-style: none; padding: 0; margin: 14px 0 0; color: var(--cc-muted); font-size: 12px; }
      .cc-steps li { display: flex; align-items: center; gap: 6px; }
      .cc-steps b { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; background: var(--cc-sunk); color: var(--cc-ink); font-size: 11px; }
      .cc-notice { position: sticky; bottom: 12px; z-index: 2; width: fit-content; max-width: 100%; margin: 12px 0 0 auto; color: var(--cc-ink); background: var(--cc-card); border: 1px solid var(--cc-strong); border-radius: 9px; padding: 7px 12px; font-size: 13px; box-shadow: 0 6px 18px color-mix(in srgb, var(--cc-ink) 14%, transparent); }
      .cc-progress { margin: 14px 0 0; }
      .cc-progress-head { display: flex; justify-content: space-between; gap: 12px; color: var(--cc-muted); font-size: 13px; margin-bottom: 7px; }
      .cc-bar { height: 7px; border-radius: 99px; background: var(--cc-sunk); overflow: hidden; }
      .cc-bar > i { display: block; height: 100%; border-radius: inherit; background: var(--cc-brand); transition: width .2s ease; }
      .cc-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(108px, 1fr)); gap: 8px; margin-top: 14px; }
      .cc-stat { border: 1px solid var(--cc-line); border-radius: 11px; padding: 10px 12px; background: var(--cc-card); }
      .cc-stat b { display: block; font-size: 22px; line-height: 1.15; font-variant-numeric: tabular-nums; }
      .cc-stat span { display: block; margin-top: 3px; font-size: 12px; color: var(--cc-muted); }
      .cc-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 22px 0 10px; }
      .cc-tools-title { margin: 0; font-size: 18px; letter-spacing: -.02em; }
      .cc-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-left: auto; }
      .cc-tab { appearance: none; border: 0; background: transparent; color: var(--cc-muted); border-radius: 8px; padding: 6px 10px; font: inherit; font-size: 12px; cursor: pointer; }
      .cc-tab[aria-pressed=true] { color: var(--cc-ink); background: var(--cc-sunk); font-weight: 650; }
      .cc-result { background: var(--cc-card); border: 1px solid var(--cc-line); border-left: 3px solid var(--cc-line); border-radius: 12px; padding: 14px 16px; margin-top: 10px; }
      .cc-tone-ok { border-left-color: var(--cc-ok); }
      .cc-tone-warn { border-left-color: var(--cc-warn); }
      .cc-tone-bad { border-left-color: var(--cc-bad); }
      .cc-tone-info { border-left-color: var(--cc-brand); }
      .cc-tone-muted { border-left-color: var(--cc-idle); }
      .cc-result-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .cc-num { color: var(--cc-muted); font-size: 12px; font-variant-numeric: tabular-nums; margin-right: 2px; }
      .cc-badge { display: inline-flex; align-items: center; border-radius: 99px; padding: 2px 9px; font-size: 12px; font-weight: 650; white-space: nowrap; }
      .cc-badge-ok { color: var(--cc-ok); background: color-mix(in srgb, var(--cc-ok) 14%, transparent); }
      .cc-badge-warn { color: var(--cc-warn); background: color-mix(in srgb, var(--cc-warn) 16%, transparent); }
      .cc-badge-bad { color: var(--cc-bad); background: color-mix(in srgb, var(--cc-bad) 14%, transparent); }
      .cc-badge-info { color: var(--cc-brand); background: color-mix(in srgb, var(--cc-brand) 14%, transparent); }
      .cc-badge-muted { color: var(--cc-muted); background: var(--cc-sunk); }
      .cc-sim { margin-left: auto; font-size: 12px; color: var(--cc-muted); font-variant-numeric: tabular-nums; }
      .cc-original { margin: 10px 0 0; padding: 8px 11px; border-radius: 8px; background: var(--cc-sunk); color: var(--cc-muted); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
      .cc-parsed { margin: 7px 2px 0; font-size: 12px; color: var(--cc-muted); overflow-wrap: anywhere; }
      .cc-match { margin-top: 10px; padding: 10px 12px; border-radius: 9px; border: 1px solid var(--cc-line); }
      .cc-match-title { font-weight: 650; line-height: 1.55; overflow-wrap: anywhere; }
      .cc-match-meta { margin-top: 4px; color: var(--cc-muted); font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }
      .cc-match a { color: var(--cc-brand); text-decoration: none; font-size: 12px; overflow-wrap: anywhere; }
      .cc-match a:hover { text-decoration: underline; }
      .cc-msg { margin: 9px 0 0; color: var(--cc-muted); font-size: 13px; line-height: 1.65; }
      .cc-discs { list-style: none; margin: 9px 0 0; padding: 0; display: grid; gap: 5px; }
      .cc-discs li { color: var(--cc-warn); font-size: 12px; line-height: 1.6; }
      .cc-suggest { margin-top: 10px; border: 1px solid var(--cc-line); border-radius: 9px; background: var(--cc-sunk); padding: 9px 11px; }
      .cc-suggest-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--cc-muted); font-size: 12px; }
      .cc-suggest-text { display: block; margin-top: 5px; color: var(--cc-ink); font-size: 13px; line-height: 1.75; overflow-wrap: anywhere; font-family: inherit; white-space: pre-wrap; }
      .cc-linkbtn { appearance: none; border: 0; background: transparent; color: var(--cc-brand); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; padding: 2px 4px; border-radius: 5px; white-space: nowrap; }
      .cc-linkbtn:hover { text-decoration: underline; }
      .cc-alt { margin-top: 9px; color: var(--cc-muted); font-size: 12px; }
      .cc-alt summary { cursor: pointer; padding: 3px 0; }
      .cc-alt ul { margin: 4px 0 0; padding-left: 18px; display: grid; gap: 5px; }
      .cc-alt li { line-height: 1.55; overflow-wrap: anywhere; }
      .cc-alt a { color: var(--cc-brand); }
      .cc-export { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 14px; }
      .cc-foot { color: var(--cc-muted); font-size: 12px; line-height: 1.75; margin: 16px 0 0; }
      .cc-skeleton { height: 11px; border-radius: 5px; background: var(--cc-sunk); margin-top: 10px; }
      .cc-empty { border: 1px dashed var(--cc-strong); border-radius: 12px; padding: 26px 18px; text-align: center; color: var(--cc-muted); font-size: 13px; line-height: 1.8; margin-top: 10px; }
      @media (max-width: 620px) { .cc-wrap { padding-top: 22px; } .cc-hero { gap: 10px; } .cc-mark { width: 38px; height: 38px; border-radius: 11px; } .cc-sim { margin-left: 0; width: 100%; } .cc-tabs { margin-left: 0; } .cc-toolbar { align-items: flex-start; } }
    `;

    function MarkIcon({ size = 26 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M9 5.5h11.5L27 12v9.5', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M20.5 5.5V12H27', stroke: 'currentColor', strokeWidth: 2.2, strokeLinejoin: 'round' }),
        h('path', { d: 'M12 11.5h5M12 15.5h6', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', opacity: .55 }),
        h('circle', { cx: 23, cy: 23, r: 5.7, stroke: '#b36a22', strokeWidth: 2.4 }),
        h('path', { d: 'm27.2 27.2 3.9 3.9', stroke: '#b36a22', strokeWidth: 2.6, strokeLinecap: 'round' }),
        h('path', { d: 'M21 23.1v3.1', stroke: '#b36a22', strokeWidth: 2.2, strokeLinecap: 'round' })
      );
    }

    function badge(status) {
      const s = STATUS[status] ?? STATUS.error;
      return h('span', { className: `cc-badge cc-badge-${s.tone}` }, s.label);
    }

    function parsedLine(p) {
      if (!p) return '';
      const bits = [];
      if (p.title) bits.push(`识别题名：${p.title}`);
      if (p.authors) bits.push(`作者：${p.authors}`);
      if (p.year) bits.push(`年份：${p.year}`);
      if (p.marker) bits.push(`类型：[${p.marker}]`);
      return bits.join('  ·  ');
    }

    function ResultCard({ item, index, onCopy }) {
      if (item.status === 'pending') {
        return h('article', { className: 'cc-result cc-tone-muted', 'aria-busy': 'true' },
          h('div', { className: 'cc-result-head' }, h('span', { className: 'cc-num' }, String(index + 1).padStart(2, '0')), badge('pending')),
          h('blockquote', { className: 'cc-original' }, item.input),
          h('div', { className: 'cc-skeleton', style: { width: '56%' } }), h('div', { className: 'cc-skeleton', style: { width: '34%' } }));
      }
      const c = item.candidate;
      const p = item.parsed || {};
      const showCandidate = Boolean(c) && !['not_found', 'error', 'unreadable'].includes(item.status);
      return h('article', { className: `cc-result cc-tone-${(STATUS[item.status] ?? STATUS.error).tone}` },
        h('div', { className: 'cc-result-head' },
          h('span', { className: 'cc-num' }, String(index + 1).padStart(2, '0')),
          badge(item.status),
          showCandidate && c.similarity != null && h('span', { className: 'cc-sim' }, `题名相似度 ${Math.round(c.similarity * 100)}%`)),
        h('blockquote', { className: 'cc-original' }, item.input),
        (p.title || p.authors || p.year) && h('div', { className: 'cc-parsed' }, parsedLine(p)),
        showCandidate && h('div', { className: 'cc-match' },
          h('div', { className: 'cc-match-title' }, c.title || '（无题名）'),
          h('div', { className: 'cc-match-meta' }, [c.authors, c.year, c.container].filter(Boolean).join(' · ')),
          c.doi && h('a', { href: c.url || `https://doi.org/${c.doi}`, target: '_blank', rel: 'noopener noreferrer' }, `DOI: ${c.doi} ↗`),
          c.url && !c.doi && h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, '打开 Crossref 记录 ↗')),
        item.discrepancies && item.discrepancies.length > 0 && h('ul', { className: 'cc-discs' }, item.discrepancies.map((d, i) => h('li', { key: i }, `! ${d.message}`))),
        h('p', { className: 'cc-msg' }, item.message),
        item.suggestion && h('div', { className: 'cc-suggest' },
          h('div', { className: 'cc-suggest-top' }, h('span', null, '建议条目 · 按 Crossref 元数据（GB/T 7714 风格）'), h('button', { type: 'button', className: 'cc-linkbtn', onClick: () => onCopy(item.suggestion) }, '复制')),
          h('code', { className: 'cc-suggest-text' }, item.suggestion)),
        item.candidates && item.candidates.length > 0 && h('details', { className: 'cc-alt' },
          h('summary', null, `还有其他 ${item.candidates.length} 个候选项`),
          h('ul', null, item.candidates.map((o, i) => h('li', { key: i },
            `${o.title}${o.year ? `（${o.year}）` : ''}${o.doi ? ' · ' : ''}`,
            o.url ? h('a', { href: o.url, target: '_blank', rel: 'noopener noreferrer' }, o.doi || '打开') : (o.doi || ''))))));
    }

    function csvCell(v) {
      const s = String(v ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    }

    function makeMarkdown(results) {
      const line = (r) => `- ${STATUS[r.status]?.label ?? r.status}｜${r.message || ''}`;
      const parts = ['# 引文捕手 · 核对结果', '', `共 ${results.length} 条。`, ''];
      results.forEach((r, i) => {
        parts.push(`## ${i + 1}. ${STATUS[r.status]?.label ?? r.status}`, '', `> ${r.input || ''}`, '');
        if (r.candidate) {
          const c = r.candidate;
          parts.push(`- 候选：${c.title || ''}（${[c.authors, c.year, c.container].filter(Boolean).join('，')}）`);
          if (c.doi) parts.push(`- DOI：${c.doi}`);
          if (c.similarity != null) parts.push(`- 题名相似度：${Math.round(c.similarity * 100)}%`);
        }
        parts.push(`- 说明：${r.message || ''}`);
        (r.discrepancies || []).forEach((d) => parts.push(`- 注意：${d.message}`));
        if (r.suggestion) parts.push('', '建议条目（按 Crossref 元数据，GB/T 7714 风格）：', '', '```', r.suggestion, '```');
        parts.push('', '');
      });
      parts.push('---', '说明：“未找到”仅表示 Crossref 未检到，不等于造假；“已核实”只表示 DOI 可解析且题名一致。请以期刊官网或原文数据库为准。');
      return parts.join('\n');
    }

    function makeCsv(results) {
      const head = ['序号', '状态', '原文', '原识题名', '原识年份', '原识DOI', '候选题名', '候选作者', '候选年份', '候选来源', '候选DOI', '相似度', '说明', '注意事项', '建议条目'];
      const rows = [head.map(csvCell).join(',')];
      results.forEach((r, i) => {
        const c = r.candidate || {};
        rows.push([
          i + 1, STATUS[r.status]?.label ?? r.status, r.input, r.parsed?.title, r.parsed?.year, r.parsed?.doi,
          c.title, c.authors, c.year, c.container, c.doi, c.similarity,
          r.message, (r.discrepancies || []).map((d) => d.message).join(' '), r.suggestion,
        ].map(csvCell).join(','));
      });
      return `\uFEFF${rows.join('\r\n')}`;
    }

    function Panel() {
      const [text, setText] = useState('');
      const [phase, setPhase] = useState('idle');
      const [results, setResults] = useState([]);
      const [done, setDone] = useState(0);
      const [filter, setFilter] = useState('all');
      const [notice, setNotice] = useState('');
      const runId = useRef(0);

      useEffect(() => {
        if (!notice) return undefined;
        const t = window.setTimeout(() => setNotice(''), 2600);
        return () => window.clearTimeout(t);
      }, [notice]);

      const runnable = text.trim().length > 0 && phase !== 'running';

      const lines = useMemo(() => text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean), [text]);
      const total = results.length;
      const counts = useMemo(() => {
        const c = { verified: 0, warning: 0, likely: 0, uncertain: 0, not_found: 0, mismatch: 0, unreadable: 0, error: 0 };
        for (const r of results) if (Object.hasOwn(c, r.status)) c[r.status] += 1;
        return c;
      }, [results]);

      async function copy(value, label = '已复制') {
        try {
          await navigator.clipboard.writeText(value);
          setNotice(label);
        } catch (error) {
          setNotice('复制失败：浏览器没有给剪贴板权限');
        }
      }

      async function checkOne(reference) {
        const response = await fetch(API, {
          method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ reference }),
        });
        let data = null;
        try { data = await response.json(); } catch { data = null; }
        if (!response.ok || !data || typeof data !== 'object' || data.error) {
          throw new Error(data?.message || data?.error || `HTTP ${response.status}`);
        }
        return data;
      }

      async function run() {
        if (!runnable) return;
        const all = lines;
        const picked = all.slice(0, MAX_REFS);
        const id = runId.current + 1;
        runId.current = id;
        setPhase('running'); setDone(0); setFilter('all');
        setResults(picked.map((input) => ({ input, status: 'pending', parsed: null, message: '', candidate: null, discrepancies: [], suggestion: null })));
        if (all.length > picked.length) setNotice(`单次最多 ${MAX_REFS} 条，已取前 ${MAX_REFS} 条。可以分批再核对。`);
        let next = 0;
        let completed = 0;
        async function worker() {
          while (true) {
            const i = next; next += 1;
            if (i >= picked.length) return;
            let data;
            try {
              data = await checkOne(picked[i]);
            } catch (error) {
              data = { input: picked[i], status: 'error', message: `查询失败：${String(error?.message || error).slice(0, 240)}`, parsed: null, candidate: null, discrepancies: [], suggestion: null };
            }
            if (runId.current !== id) return;
            setResults((prev) => { const copyArr = prev.slice(); copyArr[i] = data; return copyArr; });
            completed += 1;
            setDone(completed);
            // 串行 + 小间隔：共用出口 IP 时别把 Crossref 的突发限流踩满。
            if (next < picked.length) await new Promise((resolve) => setTimeout(resolve, 250));
          }
        }
        await worker();
        if (runId.current === id) setPhase('done');
      }

      function loadSample() { setText(SAMPLE); setPhase('idle'); setResults([]); setDone(0); setNotice(''); }
      function clearAll() { setText(''); setPhase('idle'); setResults([]); setDone(0); setNotice(''); }

      function downloadCsv() {
        const blob = new Blob([makeCsv(results)], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `引文核对结果-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a); a.click(); a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

      const attention = (r) => ['warning', 'uncertain', 'not_found', 'mismatch', 'unreadable', 'error'].includes(r.status);
      const visible = results
        .map((r, index) => ({ r, index }))
        .filter(({ r }) => filter === 'all' ? true : filter === 'attention' ? attention(r) : r.status === filter);
      const finished = results.filter((r) => r.status !== 'pending').length;
      const pct = total ? Math.round((finished / total) * 100) : 0;
      const badgeCounts = [['verified', '已核实'], ['likely', '可能匹配'], ['warning', '有出入'], ['uncertain', '待确认'], ['not_found', '未找到'], ['error', '查询失败']];

      return h('div', { className: 'cc-page', role: 'region', 'aria-labelledby': 'cc-title' },
        h('style', null, CSS),
        h('div', { className: 'cc-wrap' },
          h('header', { className: 'cc-hero' },
            h('div', { className: 'cc-mark' }, h(MarkIcon, { size: 28 })),
            h('div', null,
              h('div', { className: 'cc-eyebrow' }, 'CITATION CATCHER · 参考文献核对'),
              h('h1', { id: 'cc-title' }, '引文捕手'),
              h('p', { className: 'cc-lede' }, '把参考文献粘进来，逐条向 Crossref 查证：哪条能对上 DOI、哪条只是“可能”、哪条没有检到。'))),
          h('section', { className: 'cc-card', 'aria-label': '粘贴参考文献' },
            h('div', { className: 'cc-headrow' },
              h('label', { htmlFor: 'cc-input', className: 'cc-label' }, '参考文献'),
              h('span', { className: 'cc-small' }, '一行一条 · 建议直接粘贴 [1] [2] 编号的列表')),
            h('textarea', {
              id: 'cc-input', className: 'cc-textarea', value: text, disabled: phase === 'running',
              spellCheck: false, placeholder: '例：\n[1] LeCun Y, Bengio Y, Hinton G. Deep learning[J]. Nature, 2015, 521(7553): 436-444. DOI: 10.1038/nature14539.\n[2] 吴一全, 谢浩博. 基于深度学习的单目深度估计方法综述[J]. 光学学报, 2025, 45(13): 1305001.',
              'aria-describedby': 'cc-hint', onChange: (e) => setText(e.target.value),
            }),
            h('div', { className: 'cc-actions' },
              h('button', { type: 'button', className: 'cc-btn cc-primary', disabled: !runnable, onClick: run }, phase === 'running' ? '核对中…' : '开始核对'),
              h('button', { type: 'button', className: 'cc-btn', disabled: phase === 'running', onClick: loadSample }, '载入示例'),
              h('button', { type: 'button', className: 'cc-btn', disabled: phase === 'running' || text.length === 0, onClick: clearAll }, '清空'),
              h('span', { className: 'cc-count' }, `${lines.length} 条${lines.length > MAX_REFS ? `（本次只核对前 ${MAX_REFS} 条）` : ''}`)),
            h('p', { id: 'cc-hint', className: 'cc-hint' }, `核对时只会把每条文献的题名、第一作者姓氏和 DOI 发给 Crossref 公开 API；输入不会保存到磁盘。单次最多 ${MAX_REFS} 条。`)),
          h('div', { className: 'cc-card' },
            h('ol', { className: 'cc-steps' },
              h('li', null, h('b', null, '1'), '粘贴你的参考文献'),
              h('li', null, h('b', null, '2'), '点“开始核对”等 Crossref 回复'),
              h('li', null, h('b', null, '3'), '看状态、复制建议条目或导出报告')),
            h('p', { className: 'cc-foot' }, '判定规则：填了 DOI 且 DOI 可解析、题名一致 → 已核实；原文与 Crossref 字段有出入 → 有出入/DOI 不符；没 DOI 但题名高度相似的检索结果 → 可能匹配；没找到 → 未找到。',
              h('br'), '“未找到”只表示 Crossref 没检到，不等于造假；中文文献、新论文、会议论文的 Crossref 覆盖率有限，请以期刊官网或原始数据库为准。')),
          phase !== 'idle' && h('section', { 'aria-live': 'polite', 'aria-label': '核对进度' },
            h('div', { className: 'cc-progress' },
              h('div', { className: 'cc-progress-head' },
                h('span', null, phase === 'running' ? `正在核对 ${finished} / ${total} 条…` : `核对完成：共 ${total} 条`),
                h('span', null, `${pct}%`)),
              h('div', { className: 'cc-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': '核对进度' }, h('i', { style: { width: `${pct}%` } }))),
            phase !== 'running' && h('div', { className: 'cc-stats' },
              h('div', { className: 'cc-stat' }, h('b', null, total), h('span', null, '本次条数')),
              badgeCounts.map(([key, label]) => h('div', { className: 'cc-stat', key }, h('b', null, counts[key] || 0), h('span', null, label))))),
          results.length > 0 && h('section', { 'aria-label': '核对结果' },
            h('div', { className: 'cc-toolbar' },
              h('h2', { className: 'cc-tools-title' }, '核对结果'),
              h('div', { className: 'cc-tabs', role: 'group', 'aria-label': '结果筛选' },
                FILTERS.map((f) => h('button', { key: f.key, type: 'button', className: 'cc-tab', 'aria-pressed': filter === f.key, onClick: () => setFilter(f.key) }, f.label)))),
            visible.length === 0 && h('div', { className: 'cc-empty' }, phase === 'running' ? '结果正在回来……' : '这个筛选下没有条目。'),
            visible.map(({ r, index }) => h(ResultCard, { key: index, item: r, index, onCopy: (v) => copy(v, '已复制建议条目') })),
            phase !== 'running' && h('div', { className: 'cc-export' },
              h('button', { type: 'button', className: 'cc-btn', onClick: () => copy(makeMarkdown(results), '已复制 Markdown 报告') }, '复制 Markdown 报告'),
              h('button', { type: 'button', className: 'cc-btn', onClick: downloadCsv }, '下载 CSV'),
              h('span', { className: 'cc-small' }, '导出内容包含原文、状态、候选和建议条目，方便贴回论文或发给导师。'))),
          notice && h('div', { className: 'cc-notice', role: 'status' }, notice),
          h('p', { className: 'cc-foot' }, '引文捕手 v1.0 · 数据来源：Crossref REST API · 本插件不做生成式补全，不存历史，不向第三方发送你的整个文档。')));
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 43, label: '引文捕手',
        }, () => h(MarkIcon, { size: 20 })));
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, Panel));
      },
    };
  },
});
