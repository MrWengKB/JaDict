/*
 * 日语词形还原：食べられなかった → 食べる（可能、被动，否定，过去）。
 * 规则按日语语法自行编写。网页和 tools/test-deinflect.mjs（Node）共用。
 *
 * Deinflect.candidates(词) → [{ base, type, steps, weak }]
 *   type  原形应属的词类，用 Deinflect.fits(type, 词性代码) 核对
 *   steps 从原形到所查词形依次经过的变化
 *   weak  只凭连用形、命令形等很短的词尾推出，容易误中
 */
(function (root) {
  'use strict';

  // 规则：[词尾, 还原成, 所查部分的类, 还原后的类, 名称, 弱]
  // “所查部分的类”是带这个词尾的形式自己继续变化时的类（ない 像形容词那样变），空表示不再变化
  const RULES = [];
  const rule = (from, to, own, out, name, weak) => RULES.push([from, to, own, out, name, !!weak]);

  // 接在五段 i 段、一段词干、し、き 后面
  const AFTER_I = [['ます', 'masu', '礼貌'], ['たい', 'adj', '想要'], ['たがる', 'v5', '（他人）想要'], ['ながら', '', '一边……'],
    ['つつ', '', '……的同时'], ['そう', 'na', '看起来要'], ['なさい', '', '命令'], ['すぎる', 'v1', '过度'], ['過ぎる', 'v1', '过度'],
    ['やすい', 'adj', '容易'], ['にくい', 'adj', '难以'], ['づらい', 'adj', '难以'], ['かた', '', '方法'], ['方', '', '方法'],
    ['はじめる', 'v1', '开始'], ['始める', 'v1', '开始'], ['つづける', 'v1', '继续'], ['続ける', 'v1', '继续'], ['おわる', 'v5', '结束'], ['終わる', 'v5', '结束']];
  // 接在否定词干后面
  const AFTER_A = [['ない', 'adj', '否定'], ['ず', '', '否定（文语）'], ['ずに', '', '否定（不……就）'], ['ないで', '', '否定（不……、别……）'], ['ぬ', '', '否定（文语）'], ['ねば', '', '否定假定'], ['ん', '', '否定（口语）']];
  const AFTER_TE = [['', 'te', 'て形'], ['から', '', '……之后'], ['も', '', '即使'], ['は', '', '……的话'], ['ください', '', '请'], ['下さい', '', '请'],
    ['いる', 'v1', '进行、持续'], ['る', 'v1', '进行、持续（口语）'], ['おる', 'v5', '进行、持续'], ['ある', 'v5', '存续'], ['いく', 'v5', '……下去'], ['行く', 'v5', '……下去'],
    ['くる', 'vk', '……起来、……过来'], ['来る', 'vk', '……起来、……过来'], ['しまう', 'v5', '完成、遗憾'], ['おく', 'v5', '事先'], ['みる', 'v1', '试试'],
    ['ほしい', 'adj', '希望对方'], ['欲しい', 'adj', '希望对方'], ['もらう', 'v5', '请人做'], ['くれる', 'v1', '为我做'], ['あげる', 'v1', '为人做'], ['いただく', 'v5', '请人做（谦让）'], ['くださる', 'v5', '为我做（尊敬）']];
  const AFTER_TA = [['', '', '过去'], ['ら', '', '假定'], ['り', '', '列举']];

  /** te：て 或 で 结尾的形式，如 書いて */
  function teta(te, to, out) {
    const stem = te.slice(0, -1), voiced = te.endsWith('で');
    for (const [s, own, name] of AFTER_TE) rule(te + s, to, own, out, name);
    for (const [s, own, name] of AFTER_TA) rule(stem + (voiced ? 'だ' : 'た') + s, to, own, out, name);
    rule(stem + (voiced ? 'じゃう' : 'ちゃう'), to, 'v5', out, '完成、遗憾（口语）');
    rule(stem + (voiced ? 'じまう' : 'ちまう'), to, 'v5', out, '完成、遗憾（口语）');
    rule(stem + (voiced ? 'どく' : 'とく'), to, 'v5', out, '事先（口语）');
    rule(stem + (voiced ? 'じゃ' : 'ちゃ'), to, '', out, '……的话（口语）');
  }
  const each = (list, stem, to, out) => { for (const [s, own, name] of list) rule(stem + s, to, own, out, name); };

  // 五段
  const ROWS = { う: 'わいえお', く: 'かきけこ', ぐ: 'がぎげご', す: 'さしせそ', つ: 'たちてと', ぬ: 'なにねの', ぶ: 'ばびべぼ', む: 'まみめも', る: 'らりれろ' };
  const TE = { う: 'って', く: 'いて', ぐ: 'いで', す: 'して', つ: 'って', ぬ: 'んで', ぶ: 'んで', む: 'んで', る: 'って' };
  for (const u in ROWS) {
    const [a, i, e, o] = ROWS[u];
    each(AFTER_A, a, u, 'v5');
    rule(a + 'れる', u, 'v1', 'v5', '被动、尊敬');
    rule(a + 'せる', u, 'v1', 'v5', '使役');
    if (u !== 'す') { rule(a + 'す', u, 'v5', 'v5', '使役（短）'); rule(a + 'される', u, 'v1', 'v5', '使役被动'); }
    each(AFTER_I, i, u, 'v5');
    rule(i, u, '', 'v5', '连用形', true);
    rule(e + 'ば', u, '', 'v5', '假定');
    rule(e + 'る', u, 'v1', 'v5', '可能');
    rule(e, u, '', 'v5', '命令', true);
    rule(o + 'う', u, '', 'v5', '意志、劝诱');
    rule(u + 'まい', u, '', 'v5', '否定推量');
    teta(TE[u], u, 'v5');
  }
  for (const k of ['行', 'い', 'ゆ']) teta(k + 'って', k + 'く', 'iku');
  for (const k of ['問', '請', '乞', 'と', 'こ']) teta(k + 'うて', k + 'う', 'v5us');
  // いらっしゃる、くださる、なさる、おっしゃる、ござる
  each(AFTER_I.slice(0, 1), 'い', 'る', 'v5aru');
  rule('い', 'る', '', 'v5aru', '命令', true);

  // 一段
  each(AFTER_A, '', 'る', 'v1');
  each(AFTER_I, '', 'る', 'v1');
  teta('て', 'る', 'v1');
  rule('られる', 'る', 'v1', 'v1', '可能、被动、尊敬');
  rule('れる', 'る', 'v1', 'v1', '可能（口语）');
  rule('させる', 'る', 'v1', 'v1', '使役');
  rule('さす', 'る', 'v5', 'v1', '使役（短）');
  rule('れば', 'る', '', 'v1', '假定');
  rule('よう', 'る', '', 'v1', '意志、劝诱');
  rule('ろ', 'る', '', 'v1', '命令');
  rule('よ', 'る', '', 'v1', '命令（文语）', true);
  rule('まい', 'る', '', 'v1', '否定推量');
  rule('', 'る', '', 'v1', '连用形', true);

  // する。既是动词本身（する、愛する），也接在名词后（勉強する）
  for (const [to, out] of [['する', 'vs'], ['', 'suru']]) {
    each(AFTER_A.filter(x => x[0].startsWith('ない')), 'し', to, out);
    each(AFTER_A.filter(x => /^[ずぬね]/.test(x[0])), 'せ', to, out);
    each(AFTER_I, 'し', to, out);
    teta('して', to, out);
    rule('される', to, 'v1', out, '被动、尊敬');
    rule('させる', to, 'v1', out, '使役');
    rule('できる', to, 'v1', out, '可能');
    rule('出来る', to, 'v1', out, '可能');
    rule('すれば', to, '', out, '假定');
    rule('しよう', to, '', out, '意志、劝诱');
    rule('しろ', to, '', out, '命令');
    rule('せよ', to, '', out, '命令（文语）');
    rule('するまい', to, '', out, '否定推量');
    rule('すまい', to, '', out, '否定推量');
  }
  rule('し', 'する', '', 'vs', '连用形', true);
  rule('する', '', 'vs', 'suru', 'する动词');

  // 来る
  for (const [ko, ki, ku] of [['来', '来', '来'], ['こ', 'き', 'く']]) {
    const to = ku + 'る';
    each(AFTER_A, ko, to, 'vk');
    each(AFTER_I, ki, to, 'vk');
    teta(ki + 'て', to, 'vk');
    rule(ko + 'られる', to, 'v1', 'vk', '可能、被动、尊敬');
    rule(ko + 'れる', to, 'v1', 'vk', '可能（口语）');
    rule(ko + 'させる', to, 'v1', 'vk', '使役');
    rule(ku + 'れば', to, '', 'vk', '假定');
    rule(ko + 'よう', to, '', 'vk', '意志、劝诱');
    rule(ko + 'い', to, '', 'vk', '命令');
    rule(ki, to, '', 'vk', '连用形', true);
  }

  // 礼貌体
  rule('ました', 'ます', '', 'masu', '过去');
  rule('ませんでした', 'ます', '', 'masu', '否定、过去');
  rule('ません', 'ます', '', 'masu', '否定');
  rule('ましょう', 'ます', '', 'masu', '意志、劝诱');
  rule('まして', 'ます', '', 'masu', 'て形');
  rule('ましたら', 'ます', '', 'masu', '假定');

  // 形容词；否定的 ない、想要的 たい 也这样变
  for (const [from, own, name] of [['かった', '', '过去'], ['かったら', '', '假定'], ['かったり', '', '列举'], ['くない', 'adj', '否定'],
    ['くて', '', 'て形'], ['くても', '', '即使'], ['くなる', 'v5', '变得'], ['くする', 'vs', '使之变得'], ['ければ', '', '假定'], ['きゃ', '', '假定（口语）'], ['くちゃ', '', '……的话（口语）'],
    ['かろう', '', '推量'], ['すぎる', 'v1', '过度'], ['過ぎる', 'v1', '过度'], ['そう', 'na', '看起来'], ['さそう', 'na', '看起来'], ['がる', 'v5', '（他人）觉得'],
    ['くありません', '', '否定（礼貌）'], ['いです', '', '礼貌'], ['かったです', '', '过去（礼貌）']]) rule(from, 'い', own, 'adj', name);
  rule('く', 'い', '', 'adj', '副词形');
  rule('さ', 'い', '', 'adj', '名词形');
  rule('き', 'い', '', 'adj', '连体形（文语）', true);

  // 形容动词和名词
  for (const [from, name] of [['な', '连体形'], ['に', '副词形'], ['さ', '名词形']]) rule(from, '', '', 'na', name);
  for (const [from, own, name] of [['だ', '', '判断'], ['だった', '', '过去'], ['です', '', '礼貌'], ['でした', '', '过去（礼貌）'],
    ['ではない', 'adj', '否定'], ['じゃない', 'adj', '否定'], ['なら', '', '假定']]) rule(from, '', own, 'noun', name);

  const byLast = new Map(); // 词尾最后一个字 → 规则
  for (const r of RULES) {
    const k = r[0].slice(-1);
    if (!byLast.has(k)) byLast.set(k, []);
    byLast.get(k).push(r);
  }

  const MAX_STEPS = 6;
  const VERB = /^(v[15ksz]|iku|suru)/;
  function candidates(word) {
    const out = [], seen = new Set();
    let queue = [{ base: word, type: '', steps: [], weak: false }];
    for (let n = 0; n < MAX_STEPS && queue.length; n++) {
      const next = [];
      for (const c of queue) {
        for (const r of [...(byLast.get(c.base.slice(-1)) || []), ...byLast.get('')]) {
          const [from, to, own, type, name, weak] = r;
          if (c.type && c.type !== own) continue;
          if (!c.base.endsWith(from)) continue;
          const base = c.base.slice(0, c.base.length - from.length) + to;
          // 至少要剩下一点词干；する、来る 本身除外
          if (base.length <= to.length && type !== 'vs' && type !== 'vk' && type !== 'iku' && type !== 'v5us') continue;
          if (base === word || !base) continue;
          const id = base + ' ' + type;
          if (seen.has(id)) continue;
          seen.add(id);
          const x = { base, type, steps: [name, ...c.steps], weak: weak || c.weak };
          next.push(x);
          if (type !== 'masu' && type !== 'te') out.push(x);
        }
      }
      queue = next;
    }
    return out;
  }

  const POS = {
    v1: /^(v1|vz)/, v5: /^v5(?!aru|u-s)|^v4/, iku: /^v5k-s/, v5us: /^v5u-s/, v5aru: /^(v5aru|v5r)/, vs: /^vs-/, suru: /^vs$/, vk: /^vk/,
    adj: /^(adj-i|adj-ix|aux-adj)/, na: /^adj-na/, noun: /^(n$|n-|pn|adj-na|adj-no)/,
  };
  /** pos：词条的词性代码。一个也没有时返回 null，表示无从判断 */
  function fits(type, pos) {
    if (!pos || !pos.length) return null;
    return pos.some(p => POS[type].test(p));
  }

  const api = { candidates, fits, isVerb: t => VERB.test(t) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Deinflect = api;
})(typeof self !== 'undefined' ? self : this);
