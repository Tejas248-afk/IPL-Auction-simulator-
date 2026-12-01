// Ball-by-ball match commentary (Hindi + English) generated in the browser from server ball events.
// Each line: { text, speech, kind, level } – kind 'bid' = ordinary ball (latest wins in the voice queue),
// 'lot' = queued big moment, 'sold' = interrupts (match result).

const HI_KIND = { bowled: 'बोल्ड', caught: 'कैच आउट', 'caught and bowled': 'कॉट एंड बोल्ड', lbw: 'एलबीडब्ल्यू', stumped: 'स्टंप आउट', 'run out': 'रन आउट', 'hit wicket': 'हिट विकेट' };
const REGIONS = [
  ['long-off', 'लॉन्ग ऑफ़'], ['cover', 'कवर'], ['point', 'पॉइंट'], ['third man', 'थर्ड मैन'],
  ['fine leg', 'फ़ाइन लेग'], ['square leg', 'स्क्वेयर लेग'], ['midwicket', 'मिडविकेट'], ['long-on', 'लॉन्ग ऑन'],
];
export const regionOf = (angle = 0, hi = false) => REGIONS[Math.floor((((angle % 360) + 360) % 360) / 45)][hi ? 1 : 0];
const pick = (arr, n) => arr[n % arr.length];
const surname = (name = '') => { const p = name.split(' '); return p.length > 1 ? p.slice(-1)[0] : name; };

/** Text of a dismissal for the scorecard. */
export function howOut(b, names) {
  if (!b.out) return 'not out';
  const bw = names[b.bowlerId] ? surname(names[b.bowlerId]) : ''; const f = names[b.fielderId] ? surname(names[b.fielderId]) : '';
  switch (b.how) {
    case 'bowled': return `b ${bw}`;
    case 'lbw': return `lbw b ${bw}`;
    case 'caught': return f === bw ? `c & b ${bw}` : `c ${f} b ${bw}`;
    case 'caught and bowled': return `c & b ${bw}`;
    case 'stumped': return `st ${f} b ${bw}`;
    case 'run out': return `run out (${f})`;
    case 'hit wicket': return `hit wicket b ${bw}`;
    default: return b.how || 'out';
  }
}

export function ballLabel(e) {
  if (e.o === 'W') return 'W';
  if (e.o === 'WD') return 'wd';
  if (e.o === 'NB') return `nb${e.r ? `+${e.r}` : ''}`;
  if (e.o === 'LB') return `${e.legByes}lb`;
  return String(e.r);
}

