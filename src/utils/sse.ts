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
  if (!res.ok || !res.body) throw new Error(`流式接口返回了 HTTP ${res.status}`)

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    // stream: true 必须保留：汉字可能被切在两 chunk 之间
    buffer += decoder.decode(value, { stream: true })

    // 一条消息以空行结尾，找到一个切一个
    let idx: number

    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const raw = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 2)
      console.log(raw)

      const event = /^event:\s*(.+)$/m.exec(raw)?.[1].trim() || 'message'
      const data = /^data:\s*(.+)$/m.exec(raw)?.[1].trim()
      if (!data) continue

      try {
        onEvent(event, JSON.parse(data))
      } catch {
        console.warn('[sse] data 解析失败，跳过：', data)
      }
    }
  }
}
