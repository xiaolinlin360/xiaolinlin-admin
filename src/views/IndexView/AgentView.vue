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
          <el-icon class="session-del" title="删除会话" @click.stop="removeSession(item.session_id)">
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
          <p class="desc">用自然语言查文章、改文章。写操作一定会先让你确认。</p>
        </div>
        <span v-if="rounds > 0" class="rounds">本轮已进行 {{ rounds }} 步</span>
      </header>

      <div ref="scrollRef" class="chat-body">
        <div class="chat-inner">
          <!-- 空状态：给几个能直接点的例子 -->
          <div v-if="bubbles.length === 0" class="empty">
            <p class="empty-title">想让我做点什么？</p>
            <div class="examples">
              <button v-for="item in examples" :key="item" class="example" @click="useExample(item)">
                {{ item }}
              </button>
            </div>
          </div>

          <!-- 消息流 -->
          <div v-for="item in bubbles" :key="item.id" class="bubble" :class="item.role">
            <div v-if="item.role === 'assistant'" class="assistant-body">
              <MarkdownRender :content="item.content" />
            </div>
            <p v-else class="plain">{{ item.content }}</p>
          </div>

          <!-- 待确认的写操作 -->
          <div v-if="pending" class="approval">
            <div class="approval-head">
              <el-icon><WarningFilled /></el-icon>
              模型想执行一个写操作，确认后才会真正落库
            </div>
            <div class="approval-tool">{{ pending.name }}</div>
            <pre class="approval-args">{{ prettyArgs }}</pre>
            <div class="approval-actions">
              <el-button @click="cancelApprove">取消</el-button>
              <el-button type="primary" :loading="loading" @click="approve">确认执行</el-button>
            </div>
          </div>

          <div v-if="loading && !pending" class="thinking">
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
            placeholder="比如：把《测试》的简介改短一点，然后发布"
            :disabled="loading"
            @keydown.enter.exact.prevent="send" />
          <div class="composer-foot">
            <span class="hint">Enter 发送 · Shift + Enter 换行</span>
            <el-button type="primary" :loading="loading" :disabled="!input.trim()" @click="send">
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
import { Delete, Loading, MagicStick, Plus, WarningFilled } from '@element-plus/icons-vue'
import MarkdownRender from 'markstream-vue'
import {
  agentChat,
  deleteSession,
  getSessionMessages,
  listSessions,
  type AgentMessage,
  type AgentSession,
  type AgentToolCall,
} from '@/api/agent'

interface Bubble {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
}

const examples = ['列出我最近写过的文章', '把《测试》的简介改短一点', '找一篇草稿，读给我看']

const sessions = ref<AgentSession[]>([])
const sessionId = ref('') // 当前会话，空表示还没开始
const bubbles = ref<Bubble[]>([])
const history = ref<AgentMessage[]>([]) // 后端回传的原始历史，原样存、原样发
const pending = ref<AgentToolCall | null>(null) // 等着确认的写操作
const input = ref('')
const loading = ref(false)
const rounds = ref(0)
const scrollRef = ref<HTMLElement>()

const prettyArgs = computed(() => JSON.stringify(pending.value?.args ?? {}, null, 2))

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

const push = (bubble: Omit<Bubble, 'id'>) => {
  bubbles.value.push({ id: makeId(), ...bubble })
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

/** 切到某个历史会话：重建气泡 + history */
const openSession = async (id: string) => {
  if (loading.value || id === sessionId.value) return
  try {
    const res = await getSessionMessages(id)
    const messages = res.data.messages

    sessionId.value = id
    history.value = messages
    rounds.value = 0
    pending.value = null
    bubbles.value = messages
      .filter((msg) => (msg.type === 'human' || msg.type === 'ai') && msg.data?.content)
      .map((msg) => ({
        id: makeId(),
        role: msg.type === 'human' ? 'user' : 'assistant',
        content: msg.data.content as string,
      }))
    toBottom()
  } catch {
    ElMessage.error('加载会话失败')
  }
}

/** 新会话：清空当前状态，send 时会由后端生成 sessionId */
const newSession = () => {
  if (loading.value) return
  sessionId.value = ''
  bubbles.value = []
  history.value = []
  pending.value = null
  rounds.value = 0
}

const removeSession = async (id: string) => {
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
    await deleteSession(id)
    ElMessage.success('已删除')
    if (id === sessionId.value) newSession()
    await loadSessions()
  } catch {
    // 拦截器已提示
  }
}

/** 真正和后端打交道的地方：发消息、确认写操作，走的都是它 */
const ask = async (payload: { message?: string; allowWrite?: boolean; resumeToolId?: string }) => {
  loading.value = true
  try {
    const res = await agentChat({ ...payload, sessionId: sessionId.value, history: history.value })
    sessionId.value = res.data.sessionId
    history.value = res.data.history
    rounds.value++

    // 模型想写库：先把参数摆给用户看
    if (res.data.status === 'approval_required' && res.data.tool) {
      pending.value = res.data.tool
      await loadSessions()
      return
    }

    push({ role: 'assistant', content: res.data.reply || '（模型没有返回内容）' })
    await loadSessions()
  } catch {
    push({ role: 'system', content: '这次调用失败了，看看后端日志或者模型 key 配没配。' })
  } finally {
    loading.value = false
    toBottom()
  }
}

const send = () => {
  const text = input.value.trim()
  if (!text || loading.value) return
  input.value = ''
  push({ role: 'user', content: text })
  toBottom()
  ask({ message: text })
}

const useExample = (text: string) => {
  input.value = text
  send()
}

/** 确认写操作：带着 resumeToolId 回去，后端不会再调一次模型 */
const approve = async () => {
  const tool = pending.value
  if (!tool) return
  pending.value = null
  push({ role: 'system', content: `已确认执行 ${tool.name}` })
  await ask({ allowWrite: true, resumeToolId: tool.id })
}

const cancelApprove = () => {
  pending.value = null
  push({ role: 'system', content: '已取消，数据库没有改动。' })
  toBottom()
}

onMounted(loadSessions)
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

.bubble {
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

  /* 助手：整段 markdown，不加气泡，读起来更像文档 */
  &.assistant .assistant-body {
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
