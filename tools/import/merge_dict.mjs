/*
 * 合并各来源，写成主数据格式。
 *
 *   node tools/import/merge_dict.mjs 解析结果目录 ChiDict目录 ChiDict-raw目录 输出目录   合并到输出目录（如 ../JaDict-raw/dict-new）
 *   node tools/import/merge_dict.mjs --apply 输出目录                                 把输出目录并入 dict/（可再给一个目录代替 dict/，用来试跑）
 *
 * --apply 只补 dict/ 里没有的词条，以及已有词条空着的字段；已有内容一律不动。
 * 人工删掉的词条把 id 记在 dict/removed.txt（每行一个），以后导入就不会再加回来。
 */
import fs from 'node:fs';
import path from 'node:path';

const DICT = process.argv[2] === '--apply' && process.argv[4] ? path.resolve(process.argv[4]) : path.resolve(import.meta.dirname, '../../dict');
const readLines = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean) : []);
const readJ = f => readLines(f).map(l => JSON.parse(l));
const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

/* ---------- 分片：读音第一个假名（清浊不分），文件名用罗马字 ---------- */

const ROWS = { a: 'あぁ', i: 'いぃゐ', u: 'うぅゔ', e: 'えぇゑ', o: 'おぉ', ka: 'かがゕ', ki: 'きぎ', ku: 'くぐ', ke: 'けげゖ', ko: 'こご', sa: 'さざ', shi: 'しじ', su: 'すず', se: 'せぜ', so: 'そぞ', ta: 'ただ', chi: 'ちぢ', tsu: 'つづっ', te: 'てで', to: 'とど', na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の', ha: 'はばぱ', hi: 'ひびぴ', fu: 'ふぶぷ', he: 'へべぺ', ho: 'ほぼぽ', ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も', ya: 'やゃ', yu: 'ゆゅ', yo: 'よょ', ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ', wa: 'わゎを', n: 'ん' };
const SHARD = new Map(Object.entries(ROWS).flatMap(([k, v]) => [...v].map(c => [c, k])));
const shardOf = o => SHARD.get(hira(o.r[0] || o.k)[0]) || 'other';
const readWords = dir => (fs.existsSync(path.join(dir, 'words')) ? fs.readdirSync(path.join(dir, 'words')).filter(f => f.endsWith('.jsonl')).flatMap(f => readJ(path.join(dir, 'words', f))) : []);
const byReading = (a, b) => { const x = hira(a.r[0] || a.k), y = hira(b.r[0] || b.k); return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1; };
function writeWords(dir, list) {
  fs.mkdirSync(path.join(dir, 'words'), { recursive: true });
  for (const f of fs.readdirSync(path.join(dir, 'words'))) if (f.endsWith('.jsonl')) fs.unlinkSync(path.join(dir, 'words', f));
  const g = new Map();
  for (const o of list) { const s = shardOf(o); (g.get(s) || g.set(s, []).get(s)).push(o); }
  for (const [s, l] of g) fs.writeFileSync(path.join(dir, 'words', s + '.jsonl'), l.sort(byReading).map(o => JSON.stringify(o)).join('\n') + '\n');
}
const empty = v => v === undefined || v === null || (Array.isArray(v) && !v.length);

if (process.argv[2] === '--apply') {
  const from = process.argv[3], removed = new Set(readLines(path.join(DICT, 'removed.txt')).map(l => l.split(/\s/)[0]));
  const stat = { 新增: 0, 补字段: 0, 未变: 0, 跳过已删: 0 };
  const merge = (old, nw, key) => {
    const at = new Map(old.map(o => [key(o), o]));
    for (const o of nw) {
      if (removed.has(key(o))) { stat.跳过已删++; continue; }
      const e = at.get(key(o));
      if (!e) { old.push(o); at.set(key(o), o); stat.新增++; continue; }
      let n = 0;
      // 例句的 s 指向义项序号，所以只有相应语种的释义一并补入或本来相同时才补例句
      const had = e.ex;
      for (const f of Object.keys(o)) if (f !== 'ex' && !empty(o[f]) && empty(e[f])) { e[f] = o[f]; n++; }
      if (empty(had) && !empty(o.ex)) {
        const lang = { jawikt: 'ja', zhwikt: 'zh', zhwikt_bot: 'zh', tatoeba: 'en' };
        const ok = o.ex.filter(x => { const l = lang[x.src]; return !l || JSON.stringify(e[l]) === JSON.stringify(o[l]); });
        if (ok.length) { e.ex = ok; n++; }
      }
      stat[n ? '补字段' : '未变']++;
    }
    return old;
  };
  writeWords(DICT, merge(readWords(DICT), readWords(from), o => o.id));
  const file = (n, key) => { const l = merge(readJ(path.join(DICT, n)), readJ(path.join(from, n)), key); fs.writeFileSync(path.join(DICT, n), l.map(o => JSON.stringify(o)).join('\n') + '\n'); };
  file('kanji.jsonl', o => o.k);
  file('en-ja.jsonl', o => [o.en, o.pos, o.gloss].join('\t'));
  // 字形对照表：已有的行不动，只加新的归一化键
  const v = path.join(DICT, 'variants.tsv'), now = readLines(v), keys = new Set(now.map(l => l.split('\t')[0]));
  fs.writeFileSync(v, [...now, ...readLines(path.join(from, 'variants.tsv')).filter(l => !keys.has(l.split('\t')[0]))].join('\n') + '\n');
  console.log(stat);
  process.exit(0);
}

const [src, chidict, chiraw, dest] = process.argv.slice(2);
if (!dest) { console.error('用法见文件开头'); process.exit(1); }
process.env.JADICT_VARIANTS = path.join(src, 'variants.tsv');
const { foldHan, kyujitai } = await import('../norm.mjs');
const { simplify } = await import('../simplify.mjs');
const { lines, add, HAN, KANA } = await import('./wikitext.mjs');
const isKana = s => KANA.test(s);
const stat = {};
const count = (k, n = 1) => { stat[k] = (stat[k] || 0) + n; };

/* ---------- 词条底子：JMdict ---------- */

const words = [], byForm = new Map(), byFold = new Map();
const PRI = { ichi1: 50, news1: 40, spec1: 40, gai1: 30, ichi2: 20, news2: 15, spec2: 15, gai2: 10 };
const priOf = o => (o.pri || []).reduce((n, p) => n + (PRI[p] || (p.startsWith('nf') ? 25 - p.slice(2) / 2 : 0)), 0);
const index = (m, k, o) => { const l = m.get(k); if (!l) m.set(k, [o]); else if (!l.includes(o)) l.push(o); };
const enlist = o => { words.push(o); for (const x of o.norm) { index(byForm, x, o); if (HAN.test(x)) index(byFold, foldHan(x), o); } };
for await (const l of lines(path.join(src, 'jmdict.jsonl'))) { const o = JSON.parse(l); o.ja = []; o.zh = []; enlist(o); }

/* ---------- 把维基词典的词条块对到 JMdict 词条 ---------- */

const V = o => o.pos.some(p => /^v(?!s$)/.test(p)), S = o => o.pos.includes('vs'), A = o => o.pos.some(p => /^adj/.test(p)), N = o => o.pos.some(p => /^n|^pn|^num|^ctr/.test(p));
const fits = (o, pos) => {
  const p = [pos || []].flat().join();
  if (!p) return true;
  if (/動詞(?!.*形容)|动词(?!.*形容)|Verb|[自他](?:五|上|下)/.test(p) && !/形容/.test(p) && (V(o) || S(o))) return true;
  if (/形容|Adjective|形/.test(p) && A(o)) return true;
  if (/名|Noun|代|数|量/.test(p) && N(o)) return true;
  return !/動詞|动词|Verb|形容|名|Noun|Adjective/.test(p);
};
const reads = (o, r) => r.some(x => o.r.some(y => hira(x) === hira(y)));
/** 返回 [词条…]；[] 表示词典里没有这个词；null 表示有几个可能而分不清 */
function match(t, r, k, pos) {
  const best = list => { const fit = list.filter(o => fits(o, pos)); const l = fit.length ? fit : list; return l.length ? [l.reduce((a, b) => (priOf(b) > priOf(a) ? b : a))] : []; };
  if (isKana(t)) {
    if (k?.length) {
      const got = [];
      for (const w of k) { const l = (byForm.get(w) || byFold.get(foldHan(w)) || []).filter(o => reads(o, [t])); for (const o of best(l)) add(got, o); }
      if (got.length) return got;
      if (k.some(w => HAN.test(w))) return [];
    }
    const all = (byForm.get(t) || []).filter(o => reads(o, [t]));
    const own = all.filter(o => isKana(o.k) || o.uk);
    if (own.length) { const l = own.filter(o => fits(o, pos)); return l.length <= 1 || l.every(o => isKana(o.k)) ? best(own) : null; }
    return all.length <= 1 ? all : null;
  }
  let l = byForm.get(t) || [];
  if (!l.length) l = (byFold.get(foldHan(t)) || []).filter(o => r?.length && reads(o, r));
  if (!l.length) return [];
  if (r?.length) { const x = l.filter(o => reads(o, r)); if (x.length) return best(x); if (l.length > 1) return null; return isLoose(l[0], r) ? l : []; }
  return best(l);
}
// 同一写法但读音不同：多半是另一个词，只有读音残缺（混写）时才当成同一个
const isLoose = (o, r) => r.every(x => !isKana(x)) || r.some(x => o.r.some(y => hira(y).startsWith(hira(x)) || hira(x).startsWith(hira(y))));

/* ---------- 新词条的词性：换成 JMdict 的代码 ---------- */

const V5 = { う: 'v5u', く: 'v5k', ぐ: 'v5g', す: 'v5s', つ: 'v5t', ぬ: 'v5n', ぶ: 'v5b', む: 'v5m', る: 'v5r' };
function codes(b, reading) {
  const out = [], end = reading?.at(-1);
  for (const p of (Array.isArray(b.pos) ? b.pos : b.pos ? [b.pos] : [])) {
    if (/固有|专有|Proper/.test(p)) add(out, 'n-pr');
    else if (/[·]|^(名|自|他|自他|形|形动|副|接续?|接头|接尾|感|代|连体|连语|助数?|助动|量|惯|词组)(五|サ|カ|上一|下一|タルト)?$/.test(p)) {
      for (const q of p.split('·')) {
        const vt = /他/.test(q), vi = /自/.test(q);
        if (/^名/.test(q)) add(out, 'n'); else if (/^形动/.test(q)) add(out, /タルト/.test(p) ? 'adj-t' : 'adj-na'); else if (/^形/.test(q)) add(out, 'adj-i'); else if (/^副/.test(q)) add(out, 'adv');
        else if (/^接头/.test(q)) add(out, 'pref'); else if (/^接尾/.test(q)) add(out, 'suf'); else if (/^接/.test(q)) add(out, 'conj'); else if (/^感/.test(q)) add(out, 'int'); else if (/^代/.test(q)) add(out, 'pn'); else if (/^连体/.test(q)) add(out, 'adj-pn'); else if (/^助数|^量/.test(q)) add(out, 'ctr'); else if (/^助动/.test(q)) add(out, 'aux-v'); else if (/^助/.test(q)) add(out, 'prt'); else if (/^惯|^连语|^词组/.test(q)) add(out, 'exp');
        if (vt || vi) { if (/五/.test(q)) add(out, V5[end] || 'v-unspec'); else if (/[上下]一/.test(q)) add(out, 'v1'); else if (/サ/.test(q)) add(out, /する$/.test(reading || '') ? 'vs-s' : 'vs'); else if (/カ/.test(q)) add(out, 'vk'); if (vt) add(out, 'vt'); if (vi) add(out, 'vi'); }
      }
    } else if (/形容動詞|形容动词/.test(p)) add(out, b.cj === 'タルト' ? 'adj-t' : 'adj-na');
    else if (/形容|Adjective/.test(p)) add(out, end === 'い' ? 'adj-i' : 'adj-na');
    else if (/連体|连体|Adnominal/.test(p)) add(out, 'adj-pn'); else if (/副|Adverb/.test(p)) add(out, 'adv'); else if (/感/.test(p) || p === 'Interjection') add(out, 'int'); else if (/接続|接续|Conjunction/.test(p)) add(out, 'conj');
    else if (/助動|助动/.test(p)) add(out, 'aux-v'); else if (/助数|量|Counter/.test(p)) add(out, 'ctr'); else if (/助|Particle/.test(p)) add(out, 'prt'); else if (/接尾|Suffix/.test(p)) add(out, 'suf'); else if (/接頭|接头|Prefix/.test(p)) add(out, 'pref'); else if (/代|Pronoun/.test(p)) add(out, 'pn'); else if (/数|Numeral/.test(p)) add(out, 'num');
    else if (/動詞|动词|Verb/.test(p)) add(out, b.cj === 'サ変' ? 'vs' : /一段/.test(b.cj || '') ? 'v1' : b.cj === '五段' ? V5[end] : /する$/.test(reading || '') ? 'vs-s' : end && end !== 'る' && V5[end] ? V5[end] : /[うくぐすつぬぶむる]$/.test(reading || '') ? 'v-unspec' : 'vs');
    else if (/成句|連語|惯用|Phrase|Proverb|Idiom/.test(p)) add(out, 'exp'); else if (/名|Noun|造語/.test(p)) add(out, 'n');
  }
  if (b.cj === 'サ変') add(out, 'vs'); if (b.cj === 'ダ') add(out, 'adj-na');
  return out.filter(Boolean);
}
const fresh = new Map(); // 写法 → 新词条
function create(b) {
  const kana = isKana(b.t), k = kana && b.k?.length ? b.k[0] : b.t, r = kana ? [b.t] : (b.r || []);
  const reading = r[0] || '';
  const list = fresh.get(k) || fresh.set(k, []).get(k);
  let o = list.find(x => !x.r.length || !r.length || reads(x, r));
  if (!o) {
    const id = 'wikt_' + k + (list.length ? '_' + reading : '');
    o = { id, k, r: [], forms: [], pos: [], pri: [], ja: [], zh: [], en: [], ex: [] };
    list.push(o); count('维基词典新增词条');
  }
  add(o.r, ...r); if (kana && b.k) add(o.forms, ...b.k.slice(1).filter(x => x !== k));
  add(o.pos, ...codes(b, reading));
  return o;
}
const isName = b => { const p = [b.pos].flat().join(); return /固有|专有|Proper/.test(p) || (b.s.length > 0 && b.s.every(s => (s.tag || []).some(t => /姓氏|人名|地名|人名用/.test(t)))); };
// 个别页面残缺的链接、实体和私用区字（\ue835 是“噁”）
const clean = s => s.replace(/&mdash;/g, '——').replace(/&(?:nbsp|emsp|ensp);/g, ' ').replace(/&[a-z]+;/g, '').replace(/\ue835/g, '噁').replace(/^\[([^\[\]|]*)\|/, '').replace(/^((?:（[^）]*）)?)\[(?=[^\[\]]*\]\])/, '$1').replace(/\[\[|\]\]|\|\||[\ue000-\uf8ff]/g, '');
const bare = s => s.replace(/[。．、，,\s（）()「」]/g, '');

/** b 的释义写进 o[lang]，例句写进 o.ex */
function attach(o, b, lang, from) {
  const list = o[lang], known = new Set(list.map(d => bare(d.def)));
  const mine = new Set([o.k, ...o.forms, ...(o.norm || [])]);
  for (const s of b.s) {
    let d = clean(s.def);
    // 几个汉字写法同在一页时，义项前会标明属于哪个写法
    const m = d.match(/^[【（(]([^】）)]{1,24})[】）)]\s*/);
    if (m && (b.k || []).some(x => m[1].split(/[、・,，]/).includes(x))) { if (!m[1].split(/[、・,，]/).some(x => mine.has(x))) continue; d = d.slice(m[0].length); }
    if (!bare(d) || known.has(bare(d))) continue;
    if (lang === 'ja' && [...mine, ...o.r].some(x => bare(d) === x)) continue; // “犬：いぬ。”没有内容
    known.add(bare(d));
    const x = { def: d, src: from };
    const p = [b.pos || []].flat(); if (p.length) x.pos = p;
    if (s.tag?.length) x.tag = s.tag;
    list.push(x);
    for (const e of s.ex || []) if (o.ex.length < 24 && !/<|\[\[|\]\]/.test(typeof e === 'string' ? e : e.ja + (e.zh || ''))) o.ex.push({ ja: clean(typeof e === 'string' ? e : e.ja), ...(e.zh && { zh: clean(e.zh) }), src: from, s: list.length - 1 });
  }
  for (const f of ['syn', 'ant']) if (b[f]) add(o[f] ??= [], ...b[f].map(x => x.replace(/[\[\]]/g, '')).filter(x => x && !mine.has(x) && !o.r.includes(x)));
}

