// Monogram badge rendered in team colours. Official logos are trademarked and not bundled;
// if an admin sets a licensed logoUrl it is shown instead.
export default function TeamBadge({ team, size = 40, className = '' }) {
  if (!team) return null;
  const s = { width: size, height: size };
  if (team.logoUrl) return <img src={team.logoUrl} alt={team.shortName} style={s} className={`rounded-xl object-contain ${className}`} />;
  return (
    <div style={{ ...s, background: `linear-gradient(135deg, ${team.primaryColor}, ${team.secondaryColor})`, fontSize: size * (team.shortName.length > 3 ? 0.26 : 0.32) }}
      className={`flex shrink-0 items-center justify-center rounded-xl font-display font-bold tracking-wide text-white ring-1 ring-white/15 ${className}`} title={team.name}>
      <span style={{ textShadow: '0 1px 2px rgba(0,0,0,0.5)' }}>{team.shortName}</span>
    </div>
  );
}
