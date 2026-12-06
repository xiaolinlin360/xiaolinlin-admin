import { computed, ref, watch } from 'vue'
import { useWindowSize } from '@vueuse/core'

/**
 * 后台布局状态（目前只有「左侧菜单是否收起」）。
 *
 * 两种来源要分开：
 *   - preference：用户手动点的，写 localStorage，刷新后保持；
 *   - narrow：窗口太窄时自动收起，不写 localStorage（不然会把用户的偏好写坏）。
 * 实际呈现 = 窄屏就收起，除非用户在窄屏下临时点开。
 */
const KEY = 'menu-collapsed'
const NARROW_WIDTH = 1100

const preference = ref(localStorage.getItem(KEY) === '1')

/** 窄屏下用户临时点开的标记，窗口尺寸一变就作废 */
const override = ref(false)

const { width } = useWindowSize()
const narrow = computed(() => width.value > 0 && width.value < NARROW_WIDTH)
const collapsed = computed(() => (narrow.value ? !override.value : preference.value))

// 只要窗口跨过阈值（变窄或变宽），临时状态就清掉，重新按规则来
watch(narrow, () => {
  override.value = false
})

export const useLayout = () => {
  /** 显式设置（折叠状态下点带子菜单的项，需要先展开） */
  const setCollapsed = (value: boolean) => {
    if (narrow.value) {
      // 窄屏下的展开/收起只是临时的，别覆盖用户偏好
      override.value = !value
      return
    }
    preference.value = value
    localStorage.setItem(KEY, value ? '1' : '0')
  }

  const toggleCollapsed = () => setCollapsed(!collapsed.value)

  return { collapsed, narrow, setCollapsed, toggleCollapsed }
}
