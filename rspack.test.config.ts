import { defineConfig } from '@rspack/cli'
import { createConfig } from './rspack.config.js'

// 桌面端聊天测试：产物写入 dist-test，API 指向本地 mock server；生产构建不受影响。
// eslint-disable-next-line import/no-default-export
export default defineConfig(
  createConfig({
    apiOrigin: process.env.CHAT_DEMO_API_ORIGIN ?? 'http://127.0.0.1:8787',
    outputPath: 'dist-test',
  })
)
