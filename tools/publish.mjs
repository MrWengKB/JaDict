/*
 * 由主数据 dict/ 生成网站用的 data/。订正都直接改 dict/，再运行：
 *
 *   node tools/publish.mjs
 *   node tools/publish.mjs --without zhwikt_bot     不收某个来源（可写多个，用逗号隔开）
 *
 * 要长期去掉某个来源，写进下面的 EXCLUDE。
 *
 * 生成的文件（词条一律用“行号”指代，即它在 words.txt 里的行，从 0 起）：
 *   index.json    version；notes 按来源（src）列出、要随释义显示的说明；starts、kstarts、estarts 三种分片各自的起点；coverage 覆盖率
 *   words.txt     每行：词头、读音（；隔开，与词头相同则空）、常用程度 0-99、其他写法（；隔开）。按词头排序
 *   s/N.json      词条详情数组，第一条的行号是 starts[N]
 *   zh-ja.json    汉和：归一化的中文词 → [直接译词的行号, 经英文对应的行号]
 *   en/N.json     英和：enKey 处理过的英文 → { w: 按义项的译词, g: 释义正好是它的行号, t: 释义里含有它的行号 }
 *                 w 每项 [原文, 词性, 义项说明, [行号，或词典没有的词 [写法, 读音]]]。第一个键是 estarts[N]
 *   kanji.txt     单字，每行：字、无调拼音、报纸常用度排名（没有则空）
 *   k/N.json      单字详情，第一个字是 kstarts[N]
 *   han.json      fold：每组异体字，第一个字是归一化键；pinyin：中文词用字的无调拼音
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fold, hira, enKey, rows } from './norm.mjs';
import { reading } from './simplify.mjs';

const EXCLUDE = [];
// 网页要随释义显示的来源说明，写进 index.json 的 notes
const NOTES = {
  zhwikt_bot: '此释义由机器人导入中文维基词典，版权不明。',
  en_pivot: '此译词由程序经英文对应得来，仅供参考。',
};

const ROOT = path.resolve(import.meta.dirname, '..');
const DICT = path.join(ROOT, 'dict'), SHARD_CHARS = 45_000;
const HAN = /\p{Script=Han}/u;
const LANGS = ['ja', 'zh', 'en'];
const EX_LANG = { jawikt: 'ja', zhwikt: 'zh', zhwikt_bot: 'zh', tatoeba: 'en' };
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const uniq = a => [...new Set(a)];
const fail = m => { console.error(m); process.exit(1); };

const args = process.argv.slice(2);
if (args.length && (args[0] !== '--without' || args.length !== 2)) fail('用法：node tools/publish.mjs [--without 来源,来源]');
const without = new Set([...EXCLUDE, ...(args[1] || '').split(',').filter(Boolean)]);

function* lines(f) {
  let n = 0;
  for (const l of fs.readFileSync(path.join(DICT, f), 'utf8').split('\n')) {
    n++;
    if (!l) continue;
    const at = `${f}:${n}`;
    let r;
    try { r = JSON.parse(l); } catch (e) { fail(`${at} 格式有误：${e.message}`); }
    yield [r, at];
  }
}

/* ---------- 读入和校验 ---------- */

