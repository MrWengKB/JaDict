// 检索用的归一化：publish.mjs 建索引和导入脚本共用，网页端按同一规则处理查询词
import fs from 'node:fs';
import path from 'node:path';

const file = process.env.JADICT_VARIANTS || path.join(import.meta.dirname, '../dict/variants.tsv');
const key = new Map(), one = new Map(); // 字 → 归一化键；新字体 → 旧字体（只有一个旧字体时）
export const rows = fs.readFileSync(file, 'utf8').trimEnd().split('\n').filter(l => l[0] !== '#').map(l => l.split('\t'));
for (const [k, shin, kyu, , , all] of rows) {
  for (const c of all) key.set(c, k);
  if ([...shin].length === 1 && [...kyu].length === 1) one.set(shin, kyu);
}
export const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
/** 繁体、简体、新旧字体 → 同一个字 */
export const foldHan = s => [...s].map(c => key.get(c) ?? c).join('');
/** 索引键：全角转半角、小写、片假名转平假名、字形归一 */
export const fold = s => foldHan(hira(s.normalize('NFKC').toLowerCase()));
export const kyujitai = s => [...s].map(c => one.get(c) ?? c).join('');
/** 英文索引键：小写、去重音和首尾标点；to eat → eat */
export const enKey = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'")
  .replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/^(?:to|an?|the) (?=.)/, '');
