/// <reference types="vitest/config" />
import { existsSync, readdirSync } from 'node:fs'
import path from 'path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { playwright } from '@vitest/browser-playwright'
import { buildApiProxyConfig, resolveProxyTarget } from './src/lib/apiMode'

/**
 * 经 Cloudflare 隧道访问时把 http 强制跳转到 https。
 * 会话 Cookie 带 __Secure- 前缀 + Secure，浏览器只在安全上下文保存；
 * 若以 http 打开页面，扫码确认成功也会因 Cookie 被丢弃而弹回登录页。
 * 仅当上游明确给出 x-forwarded-proto: http 时生效，本地直连不受影响。
 */
function httpsOnlyPlugin(): Plugin {
  return {
    name: 'yunpu-https-only',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const forwarded = req.headers['x-forwarded-proto']
        const proto = (Array.isArray(forwarded) ? forwarded[0] : forwarded ?? '')
          .split(',')[0]
          .trim()
          .toLowerCase()
        if (proto === 'http' && req.headers.host) {
          res.statusCode = 301
          res.setHeader('Location', `https://${req.headers.host}${req.url ?? '/'}`)
          res.setHeader('Strict-Transport-Security', 'max-age=31536000')
          res.end()
          return
        }
        next()
      })
    },
  }
}

function resolveChromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  }

  const cacheRoot = path.join(process.env.HOME ?? '', '.cache/ms-playwright')
  if (!existsSync(cacheRoot)) return undefined

  const chromiumDir = readdirSync(cacheRoot)
    .filter((entry) => /^chromium-\d+$/.test(entry))
    .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))[0]
  if (!chromiumDir) return undefined

  const executable = path.join(cacheRoot, chromiumDir, 'chrome-linux64/chrome')
  return existsSync(executable) ? executable : undefined
}

const BROWSER_TEST_PREBUNDLE_DEPS = [
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react-top-loading-bar',
  'lucide-react',
  'sonner',
  'cmdk',
  'zustand',
  '@tanstack/react-query',
  '@tanstack/react-router',
  '@dnd-kit/core',
  '@dnd-kit/sortable',
  '@dnd-kit/utilities',
  '@tiptap/react',
  '@tiptap/starter-kit',
  'tiptap-image-plus',
  'tiptap-pagination-plus',
  'tiptap-table-plus',
  '@radix-ui/react-alert-dialog',
  '@radix-ui/react-avatar',
  '@radix-ui/react-checkbox',
  '@radix-ui/react-collapsible',
  '@radix-ui/react-dialog',
  '@radix-ui/react-dropdown-menu',
  '@radix-ui/react-label',
  '@radix-ui/react-popover',
  '@radix-ui/react-radio-group',
  '@radix-ui/react-scroll-area',
  '@radix-ui/react-select',
  '@radix-ui/react-separator',
  '@radix-ui/react-slot',
  '@radix-ui/react-switch',
  '@radix-ui/react-tabs',
  '@radix-ui/react-tooltip',
]

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), '')
  const apiProxyTarget = resolveProxyTarget(process.env, fileEnv)
  const proxy = buildApiProxyConfig(apiProxyTarget)
  const browserExecutablePath = resolveChromiumExecutable()
  const browserEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key !== 'LD_LIBRARY_PATH')
  )
  const chromiumLaunchOptions = browserExecutablePath
    ? { executablePath: browserExecutablePath, env: browserEnv }
    : undefined

  return {
    optimizeDeps: {
      include:
        mode === 'test'
          ? [...BROWSER_TEST_PREBUNDLE_DEPS, 'vitest-browser-react']
          : BROWSER_TEST_PREBUNDLE_DEPS,
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      ...(proxy ? { proxy } : {}),
    },
    preview: {
      port: 3000,
      host: '0.0.0.0',
      ...(proxy ? { proxy } : {}),
    },
    plugins: [
      httpsOnlyPlugin(),
      tanstackRouter({
        target: 'react',
        autoCodeSplitting: true,
      }),
      react(),
      tailwindcss(),
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    test: {
      silent: 'passed-only',
      unstubEnvs: true,
      fileParallelism: false,
      include: ['src/**/*.test.tsx'],
      browser: {
        enabled: true,
        provider: playwright(
          chromiumLaunchOptions
            ? { launchOptions: chromiumLaunchOptions }
            : {}
        ),
        instances: [{ browser: 'chromium' }],
      },
      coverage: {
        exclude: [
          'src/components/ui/**',
          'src/assets/**',
          'src/routeTree.gen.ts',
          'src/test-utils/**',
          'src/routes/**',
        ],
      },
    },
  }
})
