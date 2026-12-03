import { ref } from 'vue'

/**
 * 后台布局状态（目前只有「左侧菜单是否收起」）。
 *
 * 做成模块级单例：MenuBar 负责画、IndexView 负责让位，
 * 两边读的是同一个 ref，不用 props 层层传，也不会各存一份。
 * 顺手记到 localStorage，刷新后保持上次的样子。
 */
const KEY = 'menu-collapsed'

const collapsed = ref(localStorage.getItem(KEY) === '1')

export const useLayout = () => {
  /** 显式设置（折叠状态下点带子菜单的项，需要先展开） */
  const setCollapsed = (value: boolean) => {
    collapsed.value = value
    localStorage.setItem(KEY, value ? '1' : '0')
  }

  const toggleCollapsed = () => setCollapsed(!collapsed.value)

  return { collapsed, setCollapsed, toggleCollapsed }
}
