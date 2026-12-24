# 数据许可

`dict/` 和由它生成的 `data/` 由下列来源整理合并而成，改动后的内容同样以 **CC BY-SA 4.0** 提供：https://creativecommons.org/licenses/by-sa/4.0/ 。每条释义和例句的 `src` 字段标明来源。

## EDRDG：JMdict、KANJIDIC2（`src: jmdict`）

- 版权归 Electronic Dictionary Research and Development Group 所有：https://www.edrdg.org/
- 按该组织的许可条款使用：https://www.edrdg.org/edrdg/licence.html ，许可为 CC BY-SA 4.0
- 用到的内容：词头、读音、词性、常用度标记、英文释义；汉字的音训、部首、笔画、等级、英文字义
- 2026 年 12 月 24 日下载

## Tatoeba 例句（`src: tatoeba`）

- 随 JMdict 例句版提供的日英对照例句，来自 https://tatoeba.org/ ，作者为该网站的贡献者
- 许可：CC BY 2.0 France https://creativecommons.org/licenses/by/2.0/fr/

## Wiktionary（维基词典）

作者是各词条的编者，名单见原页面的“历史”。许可：CC BY-SA 4.0。都用 2026 年 12 月 1 日的数据包。

- 日文版 https://ja.wiktionary.org/ ：日语释义、例句、近义词和反义词（`jawikt`），译语表里的汉语、英语对应词（`jawikt_tr`）
- 中文版 https://zh.wiktionary.org/ ：日语词条的中文释义和例句（`zhwikt`），2010 年由机器人 Wjcdbot 成批导入的日语词条（`zhwikt_bot`），汉语词条的日语译语（`zhwikt_tr`），汉语单字释义（`zhwikt_zh`）。中文一律转成简体
- 英文版 https://en.wiktionary.org/ ：英文词的日语译词（`dict/en-ja.jsonl`）、JMdict 没有的日语词的英文释义（`enwikt`）

`zhwikt_bot` 是由机器人导入的内容，版权不明；网站在相关词条里注明这一点。

`src: en_pivot` 的中文不是直接翻译，而是由程序经英文对应得来（借英文版 Wiktionary 和 ChiDict 的英汉部分），仅供参考。

## Unicode Unihan

- 汉字的繁简、新旧字体关系（`dict/variants.tsv`）和部分拼音，按 Unicode License v3 使用：https://www.unicode.org/license.txt

## 其他

- `tools/han.tsv` 复制自 ChiDict（用 macOS 自带的 ICU 生成）；汉字的拼音取自 ChiDict。
- `js/forms.js` 复制自 EnDict。
