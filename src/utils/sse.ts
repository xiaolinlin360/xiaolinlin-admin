/**
 * 读 SSE 流的最小工具。
 *
 * 为什么不用 axios：axios 要把响应体整个收完才交给你，流式等于白做。
 * 为什么不用 EventSource：它只支持 GET，我们的接口是 POST 还要带 body。
 * 所以只能 fetch + 自己读 reader，一行行拆。
 *
 * SSE 的数据长这样（一条消息 = 两行 + 一个空行）：
 *
 *   event: token
 *   data: {"text":"你"}
 *   （空行）
 *
 * 拆的规矩：按「空行」切开就是一条条消息，再在每条里找 event: 和 data: 两行。
 */

/** 收到一条事件时回调：event 是事件名，data 是 JSON 解析后的对象 */
export type SSEHandler = (event: string, data: any) => void

export const readSSE = async (
  url: string,
  body: unknown,
  onEvent: SSEHandler,
  headers: Record<string, string> = {}
) => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })

  if (!res.ok || !res.body) {
    throw new Error(`流式接口返回了 HTTP ${res.status}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = '' // 存「还没收完整」的那一截

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    // stream: true —— 防止一个汉字被切成两半时解码出错
    buffer += decoder.decode(value, { stream: true })
    // 按空行切成一条条消息
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() || '' // 最后一段大概率没收完，留到下一轮再拼
    console.log('2' + chunks)

    for (const chunk of chunks) {
      let event = 'message'
      let data = ''

      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data += line.slice(5).trim()
      }
      console.log(event, data)
      if (!data) continue

      // 后端发的一定是合法 JSON；真解析失败就跳过这一条，别让整个流崩掉
      try {
        onEvent(event, JSON.parse(data))
      } catch {
        console.warn('[sse] 这一条 data 解析失败，跳过：', data)
      }
    }
  }
}