const words = [], ids = new Map(), seenSrc = new Set();
let dropped = 0, partial = 0;
for (const f of fs.readdirSync(path.join(DICT, 'words')).filter(f => f.endsWith('.jsonl')).sort()) {
  for (const [r, at] of lines('words/' + f)) {
    if (typeof r.id !== 'string' || !r.id || typeof r.k !== 'string' || !r.k) fail(`${at} 缺 id 或词头`);
    if (/[\t\n；]/.test([r.k, ...(r.r || []), ...(r.forms || [])].join(''))) fail(`${at} 词头、读音或写法里有制表符或分号`);
    if (ids.has(r.id)) fail(`${at} id “${r.id}”重复，已见于 ${ids.get(r.id)}`);
    ids.set(r.id, at);
    for (const a of ['r', 'forms', 'pos', 'pri', 'norm', 'ex', ...LANGS]) if (!Array.isArray(r[a] ??= [])) fail(`${at} ${a} 应是数组`);
    for (const a of LANGS) for (const d of r[a]) {
      if (!d.def || !d.src) fail(`${at} ${a} 有一条释义缺 def 或 src`);
      seenSrc.add(d.src);
    }
    for (const x of r.ex) {
      if (!x.ja || !x.src) fail(`${at} 有一条例句缺 ja 或 src`);
      const to = EX_LANG[x.src];
      if (to && x.s !== undefined && !r[to][x.s]) fail(`${at} 例句的义项序号 ${x.s} 不存在`);
    }
    if (without.size) {
      const moved = {};
      for (const a of LANGS) {
        moved[a] = [];
        r[a] = r[a].filter((d, i) => !without.has(d.src) && (moved[a][i] = true));
        let n = 0;
        moved[a] = Array.from(moved[a], v => (v ? n++ : undefined));
      }
      r.ex = r.ex.filter(x => !without.has(x.src));
      for (const x of r.ex) if (EX_LANG[x.src] && x.s !== undefined) { x.s = moved[EX_LANG[x.src]][x.s]; if (x.s === undefined) delete x.s; }
    }
    if (!LANGS.some(a => r[a].length)) {
      if (!without.size) fail(`${at} 没有任何释义`);
      dropped++;
      continue;
    }
    // 维基词典有些读音只标了汉字部分（テレビ映画：えいが），缺了词头里的假名，不能当整词的读音
    if (r.id.startsWith('wikt_')) {
      const runs = hira(r.k).match(/[ぁ-ゔー]+/g) || [];
      const bad = r.r.filter(x => !runs.every(k => hira(x).includes(k)));
      if (bad.length) {
        partial++;
        r.r = r.r.filter(x => !bad.includes(x));
        r.norm = r.norm.filter(x => !bad.includes(x));
      }
    }
    words.push(r);
  }
}
for (const s of without) if (!seenSrc.has(s)) fail(`dict/ 里没有来源 ${s}`);

const WEIGHT = { ichi1: 30, news1: 25, spec1: 25, gai1: 20, ichi2: 10, news2: 10, spec2: 10, gai2: 8 };
const direct = d => d.src !== 'en_pivot';
for (const r of words) {
  let n = 0;
  for (const p of r.pri) n += p.startsWith('nf') ? (49 - p.slice(2)) >> 1 : WEIGHT[p] || 0;
  n += (r.ja.length ? 3 : 0) + (r.zh.some(direct) ? 2 : 0) + (r.en.length ? 2 : 0) + (r.ex.length ? 3 : 0);
  r.n = Math.min(99, n);
}
words.sort((a, b) => cmp(a.k, b.k) || b.n - a.n || cmp(a.id, b.id));

/* ---------- 输出 ---------- */

