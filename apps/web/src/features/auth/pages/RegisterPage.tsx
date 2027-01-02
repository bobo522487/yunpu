import type React from 'react';
import { useEffect } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';

/**
 * ADR-0245: /register 已统一收口至 /login「登录 / 注册一体页」，
 * 路由层 beforeLoad 会直接重定向；此处保留组件兜底以兼容直接渲染。
 */
const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const search = useSearch({ from: '/register' });

  useEffect(() => {
    void navigate({
      to: '/login',
      search: {
        ...(search.invite ? { invite: search.invite } : {}),
        ...(search.redirect ? { redirect: search.redirect } : {}),
      },
      replace: true,
    });
  }, [navigate, search.invite, search.redirect]);

  return null;
};

export default RegisterPage;
