import { isDesktopShell } from './shell.js'

export { isDesktopShell }

/**
 * 桌面壳里 WebKitGTK 不会为 blob: 触发原生下载，改用壳的同源下载端点写入
 * 系统下载目录。浏览器里返回 false，调用方继续使用原来的 `<a download>`。
 */
export const saveDownload = async (name: string, blob: Blob): Promise<boolean> => {
  if (!isDesktopShell()) {
    return false
  }
  // 原始字节直接作为请求正文；文件名放请求头，避免大文件再经 JSON 编码。
  const response = await fetch('/api/download', {
    method: 'POST',
    headers: { 'x-file-name': encodeURIComponent(name) },
    body: blob,
  })
  if (!response.ok) {
    throw new Error(`download failed: ${response.status}`)
  }
  return true
}
