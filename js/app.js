/* 日语词典 JaDict。没有服务器程序，也不用任何库。查询功能尚未实现。 */
'use strict';

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
