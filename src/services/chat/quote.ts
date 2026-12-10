/** 把聊天正文的纯文本选区转成 Markdown 引述块；空行写成 `>`，末尾留一个空行。 */
export const formatQuote = (text: string): string => {
  const lines = text.replace(/\r\n?/g, '\n').trim().split('\n')
  return `${lines.map((line) => (line.trim() === '' ? '>' : `> ${line}`)).join('\n')}\n\n`
}

type QuoteCommand = {
  id: number
  sessionId: string | null
  /** 已格式化的引述块 */
  text: string
}

let nextId = 0
let pending: QuoteCommand | null = null
const listeners = new Set<(command: QuoteCommand) => void>()

/** 记录一次“选中追问”命令，由当前会话的输入框消费。 */
export const quoteSelection = (sessionId: string | null, text: string) => {
  const command = { id: (nextId += 1), sessionId, text: formatQuote(text) }
  pending = command
  for (const listener of listeners) {
    listener(command)
  }
}

/**
 * 订阅命令。挂载时立即投递尚未消费的命令，覆盖切换会话或组件重挂载；
 * 消费方按 sessionId 过滤，不匹配时保留命令等待对应输入框。
 */
export const subscribeQuoteCommands = (listener: (command: QuoteCommand) => void) => {
  listeners.add(listener)
  if (pending) {
    listener(pending)
  }
  return () => {
    listeners.delete(listener)
  }
}

/** 只清除匹配 id 的命令，避免旧的消费方误删新命令。 */
export const consumeQuoteCommand = (id: number) => {
  if (pending?.id === id) {
    pending = null
  }
}
