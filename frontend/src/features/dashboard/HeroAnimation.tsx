/**
 * The calm header of the dashboard: a greeting on the left and a slow, clean animation on the right
 * (two counter-rotating rings and a soft wave). Pure SVG + CSS, and it stops moving for anyone who has
 * "reduce motion" switched on in their system.
 */
function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function HeroAnimation({ name, fy }: { name: string; fy: string }) {
  const first = name.trim().split(/\s+/)[0] ?? '';
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-navy-800 to-navy-600 text-white">
      <style>{`
        @keyframes hero-spin { to { transform: rotate(360deg); } }
        @keyframes hero-spin-rev { to { transform: rotate(-360deg); } }
        @keyframes hero-wave { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        @keyframes hero-pulse { 0%,100% { opacity: .55; transform: scale(1); } 50% { opacity: 1; transform: scale(1.18); } }
        .hero-ring-a { transform-origin: 100px 100px; animation: hero-spin 24s linear infinite; }
        .hero-ring-b { transform-origin: 100px 100px; animation: hero-spin-rev 36s linear infinite; }
        .hero-wave   { animation: hero-wave 14s linear infinite; }
        .hero-dot    { transform-origin: 100px 100px; animation: hero-pulse 3.2s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .hero-ring-a, .hero-ring-b, .hero-wave, .hero-dot { animation: none; } }
      `}</style>

      <svg className="absolute inset-x-0 bottom-0 h-16 w-[200%] opacity-25 hero-wave" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 30 Q 75 0 150 30 T 300 30 T 450 30 T 600 30 T 750 30 T 900 30 T 1050 30 T 1200 30 V60 H0 Z" fill="#5e8aae" />
      </svg>

      <div className="relative flex items-center justify-between gap-6 p-6 sm:p-7">
        <div className="min-w-0">
          <p className="text-sm font-medium text-navy-200">{today}</p>
          <h2 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight truncate">{greeting()}{first ? `, ${first}` : ''}</h2>
          <p className="mt-1.5 text-sm text-navy-200">Business overview · Financial year {fy}</p>
        </div>
        <svg viewBox="0 0 200 200" className="h-24 w-24 sm:h-28 sm:w-28 shrink-0" aria-hidden="true">
          <g className="hero-ring-a"><circle cx="100" cy="100" r="86" fill="none" stroke="#5eead4" strokeOpacity=".7" strokeWidth="2.5" strokeDasharray="14 22" strokeLinecap="round" /></g>
          <g className="hero-ring-b"><circle cx="100" cy="100" r="62" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2" strokeDasharray="4 12" strokeLinecap="round" /></g>
          <circle className="hero-dot" cx="100" cy="100" r="26" fill="#14b8a6" fillOpacity=".35" />
          <circle cx="100" cy="100" r="12" fill="#5eead4" />
        </svg>
      </div>
    </div>
  );
}
