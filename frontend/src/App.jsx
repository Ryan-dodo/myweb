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
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/logined" element={<LoginedPage />} />
        <Route path="/ourpage" element={<OurPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/dice" element={<Dice />} />
        <Route path="/files" element={<Files />} />
          <Route path="/ai" element={<AI />} />
          <Route path="/photography" element={<Photography />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;