import BackButton from "../components/BackButton";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { SettingOutlined, SmileOutlined, SendOutlined, TeamOutlined } from "@ant-design/icons";
import api from "@/api/axios";
import "./OurPage.css";

const emojis = ["😀","😂","🤣","😍","🥰","😘","👍","👎","🎉","🔥","❤️","💯","🏀","⚽","🎮","💻"];
const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" });

async function readAvatar(file){
  if(!/^image\/(jpeg|png|webp)$/i.test(file.type))throw Error("请选择 JPG、PNG 或 WebP 图片");
  if(file.size>12*1024*1024)throw Error("请选择 12 MB 以内的图片");
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    await new Promise((resolve,reject)=>{
      image.onload=resolve;
      image.onerror=()=>reject(Error("无法读取这张图片，请重新选择"));
      image.src=url;
    });
    return image;
  }finally{URL.revokeObjectURL(url)}
}

function AvatarCrop({image,busy,error,cancel,confirm}){
  const preview=useRef(null), output=useRef(null), drag=useRef(null);
  const w=image.naturalWidth,h=image.naturalHeight;
  const center={x:w/2,y:h/2,zoom:1};
  const [crop,setCrop]=useState(center);
  const side=Math.min(w,h)/crop.zoom;
  const left=crop.x-side/2,top=crop.y-side/2;

  function place(x,y,zoom){
    const half=Math.min(w,h)/(2*zoom);
    setCrop({x:Math.max(half,Math.min(w-half,x)),y:Math.max(half,Math.min(h-half,y)),zoom});
  }
  useLayoutEffect(()=>{
    // Render exactly the same source rectangle at both sizes.
    for(const canvas of [preview.current,output.current]){
      const ctx=canvas.getContext("2d");
      ctx.fillStyle="#203047";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.imageSmoothingQuality="high";
      ctx.drawImage(image,left,top,side,side,0,0,canvas.width,canvas.height);
    }
  },[image,left,top,side]);
  function move(e){
    const start=drag.current;
    if(!start||e.pointerId!==start.id||busy)return;
    const scale=side/e.currentTarget.getBoundingClientRect().width;
    place(start.x-(e.clientX-start.mx)*scale,start.y-(e.clientY-start.my)*scale,crop.zoom);
  }
  function submit(){
    const canvas=output.current;
    const pixels=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
    confirm(pixels.filter((_,i)=>i%4!==3));
  }
  return <section className="avatar-crop">
    <h2 id="room-title">裁剪头像</h2>
    <p>拖动图片调整位置，圆框内是聊天头像。</p>
    <div className="crop-stage">
      <canvas ref={preview} width="480" height="480" tabIndex={0} aria-label="拖动图片或使用方向键调整位置"
        onPointerDown={e=>{
          if(busy||e.button!==0||!e.isPrimary)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current={id:e.pointerId,mx:e.clientX,my:e.clientY,x:crop.x,y:crop.y};
        }}
        onPointerMove={move} onLostPointerCapture={()=>{drag.current=null}}
        onKeyDown={e=>{
          const delta={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
          if(!delta||busy)return;
          e.preventDefault();
          place(crop.x+delta[0]*side/50,crop.y+delta[1]*side/50,crop.zoom);
        }}/>
    </div>
    <div className="crop-tools">
      <canvas width="96" height="96" ref={output} aria-label="头像预览"/>
      <label>缩放 · {Math.round(crop.zoom*100)}%
        <input type="range" min="1" max="4" step=".01" value={crop.zoom} disabled={busy}
          onChange={e=>place(crop.x,crop.y,Number(e.target.value))}/>
      </label>
      <button disabled={busy} onClick={()=>setCrop(center)}>重置</button>
    </div>
    {error&&<p role="alert">{error}</p>}
    <footer><button disabled={busy} onClick={cancel}>取消</button>
      <button className="room-primary" disabled={busy} onClick={submit}>{busy?"保存中…":"确认使用"}</button></footer>
  </section>;
}

function avatarContent(icon,fallback){
  return icon?.startsWith("/api/chat/avatar/")?<img src={icon} alt="" />:icon||fallback;
}

function RoomSettings({ room, close, renamed }) {
  const dialog = useRef(null);
  const picker=useRef(null);
  const [image,setImage]=useState(null);
  function cancelCrop(){setImage(null);setError("")}
  async function selectFile(file){
    setBusy(true);
    setError("");
    try{setImage(await readAvatar(file))}
    catch(err){setError(err.message)}
    finally{setBusy(false)}
  }
  const [name, setName] = useState(room.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current.showModal(); }, []);
  async function changeAvatar(icon,pixels){
    if(busy)return;
    setBusy(true);
    setError("");
    try{
      const result=pixels?await api.post("/api/chat/avatar/photo",pixels,
        {headers:{"Content-Type":"application/octet-stream"},timeout:12000}):
        await api.post("/api/chat/avatar",{icon});
      renamed(room.name,result.icon);
      close();
    }catch(err){
      setError(err.response?.data?.detail||(err.isAxiosError?"头像保存失败，请稍后重试":err.message));
      setBusy(false);
    }
  }
  async function save(event) {
    event.preventDefault();
    if (!room.canRename || busy || !name.trim()) return;
    setBusy(true);
    try {
      const result = await api.post("/api/chat/settings", { name: name.trim() });
      renamed(result.name);
      close();
    } catch (err) {
      setError(err.response?.data?.detail || "保存失败，请稍后重试");
      setBusy(false);
    }
  }
  return <dialog ref={dialog} aria-labelledby="room-title" onCancel={e=>{
    if(image||busy)e.preventDefault();
    if(!busy){if(image)cancelCrop();else close()}
  }}>
    {image?<AvatarCrop image={image} busy={busy} error={error} cancel={cancelCrop}
      confirm={pixels=>changeAvatar(null,pixels)}/> :
    <form onSubmit={save}>
      <h2 id="room-title">群设置</h2>
      {room.viewer&&room.avatars&&<fieldset className="avatar-picker"><legend>我的头像 · 点击更换</legend>
        {["",...room.avatars].map(icon=><button type="button" key={icon} disabled={busy}
          aria-pressed={icon===room.avatar} onClick={()=>changeAvatar(icon)}>{icon||"默认"}</button>)}
        <input hidden type="file" aria-label="选择头像图片" ref={picker} accept="image/jpeg,image/png,image/webp"
          onChange={e=>{const file=e.target.files[0];e.target.value="";if(file)selectFile(file)}}/>
        <button type="button" className="avatar-upload" disabled={busy} onClick={()=>picker.current.click()}>
          <span className="room-avatar">{avatarContent(room.avatar,"＋")}</span>
          {busy?"正在保存…":"上传图片作为头像"}
        </button>
        <small>公开显示 · 可拖动裁剪 · 更换后删除旧图</small>
      </fieldset>}
      <label>群名称
        <input value={name} readOnly={!room.canRename} onChange={e => setName(e.target.value)} />
      </label>
      <p>{room.canRename ? "最多 30 个字符，修改后所有人可见。" : "只有管理员可以修改群名。"}</p>
      <p>公开群聊 · 访客可查看历史消息，登录后可发言。</p>
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="button" onClick={close}>{room.canRename ? "取消" : "关闭"}</button>
        {room.canRename && <button className="room-primary" disabled={busy || !name.trim() || Array.from(name.trim()).length > 30}>保存</button>}
      </div>
    </form>}
  </dialog>;
}

