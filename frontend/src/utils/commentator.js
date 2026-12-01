// Real-time auction commentator (Hindi + English). Turns live server events into broadcast-style lines.
// Runs in the browser, so every bid gets a line the moment it happens. No external API.
// Each line has: text (shown in the feed), speech (spoken), kind (for the voice queue) and level (excitement 0-3).

const HI_TEAM = { RCB: 'बेंगलुरु', MI: 'मुंबई', CSK: 'चेन्नई', KKR: 'कोलकाता', RR: 'राजस्थान', SRH: 'हैदराबाद', DC: 'दिल्ली', PBKS: 'पंजाब', GT: 'गुजरात', LSG: 'लखनऊ' };
const EN_TEAM = { RCB: 'Bengaluru', MI: 'Mumbai', CSK: 'Chennai', KKR: 'Kolkata', RR: 'Rajasthan', SRH: 'Hyderabad', DC: 'Delhi', PBKS: 'Punjab', GT: 'Gujarat', LSG: 'Lucknow' };
const HI_ROLE = { BATTER: 'बल्लेबाज़', BOWLER: 'गेंदबाज़', ALL_ROUNDER: 'ऑलराउंडर', WICKETKEEPER: 'विकेटकीपर-बल्लेबाज़' };
const EN_ROLE = { BATTER: 'batter', BOWLER: 'bowler', ALL_ROUNDER: 'all-rounder', WICKETKEEPER: 'wicketkeeper-batter' };
const HI_COUNTRY = { India: 'भारत', Australia: 'ऑस्ट्रेलिया', England: 'इंग्लैंड', 'South Africa': 'दक्षिण अफ़्रीका', 'New Zealand': 'न्यूज़ीलैंड', 'West Indies': 'वेस्ट इंडीज़', Afghanistan: 'अफ़ग़ानिस्तान', 'Sri Lanka': 'श्रीलंका', Bangladesh: 'बांग्लादेश' };

/** Hindi money as a commentator says it: 225 → "सवा 2 करोड़", 250 → "ढाई करोड़", 275 → "पौने 3 करोड़", 150 → "डेढ़ करोड़", 75 → "75 लाख". */
export function hindiMoney(lakhs) {
  if (lakhs == null) return '';
  if (lakhs < 100) return `${lakhs} लाख`;
  const whole = Math.floor(lakhs / 100); const frac = lakhs % 100;
  if (frac === 0) return `${whole} करोड़`;
  if (frac === 25) return `सवा ${whole} करोड़`;
  if (frac === 50) return whole === 1 ? 'डेढ़ करोड़' : whole === 2 ? 'ढाई करोड़' : `साढ़े ${whole} करोड़`;
  if (frac === 75) return `पौने ${whole + 1} करोड़`;
  return `${whole} करोड़ ${frac} लाख`;
}

/** English money for speech: 225 → "2.25 crore", 75 → "75 lakh". */
export function englishMoney(lakhs) {
  if (lakhs == null) return '';
  if (lakhs < 100) return `${lakhs} lakh`;
  const cr = lakhs / 100;
  return `${Number.isInteger(cr) ? cr : cr.toFixed(2).replace(/0$/, '')} crore`;
}

const cr = (lakhs) => { const c = lakhs / 100; return `₹${Number.isInteger(c) ? c : c.toFixed(2).replace(/0$/, '')} Cr`; };
const pick = (arr, n) => arr[Math.abs(n) % arr.length];

