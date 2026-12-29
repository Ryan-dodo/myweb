import BackButton from "../components/BackButton";
import api from "../api/axios";
import {verifySession} from '../session';
import { useEffect,useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Typography, Space } from 'antd';
import { UserOutlined, LogoutOutlined, HomeOutlined } from '@ant-design/icons';
import AuthCard from '../components/AuthCard';
import BackgroundGlow from '../components/BackgroundGlow';
import './loginedpage.css';   // ← 加上这行有内容

const { Title, Text } = Typography;

function LoginedPage() {
  const navigate = useNavigate();

  const [userInfo,setUser]=useState(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    const check=()=>verifySession(controller.signal).then(user=>{
      if(controller.signal.aborted)return;
      if(!user)navigate("/",{replace:true});
      else {setUser(user);setError(false)}
    }).catch(()=>{if(!controller.signal.aborted)setError(true)});
    check();
    window.addEventListener("focus",check);
    return ()=>{controller.abort();window.removeEventListener("focus",check)};
  },[navigate]);
  if(error)return <Button onClick={()=>location.reload()}>暂时无法校验身份，点击重试</Button>;
  if(!userInfo)return <div role="status">正在校验登录身份…</div>;

  const handleLogout = async () => {
    await api.post("/api/gallery/logout");
    localStorage.removeItem('userInfo');
    navigate('/');
  };

  return (
    <div className="logined-page">
      <BackButton corner />
      <BackgroundGlow />

      <AuthCard>
        <div className="logined-content">
          {/* 头像区域 */}
          <div className="avatar-wrapper">
            <div className="avatar">
              <UserOutlined style={{ fontSize: 48, color: '#fff' }} />
            </div>
          </div>

          {/* 欢迎信息 */}
          <Title level={3} style={{ color: '#fff', marginBottom: 8 }}>
            登录成功！
          </Title>
          <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 16 }}>
            欢迎回来，{userInfo.username}
          </Text>

          {/* 用户信息卡片 */}
          <div className="info-card">
            <div className="info-item">
              <Text style={{ color: 'rgba(255,255,255,0.5)' }}>用户名</Text>
              <Text style={{ color: '#fff', fontWeight: 500 }}>{userInfo.username}</Text>
            </div>
            <div className="info-item">
              <Text style={{ color: 'rgba(255,255,255,0.5)' }}>邀请码</Text>
              <Text style={{ color: '#fff', fontWeight: 500 }}>{userInfo.invite_code || '暂无'}</Text>
            </div>
            <div className="info-item">
              <Text style={{ color: 'rgba(255,255,255,0.5)' }}>用户ID</Text>
              <Text style={{ color: '#fff', fontWeight: 500 }}>{userInfo.id}</Text>
            </div>
          </div>

          {/* 操作按钮 */}
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Button
              type="primary"
              size="large"
              block
              icon={<HomeOutlined />}
              onClick={() => {
                navigate('/guide', { state: { fromAccount: true } });
              }}
              className="action-button"
            >
              进入首页
            </Button>
            <Button
              size="large"
              block
              icon={<LogoutOutlined />}
              onClick={handleLogout}
              className="action-button logout"
            >
              退出登录
            </Button>
          </Space>
        </div>
      </AuthCard>
    </div>
  );
}

export default LoginedPage;