const out = path.join(ROOT, 'data');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
const hash = crypto.createHash('sha256').update(JSON.stringify(NOTES));
const bytes = {};
function save(name, text) {
  const f = path.join(out, name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
  hash.update(name).update(text);
  const part = name.split('/')[0];
  bytes[part] = (bytes[part] || 0) + Buffer.byteLength(text);
}
/** items：[起点, JSON 文字]；返回各分片的起点 */
function shard(dir, items, open, close) {
  const starts = [];
  let buf = [], size = 0, first;
  const flush = () => {
    if (!buf.length) return;
    save(`${dir}/${starts.length}.json`, open + buf.join(',\n') + close);
    starts.push(first);
    buf = []; size = 0;
  };
  for (const [start, s] of items) {
    if (size && size + s.length > SHARD_CHARS) flush();
    if (!buf.length) first = start;
    buf.push(s); size += s.length;
  }
  flush();
  return starts;
}

// 词条。norm 不输出：网页端用同一套 fold 规则比较；fold 之后仍不同的写法并入“其他写法”
save('words.txt', words.map(r => {
  const base = new Set([r.k, ...r.r].map(fold)), more = [];
  for (const x of [...r.forms, ...r.norm]) if (!base.has(fold(x))) { base.add(fold(x)); more.push(x); }
  const kana = r.r.length === 1 && r.r[0] === r.k ? '' : r.r.join('；');
  return `${r.k}\t${kana}\t${r.n}\t${more.join('；')}`.trimEnd();
}).join('\n'));
const starts = shard('s', words.map((r, i) => {
  const { id, norm, n, ...e } = r;
  for (const k in e) if (Array.isArray(e[k]) && !e[k].length) delete e[k];
  return [i, JSON.stringify(e)];
}), '[', ']');

const byScore = m => [...m].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(x => x[0]);
const put = (map, key, i, score) => {
  let m = map.get(key);
  if (!m) map.set(key, m = new Map());
  if (!(m.get(i) >= score)) m.set(i, score);
};

// 汉和
const zhReal = new Map(), zhPivot = new Map();
words.forEach((r, i) => r.zh.forEach((d, s) => {
  d.def.replace(/[（(〈《【\[][^）)〉》】\]]*[）)〉》】\]]/g, '').split(/[；，、。;,：:／/|“”"！？!?…\s]+/).filter(Boolean).forEach((x, j) => {
    const len = [...x].length;
    if (len > 10 || !HAN.test(x)) return;
    put(direct(d) ? zhReal : zhPivot, fold(x), i, r.n - Math.min(s, 4) * 6 - Math.min(j, 4) * 3);
  });
}));
const zhKeys = uniq([...zhReal.keys(), ...zhPivot.keys()]).sort(cmp);
save('zh-ja.json', '{' + zhKeys.map(k => {
  const a = byScore(zhReal.get(k) || []), b = byScore(zhPivot.get(k) || []).filter(i => !zhReal.get(k)?.has(i));
  return JSON.stringify(k) + ':' + JSON.stringify(b.length ? [a, b] : [a]);
}).join(',\n') + '}');

// 英和
const forms = new Map();
words.forEach((r, i) => { for (const x of uniq([r.k, ...r.forms])) { const l = forms.get(x); if (l) l.push(i); else forms.set(x, [i]); } });
const locate = ([k, kana]) => {
  const l = forms.get(k) || [];
  const same = kana ? l.filter(i => words[i].r.some(x => fold(x) === fold(kana))) : l;
  return same.length ? same.reduce((a, b) => (words[b].n > words[a].n ? b : a)) : null;
};
const enSense = new Map(), enGloss = new Map(), enToken = new Map();
let groups = 0;
for (const [r, at] of lines('en-ja.jsonl')) {
  if (!r.en || !Array.isArray(r.ja) || !r.ja.length || r.ja.some(x => !x[0])) fail(`${at} 缺英文或译词`);
  const k = enKey(r.en);
  if (!k) continue;
  groups++;
  if (!enSense.has(k)) enSense.set(k, []);
  enSense.get(k).push([r.en, r.pos || '', r.gloss || '', uniq(r.ja.map(x => locate(x) ?? JSON.stringify(x))).map(x => (typeof x === 'string' ? JSON.parse(x) : x))]);
}
const STOP = new Set('a an the to of in on at by for from with and or as is be it its that this which one\'s one oneself someone something etc e.g i.e esp not no into up out off'.split(' '));
words.forEach((r, i) => r.en.forEach((d, s) => d.def.replace(/\([^()]*\)/g, ' ').split(';').forEach((x, j) => {
  const k = enKey(x);
  if (!k || !/[a-z]/.test(k)) return;
  const score = r.n - Math.min(s, 4) * 6 - Math.min(j, 4) * 3;
  if (k.length <= 60) put(enGloss, k, i, score);
  const parts = k.split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  if (parts.length > 1) for (const t of new Set(parts)) if (t.length > 1 && !STOP.has(t)) put(enToken, t, i, score - parts.length * 2);
})));
const enKeys = uniq([...enSense.keys(), ...enGloss.keys(), ...enToken.keys()]).sort(cmp);
const estarts = shard('en', enKeys.map(k => {
  const e = {}, g = enGloss.get(k), t = enToken.get(k);
  if (enSense.has(k)) e.w = enSense.get(k);
  if (g) e.g = byScore(g).slice(0, 100);
  const rest = t ? byScore(t).filter(i => !g?.has(i)).slice(0, 60) : [];
  if (rest.length) e.t = rest;
  return Object.keys(e).length ? [k, JSON.stringify(k) + ':' + JSON.stringify(e)] : null;
}).filter(Boolean), '{', '}');

