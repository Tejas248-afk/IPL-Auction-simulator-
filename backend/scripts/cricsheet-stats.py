"""Compute IPL career statistics from Cricsheet IPL JSON (https://cricsheet.org, ODC-BY).
Usage: python3 cricsheet-stats.py <folder with match .json files> <out.json>
Super overs are excluded. Output is keyed by Cricsheet registry person id."""
import json, glob, sys, os, collections

src, out = sys.argv[1], sys.argv[2]
P = collections.defaultdict(lambda: {'names': set(), 'matches': 0, 'runs': 0, 'balls': 0, 'outs': 0, 'inns': 0, 'hs': 0, 'hsNotOut': False, 'h': 0, 'f': 0,
                                     'bballs': 0, 'bruns': 0, 'wkts': 0, 'bestW': -1, 'bestR': 999, 'catches': 0, 'stumpings': 0, 'seasons': collections.defaultdict(lambda: {'runs': 0, 'balls': 0, 'wkts': 0, 'bballs': 0, 'bruns': 0, 'matches': 0, 'inns': 0, 'outs': 0}), 'lastDate': ''})
BOWLER_KINDS = {'bowled', 'caught', 'lbw', 'stumped', 'caught and bowled', 'hit wicket'}
latest = ''
files = sorted(f for f in glob.glob(os.path.join(src, '*.json')))
for f in files:
    d = json.load(open(f)); info = d['info']; reg = info['registry']['people']
    date = info['dates'][0]; latest = max(latest, date)
    season = date[:4]  # IPL is played within one calendar year; Cricsheet labels like '2020/21' refer to the 2020 edition
    for team, plist in info['players'].items():
        for n in plist:
            pid = reg[n]; p = P[pid]; p['names'].add(n); p['matches'] += 1; p['seasons'][season]['matches'] += 1; p['lastDate'] = max(p['lastDate'], date)
    for inn in d.get('innings', []):
        if inn.get('super_over'): continue
        bat = collections.Counter(); faced = collections.Counter(); out_set = set(); order = []
        bowl = collections.defaultdict(lambda: [0, 0])
        for ov in inn.get('overs', []):
            for b in ov['deliveries']:
                bt = reg[b['batter']]; bw = reg[b['bowler']]; ex = b.get('extras', {})
                if bt not in order: order.append(bt)
                ns = reg[b['non_striker']]
                if ns not in order: order.append(ns)
                bat[bt] += b['runs']['batter']
                if 'wides' not in ex: faced[bt] += 1
                legal = 'wides' not in ex and 'noballs' not in ex
                if legal: bowl[bw][0] += 1
                bowl[bw][1] += b['runs']['batter'] + ex.get('wides', 0) + ex.get('noballs', 0)
                for w in b.get('wickets', []):
                    out_set.add(reg[w['player_out']])
                    if w['kind'] in BOWLER_KINDS:
                        P[bw]['wkts'] += 1; P[bw]['seasons'][season]['wkts'] += 1; bowl[bw].append(1)
                    if w['kind'] == 'caught':
                        for fl in w.get('fielders', []):
                            if 'name' in fl and fl['name'] in reg: P[reg[fl['name']]]['catches'] += 1
                    if w['kind'] == 'caught and bowled': P[bw]['catches'] += 1
                    if w['kind'] == 'stumped':
                        for fl in w.get('fielders', []):
                            if 'name' in fl and fl['name'] in reg: P[reg[fl['name']]]['stumpings'] += 1
        for pid in order:
            p = P[pid]; r = bat[pid]; s = p['seasons'][season]
            p['inns'] += 1; p['runs'] += r; p['balls'] += faced[pid]; s['inns'] += 1; s['runs'] += r; s['balls'] += faced[pid]
            if pid in out_set: p['outs'] += 1; s['outs'] += 1
            no = pid not in out_set
            if r > p['hs'] or (r == p['hs'] and no): p['hs'] = r; p['hsNotOut'] = no
            if r >= 100: p['h'] += 1
            elif r >= 50: p['f'] += 1
        for pid, v in bowl.items():
            balls, runs, w = v[0], v[1], len(v) - 2
            p = P[pid]; p['bballs'] += balls; p['bruns'] += runs; p['seasons'][season]['bballs'] += balls; p['seasons'][season]['bruns'] += runs
            if w > p['bestW'] or (w == p['bestW'] and runs < p['bestR']): p['bestW'], p['bestR'] = w, runs

res = {}
for pid, p in P.items():
    res[pid] = {**{k: v for k, v in p.items() if k not in ('names', 'seasons')}, 'names': sorted(p['names']), 'seasons': {k: dict(v) for k, v in p['seasons'].items()}}
json.dump({'latestMatchDate': latest, 'matchCount': len(files), 'players': res}, open(out, 'w'))
print('matches', len(files), 'players', len(res), 'latest', latest)
