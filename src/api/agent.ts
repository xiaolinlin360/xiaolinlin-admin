import http from '@/utils/http'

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

/** 模型想执行、但被 harness 拦下来的写操作 */
export interface AgentToolCall {
  id: string
  name: string
  args: Record<string, unknown>
}

export interface AgentResult {
  sessionId: string
  /** done = 正常结束；approval_required = 等确认；max_steps = 轮数到上限 */
  status: 'done' | 'approval_required' | 'max_steps'
  reply: string
  tool: AgentToolCall | null
  history: AgentMessage[]
}

/** 左侧会话列表的一项（后端 GROUP BY 出来的） */
export interface AgentSession {
  session_id: string
  title: string
  total: number
  updated_at: string
}

interface AgentRes {
  code: number
  message: string
  data: AgentResult
}

/** 调一次 Agent：message 是这轮的话；确认写操作时传 allowWrite + resumeToolId */
export const agentChat = (data: {
  sessionId?: string
  message?: string
  history?: AgentMessage[]
  allowWrite?: boolean
  resumeToolId?: string
}) => {
  return http.post<any, AgentRes>('/agent/chat', data)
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
