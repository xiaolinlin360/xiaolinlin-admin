import http, { url } from '@/utils/http'
import { readSSE } from '@/utils/sse'
import { useUserStore } from '@/stores'

/**
 * 一条会话消息：LangChain 的 stored 形状，前端只负责原样存取、不解析。
 * type 是 human / ai / tool / system，正文在 data.content 里。
 */
export interface AgentMessage {
  type: 'human' | 'ai' | 'tool' | 'system'
  data: {
    content?: string | null
    tool_calls?: unknown[]
    tool_call_id?: string
  }
}

/** 模型想执行、但被后端拦下来等确认的写操作 */
export interface AgentToolCall {
  id: string
  name: string
  args: Record<string, unknown>
}

/** done 事件带回来的东西（整个流跑完后前端用它对齐状态） */
export interface AgentDonePayload {
  sessionId: string
  /** done = 跑完了；approval_required = 停在等你确认 */
  status: 'done' | 'approval_required'
  reply: string
  history: AgentMessage[]
}

/** 左侧会话列表的一项（后端 GROUP BY 出来的） */
export interface AgentSession {
  session_id: string
  title: string
  total: number
  updated_at: string
}

/** streamChat 的一次请求参数 */
export interface AgentChatBody {
  sessionId?: string
  message?: string
  history?: AgentMessage[]
  /** 确认写操作：先把这个调用真正执行掉，再继续聊 */
  resumeToolId?: string
  /** 取消写操作：用一条「没执行」的结果把它关掉 */
  cancelToolId?: string
}

/**
 * 和 AI 助手对话（SSE 流式）。
 *
 * **不走 axios**：axios 会把响应体收完才交给你，流式就没意义了。
 * 这里用 fetch 读流，见 utils/sse.ts。
 *
 * onEvent 会依次收到这些事件：
 *   start      { sessionId }
 *   token      { text }
 *   step       { id, tool, args }
 *   result     { id, tool, summary }
 *   approval   { tool: { id, name, args } }
 *   done       AgentDonePayload
 *   error      { message }
 */
export const streamChat = (
  data: AgentChatBody,
  onEvent: (event: string, payload: any) => void
) => {
  const userStore = useUserStore()
  return readSSE(`${url}/agent/chat/stream`, data, onEvent, {
    Authorization: userStore.token,
  })
}

/** 会话列表：谁聊过、聊了几条、最后一次是什么时候 */
export const listSessions = () => {
  return http.post<any, { code: number; message: string; data: { sessions: AgentSession[] } }>(
    '/agent/sessions'
  )
}

/** 某个会话的全部消息，用来切回去继续聊 */
export const getSessionMessages = (sessionId: string) => {
  return http.post<any, { code: number; message: string; data: { messages: AgentMessage[] } }>(
    '/agent/messages',
    { sessionId }
  )
}

/** 删掉一次对话 */
export const deleteSession = (sessionId: string) => {
  return http.post<any, { code: number; message: string; data: { deleted: number } }>(
    '/agent/deleteSession',
    { sessionId }
  )
}