export default function OurPage() {
  const [room, setRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [more, setMore] = useState(false);
  const [settings, setSettings] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(false);
  const list = useRef(null);
  const page = useRef(null);
  const pinned = useRef(true);
  const anchor = useRef(null);
  const latest = useRef(0);
  const version = useRef(0);
  const historyLoaded = useRef(false);

  const refresh = useCallback(async (before) => {
    const token = ++version.current;
    try {
      const result = await api.get("/api/chat/messages", { params: { before } });
      if (token !== version.current) return;
      const rows = result.data;
      setOffline(false);
      setRoom({ latest:result.latest,avatars:result.avatars,avatar:result.avatar,name: result.name, viewer: result.viewer, canRename: result.canRename });
      if (before) {
        historyLoaded.current = true;
        const node = list.current;
        anchor.current = node.scrollHeight - node.scrollTop;
        setMore(result.more);
        setMessages(old => [...rows, ...old.filter(m => m.id >= before)]);
      } else {
        if (!historyLoaded.current) setMore(result.more);
        const last = rows.at(-1)?.id ?? 0;
        if (!pinned.current && last > latest.current) setUnread(true);
        latest.current = last;
        const icons=new Map(rows.map(m=>[m.sender_id,m.avatar]));
        setMessages(old => result.more ? [...old.filter(m => m.id < rows[0].id)
          .map(m=>icons.has(m.sender_id)?{...m,avatar:icons.get(m.sender_id)}:m), ...rows] : rows);
      }
    } catch {
      if (token === version.current) setOffline(true);
    }
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer;
    async function poll() {
      if (!document.hidden && !anchor.current) await refresh();
      if (!stopped) timer = setTimeout(poll, 4000);
    }
    poll();
    return () => { stopped = true; version.current++; clearTimeout(timer); };
  }, [refresh]);

  useEffect(()=>{
    if(room?.latest&&pinned.current&&!document.hidden)
      localStorage.setItem("room-read-"+(room.viewer||0),room.latest);
  },[room]);

  // Only scroll the message list. The document and composer stay in place.
  useLayoutEffect(() => {
    const node = list.current;
    if (anchor.current !== null) {
      node.scrollTop = node.scrollHeight - anchor.current;
      anchor.current = null;
    } else if (pinned.current) node.scrollTop = node.scrollHeight;
  }, [messages, emoji, error, offline]);

  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const root = page.current;
    function fit() {
      root.style.height = (viewport?.height ?? window.innerHeight) + "px";
      root.style.top = (viewport?.offsetTop ?? 0) + "px";
      if (pinned.current) list.current.scrollTop = list.current.scrollHeight;
    }
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);

  function bottom() {
    pinned.current = true;
    list.current.scrollTop = list.current.scrollHeight;
    setUnread(false);
  }

  async function send() {
    if (sending || !text.trim()) return;
    setSending(true);
    setError("");
    try {
      const result = await api.post("/api/chat/messages", { content: text.trim() });
      if (!result.success) return setError(result.message);
      version.current++;
      setText("");
      setEmoji(false);
      bottom();
      setMessages(old => old.some(m => m.id === result.data.id) ? old : [...old, result.data]);
      await refresh();
    } catch (err) {
      setError(err.response?.data?.detail || "发送失败，请重试");
      if (err.response?.status === 401) refresh();
    } finally {
      setSending(false);
    }
  }

  function markRead(){
    if(room?.latest&&!document.hidden)localStorage.setItem("room-read-"+(room.viewer||0),room.latest);
  }
  function avatar(id, name, icon) {
    return <span className="room-avatar" aria-hidden="true" style={{ "--hue": (id * 83 + 120) % 360 }}>
      {avatarContent(icon,Array.from(name || "友")[0])}
    </span>;
  }

  return <main className="public-room" ref={page}>
    <div className="room-lights" aria-hidden="true"><i/><i/><i/></div>
    <section className="room-card">
      <header>
        <BackButton />
        <div className="room-heading">
          <h1>{room?.name || "群聊"}</h1>
          <small><TeamOutlined /> 公开群聊</small>
        </div>
        <button aria-label="群设置" title="群设置" disabled={!room} onClick={() => setSettings(true)}><SettingOutlined /></button>
      </header>
      {offline && <div role="status">连接异常，正在重试…</div>}
      <div className="room-feed" ref={list} role="log" aria-label="群聊消息" aria-live="off"
        onScroll={e => {
          const node = e.currentTarget;
          pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 36;
          if (pinned.current) {setUnread(false);markRead()}
        }}>
        {more && <button className="room-history" onClick={() => refresh(messages[0]?.id)}>查看更早消息</button>}
        {!messages.length && <p>{room ? "还没有消息，来打个招呼吧" : "正在加载聊天记录…"}</p>}
        {messages.map(m => {
          const mine = room?.viewer === m.sender_id;
          const date = new Date(m.created_at + "Z");
          return <article key={m.id} className={mine ? "mine" : ""}>
            {avatar(m.sender_id, m.sender_name,m.sender_id===room?.viewer?room.avatar:m.avatar)}
            <div>
              <small>{mine ? "我" : m.sender_name}</small>
              <div className="room-bubble">{m.content}</div>
              <time title={date.toLocaleString()}>{clock.format(date)}</time>
            </div>
          </article>;
        })}
      </div>
      <footer>
        {unread && <button className="room-new" onClick={bottom}>↓ 有新消息</button>}
        {error && <p role="alert">{error}</p>}
        {room?.viewer ? <>
          {emoji && <div className="room-emojis">{emojis.map(icon =>
            <button key={icon} disabled={sending} onClick={() => setText(v => v + icon)}>{icon}</button>)}</div>}
          <div className="room-compose">
            <button aria-label="表情" aria-expanded={emoji} onClick={() => setEmoji(!emoji)}><SmileOutlined /></button>
            <textarea aria-label="消息" placeholder="输入消息…" rows={1} value={text} readOnly={sending}
              onChange={e => setText(e.target.value)} onKeyDown={e => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }} />
            <button className="room-primary" disabled={sending || !text.trim()} onClick={send}><SendOutlined /> 发送</button>
          </div>
        </> : room && <Link to="/?next=ourpage">登录后参与聊天 →</Link>}
      </footer>
    </section>
    {settings && <RoomSettings room={room} close={() => setSettings(false)}
      renamed={(name,avatar=room.avatar) => { version.current++; setRoom(old => ({ ...old, name,avatar })); }} />}
  </main>;
}
