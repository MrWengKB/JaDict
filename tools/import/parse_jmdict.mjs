/*
 * JMdict（带 Tatoeba 例句的英文版）→ 每行一个词条的 JSONL
 *   node tools/import/parse_jmdict.mjs JMdict_e_examp.gz 输出.jsonl
 */
import fs from 'node:fs';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { add } from './wikitext.mjs';

const [src, dest] = process.argv.slice(2);
if (!dest) { console.error('用法：node tools/import/parse_jmdict.mjs JMdict_e_examp.gz 输出.jsonl'); process.exit(1); }
const un = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const all = (s, t) => [...s.matchAll(new RegExp(`<${t}(?: [^>]*)?>([^<]*)</${t}>`, 'g'))].map(m => un(m[1]));
const codes = (s, t) => all(s, t).map(x => x.replace(/^&|;$/g, ''));
const parts = (s, t) => [...s.matchAll(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`, 'g'))].map(m => m[1]);

const out = fs.createWriteStream(dest), stat = { 词条: 0, 义项: 0, 例句: 0 };
function entry(x) {
  const seq = x.match(/<ent_seq>(\d+)/)[1];
  const K = parts(x, 'k_ele').map(e => ({ t: all(e, 'keb')[0], inf: codes(e, 'ke_inf'), pri: all(e, 'ke_pri') }));
  const R = parts(x, 'r_ele').map(e => ({ t: all(e, 'reb')[0], inf: codes(e, 're_inf'), pri: all(e, 're_pri') }));
  const hidden = e => e.inf.includes('sK') || e.inf.includes('sk'); // 只供检索的写法，不显示
  const k = K.filter(e => !hidden(e)), r = R.filter(e => !hidden(e));
  const kk = k.length ? k : [], rr = r.length ? r : R;
  const o = { id: 'jmdict_' + seq, k: (kk[0] || rr[0]).t, r: rr.map(e => e.t), forms: kk.slice(1).map(e => e.t), pos: [], pri: [] };
  for (const e of [...K, ...R]) add(o.pri, ...e.pri);
  // 非常用写法的说明，如 rK 罕用汉字、oK 旧写法、ateji 当て字
  const inf = {};
  for (const e of [...kk, ...rr]) if (e.inf.length) inf[e.t] = e.inf;
  const restr = {};
  for (const e of parts(x, 'r_ele')) { const l = all(e, 're_restr'); if (l.length) restr[all(e, 'reb')[0]] = l; }
  if (Object.keys(inf).length) o.inf = inf;
  if (Object.keys(restr).length) o.restr = restr;
  o.en = []; o.ex = [];
  let pos = [], uk = 0;
  const senses = parts(x, 'sense');
  senses.forEach((s, i) => {
    const p = codes(s, 'pos'); if (p.length) pos = p;
    add(o.pos, ...pos);
    const misc = codes(s, 'misc'), d = { def: all(s, 'gloss').join('; '), src: 'jmdict', pos };
    if (misc.includes('uk')) uk++;
    const tag = [...codes(s, 'field'), ...codes(s, 'dial'), ...misc.filter(m => m !== 'uk')];
    const note = all(s, 's_inf'), see = all(s, 'xref'), ant = all(s, 'ant'), only = [...all(s, 'stagk'), ...all(s, 'stagr')];
    if (tag.length) d.tag = tag;
    if (note.length) d.note = note.join('; ');
    if (see.length) d.see = see;
    if (ant.length) d.ant = ant;
    if (only.length) d.only = only;
    // 外来语的来源，如 ger: Arbeit；和製英語标 wasei
    const from = [...s.matchAll(/<lsource([^>]*?)(?:\/>|>([^<]*)<)/g)].map(m => `${(m[1].match(/lang="(\w+)"/) || [, 'eng'])[1]}${/ls_wasei="y"/.test(m[1]) ? ' wasei' : ''}: ${un(m[2] || '')}`.replace(/: $/, ''));
    if (from.length) d.from = from;
    o.en.push(d); stat.义项++;
    for (const e of parts(s, 'example')) {
      const t = l => (e.match(new RegExp(`<ex_sent xml:lang="${l}">([^<]*)<`)) || [])[1];
      if (t('jpn')) { o.ex.push({ ja: un(t('jpn')), en: un(t('eng') || ''), src: 'tatoeba', s: i }); stat.例句++; }
    }
  });
  if (uk && uk >= senses.length / 2 && kk.length) o.uk = 1; // 通常写假名
  // 各义项词性都一样时不重复写
  if (o.en.every(d => d.pos.join() === o.pos.join())) for (const d of o.en) delete d.pos;
  o.norm = [...new Set([...K, ...R].map(e => e.t))];
  out.write(JSON.stringify(o) + '\n'); stat.词条++;
}
let buf = null;
for await (const l of readline.createInterface({ input: fs.createReadStream(src).pipe(zlib.createGunzip()) })) {
  if (l === '<entry>') buf = [];
  else if (l === '</entry>') { entry(buf.join('\n')); buf = null; }
  else if (buf) buf.push(l);
}
out.end();
console.log(stat);
