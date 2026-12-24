/*
 * KANJIDIC2 + Unihan + ChiDict 拼音 → 汉字层和字形对照表
 *   node tools/import/parse_kanjidic.mjs kanjidic2.xml.gz Unihan目录 ChiDict目录 输出目录
 * 输出 kanji.jsonl 和 variants.tsv
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { map as T2S } from '../simplify.mjs';
import { add } from './wikitext.mjs';

const [src, unihan, chidict, dest] = process.argv.slice(2);
if (!dest) { console.error('用法：node tools/import/parse_kanjidic.mjs kanjidic2.xml.gz Unihan目录 ChiDict目录 输出目录'); process.exit(1); }
const read = f => fs.readFileSync(f, 'utf8').split('\n').filter(l => l && l[0] !== '#');
const ch = u => String.fromCodePoint(parseInt(u.slice(2), 16));

/* ---------- Unihan ---------- */

const V = {}, mandarin = new Map();
for (const l of read(path.join(unihan, 'Unihan_Variants.txt'))) {
  const [u, f, v] = l.split('\t');
  (V[f] ??= new Map()).set(ch(u), v.split(' ').map(x => ch(x.split('<')[0])));
}
for (const l of read(path.join(unihan, 'Unihan_Readings.txt'))) {
  const [u, f, v] = l.split('\t');
  if (f === 'kMandarin') mandarin.set(ch(u), v.split(' '));
}

/* ---------- KANJIDIC2 ---------- */

const un = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const xml = zlib.gunzipSync(fs.readFileSync(src)).toString('utf8');
const kanji = new Map();
for (const [, x] of xml.matchAll(/<character>([\s\S]*?)<\/character>/g)) {
  const one = re => (x.match(re) || [])[1], many = re => [...x.matchAll(re)].map(m => un(m[1]));
  const o = {
    k: one(/<literal>(.*?)</),
    on: many(/r_type="ja_on"[^>]*>(.*?)</g), kun: many(/r_type="ja_kun"[^>]*>(.*?)</g), nanori: many(/<nanori>(.*?)</g),
    rad: +one(/rad_type="classical">(\d+)/), strokes: +one(/<stroke_count>(\d+)/),
  };
  const grade = one(/<grade>(\d+)/), jlpt = one(/<jlpt>(\d+)/), freq = one(/<freq>(\d+)/);
  if (grade) o.grade = +grade; // 1–6 小学，8 其余常用，9、10 人名用
  if (jlpt) o.jlpt = +jlpt;    // 2010 年改制前的四级制
  if (freq) o.freq = +freq;
  o.en = many(/<meaning>(.*?)</g);
  kanji.set(o.k, o);
}

/* ---------- 字形对照 ---------- */

// 日本新字体 ↔ 旧字体
const oldOf = new Map(), newOf = new Map();
const pair = (n, o) => { if (n === o) return; add(oldOf.get(n) || oldOf.set(n, []).get(n), o); add(newOf.get(o) || newOf.set(o, []).get(o), n); };
for (const [c, l] of V.kJapaneseOldVariant || []) for (const o of l) pair(c, o);
for (const [c, l] of V.kJapaneseNewVariant || []) for (const n of l) pair(n, c);
const simpOf = c => add([], T2S.get(c), ...(V.kSimplifiedVariant?.get(c) || []).filter(s => s !== c));
const tradOf = new Map();
for (const [c, l] of V.kTraditionalVariant || []) tradOf.set(c, l.filter(t => t !== c));
for (const [t, s] of T2S) add(tradOf.get(s) || tradOf.set(s, []).get(s), t);

