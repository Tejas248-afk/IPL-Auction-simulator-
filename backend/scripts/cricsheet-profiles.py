"""Build ball-outcome profiles for the match engine from Cricsheet IPL JSON (https://cricsheet.org, ODC-BY).
Usage: python3 cricsheet-profiles.py <folder with match .json files> <data/cricsheet-map.json> <out.json>
Per player and per phase (powerplay / middle / death):
  batting: legal balls faced and outcome counts (0,1,2,3,4,6, out)
  bowling: legal balls bowled, runs-off-bat outcome counts, wickets, wides, no-balls
Recent seasons (2022+, the high-scoring era) count fully; older seasons are down-weighted.
Also produces league averages per phase, home-venue factors and real-world calibration targets."""
import json, glob, sys, os, collections

src, map_file, out = sys.argv[1], sys.argv[2], sys.argv[3]
name_map = json.load(open(map_file))  # fullName -> registry id
id_to_name = {v: k for k, v in name_map.items() if v}
RECENT_FROM = '2022'; OLD_WEIGHT = 0.35
BOWLER_KINDS = {'bowled', 'caught', 'lbw', 'stumped', 'caught and bowled', 'hit wicket'}
VENUES = {  # our franchise code -> Cricsheet venue keyword
  'RCB': 'Chinnaswamy', 'MI': 'Wankhede', 'CSK': 'Chidambaram', 'KKR': 'Eden Gardens', 'RR': 'Sawai Mansingh',
  'SRH': 'Rajiv Gandhi', 'DC': 'Arun Jaitley', 'PBKS': 'Mullanpur', 'GT': 'Narendra Modi', 'LSG': 'Ekana'}
VENUES_ALT = {'PBKS': 'New Chandigarh'}

def phase(over): return 'pp' if over < 6 else ('mid' if over < 15 else 'death')
def bat_bucket(): return collections.defaultdict(float)
bat = collections.defaultdict(lambda: {p: bat_bucket() for p in ('pp', 'mid', 'death')})
bowl = collections.defaultdict(lambda: {p: bat_bucket() for p in ('pp', 'mid', 'death')})
league = {p: bat_bucket() for p in ('pp', 'mid', 'death')}
venue = collections.defaultdict(lambda: collections.defaultdict(float))
calib = collections.defaultdict(float)

for f in sorted(glob.glob(os.path.join(src, '*.json'))):
    d = json.load(open(f)); info = d['info']; reg = info['registry']['people']
    date = info['dates'][0]; w = 1.0 if date >= RECENT_FROM else OLD_WEIGHT
    recent_full = date >= '2023' and not info.get('outcome', {}).get('method')
    vcode = next((c for c, k in VENUES.items() if k in info.get('venue', '') or (c in VENUES_ALT and VENUES_ALT[c] in info.get('venue', ''))), None)
    for ii, inn in enumerate(d.get('innings', [])):
        if inn.get('super_over'): continue
        runs_total = 0; wk = 0; fours = 0; sixes = 0; extras = 0
        for ov in inn.get('overs', []):
            ph = phase(ov['over'])
            for b in ov['deliveries']:
                bt = reg[b['batter']]; bw = reg[b['bowler']]; ex = b.get('extras', {}); r = b['runs']['batter']
                runs_total += b['runs']['total']; extras += b['runs']['extras']
                if r == 4: fours += 1
                if r == 6: sixes += 1
                wide = 'wides' in ex; nb = 'noballs' in ex
                key = str(r) if r in (0, 1, 2, 3, 4, 6) else ('4' if r == 5 else '6' if r > 6 else str(r))
                out_kind = None
                for wkt in b.get('wickets', []):
                    out_kind = wkt['kind']; wk += 1
                    if reg[wkt['player_out']] == bt and wkt['kind'] != 'retired hurt':
                        bat[bt][ph]['w'] += w
                if wide:
                    bowl[bw][ph]['wd'] += w; league[ph]['wd'] += w
                    continue
                if nb: bowl[bw][ph]['nb'] += w; league[ph]['nb'] += w
                # legal-for-batter ball (no-balls are faced by the batter)
                bat[bt][ph]['b'] += w; bat[bt][ph][key] += w
                if not nb:
                    bowl[bw][ph]['b'] += w; league[ph]['b'] += w
                bowl[bw][ph][key] += w; league[ph][key] += w
                if out_kind in BOWLER_KINDS: bowl[bw][ph]['w'] += w; league[ph]['w'] += w
                elif out_kind: league[ph]['ro'] += w  # run outs etc.
                if vcode and date >= '2018':
                    venue[vcode]['balls'] += 1; venue[vcode]['runs'] += b['runs']['total']; venue[vcode]['wkts'] += 1 if out_kind else 0
        if recent_full:
            k = 'first' if ii == 0 else 'second'
            calib[f'{k}_inns'] += 1; calib[f'{k}_runs'] += runs_total; calib[f'{k}_wkts'] += wk
            calib['fours'] += fours; calib['sixes'] += sixes; calib['extras'] += extras; calib['inns'] += 1
    if recent_full and info.get('outcome', {}).get('winner') and len(d.get('innings', [])) >= 2:
        calib['decided'] += 1
        first_team = d['innings'][0]['team']
        if info['outcome']['winner'] != first_team: calib['chase_wins'] += 1

def clean(dct): return {p: {k: round(v, 2) for k, v in c.items()} for p, c in dct.items()}
league_runs = sum(v['runs'] for v in venue.values()) / max(1, sum(v['balls'] for v in venue.values()))
league_wk = sum(v['wkts'] for v in venue.values()) / max(1, sum(v['balls'] for v in venue.values()))
out_data = {
  'source': 'Cricsheet (https://cricsheet.org) – ODC-BY 1.0. Built by scripts/cricsheet-profiles.py',
  'recentFrom': RECENT_FROM, 'oldWeight': OLD_WEIGHT,
  'league': clean(league),
  'venues': {c: {'runFactor': round((v['runs'] / v['balls']) / league_runs, 3), 'wicketFactor': round((v['wkts'] / v['balls']) / league_wk, 3), 'balls': int(v['balls'])} for c, v in venue.items()},
  'calibration': {
    'season': '2023-2026', 'avgFirstInnings': round(calib['first_runs'] / calib['first_inns'], 1), 'avgSecondInnings': round(calib['second_runs'] / calib['second_inns'], 1),
    'avgWicketsFirstInnings': round(calib['first_wkts'] / calib['first_inns'], 2), 'foursPerInnings': round(calib['fours'] / calib['inns'], 2), 'sixesPerInnings': round(calib['sixes'] / calib['inns'], 2),
    'extrasPerInnings': round(calib['extras'] / calib['inns'], 2), 'chaseWinPct': round(100 * calib['chase_wins'] / calib['decided'], 1), 'innings': int(calib['inns'])},
  'players': {},
}
for pid, name in id_to_name.items():
    out_data['players'][name] = {'bat': clean(bat[pid]) if pid in bat else None, 'bowl': clean(bowl[pid]) if pid in bowl else None}
json.dump(out_data, open(out, 'w'), separators=(',', ':'))
print('players', len(out_data['players']), 'venues', out_data['venues'], '\ncalibration', out_data['calibration'])
