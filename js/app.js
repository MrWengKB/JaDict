/* 日本語辞書 JaDict。没有服务器程序，也不用任何库：全部读取 data/ 里的静态文件。 */
'use strict';

const $ = id => document.getElementById(id);
const input = $('q'), box = $('suggest'), page = $('page'), tabs = $('modes');
const HOME = page.innerHTML, TITLE = document.title;
const CHIDICT = 'https://chidict.mrwengkb.com/#', ENDICT = 'https://endict.mrwengkb.com/#';
const { enKey, cmp, HEAD, OTHER } = Search;

// 查询方向 → 词条里显示哪几种释义
const LANGS = { all: ['ja', 'zh', 'en'], jj: ['ja'], jz: ['zh'], je: ['en'], zj: ['zh', 'ja', 'en'], ej: ['en', 'zh', 'ja'] };
// 界面以日语为主；只有中文释义、英文释义两节的标题和标注用各自的语言
const LANG_NAME = { ja: '日本語の意味', zh: '中国語の意味', en: '英語の意味' };
const TITLE_OF = { ja: '日本語', zh: '中文释义', en: 'English' };
const TAG_OF = { ja: 'ja', zh: 'zh-CN', en: 'en' };
const NOTE = {
  ja: { by: '、', end: '；', only: '次の場合のみ：', from: '語源：', see: '参照：', ant: '対義語：', more: n => `用例をもっと見る（${n}）` },
  zh: { by: '、', end: '；', only: '仅限 ', from: '来自', see: '参见 ', ant: '反义 ', more: n => `更多例句（${n}）` },
  en: { by: ', ', end: '; ', only: 'Only ', from: 'From ', see: 'See ', ant: 'Antonym ', more: n => `More examples (${n})` },
};
const HINT = { all: '日本語・ローマ字・中国語・英語', jj: '日本語・ローマ字', jz: '日本語・ローマ字', je: '日本語・ローマ字', zj: '中国語・ピンイン', ej: '英語' };
let mode = 'all';

let meta = null;   // data/index.json
let words = null;  // 词头检索，见 search.js
let fold = null;   // 归一化
let sound = null;  // 归一化的汉字 → 无调拼音
let variants = null; // 字 → 同组的异体字
let ready;

/* ---------- 数据 ---------- */

async function get(url, type = 'json') {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r[type]();
}
const data = (file, type) => get(`data/${file}?v=${meta.version}`, type);

function load() {
  ready = (async () => {
    meta = await get('data/index.json');
    const [text, han] = await Promise.all([data('words.txt', 'text'), data('han.json')]);
    fold = Search.folder(han.fold);
    variants = new Map(han.fold.flatMap(g => [...g].map(c => [c, [...g]])));
    sound = new Map(Object.entries(han.pinyin).map(([c, p]) => [c, p.replace(/ü/g, 'v').split(' ')]));
    words = Search.index(text, fold);
  })();
  ready.catch(() => {});
  return ready;
}
// 用到时才加载的文件；失败后可以重试
function lazy(fn) {
  let p = null;
  return () => { if (!p) { p = fn(); p.catch(() => { p = null; }); } return p; };
}
let zh = null; // { map, keys }，汉和索引
const loadZh = lazy(async () => { const map = await data('zh-ja.json'); return (zh = { map, keys: Object.keys(map) }); });
const loadKanji = lazy(async () => (await data('kanji.txt', 'text')).split('\n').map(l => { const [c, p = '', f = ''] = l.split('\t'); return { c, p: p.replace(/ü/g, 'v').split(' '), f: +f || 9999 }; }));

// 分片：starts 是各片的第一个键
const shards = new Map();
function shard(dir, starts, key, order) {
  let lo = 0, hi = starts.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (order(starts[mid], key) <= 0) lo = mid + 1; else hi = mid; }
  const n = lo - 1, id = dir + n;
  if (n < 0) return Promise.resolve({ first: 0, rows: {} });
  if (!shards.has(id)) {
    const p = data(`${dir}/${n}.json`).then(rows => ({ first: starts[n], rows }));
    p.catch(() => shards.delete(id));
    shards.set(id, p);
  }
  return shards.get(id);
}
async function entry(i) { const s = await shard('s', meta.starts, i, (a, b) => a - b); return s.rows[i - s.first]; }
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : null);
const english = async k => own((await shard('en', meta.estarts, k, cmp)).rows, k);
const kanji = async c => own((await shard('k', meta.kstarts, c, cmp)).rows, c);

/* ---------- 输入 ---------- */

