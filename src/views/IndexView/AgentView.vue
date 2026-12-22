<template>
  <div class="agent-page">
    <!-- 左侧：会话列表 -->
    <aside class="sessions">
      <div class="sessions-head">
        <span class="label">会话</span>
        <el-button size="small" :icon="Plus" @click="newSession">新会话</el-button>
      </div>

      <ul class="session-list">
        <li v-if="sessions.length === 0" class="session-empty">还没有对话，右边问一句试试</li>

        <li
          v-for="item in sessions"
          :key="item.session_id"
          class="session-item"
          :class="{ active: item.session_id === sessionId }"
          @click="openSession(item.session_id)">
          <div class="session-main">
            <span class="session-title" :title="item.title">{{ item.title }}</span>
            <span class="session-meta">{{ timeOf(item.updated_at) }} · {{ item.total }} 条</span>
          </div>
          <el-icon
            class="session-del"
            title="删除会话"
            @click.stop="removeSession(item.session_id)">
            <Delete />
          </el-icon>
        </li>
      </ul>
    </aside>

    <!-- 右侧：对话 -->
    <section class="main">
      <header class="page-head">
        <div class="head-left">
          <h2 class="title">
            <el-icon><MagicStick /></el-icon>
            AI 助手
          </h2>
          <p class="desc">查找或修改博客内容。需要确认的操作会逐项列出。</p>
        </div>
        <span v-if="rounds > 0" class="rounds">本轮已进行 {{ rounds }} 步</span>
      </header>

      <div ref="scrollRef" class="chat-body">
        <div class="chat-inner">
          <!-- 空状态：给几个能直接点的例子 -->
          <div v-if="blocks.length === 0" class="empty">
            <p class="empty-title">想让我做点什么？</p>
            <div class="examples">
              <button
                v-for="item in examples"
                :key="item"
                class="example"
                @click="useExample(item)">
                {{ item }}
              </button>
            </div>
          </div>

          <!--
            消息流：严格按「事件到达顺序」渲染。
            连续的工具块会合并成一条可折叠的调用链，
            所以不会出现「回复正文跑到工具调用前面」那种错位。
          -->
          <template v-for="group in groups" :key="group.id">
            <!-- 普通块：用户 / 助手正文 / 系统提示 -->
            <div v-if="!group.tools" class="row" :class="group.blocks[0].kind">
              <MarkdownRender
                v-if="group.blocks[0].kind === 'text'"
                :content="group.blocks[0].content" />
              <p v-else class="plain">{{ group.blocks[0].content }}</p>
            </div>

            <!-- 工具调用链 -->
            <div v-else class="tools-panel">
              <button type="button" class="tools-head" @click="toggleGroup(group.id)">
                <el-icon class="chev" :class="{ open: isGroupOpen(group.id) }">
                  <ArrowRight />
                </el-icon>
                <span class="tools-count">{{ group.blocks.length }} 次工具调用</span>
                <el-icon v-if="groupHasRunning(group.blocks)" class="tools-spin is-loading">
                  <Loading />
                </el-icon>
              </button>

              <div v-show="isGroupOpen(group.id)" class="tools-body">
                <div
                  v-for="b in group.blocks"
                  :key="b.id"
                  class="tool-row"
                  :class="{ expanded: b.expanded }"
                  title="点一下展开完整参数和结果"
                  @click="toggleBlock(b.id)">
                  <el-icon class="tool-state" :class="{ done: !b.running && (!b.status || b.status === 'succeeded') }">
                    <Loading v-if="b.running" class="is-loading" />
                    <WarningFilled v-else-if="b.status && b.status !== 'succeeded'" />
                    <CircleCheck v-else />
                  </el-icon>

                  <div class="tool-main">
                    <!-- 折叠状态：一行名字 + 一行摘要 -->
                    <div class="tool-line">
                      <span class="tool-name">{{ b.tool }}</span>
                      <el-tag v-if="b.status" size="small" :type="statusLabels[b.status].type">
                        {{ statusLabels[b.status].text }}
                      </el-tag>
                      <span v-if="!b.expanded" class="tool-args">{{ b.args }}</span>
                      <el-icon class="tool-chev" :class="{ open: b.expanded }">
                        <ArrowRight />
                      </el-icon>
                    </div>

                    <div v-if="!b.expanded && b.summary" class="tool-summary" :title="b.summary">
                      {{ b.summary }}
                    </div>

                    <!-- 展开状态：完整参数 + 完整结果 -->
                    <template v-if="b.expanded">
                      <div v-if="b.args" class="tool-code">
                        <span class="tool-code-label">参数</span>
                        <pre>{{ prettyJson(b.args) }}</pre>
                      </div>
                      <div v-if="b.summary" class="tool-code">
                        <span class="tool-code-label">结果</span>
                        <pre>{{ prettyJson(b.summary) }}</pre>
                      </div>
                    </template>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <div v-for="action in pending" :key="action.actionId" class="approval">
            <div class="approval-head">
              <el-icon><WarningFilled /></el-icon>
              确认后立即执行这项修改
            </div>
            <div class="approval-tool">{{ action.name }} · {{ new Date(action.expiresAt).toLocaleString() }} 前有效</div>
            <pre class="approval-args">{{ JSON.stringify(action.args, null, 2) }}</pre>
            <div class="approval-actions">
              <el-button :disabled="loading" @click="decide(action, 'reject')">取消</el-button>
              <el-button type="primary" :disabled="loading" @click="decide(action, 'approve')">
                确认执行
              </el-button>
            </div>
          </div>
          <div v-if="needsReload" class="approval">
            暂时无法确认最新进度，请重新加载会话。
            <el-button :disabled="loading" @click="openSession(sessionId)">重新加载</el-button>
          </div>
          <div v-else-if="canResume && !loading" class="approval">
            AI 回复已中断，已完成的操作会保留。
            <el-button @click="ask({ sessionId, retry: true })">继续生成回复</el-button>
          </div>

          <div v-if="loading" class="thinking">
            <el-icon class="is-loading"><Loading /></el-icon>
            思考中…
          </div>
        </div>
      </div>

      <footer class="composer">
        <div class="composer-inner">
          <el-input
            v-model="input"
            type="textarea"
            :rows="2"
            resize="none"
            :placeholder="pending.length ? '请先确认或取消待处理的操作' : '比如，把《测试》的简介改短一点，然后发布'"
            :disabled="blocked"
            @keydown.enter.exact.prevent="send" />
          <div class="composer-foot">
            <span class="hint">Enter 发送 · Shift + Enter 换行</span>
            <el-button type="primary" :loading="loading" :disabled="blocked || !input.trim()" @click="send">
              发送
            </el-button>
          </div>
        </div>
      </footer>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  ArrowRight,
  CircleCheck,
  Delete,
  Loading,
  MagicStick,
  Plus,
  WarningFilled,
} from '@element-plus/icons-vue'
import MarkdownRender from 'markstream-vue'
import { useUserStore } from '@/stores'
import {
  deleteSession,
  getSessionMessages,
  listSessions,
  streamChat,
  type AgentAction,
  type AgentChatBody,
  type AgentDonePayload,
  type ApprovalState,
  type AgentSession,
} from '@/api/agent'

