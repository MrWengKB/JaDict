/*
 * 中文版维基词典 → 日语词条的中文释义（和汉），以及汉语词条译语表里的日语对应词
 *   node tools/import/extract_zh_ja.mjs zhwiktionary-….xml 输出.jsonl
 * 每行一种：
 *   {t, r, k, pos, src, s:[{def, tag, ex:[{ja,zh}]}], syn, ant}  释义；src 为 zhwikt 或 zhwikt_bot
 *   {t, see}                                                     “见某词”
 *   {t, kanji:[…]}                                               单字的中文释义
 *   {tr: 汉语词, gloss, ja:[[词, 读音]]}                           汉语 → 日语译语
 *
 * zhwikt_bot：2010 年由机器人 Wjcdbot 成批导入的约七万条，格式是“词【读音】释义”，页面没有注明出处，
 * 所以单独标出来，日后要撤换时好找。
 */
import fs from 'node:fs';
import { pages } from './dump.mjs';
import { simplify } from '../simplify.mjs';
import { render, links, strip, HAN, KANA, hira, add, args } from './wikitext.mjs';

const [src, dest] = process.argv.slice(2);
if (!dest) { console.error('用法：node tools/import/extract_zh_ja.mjs 数据包.xml 输出.jsonl'); process.exit(1); }
const JA = /^==\s*(?:\[\[)?(?:日[語语]|Japanese)(?:\]\])?\s*==[^=\n]*$/gm;
const KANA1 = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const isKana = s => KANA.test(s);

/* ---------- 模板 ---------- */