export function createCommentator() {
  // Per-lot memory so lines can mention the rivalry ("Mumbai vs Chennai")
  let lot = { lastTeam: null, prevTeam: null, lines: 0 };
  let n = 0;

  function teamName(code, lang) { return (lang === 'hi' ? HI_TEAM : EN_TEAM)[code] || code; }

  function line(e, { lang = 'hi', myUserId = null } = {}) {
    n++;
    const hi = lang === 'hi';
    const M = hi ? hindiMoney : englishMoney;
    const T = (code) => teamName(code, lang);

    if (e.type === 'LOT') {
      lot = { lastTeam: null, prevTeam: null, lines: 0 };
      const role = (hi ? HI_ROLE : EN_ROLE)[e.role] || '';
      const country = hi ? (HI_COUNTRY[e.country] || e.country) : e.country;
      const runs = e.iplRuns || 0; const wkts = e.iplWickets || 0;
      let hook = '';
      if (hi) {
        if (e.round > 1) hook = `दोबारा नीलामी में… `;
        else if (e.category === 'MARQUEE') hook = pick(['और अब बड़ा नाम! ', 'मार्की सेट का एक और सितारा! ', 'ध्यान दीजिए, अब आ रहे हैं '], n);
        else if (e.isUncapped) hook = 'युवा अनकैप्ड खिलाड़ी… ';
        let stat = '';
        if (e.role !== 'BOWLER' && runs >= 1500) stat = ` आईपीएल में ${runs} रन बना चुके हैं।`;
        else if (wkts >= 60) stat = ` आईपीएल में ${wkts} विकेट उनके नाम।`;
        else if (!e.iplMatches) stat = ' अभी तक आईपीएल डेब्यू का इंतज़ार।';
        const text = `${hook}${e.name} — ${country} के ${role}। बेस प्राइस ${M(e.basePrice)}।${stat}`;
        return { kind: 'lot', level: e.category === 'MARQUEE' ? 2 : 1, text, speech: text };
      }
      if (e.round > 1) hook = 'Back under the hammer… ';
      else if (e.category === 'MARQUEE') hook = pick(['Here comes a big one! ', 'Marquee set — ', 'The room goes quiet for '], n);
      else if (e.isUncapped) hook = 'An uncapped youngster… ';
      let stat = '';
      if (e.role !== 'BOWLER' && runs >= 1500) stat = ` ${runs} IPL runs to his name.`;
      else if (wkts >= 60) stat = ` ${wkts} IPL wickets.`;
      else if (!e.iplMatches) stat = ' Still waiting for an IPL debut.';
      const text = `${hook}${e.name}, ${country} ${role}. Base price ${M(e.basePrice)}.${stat}`;
      return { kind: 'lot', level: e.category === 'MARQUEE' ? 2 : 1, text, speech: text };
    }

    if (e.type === 'BID') {
      lot.prevTeam = lot.lastTeam && lot.lastTeam !== e.teamCode ? lot.lastTeam : lot.prevTeam;
      lot.lastTeam = e.teamCode; lot.lines++;
      const mine = myUserId != null && e.userId === myUserId;
      const human = !!e.username && !mine;
      const jump = !!e.isJump && e.bidCount > 1;
      const fast = e.bidCount > 3; // rapid-fire: commentators drop "crore" and just call the number
      const shortHi = (l) => (fast && l >= 100 ? hindiMoney(l).replace(' करोड़', '') : hindiMoney(l));
      const shortEn = (l) => (fast && l >= 100 ? englishMoney(l).replace(' crore', '') : englishMoney(l));
      const multiple = e.basePrice ? e.amount / e.basePrice : 1;
      const level = e.amount >= 1500 || e.bidCount >= 14 ? 3 : e.bidCount >= 8 || multiple >= 4 ? 2 : e.bidCount >= 3 ? 1 : 0;
      const rival = lot.prevTeam ? T(lot.prevTeam) : null;
      let text; let speech;
      if (hi) {
        if (mine) { text = `आपकी बोली — ${M(e.amount)}!`; speech = pick([`आपकी बोली, ${M(e.amount)}!`, `आप अंदर हैं, ${M(e.amount)}!`], n); }
        else if (e.bidCount === 1) { text = `${T(e.teamCode)} ने पैडल उठाया — ${M(e.amount)}।`; speech = pick([`${T(e.teamCode)} से शुरुआत, ${M(e.amount)}।`, `पहली बोली ${T(e.teamCode)} की, ${M(e.amount)}।`], n); }
        else if (jump) { text = `सीधी छलांग! ${T(e.teamCode)} ने बोली ${M(e.amount)} पर पहुँचा दी!`; speech = `सीधी छलांग! ${T(e.teamCode)}, ${M(e.amount)}!`; }
        else if (e.amount >= 1500) { text = `${M(e.amount)}! ${T(e.teamCode)} पीछे हटने को तैयार नहीं!`; speech = pick([`${shortHi(e.amount)}! ${T(e.teamCode)}!`, `${T(e.teamCode)}, ${shortHi(e.amount)}!`], n); }
        else if (level >= 2 && rival && e.bidCount % 4 === 0) { text = `${T(e.teamCode)} और ${rival} में ज़बरदस्त जंग — ${M(e.amount)}!`; speech = `${T(e.teamCode)} और ${rival} की टक्कर… ${shortHi(e.amount)}!`; }
        else { text = `${T(e.teamCode)} — ${M(e.amount)}${human ? ` (${e.username})` : ''}`; speech = pick([`${shortHi(e.amount)}… ${T(e.teamCode)}`, `${T(e.teamCode)}, ${shortHi(e.amount)}`, `${shortHi(e.amount)}, ${T(e.teamCode)}!`], n); }
        if (human) speech = `${e.username}, ${shortHi(e.amount)}!`;
      } else {
        if (mine) { text = `Your bid — ${M(e.amount)}!`; speech = pick([`Your bid, ${M(e.amount)}!`, `You're in at ${M(e.amount)}!`], n); }
        else if (e.bidCount === 1) { text = `${T(e.teamCode)} open the bidding at ${M(e.amount)}.`; speech = `${T(e.teamCode)} open at ${M(e.amount)}.`; }
        else if (jump) { text = `A big jump! ${T(e.teamCode)} go straight to ${M(e.amount)}!`; speech = `Big jump! ${T(e.teamCode)}, ${M(e.amount)}!`; }
        else if (e.amount >= 1500) { text = `${M(e.amount)}! ${T(e.teamCode)} are not letting go!`; speech = `${shortEn(e.amount)}! ${T(e.teamCode)}!`; }
        else if (level >= 2 && rival && e.bidCount % 4 === 0) { text = `It's a battle between ${T(e.teamCode)} and ${rival} — ${M(e.amount)}!`; speech = `${T(e.teamCode)} and ${rival} slugging it out… ${shortEn(e.amount)}!`; }
        else { text = `${T(e.teamCode)} — ${M(e.amount)}${human ? ` (${e.username})` : ''}`; speech = pick([`${shortEn(e.amount)}, ${T(e.teamCode)}`, `${T(e.teamCode)}, ${shortEn(e.amount)}`], n); }
        if (human) speech = `${e.username}, ${shortEn(e.amount)}!`;
      }
      return { kind: 'bid', level, text, speech, amountText: cr(e.amount) };
    }

    if (e.type === 'GOING') {
      const t = hi ? (e.step === 1 ? 'एक बार…' : 'दो बार…') : (e.step === 1 ? 'Going once…' : 'Going twice…');
      return { kind: 'going', level: 2, text: t, speech: t };
    }

    if (e.type === 'SOLD') {
      const mine = myUserId != null && e.userId === myUserId;
      const multiple = e.basePrice ? e.price / e.basePrice : 1;
      if (hi) {
        let text;
        if (mine) text = `बिक गए! बधाई हो — ${e.playerName} अब आपकी टीम में, ${M(e.price)} में!`;
        else if (multiple >= 6) text = `बिक गए! ${e.playerName} ${T(e.teamCode)} के हुए — पूरे ${M(e.price)} में! बेस प्राइस से ${Math.round(multiple)} गुना!`;
        else if (multiple <= 1.01) text = `बिक गए! बेस प्राइस पर ही — ${e.playerName} ${T(e.teamCode)} के, ${M(e.price)} में। क्या सौदा है!`;
        else if (e.bidCount >= 10) text = `और… बिक गए! लंबी जंग के बाद ${e.playerName} ${T(e.teamCode)} के — ${M(e.price)}!`;
        else text = `बिक गए! ${e.playerName}, ${T(e.teamCode)} — ${M(e.price)} में।`;
        if (e.username && !mine) text += ` ${e.username} ने बाज़ी मारी!`;
        return { kind: 'sold', level: 3, text, speech: text };
      }
      let text;
      if (mine) text = `Sold! Congratulations — ${e.playerName} joins your team for ${M(e.price)}!`;
      else if (multiple >= 6) text = `SOLD! ${e.playerName} goes to ${T(e.teamCode)} for a massive ${M(e.price)} — ${Math.round(multiple)} times the base price!`;
      else if (multiple <= 1.01) text = `Sold at base price! ${e.playerName} to ${T(e.teamCode)} for ${M(e.price)}. What a steal!`;
      else if (e.bidCount >= 10) text = `And… SOLD! After a long battle, ${e.playerName} goes to ${T(e.teamCode)} for ${M(e.price)}!`;
      else text = `Sold! ${e.playerName} to ${T(e.teamCode)}, ${M(e.price)}.`;
      if (e.username && !mine) text += ` ${e.username} gets his man!`;
      return { kind: 'sold', level: 3, text, speech: text };
    }

    if (e.type === 'UNSOLD') {
      const text = hi ? pick([`${e.playerName}… अनसोल्ड! किसी ने बोली नहीं लगाई।`, `कोई ख़रीदार नहीं — ${e.playerName} अनसोल्ड।`], n) : pick([`${e.playerName}… unsold. No takers.`, `No bids for ${e.playerName} — unsold.`], n);
      return { kind: 'sold', level: 1, text, speech: text };
    }

    if (e.type === 'COMPLETED') {
      const text = hi ? 'और इसी के साथ नीलामी ख़त्म! सभी दस टीमें तैयार हैं।' : 'And that is the end of the auction! All ten squads are complete.';
      return { kind: 'sold', level: 2, text, speech: text };
    }
    return null;
  }

  return { line };
}

export const welcomeLine = (lang) => (lang === 'hi'
  ? 'नमस्कार और स्वागत है आईपीएल नीलामी में! बोली शुरू होते ही कमेंट्री आपके साथ।'
  : 'Welcome to the IPL auction! Live commentary starts with the first bid.');
