import React from 'react';

export interface NocoTreeIconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

export interface NocoFolderIconProps extends NocoTreeIconProps {
  /** 目录树行内图标默认启用 NocoDB 同款 15% 浅色填充；菜单内全部展开/全部折叠使用纯线框 */
  tinted?: boolean;
}

/**
 * NocoDB 数据侧栏「新建」按钮同款图标：16×16 实心圆底反白加号（evenodd 镂空）
 */
export const NocoPlusCircleIcon: React.FC<NocoTreeIconProps> = ({
  size = 16,
  className,
  ...rest
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
    {...rest}
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      fill="currentColor"
      d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM7.33333 4A0.66667 0.66667 0 0 1 8.66667 4V7.33333H12A0.66667 0.66667 0 0 1 12 8.66667H8.66667V12A0.66667 0.66667 0 0 1 7.33333 12V8.66667H4A0.66667 0.66667 0 0 1 4 7.33333H7.33333Z"
    />
  </svg>
);

const TINTED_FILL_STYLE: React.CSSProperties = {
  fill: 'color-mix(in srgb, currentColor 15%, transparent 85%)',
};

/**
 * NocoDB 同款闭合文件夹图标（亦用于「全部折叠」菜单项）
 */
export const NocoFolderIcon: React.FC<NocoFolderIconProps> = ({
  size = 16,
  tinted = false,
  className,
  style,
  ...rest
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
    style={tinted ? { ...TINTED_FILL_STYLE, ...style } : style}
    {...rest}
  >
    <path
      d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * NocoDB 同款展开文件夹图标（亦用于「全部展开」菜单项）
 */
export const NocoFolderOpenIcon: React.FC<NocoFolderIconProps> = ({
  size = 16,
  tinted = false,
  className,
  style,
  ...rest
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
    style={tinted ? { ...TINTED_FILL_STYLE, ...style } : style}
    {...rest}
  >
    <path
      d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