/**
 * 一条对话里的「块」。
 *
 * 以前是「一个 assistant 气泡 + 一堆 system 气泡」，
 * 结果文字永远写在最先创建的那个气泡里、工具提示追加到末尾，顺序就乱了。
 * 现在改成：来什么事件就往后加什么块，顺序天然正确。
 */
interface Block {
  id: string
  /** user = 你的话；text = 模型正文；system = 系统提示；tool = 一次工具调用 */
  kind: 'user' | 'text' | 'system' | 'tool'
  /** user / text / system 的正文；tool 用不到 */
  content: string
  // 下面三个只有 tool 用
  callId?: string
  tool?: string
  args?: string
  summary?: string
  running?: boolean
  status?: AgentAction['status']
  actionId?: string
  /** 这一行是否被点开（展开后显示完整参数和完整结果） */
  expanded?: boolean
}

/** 渲染用的分组：连续的工具块合并成一个可折叠的链 */
interface Group {
  id: string
  tools: boolean
  blocks: Block[]
}

const examples = ['列出我最近写过的文章', '把《测试》的简介改短一点', '找一篇草稿，读给我看']

const sessions = ref<AgentSession[]>([])
const sessionId = ref('') // 当前会话，空表示还没开始
const blocks = ref<Block[]>([])
const pending = ref<AgentAction[]>([])
const canResume = ref(false)
const needsReload = ref(false)
const sessionKey = `blog.agent.sessionId.${useUserStore().userData.id ?? 'current'}`
const statusLabels = {
  pending: { text: '待确认', type: 'warning' },
  succeeded: { text: '执行成功', type: 'success' },
  cancelled: { text: '已取消', type: 'info' },
  expired: { text: '已过期', type: 'info' },
  failed: { text: '执行失败', type: 'danger' },
} as const
const input = ref('')
const loading = ref(false)
const rounds = ref(0)
const scrollRef = ref<HTMLElement>()

