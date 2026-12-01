// The ten IPL franchises. Logos are NOT bundled (trademarked); the UI renders a monogram badge in team colours.
// Admins can set `logoUrl` to an image they are licensed to use.
// AI personalities are GAME personalities only — they are not claims about real franchise management.
export const TEAMS = [
  {
    code: 'RCB', name: 'Royal Challengers Bengaluru', shortName: 'RCB', primaryColor: '#D4202A', secondaryColor: '#1A1A1A',
    homeGround: 'M. Chinnaswamy Stadium, Bengaluru',
    description: 'Bengaluru franchise known for star batting line-ups and one of the most passionate fan bases in the league.',
    personality: { label: 'Star Hunter', summary: 'Chases headline batters and pays a premium for proven match-winners.', aggression: 1.05, star: 1.15, experience: 1.0, youth: 0.95, allRounder: 1.0, powerHitting: 1.05, pace: 1.05, spin: 0.95, batting: 1.1, bowling: 0.98, value: 0.95, discipline: 0.95 },
  },
  {
    code: 'MI', name: 'Mumbai Indians', shortName: 'MI', primaryColor: '#004BA0', secondaryColor: '#D1AB3E',
    homeGround: 'Wankhede Stadium, Mumbai',
    description: 'Mumbai franchise associated with strong scouting and a winning tradition built on balanced match-winners.',
    personality: { label: 'Match-Winner Builder', summary: 'Targets elite match-winners and strong pace-plus-batting combinations.', aggression: 1.05, star: 1.12, experience: 1.0, youth: 1.05, allRounder: 1.05, powerHitting: 1.05, pace: 1.12, spin: 0.95, batting: 1.05, bowling: 1.08, value: 1.0, discipline: 1.05 },
  },
  {
    code: 'CSK', name: 'Chennai Super Kings', shortName: 'CSK', primaryColor: '#F9CD05', secondaryColor: '#0081E9',
    homeGround: 'M. A. Chidambaram Stadium, Chennai',
    description: 'Chennai franchise known for continuity, calm leadership and trusting experienced performers.',
    personality: { label: 'Experience First', summary: 'Values reliable, experienced performers and balanced squad construction.', aggression: 0.95, star: 1.0, experience: 1.18, youth: 0.85, allRounder: 1.08, powerHitting: 0.95, pace: 1.0, spin: 1.1, batting: 1.0, bowling: 1.0, value: 1.05, discipline: 1.1 },
  },
  {
    code: 'KKR', name: 'Kolkata Knight Riders', shortName: 'KKR', primaryColor: '#3A225D', secondaryColor: '#B3A123',
    homeGround: 'Eden Gardens, Kolkata',
    description: 'Kolkata franchise with a reputation for mystery spin and explosive all-round cricketers.',
    personality: { label: 'All-Rounder Aggressor', summary: 'Loves all-rounders and is willing to enter aggressive bidding wars.', aggression: 1.15, star: 1.05, experience: 1.0, youth: 1.0, allRounder: 1.22, powerHitting: 1.08, pace: 0.98, spin: 1.1, batting: 0.98, bowling: 1.0, value: 0.95, discipline: 0.9 },
  },
  {
    code: 'RR', name: 'Rajasthan Royals', shortName: 'RR', primaryColor: '#EA1A85', secondaryColor: '#254AA5',
    homeGround: 'Sawai Mansingh Stadium, Jaipur',
    description: 'Jaipur franchise known for analytics-led recruitment and backing young talent.',
    personality: { label: 'Youth Scout', summary: 'Backs young and uncapped talent and plans for long-term squad balance.', aggression: 0.95, star: 0.95, experience: 0.9, youth: 1.25, allRounder: 1.0, powerHitting: 1.0, pace: 1.0, spin: 1.05, batting: 1.0, bowling: 1.0, value: 1.12, discipline: 1.08 },
  },
  {
    code: 'SRH', name: 'Sunrisers Hyderabad', shortName: 'SRH', primaryColor: '#F26522', secondaryColor: '#000000',
    homeGround: 'Rajiv Gandhi International Stadium, Hyderabad',
    description: 'Hyderabad franchise built around fearless power-hitting and attacking bowling.',
    personality: { label: 'Power Play', summary: 'Pays for power hitters and wicket-taking attacking bowlers.', aggression: 1.1, star: 1.05, experience: 0.95, youth: 1.0, allRounder: 1.0, powerHitting: 1.25, pace: 1.1, spin: 0.95, batting: 1.08, bowling: 1.02, value: 0.95, discipline: 0.95 },
  },
  {
    code: 'DC', name: 'Delhi Capitals', shortName: 'DC', primaryColor: '#17449B', secondaryColor: '#EF1B23',
    homeGround: 'Arun Jaitley Stadium, Delhi',
    description: 'Delhi franchise focused on batting depth and a wide range of bowling options.',
    personality: { label: 'Depth Planner', summary: 'Builds batting depth while collecting multiple bowling options.', aggression: 1.0, star: 1.0, experience: 1.0, youth: 1.05, allRounder: 1.05, powerHitting: 1.0, pace: 1.03, spin: 1.03, batting: 1.06, bowling: 1.06, value: 1.02, discipline: 1.02 },
  },
  {
    code: 'PBKS', name: 'Punjab Kings', shortName: 'PBKS', primaryColor: '#DD1F2D', secondaryColor: '#A7A9AC',
    homeGround: 'Maharaja Yadavindra Singh International Cricket Stadium, Mullanpur',
    description: 'Punjab franchise known for bold auction moves and big-hitting line-ups.',
    personality: { label: 'Opportunist', summary: 'Pounces when a player is going cheap and can bid aggressively for value.', aggression: 1.08, star: 1.0, experience: 0.98, youth: 1.02, allRounder: 1.05, powerHitting: 1.1, pace: 1.0, spin: 1.0, batting: 1.02, bowling: 1.0, value: 1.25, discipline: 0.92 },
  },
  {
    code: 'GT', name: 'Gujarat Titans', shortName: 'GT', primaryColor: '#1B2133', secondaryColor: '#DBBE6E',
    homeGround: 'Narendra Modi Stadium, Ahmedabad',
    description: 'Ahmedabad franchise known for disciplined planning and calculated spending.',
    personality: { label: 'Calculated Spender', summary: 'Prefers calculated spending, low variance and a balanced squad.', aggression: 0.92, star: 0.98, experience: 1.05, youth: 1.0, allRounder: 1.05, powerHitting: 0.98, pace: 1.05, spin: 1.05, batting: 1.0, bowling: 1.05, value: 1.1, discipline: 1.2 },
  },
  {
    code: 'LSG', name: 'Lucknow Super Giants', shortName: 'LSG', primaryColor: '#00A3E0', secondaryColor: '#F26722',
    homeGround: 'BRSABV Ekana Cricket Stadium, Lucknow',
    description: 'Lucknow franchise focused on flexible squad combinations and role balance.',
    personality: { label: 'Role Balancer', summary: 'Keeps every role covered and values players who offer flexibility.', aggression: 1.0, star: 1.0, experience: 1.0, youth: 1.02, allRounder: 1.12, powerHitting: 1.02, pace: 1.05, spin: 1.0, batting: 1.0, bowling: 1.02, value: 1.02, discipline: 1.05 },
  },
];
