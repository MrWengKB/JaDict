/*
 * 日文版维基词典 → 日语释义（和和）、例句、同反义词，以及译语表里的汉语、英语对应词
 *   node tools/import/parse_jawikt.mjs jawiktionary-….xml 输出.jsonl
 * 每行一种：
 *   {t, r, k, pos, s:[{def, tag, ex}], syn, ant, zh, en}  词条块；t 页名，r 读音，k 汉字写法
 *   {t, see}                                              “见某页”
 *   {t, kanji:[…]}                                        单字的“意義”
 *   {t, hom:[[写法, 释义]]}                                同音词表，只作补缺
 */
import fs from 'node:fs';
import { pages } from './dump.mjs';
import { render, links, strip, HAN, KANA, hira, add, args } from './wikitext.mjs';

const [src, dest] = process.argv.slice(2);
if (!dest) { console.error('用法：node tools/import/parse_jawikt.mjs 数据包.xml 输出.jsonl'); process.exit(1); }
const JA = /^==\s*(?:\{\{(?:L\|)?(?:ja|jpn)\}\}|日本語)\s*(?:\{\{[^}]*\}\})?\s*==[^=\n]*$/gm;
const JCHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

const POS = {
  noun: '名詞', 名詞: '名詞', verb: '動詞', 動詞: '動詞', adjective: '形容詞', 形容詞: '形容詞', adj: '形容詞', adjectivenoun: '形容動詞', 形容動詞: '形容動詞', 'adjectival noun': '形容動詞',
  adverb: '副詞', adv: '副詞', 副詞: '副詞', pronoun: '代名詞', 代名詞: '代名詞', name: '固有名詞', 固有名詞: '固有名詞', 'proper noun': '固有名詞', 人名: '固有名詞', 地名: '固有名詞', idiom: '成句', 成句: '成句', 慣用句: '成句', prov: '成句', ことわざ: '成句', 諺: '成句', 四字熟語: '成句', 故事成語: '成句',
  interjection: '感動詞', interj: '感動詞', 感動詞: '感動詞', conjunction: '接続詞', conj: '接続詞', 接続詞: '接続詞', particle: '助詞', parti: '助詞', 助詞: '助詞', auxverb: '助動詞', 助動詞: '助動詞', 'auxiliary verb': '助動詞',
  suffix: '接尾辞', 接尾辞: '接尾辞', 接尾語: '接尾辞', prefix: '接頭辞', 接頭辞: '接頭辞', 接頭語: '接頭辞', adnominal: '連体詞', 連体詞: '連体詞', 連語: '連語', colloc: '連語', phrase: '連語', 造語成分: '造語成分', numeral: '数詞', num: '数詞', 数詞: '数詞', counter: '助数詞', 助数詞: '助数詞', abbr: '名詞', abbreviation: '名詞',
};
const TAG = {
  dated: '古風', slang: '俗語', Buddhism: '仏教', abbreviation: '略語', abbr: '略語', computing: 'コンピュータ', literary: '文語', music: '音楽', legal: '法律', law: '法律', derogatory: '蔑称', figuratively: '比喩', figurative: '比喩', anatomy: '解剖学', cuisine: '料理', cooking: '料理', food: '食品', mathematics: '数学', education: '教育', 'internet slang': 'ネットスラング',
  baseball: '野球', clothing: '衣類', chemistry: '化学', military: '軍事', physics: '物理学', shogi: '将棋', onomatopoeia: '擬音語・擬態語', astronomy: '天文学', agriculture: '農業', occupation: '職業', linguistics: '言語学', Christianity: 'キリスト教', medicine: '医学', politics: '政治', meteorology: '気象', biology: '生物学', 'by extension': '転じて', geometry: '幾何学', economy: '経済', economics: '経済学',
  sports: 'スポーツ', botany: '植物学', softball: 'ソフトボール', grammar: '文法', sumo: '相撲', geography: '地理', transport: '交通', philosophy: '哲学', pathology: '病理学', Islam: 'イスラム教', transitive: '他動詞', intransitive: '自動詞', nautical: '海事', 'rail transport': '鉄道', colloquial: '口語', archaic: '古語', obsolete: '廃語', historical: '歴史', history: '歴史', rare: '稀', formal: '改まった表現', informal: 'くだけた表現', vulgar: '卑語', dialect: '方言', honorific: '尊敬語', humble: '謙譲語', polite: '丁寧語',
  psychology: '心理学', zoology: '動物学', geology: '地質学', Shinto: '神道', printing: '印刷', finance: '金融', business: 'ビジネス', art: '美術', architecture: '建築', logic: '論理学', statistics: '統計学', religion: '宗教', football: 'サッカー', euphemistic: '婉曲', mahjong: '麻雀', go: '囲碁', card: 'トランプ', engineering: '工学', electronics: '電子工学', mythology: '神話', video: '映像', poetic: '詩語', child: '幼児語', childish: '幼児語', neologism: '新語',
};
const GONE = new Set(['書誌', 'defdate', 'cite book', 'cite journal', 'cite web', 'cite-book', 'cite-web', 'accessdate', '要出典', 'wp', 'wikipedia-s', 'wikipedia', 'topcat', 'anchor', 'r', 'ref', 'senseid', 'xlink', '音声', 'sup', 'ja-sort', 'catlangname', 'topics', 'c', 'refn', '脚注', 'reflist', 'スタブ', 'stub', '全国書誌番号', 'color', '-', 'inf-ja']);
let tags = [], page = '';
const miss = {};
function tmpl({ name, pos, named }) {
  const a = i => pos[i] || '';
  if (GONE.has(name) || name.startsWith('書誌') || name.startsWith('r:') || name.startsWith('cite')) return '';
  switch (name) {
    case 'context': case 'タグ': case 'ラベル': case 'lb': case 'label': case 'lbl':
      for (const p of pos) { if (/^(ja|jpn|_|and|or|)$/.test(p)) continue; const t = JCHAR.test(p) ? p : TAG[p]; if (t) add(tags, t); }
      return '';
    case 'q': case 'qualifier': case 'i': case 'gloss': case 'gl': return a(0) ? `（${pos.join('、')}）` : '';
    case 'ふりがな': case 'ruby': case 'ルビ': case 'ふりがな2': case 'yomi': return a(0);
    case 'おくりがな': return a(0) + a(1);
    case 'おくりがな2': case '送り活2': return a(0) + a(2);
    case 'おくりがな3': { let s = ''; for (let i = 0; i + 2 < pos.length; i += 3) s += a(i) + a(i + 2); return s; }
    case 'w': case 'wikipedia link': case 'lw': return a(1) || a(0).replace(/ ?[（(].*[)）]$/, '').replace(/^:?\w+:/, '');
    case 't': case 't+': case 't-': case 'tø': case 'l': case 'm': case 'link': case 'mention': case 'lang': return named.alt || a(2) || a(1);
    case 'ja-r': case 'ja-l': case 'ja-m': return a(0).replace(/%/g, '');
    case '学名は': return `学名は ${a(0)}`;
    case '学名': case 'taxlink': case 'taxfmt': case 'small': case 'scaps': case 'unicode': case 'nowrap': case 'ipa': case 'big': case '要出典範囲': case 'n-g': case 'non-gloss': case 'ux': return a(0) === 'ja' ? a(1) : a(0);
    case 'スル': case 'サ変': return a(0) + (a(1) || 'する');
    case 'ズル': return a(0) + (a(1) || 'ずる');
    case 'ジル': return a(0) + (a(1) || 'じる');
    case '季語': return `${a(0)}の季語`;
    case '四字熟語': return '';
    case '同音後': return `（「${a(0)}」の「同音の漢字による書きかえ」）`;
    case '同音前': return `（「${a(0)}」に書きかえられる）`;
    case 'alt form': case 'alternative form of': case 'altform': return `「${a(0) === 'ja' ? a(1) : a(0)}」の別表記`;
    case 'synonym': case 'synonyms': return a(0) ? '' : '類義語';
    case 'antonym': return a(0) ? '' : '対義語';
    case 'synonym of': case 'syn of': return `「${a(0) === 'ja' ? a(1) : a(0)}」の同義語`;
    case 'abbr of': case 'short for': case 'abbreviation of': case 'initialism of': return `「${a(0) === 'ja' ? a(1) : a(0)}」の略`;
    case '和製英語': return '和製英語';
    case 'pagename': return page;
    case 'noun': case 'verb': case 'adjective': case 'suffix': case 'prefix': case 'adverb': case 'conjunction': case 'adjectivenoun': case 'auxverb': return a(0) ? null : POS[name];
    case 'ja': return '日本語'; case 'en': return '英語'; case 'zh': return '中国語'; case 'fr': return 'フランス語'; case 'de': return 'ドイツ語'; case 'la': return 'ラテン語'; case 'ko': return '朝鮮語'; case 'es': return 'スペイン語'; case 'it': return 'イタリア語'; case 'ru': return 'ロシア語'; case 'pt': return 'ポルトガル語'; case 'nl': return 'オランダ語';
    case 'wagokanji of': case 'kyujitai of': case 'kangokana of': case 'wagokanji_of': return `\u0001${a(0)}\u0001`;
  }
  miss[name] = (miss[name] || 0) + 1;
  return null;
}
const plain = s => render(s, tmpl);
const tidy = s => s.replace(/\s*([、。，．「」『』（）・])\s*/g, '$1').replace(/(?<=[^\x00-\x7f]) (?=[^\x00-\x7f])/g, '').replace(/（）|\(\)/g, '').replace(/。。+/g, '。').replace(/^[:：、。\s]+/, '').trim();

