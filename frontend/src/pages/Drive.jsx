import {useState,useEffect,useRef,useCallback} from "react";
import BackButton from "../components/BackButton";
import "./drive.css";

const url="/api/drive";
function size(n){
  if(n<1024)return n+" B";
  const i=Math.floor(Math.log2(n)/10);
  return (n/1024**i).toFixed(2)+" "+["B","KiB","MiB","GiB"][i];
}
async function call(path="",options={}){
  const res=await fetch(url+path,{cache:"no-store",...options});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw Error(typeof data?.detail==="string"?data.detail:"操作失败，请刷新重试");
  return data;
}
const create=info=>call("",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(info)});

export default function Drive(){
  const [disk,setDisk]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,tell]=useState("");
  const picker=useRef(null);
  const parent=disk?.folders[disk.folders.length-1]?.id||"";
  const load=useCallback(async id=>{
    setBusy(true);
    try{setDisk(await call("?parent="+id))}
    catch(e){setDisk(null);tell(e.message)}
    finally{setBusy(false)}
  },[]);
  useEffect(()=>{const init=setTimeout(()=>load(""),0);return ()=>clearTimeout(init)},[load]);
  function open(id){tell("");load(id)}
  async function run(task){
    setBusy(true);
    try{tell(await task())}
    catch(e){tell(e.message)}
    finally{await load(parent)}
  }
  function folder(){
    const name=prompt("新文件夹名称");
    if(name?.trim())run(async()=>{await create({parent,name,folder:true});return "已创建文件夹"});
  }
  function upload(e){
    const files=Array.from(e.target.files);
    e.target.value="";
    if(!files.length)return;
    run(async()=>{
      if(files.reduce((sum,f)=>sum+f.size,0)>disk.capacity-disk.used)throw Error("共享空间不足");
      for(const file of files){
        tell("正在上传 "+file.name);
        const {id}=await create({parent,name:file.name,size:file.size});
        for(let offset=0;offset<file.size;offset+=disk.chunk){
          const end=Math.min(file.size,offset+disk.chunk);
          await call("/"+id+"?offset="+offset,{method:"POST",body:file.slice(offset,end,"application/octet-stream")});
          tell(file.name+" · "+Math.floor(end/file.size*100)+"%");
        }
      }
      return "已上传 "+files.length+" 个文件";
    });
  }
  function remove(item){
    if(confirm("永久删除「"+item.name+"」？所有成员都将无法访问。"))run(async()=>{
      await call("/"+item.id,{method:"DELETE"});
      return "已删除 "+item.name;
    });
  }
  return <main className="drive"><section>
    <header><BackButton/><h1>共享网盘</h1><button disabled={busy} onClick={()=>open(parent)}>刷新</button></header>
    {disk&&<>
      <div className="drive-space">
        <b>A001 成员共享</b><span>{size(disk.used)} / 2 GiB</span>
        <progress value={disk.used} max={disk.capacity}/>
        <small>剩余 {size(disk.capacity-disk.used)} · 上传时预留空间</small>
      </div>
      <p>所有 A001 成员均可下载。请勿上传私密资料或打开来源不明的文件。</p>
      <div className="drive-actions">
        <input hidden ref={picker} type="file" multiple onChange={upload}/>
        <button disabled={busy} onClick={()=>picker.current.click()}>↑ 上传文件</button>
        <button disabled={busy} onClick={folder}>＋ 新建文件夹</button>
      </div>
      <nav><button disabled={busy} onClick={()=>open("")}>全部文件</button>
        {disk.folders.map(f=><button key={f.id} disabled={busy} onClick={()=>open(f.id)}>› {f.name}</button>)}
      </nav>
    </>}
    <p role="status">{message}</p>
    {disk&&<ul>
      {!disk.items.length&&<li>这里还是空的，可以上传文件或新建文件夹。</li>}
      {disk.items.map(i=><li key={i.id}>
        <div>{i.folder?<button disabled={busy} onClick={()=>open(i.id)}>📁 {i.name}</button>:<a href={url+"/"+i.id} download>📄 {i.name}</a>}
          <small>{i.folder?"文件夹":size(i.size)} · {i.author} · {new Date(i.updated*1000).toLocaleDateString("zh-CN")}</small>
        </div>
        {!i.folder&&<a href={url+"/"+i.id} download>下载</a>}
        {i.canDelete&&<button className="drive-remove" disabled={busy} onClick={()=>remove(i)}>删除</button>}
      </li>)}
    </ul>}
  </section></main>;
}
