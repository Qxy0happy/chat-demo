import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconThinkOutline14 } from '../base/icons.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import {
  setThinking,
  setThinkingEffort,
  useSettings,
  THINKING_EFFORTS,
} from '../../services/settings.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './ThinkingMenu.module.css'

/** 深度思考开关与三档强度菜单；触发按钮保留在输入框的开关行中。 */
export const ThinkingMenu = ({
  buttonClassName,
  labelClassName,
}: {
  buttonClassName: string
  labelClassName: string
}) => {
  const t = useTranslate()
  const thinking = useSettings((state) => state.thinking)
  const effort = useSettings((state) => state.thinkingEffort)
  const [open, setOpen] = useState(false)
  const switchRef = useRef<HTMLButtonElement>(null)
  const { anchorRef, floatingRef, position } = useAnchoredPosition<
    HTMLButtonElement,
    HTMLDivElement
  >(open, { side: 'top', align: 'start', offset: 8, minSpace: 180 })
  useDismiss(
    open,
    [anchorRef, floatingRef],
    () => {
      setOpen(false)
      requestAnimationFrame(() => anchorRef.current?.focus())
    },
    { captureEscape: true }
  )

  // 打开时把焦点交给菜单内第一个控件。
  useEffect(() => {
    if (!open) {
      return
    }
    const frame = requestAnimationFrame(() => switchRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open])

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className={buttonClassName}
        aria-label={t('thinkingSwitch')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <IconThinkOutline14 />
        <span className={labelClassName}>{t('thinkingSwitch')}</span>
      </button>
      {open
        ? createPortal(
            <div
              ref={floatingRef}
              className={styles.menu}
              style={position ?? { top: 0, left: 0, visibility: 'hidden' }}
              role="dialog"
              aria-label={t('thinkingMenuLabel')}
            >
              <div className={styles.header}>
                <span className={styles.label}>{t('thinkingSwitch')}</span>
                <button
                  ref={switchRef}
                  type="button"
                  role="switch"
                  aria-checked={thinking}
                  aria-label={t('thinkingSwitch')}
                  className={styles.switch}
                  onClick={() => setThinking(!thinking)}
                >
                  <span className={styles.knob} />
                </button>
              </div>
              <div className={styles.section}>
                <div className={styles.effortHeader}>
                  <span className={styles.label}>{t('thinkingEffort')}</span>
                  <span className={styles.current}>{effort}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={1}
                  value={THINKING_EFFORTS.indexOf(effort)}
                  disabled={!thinking}
                  aria-label={t('thinkingEffort')}
                  aria-valuetext={effort}
                  className={styles.slider}
                  onChange={(event) =>
                    setThinkingEffort(THINKING_EFFORTS[Number(event.target.value)] ?? 'high')
                  }
                />
                <div className={styles.scale} aria-hidden>
                  <span>low</span>
                  <span>high</span>
                  <span>max</span>
                </div>
                <p className={styles.hint}>
                  {thinking ? t('thinkingEffortHint') : t('thinkingEffortDisabledHint')}
                </p>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
