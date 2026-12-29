import BackButton from "../components/BackButton";
import {useEffect, useState} from "react";
import {Link} from "react-router-dom";
import "./updates.css";

async function request(code){
  const res=await fetch("/api/settings",code===undefined?{cache:"no-store"}:{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code})
  });
  if(res.status===401) return null;
  const data=await res.json();
  if(!res.ok) throw Error(data.detail||"暂时无法保存");
  localStorage.setItem("userInfo",JSON.stringify(data.user));
  return data;
}

export default function Settings(){
  const [info,setInfo]=useState();
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [msg,setMsg]=useState("");
  useEffect(()=>{
    request().then(setInfo).catch(()=>setMsg("读取失败，请刷新重试"));
  },[]);
  async function save(next){
    setBusy(true);
    try {
      const data=await request(next);
      setInfo(data);
      setCode("");
      setMsg(data?"变更成功，返回导航即可查看新权限。":"");
    } catch(e){ setMsg(e.message); }
    finally { setBusy(false); }
  }
  const current=info?.user.invite_code;
  return <main className="updates preferences"><section>
    <BackButton />
    <h1>系统设置</h1><p>账号与导航权限</p>
    {info===undefined&&!msg&&"正在读取…"}
    {info===null&&<Link to="/?next=setting">请先登录，再修改邀请码 ›</Link>}
    {info&&<div className="pref-card">
      <h2>{info.user.username} · {info.admin?"管理员":current==="A001"?"完整导航":current==="B002"?"扩展权限":"基础权限"}</h2>
      当前邀请码 · {current||"未设置"}
      {info.admin?<p>管理员权限不支持自助变更。</p>:<>
        {current==="A001"&&<p>已开放全部导航入口。照片管理和群名修改仍需管理员权限。</p>}
        <p>今日还可变更 {info.remaining} 次 · 北京时间零点重置</p>
        <form onSubmit={e=>{e.preventDefault();if(code.trim())save(code)}}>
          <label>新邀请码<input value={code} onChange={e=>setCode(e.target.value)} maxLength={32} placeholder="输入邀请码"/></label>
          <button disabled={busy||!info.remaining||!code.trim()}>保存变更</button>
          {current&&<button type="button" disabled={busy||!info.remaining} onClick={()=>{
            if(window.confirm("移除邀请码将恢复基础权限，消耗一次变更机会。确认移除？"))save("");
          }}>移除邀请码</button>}
        </form>
      </>}
    </div>}
    <p role="status">{msg}</p>
  </section></main>;
}