/** 被用户手动折叠起来的工具链 id（默认展开） */
const closedGroups = ref<string[]>([])

const blocked = computed(
  () => loading.value || pending.value.length > 0 || needsReload.value || canResume.value
)

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

const addBlock = (block: Omit<Block, 'id'>) => {
  blocks.value.push({ id: makeId(), ...block })
}

/**
 * 流式文字：末尾已经是正文块就接着写，否则新开一块。
 * 这一句是「顺序正确」的关键 —— 文字不会穿越到工具调用前面去。
 */
const appendText = (piece: string) => {
  const last = blocks.value[blocks.value.length - 1]
  if (last && last.kind === 'text') last.content += piece
  else addBlock({ kind: 'text', content: piece })
}

/** 工具开始调用：加一个「运行中」的块 */
const startTool = (data: { id: string; tool: string; args: unknown }) => {
  addBlock({
    kind: 'tool',
    content: '',
    callId: data.id,
    tool: data.tool || 'tool',
    args: JSON.stringify(data.args ?? {}),
    running: true,
  })
}

/** 工具返回：按 callId 找回那块，补上结果 */
const finishTool = (data: { id?: string; tool?: string; summary?: string | null }) => {
  const target = [...blocks.value].reverse().find((b) => b.kind === 'tool' && b.callId === data.id)
  if (target) {
    target.running = false
    target.summary = String(data.summary || '')
  } else {
    addBlock({
      kind: 'tool',
      content: '',
      callId: data.id,
      tool: data.tool || 'tool',
      summary: String(data.summary || ''),
      running: false,
    })
  }
}

/** 把块列表压成「普通块 / 工具链」两种分组，供模板渲染 */
const groups = computed<Group[]>(() => {
  const out: Group[] = []
  for (const block of blocks.value) {
    if (block.kind === 'tool') {
      const last = out[out.length - 1]
      if (last && last.tools) last.blocks.push(block)
      else out.push({ id: block.id, tools: true, blocks: [block] })
    } else {
      out.push({ id: block.id, tools: false, blocks: [block] })
    }
  }
  return out
})

const isGroupOpen = (id: string) => !closedGroups.value.includes(id)

const toggleGroup = (id: string) => {
  closedGroups.value = isGroupOpen(id)
    ? [...closedGroups.value, id]
    : closedGroups.value.filter((item) => item !== id)
}

const groupHasRunning = (list: Block[]) => list.some((item) => item.running)

/** 点一下工具行：展开/收起这一行的完整内容 */
const toggleBlock = (id: string) => {
  const block = blocks.value.find((b) => b.id === id)
  if (block) block.expanded = !block.expanded
}

/**
 * 把存的紧凑 JSON 排版成好读的样子。
 * 有些 summary 不是 JSON（比如「等待你确认后才会执行」），解析失败就原样返回。
 */
