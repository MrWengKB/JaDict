# 日本語辞書 JaDict

免费的日语词典网站：https://jadict.mrwengkb.com 

支持和和、和汉、和英、汉和、英和五个查询方向，可离线使用（PWA）。纯静态网站，没有服务器程序。

| 路径 | 内容 |
| --- | --- |
| `js/app.js` | 查询方向、页面、输入提示、离线保存 |
| `js/search.js` | 词头检索、归一化、罗马音转假名。归一化规则与 `tools/norm.mjs` 相同，要一起改 |
| `js/deinflect.js` | 日语词形还原，规则自行编写；改后运行 `node tools/test-deinflect.mjs` |
| `js/labels.js` | 词性、标签的名称（日语；英文释义一节用英文） |
| `js/forms.js` | 英文词形还原，复制自 `../EnDict/js/forms.js` |
| `sw.js` | 离线支持；增删页面脚本时要改里面的 `FILES` |
| `dict/` | 主数据，所有订正都改这里 |
| `data/` | 由 `tools/publish.mjs` 从 `dict/` 生成，不要手改 |
| `tools/publish.mjs` | 校验 `dict/`、生成 `data/` 并输出覆盖率；`data/` 各文件的格式写在开头 |
| `tools/simplify.mjs`、`tools/han.tsv` | 繁体转简体，复制自 ChiDict |
| `tools/norm.mjs` | 检索用的归一化：假名、全半角、繁简、新旧字体 |
| `tools/import/` | 数据导入脚本 |

原始数据放在仓库旁边的 `../JaDict-raw/`。

## 主数据格式

`dict/words/` 按读音的第一个假名分文件（清浊不分，如 が 在 `ka.jsonl`；没有读音的在 `other.jsonl`），每行一个词条：

| 字段 | 内容 |
| --- | --- |
| `id` | `jmdict_编号`，JMdict 没有的词是 `wikt_写法` |
| `k`、`r`、`forms` | 词头、读音、其他写法 |
| `pos`、`pri` | 词性（JMdict 代码）、常用度标记 |
| `uk`、`inf`、`restr` | 通常写假名；罕用或旧写法的说明；某读音只用于某写法 |
| `ja`、`zh`、`en` | 三种释义，每条 `{def, src}`，可有 `pos`、`tag`、`note`、`see`、`ant`、`only`、`from` |
| `ex` | 例句 `{ja, zh, en, src, s}`；`s` 是所属义项的序号：`jawikt` 对应 `ja`，`zhwikt`、`zhwikt_bot` 对应 `zh`，`tatoeba` 对应 `en` |
| `syn`、`ant` | 近义词、反义词 |
| `norm` | 检索用的全部写法。平假名、片假名的互换由 `tools/norm.mjs` 的 `fold` 处理，不重复列出 |

`zh` 里 `src` 为 `en_pivot` 的是经英文对应得来的参考译词，`via` 写明经过哪个英文词，显示时要和其他释义区分开。`src` 为 `zhwikt_bot` 的由机器人导入，版权不明，显示时要注明。

改完 `dict/` 后运行 `node tools/publish.mjs`。加 `--without zhwikt_bot` 可以不收某个来源。

`dict/kanji.jsonl` 是单字（`py` 拼音，`pyk` 不带声调，`old`/`new` 旧字体/新字体，`simp`/`trad` 简繁）；`dict/en-ja.jsonl` 是按英文义项列出的日语译词；`dict/variants.tsv` 是字形对照表。

## 重新导入

平时不需要。订正直接改 `dict/`。要删掉某个词条，删行之后把 `id` 写进 `dict/removed.txt`，以后导入就不会再加回来；改正的释义把 `src` 写成 `manual`。

原始数据：`../JaDict-raw/` 里的 `edrdg/`、`unihan/`、`jawiktionary/`，以及 `../ChiDict-raw/` 的中文维基词典和 `../EnDict-raw/` 的英文维基词典。在仓库目录运行：

```bash
R=../JaDict-raw; mkdir -p $R/parsed $R/dict-new
node tools/import/parse_jmdict.mjs $R/edrdg/JMdict_e_examp.gz $R/parsed/jmdict.jsonl
node tools/import/parse_kanjidic.mjs $R/edrdg/kanjidic2.xml.gz $R/unihan ../ChiDict $R/parsed
node tools/import/parse_jawikt.mjs $R/jawiktionary/jawiktionary-latest-pages-articles.xml $R/parsed/jawikt.jsonl
node tools/import/extract_zh_ja.mjs ../ChiDict-raw/zhwiktionary-latest-pages-articles.xml $R/parsed/zhwikt.jsonl
python3 -I tools/import/translations.py ../EnDict-raw/enwiktionary-2026-12-01-p6p13656019.xml.bz2 $R/parsed/en-ja.jsonl $R/parsed/enwikt.jsonl
node tools/import/merge_dict.mjs $R/parsed ../ChiDict ../ChiDict-raw $R/dict-new
node tools/import/merge_dict.mjs --apply $R/dict-new
```

最后一步只补 `dict/` 缺少的词条和空着的字段，不改已有内容。

## 查询地址

`/#词` 直接打开查询结果。中文释义链接到 ChiDict 的 `/#词`，英文释义链接到 EnDict 的 `/#词`。

