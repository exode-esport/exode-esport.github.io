"""Champions et objets de Wild Rift, tenus à jour tout seuls : ce qui arrive dans le jeu entre dans le site, ce qui en part n'est plus proposé.
  python jeu.py dossier-du-site    relit les listes officielles, écrit data/jeu.json, img/champions.webp et img/objets.webp s'il y a du nouveau
Tourne chaque jour sur GitHub avec pros.py (.github/workflows/donnees.yml, copié par publier_site.py). Il faut Pillow, pour la planche d'icônes.
Sources, toutes de Wild Rift : la page des champions de Riot, la bibliothèque officielle du jeu (Tencent) pour les champions, leurs compétences et
les objets ; Data Dragon ne sert qu'à traduire les noms du chinois au français ;
les notes de mise à jour françaises de Riot pour les objets propres à Wild Rift. Rien n'est jamais effacé : un objet parti garde son nom et son
image, pour les matchs déjà joués. Une liste qui fond d'un coup est une erreur de lecture : elle est refusée."""
import datetime, hashlib, html, io, json, re, sys, unicodedata, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RIOT = 'https://wildrift.leagueoflegends.com'
LIB = 'https://game.gtimg.cn/images/lgamem/act/lrlib/js/'
EQUIP = LIB + 'equip/equip.js'
DD = 'https://ddragon.leagueoflegends.com'
PAR_LIGNE = 16 # icônes par ligne, sur les deux planches
COTE_C, COTE_O = 96, 64 # côté d'une icône : champions, objets
REVU = 7 # jours : au-delà, on note quand même la date du passage

# Noms français officiels (notes de mise à jour de Wild Rift) des objets qui n'ont pas le même nom chinois sur PC
NOMS = {2141: 'Tourment de Liandry', 2145: 'Coiffe de Rabadon', 2155: 'Écho harmonieux', 2158: "Orbe d'infini", 2168: 'Créateur de failles', 2170: 'Trident des Océanides', 2255: 'Lame spectre de Youmuu', 2271: 'Prestelames Navori',
        2355: "Approche de l'hiver", 2356: 'Fimbulvetr', 2361: "Linceul de l'aube", 2362: "Gémeaux d'Amaranth", 2363: "Manteau de l'heure ultime", 2374: 'Piège à yordles', 2707: 'Lame de Durand',
        2403: 'Jambières du berzerker', 2405: 'Sandales de Mercure', 2406: 'Coques en acier', 2407: 'Bottes de lucidité', 2408: 'Jambières gloutonnes', 2409: 'Bottes de mana', 2410: 'Bottes de dynamisme', 2412: 'Jambières de métal',
        2413: 'Broyeuses à chaînes', 2414: 'Avancée blindée', 2415: 'Lucidité pourpre', 2416: 'Sandales immortelles', 2417: 'Chaussures de lanceur de sorts', 2418: 'Bottes brise-armure', 2601: 'Bottes de vitesse'}
JAMAIS = {2902, 2903, 2904, 2905, 2914, 2952, 2179} # d'autres modes, sous le nom et le prix des vrais ; 2179 : l'ancienne Rédemption, remplacée par 2611 au patch 7.2
AUTRES_MODES = {2703, 2705, 2706, 2707, 2708, 2709, 2801, 2802, 2805, 2807, 3421} # AAA ARAM, d'après les notes : reconnus sur une capture, jamais conseillés
AILLEURS = r'aram|empoigne|aventure|arene|urf|tft|pve' # titres des parties des notes qui ne parlent pas de la Faille
# Ce que dit la description officielle (en chinois) -> à quoi l'objet sert. Vaut aussi pour les objets à venir.
EFFETS = [('anti-soin', r'重伤'), ('anti-bouclier', r'护盾降低|带有护盾的英雄造成额外'), ('anti-pv', r'(?:目标|敌人|对方)\S{0,4}?当前生命值\d|目标\d+%最大生命值|%敌人最大生命值|敌方英雄的额外生命值造成'), ('pen-ar', r'减少其\d+%护甲|护甲穿透和\d+%'), ('pen-rm', r'魔法抗性削减|增加法术穿透 法术穿透'),
          ('bouclier-sort', r'法术护盾'), ('stase', r'免疫且无法被选定'), ('renait', r'受到致命伤害时'), ('purge', r'移除\S{0,12}控制效果'), ('sauve', r'救主灵刃'), ('anti-crit', r'暴击伤害降低'), ('anti-va', r'减少\d+%攻击速度'),
          ('anti-attaque', r'来自英雄的普攻伤害|被普攻命中时'), ('bouclier-rm', r'魔法护盾'), ('allies', r'队友|友方|友军|我方英雄'), ('mobile', r'突进|位移|向前冲刺')]
