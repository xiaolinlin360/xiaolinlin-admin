import http from '@/utils/http'

/** 一条会话消息（OpenAI 格式，前端只负责原样存取，不解析结构） */
export interface AgentMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content?: string | null
  tool_calls?: unknown[]
  tool_call_id?: string
}

/** 模型想执行、但被 harness 拦下来的写操作 */
export interface AgentToolCall {
  id: string
  name: string
  args: Record<string, unknown>
}

export interface AgentResult {
  /** done = 正常结束；approval_required = 等确认；max_steps = 轮数到上限 */
  status: 'done' | 'approval_required' | 'max_steps'
  reply: string
  tool: AgentToolCall | null
  history: AgentMessage[]
}

interface AgentRes {
  code: number
  message: string
  data: AgentResult
}

/** 调一次 Agent：message 是这轮的话；确认写操作时传 allowWrite + resumeToolId */
export const agentChat = (data: {
  message?: string
  history?: AgentMessage[]
  allowWrite?: boolean
  resumeToolId?: string
}) => {
  return http.post<any, AgentRes>('/agent/chat', data)
}
