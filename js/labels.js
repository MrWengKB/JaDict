/* JMdict 词性和标签代码的中文名称。没有列出的标签原样显示。 */
'use strict';
const Labels = (() => {
  const parse = s => Object.fromEntries(s.trim().split(/\s*[;\n]\s*/).map(x => x.split('=')));
  const pos = parse(`n=名词;pn=代词;n-suf=名词后缀;n-pref=名词前缀;suf=后缀;pref=前缀;num=数词;ctr=量词
adj-i=形容词;adj-ix=形容词（よい、いい类）;adj-na=形容动词;adj-no=可接の作定语;adj-pn=连体词;adj-t=タルト形容动词;adj-f=作定语;adj-nari=文语形容动词;adj-ku=文语ク活用形容词;adj-shiku=文语シク活用形容词;aux-adj=补助形容词
adv=副词;adv-to=可接と作副词;conj=连词;int=感叹词;prt=助词;exp=短语、惯用语;cop=判断词;aux=助动词;aux-v=补助动词;unc=未分类
vt=他动词;vi=自动词;vs=可接する;vs-i=する动词;vs-s=する动词（特殊）;vs-c=文语す动词;vz=ずる动词;vk=カ变动词;v1=一段动词;v1-s=一段动词（くれる）;v-unspec=动词;vn=ナ变动词;vr=文语り动词
v5aru=五段动词（特殊）;v5b=五段动词・バ行;v5g=五段动词・ガ行;v5k=五段动词・カ行;v5k-s=五段动词（行く）;v5m=五段动词・マ行;v5n=五段动词・ナ行;v5r=五段动词・ラ行;v5r-i=五段动词（ある）;v5s=五段动词・サ行;v5t=五段动词・タ行;v5u=五段动词・ワ行;v5u-s=五段动词（问う类）`);
  const posOf = p => pos[p] || (/^v4/.test(p) ? '文语四段动词' : /^v2/.test(p) ? '文语二段动词' : p);
  const enPos = { Noun: '名词', Verb: '动词', Adjective: '形容词', Adverb: '副词', Pronoun: '代词', Preposition: '介词', Conjunction: '连词', Interjection: '感叹词',
    Determiner: '限定词', Numeral: '数词', Number: '数词', 'Proper noun': '专有名词', Phrase: '短语', Idiom: '惯用语', Proverb: '谚语', 'Prepositional phrase': '介词短语',
    Prefix: '前缀', Suffix: '后缀', Letter: '字母', Symbol: '符号', Particle: '助词', Contraction: '缩写', Article: '冠词' };
  const tag = parse(`abbr=略语;arch=古语;rare=罕用;hist=历史;col=口语;on-mim=拟声拟态;yoji=四字熟语;id=惯用;sl=俚语;proverb=谚语;hon=敬语;hum=谦让语;pol=礼貌语;obs=废弃;dated=过时;derog=贬义;joc=诙谐;fam=亲近;form=正式;vulg=粗俗;sens=敏感;uk=通常写假名;net-sl=网络用语;m-sl=漫画用语;male=男性用语;fem=女性用语;chn=儿语;euph=委婉;poet=诗歌;quote=引语;char=角色;work=作品;organization=机构;company=公司;product=产品;tradem=商标;place=地名;surname=姓;person=人名;serv=服务;group=团体;ev=事件;dei=神名;fict=虚构;leg=传说;myth=神话;creat=生物;obj=物品;ship=船名;station=车站;relig=宗教;doc=文献;oth=其他;unclass=未分类
comp=计算机;med=医学;food=饮食;Buddh=佛教;Shinto=神道;Christn=基督教;Islam=伊斯兰教;math=数学;geom=几何;stat=统计;logic=逻辑;chem=化学;organic compound=有机化合物;law=法律;music=音乐;anat=解剖;physics=物理;sports=体育;astron=天文;baseb=棒球;ling=语言学;gramm=语法;sumo=相扑;biol=生物;biochem=生化;finc=金融;econ=经济;stockm=股市;geol=地质;geogr=地理;bot=植物;zool=动物;ornith=鸟类;ent=昆虫;mahj=麻将;mil=军事;internet=互联网;go=围棋;shogi=将棋;chess=国际象棋;vidg=电子游戏;MA=武术;phil=哲学;bus=商业;print=印刷;cards=纸牌;archit=建筑;psy=精神医学;psych=心理学;psyanal=精神分析;golf=高尔夫;photo=摄影;pharm=药学;physiol=生理;hanaf=花札;art=美术;elec=电气;electr=电子;telec=电信;genet=遗传;TCM=中医;cloth=服装;aviat=航空;grmyth=希腊神话;rommyth=罗马神话;jpmyth=日本神话;chmyth=中国神话;met=气象;engr=工程;mech=机械;civeng=土木;horse=赛马;rail=铁路;film=电影;tv=电视;kabuki=歌舞伎;noh=能乐;boxing=拳击;ski=滑雪;dent=牙科;agric=农业;archeol=考古;prowres=职业摔跤;politics=政治;gardn=园艺;fish=钓鱼;min=矿物;mining=采矿;metal=冶金;paleo=古生物;vet=兽医;embryo=胚胎学;surg=外科;manga=漫画;figskt=花样滑冰;motor=赛车;audvid=影音;bra=巴西日语
ksb=关西方言;ktb=关东方言;kyb=京都方言;osb=大阪方言;kyu=九州方言;rkb=琉球方言;thb=东北方言;tsb=土佐方言;hob=北海道方言;nab=长野方言;tsug=津轻方言
archaic=古语;obsolete=废弃;historical=历史;literary=书面;informal=非正式;slang=俚语;internet slang=网络用语;anatomy=解剖;chemistry=化学;computing=计算机;organic chemistry=有机化学;Buddhism=佛教;idiomatic=惯用;honorific=敬语;colloquial=口语;figurative=比喻;uncommon=不常用;onomatopoeia=拟声;by extension=引申;formal=正式;derogatory=贬义;humorous=诙谐;vulgar=粗俗;dialectal=方言`);
  const inf = parse(`rK=罕用;sK=仅供检索;oK=旧写法;iK=不规范;ateji=当字;io=不规范送假名;rk=罕用读音;ok=旧读音;ik=不规范;sk=仅供检索;gikun=熟字训`);
  const from = parse(`eng=英语;ger=德语;fre=法语;por=葡萄牙语;dut=荷兰语;ita=意大利语;spa=西班牙语;rus=俄语;lat=拉丁语;chi=汉语;kor=朝鲜语;san=梵语;gre=希腊语;grc=古希腊语;ara=阿拉伯语;ain=阿伊努语;may=马来语;tha=泰语;vie=越南语;per=波斯语;tur=土耳其语;swe=瑞典语;nor=挪威语;fin=芬兰语;hin=印地语;heb=希伯来语;mon=蒙古语;haw=夏威夷语;ind=印尼语;hun=匈牙利语;pol=波兰语;cze=捷克语;tib=藏语;dan=丹麦语`);
  /** “eng wasei: high brand” → 和制英语 high brand */
  const origin = s => {
    const [, code, wasei, word] = s.match(/^(\w+)( wasei)?(?:: (.*))?$/) || [, s];
    const lang = from[code] || code;
    return (wasei ? '和制' : '') + lang + (word ? ' ' + word : '');
  };
  const forms = { 'past tense of': '过去式', 'past participle of': '过去分词', 'past tense and past participle of': '过去式和过去分词', 'plural of': '复数',
    'present tense of': '第三人称单数', '-ing form of': '现在分词', 'comparative of': '比较级', 'superlative of': '最高级' };
  const grade = g => (g <= 6 ? `小学 ${g} 年级` : g === 8 ? '常用汉字' : '人名用汉字');
  return { pos: posOf, enPos: p => enPos[p] || p, tag: t => tag[t] || t, inf: t => inf[t] || t, origin, form: f => forms[f] || '变化形', grade };
})();
