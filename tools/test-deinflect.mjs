// 核对词形还原：node tools/test-deinflect.mjs
import { createRequire } from 'node:module';
const { candidates } = createRequire(import.meta.url)('../js/deinflect.js');
const CASES = `食べられなかった 食べる|食べて 食べる|食べたくなかった 食べる|食べさせられました 食べる|食べちゃった 食べる|食べている 食べる|食べてる 食べる
行った 行く|行きます 行く|いって いく|書いていました 書く|書かせられる 書く|書かされた 書く|泳いで 泳ぐ|話した 話す|待とう 待つ|死んだ 死ぬ|飛べば 飛ぶ|読める 読む|読め 読む|帰りたい 帰る|買わない 買う|買ってください 買う
した する|しない する|勉強している 勉強|勉強しました 勉強|愛して 愛する|できなかった できる|来なかった 来る|きました くる|持ってきて 持ってくる|いらっしゃいます いらっしゃる|問うた 問う
高かった 高い|高くない 高い|高ければ 高い|高さ 高い|美味しそう 美味しい|静かな 静か|静かだった 静か|行かなければ 行く|行かなきゃ 行く|飲んでしまった 飲む|飲みすぎて 飲む|見られる 見る|見ろ 見る|信じられません 信じる|わからん わかる|食べずに 食べる|走りながら 走る|書いておいた 書く|忘れないで 忘れる|会いたかった 会う`.split(/[|\n]/).map(x => x.split(' '));
let bad = 0;
for (const [q, want] of CASES) {
  const hit = candidates(q).find(c => c.base === want);
  if (!hit) { bad++; console.log('没有还原：', q, '→', want); } else if (process.argv[2]) console.log(q, '→', want, hit.steps.join('・'));
}
console.log(bad ? `${bad} 个有误` : `${CASES.length} 个全部正确`);
process.exitCode = bad ? 1 : 0;
