import React from 'react';
import { useSearch } from '@tanstack/react-router';
import { UnifiedAuthView } from './LoginPage';

/**
 * 注册态（对齐 NocoDB signup 视图，ADR-0213）：
 * 复用统一认证视图，手机号 / 微信未注册自动建号，密码注册走邮箱通道。
 */
const RegisterPage: React.FC = () => {
  const search = useSearch({ from: '/register' });
  return (
    <UnifiedAuthView
      mode="register"
      inviteToken={search.invite}
      redirectTarget={search.redirect}
    />
  );
};

export default RegisterPage;
