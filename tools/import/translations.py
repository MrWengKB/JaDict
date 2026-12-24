"""从英文版 Wiktionary 数据包取出两样东西：英文词条的日语译词（连同一义项下的汉语译词），和带英文释义的日语词条。
改自 ChiDict 的 tools/import/translations.py，目标语言换成日语。
用法：python3 -I translations.py enwiktionary-….xml.bz2 英日译词.jsonl 日语词条.jsonl
译词每行：[英文词, 词性, 义项提示, [[日语写法, 假名], …], [汉语译词, …]]
日语词条每行：{t, r:[读音], k:[汉字写法], pos, s:[[释义, 标签], …]} 或 {t, see:[…]}
展开模板用 EnDict 的 tools/import/wiktionary/extract.py，两个仓库要放在同一个文件夹里。
数据包是单个 bz2 流，这里按 bz2 块切开并行解压。"""
import bz2, html, json, multiprocessing as mp, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../EnDict/tools/import/wiktionary'))
from extract import R

MAGIC, END = (0x314159265359).to_bytes(6, 'big'), 0x177245385090
STEP, OVER = 24_000_000, 2_500_000
POS = {'Noun', 'Verb', 'Adjective', 'Adverb', 'Pronoun', 'Preposition', 'Conjunction', 'Interjection', 'Determiner', 'Numeral', 'Proper noun', 'Phrase', 'Proverb', 'Prepositional phrase', 'Prefix', 'Suffix', 'Letter', 'Symbol', 'Particle', 'Contraction', 'Article', 'Idiom', 'Counter', 'Adnominal', 'Combining form', 'Classifier'}
HEAD = re.compile(r'^(={2,6})\s*([^=].*?)\s*\1\s*$')
T = re.compile(r'\{\{tt?\+?\|(ja|cmn|zh)\|((?:[^{}]|\{\{[^{}]*\}\})*)\}\}')
LINK = re.compile(r'\[\[(?:[^\[\]|]*\|)?([^\[\]|]*)\]\]')
HAN = re.compile('[\u3005\u3007\u3400-\u9fff\U00020000-\U0003ffff]')
KANA = re.compile('^[\u3041-\u3096\u30a1-\u30ff\u30fc・]+$')
JA = re.compile('[\u3005\u3007\u3041-\u30ff\u3400-\u9fff\U00020000-\U0003ffff]')

