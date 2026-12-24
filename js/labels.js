/* JMdict 词性和标签代码的名称：词条开头用日语，英文释义里用英文（en）。没有列出的标签原样显示。 */
'use strict';
const Labels = (() => {
  const parse = s => Object.fromEntries(s.trim().split(/\s*[;\n]\s*/).map(x => x.split('=')));
  const pos = parse(`n=名詞;pn=代名詞;n-suf=名詞の接尾語;n-pref=名詞の接頭語;suf=接尾辞;pref=接頭辞;num=数詞;ctr=助数詞
adj-i=形容詞;adj-ix=形容詞（よい・いい）;adj-na=形容動詞;adj-no=「の」を伴う名詞;adj-pn=連体詞;adj-t=形容動詞タルト型;adj-f=連体修飾語;adj-nari=形容動詞ナリ活用;adj-ku=形容詞ク活用;adj-shiku=形容詞シク活用;aux-adj=補助形容詞
adv=副詞;adv-to=「と」を伴う副詞;conj=接続詞;int=感動詞;prt=助詞;exp=連語・慣用句;cop=判定詞;aux=助動詞;aux-v=補助動詞;unc=未分類
vt=他動詞;vi=自動詞;vs=スル名詞;vs-i=サ変動詞;vs-s=サ変動詞（特殊）;vs-c=サ変動詞（文語「す」）;vz=ザ変動詞（ずる）;vk=カ変動詞;v1=一段動詞;v1-s=一段動詞（くれる）;v-unspec=動詞;vn=ナ変動詞;vr=ラ変動詞
v5aru=五段動詞（特殊）;v5b=五段動詞・バ行;v5g=五段動詞・ガ行;v5k=五段動詞・カ行;v5k-s=五段動詞（行く）;v5m=五段動詞・マ行;v5n=五段動詞・ナ行;v5r=五段動詞・ラ行;v5r-i=五段動詞（ある）;v5s=五段動詞・サ行;v5t=五段動詞・タ行;v5u=五段動詞・ワ行;v5u-s=五段動詞（問う型）`);
  const posOf = p => pos[p] || (/^v4/.test(p) ? '四段動詞（文語）' : /^v2/.test(p) ? '二段動詞（文語）' : p);
  const inf = parse(`rK=まれな表記;sK=検索用;oK=古い表記;iK=不規則な表記;ateji=当て字;io=不規則な送り仮名;rk=まれな読み;ok=古い読み;ik=不規則な仮名遣い;sk=検索用;gikun=熟字訓`);
  const source = s => (s.match(/^(\w+)( wasei)?(?:: (.*))?$/) || [, s]).slice(1);
  // 英文释义一节全部用英文标注
  const enPos = parse(`n=Noun;pn=Pronoun;n-suf=Noun suffix;n-pref=Noun prefix;suf=Suffix;pref=Prefix;num=Numeral;ctr=Counter
adj-i=I-adjective;adj-ix=I-adjective (yoi/ii);adj-na=Na-adjective;adj-no=No-adjective;adj-pn=Pre-noun adjectival;adj-t=Taru-adjective;adj-f=Prenominal;adj-nari=Nari-adjective (archaic);adj-ku=Ku-adjective (archaic);adj-shiku=Shiku-adjective (archaic);aux-adj=Auxiliary adjective
adv=Adverb;adv-to=Adverb with to;conj=Conjunction;int=Interjection;prt=Particle;exp=Expression;cop=Copula;aux=Auxiliary;aux-v=Auxiliary verb;unc=Unclassified
vt=Transitive;vi=Intransitive;vs=Takes suru;vs-i=Suru verb;vs-s=Suru verb (special);vs-c=Su verb (archaic);vz=Zuru verb;vk=Kuru verb;v1=Ichidan verb;v1-s=Ichidan verb (kureru);v-unspec=Verb;vn=Irregular nu verb;vr=Irregular ru verb`);
  const enPosOf = p => enPos[p] || (/^v5/.test(p) ? 'Godan verb' : /^v4/.test(p) ? 'Yodan verb (archaic)' : /^v2/.test(p) ? 'Nidan verb (archaic)' : p);
  const enTag = parse(`abbr=Abbreviation;arch=Archaic;rare=Rare;hist=Historical;col=Colloquial;on-mim=Onomatopoeic;yoji=Four-character idiom;id=Idiomatic;sl=Slang;hon=Honorific;hum=Humble;pol=Polite;obs=Obsolete;derog=Derogatory;joc=Jocular;fam=Familiar;form=Formal or literary;vulg=Vulgar;uk=Usually in kana;net-sl=Internet slang;m-sl=Manga slang;male=Male language;fem=Female language;chn=Children's language;euph=Euphemistic;poet=Poetic;quote=Quotation;char=Character;work=Work of art;tradem=Trademark;place=Place name;person=Person;given=Given name;serv=Service;ev=Event;dei=Deity;fict=Fiction;leg=Legend;myth=Mythology;creat=Creature;obj=Object;ship=Ship name;station=Railway station;relig=Religion;doc=Document;oth=Other;unclass=Unclassified name;X=Explicit
comp=Computing;med=Medicine;Buddh=Buddhism;Christn=Christianity;math=Mathematics;geom=Geometry;stat=Statistics;chem=Chemistry;anat=Anatomy;astron=Astronomy;baseb=Baseball;ling=Linguistics;gramm=Grammar;biol=Biology;biochem=Biochemistry;finc=Finance;econ=Economics;stockm=Stock market;geol=Geology;geogr=Geography;bot=Botany;zool=Zoology;ornith=Ornithology;ent=Entomology;mahj=Mahjong;mil=Military;go=Go (game);vidg=Video games;MA=Martial arts;phil=Philosophy;bus=Business;print=Printing;cards=Card games;archit=Architecture;psy=Psychiatry;psych=Psychology;psyanal=Psychoanalysis;photo=Photography;pharm=Pharmacology;physiol=Physiology;pathol=Pathology;hanaf=Hanafuda;elec=Electricity;electr=Electronics;telec=Telecommunications;genet=Genetics;TCM=Traditional Chinese medicine;cloth=Clothing;aviat=Aviation;grmyth=Greek mythology;rommyth=Roman mythology;jpmyth=Japanese mythology;chmyth=Chinese mythology;met=Meteorology;engr=Engineering;mech=Mechanical engineering;civeng=Civil engineering;horse=Horse racing;rail=Railway;tv=Television;ski=Skiing;dent=Dentistry;agric=Agriculture;archeol=Archeology;prowres=Professional wrestling;gardn=Gardening;fish=Fishing;min=Mineralogy;paleo=Paleontology;vet=Veterinary;embryo=Embryology;surg=Surgery;figskt=Figure skating;motor=Motorsport;audvid=Audiovisual;cryst=Crystallography;ecol=Ecology;bra=Brazilian
ksb=Kansai dialect;ktb=Kanto dialect;kyb=Kyoto dialect;osb=Osaka dialect;kyu=Kyushu dialect;rkb=Ryukyu dialect;thb=Tohoku dialect;tsb=Tosa dialect;hob=Hokkaido dialect;nab=Nagano dialect;tsug=Tsugaru dialect`);
  const enFrom = parse(`eng=English;ger=German;fre=French;por=Portuguese;dut=Dutch;ita=Italian;spa=Spanish;rus=Russian;lat=Latin;chi=Chinese;kor=Korean;san=Sanskrit;gre=Greek;grc=Ancient Greek;ara=Arabic;ain=Ainu;may=Malay;tha=Thai;vie=Vietnamese;per=Persian;tur=Turkish;swe=Swedish;nor=Norwegian;fin=Finnish;hin=Hindi;heb=Hebrew;mon=Mongolian;haw=Hawaiian;ind=Indonesian;hun=Hungarian;pol=Polish;cze=Czech;tib=Tibetan;dan=Danish
mal=Malayalam;bnt=Bantu;ukr=Ukrainian;lao=Lao;bre=Breton;nep=Nepali;uzb=Uzbek;afr=Afrikaans;ice=Icelandic;est=Estonian;geo=Georgian;scr=Croatian;urd=Urdu;khm=Khmer;bur=Burmese;mnc=Manchu;lit=Lithuanian;yid=Yiddish;som=Somali;swa=Swahili;kir=Kyrgyz;tgk=Tajik;ben=Bengali;smo=Samoan;arn=Mapudungun;kaz=Kazakh;arm=Armenian;tam=Tamil;mao=Maori;rum=Romanian;amh=Amharic;tah=Tahitian;aze=Azerbaijani;tuk=Turkmen;kur=Kurdish;tgl=Tagalog;div=Dhivehi;alb=Albanian;bul=Bulgarian;slv=Slovenian;sot=Sotho;mlg=Malagasy;glg=Galician;alg=Algonquian;fil=Filipino;epo=Esperanto`);
  const upper = t => t.charAt(0).toUpperCase() + t.slice(1);
  const en = {
    pos: enPosOf,
    tag: t => enTag[t] || upper(t.replace(/^[, ]+/, '')),
    origin: s => { const [lang, wasei, word] = source(s); return (enFrom[lang] || lang) + (wasei ? ' (Japanese coinage)' : '') + (word ? ' ' + word : ''); },
  };
  const forms = { 'past tense of': '過去形', 'past participle of': '過去分詞', 'past tense and past participle of': '過去形・過去分詞', 'plural of': '複数形',
    'present tense of': '三人称単数現在形', '-ing form of': '現在分詞', 'comparative of': '比較級', 'superlative of': '最上級' };
  const grade = g => (g <= 6 ? `小学${g}年` : g === 8 ? '常用漢字' : '人名用漢字');
  return { en, pos: posOf, inf: t => inf[t] || t, form: f => forms[f] || '変化形', grade };
})();
