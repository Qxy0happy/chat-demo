import { useEffect, useState, type MouseEvent } from 'react'
import { getFileViewType, isImage } from '../../services/attachments.js'
import { isDesktopShell, saveDownload } from '../../services/downloads.js'
import { openPreview } from '../../services/shell.js'
import { loadFile } from '../../services/chat/db.js'
import { showToast } from '../base/toastState.js'

const createViewUrl = (original: Blob, type: string) => {
  const blob = original.slice(0, original.size, type || 'application/octet-stream')
  if (type !== 'image/svg+xml') {
    return URL.createObjectURL(blob)
  }
  // SVG 缩略图用 data: 地址，单独打开图片时也与应用隔离。
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** 草稿传 File，已发送的附件传 IndexedDB 原件 ID。 */
export const useFileView = (source: File | string, name: string) => {
  const type = getFileViewType(name)
  const [state, setState] = useState<{ source: File | string; type: string; url: string | null }>()
  useEffect(() => {
    let active = true
    const original = typeof source === 'string' ? loadFile(source) : Promise.resolve(source)
    const pending = original
      .then((blob) => (active && blob ? createViewUrl(blob, type) : null))
      .catch(() => null)
    void pending.then((url) => {
      if (active) {
        setState({ source, type, url })
      }
    })
    return () => {
      active = false
      void pending.then((url) => {
        if (url?.startsWith('blob:')) {
          URL.revokeObjectURL(url)
        }
      })
    }
  }, [source, type])

  const url = state?.source === source && state.type === type ? state.url : undefined
  const image = isImage(type)
  const openInTab = type === 'application/pdf' || (image && type !== 'image/svg+xml')
  // 桌面壳无法把 blob:/data: 交给 WebKitGTK 原生下载，改为调用保存命令。
  const downloadInShell = !openInTab && isDesktopShell()
  const previewInShell = openInTab && isDesktopShell()
  const onDownload = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    if (!url) {
      return
    }
    void (async () => {
      try {
        const blob = await (await fetch(url)).blob()
        await saveDownload(name, blob)
      } catch {
        showToast({ key: 'downloadFailed', type: 'error' })
      }
    })()
  }
  const onPreview = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    if (url) {
      openPreview(url)
    }
  }
  const action = previewInShell
    ? { onClick: onPreview }
    : openInTab
      ? { target: '_blank', rel: 'noreferrer' }
      : { download: name, ...(downloadInShell ? { onClick: onDownload } : {}) }
  return { url, image, link: url ? { href: url, ...action } : undefined }
}