// 连成一类的字共用一个归一化键。只用新旧、繁简两种关系；语义异体字太宽，不用来归并
const up = new Map();
const find = c => { let r = c; while (up.has(r)) r = up.get(r); return r; };
const join = (a, b) => { a = find(a); b = find(b); if (a !== b) up.set(b, a); };
const chars = new Set();
const link = (a, b) => { chars.add(a).add(b); join(a, b); };
for (const [n, l] of oldOf) for (const o of l) link(n, o);
for (const [s, l] of tradOf) for (const t of l) link(s, t);
const group = new Map();
for (const c of chars) { const r = find(c); (group.get(r) || group.set(r, []).get(r)).push(c); }
const rank = c => (kanji.get(c)?.freq ?? (kanji.get(c)?.grade ? 3000 : kanji.has(c) ? 5000 : 9000));
const rows = [];
for (const list of group.values()) {
  list.sort((a, b) => rank(a) - rank(b) || a.codePointAt() - b.codePointAt());
  const simp = list.filter(c => tradOf.has(c) && !simpOf(c).length);
  // 键取简体；没有简体的取最常用的字
  const key = simp.sort((a, b) => rank(a) - rank(b))[0] || list[0];
  rows.push([key, list.filter(c => oldOf.has(c)), list.filter(c => newOf.has(c)), list.filter(c => simpOf(c).length), list.filter(c => tradOf.has(c)), list]);
}
rows.sort((a, b) => a[0].codePointAt() - b[0].codePointAt());
fs.writeFileSync(path.join(dest, 'variants.tsv'),
  '# 归一化键\t日本新字体\t日本旧字体\t繁体\t简体\t同类全部字（查询和词头都把这些字换成归一化键再比较）\n' + rows.map(r => r.map(x => Array.isArray(x) ? x.join('') : x).join('\t')).join('\n') + '\n');

/* ---------- 拼音 ---------- */

const plain = s => s.normalize('NFD').replace(/u\u0308/g, 'v').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const toned = new Map(), bare = new Map();
for (const l of read(path.join(chidict, 'dict/chars.jsonl'))) {
  const o = JSON.parse(l), list = [];
  for (const r of o.c?.r || []) for (const p of (r.p || '').split(/[,，、\s]+/)) if (/^[\p{Script=Latin}\u0300-\u036f]+$/u.test(p)) add(list, p.normalize('NFC'));
  if (list.length) toned.set(o.k, list);
}
for (const l of read(path.join(chidict, 'dict/pinyin.tsv'))) { const [c, p] = l.split('\t'); bare.set(c, p.split(' ')); }
let none = 0;
for (const [c, o] of kanji) {
  const old = oldOf.get(c) || [], nw = newOf.get(c) || [];
  // 依次用本字、旧字体、简体的读音；日本自造的新字形没有自己的汉语读音
  const tries = [c, ...old, ...simpOf(c), ...old.flatMap(simpOf), ...nw];
  const olds = old.flatMap(x => toned.get(x) || mandarin.get(x) || []);
  if (olds.length) o.py = add([...olds], ...(toned.get(c) || mandarin.get(c) || [])); // 芸：既是藝(yì)的新字体，又是本字芸(yún)
  else o.py = tries.map(x => toned.get(x)).find(Boolean) || tries.map(x => mandarin.get(x)).find(Boolean) || [];
  o.pyk = add(o.py.map(plain).filter((x, i, a) => a.indexOf(x) === i), ...(bare.get(c) || []));
  if (!o.py.length) none++;
  if (old.length) o.old = old;
  if (nw.length) o.new = nw;
  const s = add([], ...simpOf(c), ...old.flatMap(simpOf)).filter(x => x !== c), t = add([], ...(tradOf.get(c) || [])).filter(x => x !== c);
  if (s.length) o.simp = s;
  if (t.length) o.trad = t;
}
fs.writeFileSync(path.join(dest, 'kanji.jsonl'), [...kanji.values()].map(o => JSON.stringify(o)).join('\n') + '\n');
console.log({ 汉字: kanji.size, 无拼音: none, 新旧字体: oldOf.size, 对照类: rows.length, 超过六字的类: rows.filter(r => r[5].length > 6).map(r => r[5].join('')).join(' ') });
