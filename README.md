# 日语词典 JaDict

免费的日语词典网站：https://jadict.mrwengkb.com （建设中，还不能查词）

计划支持和和、和汉、和英、汉和、英和五个查询方向，可离线使用（PWA）。纯静态网站，没有服务器程序。

| 路径 | 内容 |
| --- | --- |
| `js/app.js` | 查询和页面（尚未实现） |
| `js/forms.js` | 英文词形还原，复制自 `../EnDict/js/forms.js` |
| `sw.js` | 离线支持 |
| `dict/` | 主数据，所有订正都改这里 |
| `data/` | 由 `tools/publish.mjs` 从 `dict/` 生成，不要手改 |
| `tools/simplify.mjs`、`tools/han.tsv` | 繁体转简体，复制自 ChiDict |
| `tools/import/` | 数据导入脚本 |

原始数据放在仓库旁边的 `../JaDict-raw/`。

进度：第一阶段（仓库与骨架）完成；之后依次是数据导入合并、发布脚本 `tools/publish.mjs`、前端查询与离线验证。
