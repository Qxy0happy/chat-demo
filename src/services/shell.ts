/**
 * 桌面壳的窄桥接：只暴露外链、附件预览与下载三个同源端点。
 * 浏览器构建不启用这里的任何逻辑，原有路径保持不变。
 */
export const isDesktopShell = (): boolean =>
  location.protocol === 'wails:' || new URLSearchParams(location.search).get('desktop') === '1'

let linkHandlingInstalled = false

const post = async (path: string, body: string): Promise<void> => {
  try {
    await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body,
    })
  } catch {
    // 壳负责记录系统级失败；页面保持当前位置，不因外链或预览失败而跳转。
  }
}

/** 交给系统默认浏览器；只接受 HTTP(S)，其余协议由壳再次校验。 */
const openExternal = (url: string): void => {
  if (/^https?:\/\//i.test(url)) {
    void post('/api/external', url)
  }
}

/** 在独立的原生窗口中打开 blob:/data: 附件（PDF、图片）。 */
export const openPreview = (url: string): void => {
  if (isDesktopShell()) {
    void post('/api/preview', url)
  }
}

/**
 * Wails v3.1 没有公开的导航/新窗口拦截。桌面壳里在捕获阶段接管所有
 * HTTP(S) 链接，并把 window.open 重定向到系统浏览器，避免 WebView 离开
 * 聊天页面或创建空白窗口；浏览器构建不安装这些处理器。
 */
export const installShellLinkHandling = (): void => {
  if (!isDesktopShell() || linkHandlingInstalled) {
    return
  }
  linkHandlingInstalled = true

  const nativeOpen = window.open.bind(window)
  window.open = ((url?: string | URL, target?: string, features?: string) => {
    if (url) {
      openExternal(String(url))
      return null
    }
    return nativeOpen(url, target, features)
  }) as typeof window.open

  document.addEventListener(
    'click',
    (event) => {
      if (event.defaultPrevented || event.button !== 0) {
        return
      }
      const target = event.target
      if (!(target instanceof Element)) {
        return
      }
      const anchor = target.closest('a[href]')
      if (!(anchor instanceof HTMLAnchorElement)) {
        return
      }
      const raw = anchor.getAttribute('href')
      if (!raw) {
        return
      }
      let url: URL
      try {
        url = new URL(raw, location.href)
      } catch {
        return
      }
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        event.preventDefault()
        event.stopPropagation()
        openExternal(url.href)
        return
      }
      // blob:/data: 由附件预览逻辑处理；mailto:/file: 等协议不交给系统。
      const handledByPage = url.protocol === 'blob:' || url.protocol === 'data:'
      const relative = raw.startsWith('#') || raw.startsWith('/') || raw.startsWith('.')
      if (!handledByPage && url.protocol !== 'wails:' && !relative) {
        event.preventDefault()
      }
    },
    true
  )
}
