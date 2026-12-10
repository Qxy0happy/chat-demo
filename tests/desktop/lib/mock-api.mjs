import { createServer } from 'node:http'

/**
 * 桌面聊天测试用的本地 mock API：
 * - CORS 预检（回显 Origin，允许前端用到的全部请求头）
 * - GET /models 供设置弹窗校验 API Key
 * - POST /anthropic/v1/messages 按 Anthropic 兼容协议返回 SSE，带明确的慢速延迟
 * 不使用真实 API Key、外网或请求拦截。
 */

export const MOCK_PORT = 8787
export const MOCK_TITLE_PREFIX = 'Mock chat'

const CORS_ALLOW_HEADERS =
  'authorization, x-api-key, anthropic-version, anthropic-beta, content-type'
const ALLOWED_METHODS = 'GET, POST, DELETE, OPTIONS'
const SLOW_MARKER = '[slow]'
/** 慢速请求的每个增量间隔，足够在流结束前点击停止按钮。 */
const SLOW_CHUNK_MULTIPLIER = 3

/** mock 对提问返回的固定文本；测试据此断言完整回复已经到达。 */
export const mockReplyText = (prompt) => `Mock streamed reply for: ${prompt}`

const readBody = async (request) => {
  const chunks = []
  for await (const chunk of request) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

const sendJson = (response, status, body) => {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  })
  response.end(payload)
}

/** 把回复拆成多个小段，逐段延迟下发，让界面上能看到增量。 */
const splitIntoChunks = (text) => {
  const chunks = []
  for (let index = 0; index < text.length; index += 6) {
    chunks.push(text.slice(index, index + 6))
  }
  return chunks
}

const writeEvent = (response, event, data) => {
  response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

const streamReply = async (response, { prompt, titleEnabled, chunkDelayMs }) => {
  const slow = prompt.includes(SLOW_MARKER)
  const chunks = slow
    ? Array.from({ length: 24 }, (_, index) => `slow-chunk-${index + 1} `)
    : splitIntoChunks(mockReplyText(prompt))
  const delay = slow ? chunkDelayMs * SLOW_CHUNK_MULTIPLIER : chunkDelayMs

  let cancelled = false
  let timer
  const wait = (ms) =>
    new Promise((resolve) => {
      timer = setTimeout(resolve, ms)
    })
  response.on('close', () => {
    cancelled = true
    clearTimeout(timer)
  })

  const usage = {
    input_tokens: 12,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    output_tokens: 0,
  }

  response.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  })
  writeEvent(response, 'message_start', {
    type: 'message_start',
    message: {
      id: `msg_mock_${Date.now()}`,
      type: 'message',
      role: 'assistant',
      model: 'deepseek-flash',
      content: [],
      usage,
    },
  })
  await wait(delay)
  if (cancelled) {
    return
  }
  writeEvent(response, 'content_block_start', {
    type: 'content_block_start',
    index: 0,
    content_block: { type: 'text', text: '' },
  })

  for (const chunk of chunks) {
    await wait(delay)
    if (cancelled) {
      return
    }
    writeEvent(response, 'content_block_delta', {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: chunk },
    })
  }

  writeEvent(response, 'content_block_stop', { type: 'content_block_stop', index: 0 })
  // 首轮没有标题时前端带 title.enabled，标题随 message_delta 下发。
  writeEvent(response, 'message_delta', {
    type: 'message_delta',
    delta: {
      stop_reason: 'end_turn',
      ...(titleEnabled ? { title: `${MOCK_TITLE_PREFIX}: ${prompt.slice(0, 24)}` } : {}),
    },
    usage: { ...usage, output_tokens: Math.ceil(mockReplyText(prompt).length / 4) },
  })
  writeEvent(response, 'message_stop', { type: 'message_stop' })
  response.end()
}

/**
 * 启动 mock API。端口被占用时给出明确错误（固定端口与测试构建注入的地址一致）。
 * `requests` 记录收到的请求，测试用它证明预检与模型校验确实发生。
 */
export const startMockApi = async ({ port = MOCK_PORT, chunkDelayMs = 250 } = {}) => {
  const requests = []
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, `http://${request.headers.host ?? '127.0.0.1'}`)
    const origin = request.headers.origin
    response.setHeader('access-control-allow-origin', origin ?? '*')
    response.setHeader('vary', 'Origin')
    response.setHeader('access-control-allow-methods', ALLOWED_METHODS)
    response.setHeader('access-control-allow-headers', CORS_ALLOW_HEADERS)
    const entry = { method: request.method, path: url.pathname, origin: origin ?? null }
    requests.push(entry)

    if (request.method === 'OPTIONS') {
      response.writeHead(204)
      response.end()
      return
    }
    if (request.method === 'GET' && url.pathname === '/models') {
      sendJson(response, 200, { object: 'list', data: [{ id: 'deepseek-flash', object: 'model' }] })
      return
    }
    if (request.method === 'POST' && url.pathname === '/anthropic/v1/messages') {
      let body
      try {
        body = JSON.parse(await readBody(request))
      } catch {
        sendJson(response, 400, { error: { message: 'invalid JSON body' } })
        return
      }
      entry.body = body
      const lastUserMessage = [...(body.messages ?? [])]
        .reverse()
        .find((message) => message.role === 'user')
      const prompt =
        typeof lastUserMessage?.content === 'string'
          ? lastUserMessage.content
          : (lastUserMessage?.content ?? [])
              .filter((block) => block.type === 'text')
              .map((block) => block.text)
              .join('')
      await streamReply(response, {
        prompt,
        titleEnabled: body.title?.enabled === true,
        chunkDelayMs,
      })
      return
    }
    sendJson(response, 404, { error: { message: `unhandled ${request.method} ${url.pathname}` } })
  })

  await new Promise((resolve, reject) => {
    server.once('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        reject(
          new Error(
            `mock API port ${port} is already in use; stop the other process (or GUI test) and retry`
          )
        )
        return
      }
      reject(error)
    })
    server.listen(port, '127.0.0.1', resolve)
  })

  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.()
        server.close(() => resolve())
      }),
  }
}
