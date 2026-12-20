// Decorative artwork stays independent of restaurant and checkout data.
export function FoodBowl() {
  return (
    <svg aria-hidden="true" viewBox="0 0 320 218" className="pointer-events-none absolute -right-1 top-3 w-[32%] max-w-[174px] sm:right-6 sm:max-w-[214px] lg:right-12 lg:top-0 lg:max-w-[252px]" fill="none">
      <defs>
        <linearGradient id="ceramic" x2="1" y2=".45">
          <stop stopColor="#67e8bb"/><stop offset=".38" stopColor="#10b981"/>
          <stop offset=".88" stopColor="#047857"/><stop offset="1" stopColor="#064e3b"/>
        </linearGradient>
        <linearGradient id="broth" x2=".45" y2="1">
          <stop stopColor="#db6323"/><stop offset="1" stopColor="#ffbd49"/>
        </linearGradient>
      </defs>
      <circle cx="161" cy="114" r="92" fill="#c4f5e1"/>
      <circle cx="161" cy="114" r="101" stroke="#91dbbd" strokeDasharray="4 8"/>
      <ellipse cx="161" cy="196" rx="79" ry="9" fill="#047857" opacity=".13"/>
      <g strokeWidth="5" strokeLinecap="round">
        <g className="bowl-steam" stroke="#46b78c">
          <path d="M124 63c13-16-15-18-1-35m27 28c12-17-16-20-1-40m26 40c13-16-14-17 0-32"/>
        </g>
        <path d="m173 106 99-85m-67 90 84-70" stroke="#17243b" strokeWidth="8"/>
        <path d="m258 33 5-4m12 24 4-4" stroke="#ffbd49" strokeWidth="8"/>
      </g>
      <rect x="118" y="172" width="86" height="23" rx="9" fill="#075c47"/>
      <path d="M54 105Q69 187 160 187T266 105Z" fill="url(#ceramic)"/>
      <ellipse cx="160" cy="104" rx="107" ry="37" fill="url(#broth)" stroke="white" strokeWidth="7"/>
      <g stroke="#ffe792" strokeWidth="5" strokeLinecap="round">
        <path d="M122 111c22-23 57 20 84-13m-96 19c27-23 62 26 110-15m-79-2c15-17 36 14 52-9"/>
        <path d="M140 126q56 12 94-23m-89-14q12-9 28 1"/>
      </g>
      <g transform="rotate(-26 106 94)">
        <ellipse cx="106" cy="94" rx="35" ry="25" fill="#fffdf4"/>
        <ellipse cx="103" cy="94" rx="18" ry="15" fill="#ffb321"/>
        <path d="M92 94q1-8 10-9" stroke="#ffe47d" strokeLinecap="round" strokeWidth="4"/>
      </g>
      <path d="M210 105q-29-10-23-40 32 6 23 40" fill="#056448"/>
      <path d="M210 105q-3-36 32-42 2 38-32 42" fill="#128750"/>
      <path d="M210 105q19-28 43-11-16 23-43 11" fill="#6ac640"/>
      <path d="m148 110 11 3m-36 9 7-3m51 6 9-4m-28-37 7-4" stroke="#08765b" strokeWidth="6"/>
      <path d="M81 143q76 38 158 0" stroke="white" strokeOpacity=".72" strokeWidth="3" strokeDasharray="4 7"/>
      <path d="M46 37q1 14 15 15-14 1-15 15-1-14-15-15 14-1 15-15m231 97q1 12 12 13-11 1-12 13-1-12-12-13 11-1 12-13" fill="#f3a51d"/>
    </svg>
  );
}