export function matchLine(e, names, teams, lang = 'hi', n = 0) {
  const hi = lang === 'hi';
  const B = names[e.b] || 'batter'; const W = names[e.bw] || 'bowler';
  const reg = e.shot ? regionOf(e.shot.angle, hi) : '';
  const sc = e.s ? `${e.s.runs}/${e.s.wkts}` : '';
  const ov = `${e.over}.${e.ball}`;
  let text = ''; let level = 0; let kind = 'bid';
  switch (e.o) {
    case 'W': {
      const outName = names[e.wicket.playerOutId] || B;
      const k = e.wicket.kind;
      const f = names[e.wicket.fielderId];
      level = 3; kind = 'lot';
      if (hi) {
        text = pick([`आउट! ${outName} ${HI_KIND[k] || k}!`, `विकेट! ${W} ने ${outName} को चलता किया – ${HI_KIND[k] || k}!`, `और गया! ${outName} पवेलियन लौटे, ${HI_KIND[k] || k}।`], n);
        if (k === 'caught' && f) text += ` ${f} ने कैच लपका।`;
        if (k === 'run out' && f) text += ` ${f} का सीधा थ्रो!`;
        text += ` स्कोर ${sc}।`;
      } else {
        text = pick([`OUT! ${outName} is gone – ${k}!`, `Wicket! ${W} strikes, ${outName} ${k}!`, `That's the end of ${outName} – ${k}!`], n);
        if (k === 'caught' && f) text += ` Taken by ${f}.`;
        if (k === 'run out' && f) text += ` Brilliant work from ${f}.`;
        text += ` ${sc}.`;
      }
      break;
    }
    case 'WD': text = hi ? pick(['वाइड गेंद, एक अतिरिक्त रन।', `${W} की गेंद लाइन से बाहर, वाइड।`], n) : pick(['Wide called.', `${W} strays down the leg side – wide.`], n); break;
    case 'NB': text = hi ? `नो बॉल!${e.r ? ` ${e.r} रन भी आए।` : ''} अगली गेंद फ्री हिट।` : `No ball!${e.r ? ` ${e.r} off the bat too.` : ''} Free hit coming up.`; level = 1; break;
    case 'LB': text = hi ? `पैड से लगकर गेंद गई, ${e.legByes} लेग बाय।` : `Off the pads, ${e.legByes} leg bye${e.legByes > 1 ? 's' : ''}.`; break;
    default: {
      const r = e.r;
      if (r === 0) text = hi ? pick([`डॉट बॉल। ${W} ने बांध के रखा।`, 'कोई रन नहीं।', 'बीट! गेंद बल्ले के पास से निकल गई।', `${B} ने डिफ़ेंड किया।`], n) : pick([`Dot ball, ${W} keeps it tight.`, 'No run.', 'Beaten! Past the outside edge.', `${B} defends.`], n);
      else if (r === 1) text = hi ? pick([`${reg} की तरफ़ खेलकर एक रन।`, 'एक रन, स्ट्राइक बदली।'], n) : pick([`Worked to ${reg} for one.`, 'Single taken, strike rotated.'], n);
      else if (r === 2) text = hi ? `${reg} में गैप, दो रन। अच्छी रनिंग।` : `Into the gap at ${reg}, they come back for two.`;
      else if (r === 3) text = hi ? `तीन रन! ${reg} बाउंड्री से पहले रुकी गेंद।` : `Three runs, cut off just inside the ${reg} rope.`;
      else if (r === 4) { level = 2; text = hi ? pick([`चौका! ${B} का ${reg} की तरफ़ शानदार शॉट।`, `कमाल का चौका! ${reg} से गेंद सीमा पार।`, `${B} के बल्ले से चार रन!`], n) : pick([`FOUR! ${B} finds the ${reg} boundary.`, `Cracking shot, four through ${reg}!`, `${B} times it beautifully – four.`], n); }
      else if (r === 6) { level = 3; kind = 'lot'; text = hi ? pick([`छक्का! ${B} ने गेंद ${reg} के ऊपर से स्टेडियम में पहुंचा दी!`, `गगनचुंबी छक्का! ${B} का बड़ा प्रहार!`, `ये गई… सीधे दर्शकों में! छक्का!`], n) : pick([`SIX! ${B} launches it over ${reg}!`, `Huge! That's into the stands – six!`, `${B} clears the rope with ease – SIX!`], n); }
    }
  }
  if (e.freeHit && e.o !== 'NB') text = (hi ? 'फ्री हिट – ' : 'Free hit – ') + text;
  const extra = [];
  if (e.milestone) {
    const who = names[e.milestone.playerId];
    extra.push(e.milestone.type === 100 ? (hi ? `शतक! ${who} का शानदार सैकड़ा!` : `HUNDRED! What an innings from ${who}!`) : (hi ? `${who} का अर्धशतक पूरा!` : `Fifty up for ${who}!`));
    level = 3; kind = 'lot';
  }
  if (e.overEnd && !e.inningsEnd) extra.push(hi ? `ओवर ख़त्म – ${e.overRuns} रन आए। स्कोर ${sc}।` : `End of the over, ${e.overRuns} from it. ${sc}.`);
  if (e.inningsEnd && !e.matchEnd) {
    if (e.superOver) extra.push(hi ? 'मैच टाई! अब होगा सुपर ओवर!' : 'It\'s a TIE! We are going to a Super Over!');
    else if (e.target) extra.push(hi ? `पारी समाप्त, जीत के लिए ${e.target} रन चाहिए।` : `Innings over – the target is ${e.target}.`);
    kind = 'lot'; level = Math.max(level, 2);
  }
  if (e.matchEnd && e.result) {
    if (hi && e.result.winnerKey) {
      const m = (e.result.margin || '').replace(/wickets?/, 'विकेट').replace(/runs?/, 'रन').replace('super over', 'सुपर ओवर').replace('boundary count after super overs', 'बाउंड्री काउंट');
      extra.push(`मैच ख़त्म! ${teams?.[e.result.winnerKey]?.name || ''} ने ${m} से जीत दर्ज की!`);
    } else extra.push(hi ? 'मैच बेनतीजा रहा।' : `${e.result.text}!`);
    kind = 'sold'; level = 3;
  }
  const full = [text, ...extra].join(' ');
  return { over: ov, label: ballLabel(e), text: full, speech: full, kind, level, isWicket: e.o === 'W', isBoundary: e.r === 4 || e.r === 6 };
}

export const matchWelcome = (lang, home, away, venue) => (lang === 'hi'
  ? `नमस्कार! ${home} और ${away} के बीच मुक़ाबले में आपका स्वागत है।${venue ? ` पिच: ${venue}।` : ''}`
  : `Welcome to ${home} versus ${away}.${venue ? ` Pitch: ${venue}.` : ''}`);