// 单字
const kanji = new Map();
for (const [r, at] of lines('kanji.jsonl')) {
  if (!r.k || [...r.k].length !== 1) fail(`${at} 应是一个字`);
  if (kanji.has(r.k)) fail(`${at} 单字“${r.k}”重复`);
  for (const a of LANGS) if (Array.isArray(r[a])) r[a] = r[a].filter(d => !without.has(d.src));
  kanji.set(r.k, r);
}
const chars = [...kanji.keys()].sort(cmp);
save('kanji.txt', chars.map(c => { const r = kanji.get(c); return `${c}\t${(r.pyk || []).join(' ')}\t${r.freq || ''}`.trimEnd(); }).join('\n'));
const kstarts = shard('k', chars.map(c => {
  const e = { ...kanji.get(c) };
  for (const k in e) if (Array.isArray(e[k]) && !e[k].length) delete e[k];
  return [c, JSON.stringify(c) + ':' + JSON.stringify(e)];
}), '{', '}');

const bare = s => s.normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g, '').normalize('NFC').replace(/ɡ/g, 'g').replace(/ɑ/g, 'a');
const pinyin = {}, silent = [];
for (const c of uniq(zhKeys.flatMap(k => [...k])).filter(c => HAN.test(c)).sort(cmp)) {
  const p = kanji.get(c)?.pyk?.join(' ') || bare(reading.get(c) || '');
  if (p) pinyin[c] = p; else silent.push(c);
}
save('han.json', JSON.stringify({ fold: rows.map(r => r[0] + [...r[5]].filter(c => c !== r[0]).join('')), pinyin }));

const count = f => words.filter(f).length;
const reach = maps => { const s = new Set(); for (const m of maps) for (const v of m.values()) for (const i of v.keys()) s.add(i); return s.size; };
const coverage = {
  words: words.length,
  ja: count(r => r.ja.length),
  zh: count(r => r.zh.some(direct)),
  zhPivotOnly: count(r => r.zh.length && !r.zh.some(direct)),
  en: count(r => r.en.length),
  zhJa: { terms: zhReal.size, pivotOnly: zhKeys.length - zhReal.size, words: reach([zhReal]) },
  enJa: { terms: uniq([...enSense.keys(), ...enGloss.keys()]).length, senses: groups, words: reach([enGloss]) },
  kanji: kanji.size,
};
const version = hash.digest('hex').slice(0, 10);
const total = Object.values(bytes).reduce((a, b) => a + b);
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ version, words: words.length, mb: Math.round(total / 1e6), notes: NOTES, coverage, starts, kstarts, estarts }));

const pct = n => `${n}（${(n / words.length * 100).toFixed(1)}%）`;
console.log(`版本 ${version}，共 ${(total / 1e6).toFixed(1)} MB；分片：词条 ${starts.length}、英和 ${estarts.length}、单字 ${kstarts.length}
词条 ${words.length}${without.size ? `（不收 ${[...without].join('、')}，去掉 ${dropped} 条）` : ''}
和和 ${pct(coverage.ja)}
和汉 ${pct(coverage.zh)}；另有 ${pct(coverage.zhPivotOnly)} 只有经英文对应的参考译词
和英 ${pct(coverage.en)}
汉和 中文词 ${coverage.zhJa.terms} 个，可查到 ${coverage.zhJa.words} 条；另有 ${coverage.zhJa.pivotOnly} 个中文词只经英文对应
英和 英文词语 ${coverage.enJa.terms} 个，可查到 ${coverage.enJa.words} 条；分义项译词 ${groups} 组
单字 ${kanji.size}`);
console.log(`维基词典的读音不完整、没有采用的词条 ${partial} 个`);
console.log('字节：', bytes);
if (silent.length) console.log(`没有拼音的字 ${silent.length} 个：${silent.slice(0, 40).join('')}`);
