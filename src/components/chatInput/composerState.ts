import { create } from 'zustand'

type ComposerState = { recording: boolean }

/** 输入框录音状态跨消息列表共享，用于在移动端隐藏正文时收起选区浮层。 */
export const useComposerState = create<ComposerState>(() => ({ recording: false }))

export const setComposerRecording = (recording: boolean) => {
  useComposerState.setState({ recording })
}