const TAG = {
  historical: '历史', history: '历史', archaic: '古语', rare: '罕用', uncommon: '不常用', Buddhism: '佛教', literary: '书面', obsolete: '废弃', dated: '过时', slang: '俚语', computing: '计算机', figurative: '比喻', figuratively: '比喻', metaphor: '比喻', informal: '非正式', colloquial: '口语', TCM: '中医', honorific: '敬语', humble: '谦让语', polite: '礼貌', anatomy: '解剖学',
  onomatopoeia: '拟声', ideophonic: '拟态', medicine: '医学', medical: '医学', mathematics: '数学', math: '数学', dialect: '方言', dialectal: '方言', 'internet slang': '网络用语', 'Internet slang': '网络用语', Internet: '互联网', Kansai: '关西', Kagoshima: '鹿儿岛', military: '军事', legal: '法律', law: '法律', classical: '文言', chemistry: '化学', physics: '物理学', astronomy: '天文学', derogatory: '贬义', music: '音乐', linguistics: '语言学', shogi: '将棋',
  'video games': '电子游戏', poetic: '诗歌', poetry: '诗歌', collective: '统称', baseball: '棒球', literal: '字面', biology: '生物学', geometry: '几何学', formal: '正式', religion: '宗教', grammar: '语法', finance: '金融', mahjong: '麻将', childish: '儿语', offensive: '冒犯', philosophy: '哲学', 'by extension': '引申', euphemistic: '委婉', astrology: '占星', vulgar: '粗俗', disease: '疾病', sumo: '相扑', sports: '体育', sport: '体育', Christianity: '基督教', transitive: '他动', intransitive: '自动',
  education: '教育', politics: '政治', botany: '植物学', Shinto: '神道', pathology: '病理学', electricity: '电学', 'ethnic slur': '种族歧视', mineral: '矿物', electronics: '电子学', cooking: '烹饪', government: '政府', neologism: '新词', weaponry: '武器', economics: '经济学', geology: '地质学', geography: '地理', psychology: '心理学', zoology: '动物学', logic: '逻辑学', business: '商业', architecture: '建筑', agriculture: '农业', LGBT: 'LGBT',
};
const FIELD = { 化: '化学', 植: '植物', 動: '动物', 动: '动物', 史: '历史', 生: '生物', 醫: '医学', 医: '医学', 數: '数学', 数: '数学', 物理: '物理学', 音樂: '音乐', 音乐: '音乐', 天文: '天文学', 宗: '宗教', 俚: '俚语', 古: '古语', 舊: '旧', 书: '书面', 書: '书面', 喻: '比喻', 引: '引申', 地: '地理', 軍: '军事', 军: '军事', 法: '法律', 口: '口语', 敬: '敬语', 方: '方言', 商: '商业', 體: '体育', 体: '体育', 計: '计算机', 计: '计算机', 哲: '哲学', 網: '网络用语' };
const GONE = new Set(['ref', 'defdate', 'c', 'cln', 'topics', 'senseid', 'sid', 'anchor', 'attention', 'attn', 'refn', 'r', 'cite', 'cite-book', 'cite-web', 'rfv-sense', 'rfc-sense', 'rfex', 'syn', 'ant', 'synonyms', 'antonyms', 'tcl', 'wikipedia', 'swp', 'c.', 'catlangname', 'cite-journal', 'cot', 'sense']);
// 日语部分用 \uE000 … \uE001 围起来，繁转简时跳过
const J = s => (s ? `\uE000${s.replace(/[\uE000\uE001]/g, '')}\uE001` : '');
const jtext = s => s.replace(/<(s|del|strike)>[\s\S]*?<\/\1>/gi, '').replace(/(?<![A-Za-z0-9])[%.]|[%](?=[^\d\s]|$)/g, '').replace(/[%^]/g, '').replace(/'{2,}/g, '').replace(/\{\{[^{}]*\}\}/g, '').replace(/(?<=[^\x00-\x7f]) | (?=[^\x00-\x7f])/g, '').trim();
let tags = [], ref = '', page = '';
const miss = {};
function tmpl({ name, pos, named }) {
  const a = i => pos[i] || '', word = named.alt || a(2) || a(1);
  const more = x => (x && HAN.test(x) ? `：${x}` : '');
  if (GONE.has(name) || name.startsWith('r:') || name.startsWith('rq:') || name.startsWith('quote')) return '';
  if (FIELD[name]) { add(tags, FIELD[name]); return ''; }
  switch (name) {
    case 'lb': case 'label': case 'lbl': case 'tlb':
      for (const p of pos.slice(1)) { const t = TAG[p] || (HAN.test(p) ? simplify(p) : ''); if (t && !/^(或|和|及物|不及物|可数|不可数)$/.test(t)) add(tags, t); }
      return '';
    case 'qual': case 'qualifier': case 'q': case 'i': case 'qf': { const t = pos.map(p => TAG[p] || (HAN.test(p) ? p : '')).filter(Boolean).join('、'); return t ? `（${t}）` : ''; }
    case 'gloss': case 'gl': return a(0) ? `（${a(0)}）` : '';
    case 'n-g': case 'ng': case 'ngd': case 'non-gloss': case 'non-gloss definition': case 'taxlink': case 'taxfmt': case 'small': case 'nowrap': case 'ipachar': case 'sub': case 'sup': case 'vern': case 'big': case 'unicode': case 'lang-ja': return a(0);
    case 'lit': return `字面意思：${a(0)}`;
    case 'lang': return a(0) === 'ja' ? J(jtext(a(1))) : a(1);
    case 'ja-r': case 'ja-l': case 'ja-m': case 'ja-def-link': return J(jtext(a(0))) + (HAN.test(a(2)) ? `（${a(2)}）` : '');
    case 'm': case 'l': case 'link': case 'mention': case 'll': return (a(0) === 'ja' ? J(jtext(word)) : word) + (HAN.test(a(3) || named.t || '') ? `（${a(3) || named.t}）` : '');
    case 'lj': case 'w2': case 'ruby': return J((name === 'w2' ? a(2) || a(1) : a(0)).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'));
    case 'zh-l': case 'zh-m': return a(0).split('/')[0];
    case 'w': case 'wp': case 'lw': return a(1) || a(0).replace(/ ?[（(].*[)）]$/, '').replace(/^:?\w+:/, '');
    case 'ja-def': return `\u0002${J(pos.join('|'))}\u0002`;
    case 'ja-see': case 'ja-kyujitai spelling of': case 'ja-kyu sp': case 'ja-ex shin': case 'ja-kyu': case 'ja-see-kango': case 'ja-shin': ref = jtext(a(0) === 'ja' ? a(1) : a(0)); return '\u0001';
    case 'alternative form of': case 'alt form': case 'alt form of': case 'alternative spelling of': case 'alt sp': case 'altform': case 'rare sp': case 'rare spelling of': case 'dated spelling of': case 'obsolete spelling of': case 'misspelling of': case 'rare form of': case 'uncommon spelling of':
      ref = jtext(word); return `${J(ref)}的另一种写法${more(a(3) || named.t)}`;
    case 'syn of': case 'synonym of': return `${J(jtext(word))}的同义词${more(a(3) || named.t)}`;
    case 'short for': case 'clip of': case 'clipping of': case 'clipping': case 'abbreviation of': case 'abbr of': case 'abbrev of': case 'ellipsis of': case 'initialism of': case 'contraction of': return `${J(jtext(word))}的简称${more(a(3) || named.t)}`;
    case 'only used in': return `用于${J(jtext(word))}`;
    case 'form of': case 'inflection of': case 'infl of': case 'ja-verb form of': case 'ja-romanization of': case 'ja-rom of': case 'ja-hentaigana-def': case 'ja-kana-def': case 'latn-def': case 'rfdef': case 'def-uncertain': return '\u0001';
    case 'sexagenary cycle': return `干支的第${a(1)}个`;
    case 'surname': add(tags, '姓氏'); return '日语姓氏';
    case 'given name': add(tags, '人名'); return /fem|女/.test(a(1)) ? '女性名字' : /male|男/.test(a(1)) ? '男性名字' : '人名';
    case 'place': {
      add(tags, '地名');
      if (named.t || named.t1) return named.t || named.t1;
      const at = pos.slice(2).map(x => x.replace(/^[^/]*\//, '').replace(/<<|>>|\b[a-z]+\//g, '')).filter(x => HAN.test(x)).reverse().join('');
      return HAN.test(a(1)) ? `${at}的${a(1).replace(/<<|>>/g, '').split('/').find(x => HAN.test(x))}` : null;
    }
    case 'abbreviation': return '简称';
    case '=': return '=';
  }
  if (/^敬|^謙|^谦/.test(name)) return '';
  miss[name] = (miss[name] || 0) + 1;
  return null;
}
/** 只把日语以外的部分转成简体 */
const conv = s => s.split(/(\uE000[^\uE001]*\uE001)/).map(x => (x[0] === '\uE000' ? x.slice(1, -1) : simplify(x))).join('').replace(/[\uE000\uE001]/g, '');
const punct = s => s.replace(/(?<=[^\x00-\x7f])\s+|\s+(?=[^\x00-\x7f])/g, '').replace(/([^\x00-\x7f]),(?=[^\x00-\x7f])/g, '$1，').replace(/([^\x00-\x7f]);(?=[^\x00-\x7f])/g, '$1；').replace(/（）|\(\)|\[+|\]+/g, '').replace(/^[:：、，。；\s]+|[\s，、；：:]+$/g, '').replace(/。。+/g, '。');
const define = raw => { tags = []; ref = ''; const s = render(raw, tmpl); return s === null ? null : punct(conv(s)); };

/* ---------- 词头 ---------- */

const POS = [[/^(名詞|名词|noun)/, '名词'], [/^(專有名詞|专有名词|人名|地名|姓氏|proper)/, '专有名词'], [/^(動詞|动词|verb)/, '动词'], [/^(形容動詞|形容动词|形動|形动)/, '形容动词'], [/^(形容詞|形容词|adj)/, '形容词'], [/^(副詞|副词|adverb)/, '副词'], [/^(代詞|代词|代名詞|人稱代詞)/, '代词'], [/^(感嘆詞|感叹词|嘆詞|叹词|感動詞|感动词|interj)/, '感叹词'], [/^(連詞|连词|接續詞|接续词)/, '接续词'], [/^(助詞|助词|粒子)/, '助词'], [/^(助動詞|助动词)/, '助动词'], [/^(後綴|后缀|接尾)/, '接尾词'], [/^(前綴|前缀|接頭|接头)/, '接头词'], [/^(連體詞|连体词)/, '连体词'], [/^(數詞|数词)/, '数词'], [/^(量詞|量词|助數詞)/, '量词'], [/^(俗語|俗语|慣用語|惯用语|諺語|谚语|成語|成语|短語|短语|習語|习语|片語|词组)/, '惯用语'], [/^(釋義|释义|含義|含义|意義|意义|解釋|解释|義項)/, '']];
const posOf = h => POS.find(([re]) => re.test(h));
const wordy = s => jtext(links(s)).replace(/[\s'.\-^]/g, '');

const out = fs.createWriteStream(dest), stat = {};
const count = (k, n = 1) => { stat[k] = (stat[k] || 0) + n; };
const put = o => out.write(JSON.stringify(o) + '\n');

/* ---------- 机器人导入的“词【读音】” ---------- */

const PART = '(?:名|自他|自|他|形动|形|副|接续|接头|接尾|接|感|代|连体|连语|助动|助数|助|量|惯|造|数|词组|连)';
const BOTPOS = new RegExp(`^[（(\\[]?(${PART}(?:[·•?・、,，]?\\s?(?:${PART}|五|サ|カ|上一|下一|变|タルト))*)[）)\\]]?(?=[  　\\s]|$|[）)\\]])[）)\\]]?`, 'u');
function bot(t, body) {
  const blocks = []; let b = null, s = null, ja = null;
  const start = (r, k) => { b = { t, r, k, src: 'zhwikt_bot', s: [] }; blocks.push(b); s = null; ja = null; };
  const def = d => {
    const v = define(d); s = null; ja = null;
    if (!v || !HAN.test(v) || /[\u0001\u0002]/.test(v)) return;
    let x = v.replace(/^[〈<]([^〉>]{1,4})[〉>]/, (_, f) => { add(tags, FIELD[f] || f); return ''; });
    if (KANA1.test(x) && x.replace(/[^\p{Script=Hiragana}\p{Script=Katakana}]/gu, '').length > x.length / 3) return;
    if (!/[^\s。，]/.test(x)) return;
    s = { def: x }; if (tags.length) s.tag = tags; b.s.push(s);
  };
  const example = (j, z) => {
    if (!s || (s.ex || []).length >= 2) return;
    j = jtext(j); z = define(z)?.replace(/^[①-⑳]\s*/, '');
    if (!z || !HAN.test(z) || KANA1.test(z) || j.length < 3 || j.length > 70) return;
    // 导入时把“～”换成了词头原形，活用的词因此出现“居残るって”这种错句：词头后面接的不是助词或汉字就不要
    if (/\p{Script=Hiragana}$/u.test(t)) { const i = j.indexOf(t); if (i >= 0 && !/^(?:$|[^\p{Script=Hiragana}]|[のはがをにもとかこよわ])/u.test(j.slice(i + t.length))) return; }
    (s.ex ??= []).push({ ja: j, zh: z });
  };
  for (let l of body.split('\n')) {
    l = strip(l).replace(/-\{([^{}]*)\}-/g, '$1').trim();
    if (!l || /^\[\[(Category|分[类類])/i.test(l) || /^=/.test(l)) continue;
    const h = l.match(/^[^【#:]{0,40}【/) && !/^[#*:]/.test(l) ? [...l.matchAll(/【([^】]*)】/g)].map(m => m[1]) : null;
    if (h) {
      const r = [], k = [];
      // “両凸レンズ【りょうとつ lens】”：外来语部分用原文表示，把词头里的片假名填回去就是完整读音
      const mix = h.length === 1 && h[0].match(/^\s*(?:([ぁ-ゖーァ-ヶ]+)\s+)?(?:[（(].[)）]\s*)?[A-Za-z][A-Za-z .'’\-]*?\s*([ぁ-ゖーァ-ヶ]+)?\s*$/), kt = t.match(/^([^ァ-ヶー]*)([ァ-ヶー]{2,})([^ァ-ヶー]*)$/);
      if (mix && !isKana(t)) { if (kt && !!mix[1] === !!kt[1] && !!mix[2] === !!kt[3]) r.push(hira(mix[1] || '') + kt[2] + hira(mix[2] || '')); h.length = 0; }
      for (const x of h.flatMap(y => links(y.replace(/\{\{[^{}]*\}\}/g, '')).split([...t].length === 1 ? /[、，,;；\/\s]+/ : /[、，,;；\/]|\s+(?=\p{Script=Hiragana})/u))) {
        const y = x.replace(/[\s\-'•·]/g, '');
        if (isKana(t)) { if (HAN.test(y) && !/[A-Za-z(（]/.test(y)) add(k, y); } else if (y && isKana(y)) add(r, /[\p{Script=Hiragana}]/u.test(y) ? hira(y) : y);
      }
      start(r, k);
      l = l.slice(l.lastIndexOf('】') + 1).trim();
      if (!l) continue;
    }
    if (!b) start([], []);
    const p = l.replace(/^#+\s*/, '').match(BOTPOS);
    if (p && p[1]) {
      add(b.pos ??= [], p[1].replace(/[•?・、]/g, '·').replace(/\s/g, ''));
      l = l.replace(/^#+\s*/, '').slice(p[0].length).trim();
      if (!l) continue;
      def(l); continue;
    }
    let m;
    if ((m = l.match(/^#+\s*:+\s*(.*)$/)) || (m = l.match(/^:+\s*(.*)$/))) {
      if (KANA1.test(m[1]) || (/lang\|ja/.test(m[1]) && !ja)) ja = m[1].replace(/\{\{lang\|ja\|([\s\S]*?)\}\}/, '$1'); else if (ja) { example(ja, m[1]); ja = null; }
      continue;
    }
    if ((m = l.match(/^#+\s*(.+)$/)) || (m = l.match(/^\d+\s*[.．、]\s*(.+)$/)) ) { if (KANA1.test(m[1]) && !/[。]$/.test(m[1]) && !/[(（〈]/.test(m[1])) { ja = m[1]; continue; } def(m[1].replace(/^[①-⑳]\s*/, '')); continue; }
    if (/^[*{|!]/.test(l)) continue;
    if (ja) { example(ja, l); ja = null; continue; }
    if (KANA1.test(l) || (b.s.length && !/[。？！…]$/.test(l))) { if (b.s.length) ja = l; else if (!KANA1.test(l)) def(l); continue; }
    if (!b.s.length || /^[①-⑳]/.test(l)) def(l.replace(/^[①-⑳]\s*/, '')); // 其余不成对的行不要
  }
  for (const x of blocks) if (x.s.length) {
    if (!x.r.length) delete x.r; if (!x.k.length) delete x.k; if (!x.pos?.length) delete x.pos;
    put(x); count('机器人导入的词条'); count('机器人导入的释义', x.s.length);
  }
  return blocks.some(x => x.s.length);
}

/* ---------- 编者写的词条 ---------- */

function human(t, body) {
  const kana = isKana(t), blocks = [], see = [], kanji = [];
  let e = { r: [], k: [] }, blk = null, s = null, mode = '', only = null;
  const open = pos => { blk = { t, r: [], k: [], pos: pos ? [pos] : [], src: 'zhwikt', s: [], syn: [], ant: [], e }; blocks.push(blk); s = null; only = null; };
  const form = (list, x) => { const y = wordy(x); if (!y || /[a-zA-Z=]/.test(y)) return; if (kana) { if (HAN.test(y)) add(list.k, y); } else if (isKana(y)) add(list.r, y); };
  for (const l0 of body.split('\n')) {
    const l = l0.trim(), h = l.match(/^(=+)\s*(.*?)\s*=+$/);
    if (h) {
      const x = links(h[2]).replace(/\{\{[^{}]*\}\}/g, '').trim(), p = posOf(x);
      s = null;
      if (/^(詞源|词源|來源|来源)/.test(x)) { mode = 'etym'; e = { r: [], k: [] }; blk = null; }
      else if (/^(發音|发音|讀音|读音)/.test(x)) mode = 'pron';
      else if (/^(近義|近义|同義|同义)/.test(x)) mode = 'syn';
      else if (/^(反義|反义)/.test(x)) mode = 'ant';
      else if (/^(漢字|汉字)/.test(x) && [...t].length === 1) mode = 'kanji';
      else if (/^(羅馬|罗马)/.test(x)) mode = 'skip';
      else if (p) { if (p[1] === '' && [...t].length === 1 && HAN.test(t)) mode = 'kanji'; else { mode = 'def'; open(p[1]); } }
      else mode = 'skip';
      continue;
    }
    // 行内模板给出读音、写法
    for (const m of links(l).matchAll(/\{\{(ja-(?:noun|verb|adj|na|pos|suru|verb-suru|adv|phrase|proverb|proper|interj|suffix|prefix|pron|see|see-kango|kanjitab)|=[nvad]=|日語-題|日语-题)((?:\|(?:[^{}]|\{\{[^{}]*\}\})*)?)\}\}/g)) {
      const a = args('x' + m[2]), n = m[1], to = blk || e;
      if (n === 'ja-see' || n === 'ja-see-kango') { for (const p of a.pos) { const y = wordy(p); if (y && y !== t) add(see, y); } continue; }
      if (n === 'ja-kanjitab') { if (kana && a.named.alt) for (const p of a.named.alt.split(',')) form(e, p.split(':')[0]); continue; }
      if (n === 'ja-pron') { for (const p of a.pos) if (!kana) form(to, p); continue; }
      for (const p of (n === 'ja-pos' || n.startsWith('=') ? a.pos.slice(1) : a.pos)) form(to, p);
      if (n.startsWith('=') || n.startsWith('日')) { mode = 'def'; open({ '=n=': '名词', '=v=': '动词', '=a=': '形容词', '=d=': '副词' }[n] || ''); for (const p of a.pos.slice(n.startsWith('=') ? 9 : 0)) form(blk, p); }
      else if (n !== 'ja-pron' && mode !== 'def') { mode = 'def'; open(''); for (const p of (n === 'ja-pos' ? a.pos.slice(1) : a.pos)) form(blk, p); }
    }
    if (mode === 'syn' || mode === 'ant') {
      if (!blk) continue;
      for (const m of l.matchAll(/\{\{(?:ja-r|ja-l)\|([^|{}]+)|\{\{(?:l|m|link)\|ja\|([^|{}]+)/g)) { const w = wordy(m[1] || m[2]); if (w && w !== t && w.length < 16 && blk[mode].length < 12) add(blk[mode], w); }
      continue;
    }
    let m = l.match(/^#+\s*:+\s*\{\{(syn|synonyms|ant|antonyms)\|ja\|(.*)\}\}/i);
    if (m && blk) { for (const p of args('x|' + links(m[2]).replace(/\{\{ja-r\|([^|{}]*)[^{}]*\}\}/g, '$1')).pos) { const w = wordy(p); if (w && HAN.test(w) | KANA1.test(w) && w.length < 16 && blk[m[1][0].toLowerCase() === 's' ? 'syn' : 'ant'].length < 12) add(blk[m[1][0].toLowerCase() === 's' ? 'syn' : 'ant'], w); } continue; }
    if (mode === 'kanji') { if ((m = l.match(/^#+\s*([^*:#\s].*)$/))) { const d = define(m[1]); if (d && HAN.test(d) && !/[\u0001\u0002]/.test(d) && !KANA1.test(d)) add(kanji, d); } continue; }
    if (/^:\s*(?:-\{)?\[\[/.test(l) && blk) { for (const x of l.replace(/-\{|\}-/g, '').matchAll(/\[\[([^\[\]|]+)/g)) form(blk, x[1]); continue; }
    if (mode === 'etym' || mode === 'pron' || mode === 'skip') continue;
    if ((m = l.match(/^#+\s*(?:见|見)\s*'*\[\[([^\[\]|]+)\]\]'*\s*。?$/))) { if (m[1] !== t) add(see, m[1]); continue; }
    if ((m = l.match(/^#+\s*([^*:#\s].*)$/))) {
      if (!blk) { mode = 'def'; open(''); }
      s = null;
      let d = define(m[1]);
      if (d === null) { count('含未识别模板而舍弃的释义'); continue; }
      const f = d.match(/^\u0002(.*?)\u0002/);
      if (f) { only = f[1].split('|').map(wordy).filter(Boolean); d = punct(d.slice(f[0].length)); }
      if (/\u0001/.test(d)) { if (ref && ref !== t) add(see, ref); continue; }
      d = d.replace(/\u0002[^\u0002]*\u0002/g, '');
      if (!HAN.test(d) && !(d.length > 1 && /[A-Za-z]/.test(d) && tags.length)) continue;
      if (KANA1.test(d) && d.replace(/[^\p{Script=Hiragana}\p{Script=Katakana}]/gu, '').length > d.length * .6 && !/的|同/.test(d)) continue;
      s = { def: d }; if (tags.length) s.tag = tags; if (only?.length) s.k = only;
      blk.s.push(s); continue;
    }
    if (s && /^#+[:*]/.test(l) && (s.ex || []).length < 2) {
      if ((m = links(l).match(/\{\{ja-(?:usex|x|usex-inline)\|((?:[^{}]|\{\{[^{}]*\}\})*)\}\}/))) {
        const a = args('x|' + m[1].replace(/\{\{w\|(?:[^{}|]*\|)?([^{}|]*)\}\}/g, '$1').replace(/\{\{(?:lang|l|m)\|ja\|([^{}|]*)[^{}]*\}\}/g, '$1').replace(/\{\{[^{}]*\}\}/g, ''));
        const j = jtext(a.pos[0] || ''), z = [a.pos[2], a.pos[1], a.named.t].find(x => x && HAN.test(x) && !KANA1.test(x));
        if (j.length >= 3 && j.length <= 90) (s.ex ??= []).push(z ? { ja: j, zh: punct(conv(z.replace(/'{2,}/g, ''))) } : { ja: j });
        continue;
      }
      const x = l.replace(/^#+[:*]+\s*/, '').replace(/\{\{lang\|ja\|([^{}]*)\}\}/g, '$1');
      if (/\{\{/.test(x)) continue;
      const y = jtext(links(strip(x)));
      if (KANA1.test(y) && y.length >= 3 && y.length <= 90) (s.ex ??= []).push({ ja: y });
      else if (s.ex?.length && !s.ex.at(-1).zh && HAN.test(y)) s.ex.at(-1).zh = punct(conv(y));
    }
  }
  if (kanji.length) { put({ t, kanji }); count('单字释义'); }
  let any = false;
  for (const b of blocks) {
    const x = b.e; delete b.e;
    if (!b.s.length) continue;
    if (!b.r.length) b.r = [...x.r];
    if (!b.k.length) b.k = [...x.k];
    if (!b.pos[0]) delete b.pos;
    // {{ja-def|写法}} 把同一读音的几个词写在一起，按写法拆开
    const own = new Map();
    for (const y of b.s) { const key = (y.k || []).join('|'); delete y.k; (own.get(key) || own.set(key, []).get(key)).push(y); }
    for (const [key, list] of own) {
      const o = { ...b, s: list }; if (key) o.k = key.split('|');
      for (const f of ['r', 'k', 'syn', 'ant']) if (!o[f]?.length) delete o[f];
      put(o); any = true; count('编者写的词条'); count('编者写的释义', list.length);
    }
  }
  if (see.length && !any) { put({ t, see }); count('参见'); }
}

/* ---------- 主循环 ---------- */

for await (const [title, text] of pages(src)) {
  page = title;
  // 汉语词条译语表里的日语
  if (text.includes('|ja|')) {
    const zh = title.replace(/\/(翻譯|翻译|translations)$/, '');
    if (HAN.test(zh) && !KANA1.test(zh) && (zh !== title || /^==\s*(?:\[\[)?(?:漢語|汉语|官話|中文)/m.test(text))) {
      let gloss = '';
      for (const l of text.split('\n')) {
        let m;
        if ((m = l.match(/^\{\{(?:trans-top|翻譯-頂|翻译-顶)(?:\|([^{}|]*))?/))) { gloss = m[1] ? simplify(links(m[1])) : ''; continue; }
        if (/^=/.test(l)) gloss = '';
        if (!/^\*+:?\s*(?:日[語语文]|\{\{(?:T\|)?ja\}\}|日本[語语])/.test(l)) continue;
        const ja = [];
        for (const x of l.matchAll(/\{\{tt?[+\-ø]?\+?\|ja\|((?:[^{}]|\{\{[^{}]*\}\})*)\}\}/g)) {
          const a = args('x|' + links(x[1])), w = wordy(a.named.alt || a.pos[0] || ''), r = (a.named.tr || '').split(/[,，;、\/]/).map(y => y.replace(/[\s'\-]/g, '')).find(y => y && isKana(y));
          if (w && (HAN.test(w) || KANA1.test(w)) && !/[a-z]/.test(w)) ja.push(r ? [w, r] : [w]);
        }
        if (ja.length) { put({ tr: simplify(zh), ...(gloss && { gloss }), ja }); count('汉语词的日语译语', ja.length); }
      }
    }
  }
  JA.lastIndex = 0;
  const m0 = JA.exec(text);
  if (!m0 || /[:\/]/.test(title) || !(HAN.test(title) || KANA1.test(title) || /^[A-Z]/.test(title))) continue;
  // “-{静か}-【しずか】”“〈{{Lang|ja|先生}}〉【せんせい】”先化成普通写法
  const body = strip(text.slice(m0.index + m0[0].length).split(/^==[^=]/m)[0]).replace(/-\{([^{}|]*)\}-/g, '$1').replace(/^〈\{\{lang\|ja\|([^{}]*)\}\}〉/gim, (_, x) => links(x));
  if (/^[^#:*{\n]{0,40}【[^】]*】/m.test(body) && !/\{\{ja-(?:noun|verb|adj|na|pos|suru|pron|see|kanjitab)/.test(body)) bot(title, body);
  else human(title, body);
}
out.end();
console.log(stat);
if (process.env.DEBUG) console.log(Object.entries(miss).sort((a, b) => b[1] - a[1]).slice(0, 80).map(x => x.join(' ')).join(' | '));
