import {lazy,Suspense} from "react";
import Board from "./pages/Board";
import Settings from "./pages/Settings";
import Activity, {VisitTracker} from "./pages/Activity";
import Updates from "./pages/Updates";
import Farm from "./pages/Farm";
import Mine from "./pages/Mine";
import Screws from "./pages/Screws";
import ComingSoon from "./pages/ComingSoon";
import Dice from "./pages/Dice";
import Files from "./pages/Files";
import { useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import LoginedPage from './pages/LoginedPage';
import OurPage from './pages/OurPage';
import GuidePage from './pages/guide';
import Photography from "./pages/photography";
import AI from "@/pages/ai.jsx";
// ✅ 正确路径：App.jsx 在 src/ 下，components 也在 src/ 下


const Shorts=lazy(()=>import("./pages/Shorts"));
const Monitor=lazy(()=>import("./pages/Monitor"));
const Drive=lazy(()=>import("./pages/Drive"));
const HousePrices=lazy(()=>import("./pages/HousePrices"));
const Tower=lazy(()=>import("./tower/Tower"));
const titles = {
  "/shorts":"短视频",
  "/house-prices":"房价",
  "/drive":"共享网盘",
  "/monitor":"服务器监控",
  "/tower":"肉鸽尖塔",
  "/logined":"个人中心", "/ourpage":"聊天室", "/guide":"导航中心",
  "/updates":"更新日志", "/activity":"网站动态", "/todo":"任务管理",
  "/setting":"系统设置", "/page-b":"个人首页", "/page-c":"个人首页",
  "/dice":"摇骰子", "/screws":"拆螺丝", "/farm":"灵宠农场", "/mine":"灵宠矿场", "/board":"自由画板",
  "/files":"文件中心", "/ai":"AI 助手", "/photography":"摄影作品",
};

function PageTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    const title = titles[pathname.toLowerCase().replace(/\/+$/, "")];
    document.title = title ? title + " · Sini & Ryan" : "Sini & Ryan";
  }, [pathname]);
  return null;
}

function App() {
  return (
    <BrowserRouter>
      <PageTitle/>
      <VisitTracker/>
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/logined" element={<LoginedPage />} />
        <Route path="/ourpage" element={<OurPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/updates" element={<Updates />} />
        <Route path="/activity" element={<Activity />} />
        <Route path="/todo" element={<ComingSoon name="任务管理" />} />
        <Route path="/setting" element={<Settings />} />
        <Route path="/page-b" element={<ComingSoon name="个人首页" />} />
        <Route path="/page-c" element={<ComingSoon name="个人首页" />} />
        <Route path="/dice" element={<Dice />} />
        <Route path="/screws" element={<Screws />} />
        <Route path="/farm" element={<Farm />} />
        <Route path="/mine" element={<Mine />} />
        <Route path="/board" element={<Board />} />
        <Route path="/shorts" element={<Suspense fallback="正在加载短视频…"><Shorts/></Suspense>} />
        <Route path="/house-prices" element={<Suspense fallback="正在加载房价…"><HousePrices/></Suspense>} />
        <Route path="/drive" element={<Suspense fallback="正在打开网盘…"><Drive/></Suspense>} />
        <Route path="/monitor" element={<Suspense fallback="正在读取监控…"><Monitor/></Suspense>} />
        <Route path="/tower" element={<Suspense fallback="正在登塔…"><Tower/></Suspense>} />
        <Route path="/files" element={<Files />} />
          <Route path="/ai" element={<AI />} />
          <Route path="/photography" element={<Photography />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;