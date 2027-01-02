
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./guide.css";
import {verifySession} from "../session";

const menuItems = [
  {
    title: "个人中心",
    icon: "👤",
    desc: "查看个人资料与账户信息",
    path: "/logined",
    color: "#58a6ff",
  },
  {
    title: "聊天室",
    icon: "💬",
    desc: "进入群聊和实时聊天",
    path: "/ourpage",
    color: "#3fb950",
  },
  {
    title: "文件中心",
    icon: "📁",
    desc: "浏览原图与管理照片墙",
    path: "/files",
    color: "#d2a8ff",
  },
  {
    title: "任务管理",
    icon: "📋",
    desc: "管理待办事项与任务",
    path: "/todo",
    color: "#f778ba",
  },
  {
    title: "AI助手",
    icon: "🤖",
    desc: "调用AI能力处理内容",
    path: "/ai",
    color: "#ffa657",
  },
  {
    title: "系统设置",
    icon: "⚙️",
    desc: "网站配置与系统管理",
    path: "/setting",
    color: "#79c0ff",
  },
    {
    title: "照片墙",
    icon: "📷",
    desc: "照片墙",
    path: "/photography",
    color: "#7950f1",
  },
    {
    title: "摇骰子",
    icon: "🎲",
    desc: "选择骰子数量，摇一摇看点数",
    path: "/dice",
    color: "#ecc689",
  },
  { title: "拆螺丝", icon: "🔩", desc: "拆下部件，集齐同色螺丝", path: "/screws", color: "#50dfcc" },
  { title: "灵宠农场", icon: "🌾", desc: "种菜、养小狗，去邻居家偷菜", path: "/farm", color: "#93da79" },
  { title: "灵宠矿场", icon: "⛏️", desc: "合并小猫矿工，离线也能挖金", path: "/mine", color: "#ffc266" },
];

export default function Guide() {
  const navigate = useNavigate();

  const [inviteCode,setInviteCode]=useState("");
  const [unread,setUnread]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    const verify=()=>verifySession(signal).then(user=>setInviteCode(user?.invite_code||"")).catch(()=>{});
    async function poll(){
      if(document.hidden)return;
      try{
        const res=await fetch("/api/chat/latest",{cache:"no-store",signal});
        if(!res.ok)return;
        const {viewer,latest}=await res.json();
        setUnread(Boolean(latest&&latest!==localStorage.getItem("room-read-"+(viewer||0))));
      }catch{/* retry on the next poll */}
    }
    verify();poll();
    const timer=setInterval(poll,10000);
    window.addEventListener("focus",verify);
    document.addEventListener("visibilitychange",poll);
    return ()=>{controller.abort();clearInterval(timer);window.removeEventListener("focus",verify);document.removeEventListener("visibilitychange",poll)};
  },[]);

  let visibleMenuItems;

  if (inviteCode === "A001") {
    // A001：显示全部
    visibleMenuItems = menuItems;
  } else if (inviteCode === "B002") {
    // B002：显示部分
    visibleMenuItems = menuItems.filter((item) =>
      [
        "/logined", "/setting", "/files", "/dice", "/screws", "/farm", "/mine",
        "/ourpage",
        "/todo",
      ].includes(item.path)
    );
  } else {
    // 无邀请码 / 其他邀请码：只显示基础功能
    visibleMenuItems = menuItems.filter((item) =>
      [
        "/logined", "/setting", "/files", "/dice", "/screws", "/farm", "/mine",
        "/ourpage",
      ].includes(item.path)
    );
  }

  visibleMenuItems = [...visibleMenuItems];
  visibleMenuItems.splice(1,0,{title:"更新日志",icon:"📜",desc:"看看网站最近有哪些变化",path:"/updates",color:"#ffbe76"});
  visibleMenuItems.splice(2,0,{title:"网站动态",icon:"📡",desc:"公开展示近 7 天的账号访问记录",path:"/activity",color:"#64dfc4"});
  if(inviteCode==="A001")visibleMenuItems.splice(3,0,{title:"服务器监控",icon:"📊",desc:"系统资源、存储与任务状态",path:"/monitor",color:"#62e3c0"});
  visibleMenuItems.push({title:"自由画板",icon:"🎨",desc:"和大家画在同一张画布上",path:"/board",color:"#fe98ae"});
  visibleMenuItems.push({title:"肉鸽尖塔",icon:"🏯",desc:"自动交锋，集法宝闯二十层",path:"/tower",color:"#ffce85"});
  visibleMenuItems.push({title:"短视频",icon:"🎬",desc:"随机看 B 站短片，支持自选视频",path:"/shorts",color:"#ff8097"});
  visibleMenuItems.push({title:"房价",icon:"🏙️",desc:"深圳及周边法拍房源与起拍均价",path:"/house-prices",color:"#6de2cc"});
  if(inviteCode==="A001")visibleMenuItems.push({title:"共享网盘",icon:"☁️",desc:"A001 成员共用 2 GiB",path:"/drive",color:"#8dcaff"});
  return (
    <div className="guide-page">
      <div className="glow glow-1" />
      <div className="glow glow-2" />
      <div className="glow glow-3" />

      <header className="guide-hero">
        <h1>🚀 Cloud Hub</h1>
        <p>Personal Navigation Center</p>
      </header>

      <section className="guide-dashboard">
        {visibleMenuItems.map((item) => (
          <div
            key={item.path}
            className="dashboard-tile"
            style={{
              "--tile-color": item.color,
            }}
            onClick={() => navigate(item.path, { state: { fromGuide: true } })}
          >
            <span className="tile-icon">
              {item.icon}
              {item.path==="/ourpage"&&unread&&<i className="chat-dot" role="img" aria-label="有新消息"/>}
            </span>

            <div className="tile-info">
              <h3>{item.title}</h3>
              <p>{item.desc}</p>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}