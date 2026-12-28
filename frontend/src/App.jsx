import Board from "./pages/Board";
import Settings from "./pages/Settings";
import Activity, {VisitTracker} from "./pages/Activity";
import Updates from "./pages/Updates";
import Farm from "./pages/Farm";
import Screws from "./pages/Screws";
import ComingSoon from "./pages/ComingSoon";
import Dice from "./pages/Dice";
import Files from "./pages/Files";
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import LoginedPage from './pages/LoginedPage';
import OurPage from './pages/OurPage';
import GuidePage from './pages/guide';
import Photography from "./pages/photography";
import AI from "@/pages/ai.jsx";
// ✅ 正确路径：App.jsx 在 src/ 下，components 也在 src/ 下


function App() {
  return (
    <BrowserRouter>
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
        <Route path="/board" element={<Board />} />
        <Route path="/files" element={<Files />} />
          <Route path="/ai" element={<AI />} />
          <Route path="/photography" element={<Photography />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;