const HAN = /\p{Script=Han}/u, KANA = /[ぁ-ゖァ-ヺ]/;
const clean = s => s.normalize('NFKC').replace(/\s+/g, ' ').trim().replace(/(.)[。、！!]+$/u, '$1');
const isLatin = s => /^[\p{Script=Latin}\p{M}\d '’.,&!?/+-]+$/u.test(s) && /\p{L}/u.test(s);
const isWild = s => /[?*]/.test(s) && (HAN.test(s) || KANA.test(s));
const size = s => [...s].length;
const uniq = a => [...new Set(a)];

/** 写法相同的词条，最合适的在前 */
function exact(q) {
  const raw = q.toLowerCase();
  const score = (i, m) => {
    const p = words.parts(i);
    return words.rank[i] + (p.k.toLowerCase() === raw ? 120 : p.r.includes(raw) ? 20 : 0) - (m === OTHER ? 25 : 0) + (m === HEAD && HAN.test(q) ? 60 : 0);
  };
  return [...words.exact(fold(q))].map(([i, m]) => [score(i, m), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => x[1]);
}
const has = w => words.has(fold(w));

// 词类是否相符。维基词典的词条没有 JMdict 代码，看它标的词性名称
function suits(type, e) {
  const known = Deinflect.fits(type, e.pos);
  if (known !== null) return known;
  const names = [...(e.ja || []), ...(e.zh || []), ...(e.en || [])].flatMap(d => d.pos || []).join(' ');
  if (!names) return false;
  if (type === 'suru' || type === 'noun') return /名|noun/i.test(names);
  if (type === 'na') return /形[容]?[動动]/.test(names);
  if (type === 'adj') return /形容[詞词]|adjective/i.test(names);
  return /(^|[^助形容])[動动][詞词]|verb/i.test(names);
}
/** 由变化形推出原形：[{ i, steps }] */
async function inflected(q, weak) {
  const found = [];
  for (const c of Deinflect.candidates(q.toLowerCase())) {
    if (c.weak && !weak) continue;
    for (const i of exact(c.base).slice(0, 6)) found.push({ ...c, i });
  }
  const value = x => words.rank[x.i] - x.steps.length * 12 - (x.weak ? 60 : 0) + (words.parts(x.i).k === x.base ? 30 : 0);
  found.sort((a, b) => value(b) - value(a));
  const top = found.slice(0, 40), es = await Promise.all(top.map(x => entry(x.i)));
  const seen = new Set();
  return top.filter((x, n) => suits(x.type, es[n]) && !seen.has(x.i) && seen.add(x.i));
}

/** 整句拆成词 */
function split(q) {
  const cs = [...q].slice(0, 60), out = [];
  for (let i = 0; i < cs.length;) {
    let n = Math.min(10, cs.length - i), hit = null;
    for (; n > 0; n--) {
      const s = cs.slice(i, i + n).join('');
      if (n === 1 && !HAN.test(s)) continue;
      hit = exact(s)[0];
      if (hit === undefined && n > 1) {
        const c = Deinflect.candidates(s).filter(c => !c.weak && Deinflect.isVerb(c.type) || c.type === 'adj').find(c => has(c.base));
        if (c) hit = exact(c.base)[0];
      }
      if (hit !== undefined) break;
    }
    if (n && hit !== undefined && !out.includes(hit)) out.push(hit);
    i += n || 1;
  }
  return out;
}

/* ---------- 拼音 ---------- */

const toneless = s => s.toLowerCase().normalize('NFD').replace(/[\u0300\u0301\u0304\u030c]/g, '').normalize('NFC').replace(/ü/g, 'v').replace(/\d/g, ' ');
let syllables = null;
/** 能否完整地读作拼音 */
function isPinyin(q) {
  syllables ||= new Set([...sound.values()].flat());
  return toneless(q).split(/[^a-z]+/).filter(Boolean).every(s => {
    const ok = [true];
    for (let i = 1; i <= s.length; i++) for (let n = 1; n <= 6 && n <= i; n++) if (ok[i - n] && syllables.has(s.slice(i - n, i))) { ok[i] = true; break; }
    return ok[s.length];
  }) && /[a-z]/i.test(q);
}
/** 按拼音找中文词，返回 zh-ja.json 的键 */
function byPinyin(q, max) {
  const parts = toneless(q).split(/[^a-z]+/).filter(Boolean), s = parts.join('');
  if (!s) return [];
  const cuts = new Set(); let at = 0;
  for (const p of parts) cuts.add(at += p.length);
  const crosses = (a, b) => { for (let i = a + 1; i < b; i++) if (cuts.has(i)) return true; return false; };
  // 返回扣分，不符为 99
  const go = (cs, i, at) => {
    if (at === s.length) return i === cs.length ? 0 : 20 + (cs.length - i) * 4;
    if (i === cs.length) return 99;
    let top = 99;
    (sound.get(cs[i]) || []).forEach((r, n) => {
      if (s.startsWith(r, at) && !crosses(at, at + r.length)) top = Math.min(top, go(cs, i + 1, at + r.length) + (n ? 8 : 0));
    });
    return top;
  };
  const hits = [];
  let head = '', ok = false;
  for (const k of zh.keys) {
    const c = String.fromCodePoint(k.codePointAt(0));
    if (c !== head) { head = c; ok = (sound.get(c) || []).some(r => s.startsWith(r)); }
    if (!ok) continue;
    const cost = go([...k], 0, 0);
    if (cost < 99) hits.push([keyRank(k) - cost * 3, k]);
  }
  return hits.sort((a, b) => b[0] - a[0]).slice(0, max).map(h => h[1]);
}
function keyRank(k) {
  const [a, b = []] = zh.map[k];
  return a.length ? words.rank[a[0]] : words.rank[b[0]] - 40;
}

/* ---------- 页面元件 ---------- */

const url = w => '#' + encodeURIComponent(w);
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs) if (attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
  n.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return n;
}
const ja = (...kids) => el('span', { lang: 'ja' }, ...kids);
const link = (w, text = w) => el('a', { href: url(w), lang: 'ja' }, text);
const linkIf = w => (has(w) ? link(w) : ja(w));
const row = (name, ...value) => el('div', {}, el('dt', {}, name), el('dd', {}, ...value));
const joined = (nodes, by = '、') => nodes.flatMap((n, i) => (i ? [by, n] : [n]));
const section = (title, ...kids) => el('section', {}, el('h2', {}, title), ...kids);
const langSection = (l, title, ...kids) => el('section', {}, el('h2', { lang: l === 'ja' ? undefined : TAG_OF[l] }, title), ...kids);
const button = (text, fn) => { const b = el('button', { type: 'button', class: 'more' }, text); b.addEventListener('click', fn); return b; };
const tip = (...kids) => el('p', { class: 'form' }, ...kids);

const out = (base, w) => el('a', { class: 'x', href: base + encodeURIComponent(w), rel: 'noopener' }, w);
// 中文释义里的词链接到 ChiDict，英文实词链接到 EnDict
const segmenter = window.Intl?.Segmenter ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
const chinese = s => (segmenter ? [...segmenter.segment(s)].map(x => x.segment) : [...s])
  .map(w => (/^\p{Script=Han}+$/u.test(w) ? out(CHIDICT, w) : w));
const STOP = new Set('a an the to of in on at by for from with and or as is are be been was were it its that this which who whom whose one ones oneself someone something etc not no into onto up out off over than then very so such any some other esp occ usu orig eg ie sb sth'.split(' '));
const latin = s => s.split(/([A-Za-z][A-Za-z'’-]*[A-Za-z])/).map((w, i) => (i % 2 && !STOP.has(w.toLowerCase()) ? out(ENDICT, w) : w));
const text = (lang, s) => (lang === 'zh' ? chinese(s) : lang === 'en' ? latin(s) : [s]);
const refs = (list, en) => joined(list.map(x => { const [w, ...more] = x.split('・'); const t = has(x) ? x : w; return [linkIf(t), t === x || !more.length ? '' : en ? ` (${more.join('・')})` : `（${more.join('・')}）`]; }).map(n => el('span', {}, ...n)), en ? ', ' : '、');

function example(x) {
  return el('div', { class: 'ex' }, el('p', { lang: 'ja' }, x.ja), x.zh && el('p', { lang: 'zh-CN' }, x.zh), x.en && el('p', { lang: 'en' }, x.en));
}
function examples(list, first = 2, lang = 'ja') {
  if (!list.length) return [];
  const more = list.slice(first);
  return [...list.slice(0, first).map(example), more.length ? el('details', { class: 'morex' }, el('summary', {}, NOTE[lang].more(more.length)), ...more.map(example)) : null];
}
// 每种释义里的例句：序号 s 指向相应语种的第几条
const EX_LANG = { jawikt: 'ja', zhwikt: 'zh', zhwikt_bot: 'zh', tatoeba: 'en' };
const noteOf = src => meta.notes[src];

/** 一个语种的全部释义。有说明的来源（版权不明、经英文对应）单独成组，说明写在组前 */
function senses(e, lang) {
  const groups = new Map();
  (e[lang] || []).forEach((d, s) => {
    const g = noteOf(d.src) ? d.src : '';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push([d, s]);
  });
  const parts = [], en = lang === 'en', N = NOTE[lang], by = N.by, zhTag = TAG_OF.zh;
  for (const g of ['', ...Object.keys(meta.notes)]) {
    const list = groups.get(g);
    if (!list) continue;
    if (g) parts.push(el('p', { class: 'src', lang: zhTag }, noteOf(g)));
    let last = '';
    const items = list.map(([d, s]) => {
      const li = el('li');
      const pos = [d.pos || []].flat().map(p => (en ? Labels.en.pos(p) : p)).join(by);
      if (pos && pos !== last) li.append(el('p', { class: 'pos', lang: TAG_OF[lang] }, pos));
      last = pos;
      const tags = [d.tag || []].flat().map(t => (en ? Labels.en.tag(t) : t));
      li.append(el('p', { class: 'def', lang: TAG_OF[lang] }, tags.length ? el('span', { class: 'tag' }, tags.join(by)) : null, ...text(lang, d.def)));
      const more = [];
      if (d.only) more.push([N.only, ...joined(d.only.map(w => ja(w)), by)]);
      if (d.from) more.push([N.from, d.from.map(Labels.en.origin).join(by)]);
      if (d.note) more.push([en ? d.note : ja(d.note)]);
      if (d.via) more.push(['经英文 ', el('span', { lang: 'en' }, d.via)]);
      if (d.see) more.push([N.see, ...refs(d.see, en)]);
      if (d.ant) more.push([N.ant, ...refs(d.ant, en)]);
      if (more.length) li.append(el('p', { class: 'say', lang: TAG_OF[lang] }, ...joined(more.map(m => el('span', {}, ...m)), N.end)));
      li.append(...examples((e.ex || []).filter(x => EX_LANG[x.src] === lang && x.s === s), 2, lang).filter(Boolean));
      return li;
    });
    parts.push(items.length > 1 ? el('ol', {}, ...items) : el('div', { class: 'one' }, ...items[0].childNodes));
  }
  return parts;
}

function heading(w, lang = 'ja') {
  const n = size(w);
  return el('h1', { class: n > 8 ? 'long' : undefined, lang }, ...(n > 1 && lang === 'ja' ? [...w].map(c => (HAN.test(c) ? link(c) : c)) : [w]));
}

/** 词条 */
function article(e, langs) {
  const a = el('article', {}, heading(e.k));
  const inf = w => (e.inf?.[w] ? el('span', { class: 'say' }, `（${e.inf[w].map(Labels.inf).join('、')}）`) : null);
  const reads = (e.r || []).filter(r => r !== e.k);
  if (reads.length) {
    a.append(el('p', { class: 'reading', lang: 'ja' }, ...joined(reads.map(r => el('span', {}, r, inf(r),
      e.restr?.[r] && !e.restr[r].includes(e.k) ? el('span', { class: 'say' }, `（${e.restr[r].join('、')}）`) : null)))));
  }
  const common = (e.pri || []).some(p => /^(ichi|news|spec|gai)1$/.test(p));
  const facts = [...(common ? ['常用語'] : []), ...(e.pos || []).map(Labels.pos), ...(e.uk && HAN.test(e.k) ? ['通常は仮名書き'] : [])];
  if (facts.length) a.append(el('p', { class: 'pos' }, facts.join('　')));
  if (e.forms) a.append(el('p', { class: 'say' }, 'その他の表記：', ...joined(e.forms.map(f => el('span', { lang: 'ja' }, f, inf(f))))));

  let any = false;
  for (const l of langs) {
    if (!e[l]?.length) continue;
    any = true;
    a.append(langSection(l, TITLE_OF[l], ...senses(e, l)));
  }
  if (!any) {
    const others = LANGS.all.filter(l => e[l]?.length);
    a.append(el('p', { class: 'say' }, `この項目には${LANG_NAME[langs[0]]}がありません。`, button(`${others.map(l => LANG_NAME[l]).join('と')}を見る`, () => setMode('all'))));
  }
  const loose = (e.ex || []).filter(x => x.s === undefined && langs.includes(EX_LANG[x.src] || 'ja'));
  if (loose.length) {
    const src = uniq(loose.map(x => noteOf(x.src)).filter(Boolean));
    a.append(section('用例', ...src.map(t => el('p', { class: 'src', lang: 'zh-CN' }, t)), ...examples(loose, 3).filter(Boolean)));
  }
  const near = el('dl', { class: 'facts' });
  if (e.syn) near.append(row('類義語', ...joined(e.syn.map(linkIf))));
  if (e.ant) near.append(row('対義語', ...joined(e.ant.map(linkIf))));
  if (near.children.length && langs.includes('ja')) a.append(near);
  return a;
}

/** 单字卡 */
function kanjiCard(e, langs = LANGS.all) {
  const facts = el('dl', { class: 'facts' });
  const kun = k => el('span', { lang: 'ja' }, ...k.split('.').flatMap((x, i) => (i ? [el('span', { class: 'okuri' }, x)] : [x])));
  if (e.on) facts.append(row('音読み', ja(e.on.join('、'))));
  if (e.kun) facts.append(row('訓読み', ...joined(e.kun.map(kun))));
  if (e.py) facts.append(row('ピンイン', el('span', { lang: 'zh-Latn' }, e.py.join('、'))));
  facts.append(row('部首', ja(String.fromCodePoint(0x2f00 + e.rad - 1).normalize('NFKC')), `　${e.strokes}画`));
  const level = [e.grade && Labels.grade(e.grade), e.jlpt && `旧JLPT ${e.jlpt}級`, e.freq && `新聞での使用頻度 ${e.freq}位`].filter(Boolean);
  if (level.length) facts.append(row('水準', level.join('、')));
  for (const [k, name] of [['old', '旧字体'], ['new', '新字体'], ['simp', '簡体字'], ['trad', '繁体字']]) if (e[k]) facts.append(row(name, ...joined(e[k].map(c => link(c)))));
  if (e.nanori) facts.append(row('名乗り', ja(e.nanori.join('、'))));
  const a = el('article', {}, el('div', { class: 'charhead' }, el('h1', { class: 'big', lang: 'ja' }, e.k), facts));
  for (const l of langs) {
    if (l === 'en' ? e.en : e[l]) a.append(langSection(l, l === 'zh' ? '中文字义' : TITLE_OF[l], ...(l === 'en' ? [el('p', { class: 'def', lang: 'en' }, ...latin(e.en.join('; ')))] : senses(e, l))));
  }
  a.append(el('p', { class: 'out' }, el('a', { href: CHIDICT + encodeURIComponent(fold(e.k)), rel: 'noopener' }, `ChiDict で「${fold(e.k)}」を見る`)));
  return a;
}
/** 查一个字：日语里不用这个字形时，给出日语的写法（铁 → 鉄） */
async function kanjiCards(c, langs) {
  const all = (await Promise.all(uniq([c, ...(variants.get(c) || [])]).map(kanji))).filter(Boolean);
  const used = all.filter(e => e.on || e.kun).sort((a, b) => (a.freq || 9999) - (b.freq || 9999) || (a.grade || 99) - (b.grade || 99));
  const mine = all.find(e => e.k === c), main = mine && used.includes(mine) ? mine : used[0] || mine;
  if (!main) return [];
  const list = [];
  if (main.k !== c) list.push(tip(`「${c}」は日本語では `, link(main.k), ' と書きます。'));
  list.push(kanjiCard(main, langs));
  const rest = used.filter(e => e !== main);
  if (rest.length) list.push(tip('関連する字体：', ...joined(rest.map(e => link(e.k)))));
  return list;
}

// 列表里的简短释义：只用没有附加说明的来源
function brief(e, langs) {
  for (const l of langs.length > 1 ? ['zh', 'en', 'ja'] : langs) {
    const d = (e[l] || []).filter(d => !noteOf(d.src)).slice(0, 2).map(d => d.def.replace(/[。．]$/, ''));
    if (d.length) return el('span', { class: 'brief', lang: TAG_OF[l] }, d.join('；'));
  }
  return null;
}
function item(i, langs) {
  const p = words.parts(i), li = el('li', {}, link(p.k));
  if (p.r.length) li.append(el('span', { class: 'kana', lang: 'ja' }, p.r.slice(0, 2).join('、')));
  entry(i).then(e => { const b = brief(e, langs); if (b) li.append(b); }).catch(() => {});
  return li;
}
/** 一组可以逐步展开的条目 */
function group(title, list, make, { first = 12, step = 40, cls = 'rows', note } = {}) {
  if (!list.length) return null;
  const ul = el('ul', { class: cls }, ...list.slice(0, first).map(make));
  const s = el('section', { class: 'group' }, el('h2', {}, title, el('span', { class: 'count' }, String(list.length))), note && el('p', { class: 'src' }, note), ul);
  let at = first;
  if (list.length > at) {
    const more = button('もっと見る', () => {
      const old = at;
      at += step;
      ul.append(...list.slice(old, at).map(make));
      ul.children[old].querySelector('a')?.focus();
      if (at >= list.length) more.remove();
    });
    s.append(more);
  }
  return s;
}
const rows = (title, list, langs, opt) => group(title, list, i => item(i, langs), opt);

/* ---------- 各方向的结果 ---------- */

const FULL = 4;
const stepsText = x => x.steps.join(' → ');

/** 日语：词头、读音、变化形、含有它的词 */
async function japanese(q, langs, { loose = true } = {}) {
  let ids = exact(q);
  const latinOnly = isLatin(q);
  if (latinOnly) ids = uniq([...ids, ...Search.romaji(q).flatMap(exact)]);
  const list = [];
  if (langs.length === 1 && ids.length > 1) { // 只看一种释义时，有这种释义的在前
    const head = ids.slice(0, 12), es = await Promise.all(head.map(entry));
    ids = [...head.filter((_, n) => es[n][langs[0]]), ...head.filter((_, n) => !es[n][langs[0]]), ...ids.slice(12)];
  }
  const verbs = latinOnly ? (ids.length ? [] : (await Promise.all(Search.romaji(q).slice(0, 4).map(k => inflected(k, false)))).flat())
    : (await inflected(q, !ids.length)).filter(x => !ids.includes(x.i));
  const same = ids.filter(i => words.parts(i).k === q).length;
  const full = ids.slice(0, Math.max(FULL, Math.min(same, 8)));
  const heads = l => joined(uniq(l.map(i => words.parts(i).k)).slice(0, 16).map(k => link(k)));
  if (ids.length) {
    if (uniq(ids.map(i => words.parts(i).k)).length > 1) list.push(tip(`読みや表記が同じ語（${ids.length}）：`, ...heads(ids)));
    if (verbs.length) list.push(tip('活用形の可能性：', ...joined(verbs.slice(0, 4).map(x => el('span', {}, link(x.base), `（${stepsText(x)}）`)))));
    list.push(...(await Promise.all(full.map(entry))).map(e => article(e, langs)));
    list.push(rows('読みや表記が同じその他の語', ids.slice(full.length), langs));
  } else if (verbs.length) {
    const top = verbs.slice(0, 3);
    for (const [n, e] of (await Promise.all(top.map(x => entry(x.i)))).entries()) {
      list.push(tip(ja(`「${q}」`), 'は ', link(top[n].base), ` の活用形です：${stepsText(top[n])}`), article(e, langs));
    }
    if (verbs.length > top.length) list.push(rows('その他の原形の候補', verbs.slice(3).map(x => x.i), langs));
  }
  if (loose) {
    const base = latinOnly ? Search.romaji(q)[0] : fold(q);
    if (base) {
      const { pre, mid } = words.partial(fold(base));
      const w = latinOnly ? base : q;
      list.push(rows(`「${w}」で始まる語`, pre.slice(0, 3000), langs));
      if (size(base) > 1 || HAN.test(base)) list.push(rows(`「${w}」を含む語`, mid.slice(0, 3000), langs));
    }
  }
  return { list: list.filter(Boolean), hit: ids.length + verbs.length > 0 };
}

const zhLine = k => {
  const [a, b = []] = zh.map[k], all = a.length ? a : b;
  return el('li', {}, el('a', { href: url(k), lang: 'zh-CN' }, k), ' → ', ...joined(uniq(all.map(i => words.parts(i).k)).slice(0, 6).map(w => link(w))), a.length ? null : el('span', { class: 'say' }, '（参考）'));
};
/** 汉和：中文词 → 日语词条 */
async function fromChinese(q, langs) {
  await loadZh();
  const k = fold(q), hit = own(zh.map, k), list = [];
  if (hit) {
    list.push(rows(`中国語「${q}」に当たる日本語`, hit[0], langs, { first: 20 }));
    list.push(rows('参考訳語', hit[1] || [], langs, { first: 8, note: '英語を介して自動的に対応させた訳語です。参考としてご覧ください。' }));
  }
  const near = zh.keys.filter(x => x !== k && x.includes(k)).map(x => [keyRank(x) - (x.length - k.length) * 6, x]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  list.push(group(`「${q}」を含む中国語`, near.slice(0, 1000), zhLine, { cls: 'pairs' }));
  return { list: list.filter(Boolean), hit: !!hit || near.length > 0 };
}
async function fromPinyin(q) {
  const [chars] = await Promise.all([loadKanji(), loadZh()]);
  const s = toneless(q).replace(/[^a-z]/g, '');
  const single = chars.filter(x => x.p.includes(s)).sort((a, b) => a.f - b.f || (a.p[0] === s ? 0 : 1) - (b.p[0] === s ? 0 : 1)).map(x => x.c);
  const keys = byPinyin(q, 500);
  const list = [
    group(`ピンイン ${q} の漢字`, single, c => el('li', {}, link(c)), { first: 30, step: 100, cls: 'words chars' }),
    group(`ピンイン ${q} の中国語`, keys, zhLine, { first: 20, cls: 'pairs' }),
  ].filter(Boolean);
  return { list, hit: list.length > 0 };
}

function englishPage(word, e, langs) {
  const a = el('article', {}, heading(e.w?.[0][0] || word, 'en'));
  const groups = new Map();
  for (const w of e.w || []) { if (!groups.has(w[1])) groups.set(w[1], []); groups.get(w[1]).push(w); }
  const term = t => {
    const [k, r] = Array.isArray(t) ? t : [words.parts(t).k, words.parts(t).r[0]];
    return el('li', {}, linkIf(k), r && r !== k ? el('span', { class: 'kana', lang: 'ja' }, r) : null);
  };
  for (const [pos, list] of groups) {
    a.append(section(pos || 'Meaning', el('ol', { class: 'trans' }, ...list.map(([, , gloss, terms]) =>
      el('li', {}, gloss && el('p', { class: 'gloss', lang: 'en' }, gloss), el('ul', { class: 'words' }, ...terms.map(term)))))));
  }
  const add = s => s && a.append(s);
  add(rows(`英語の意味が「${word}」の語`, e.g || [], langs));
  add(rows(`英語の意味に「${word}」を含む語`, e.t || [], langs, { first: e.w || e.g ? 6 : 20 }));
  a.append(el('p', { class: 'out' }, el('a', { href: ENDICT + encodeURIComponent(word), rel: 'noopener' }, 'EnDict で英語の意味を見る')));
  return a;
}
/** 英和：这个词本身，加上它的原形（went → go） */
async function fromEnglish(q, langs) {
  const k = enKey(q), list = [];
  if (!k) return { list, hit: false };
  const e = await english(k);
  const bases = [];
  if (/^[a-z'-]+$/.test(k)) {
    for (const c of Forms.candidates(k)) {
      if (bases.some(b => b.base === c.base)) continue;
      const b = await english(c.base);
      if (b && (b.w || b.g)) bases.push({ ...c, e: b });
      if (bases.length === 2) break;
    }
  }
  const strong = e && (e.w || e.g);
  const page = () => list.push(englishPage(k, e, langs));
  if (e?.w) page(); // 只有零星释义用到变化形时，原形在前
  for (const b of bases) list.push(tip(`「${k}」は `, el('a', { href: url(b.base) }, b.base), ` の${Labels.form(b.label)}です。`), englishPage(b.base, b.e, langs));
  if (e && !e.w) page();
  return { list, hit: !!(strong || bases.length), some: !!e };
}

/* ---------- 输入提示 ---------- */

let options = [], active = -1;

async function suggest() {
  const key = clean(input.value);
  if (!key) return close();
  await ready;
  const list = [];
  const push = (word, note) => { if (list.length < 8 && !list.some(o => o.word === word)) list.push({ word, note }); };
  const add = i => { const p = words.parts(i); push(p.k, p.r[0] && p.r[0] !== p.k ? p.r[0] : ''); };
  const jp = mode !== 'zj' && mode !== 'ej', f = fold(key);
  if (isWild(key)) words.wild(f, 8).forEach(add);
  else if (isLatin(key)) {
    let en = [];
    if (mode === 'all' || mode === 'ej') {
      const k = enKey(key);
      const s = k ? await shard('en', meta.estarts, k, cmp).catch(() => ({ rows: {} })) : { rows: {} };
      en = Object.keys(s.rows).filter(x => x.startsWith(k) && (s.rows[x].w || s.rows[x].g))
        .map(x => [(x === k ? 999 : 0) + (s.rows[x].w ? 30 : 0) + Math.max(0, ...(s.rows[x].g || []).slice(0, 1).map(i => words.rank[i])) - x.length * 4, x]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
      en.slice(0, jp ? +(en[0] === k) : 8).forEach(x => push(x, '英'));
    }
    if (jp) {
      const kanas = Search.kana(key.toLowerCase(), true) || [];
      const hits = uniq([...exact(key), ...Search.romaji(key).flatMap(exact)]);
      const more = kanas.flatMap(k => words.partial(fold(k)).pre.slice(0, 8)).sort((a, b) => words.rank[b] - words.rank[a]);
      uniq([...hits, ...more]).slice(0, 5).forEach(add);
    }
    if (mode === 'zj' && isPinyin(key)) { await loadZh(); byPinyin(key, 8).forEach(k => push(k, '中')); }
    en.forEach(x => push(x, '英'));
  } else {
    if (jp) {
      const hits = exact(key);
      hits.slice(0, 5).forEach(add);
      if (!hits.length) (await inflected(key, false).catch(() => [])).slice(0, 3).forEach(x => add(x.i));
      const { pre, mid } = words.partial(f);
      pre.slice(0, 8).forEach(add);
      if (size(f) > 1) mid.slice(0, 8).forEach(add);
    }
    if (mode === 'zj' && HAN.test(key)) await loadZh();
    if (zh && HAN.test(key) && (mode === 'zj' || mode === 'all')) {
      if (own(zh.map, f)) push(key, '中');
      if (mode === 'zj') zh.keys.filter(k => k.startsWith(f) && k !== f).map(k => [keyRank(k) - k.length * 6, k]).sort((a, b) => b[0] - a[0]).slice(0, 8).forEach(x => push(x[1], '中'));
    }
  }
  if (clean(input.value) !== key) return;
  options = list;
  active = -1;
  box.replaceChildren(...options.map((o, n) => {
    const li = el('li', { id: 'opt' + n, role: 'option', 'aria-selected': 'false', lang: o.note === '英' ? 'en' : o.note === '中' ? 'zh-CN' : 'ja' }, o.word);
    if (o.note) li.append(el('span', { class: 'note' }, o.note));
    li.addEventListener('mousedown', ev => ev.preventDefault());
    li.addEventListener('click', () => go(o.word));
    return li;
  }));
  const open = options.length > 0 && document.activeElement === input;
  box.hidden = !open;
  input.setAttribute('aria-expanded', String(open));
  input.removeAttribute('aria-activedescendant');
}
function close() {
  box.hidden = true;
  active = -1;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}
function move(step) {
  if (box.hidden || !options.length) return;
  active = (active + step + options.length + (active < 0 && step < 0 ? 1 : 0)) % options.length;
  [...box.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === active)));
  box.children[active].scrollIntoView({ block: 'nearest' });
  input.setAttribute('aria-activedescendant', 'opt' + active);
}
const hint = () => suggest().catch(err => console.warn(err));
input.addEventListener('input', hint);
input.addEventListener('focus', () => { if (input.value && clean(input.value) !== clean(current())) hint(); });
input.addEventListener('blur', close);
input.addEventListener('keydown', ev => {
  if (ev.isComposing || ev.keyCode === 229) return;
  if (ev.key === 'ArrowDown') { ev.preventDefault(); move(1); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); move(-1); }
  else if (ev.key === 'Escape' && !box.hidden) { ev.preventDefault(); close(); }
});
$('search').addEventListener('submit', ev => {
  ev.preventDefault();
  const word = active >= 0 ? options[active].word : clean(input.value);
  if (word) go(word);
});

/* ---------- 显示 ---------- */

function current() {
  try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; }
}
function go(word) {
  close();
  input.blur();
  if (current() === word) show().catch(fail); else location.hash = url(word);
}
function setMode(m) {
  mode = m;
  for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
  input.placeholder = HINT[m];
  if (current()) show().catch(fail);
}
tabs.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) setMode(b.dataset.mode); });

