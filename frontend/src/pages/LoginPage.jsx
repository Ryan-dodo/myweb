// 页面组织
import {useNavigate} from 'react-router-dom';
import {verifySession,loginTarget} from '../session';
import { useEffect,useState } from 'react';

import {
  Typography,
  Divider,
} from 'antd';

import {
  GithubOutlined,
} from '@ant-design/icons';

import BackButton from "../components/BackButton";
import BackgroundGlow from '../components/BackgroundGlow';
import AuthCard from '../components/AuthCard';
import LoginForm from '../components/LoginForm';
import RegisterForm from '../components/RegisterForm';

const { Title, Text } = Typography;

function LoginPage() {

  const [isRegister, setIsRegister] = useState(false);

  const navigate=useNavigate();
  const [checking,check]=useState(true);
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>{controller.abort();check(false)},5000);
    verifySession(controller.signal).then(user=>{
      if(user)navigate(loginTarget(),{replace:true});
    }).catch(()=>{}).finally(()=>{clearTimeout(timer);if(!controller.signal.aborted)check(false)});
    return ()=>{clearTimeout(timer);controller.abort()};
  },[navigate]);
  const next = new URLSearchParams(window.location.search).get("next");
  const origin = ["files", "ai", "setting", "ourpage", "board","farm"].includes(next) ? "/" + next : null;
  return (
    <div className={isRegister || origin ? "login-page with-back" : "login-page"}>
      {isRegister ? <BackButton corner label="返回登录" onBack={() => setIsRegister(false)} />
        : origin && <BackButton corner label="返回上一页" to={origin} />}

      {/* 背景 */}
      <BackgroundGlow />

      {/* 登录卡片 */}
      <AuthCard>

        {/* Logo */}
        <div className="logo">
          <GithubOutlined />
          <span>Sini & Ryan</span>
        </div>

        {checking?<p role="status">正在校验登录身份…</p>:isRegister ? (
          <>
            <Title level={2} className="title">
              创建账户
            </Title>

            <Text className="subtitle">
              创建你的 Sini & Ryan 账户
            </Text>

            <RegisterForm
              onSwitchLogin={() => setIsRegister(false)}
            />

            <Divider />
          </>
        ) : (
          <>
            <Title level={2} className="title">
              欢迎回来
            </Title>

            <Text className="subtitle">
              登录后同步你的农场、聊天和画板
            </Text>

            <LoginForm
              onSwitchRegister={() => setIsRegister(true)}
            />

            <Divider />
          </>
        )}

        <Text type="secondary">登录后，账号名和访问的模块将在网站动态中公开展示 7 天。</Text>
      </AuthCard>

    </div>
  );
}

export default LoginPage;