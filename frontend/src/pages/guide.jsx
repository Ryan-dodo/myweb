import BackButton from "../components/BackButton";

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./guide.css";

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
];

export default function Guide() {
  const navigate = useNavigate();

  const [inviteCode,setInviteCode]=useState(()=>{
    try { return JSON.parse(localStorage.getItem("userInfo"))?.invite_code||""; }
    catch { return ""; }
  });
  useEffect(()=>{
    if(!localStorage.getItem("userInfo"))return;
    const controller=new AbortController();
    fetch("/api/settings",{cache:"no-store",signal:controller.signal})
      .then(r=>r.ok?r.json():null)
      .then(data=>{
        if(!data?.user||controller.signal.aborted)return;
        setInviteCode(data.user.invite_code);
        localStorage.setItem("userInfo",JSON.stringify(data.user));
      }).catch(()=>{});
    return ()=>controller.abort();
  },[]);

  let visibleMenuItems;

  if (inviteCode === "A001") {
    // A001：显示全部
    visibleMenuItems = menuItems;
  } else if (inviteCode === "B002") {
    // B002：显示部分
    visibleMenuItems = menuItems.filter((item) =>
      [
        "/setting", "/files", "/dice", "/screws", "/farm",
        "/ourpage",
        "/todo",
      ].includes(item.path)
    );
  } else {
    // 无邀请码 / 其他邀请码：只显示基础功能
    visibleMenuItems = menuItems.filter((item) =>
      [
        "/setting", "/files", "/dice", "/screws", "/farm",
        "/ourpage",
      ].includes(item.path)
    );
  }

  visibleMenuItems = [...visibleMenuItems];
  visibleMenuItems.splice(1,0,{title:"更新日志",icon:"📜",desc:"看看网站最近有哪些变化",path:"/updates",color:"#ffbe76"});
  visibleMenuItems.splice(2,0,{title:"网站动态",icon:"📡",desc:"公开展示近 7 天的账号访问记录",path:"/activity",color:"#64dfc4"});
  visibleMenuItems.push({title:"自由画板",icon:"🎨",desc:"和大家画在同一张画布上",path:"/board",color:"#fe98ae"});
  visibleMenuItems.push({title:"肉鸽尖塔",icon:"🏯",desc:"自动交锋，集法宝闯二十层",path:"/tower",color:"#ffce85"});
  return (
    <div className="guide-page">
      <BackButton corner to="/" label="返回首页" />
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