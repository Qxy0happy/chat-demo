type DownloadInvoke = (
  command: string,
  payload?: unknown,
  options?: { headers?: Record<string, string> }
) => Promise<unknown>

/**
 * Tauri 在页面里注入的内部 IPC 对象；浏览器构建里不存在。
 * 这里只用它调用唯一的下载保存命令，不暴露其它能力。
 * 运行时逐级检查形状，不假设注入对象一定存在。
 */
const tauriInvoke = (): DownloadInvoke | null => {
  const internals = (window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__']
  if (typeof internals !== 'object' || internals === null || !('invoke' in internals)) {
    return null
  }
  const invoke = internals.invoke
  if (typeof invoke !== 'function') {
    return null
  }
  // 注入函数来自 Tauri 运行时，签名由它约定；绑定接收者后即可调用。
  return invoke.bind(internals) as DownloadInvoke
}

export const isDesktopShell = () => tauriInvoke() !== null

/**
 * 桌面壳里 WebKitGTK 不会为 blob: 触发原生下载，改用 Rust 命令写入系统下载目录。
 * 浏览器里返回 false，调用方继续使用原来的 `<a download>`。
 */
export const saveDownload = async (name: string, blob: Blob): Promise<boolean> => {
  const invoke = tauriInvoke()
  if (!invoke) {
    return false
  }
  // 原始字节直接走 IPC；文件名放请求头，避免大文件再经 JSON 编码。
  // 请求头的值只能是 ByteString，非 ASCII 文件名必须先做百分号编码。
  await invoke('save_download', new Uint8Array(await blob.arrayBuffer()), {
    headers: { 'x-file-name': encodeURIComponent(name) },
  })
  return true
}
