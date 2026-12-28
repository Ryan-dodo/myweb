function Peaks({color,y,shift}){
  return <g transform={`translate(${shift} ${y})`} fill={color}>
    <path d="M-140 205L-37 94 25 40 49 62 80 59 136 32 160 52 202 78 217 73 243 92 283 107 330 83 366 57 389 69 411 55 436 63 495 4 521 27 562 70 586 64 632 91 673 42 800 210 800 330H-140Z"/>
  </g>
}
export function Landscape(){
  return <svg className="sp-land" viewBox="0 0 640 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="night" x2="0" y2="1"><stop stopColor="#0e203c"/><stop offset=".62" stopColor="#407b86"/><stop offset="1" stopColor="#112233"/></linearGradient>
      <radialGradient id="mist"><stop stopColor="#ffe196" stopOpacity=".54"/><stop offset="1" stopColor="#ffcf94" stopOpacity="0"/></radialGradient>
      <g id="fir" fill="#081a29"><path d="M0 0L-9 20 -4 18 -15 36 -8 33 -20 52 -6 48 -23 68 -3 63 -2 80H2L3 63 21 68 7 48 20 52 7 33 15 36 4 18 9 20Z"/></g>
    </defs>
    <path fill="url(#night)" d="M0 0H640V260H0Z"/>
    {Array.from({length:58},(_,i)=><circle key={i} cx={(i*213.73)%640} cy={(i*i*17)%115} r={i%3*.42+.3} fill="#fcf3da" opacity=".72"/>)}
    <circle cx="319" cy="86" r="137" fill="url(#mist)"/>
    <circle cx="319" cy="86" r="54" fill="#ffe4ac"/>
    <Peaks y={23} shift={-50} color="#406579"/>
    <Peaks y={54} shift={20} color="#295065"/>
    <g fill="#172f42" transform="translate(320 32)">
      <path d="M-3 30L0 0 3 30 M-19 133L-9 37H9L19 133"/>
      {[0,1,2,3,4].map(i=><g key={i} transform={`translate(0 ${i*20+22}) scale(${1+i*.24} 1)`}>
        <path d="M0 -5 Q-10 10 -24 7 Q-22 11 -12 12V22H12V12Q22 11 24 7Q10 10 0 -5"/>
        <path stroke="#ffb973" strokeWidth="1.7" d="M-7 13v5m7 -5v5m7 -5v5"/>
      </g>)}
    </g>
    <path d="M0 85Q120 89 244 132T640 86V260H0Z" fill="#142f40"/>
    <path d="M0 150 Q140 104 340 151L164 143 279 161H0M640 138L376 170 498 164 452 183H640" fill="#8fcac8" opacity=".25"/>
    {Array.from({length:34},(_,i)=><use key={i} href="#fir" transform={`translate(${i%2?640-i*6:i*6} ${48+(i*37)%58+i*2.3}) scale(${1.9-i*.036})`}/>)}
    <path fill="#10212c" stroke="#59848a" d="M62 209H578L740 270H-100Z"/>
    {[217,231,252].map(y=><path key={y} d={`M0 ${y}H640`} stroke="#213d48"/>)}
    {[-4,-3,-2,-1,0,1,2,3,4].map(i=><path key={i} d={`M${320+i*67} 209L${320+i*115} 260`} stroke="#28444f"/>)}
    <ellipse cx="320" cy="224" rx="86" ry="15" fill="none" stroke="#af9361" strokeWidth="2" opacity=".6"/>
    <ellipse cx="320" cy="224" rx="69" ry="11" fill="none" stroke="#af9361" opacity=".6"/>
  </svg>
}

export function Fighter({type=-1}){
  const gold="#f4c572", dark="#101527",main=["#a03936","#30738b","#634a77","#963855"][type]
  return <svg viewBox="0 0 160 150" aria-hidden="true">
    <ellipse cx="80" cy="139" rx="49" ry="7" fill="#060b18" opacity=".68"/>
    {type<0?<g strokeLinejoin="round">
      <path fill="#bc4144" d="M79 59Q45 31 3 64Q20 61 29 69L8 78Q53 74 79 59M63 66Q23 81 21 125Q32 104 76 89Z"/>
      <path fill={dark} d="M62 91L40 132 29 140H57L75 114 106 141H132L110 128 93 89"/>
      <path fill="#387588" stroke="#9ce8db" strokeWidth="2" d="M74 44Q43 49 46 90L27 120 70 110 90 90 106 110 92 52Z"/>
      <path fill={dark} d="M72 54L58 118 99 100 89 60Z"/>
      <path fill="#172339" stroke="#74b6ba" strokeWidth="2" d="M62 32L95 28 93 54 75 65 60 51Z"/>
      <path stroke="#fff5c5" strokeWidth="3" d="M80 43l10 -3"/>
      <path fill="#23344a" stroke={gold} strokeWidth="2" d="M22 38L72 9 126 35Q79 43 22 38Z"/>
      <path fill="#407484" d="M32 34L72 12 60 32Z"/>
      <path fill="#e9604e" d="M53 48L95 54 83 69 52 57Z"/>
      <path fill="#2e5066" stroke={gold} d="M52 62L86 81 78 99 40 79Z"/>
      <path fill="#c3fff6" stroke="#89ebe4" d="M91 84L154 38 143 57 98 92Z"/>
      <path stroke={gold} strokeWidth="5" d="M87 76l16 25M78 103l17 -15"/>
    </g>:<g fill={main} stroke={dark} strokeWidth="3" strokeLinejoin="round">
      {type===3&&<g stroke={gold} fill="none"><circle cx="80" cy="65" r="57"/><circle cx="80" cy="65" r="50" strokeDasharray="3 7"/></g>}
      {type===1?<path d="M75 123Q109 106 81 144Q142 122 121 79L103 41H53Q16 76 40 114Q33 89 52 99Z" fill="#82e5e8"/>:
      <path d="M49 75L26 137H62L79 115 85 140H130L116 80Z"/>}
      <path d="M34 53L70 46 116 47 144 97 116 114 105 94 70 118 39 90 19 107 6 75Z"/>
      <path d="M20 45L35 78 62 64 58 48ZM108 40L145 49 153 78 112 65Z" stroke={gold}/>
      {type!==1&&<path fill={gold} d="M56 53Q16 43 27 4Q39 33 69 29L84 35Q113 35 128 5Q138 36 96 52Z"/>}
      <path fill={type===2?"#aba0ba":"#eed6ad"} d="M40 37L73 21 110 40 100 78 69 96 44 73Z"/>
      <path fill={dark} d="M40 48L71 62 105 46 94 73 67 83 48 70Z"/>
      <path stroke={type===1?"#66ffff":"#ff6641"} strokeWidth="5" d="M49 59l14 7m12 0 17 -8"/>
      <path d="M64 30L73 15 81 30 72 52Z" fill={main}/>
      <path fill={gold} d="M52 75l10 2 -4 15ZM82 77l10 -4 -6 19Z"/>
      {type===3&&<path fill={gold} d="M36 30L44 2 63 24 76 0 93 23 111 4 109 35 72 29Z"/>}
    </g>}
  </svg>
}
