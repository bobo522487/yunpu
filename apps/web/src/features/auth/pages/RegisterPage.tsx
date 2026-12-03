import React from 'react';
import { useSearch } from '@tanstack/react-router';
import { UnifiedAuthView } from './LoginPage';

/**
 * 兼容历史 /register 及 /register?invite=... 链接：
 * 复用统一多通道认证体验，支持短信免密、微信扫码或邮箱密码创建账号。
 */
const RegisterPage: React.FC = () => {
  const search = useSearch({ from: '/register' });
  return (
    <UnifiedAuthView
      initialTab="sms"
      initialPasswordMode="register"
      inviteToken={search.invite}
    />
  );
};

export default RegisterPage;
