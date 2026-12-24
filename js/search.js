/*
 * 词头检索：不涉及页面，网页和 Node 都能用。
 * 归一化规则与 tools/norm.mjs 相同，改一处要改两处。
 */
(function (root) {
  'use strict';

  const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  /** groups：data/han.json 的 fold，每组异体字的第一个字是归一化键 */
  function folder(groups) {
    const key = new Map();
    for (const g of groups) { const [k, ...rest] = g; for (const c of rest) key.set(c, k); }
    const fold = s => { let o = ''; for (const c of hira(s.normalize('NFKC').toLowerCase())) o += key.get(c) ?? c; return o; };
    fold.key = key;
    return fold;
  }
  const enKey = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/^(?:to|an?|the) (?=.)/, '');

  // 全部写法连成一个长字符串来查。每个写法前面有一个标记：词头、读音、其他写法；行尾是 END
  const HEAD = 1, KANA = 2, OTHER = 3, END = 10;

  /** text：data/words.txt */
  function index(text, fold) {
    const lines = text.split('\n'), count = lines.length;
    const src = text.normalize('NFKC').toLowerCase();
    const map = new Uint16Array(65536);
    for (let i = 0; i < 65536; i++) map[i] = i;
    for (let c = 0x30a1; c <= 0x30f6; c++) map[c] = c - 0x60;
    const wide = new Map(); // 涉及扩展区汉字的，逐个处理
    for (const [c, k] of fold.key) if (c.length === 1 && k.length === 1) map[c.charCodeAt(0)] = k.charCodeAt(0); else { wide.set(c, k); if (c.length === 1) map[c.charCodeAt(0)] = 0; }

    const out = new Uint16Array(src.length + count * 2 + 64);
    const start = new Uint32Array(count + 1), rank = new Uint8Array(count);
    const keys = []; // 每个写法的起点
    let o = 0, line = 0, field = 0, open = false, n = 0;
    const mark = m => { out[o++] = m; keys.push(o); open = true; };
    start[0] = 0; mark(HEAD);
    for (let i = 0; i < src.length; i++) {
      const c = src.charCodeAt(i);
      if (c === 10) { rank[line] = n; out[o++] = END; start[++line] = o; field = 0; n = 0; mark(HEAD); continue; }
      if (c === 9) { field++; open = false; continue; }
      if (field === 2) { n = n * 10 + c - 48; continue; }
      if (c === 59 && field) { open = false; continue; }
      if (!open) mark(field === 1 ? KANA : OTHER);
      const m = map[c];
      if (m && (c < 0xd800 || c > 0xdbff)) { out[o++] = m; continue; }
      const ch = m ? src.slice(i, i + 2) : src[i], to = wide.get(ch) ?? ch;
      for (let j = 0; j < to.length; j++) out[o++] = to.charCodeAt(j);
      if (m) i++;
    }
    rank[line] = n; out[o++] = END; start[count] = o;
    let blob = '';
    for (let i = 0; i < o; i += 32768) blob += String.fromCharCode.apply(null, out.subarray(i, Math.min(o, i + 32768)));
    blob = [blob].join('');

    const SIZE = 1 << 21, table = new Uint32Array(SIZE); // 写法 → 位置，开放寻址
    for (const at of keys) {
      let h = 0;
      for (let i = at; out[i] > 31; i++) h = Math.imul(h ^ out[i], 0x01000193) + i - at | 0;
      h = (h ^ h >>> 15) & SIZE - 1;
      while (table[h]) h = h + 1 & SIZE - 1;
      table[h] = at;
    }

    const lineAt = p => { let lo = 0, hi = count - 1; while (lo < hi) { const m = lo + hi + 1 >> 1; if (start[m] <= p) lo = m; else hi = m - 1; } return lo; };
    const end = p => { while (blob.charCodeAt(p) > 31) p++; return p; };
    const parts = i => {
      const [k, kana = '', , more = ''] = lines[i].split('\t');
      return { k, r: kana ? kana.split('；') : [], more: more ? more.split('；') : [] };
    };

    /** 写法完全相同的词条：行号 → 标记（HEAD、KANA、OTHER 中最前的）。q 已归一化 */
    function exact(q) {
      const hits = new Map();
      if (!q) return hits;
      let h = 0;
      for (let i = 0; i < q.length; i++) h = Math.imul(h ^ q.charCodeAt(i), 0x01000193) + i | 0;
      h = (h ^ h >>> 15) & SIZE - 1;
      for (; table[h]; h = h + 1 & SIZE - 1) {
        const at = table[h];
        if (!blob.startsWith(q, at) || blob.charCodeAt(at + q.length) > 31) continue;
        const i = lineAt(at), m = blob.charCodeAt(at - 1);
        if (!(hits.get(i) <= m)) hits.set(i, m);
      }
      return hits;
    }
    /** 开头是 q 的和其他位置含有 q 的词条，不含写法完全相同的。按常用度和长短排序 */
    function partial(q) {
      const pre = new Map(), mid = new Map(), same = new Set();
      for (let p = blob.indexOf(q); p >= 0; p = blob.indexOf(q, p + 1)) {
        const i = lineAt(p), first = blob.charCodeAt(p - 1) < 32, e = end(p + q.length);
        if (first && e === p + q.length) { same.add(i); continue; }
        const score = rank[i] - (e - p - q.length) * 3 - (first ? 0 : 6);
        const m = first ? pre : mid;
        if (!(m.get(i) >= score)) m.set(i, score);
      }
      const list = (m, not) => [...m].filter(x => !same.has(x[0]) && !not?.has(x[0])).sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(x => x[0]);
      return { pre: list(pre), mid: list(mid, pre) };
    }
    /** ? 代替一个字，* 代替几个字 */
    function wild(q, max = 500) {
      const any = '[^\\x00-\\x1f]';
      const body = [...q].map(c => (c === '?' ? any : c === '*' ? any + '*' : c.replace(/[\\^$.*+?()[\]{}|\/-]/, '\\$&'))).join('');
      const re = new RegExp(`(?<=[\\x01-\\x03])${body}(?=[\\x00-\\x1f])`, 'gu'), hits = new Map();
      for (const m of blob.matchAll(re)) {
        const i = lineAt(m.index), score = rank[i] - m[0].length * 2;
        if (!(hits.get(i) >= score)) hits.set(i, score);
      }
      return [...hits].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, max).map(x => x[0]);
    }
    return { count, rank, parts, exact, partial, wild, has: q => exact(q).size > 0 };
  }

  /* ---------- 罗马音 ---------- */

  const KANA_OF = {};
  const put = (c, s, vowels = 'aiueo') => [...vowels].forEach((v, i) => { const k = s.split(' ')[i]; if (k && k !== '-') KANA_OF[c + v] ??= k; });
  put('', 'あ い う え お'); put('k', 'か き く け こ'); put('s', 'さ し す せ そ'); put('t', 'た ち つ て と'); put('n', 'な に ぬ ね の');
  put('h', 'は ひ ふ へ ほ'); put('m', 'ま み む め も'); put('r', 'ら り る れ ろ'); put('g', 'が ぎ ぐ げ ご'); put('z', 'ざ じ ず ぜ ぞ');
  put('d', 'だ ぢ づ で ど'); put('b', 'ば び ぶ べ ぼ'); put('p', 'ぱ ぴ ぷ ぺ ぽ'); put('y', 'や - ゆ いぇ よ'); put('w', 'わ うぃ - うぇ を');
  put('f', 'ふぁ ふぃ ふ ふぇ ふぉ'); put('v', 'ゔぁ ゔぃ ゔ ゔぇ ゔぉ'); put('sh', 'しゃ し しゅ しぇ しょ'); put('ch', 'ちゃ ち ちゅ ちぇ ちょ');
  put('j', 'じゃ じ じゅ じぇ じょ'); put('ts', 'つぁ つぃ つ つぇ つぉ'); put('l', 'ら り る れ ろ'); put('th', '- てぃ - - -'); put('dh', '- でぃ - - -');
  for (const [c, k] of Object.entries({ ky: 'き', gy: 'ぎ', sy: 'し', zy: 'じ', jy: 'じ', ty: 'ち', cy: 'ち', dy: 'ぢ', ny: 'に', hy: 'ひ', by: 'び', py: 'ぴ', my: 'み', ry: 'り' })) put(c, 'ゃ ぃ ゅ ぇ ょ'.split(' ').map(x => k + x).join(' '));

  /** 罗马音转平假名；不是罗马音则返回 null。partial 时结尾可以是未打完的辅音，返回各种可能 */
  function kana(s, partial = false) {
    s = s.toLowerCase().normalize('NFC');
    let out = '';
    for (let i = 0; i < s.length;) {
      const c = s[i];
      if (/[ '’-]/.test(c)) { if (i && c === '-' ) out += 'ー'; i++; continue; }
      if (/[bcdfghjklmpqrstvwyz]/.test(c) && s[i + 1] === c || c === 't' && s.startsWith('ch', i + 1)) { out += 'っ'; i++; continue; }
      if (c === 'n' && (i + 1 === s.length || !/[aiueoy]/.test(s[i + 1]))) {
        i += s[i + 1] === 'n' && !/[aiueoy]/.test(s[i + 2] || '') ? 2 : 1; // shinbun、konnichiha、hon、honn
        out += 'ん';
        continue;
      }
      if (c === 'm' && /[bp]/.test(s[i + 1] || '')) { out += 'ん'; i++; continue; } // shimbun
      let n = 4;
      while (n && !Object.hasOwn(KANA_OF, s.slice(i, i + n))) n--;
      if (!n || !s.slice(i, i + n)) {
        const rest = s.slice(i);
        if (!partial || rest.length > 2 || /[^a-z]/.test(rest)) return null;
        const ends = [...'aiueo'].map(v => KANA_OF[rest + v]).filter(Boolean);
        return ends.length ? ends.map(e => out + e) : null;
      }
      out += KANA_OF[s.slice(i, i + n)];
      i += n;
    }
    return partial ? [out] : out;
  }
  /** 罗马音可能对应的各种写法：长音 ō 可写 おう、おお、ー；koohii 也查 こーひー */
  function romaji(s) {
    s = s.toLowerCase().normalize('NFC').trim();
    if (!/^[a-zāīūēōâîûêô' ’-]+$/.test(s)) return [];
    const LONG = { ā: ['aa', 'a-'], ī: ['ii', 'i-'], ū: ['uu', 'u-'], ē: ['ei', 'ee', 'e-'], ō: ['ou', 'oo', 'o-'] };
    const plain = s.normalize('NFD').replace(/\u0302/g, '\u0304').normalize('NFC');
    let forms = [''];
    for (const c of plain) forms = forms.flatMap(f => (LONG[c] || [c]).map(x => f + x)).slice(0, 48);
    const out = new Set();
    for (const f of forms) {
      const k = kana(f);
      if (!k) continue;
      out.add(k);
      out.add(kana(f.replace(/([aiueo])\1/g, '$1-').replace(/ou/g, 'o-').replace(/ei/g, 'e-')) || k);
      out.add(kana(f.replace(/([aiueo])\1/g, '$1-')) || k);
    }
    return [...out];
  }

  const api = { folder, enKey, index, kana, romaji, hira, cmp, HEAD, KANA, OTHER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Search = api;
})(typeof self !== 'undefined' ? self : this);