# Chiffres de la bibliothèque : [champ, notre nom, à diviser par]
CHIFFRES = [('ad', 'ad', 1e4), ('magicAttack', 'ap', 1e4), ('hp', 'pv', 1e4), ('armor', 'ar', 1e4), ('magicBlock', 'rm', 1e4), ('mp', 'mana', 1e4), ('attackSpeed', 'va', 100), ('critRate', 'crit', 100), ('armorPene', 'pa', 1e4), ('armorPeneRate', 'pap', 100), ('magicPene', 'pm', 1e4), ('magicPeneRate', 'pmp', 100), ('ductRate', 'ten', 100)]


def lit(u, essais=5):
    for i in range(essais): # le serveur chinois laisse parfois une demande sans réponse : redemandée, elle arrive aussitôt
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=15 if i < 3 else 60) as r: return r.read()
        except urllib.error.HTTPError: raise
        except OSError:
            if i == essais - 1: raise


def plat(t): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFD', t.lower()).encode('ascii', 'ignore').decode())
def texte(x): return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', ' '.join(x['description'])))
def chiffres(x):
    s = {nom: v for champ, nom, par in CHIFFRES if (v := float(x.get(champ) or 0) / par)}
    m = re.search(r'\+(\d+) 技能急速', texte(x))
    if m: s['ac'] = float(m[1])
    return {k: int(v) if v == int(v) else round(v, 2) for k, v in s.items()}


# ---------- Champions ----------

ROLES = {'战士': 'C', '坦克': 'K', '法师': 'M', '刺客': 'A', '射手': 'T', '辅助': 'S'}
LIGNES = {'单人路': 'baron', '打野': 'jungle', '中路': 'mid', '射手': 'dragon', '辅助': 'support'}
DUR = r'晕眩|眩晕|击晕|击飞|禁锢|恐惧|嘲讽|魅惑|压制|昏睡|睡眠|定身|束缚|变形|拖拽|拉向|拉至|拉到|拉回|牵引|冻结'
REPOUSSE = r'击退|沉默'
ELAN = r'冲刺|突进|跃向|跳向|跳跃|冲向|冲击目标|位移|冲锋|飞向|闪现|传送|跃起|猛冲|疾冲|拽向|拉向目标'
AMIS = r'(?:队友|友军|友方|我方)'
FAMILLES = {'warwick': 'com', 'shyvana': 'com', 'kayle': 'tir', 'gragas': 'tank', 'pantheon': 'com', 'akshan': 'tir', 'kindred': 'tir', 'graves': 'tir', 'senna': 'tir', 'nilah': 'tir', 'viego': 'com', 'yone': 'com', 'yasuo': 'com', 'pyke': 'ass', 'master-yi': 'com'} # ce que le calcul ne voit pas


