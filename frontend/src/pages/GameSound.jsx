export default function GameSound({audio}){
  return <button type="button" role="switch" aria-label="游戏音效" aria-checked={audio.enabled}
    title={audio.enabled?"关闭音效":"开启音效"} onClick={audio.toggle}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 9h4l5-4v14l-5-4H3z"/>
      <path d={audio.enabled?"M16 8q4 4 0 8M19 5q6 7 0 14":"M16 9l6 6m0-6-6 6"}/>
    </svg>
  </button>;
}
