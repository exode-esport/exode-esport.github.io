"""Parties des équipes pros pour l'aide de draft : champions, bans, camp, gagnant, durée, date et version du jeu. Rien d'autre.
  python pros.py data/pro.json    relit les saisons à la source et met le fichier à jour s'il y a du nouveau
Tourne chaque jour tout seul sur GitHub (.github/workflows/donnees.yml, copié par publier_site.py) ; aucune bibliothèque à installer.
Source : WRPedia, site de fans de la ligue chinoise WRL, https://github.com/DaRanSun/WRPedia. Une partie douteuse est laissée de côté,
une partie déjà gardée n'est jamais perdue : si la source disparaît ou change de forme, le fichier reste comme il est."""
import datetime, json, re, sys, urllib.request
from pathlib import Path

SOURCE = 'https://raw.githubusercontent.com/DaRanSun/WRPedia/main/'
VOIES = ['top', 'jungle', 'mid', 'bot', 'support'] # dans l'ordre du site : Baron, Jungle, Milieu, Dragon, Support
SAISONS = {'spring': 'Printemps', 'summer': 'Été', 'autumn': 'Automne', 'winter': 'Hiver'}
CHAMPION = re.compile(r'[a-z0-9][a-z0-9-]{1,30}')
REVU = 14 # jours : au-delà, on note quand même la date du passage (et GitHub n'arrête pas une tâche dont le dépôt vit)


def lit(chemin):
    with urllib.request.urlopen(urllib.request.Request(SOURCE + chemin, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60) as r: return r.read().decode('utf-8-sig')


def saisons():
    t = lit('data/seasons.js')
    return [(i, f) for i, f in re.findall(r'id:\s*"([\w-]+)".*?schedule:\s*"([\w./-]+)"', t, re.S) if '..' not in f]


def parties(saison, texte):
    """Une ligne par partie jouée. Le fichier est du JSON précédé d'un long commentaire : il est lu, jamais exécuté."""
    ligue = json.loads(re.search(r'window\.WR_LEAGUE\s*=\s*(\{.*\})\s*;?\s*$', texte, re.S)[1])
    out, non = [], 0
    for r in ligue['rounds']:
        for m in r.get('matches') or []:
            for n, g in enumerate(m.get('games') or []):
                try:
                    x = {'s': saison, 'm': str(m['id']), 'n': n + 1, 'j': datetime.date.fromisoformat(m['date'][:10]).isoformat(), 'p': str(m.get('patch') or r.get('patch') or ''), 'g': {1: 'a', 2: 'b'}[g['winner']]}
                    for k, cote, nom in (('a', 'team1', 'opponent1'), ('b', 'team2', 'opponent2')):
                        t = g[cote]
                        par = dict(zip(t.get('pickRoles') or VOIES, t['picks']))
                        x[k] = [par[v] for v in VOIES]
                        x[k + 'b'] = [c for c in t['bans'] if c]
                        x[k + 'e'] = str(m[nom])[:12]
                        if t.get('side') == 'blue': x['bleu'] = k
                    duree = re.fullmatch(r'(\d{1,2}):(\d\d)', str(g.get('length') or ''))
                    if duree and 300 < int(duree[1]) * 60 + int(duree[2]) < 3600: x['d'] = int(duree[1]) * 60 + int(duree[2])
                    dix = x['a'] + x['b']
                    if len(set(dix)) != 10 or not all(CHAMPION.fullmatch(c) for c in dix + x['ab'] + x['bb']): raise ValueError
                    out.append(x)
                except (KeyError, TypeError, ValueError): non += bool(g.get('winner')) # une partie pas encore jouée n'a pas de gagnant
    return out, non


def nom(saison):
    a = re.fullmatch(r'(\d{4})-(\w+)', saison)
    return f'{SAISONS[a[2]]} {a[1]}' if a and a[2] in SAISONS else saison


def maj(fichier):
    f = Path(fichier)
    avant = json.loads(f.read_text(encoding='utf-8')) if f.exists() else {'parties': []}
    cle = lambda x: (x['s'], x['m'], x['n'])
    tout = {cle(x): x for x in avant['parties']}
    for saison, chemin in saisons():
        lu, non = parties(saison, lit(chemin))
        tout.update({cle(x): x for x in lu})
        print(f'{saison} : {len(lu)} parties' + (f', {non} laissées de côté' if non else ''))
    liste = sorted(tout.values(), key=lambda x: (x['j'], x['m'], x['n']))
    jour = datetime.date.today()
    vu = datetime.date.fromisoformat(avant.get('vu', '2020-01-01'))
    if liste == avant['parties'] and (jour - vu).days < REVU: print('rien de nouveau'); return False
    if not liste: raise SystemExit('aucune partie lue : rien n’est changé')
    tete = {'vu': jour.isoformat(), 'source': 'WRPedia', 'lien': 'https://github.com/DaRanSun/WRPedia', 'ligue': 'WRL, la ligue pro chinoise', 'saisons': {s: nom(s) for s in sorted({x['s'] for x in liste})}}
    f.parent.mkdir(parents=True, exist_ok=True)
    lignes = ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in liste) # une partie par ligne : chaque mise à jour se relit d'un coup d'œil
    f.write_text(json.dumps(tete, ensure_ascii=False)[:-1] + ', "parties": [\n' + lignes + '\n]}\n', encoding='utf-8', newline='\n')
    print(f'{len(liste)} parties écrites, la dernière du {liste[-1]["j"]}')
    return True


if __name__ == '__main__':
    if len(sys.argv) != 2: raise SystemExit(__doc__)
    maj(sys.argv[1])