def profil(i, d):
    """Ce que font les compétences, d'après leur texte dans Wild Rift : type de dégâts, contrôle, initiation, protection, soins. De 0 à 3."""
    f = d['hero']
    sorts = [re.sub(r'<[^>]+>|\s+', ' ', s['detail'][-1] if isinstance(s.get('detail'), list) and s['detail'] else s.get('description') or '') for s in d['spells']] # au dernier rang
    tout = ' '.join(sorts)
    def gene(s, mots): return any(re.search(mots, x) and not re.search(r'免疫|无法被|不会被|移除|解除|净化', x) and not (re.search(r'小兵|野怪', x) and not re.search(r'英雄|敌人|敌方|敌军|目标|他们', x)) for x in re.split(r'[。；]', s))
    role = ROLES.get((f.get('roles') or [''])[0], '')
    n = lambda m: len(re.findall(m, tout))
    magie, phys, res, deg, aide = n('魔法伤害'), n('物理伤害'), int(f['surviveL']), int(f['damage']), int(f['assistL'])
    vrais = len([x for x in re.findall(r'[^。；]*真实伤害', tout) if not re.search(r'小兵|野怪|自身则会', x)]) # dégâts bruts : ni l'armure ni la résistance magique n'y font rien
    durs = sum(gene(s, DUR) for s in sorts)
    ultime, zone = gene(sorts[-1], DUR), bool(re.search(r'附近|周围|范围内|区域内|所有', sorts[-1]))
    soutien = bool(re.search(AMIS + r'[^。；]{0,40}(?:护盾|治疗|回复|恢复|护甲|伤害降低|减免)|(?:护盾|治疗|回复|恢复)[^。；]{0,30}' + AMIS, tout))
    ini = {'fiddlesticks': 3, 'kennen': 2}.get(i) or (gene(tout, DUR) and bool(re.search(ELAN, tout))) + (ultime + (ultime and zone)) + (durs > 0 and (res == 3 or role == 'K')) - (role == 'S' and not re.search(ELAN, tout))
    fam = FAMILLES.get(i) or ('tir' if role == 'T' else 'sout' if role == 'S' and res < 3 else 'tank' if role == 'K' or (res == 3 and deg < 3 and role != 'C') or (res == 3 and deg == 1) else 'ass' if role == 'A' and phys >= magie else 'com' if role == 'C' and phys else 'mage')
    attaque = 2 * (n('攻击力') >= n('法术强度')) if role == 'M' else {'tir': 6, 'com': 4, 'ass': 4}.get(fam, 2 * (n('攻击力') >= n('法术强度'))) # les attaques de base, qui ne sont pas dans les compétences
    return {'t': role, 'l': [LIGNES[x] for x in f['lane'].split(';') if x in LIGNES], 'f': fam, 'deg': deg, 'res': res, 'aide': aide, 'mag': round(100 * magie / max(1, magie + phys + attaque)), 'vrai': round(100 * vrais / max(1, magie + phys + attaque + vrais)),
            'ctl': min(3, durs + (gene(tout, REPOUSSE) or '减速' in tout) * (durs < 2)), 'ini': max(0, min(3 if res > 1 or role == 'K' else 2, ini)), 'pro': min(3, aide - 1 + soutien), 'soin': min(3, n(r'治疗|回复[^。；]{0,14}生命|恢复[^。；]{0,14}生命|吸血')), 'bouc': min(3, n('护盾')),
            'pv': int(bool(re.search(r'(?:目标|敌人|其)[^。；]{0,10}最大生命值|最大生命值[^。；]{0,14}(?:魔法|物理|真实)伤害', tout)))}