def blocks(path, start):
    """块起点落在 [start, start+STEP) 字节内的各块，解压后依次给出"""
    size = os.path.getsize(path)
    with open(path, 'rb') as f:
        f.seek(start); raw = f.read(STEP + OVER)
    n = len(raw) * 8; big = int.from_bytes(raw, 'big'); at = []
    for s in range(8):
        d = (big >> s).to_bytes(len(raw), 'big'); i = d.find(MAGIC)
        while i >= 0:
            at.append(i * 8 - s); i = d.find(MAGIC, i + 1)
        if start + len(raw) >= size:
            i = d.rfind(END.to_bytes(6, 'big'))
            if i >= 0: at.append(i * 8 - s)
    at = sorted(p for p in at if p >= 0)
    for a, b in zip(at, at[1:]):
        if a >= STEP * 8: break
        a8, b8 = a // 8, -(-b // 8)
        part = int.from_bytes(raw[a8:b8], 'big') >> (b8 * 8 - b) & ((1 << (b - a)) - 1)
        crc = part >> (b - a - 80) & 0xffffffff
        bits = b - a + 80; v = (part << 80) | (END << 32) | crc; pad = -bits % 8
        yield bz2.decompress(b'BZh9' + (v << pad).to_bytes((bits + pad) // 8, 'big'))

plain = lambda s: LINK.sub(r'\1', s)
def args(s):
    pos, kw = [], {}
    for p in s.split('|'):
        m = re.match(r'\s*([\w-]+)\s*=(.*)$', p, re.S)
        if m: kw[m[1]] = m[2].strip()
        else: pos.append(p.strip())
    return pos, kw
wordy = lambda s: re.sub(r"[\s%^.'\-]", '', re.sub(r'<[^<>]*>', '', plain(s)))

class Ja(R):
    see = None; only = None
    def tmpl(self, m):
        parts = m[1].split('|'); low = parts[0].strip().lower(); pos = [x for x in parts[1:] if '=' not in x]
        a = lambda i: pos[i].strip() if i < len(pos) else ''
        if low in ('ja-r', 'ja-l', 'ja-m', 'ja-r/args'): return wordy(a(0)) + (f' (“{a(2)}”)' if a(2) else '')
        if low in ('ja-see', 'ja-see-kango', 'ja-kyujitai spelling of', 'ja-kyu sp', 'ja-kyu', 'ja-romanization of', 'ja-rom of', 'ja-gv'): self.see = [wordy(x) for x in pos if x != 'ja']; return ''
        if low == 'ja-def': self.only = [wordy(x) for x in pos]; return ''
        if low in ('ja-usex', 'ja-x', 'syn', 'ant', 'cot', 'ja-kanjitab', 'c', 'cln', 'senseid', 'topics'): return ''
        if low == 'surname': self.labels.append('surname'); return 'a surname'
        if low == 'given name': return f'a {a(1)} given name'
        if low.startswith('ja-'): self.bad = True; return ''
        if low in ('lj', 'lang'): return re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', a(1 if low == 'lang' else 0))
        return super().tmpl(m)

def japanese(text):
    m = re.search(r'<title>(.*?)</title>\s*<ns>0</ns>', text)
    if not m or '==Japanese==' not in text or not JA.search(m[1]): return []
    t = html.unescape(m[1]); body = html.unescape(re.split(r'<text[^>]*>', text, maxsplit=1)[-1].split('</text>')[0])
    body = re.split(r'(?m)^==\s*Japanese\s*==\s*$', body)[-1]
    body = re.sub(r'<!--.*?-->|<ref[^<>]*/>|<ref[^<>]*>.*?</ref>', '', re.split(r'(?m)^==[^=]', body)[0], flags=re.S)
    kana = bool(KANA.match(t)); out = []; see = []; cur = None; er, ek = [], []; pos = ''
    def form(x, r, k):
        x = wordy(x)
        if not x: return
        if kana:
            if HAN.search(x) and x not in k: k.append(x)
        elif KANA.match(x) and x not in r: r.append(x)
    for line in body.split('\n'):
        h = HEAD.match(line)
        if h:
            pos = h[2]; cur = None
            if re.match(r'Etymology', pos): er, ek = [], []
            if pos in POS: cur = {'t': t, 'r': [], 'k': [], 'pos': pos, 's': []}; out.append((cur, er, ek))
            continue
        for x in re.finditer(r'\{\{(ja-[a-z -]+|head)((?:\|(?:[^{}]|\{\{[^{}]*\}\})*)?)\}\}', line):
            n = x[1].strip(); p, kw = args(plain(x[2][1:]))
            if n in ('ja-see', 'ja-see-kango'): see += [y for y in map(wordy, p) if y and y != t]
            elif n == 'ja-kanjitab':
                if kana:
                    for y in kw.get('alt', '').split(','): form(y.split(':')[0], er, ek)
            elif n == 'ja-pron':
                if not cur:
                    for y in p: form(y, er, ek)
            elif cur and re.match(r'ja-(noun|verb|adj|na|pos|suru|verb-suru|adv|phrase|proverb|proper|interj|suffix|prefix|idiom)', n):
                for y in (p[1:] if n == 'ja-pos' else p): form(y, cur['r'], cur['k'])
        d = re.match(r'#+\s*([^:*#\s].*)$', line)
        if not d or not cur: continue
        r = Ja(); g = r.render(d[1])
        if r.see: see += [y for y in r.see if y != t]; continue
        if r.bad or not re.search(r'[A-Za-z]', g): continue
        g = re.sub(r'\s+', ' ', g).strip(' ,;')
        row = [g, '; '.join(r.labels)]
        if r.only: row.append(r.only)
        cur['s'].append(row)
    res = []
    for c, r, k in out:
        if not c['s']: continue
        c['r'] = c['r'] or list(r); c['k'] = c['k'] or list(k); res.append(c)
    if see and not res: res.append({'t': t, 'see': list(dict.fromkeys(see))})
    return res

def page(text):
    m = re.search(r'<title>(.*?)</title>\s*<ns>0</ns>', text)
    if not m or '==English==' not in text and '/translations' not in m[1]: return []
    if '|ja|' not in text: return []
    word = html.unescape(m[1]).removesuffix('/translations'); body = html.unescape(re.split(r'<text[^>]*>', text, maxsplit=1)[-1])
    pos = gloss = ''; lang = 'English' if '/translations' in m[1] else ''
    ja, zh, out = [], [], []
    def done():
        if ja and gloss != 'CHECK': out.append([word, pos, gloss, list(ja), list(zh)])
        ja.clear(); zh.clear()
    for line in body.split('\n'):
        h = HEAD.match(line)
        if h:
            done()
            if len(h[1]) == 2: lang = h[2]
            elif h[2] in POS: pos = h[2]
            gloss = ''
        elif line.startswith('{{trans-top') or line.startswith('{{checktrans-top'):
            done(); p = [x for x in line[2:].split('}}')[0].split('|')[1:] if '=' not in x]
            gloss = 'CHECK' if line.startswith('{{check') else (plain(p[0]) if p else '')
        elif lang == 'English':
            for x in T.finditer(line):
                p, kw = args(plain(x[2])); w = wordy(kw.get('alt') or p[0])
                if not w or not JA.search(w) or re.search(r'[{}\[\]<>=]', w): continue
                if x[1] == 'ja':
                    r = next((y for y in map(wordy, re.split(r'[,;/、]', kw.get('tr', ''))) if KANA.match(y)), '')
                    if [w, r] not in ja: ja.append([w, r])
                else:
                    for y in w.split('//'):
                        if y and y not in zh: zh.append(y)
    done()
    return out

def both(p, rows): rows[0].extend(page(p)); rows[1].extend(japanese(p))

def work(a):
    path, start = a
    data = b''.join(blocks(path, start)).decode('utf-8', 'surrogateescape')
    i = data.find('<page>'); j = data.rfind('</page>') + 7
    if i < 0 or j < 7 or j < i: return data, None, None
    rows = [], []
    for p in data[i:j].split('</page>'): both(p, rows)
    return data[:i], data[j:], rows

if __name__ == '__main__':
    src = sys.argv[1]; files = [open(x, 'w') for x in sys.argv[2:4]]; tail = ''; n = [0, 0]
    fix = lambda s: s.encode('utf-8', 'surrogateescape').decode('utf-8', 'replace')
    def put(rows):
        for i in (0, 1):
            for r in rows[i]: files[i].write(fix(json.dumps(r, ensure_ascii=False)) + '\n')
            n[i] += len(rows[i])
    with mp.Pool(7) as pool:
        for head, rest, rows in pool.imap(work, [(src, s) for s in range(0, os.path.getsize(src), STEP)]):
            if rest is None: tail += head; continue
            edge = [], []
            for p in (tail + head).split('</page>'): both(p, edge)
            put(edge); put(rows); tail = rest
    for f in files: f.close()
    print('英日译词', n[0], '日语词条', n[1], '末尾', repr(tail.strip()[-20:]))