const split = s => s.split(/[,，、;；／/|・]|\s+(?=[^\x00-\x7f])|または|又は|および/).map(x => x.replace(/[（(].*?[）)]|[（(）)「」『』【】]|^[:：\s]+/g, '').trim()).filter(Boolean);
const readings = s => split(s).map(x => x.replace(/[\s'‐-]/g, '')).filter(x => KANA.test(x));

/* 词头行：读音（汉字页）或汉字写法（假名页） */
function headline(l, blk) {
  const kana = KANA.test(page);
  const take = s => { if (!s) return; if (kana) for (const w of split(s)) { if (HAN.test(w) && !/[a-z=]/i.test(w)) add(blk.k, w.replace(/[\s'▽▼×△]/g, '')); } else add(blk.r, ...readings(s)); };
  let l2 = strip(l), m;
  for (const x of links(l2).matchAll(/\{\{((?:ja-(?!pron|kanjitab|accent|kanji\b|k\b|conj|r\b)[^|{}]+|head)(?:\|(?:[^{}]|\{\{[^{}]*\}\})*)?)\}\}/g)) {
    const t = args(x[1].replace(/\{\{(?:ふりがな|ruby)\|([^|{}]*)[^{}]*\}\}/g, '$1').replace(/\{\{[^{}]*\}\}/g, ''));
    const p = t.name === 'head' ? t.pos.slice(2) : t.pos;
    for (const y of p) take(y);
    if (kana && t.named.head) take(t.named.head);
  }
  // {{jachar|始|発}}（しはつ）、'''へた'''【下手】
  if (/^(?:'''|\{\{(?:jachars?|ja-|head|PAGENAME)|【|\[\[|「)/.test(l2.trim())) {
    const bare = links(l2.replace(/\{\{(?:ふりがな|ruby)\|([^|{}]*)[^{}]*\}\}/g, '$1').replace(/\{\{おくりがな2?\|([^|{}]*)\|(?:[^|{}]*\|)?([^|{}]*)\|[^{}]*\}\}/g, '$1$2').replace(/\{\{[^{}]*\}\}/g, '')).replace(/'{2,}/g, '');
    if (kana) for (m of bare.matchAll(/[【〖]([^】〗]*)[】〗]/g)) take(m[1]);
    else for (m of bare.matchAll(/[（(]([^（()）]*)[）)]/g)) take(m[1]);
  }
}
const headingPos = h => {
  const out = [];
  for (const [, a, b] of h.matchAll(/\{\{([^{}|]+)[^{}]*\}\}|([^\s・{}\d\[\]（）()]+)/gu)) { const p = POS[(a || b).trim().toLowerCase()] || POS[(a || b).trim()]; if (p) add(out, p); }
  return out;
};

const out = fs.createWriteStream(dest), stat = {};
const count = (k, n = 1) => { stat[k] = (stat[k] || 0) + n; };
const put = o => out.write(JSON.stringify(o) + '\n');

for await (const [t, text] of pages(src)) {
  page = t;
  const kj = text.match(/^=+\s*(?:意義|意味)\s*=+\s*$([\s\S]*?)(?=^=)/m);
  if (kj && [...t].length === 1 && HAN.test(t)) {
    const list = [];
    for (const l of kj[1].split('\n')) { const m = l.match(/^#+\s*([^*:#\s].*)$/); if (!m) continue; tags = []; const d = plain(m[1]); if (d && !/\u0001/.test(d)) add(list, tidy(d)); }
    if (list.length) { put({ t, kanji: list }); count('单字意义'); }
  }
  JA.lastIndex = 0;
  const m0 = JA.exec(text);
  if (!m0 || /[:/]/.test(t)) continue;
  const body = strip(text.slice(m0.index + m0[0].length).split(/^==[^=]/m)[0]);
  count('日语页面');
  const shared = { r: [], k: [] };
  const sort = body.match(/\{\{kana-DEFAULTSORT\|([^{}|]*)\}\}/) || text.slice(0, m0.index).match(/\{\{kana-DEFAULTSORT\|([^{}|]*)\}\}/);
  if (sort && [...t].length > 1) add(shared.r, ...readings(sort[1]));
  let blk = null, sense = null, mode = '', sub = 0, etym = { r: [], k: [] };
  const blocks = [], hom = [], see = [];
  // 译语表、近义词等小节跟着它前面的词条块走
  for (const l of body.split('\n')) {
    const h = l.match(/^(=+)\s*(.*?)\s*=+\s*$/);
    if (h) {
      const x = h[2].toLowerCase(), pos = headingPos(h[2]);
      sense = null;
      if (/^\{\{(prov|idiom)\}\}$/.test(x) && h[1].length > 3 && blk) { mode = 'skip'; continue; } // 小节里的成语清单
      if (/synonym|類義語|同義語/.test(x)) mode = 'syn';
      else if (/antonym|対義語|反対語/.test(x)) mode = 'ant';
      else if (/trans|翻訳|訳語/.test(x)) mode = 'trans';
      else if (/homonym|同音異義/.test(x)) mode = 'hom';
      else if (/\{\{pron|発音/.test(x)) mode = 'pron';
      else if (/^(\{\{etym|語源)/.test(x)) { mode = 'etym'; if (h[1].length === 3) etym = { r: [], k: [] }; }
      else if (/wago|kango|kyujitai|漢字表記|仮名表記/.test(x)) { mode = 'see'; }
      else if (/related|drv|comp|関連|seealso|alter|別表記|usage|conjug|活用|脚注|出典|参考|colloc|hyper|hypo|desc|homophone/.test(x)) mode = 'skip';
      else if (pos.length) {
        // 名词后面跟的“動詞”小节（サ变活用）没有自己的释义，不另起块
        mode = 'def'; blk = { t, r: [], k: [], pos, s: [], syn: [], ant: [], zh: [], en: [], e: etym }; blocks.push(blk);
      } else mode = 'skip';
      continue;
    }
    // 活用表说明动词属于哪一类
    const cj = blk && l.match(/日本語(五段|下一段|上一段|サ変|ザ変|カ変|ダ|タルト|形容詞)活用/);
    if (cj) { blk.cj = cj[1]; continue; }
    if (mode === 'see') {
      const m = l.match(/(?:\{\{(?:wagokanji|kyujitai|kangokana)[ _]of\|([^{}|]+)|「?\s*'{0,3}\[\[([^\[\]|]+)(?:\|[^\[\]]*)?\]\]'{0,3}\s*」?\s*(?:を|の)?\s*(?:参照|こと|旧字体))/);
      if (/^#/.test(l) && m) { const w = links(m[1] || m[2]).trim(); if (w !== t) add(see, w); }
      continue;
    }
    if (mode === 'hom') {
      const m = l.match(/^[*#:]+\s*【(.*?)】[\s:：]*(.*)$/), k = l.match(/\{\{ja-k\|([^|{}]*(?:\[\[[^\]]*\]\])?[^|{}]*)\|(?:[^{}]*\|)?t=((?:[^{}]|\{\{[^{}]*\}\})*?)(?:\|hom=y)?\}\}/);
      const w = m ? [m[1], m[2]] : k ? [k[1], k[2]] : null;
      if (w) { tags = []; const d = plain(w[1]); if (d && !/\u0001/.test(d)) for (const x of split(links(w[0]))) if (HAN.test(x) && tidy(d).length > 1) hom.push([x, tidy(d)]); }
      continue;
    }
    if (mode === 'pron') { const m = l.match(/\{\{ja-pron\|([^{}]*)\}\}/); if (m) add(blk ? blk.r : etym.r, ...args(m[1].replace(/^/, 'x|')).pos.filter(x => KANA.test(x)).map(x => x.replace(/[\s.-]/g, ''))); continue; }
    if (mode === 'syn' || mode === 'ant') {
      if (!blk || !/^[*#:]/.test(l)) continue;
      const list = blk[mode];
      const clean = l.replace(/\{\{おくりがな2\|([^|{}]*)\|[^|{}]*\|([^|{}]*)\|[^{}]*\}\}/g, '[[$1$2]]').replace(/\{\{おくりがな\|([^|{}]*)\|([^|{}]*)\|[^{}]*\}\}/g, '[[$1$2]]').replace(/\{\{(?:ふりがな|ruby|ja-r)\|([^|{}]*)[^{}]*\}\}/g, (_, w) => `[[${links(w).replace(/%/g, '')}]]`).replace(/\{\{(?:l|m|link)\|ja\|([^|{}]*)[^{}]*\}\}/g, '[[$1]]');
      for (const m of clean.matchAll(/\[\[(?:[^\[\]|]*\|)?([^\[\]|]+)\]\]/g)) { const w = m[1].trim(); if (JCHAR.test(w) && w !== t && w.length < 16 && !/:/.test(w) && list.length < 12) add(list, w); }
      continue;
    }
    if (mode === 'trans') {
      if (!blk) continue;
      if (/^\{\{(?:trans-)?top/.test(l) || /^;/.test(l)) sub++;
      const m = l.match(/^[*:]+\s*\{\{(?:T\|)?(zh|cmn|en)\}\}\s*[:：]?(.*)$/) || l.match(/^[*:]+\s*(中国語|英語|標準中国語|官話|普通話)\s*[:：](.*)$/);
      if (m) {
        const zh = !/en|英/.test(m[1]), list = zh ? blk.zh : blk.en;
        const x = m[2].replace(/\{\{zh-ts\|([^|{}]*)\|[^{}]*\}\}/g, '[[$1]]');
        const words = [];
        // 先取 {{t|en|…}}，剩下的文字按逗号分开（give [[sanctuary]] 这样的词组要保持完整）
        const rest = x.replace(/\{\{t[+\-ø]?\|(\w+)\|((?:[^{}]|\{\{[^{}]*\}\})*)\}\}/g, (_, lang, v) => { const a = args('t|' + links(v)); if (zh ? /^(zh|cmn)$/.test(lang) : lang === 'en') words.push(a.named.alt || a.pos[0] || ''); return '、'; });
        words.push(...links(rest.replace(/\{\{[^{}]*\}\}/g, '')).replace(/'{2,}|[（(][^（）()]*[）)]/g, '').split(/[,，、;；\/／]/));
        for (const y of words) {
          const w = y.trim();
          if (zh ? /^[\p{Script=Han}，、·…]+$/u.test(w) : /^[A-Za-z][\x20-\x7e’é]*$/.test(w)) if (w.length < 60 && list.length < 16) add(list, w);
        }
      }
      continue;
    }
    if (mode === 'etym' || !mode) { headline(l, etym); continue; }
    if (mode !== 'def' || !blk) continue;
    let m;
    if ((m = l.match(/^(#+)\s*([^*:#\s].*)$/))) {
      tags = []; sense = null;
      const d0 = plain(m[2]);
      if (d0 === null) { count('含未识别模板而舍弃的释义'); continue; }
      const d = tidy(d0);
      const v = d.match(/^\u0001(.+?)\u0001/) || (d.length < t.length + 24 && d.match(/^「?([^「」。]+?)」?\s*を?\s*参照。?$/));
      if (v) { if (v[1] !== t) add(see, v[1].trim()); continue; }
      if (d.length < 1 || /\u0001/.test(d) || !/[^\s。、]/.test(d)) continue;
      sense = { def: d }; if (tags.length) sense.tag = tags; blk.s.push(sense); continue;
    }
    if (sense && /^#+[*:]+/.test(l)) {
      if ((sense.ex || []).length >= 2) continue;
      tags = [];
      const e = plain(l.replace(/^#+[*:]+\s*/, ''));
      if (!e) continue;
      const x = tidy(e);
      if (JCHAR.test(x) && x.length >= 4 && x.length <= 90 && !/^(類義語|対義語|出典|関連語|同義語|反対語|参考|注|例)/.test(x) && /'''/.test(l)) (sense.ex ??= []).push(x);
      continue;
    }
    if (!/^[*:;|]/.test(l)) headline(l, blk);
  }
  for (const b of blocks) {
    const e = b.e; delete b.e;
    if (!b.r.length) b.r = e.r.length ? [...e.r] : [...shared.r];
    if (!b.k.length) b.k = [...e.k];
    if (KANA.test(t)) b.r = [];
    if (!b.s.length && !b.zh.length && !b.en.length) continue;
    for (const k of ['r', 'k', 'syn', 'ant', 'zh', 'en']) if (!b[k].length) delete b[k];
    put(b); count('词条块'); count('释义', b.s.length); if (b.zh) count('有汉语译语'); if (b.en) count('有英语译语');
    if (!KANA.test(t) && !b.r) count('汉字页没有读音');
  }
  if (see.length && !blocks.some(b => b.s.length)) { put({ t, see }); count('参见'); }
  if (hom.length) { put({ t, hom }); count('同音词表'); }
}
out.end();
console.log(stat);
if (process.env.DEBUG) console.log(Object.entries(miss).sort((a, b) => b[1] - a[1]).slice(0, 70).map(x => x.join(' ')).join(' | '));
