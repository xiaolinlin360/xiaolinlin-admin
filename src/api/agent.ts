import http, { url } from '@/utils/http'
import { readSSE } from '@/utils/sse'
import { useUserStore } from '@/stores'

interface ToolCall {
  id: string
  name: string
  args: Record<string, unknown>
}

export interface AgentMessage {
  type: 'human' | 'ai' | 'tool' | 'system'
  data: {
    content?: string | null
    tool_calls?: ToolCall[]
    tool_call_id?: string
  }
}

export interface AgentAction extends ToolCall {
  actionId: string
  status: 'pending' | 'succeeded' | 'cancelled' | 'failed' | 'expired'
  result: { ok: boolean; data?: unknown; message?: string } | null
  expiresAt: string
}

export interface ApprovalState {
  actions: AgentAction[]
  pendingActions: AgentAction[]
  canResume: boolean
}

export interface AgentDonePayload extends ApprovalState {
  sessionId: string
  status: 'done' | 'approval_required'
  warning?: string
}

/** 左侧会话列表的一项（后端 GROUP BY 出来的） */
export interface AgentSession {
  session_id: string
  title: string
  total: number
  updated_at: string
}

// 审批只提交服务端生成的操作 ID 和决定。消息历史、参数都由服务端恢复。
export type AgentChatBody =
  | { sessionId?: string; message: string }
  | { sessionId: string; actionId: string; decision: 'approve' | 'reject' }
  | { sessionId: string; retry: true }

type AgentEvent =
  | ['start', { sessionId: string }]
  | ['token', { text: string }]
  | ['step', { id: string; tool: string; args: unknown }]
  | ['result', { id: string; tool: string; summary: string }]
  | ['action', AgentAction]
  | ['approval', { tool: AgentAction }]
  | ['done', AgentDonePayload]
  | ['error', { message: string }]

export const streamChat = (data: AgentChatBody, onEvent: (...event: AgentEvent) => void) => {
  const userStore = useUserStore()
  const handle = (event: string, payload: unknown) => onEvent(...([event, payload] as AgentEvent))
  return readSSE(`${url}/agent/chat/stream`, data, handle, {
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
  return http.post<any, { code: number; message: string; data: ApprovalState & { messages: AgentMessage[] } }>(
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
