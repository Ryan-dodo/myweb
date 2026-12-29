
import {useState} from "react";
import {verifySession,loginTarget} from "../session";
import {
  Form, Checkbox,
  Input,
  Button,
  Typography,
  message,
} from 'antd';

import { useNavigate } from 'react-router-dom';

import {
  UserOutlined,
  LockOutlined,
} from '@ant-design/icons';

import api from '@/api/axios';

const { Text } = Typography;

function LoginForm({ onSwitchRegister }) {
  const navigate = useNavigate();

  const [busy,setBusy]=useState(false);
  const handleSubmit = async (values) => {

    setBusy(true);
    try {
      const data = await api.post('/api/login', {
        username: values.username,
        password: values.password,
        remember:values.remember,
      });

      if (data.success) {
        const user=await verifySession();
        if(!user||user.id!==data.data.id){
          message.error("身份校验失败，请允许本站使用 Cookie 后重试");
          return;
        }
        navigate(loginTarget(),{replace:true});
      } else {
        // 登录失败
        message.error(data.message || '登录失败');
      }

    } catch (error) {


      message.error(
        error.response?.data?.message ||
        '网络异常，请稍后重试'
      );
    } finally {setBusy(false)}
  };

  // 游客模式
  const handleGuestLogin = () => {
    navigate('/guide');
  };

  return (
    <>
      <Form
        layout="vertical"
        onFinish={handleSubmit}
        initialValues={{remember:true}}
      >
        {/* 账号 */}
        <Form.Item
          label="账号"
          name="username"
          rules={[
            {
              required: true,
              message: '请输入账号',
            },
          ]}
        >
          <Input
            size="large"
            prefix={<UserOutlined />}
            autoComplete="username" placeholder="请输入账号"
          />
        </Form.Item>

        {/* 密码 */}
        <Form.Item
          label="密码"
          name="password"
          rules={[
            {
              required: true,
              message: '请输入密码',
            },
          ]}
        >
          <Input.Password
            size="large"
            prefix={<LockOutlined />}
            autoComplete="current-password" placeholder="请输入密码"
          />
        </Form.Item>

        <Form.Item name="remember" valuePropName="checked">
          <Checkbox>保持登录 7 天</Checkbox>
        </Form.Item>
        <Form.Item>
          <Button
            type="primary"
            loading={busy} htmlType="submit"
            size="large"
            block
            className="submit-button"
          >
            登录
          </Button>
        </Form.Item>

        {/* 游客模式 */}
        <Form.Item>
          <Button
            type="link"
            block
            onClick={handleGuestLogin}
          >
            游客模式（免登录）
          </Button>
        </Form.Item>

      </Form>

      <div className="switch-mode">
        <Text className="switch-text">
          还没有账号？
        </Text>

        <Button
          type="link"
          onClick={onSwitchRegister}
        >
          立即注册
        </Button>
      </div>
    </>
  );
}

export default LoginForm;