const none = (typed, ...more) => el('article', {}, heading(typed, isLatin(typed) ? 'en' : 'ja'), el('p', { class: 'def' }, '見つかりませんでした。'), ...more);
const toAll = text => el('p', {}, text, ' ', button('すべての方向で探す', () => setMode('all')));

let seen = 0;
async function show() {
  const mine = ++seen, typed = current(), q = clean(typed), m = mode, langs = LANGS[m];
  close();
  if (!q) {
    page.innerHTML = HOME;
    input.value = '';
    document.title = TITLE;
    return;
  }
  input.value = typed;
  document.title = typed + ' · 日本語辞書';
  const wait = setTimeout(() => { if (mine === seen && !words) page.replaceChildren(el('p', { class: 'say' }, '辞書を読み込んでいます……')); }, 200);
  try { await ready; } finally { clearTimeout(wait); }
  if (mine !== seen) return;

  // 先显示已有的部分，较慢的部分随后接在后面
  let shown = false;
  const put = nodes => {
    if (mine !== seen) return false;
    if (shown) page.append(...nodes);
    else if (nodes.length) { page.replaceChildren(...nodes); scrollTo(0, 0); shown = true; }
    return true;
  };
  const late = el('p', { class: 'say' }, '漢和を検索しています……');

  if (isWild(q)) {
    const list = [rows(`「${q}」に一致する語`, words.wild(fold(q)), langs, { first: 40 })].filter(Boolean);
    put(list.length ? list : [none(typed)]);
  } else if (m === 'ej') {
    const r = isLatin(q) ? await fromEnglish(q, langs) : { list: [] };
    put(r.list.length ? r.list : [none(typed, isLatin(q) ? null : toAll('英和では英語を入力してください。'))]);
  } else if (m === 'zj') {
    if (isLatin(q)) {
      const r = isPinyin(q) ? await fromPinyin(q) : { list: [] };
      put(r.list.length ? r.list : [none(typed, toAll('漢和では中国語かピンインを入力してください。'))]);
    } else {
      const cards = size(q) === 1 && HAN.test(q) ? await kanjiCards(q, ['zh', 'ja', 'en']) : [];
      const r = await fromChinese(q, langs);
      const list = [...cards, ...r.list];
      put(list.length ? list : [none(typed, toAll('漢和では中国語かピンインを入力してください。'))]);
    }
  } else if (isLatin(q)) {
    const en = m === 'all' ? await fromEnglish(q, langs) : { list: [] };
    const jp = await japanese(q, langs, { loose: !en.hit });
    const list = [...en.list];
    if (jp.hit && en.hit) {
      // 同一串字母既是英文又是罗马音：英文在前，开头指出日语结果在哪里
      const at = el('div', { class: 'second' }, el('h2', {}, `日本語の項目「${q}」`), ...jp.list);
      const heads = uniq([...exact(q), ...Search.romaji(q).flatMap(exact)].map(i => words.parts(i).k)).slice(0, 5);
      list.unshift(tip('日本語：', ...joined(heads.map(k => link(k))), ' ', button('これらの語を見る', () => at.scrollIntoView())));
      list.push(at);
    } else if (jp.hit) list.unshift(...jp.list);
    else list.push(...jp.list);
    if (m === 'all' && isPinyin(q)) {
      if (!en.hit && !jp.hit) {
        const r = await fromPinyin(q);
        list.unshift(...r.list);
      } else list.push(el('p', { class: 'form' }, '中国語のピンインとしても引けます。', button(`ピンイン ${q} を引く`, () => setMode('zj'))));
    }
    put(list.length ? list : [none(typed)]);
  } else {
    const cards = size(q) === 1 && HAN.test(q) ? await kanjiCards(q, langs) : [];
    const jp = await japanese(q, langs);
    const wantZh = m === 'all' && HAN.test(q) && !KANA.test(q);
    const list = [...cards, ...jp.list];
    if (!jp.hit && !cards.length) {
      const pieces = size(q) > 1 ? split(q) : [];
      if (pieces.length) list.push(rows('語に分けて引く', pieces, langs, { first: 20 }));
    }
    if (!wantZh) put(list.length ? list : [none(typed, m === 'all' ? el('p', {}, '表記を変えるか、思い出せない字を ? に置き換えてみてください。例：日?語') : toAll('この方向では結果がありません。'))]);
    else {
      // 日语里没有这个词时，汉和结果放在最前面
      const pos = el('div');
      put(jp.hit || cards.length ? [...cards, ...jp.list, pos, late] : [late, pos, ...list]);
      if (jp.hit || cards.length) { const first = jp.list.findIndex(n => n.classList.contains('group')); if (first >= 0) jp.list[first].before(pos, late); }
      try {
        const r = await fromChinese(q, langs);
        if (mine !== seen) return;
        late.remove();
        pos.replaceWith(...r.list);
        if (!r.list.length && !list.length) page.replaceChildren(none(typed));
        else if (!r.hit && !jp.hit && !cards.length) page.prepend(none(typed));
      } catch (err) {
        console.warn(err);
        late.replaceChildren('漢和のデータを読み込めませんでした。接続を確認してください。', button('もう一度試す', () => show().catch(fail)));
      }
    }
  }
}

