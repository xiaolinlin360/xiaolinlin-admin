<template>
  <div class="agent-page">
    <!-- 顶部：标题 + 会话状态 -->
    <header class="page-head">
      <div class="head-left">
        <h2 class="title">
          <el-icon><MagicStick /></el-icon>
          AI 助手
        </h2>
        <p class="desc">用自然语言查文章、改文章。写操作一定会先让你确认。</p>
      </div>
      <div class="head-right">
        <span v-if="rounds > 0" class="rounds">已进行 {{ rounds }} 步</span>
        <el-button :disabled="loading || bubbles.length === 0" @click="reset">新会话</el-button>
      </div>
    </header>

    <!-- 消息区 -->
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
            大肥鱼想执行一个写操作，确认后才会真正落库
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

    <!-- 输入区 -->
    <footer class="composer">
      <div class="composer-inner">
        <el-input
          v-model="input"
          type="textarea"
          :rows="2"
          resize="none"
          placeholder="哦鲸鲸..."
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
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Loading, MagicStick, WarningFilled } from '@element-plus/icons-vue'
import MarkdownRender from 'markstream-vue'
import { agentChat, type AgentMessage, type AgentToolCall } from '@/api/agent'

interface Bubble {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
}

const examples = ['列出我最近写过的文章', '把《测试》的简介改短一点', '找一篇草稿，读给我看']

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

/** 新消息来了滚到底部 */
const toBottom = async () => {
  await nextTick()
  scrollRef.value?.scrollTo({ top: scrollRef.value.scrollHeight, behavior: 'smooth' })
}

/** 真正和后端打交道的地方：发消息、确认写操作，走的都是它 */
const ask = async (payload: { message?: string; allowWrite?: boolean; resumeToolId?: string }) => {
  loading.value = true
  try {
    const res = await agentChat({ ...payload, history: history.value })
    history.value = res.data.history
    rounds.value++

    // 大肥鱼想写库：先把参数摆给用户看
    if (res.data.status === 'approval_required' && res.data.tool) {
      pending.value = res.data.tool
      return
    }

    push({ role: 'assistant', content: res.data.reply || '（大肥鱼没有返回内容）' })
  } catch {
    push({ role: 'system', content: '这次调用失败了，看看后端日志或者大肥鱼 key 配没配。' })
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

const reset = () => {
  if (loading.value) return
  bubbles.value = []
  history.value = []
  pending.value = null
  rounds.value = 0
  ElMessage.success('已开新会话')
}
</script>

<style lang="scss" scoped>
@use '@/style/variables.scss' as *;

.agent-page {
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: $my-bg-page;
}

/* ---------- 顶部 ---------- */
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

  .head-right {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: none;
  }

  .rounds {
    font-size: 12px;
    color: $my-text-sub;
  }
}

/* ---------- 消息区 ---------- */
.chat-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 28px 8px;
}

.chat-inner {
  max-width: 860px;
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
    font-family: var(--el-font-family);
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
    max-width: 860px;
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
