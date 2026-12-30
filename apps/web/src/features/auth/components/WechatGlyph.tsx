import React from 'react';

/** 微信品牌图形（认证页「微信登录 / 微信注册」服务商按钮用）。 */
export const WechatGlyph: React.FC<{
  size?: number;
  className?: string;
}> = ({ size = 18, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M9.3 4C5.8 4 3 6.3 3 9.2c0 1.6.9 3.1 2.3 4.1l-.6 2 2.2-1.2c.8.2 1.6.4 2.4.4h.5c-.2-.5-.3-1.1-.3-1.7 0-3 2.9-5.4 6.5-5.4h.6C15.8 5.5 12.9 4 9.3 4zm-2.1 3.2a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8zm4.3 0a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8z" />
    <path d="M21 12.9c0-2.4-2.4-4.4-5.3-4.4s-5.3 2-5.3 4.4 2.4 4.4 5.3 4.4c.7 0 1.4-.1 2-.3l1.9 1-.5-1.7c1.1-.8 1.9-2 1.9-3.4zm-7-1a.8.8 0 1 1 0-1.6.8.8 0 0 1 0 1.6zm3.6 0a.8.8 0 1 1 0-1.6.8.8 0 0 1 0 1.6z" />
  </svg>
);

export default WechatGlyph;