def champions(avant, version, quand):
    page = json.loads(re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', lit(f'{RIOT}/fr-fr/champions/').decode(), re.S)[1])
    cartes = {}
    def cherche(o):
        if isinstance(o, dict):
            u = (((o.get('action') or {}).get('payload') or {}) if isinstance(o.get('action'), dict) else {}).get('url') or ''
            m = re.fullmatch(r'/fr-fr/champions/([a-z0-9-]+)/?', u)
            if m and o.get('title'): cartes[m[1]] = (o['title'], ((o.get('media') or {}).get('url') or ''))
            for v in o.values(): cherche(v)
        elif isinstance(o, list):
            for v in o: cherche(v)
    cherche(page)
    la = {c['i']: c for c in avant}
    partis = [i for i in la if i not in cartes and not la[i].get('parti')]
    if len(cartes) < 120 or len(partis) > 3: raise ValueError(f'liste des champions douteuse : {len(cartes)} lus, {len(partis)} partis')
    for i in partis: la[i]['parti'] = datetime.date.today().isoformat(); print('champion parti :', la[i]['n'])
    liste = json.loads(lit(LIB + 'heroList/hero_list.js').decode('utf-8-sig'))
    neufs = [i for i in cartes if i not in la or 'f' not in la[i]]
    images = {}
    if neufs or liste['fileTime'] != quand or any(c.get('x') is None for c in la.values()): # une nouvelle version du jeu : tous les profils sont relus
        cn, fr = (json.loads(lit(f'{DD}/cdn/{version}/data/{l}/champion.json'))['data'] for l in ('zh_CN', 'fr_FR'))
        en = json.loads(lit(f'{DD}/cdn/{version}/data/en_US/champion.json'))['data']
        sur_pc = {plat(n): k for k, x in fr.items() for n in (k, x['name'], en[k]['name'])} # nom du site -> identifiant de l'image
        heros = {}
        for h in liste['heroList'].values():
            affiche = plat(h['poster'].split('/')[-1].rsplit('_', 1)[0]) # Posters/LeeSin_0.jpg
            heros[affiche] = h
            for k, x in cn.items():
                if x['title'] == h['name'] or x['name'] == h['title']: heros[plat(k)] = h
        def un(i):
            titre = cartes[i][0]
            court = plat(i.split('-and-')[0])
            k = sur_pc.get(plat(i)) or sur_pc.get(court) or ''
            c = {'i': i, 'n': fr[k]['name'] if k else titre.title(), 'dd': k, 'v': (la.get(i) or {}).get('v') or version}
            h = heros.get(plat(k)) or heros.get(plat(i)) or heros.get(court)
            if h:
                try: c |= profil(i, json.loads(lit(f"{LIB}hero/{h['heroId']}.js").decode('utf-8-sig')))
                except Exception as e: print('profil pas lu :', i, repr(e)) # celui d'avant reste ; redemandé la prochaine fois
            else: print('pas encore dans la bibliothèque :', i)
            return c, [u for u in (h and h['avatar'], k and f'{DD}/cdn/{version}/img/champion/{k}.png') if u]
        with ThreadPoolExecutor(8) as pool: faits = list(pool.map(un, cartes))
        for c, adresses in faits:
            if avant and c['i'] not in la: print('nouveau champion :', c['n'])
            images[c['i']] = adresses
            la[c['i']] = {**la.get(c['i'], {}), **c}
    for i in cartes: la[i].pop('parti', None)
    return sorted(la.values(), key=lambda c: c['i']), images, liste['fileTime']


# ---------- Objets ----------

def noms_francais(liste, version):
    """Nom français par identifiant. Le même objet a le même nom chinois sur PC ; les autres se retrouvent dans les notes de mise à jour, par leurs chiffres."""
    cn, fr = (json.loads(lit(f'{DD}/cdn/{version}/data/{l}/item.json'))['data'] for l in ('zh_CN', 'fr_FR'))
    par = {}
    for k in sorted(cn, key=lambda k: (len(k), int(k))): par.setdefault(cn[k]['name'].strip(), k) # le numéro court est l'objet de la Faille
    out, reste = {}, []
    for x in liste:
        i = int(x['equipId'])
        k = par.get(x['name'].strip())
        if i in NOMS: out[i] = NOMS[i]
        elif k: out[i] = fr[k]['name'].strip()
        else: reste.append(x)
    return out, reste, {int(x['equipId']): par[x['name'].strip()] for x in liste if x['name'].strip() in par}


def notes(n=14):
    """Les dernières notes de mise à jour en français : [(titre, texte qui suit, chemin des titres au-dessus)…]"""
    liste = lit(f'{RIOT}/fr-fr/news/game-updates/').decode()
    net = lambda x: html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', x))).strip()
    out = []
    for u in list(dict.fromkeys(re.findall(r'/fr-fr/news/game-updates/wild-rift-patch-notes-[a-z0-9-]+', liste)))[:n]:
        try: t = re.sub(r'(?s)<(script|style)[^>]*>.*?</\1>', ' ', lit(RIOT + u).decode())
        except OSError: continue
        m, pile = re.split(r'(?s)<h([1-6])[^>]*>(.*?)</h[1-6]>', t), {}
        for k in range(1, len(m) - 2, 3):
            rang, titre = int(m[k]), net(m[k + 1])
            pile = {a: b for a, b in pile.items() if a < rang}
            out.append((titre, net(m[k + 2])[:1500], ' '.join(pile.values())))
            pile[rang] = titre
    return out


def ailleurs(nom, blocs):
    """Les notes ne parlent de cet objet que pour un autre mode que la Faille."""
    ou = [chemin for titre, t, chemin in blocs if plat(re.sub(r'\[.*?\]', '', titre)) == plat(nom)]
    return bool(ou) and all(re.search(AILLEURS, plat(c)) for c in ou)


LIBELLES = {'p': r'Prix|Coût total', 'ad': r'Dégâts d.attaque', 'ap': r'Puissance', 'pv': r'PV max', 'ar': r'Armure', 'rm': r'Résistance magique', 'va': r'Vitesse d.attaque', 'crit': r'Chances de coup critique', 'ac': r'Accélération de compétence', 'mana': r'Mana max'}
def lu(t, quoi): # « Prix : 3200 → 3400 » : 3400
    m = re.search(rf'(?:{quoi}) : \+?(\d+(?: \d{{3}})?)(?: ?%| ?PO| ?pts?)?(?: → (\d+(?: \d{{3}})?))?', t)
    return int((m[2] or m[1]).replace(' ', '')) if m else None


def nom_par_chiffres(x, blocs, pris=()):
    """Le prix et les chiffres de l'objet, avec leurs titres, sont tous dans le même bloc des notes : c'est son nom. Au moindre écart, rien."""
    veut = {'p': int(x['price'] or 0), **{k: v for k, v in chiffres(x).items() if k in LIBELLES}}
    bons = set()
    for titre, t, _ in blocs:
        nom = re.sub(r'\[.*?\]|\(.*?\)', '', titre).strip()
        if len(veut) < 3 or not 3 < len(nom) < 45 or plat(nom) in pris: continue
        la = {k: lu(t, r) for k, r in LIBELLES.items()}
        if all(la[k] == v for k, v in veut.items()) and not any(v for k, v in la.items() if k not in veut): bons.add(nom)
    return bons.pop() if len(bons) == 1 else None


def objets(avant, version):
    d = json.loads(lit(EQUIP).decode('utf-8-sig'))
    brut = [x for x in d['equipList'] if x['type'] not in ('Recommend', 'Arcade', 'Medicine') and int(x['equipId']) not in JAMAIS and not (int(x['equipId']) >= 3000 and int(x['price'] or 0) < 2250)]
    noms_cn = {}
    for x in sorted(brut, key=lambda x: int(x['equipId'])): noms_cn.setdefault(x['name'].strip(), x) # le même objet, redonné pour un autre mode sous un autre numéro
    brut = list(noms_cn.values())
    if sum(x['level'] == '高级' for x in brut) < 100: raise ValueError(f'liste des objets douteuse : {len(brut)} lus')
    la = {o['i']: o for o in avant}
    noms, reste, pc = noms_francais(brut, version)
    blocs = notes() if any(la.get(int(x['equipId']), {}).get('n') is None for x in reste) or (avant and any(int(x['equipId']) not in la for x in brut)) else []
    vus, pris = set(), {plat(n) for n in noms.values()}
    for x in brut:
        i = int(x['equipId'])
        vus.add(i)
        o = la.setdefault(i, {'i': i})
        neuf = 'p' not in o
        o['n'] = noms.get(i) or o.get('n') or nom_par_chiffres(x, blocs, pris)
        if neuf and avant: print('nouvel objet :', i, o['n'] or x['name'])
        bottes = x['type'] == 'Active'
        o['k'] = 'b' if bottes else 'f' if x['level'] == '高级' else 'c' # bottes, objet fini, composant
        o['p'] = int(x['price'] or 0)
        o['s'] = chiffres(x)
        o['t'] = [t for t, r in EFFETS if re.search(r, texte(x))]
        if i in AUTRES_MODES or (neuf and avant and o['n'] and ailleurs(o['n'], blocs)): o['m'] = 1 # pas dans la Faille
        o.pop('parti', None)
    partis = [i for i, o in la.items() if i not in vus and not o.get('parti')]
    if len(partis) > 0.25 * len(vus): raise ValueError(f'{len(partis)} objets auraient disparu d’un coup')
    for i in partis: la[i]['parti'] = datetime.date.today().isoformat(); print('objet parti :', la[i]['n'])
    images = {int(x['equipId']): [x['iconPath']] + ([f"{DD}/cdn/{version}/img/item/{pc[int(x['equipId'])]}.png"] if int(x['equipId']) in pc else []) for x in brut}
    return sorted(la.values(), key=lambda o: o['i']), images, d.get('version', ''), d.get('fileTime', '')[:10]


def planche(f, liste, images, cote):
    """Une seule image pour toutes les icônes, refaite seulement quand il y a quelque chose à y ajouter. o['x'] : sa case, ou rien s'il n'y a pas encore d'image.
    Une case ne change jamais de place : un appareil qui a gardé l'ancienne liste montre quand même les bonnes images. Celle qu'on ne trouve plus est reprise de la planche d'avant."""
    from PIL import Image
    if f.exists() and not any(o.get('x') is None and not o.get('parti') for o in liste): return
    vieille = Image.open(f).convert('RGB') if f.exists() else None
    case = lambda x: (x % PAR_LIGNE * cote, x // PAR_LIGNE * cote)
    def image(o):
        for u in images.get(o['i'], []):
            try: im = Image.open(io.BytesIO(lit(u if u.startswith('http') else 'https:' + u))).convert('RGBA')
            except Exception: continue
            fond = Image.new('RGBA', im.size, (0, 0, 0, 255)); fond.alpha_composite(im)
            return fond.convert('RGB').resize((cote, cote), Image.LANCZOS)
        if vieille and o.get('x') is not None: a, b = case(o['x']); return vieille.crop((a, b, a + cote, b + cote))
    with ThreadPoolExecutor(8) as pool:
        if vieille and not any(pool.map(image, [o for o in liste if o.get('x') is None])): return # celles qui manquent ne sont toujours pas là
        toutes = list(pool.map(image, liste))
    n = 1 + max((o['x'] for o in liste if o.get('x') is not None), default=-1)
    for o, im in zip(liste, toutes):
        if im and o.get('x') is None: o['x'] = n; n += 1
        else: o.setdefault('x', None)
    grande = Image.new('RGB', (PAR_LIGNE * cote, -(-n // PAR_LIGNE) * cote))
    for o, im in zip(liste, toutes):
        if im: grande.paste(im, case(o['x']))
    f.parent.mkdir(parents=True, exist_ok=True)
    grande.save(f, 'WEBP', quality=84, method=6)
    print(f'{f.name} : {n} icônes, {f.stat().st_size // 1024} Ko')


def maj(site):
    site = Path(site)
    f = site / 'data/jeu.json'
    avant = json.loads(f.read_text(encoding='utf-8')) if f.exists() else {}
    neuf = lambda k: json.loads(json.dumps(avant.get(k, [])))
    version = json.loads(lit(f'{DD}/api/versions.json'))[0]
    jour = datetime.date.today()
    tete = {k: avant.get(k, '') for k in ('vu', 'jeu', 'quand', 'quandC')}
    listes, ennuis = {'champions': neuf('champions'), 'objets': neuf('objets')}, []
    try:
        l, images, tete['quandC'] = champions(neuf('champions'), version, tete['quandC'])
        planche(site / 'img/champions.webp', l, images, COTE_C); listes['champions'] = l
    except Exception as e: ennuis.append(f'champions : {e!r}')
    try:
        l, images, tete['jeu'], tete['quand'] = objets(neuf('objets'), version)
        planche(site / 'img/objets.webp', l, images, COTE_O); listes['objets'] = l
    except Exception as e: ennuis.append(f'objets : {e!r}')
    for e in ennuis: print('laissé comme avant —', e)
    change = any(listes[k] != avant.get(k) for k in listes)
    vieux = not tete['vu'] or (jour - datetime.date.fromisoformat(tete['vu'])).days >= REVU
    if not change and (ennuis or not vieux): print('champions et objets : rien de nouveau'); return False
    if not ennuis: tete['vu'] = jour.isoformat() # tout a pu être vérifié
    f.parent.mkdir(parents=True, exist_ok=True)
    lignes = lambda k: f'"{k}": [\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in listes[k]) + '\n]'
    tete['planches'] = {'parLigne': PAR_LIGNE, **{n: {'cote': c, 'v': hashlib.sha256((site / f'img/{n}.webp').read_bytes()).hexdigest()[:10]} for n, c in (('champions', COTE_C), ('objets', COTE_O)) if (site / f'img/{n}.webp').exists()}}
    f.write_text(json.dumps(tete, ensure_ascii=False)[:-1] + ', ' + lignes('champions') + ', ' + lignes('objets') + '}\n', encoding='utf-8', newline='\n')
    print(f"{len(listes['champions'])} champions, {len(listes['objets'])} objets écrits")
    return True


if __name__ == '__main__':
    if len(sys.argv) != 2: raise SystemExit(__doc__)
    maj(sys.argv[1])