function fail(err) {
  console.error(err);
  page.replaceChildren(el('article', {}, el('p', { class: 'def' }, '辞書を読み込めませんでした。接続を確認してください。'),
    button('もう一度試す', () => (words ? show() : load().then(show)).catch(fail))));
}

addEventListener('hashchange', () => show().catch(fail));
document.addEventListener('keydown', ev => {
  if (ev.key === '/' && document.activeElement !== input) { ev.preventDefault(); input.focus(); input.select(); }
});

load();
show().catch(fail);

/* ---------- 离线 ---------- */

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn(err));
  offline().catch(err => console.warn(err));
}

async function offline() {
  const btn = $('offline');
  await ready;
  if (!window.caches) return;
  const name = 'jadict-data-' + meta.version;
  const files = ['words.txt', 'han.json', 'kanji.txt', 'zh-ja.json', ...[['s', meta.starts], ['en', meta.estarts], ['k', meta.kstarts]].flatMap(([d, l]) => l.map((_, n) => `${d}/${n}.json`))]
    .map(f => new URL(`data/${f}?v=${meta.version}`, location.href).href);
  const have = async () => new Set((await (await caches.open(name)).keys()).map(r => r.url));
  const done = () => { btn.textContent = 'オフラインで使えます'; btn.disabled = true; };
  btn.textContent = `端末に保存してオフラインで使う（${meta.mb} MB）`;
  btn.hidden = false;
  let got = await have();
  if (files.every(u => got.has(u))) return done();
  const save = async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      got = await have();
      const cache = await caches.open(name), todo = files.filter(f => !got.has(f));
      let left = todo.length;
      await Promise.all(Array.from({ length: 6 }, async () => {
        while (todo.length) {
          await cache.add(todo.pop());
          left--;
          btn.textContent = `保存中 ${Math.floor(100 * (1 - left / files.length))}%`;
        }
      }));
      navigator.storage?.persist?.();
      done();
    } catch (err) {
      console.warn(err);
      btn.disabled = false;
      btn.textContent = '保存が中断しました。押すと再開します';
    }
  };
  btn.addEventListener('click', save);
  addEventListener('appinstalled', save); // 安装成应用后自动保存
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) save();
}

/* ---------- 安装 ---------- */

let installer = null;
addEventListener('beforeinstallprompt', ev => {
  ev.preventDefault();
  installer = ev;
  $('install').hidden = false;
});
addEventListener('appinstalled', () => { $('install').hidden = true; });
$('install').addEventListener('click', () => {
  $('install').hidden = true; // 浏览器每次只允许弹一次
  installer?.prompt();
  installer = null;
});