const prettyJson = (text?: string) => {
  if (!text) return ''
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

/** 会话列表里的时间：今天只显示时分，其它显示月日 */
const timeOf = (value: string) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const sameDay = date.toDateString() === now.toDateString()
  return sameDay
    ? `${pad(date.getHours())}:${pad(date.getMinutes())}`
    : `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const toBottom = async () => {
  await nextTick()
  scrollRef.value?.scrollTo({ top: scrollRef.value.scrollHeight, behavior: 'smooth' })
}

/** 拉会话列表（每次聊完都刷一下，标题和排序会跟着变） */
const loadSessions = async () => {
  try {
    const res = await listSessions()
    sessions.value = res.data.sessions
  } catch {
    // http 拦截器已经弹过提示了，这里静默
  }
}

function applyAction(action: AgentAction) {
  const target = blocks.value.find(b => b.actionId === action.actionId) ??
    blocks.value.find(b => b.kind === 'tool' && b.callId === action.id && !b.actionId)
  if (!target) return
  target.actionId = action.actionId
  target.running = false
  target.status = action.status
  target.tool = action.name
  target.summary = action.result?.message ?? (action.result
    ? JSON.stringify(action.result)
    : statusLabels[action.status].text)
}

function applyState(data: ApprovalState) {
  pending.value = data.pendingActions
  canResume.value = data.canResume
  needsReload.value = false
  data.actions.forEach(applyAction)
}

function selectSession(id: string) {
  sessionId.value = id
  if (id) sessionStorage.setItem(sessionKey, id)
  else sessionStorage.removeItem(sessionKey)
}

async function restore(id: string) {
  const { data } = await getSessionMessages(id)
  selectSession(id)
  rounds.value = 0
  closedGroups.value = []
  blocks.value = []
  for (const { type, data: msg } of data.messages) {
    if (type === 'human') addBlock({ kind: 'user', content: msg.content ?? '' })
    if (type === 'ai') {
      if (msg.content) addBlock({ kind: 'text', content: msg.content })
      for (const call of msg.tool_calls ?? []) {
        addBlock({
          kind: 'tool', content: '', callId: call.id, tool: call.name,
          args: JSON.stringify(call.args), running: false,
        })
      }
    }
    if (type === 'tool') finishTool({ id: msg.tool_call_id, summary: msg.content })
  }
  applyState(data)
  await toBottom()
}

const openSession = async (id: string) => {
  if (loading.value) return
  loading.value = true
  try {
    await restore(id)
  } catch {
    if (sessionId.value === id) {
      pending.value = []
      needsReload.value = true
    }
  } finally {
    loading.value = false
  }
}

const newSession = () => {
  if (loading.value) return
  selectSession('')
  blocks.value = []
  pending.value = []
  canResume.value = false
  needsReload.value = false
  rounds.value = 0
  closedGroups.value = []
}

const removeSession = async (id: string) => {
  if (loading.value) return
  try {
    await ElMessageBox.confirm('删掉这次对话？记录不可恢复。', '提示', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }

  try {
    if (loading.value) return
    await deleteSession(id)
    ElMessage.success('已删除')
    if (id === sessionId.value) newSession()
    await loadSessions()
  } catch {
    // 拦截器已提示
  }
}

function finishTurn(data: AgentDonePayload) {
  applyState(data)
  if (data.warning && !data.canResume) addBlock({ kind: 'system', content: data.warning })
  rounds.value++
}

async function ask(payload: AgentChatBody) {
  if (loading.value) return
  loading.value = true
  let done = false
  try {
    await streamChat(payload, (event, data) => {
      if (event === 'start') selectSession(data.sessionId)
      if (event === 'token') appendText(data.text)
      if (event === 'step') startTool(data)
      if (event === 'result') finishTool(data)
      if (event === 'action') {
        applyAction(data)
        pending.value = pending.value.filter(a => a.actionId !== data.actionId)
      }
      if (event === 'error') throw new Error(data.message)
      if (event === 'done') {
        finishTurn(data)
        done = true
      }
      toBottom()
    })
    if (!done) throw new Error('连接中断')
  } catch (err) {
    // 请求可能已经提交。只从服务端恢复审批，绝不根据网络错误重建确认按钮。
    pending.value = []
    if (sessionId.value) {
      try {
        await restore(sessionId.value)
      } catch {
        needsReload.value = true
      }
    }
    addBlock({ kind: 'system', content: err instanceof Error ? err.message : '请求失败' })
  } finally {
    loading.value = false
    toBottom()
    await loadSessions()
  }
}

const send = () => {
  const text = input.value.trim()
  if (!text || blocked.value) return
  input.value = ''
  addBlock({ kind: 'user', content: text })
  ask({ message: text, sessionId: sessionId.value || undefined })
}

const useExample = (text: string) => {
  input.value = text
  send()
}

const decide = (action: AgentAction, decision: 'approve' | 'reject') =>
  ask({ sessionId: sessionId.value, actionId: action.actionId, decision })

onMounted(async () => {
  const id = sessionStorage.getItem(sessionKey)
  if (id) {
    selectSession(id)
    await openSession(id)
  }
  await loadSessions()
})
</script>

<style lang="scss" scoped>
@use '@/style/variables.scss' as *;

.agent-page {
  height: 100%;
  display: flex;
  background-color: $my-bg-page;
}

/* ---------- 左侧会话列表 ---------- */
.sessions {
  width: 220px;
  flex: none;
  display: flex;
  flex-direction: column;
  border-right: 1px solid $my-border-color;

  .sessions-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 14px 10px;

    .label {
      font-size: 13px;
      font-weight: 600;
      color: $my-text-sub;
    }
  }

  .session-list {
    flex: 1;
    overflow-y: auto;
    list-style: none;
    margin: 0;
    padding: 0 8px 12px;
  }

  .session-empty {
    padding: 20px 8px;
    font-size: 12px;
    line-height: 1.7;
    color: $my-text-sub;
  }

  .session-item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 8px;
    cursor: pointer;
    transition: background-color 0.2s;

    & + .session-item {
      margin-top: 2px;
    }

    &:hover {
      background-color: $my-bg-hover;

      .session-del {
        opacity: 1;
      }
    }

    /* 当前会话：和左侧主菜单同一套高亮语言 */
    &.active {
      background-color: var(--el-color-primary-light-9);

      .session-title {
        color: var(--el-color-primary);
      }
    }

    .session-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .session-title {
      font-size: 13px;
      color: $my-text-main;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .session-meta {
      font-size: 11px;
      color: $my-text-sub;
    }

    .session-del {
      flex: none;
      font-size: 13px;
      color: $my-text-sub;
      opacity: 0;
      transition: opacity 0.2s;

      &:hover {
        color: var(--el-color-danger);
      }
    }
  }
}

/* ---------- 右侧对话区 ---------- */
.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.page-head {
  flex: none;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 28px 16px;
  border-bottom: 1px solid $my-border-color;

  .title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 18px;
    font-weight: 600;
    color: $my-text-main;
  }

  .desc {
    margin-top: 6px;
    font-size: 12.5px;
    color: $my-text-sub;
  }

  .rounds {
    flex: none;
    font-size: 12px;
    color: $my-text-sub;
  }
}

.chat-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 28px 8px;
}

.chat-inner {
  max-width: 820px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.empty {
  margin-top: 8vh;
  text-align: center;

  .empty-title {
    font-size: 14px;
    color: $my-text-sub;
  }

  .examples {
    margin-top: 18px;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }

  .example {
    padding: 8px 14px;
    border: 1px solid $my-border-color;
    border-radius: 999px;
    background-color: $my-bg-card;
    font-size: 13px;
    color: $my-text-main;
    cursor: pointer;
    transition: all 0.2s;

    &:hover {
      border-color: var(--el-color-primary);
      color: var(--el-color-primary);
    }
  }
}

/* ---------- 消息块 ---------- */
.row {
  font-size: 14px;
  line-height: 1.75;

  /* 用户：靠右的淡蓝气泡 */
  &.user {
    align-self: flex-end;
    max-width: 76%;

    .plain {
      padding: 10px 14px;
      border-radius: 12px 12px 2px 12px;
      background-color: var(--el-color-primary-light-9);
      color: $my-text-main;
      white-space: pre-wrap;
      word-break: break-word;
    }
  }

  /* 助手正文：整段 markdown，不加气泡，读起来更像文档 */
  &.text {
    :deep(p) {
      margin: 0 0 10px;
    }

    :deep(p:last-child) {
      margin-bottom: 0;
    }

    :deep(pre) {
      padding: 12px 14px;
      border-radius: 8px;
      background-color: $my-bg-hover;
      overflow-x: auto;
      font-size: 12.5px;
    }

    :deep(code) {
      font-size: 12.5px;
    }

    :deep(ul),
    :deep(ol) {
      padding-left: 20px;
    }

    :deep(table) {
      border-collapse: collapse;

      th,
      td {
        border: 1px solid $my-border-color;
        padding: 6px 10px;
      }
    }
  }

  /* 系统提示：居中的小灰字 */
  &.system {
    align-self: center;

    .plain {
      font-size: 12px;
      color: $my-text-sub;
      background-color: $my-bg-hover;
      padding: 4px 12px;
      border-radius: 999px;
    }
  }
}

/* ---------- 工具调用链（可折叠） ---------- */
.tools-panel {
  align-self: stretch;
  border: 1px solid $my-border-color;
  border-radius: 10px;
  background-color: $my-bg-card;
  overflow: hidden;
}

.tools-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 12px;
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 12.5px;
  color: $my-text-sub;
  text-align: left;
  transition: background-color 0.2s;

  &:hover {
    background-color: $my-bg-hover;
  }

  .chev {
    font-size: 12px;
    transition: transform 0.2s;

    &.open {
      transform: rotate(90deg);
    }
  }

  .tools-count {
    flex: 1;
  }

  .tools-spin {
    font-size: 13px;
    color: var(--el-color-primary);
  }
}

.tools-body {
  padding: 2px 12px 10px;
  border-top: 1px dashed $my-border-color;
}

.tool-row {
  display: flex;
  gap: 8px;
  margin: 0 -6px;
  padding: 7px 6px;
  border-radius: 6px;
  font-size: 12.5px;
  cursor: pointer;
  transition: background-color 0.15s;

  &:hover {
    background-color: $my-bg-hover;
  }

  &.expanded {
    background-color: $my-bg-hover;
  }

  & + .tool-row {
    border-top: 1px dashed $my-border-color;
  }
}

.tool-state {
  flex: none;
  margin-top: 2px;
  font-size: 13px;
  color: $my-text-sub;

  &.done {
    color: var(--el-color-success);
  }
}

.tool-main {
  flex: 1;
  min-width: 0;
}

.tool-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;

  .tool-name {
    flex: none;
    font-weight: 600;
    color: $my-text-main;
  }

  .tool-args {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: $my-text-sub;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11.5px;
  }
}

.tool-summary {
  margin-top: 3px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: $my-text-sub;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  opacity: 0.85;
}

/* 每行右侧的小箭头：展开了就转 90 度 */
.tool-chev {
  flex: none;
  margin-left: auto;
  font-size: 11px;
  color: $my-text-sub;
  transition: transform 0.2s;

  &.open {
    transform: rotate(90deg);
  }
}

/* 展开后的参数 / 结果代码块 */
.tool-code {
  margin-top: 8px;

  & + .tool-code {
    margin-top: 6px;
  }

  .tool-code-label {
    display: inline-block;
    margin-bottom: 4px;
    font-size: 11px;
    color: $my-text-sub;
    opacity: 0.8;
  }

  pre {
    margin: 0;
    max-height: 240px;
    overflow: auto;
    padding: 8px 10px;
    border: 1px solid $my-border-color;
    border-radius: 6px;
    background-color: $my-bg-card;
    color: $my-text-main;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11.5px;
    line-height: 1.6;
    white-space: pre-wrap;
    word-break: break-word;
  }
}

/* ---------- 审批卡片 ---------- */
.approval {
  border: 1px solid var(--el-color-warning);
  border-radius: 10px;
  background-color: var(--el-color-warning-light-9);
  padding: 14px 16px;

  .approval-head {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--el-color-warning);
  }

  .approval-tool {
    margin-top: 10px;
    font-size: 13px;
    color: $my-text-main;
  }

  .approval-args {
    margin-top: 8px;
    max-height: 220px;
    overflow: auto;
    padding: 10px 12px;
    border-radius: 8px;
    background-color: $my-bg-card;
    border: 1px solid $my-border-color;
    font-size: 12px;
    line-height: 1.6;
    color: $my-text-main;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .approval-actions {
    margin-top: 12px;
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
}

.thinking {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: $my-text-sub;
}

/* ---------- 输入区 ---------- */
.composer {
  flex: none;
  padding: 12px 28px 20px;
  border-top: 1px solid $my-border-color;

  .composer-inner {
    max-width: 820px;
    margin: 0 auto;
  }

  .composer-foot {
    margin-top: 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .hint {
    font-size: 12px;
    color: $my-text-sub;
  }
}
</style>
