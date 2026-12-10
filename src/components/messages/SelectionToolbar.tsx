import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { quoteSelection } from '../../services/chat/quote.js'
import { VIEWPORT_PADDING } from '../base/anchored.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './SelectionToolbar.module.css'

const ASSISTANT_CONTENT = '.ds-assistant-message-main-content'
const TOOLBAR_GAP = 8

type SelectionSnapshot = { text: string; rect: DOMRect }

const assistantContentOf = (node: Node | null): Element | null => {
  const element = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement
  return element?.closest(ASSISTANT_CONTENT) ?? null
}

/** 助手正文选区旁的“选中追问”浮层；只接受单条助手消息内的非折叠选区。 */
export const SelectionToolbar = ({
  sessionId,
  scopeRef,
  disabled,
}: {
  sessionId: string
  scopeRef: RefObject<HTMLElement | null>
  disabled: boolean
}) => {
  const t = useTranslate()
  const [snapshot, setSnapshot] = useState<SelectionSnapshot | null>(null)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const timerRef = useRef(0)
  /** 按下浮层时浏览器可能先折叠选区，暂缓刷新，等 click 读取已捕获的文本。 */
  const pressingRef = useRef(false)

  const hide = useCallback(() => {
    setSnapshot(null)
    setPosition(null)
  }, [])

  const refresh = useCallback(() => {
    if (pressingRef.current) {
      return
    }
    if (disabled) {
      hide()
      return
    }
    const selection = document.getSelection()
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      hide()
      return
    }
    const text = selection.toString().trim()
    if (!text) {
      hide()
      return
    }
    const range = selection.getRangeAt(0)
    const scope = scopeRef.current
    const assistant = assistantContentOf(range.commonAncestorContainer)
    if (
      !scope ||
      !assistant ||
      !scope.contains(assistant) ||
      assistantContentOf(range.startContainer) !== assistant ||
      assistantContentOf(range.endContainer) !== assistant
    ) {
      hide()
      return
    }
    const rect = range.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) {
      hide()
      return
    }
    setSnapshot({ text: selection.toString(), rect })
    setPosition(null)
  }, [disabled, hide, scopeRef])

  useEffect(() => {
    const onSelectionChange = () => {
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(refresh, 150)
    }
    const onImmediate = () => {
      window.clearTimeout(timerRef.current)
      refresh()
    }
    const onScroll = () => hide()
    const onResize = () => hide()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !buttonRef.current) {
        return
      }
      hide()
      document.getSelection()?.removeAllRanges()
    }
    document.addEventListener('selectionchange', onSelectionChange)
    document.addEventListener('mouseup', onImmediate)
    document.addEventListener('keyup', onImmediate)
    document.addEventListener('touchend', onImmediate)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(timerRef.current)
      document.removeEventListener('selectionchange', onSelectionChange)
      document.removeEventListener('mouseup', onImmediate)
      document.removeEventListener('keyup', onImmediate)
      document.removeEventListener('touchend', onImmediate)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [hide, refresh])

  useEffect(() => {
    if (disabled) {
      hide()
    } else {
      refresh()
    }
  }, [disabled, hide, refresh])

  useEffect(() => {
    hide()
  }, [hide, sessionId])

  // 浮层挂载后测量按钮：优先放在选区上方，空间不足时放下方，并夹在视口内。
  useLayoutEffect(() => {
    const button = buttonRef.current
    if (!snapshot || !button) {
      return
    }
    const rect = button.getBoundingClientRect()
    const left = Math.max(
      VIEWPORT_PADDING,
      Math.min(
        snapshot.rect.left + snapshot.rect.width / 2 - rect.width / 2,
        window.innerWidth - rect.width - VIEWPORT_PADDING
      )
    )
    const above = snapshot.rect.top - rect.height - TOOLBAR_GAP
    const top = above >= VIEWPORT_PADDING ? above : snapshot.rect.bottom + TOOLBAR_GAP
    setPosition({ top, left })
  }, [snapshot])

  useEffect(() => {
    if (!snapshot) {
      return
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!buttonRef.current?.contains(event.target as Node)) {
        hide()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [hide, snapshot])

  if (!snapshot) {
    return null
  }

  return createPortal(
    <button
      ref={buttonRef}
      type="button"
      className={styles.toolbar}
      style={position ?? { top: 0, left: 0, visibility: 'hidden' }}
      aria-label={t('askAboutSelection')}
      onPointerDown={() => {
        pressingRef.current = true
      }}
      onPointerUp={() => {
        window.setTimeout(() => {
          pressingRef.current = false
        }, 500)
      }}
      onPointerCancel={() => {
        pressingRef.current = false
      }}
      onClick={() => {
        pressingRef.current = false
        quoteSelection(sessionId, snapshot.text)
        hide()
        document.getSelection()?.removeAllRanges()
      }}
    >
      {t('askAboutSelection')}
    </button>,
    document.body
  )
}