/* ---------- 和和、和汉、补充的和英 ---------- */

const homs = [], trans = [], kanjiJa = new Map(), kanjiZh = new Map();
async function wiki(file, lang) {
  const blocks = [], links = new Map();
  for await (const l of lines(path.join(src, file))) {
    const o = JSON.parse(l);
    if (o.see) for (const t of o.see) (links.get(t) || links.set(t, []).get(t)).push(o.t);
    else if (o.kanji) (lang === 'ja' ? kanjiJa : kanjiZh).set(o.t, o.kanji);
    else if (o.hom) homs.push(o);
    else if (o.tr) trans.push(o);
    else blocks.push(o);
  }
  const per = new Map();
  for (const b of blocks) per.set(b.t, (per.get(b.t) || 0) + 1);
  for (const b of blocks) {
    if (lang === 'en') b.s = b.s.map(([def, tag, only]) => ({ def, ...(tag && { tag: [tag] }), only }));
    // 假名页没写汉字时，用“见某页”的汉字页补上
    if (isKana(b.t) && !b.k?.length && per.get(b.t) === 1 && links.has(b.t)) { const k = links.get(b.t).filter(x => HAN.test(x)); if (k.length) b.k = k; }
    const from = b.src || file.replace('.jsonl', '');
    let to = match(b.t, b.r, b.k, b.pos);
    if (to === null) { count(`${from} 分不清属于哪个词条`); continue; }
    if (to.length && lang !== 'en') b.s = b.s.filter(s => !(s.tag || []).some(t => /^(姓氏|人名)$/.test(t)));
    if (!to.length) {
      if (!b.s.length) continue;
      if (isName(b)) { count(`${from} 专名未收`); continue; }
      if ([...b.t].length > 20) continue;
      to = [create(b)]; news.add(to[0]);
    } else count(`${from} 对上已有词条`);
    for (const o of to) {
      if (lang === 'en') { if (!o.id.startsWith('jmdict')) attach(o, b, 'en', 'enwikt'); continue; }
      attach(o, b, lang, from);
      if (b.zh) add(o.tz ??= [], ...b.zh.map(simplify));
      if (b.en && news.has(o)) add(o.te ??= [], ...b.en);
    }
  }
}
const news = new Set();
await wiki('jawikt.jsonl', 'ja');
await wiki('zhwikt.jsonl', 'zh');
await wiki('enwikt.jsonl', 'en');
for (const o of news) {
  if (!o.en.length && o.te) o.en.push({ def: o.te.join('; '), src: 'jawikt_tr' });
  delete o.te;
  o.norm = [...new Set([o.k, ...o.forms, ...o.r])]; enlist(o);
}
// 同音词表里的简短释义，只给还没有日语释义的词
for (const { t, hom } of homs) for (const [w, d] of hom) {
  const to = match(w, [t]);
  if (to?.length && !to[0].ja.length && reads(to[0], [t])) { to[0].ja.push({ def: d, src: 'jawikt' }); count('同音词表补的日语释义'); }
}

