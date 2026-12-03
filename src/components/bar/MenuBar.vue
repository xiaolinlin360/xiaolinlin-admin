<template>
  <aside class="menu-bar" :class="{ collapsed }">
    <!-- 顶部：收起时只剩一个小 logo，右边是收起/展开按钮 -->
    <div class="menu-head">
      <el-tooltip :content="collapsed ? '展开菜单' : '收起菜单'" placement="right">
        <button class="toggle-btn" type="button" @click="toggleCollapsed">
          <el-icon>
            <Expand v-if="collapsed" />
            <Fold v-else />
          </el-icon>
        </button>
      </el-tooltip>
    </div>

    <ul class="menu-list">
      <li v-for="item in menuList" :key="item.path">
        <!-- 一级菜单：收起时只留图标，用 tooltip 补名字 -->
        <div
          class="menu-item"
          :class="{ active: currentPath === item.path }"
          @click="handleMenuClick(item)">
          <el-icon class="menu-icon" :size="18">
            <component :is="item.icon" />
          </el-icon>
          <template v-if="!collapsed">
            <span class="menu-title">{{ item.name }}</span>
            <el-icon v-if="item.children" class="menu-arrow" :class="{ open: isOpen(item) }">
              <ArrowDown />
            </el-icon>
          </template>
        </div>

        <!-- 二级菜单：收起时整组不显示 -->
        <ul v-if="item.children && !collapsed" v-show="isOpen(item)" class="sub-list">
          <li
            v-for="child in item.children"
            :key="child.path"
            class="menu-item sub-item"
            :class="{ active: currentPath === child.path }"
            @click="router.push(child.path)">
            <el-icon class="menu-icon" :size="15">
              <component :is="child.icon" />
            </el-icon>
            <span class="menu-title">{{ child.name }}</span>
          </li>
        </ul>
      </li>
    </ul>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  HomeFilled,
  Folder,
  Document,
  Camera,
  EditPen,
  Grid,
  Setting,
  User,
  Lock,
  UserFilled,
  ArrowDown,
  Expand,
  Fold,
  MagicStick,
} from '@element-plus/icons-vue'
import { useLayout } from '@/composables/useLayout'

// 定义菜单数据结构：有 children 就是可展开的父菜单
interface MenuItem {
  name: string
  path: string
  icon: any
  children?: MenuItem[]
}

// 菜单配置
const menuList: MenuItem[] = [
  { name: '总览', path: '/OverviewView', icon: HomeFilled },
  { name: '本地文件', path: '/files', icon: Folder },
  { name: '博客文章', path: '/blog', icon: Document },
  { name: '摄影图库', path: '/gallery', icon: Camera },
  { name: '随笔随记', path: '/notes', icon: EditPen },
  { name: '资源分享', path: '/resources', icon: Grid },
  { name: 'AI 助手', path: '/agent', icon: MagicStick },
  {
    name: '设置',
    path: '/settings',
    icon: Setting,
    children: [
      { name: '个人主页', path: '/settings/profile', icon: User },
      { name: '密码与绑定', path: '/settings/security', icon: Lock },
      { name: '用户管理', path: '/settings/users', icon: UserFilled },
    ],
  },
]

const route = useRoute()
const router = useRouter()
const { collapsed, setCollapsed, toggleCollapsed } = useLayout()

// 当前激活的路由路径
const currentPath = computed(() => route.path)

// 当前展开的父菜单（存它的 path）
const opened = ref('')

// 进入子页面时自动展开对应的父菜单
watch(
  () => route.path,
  (path) => {
    const parent = menuList.find((item) => item.children?.some((child) => child.path === path))
    if (parent) opened.value = parent.path
  },
  { immediate: true }
)

const isOpen = (item: MenuItem) => opened.value === item.path

// 点一级菜单：有子菜单就展开/收起，没有就跳转
const handleMenuClick = (item: MenuItem) => {
  if (item.children) {
    // 收起状态下点它，先把侧栏展开再打开这一组，不然用户看不到子项
    if (collapsed.value) {
      setCollapsed(false)
      opened.value = item.path
      return
    }
    opened.value = isOpen(item) ? '' : item.path
    return
  }
  router.push(item.path)
}
</script>

<style scoped lang="scss">
.menu-bar {
  width: 220px;
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: $my-bg-page;
  border-right: 1px solid $my-border-color;
  padding: 12px;
  box-sizing: border-box;
  overflow-y: auto;
  transition:
    width 0.2s ease,
    background-color 0.3s,
    border-color 0.3s;

  // 隐藏滚动条
  &::-webkit-scrollbar {
    display: none;
  }

  // 收起：只留一列图标
  &.collapsed {
    width: 64px;
    padding: 12px 8px;
    align-items: center;

    // logo 和折叠按钮改上下排，64px 宽挤一行会很难看
    .menu-head {
      flex-direction: column;
      gap: 8px;
      margin-bottom: 6px;
    }
  }
}

/* ---------- 顶部 ---------- */
.menu-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  margin-bottom: 10px;

  .toggle-btn {
    margin-left: auto;
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: $my-text-sub;
    cursor: pointer;
    transition:
      background-color 0.2s,
      color 0.2s;

    &:hover {
      background-color: $my-bg-hover;
      color: $my-text-main;
    }
  }
}

/* ---------- 菜单项 ---------- */
.menu-list {
  list-style: none;
  padding: 0;
  margin: 0;
  width: 100%;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  margin-bottom: 8px;
  border-radius: 8px;
  cursor: pointer;
  color: $my-text-sub;
  font-size: 14px;
  font-weight: 500;
  transition: all 0.2s ease-in-out;

  &:hover:not(.active) {
    background-color: $my-bg-hover;
    color: $my-text-main;
    box-shadow: 0 2px 8px $my-shadow-color;
  }

  // 激活效果（蓝色品牌色和白色文字保留不变，因为任何主题下这都是高亮状态）
  &.active {
    background-color: #2b5cff;
    color: #ffffff;

    .menu-icon {
      color: #ffffff;
    }
  }

  .menu-icon {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .menu-title {
    flex: 1;
    line-height: 1;
  }

  // 父菜单右侧的展开箭头
  .menu-arrow {
    flex: none;
    font-size: 12px;
    transition: transform 0.2s;

    &.open {
      transform: rotate(180deg);
    }
  }
}

// 收起时图标居中、去掉文字留白
.menu-bar.collapsed .menu-item {
  justify-content: center;
  padding: 12px 0;
  gap: 0;
}

// 二级菜单
.sub-list {
  list-style: none;
  padding: 0;
  margin: 0 0 8px 0;

  .sub-item {
    padding: 10px 16px 10px 42px; // 左侧留出缩进
    margin-bottom: 4px;
    font-size: 13px;
    font-weight: 400;
  }
}
</style>