/* ---------- 译语表：汉语词 ↔ 日语词 ---------- */

const LOOSE = /(?:する|な|の|に|だ)$/;
const find = (w, r) => { const m = match(w, r ? [r] : []); if (m?.length) return m; if (LOOSE.test(w) && [...w].length > 2) return match(w.replace(LOOSE, ''), r ? [r.replace(LOOSE, '')] : []) || []; return []; };
for (const { tr, ja } of trans) for (const [w, r] of ja) for (const o of find(w, r)) add(o.tt ??= [], tr);
for (const o of words) {
  const old = o.zh.map(d => d.def).join('；');
  const direct = o.zh.length; // 日文版译语表里的汉语常是单字罗列，已有中文释义就不用
  for (const [f, from] of [['tz', 'jawikt_tr'], ['tt', 'zhwikt_tr']]) {
    if (f === 'tz' && direct) { delete o[f]; continue; }
    const l = (o[f] || []).filter(x => !old.includes(x)).slice(0, 8); delete o[f];
    if (l.length && !o.zh.some(d => d.def === l.join('；'))) { o.zh.push({ def: l.join('；'), src: from }); count(`${from} 译语`); }
  }
}

/* ---------- 英日译词，顺带借同一英文义项下的汉语译词 ---------- */

const enja = new Map();
for await (const l of lines(path.join(src, 'en-ja.jsonl'))) {
  const [en, pos, raw, ja, zh] = JSON.parse(l), gloss = raw.replace(/\s*\(?\{\{.*$/, ''), key = [en, pos, gloss].join('\t');
  const old = enja.get(key);
  if (old) { for (const x of ja) if (!old.ja.some(y => y[0] === x[0])) old.ja.push(x); } else enja.set(key, { en, pos, gloss, ja: ja.map(x => (x[1] && x[1] !== x[0] ? x : [x[0]])) });
  if (!zh.length) continue;
  const z = [...new Set(zh.map(x => simplify(x)).filter(x => HAN.test(x) && [...x].length <= 12))].slice(0, 6);
  for (const [w, r] of ja) for (const o of find(w, r)) if (!o.zh.length && z.length) (o.pv ??= []).push({ def: z.join('；'), src: 'en_pivot', via: gloss ? `${en}: ${gloss}` : en });
}
for (const o of words) if (o.pv) { const seen = new Set(); o.zh = o.pv.filter(d => !seen.has(d.def) && seen.add(d.def)).slice(0, 4); delete o.pv; count('兜底：同一英文义项的汉语译词'); }

/* ---------- 兜底：JMdict 英文释义 → ChiDict 英汉 ---------- */

const enzh = new Map();
for (const f of fs.readdirSync(path.join(chidict, 'en/s'))) for (const [w, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(chidict, 'en/s', f), 'utf8')))) if (v.h) enzh.set(w, v.h.flatMap(h => h[1]));
const own = new Map(); // 汉语词 → 它的英文释义
const pieces = s => s.toLowerCase().replace(/\([^()]*\)/g, ' ').split(/[;,]/).map(x => x.trim().replace(/^(?:to|a|an|the)\s+/, '').replace(/\s+/g, ' ')).filter(x => x.length > 2);
for (const [w, , defs] of JSON.parse(fs.readFileSync(path.join(chiraw, 'english-chinese.json'), 'utf8'))) own.set(w, new Set(defs.flatMap(pieces)));
const KIND = [[/^v|^aux-v/, 'Verb'], [/^adj/, 'Adjective'], [/^adv/, 'Adverb'], [/^n|^pn|^ctr|^num/, 'Noun|Proper noun|Numeral|Pronoun']];
for (const o of words) {
  if (o.zh.length || !o.en.length) continue;
  const same = [...new Set([o.k, ...o.forms].filter(x => HAN.test(x) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(x)).flatMap(x => [simplify(foldHan(x)), simplify(kyujitai(x))]))];
  const got = [];
  o.en.slice(0, 4).forEach((d, i) => {
    const g = [...new Set(pieces(d.def))];
    // 同形词：汉语里有同样写法的词，而且两边的英文释义确有重合（手紙/手纸 之类对不上，不会误收）
    const twin = same.find(w => own.has(w) && g.some(x => own.get(w).has(x)));
    const pos = d.pos || o.pos, kinds = KIND.filter(([re]) => pos.some(p => re.test(p) && p !== 'vs')).map(x => x[1]).join('|').split('|');
    const vote = new Map(); let sure = [], via = '';
    for (const x of g) {
      const s = (enzh.get(x) || []).filter(([p]) => kinds.includes(p));
      const w = new Set(s.flatMap(y => y[2].map(z => z[0])));
      for (const y of w) vote.set(y, (vote.get(y) || 0) + 1);
      if (s.length === 1 && !sure.length && (kinds.includes('Noun') || g.length === 1)) { sure = [...w]; via = x; } // 这个英文词只有一个义项；动词、形容词一词多用的多，只有它是唯一释义时才算
    }
    const agreed = [...vote].filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    const w = [...new Set([...(twin ? [twin] : []), ...agreed, ...(agreed.length ? [] : sure)])].slice(0, 5);
    if (w.length && !got.some(y => y.def === w.join('；'))) got.push({ def: w.join('；'), src: 'en_pivot', via: twin || agreed.length ? g.slice(0, 3).join(', ') : via });
  });
  if (got.length) { o.zh = got; count('兜底：英文释义对应的汉语词'); }
}

/* ---------- 收尾 ---------- */

const ids = new Set(), final = [];
for (const o of words) {
  if (!o.ja.length && !o.zh.length && !o.en.length) continue;
  if (ids.has(o.id)) throw new Error('id 重复 ' + o.id);
  ids.add(o.id);
  const norm = [...o.norm];
  for (const x of [o.k, ...o.forms]) if (HAN.test(x)) add(norm, kyujitai(x), foldHan(x), simplify(x).replace(/[“”]/g, ''));
  const e = { id: o.id, k: o.k, r: o.r, forms: o.forms, pos: o.pos, pri: o.pri };
  for (const f of ['uk', 'inf', 'restr']) if (o[f]) e[f] = o[f];
  Object.assign(e, { ja: o.ja, zh: o.zh, en: o.en, ex: o.ex });
  for (const f of ['syn', 'ant']) if (o[f]?.length) e[f] = o[f];
  e.norm = norm; final.push(e);
}
fs.rmSync(path.join(dest, 'words'), { recursive: true, force: true });
writeWords(dest, final);
fs.writeFileSync(path.join(dest, 'en-ja.jsonl'), [...enja.values()].map(o => JSON.stringify(o)).join('\n') + '\n');
fs.copyFileSync(path.join(src, 'variants.tsv'), path.join(dest, 'variants.tsv'));

/* ---------- 汉字层 ---------- */

const zhChar = new Map();
for (const o of JSON.parse(fs.readFileSync(path.join(chiraw, 'zhwiktionary-chinese.json'), 'utf8'))) if ([...o.k].length === 1) for (const c of [o.t, o.k]) if (!zhChar.has(c) && o.r.length) zhChar.set(c, o.r.flatMap(r => r.s.slice(0, 3).map(s => s[0])).slice(0, 5));
const kanji = readJ(path.join(src, 'kanji.jsonl'));
for (const o of kanji) {
  o.ja = (kanjiJa.get(o.k) || []).slice(0, 6).map(def => ({ def, src: 'jawikt' }));
  const z = kanjiZh.get(o.k), c = [...(o.old || []), o.k, ...(o.trad || []), ...(o.simp || [])].map(x => zhChar.get(x)).find(Boolean);
  // zhwikt 是日语里的字义；zhwikt_zh 是汉语单字的释义，日语用法可能不同
  // 都没有时，用训读词的中文释义代替：握 →（にぎる）握，抓
  const viaKun = () => {
    const l = [];
    for (const x of [...o.kun.map(y => y.replace(/-/g, '')), ...o.on.map(hira)]) {
      const [stem, tail = ''] = x.split('.'), r = stem + tail;
      const w = (byForm.get(o.k + tail) || []).filter(e => reads(e, [r])).flatMap(e => e.zh).find(d => /^zhwikt(_bot)?$/.test(d.src));
      if (w && l.length < 4 && !l.some(d => d.def.endsWith(w.def))) l.push({ def: `（${r}）${w.def}`, src: w.src });
    }
    return l;
  };
  o.zh = z ? z.slice(0, 5).map(def => ({ def, src: 'zhwikt' })) : c ? c.map(def => ({ def, src: 'zhwikt_zh' })) : viaKun();
}
fs.writeFileSync(path.join(dest, 'kanji.jsonl'), kanji.map(o => JSON.stringify(o)).join('\n') + '\n');

const has = f => final.filter(o => o[f].length).length;
console.log(stat);
console.log({ 词条: final.length, 和和: has('ja'), 和汉: has('zh'), '和汉（只有兜底）': final.filter(o => o.zh.length && o.zh.every(d => d.src === 'en_pivot')).length, 和英: has('en'), 三种齐全: final.filter(o => o.ja.length && o.zh.length && o.en.length).length, 英日译词: enja.size, 例句: final.reduce((n, o) => n + o.ex.length, 0), 汉字: kanji.length, 汉字有中文: kanji.filter(o => o.zh.length).length, 汉字有日语: kanji.filter(o => o.ja.length).length });
const common = final.filter(o => o.pri.some(p => /1$/.test(p)));
console.log({ 常用词: common.length, 有日语释义: common.filter(o => o.ja.length).length, 有中文释义: common.filter(o => o.zh.length).length, 中文只有兜底: common.filter(o => o.zh.length && o.zh.every(d => d.src === 'en_pivot')).length });
