<template>
  <div class="datas-container">
    <!-- 顶部：访问量折线图 -->
    <div class="chart-card">
      <div class="card-header">
        <span class="title">访问量</span>
        <el-radio-group v-model="timeRange" size="small">
          <el-radio-button value="week">近一周</el-radio-button>
          <el-radio-button value="month">近一月</el-radio-button>
        </el-radio-group>
      </div>
      <div ref="lineChartRef" class="chart-box line-chart"></div>
    </div>

    <!-- 底部：数据监测环形图 -->
    <div class="chart-card">
      <div class="card-header">
        <span class="title">数据监测</span>
        <el-radio-group v-model="timeRange" size="small">
          <el-radio-button value="week">近一周</el-radio-button>
          <el-radio-button value="month">近一月</el-radio-button>
        </el-radio-group>
      </div>

      <!-- 两个环形图并排显示 -->
      <div class="pie-charts-wrapper">
        <div class="pie-item">
          <div ref="pieChart1Ref" class="chart-box pie-chart"></div>
        </div>
        <div class="pie-item">
          <div ref="pieChart2Ref" class="chart-box pie-chart"></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// 逻辑代码完全保留，不做改动
import { ref, onMounted, onUnmounted, watch } from 'vue'
import * as echarts from 'echarts'
import { getDevices, getPageTypes } from '@/api/stats'

const timeRange = ref('week')
const lineChartRef = ref<HTMLElement | null>(null)
const pieChart1Ref = ref<HTMLElement | null>(null)
const pieChart2Ref = ref<HTMLElement | null>(null)

let lineChart: echarts.ECharts | null = null
let pieChart1: echarts.ECharts | null = null
let pieChart2: echarts.ECharts | null = null

const initLineChart = () => {
  if (!lineChartRef.value) return
  lineChart = echarts.init(lineChartRef.value)
  const option: echarts.EChartsOption = {
    grid: { top: 30, right: 20, bottom: 30, left: 40 },
    tooltip: { trigger: 'axis' },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: ['01-12', '01-13', '01-14', '01-15', '01-16', '01-17', '01-18'],
      // 使用 CSS 变量适配颜色
      axisLine: { lineStyle: { color: 'var(--my-border-color)' } },
      axisLabel: { color: 'var(--my-text-sub)' },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 100,
      splitLine: { lineStyle: { type: 'dashed', color: 'var(--my-border-color)' } },
      axisLabel: { color: 'var(--my-text-sub)' },
    },
    series: [
      {
        name: '访问量',
        type: 'line',
        smooth: true,
        showSymbol: false,
        lineStyle: { color: '#2b5cff', width: 2 },
        data: [60, 45, 60, 45, 60, 45, 55],
      },
    ],
  }
  lineChart.setOption(option)
}

/** 设备类型的固定配色：和右边「内容类型」用不同的色系，避免两张图同一个颜色代表不同含义 */
const DEVICE_COLORS: Record<string, string> = {
  移动端: '#2b5cff',
  电脑端: '#f56c6c',
  未知端: '#909399',
}

/** 没登记过的类型统一用灰色 */
const FALLBACK_COLOR = '#909399'

/**
 * 数据监测 · 左图：设备类型占比。
 *
 * 数据来自 page_views.device —— 服务端从 User-Agent 判断（mobile / pc / unknown），
 * 所以前台不用改任何代码，也不用担心前后端判断规则不一致。
 * 没有数据时显示「暂无数据」，绝不回退到假数据。
 */
const renderPieChart1 = (rows: { name: string; value: number }[]) => {
  if (!pieChart1) return

  const total = rows.reduce((sum, item) => sum + item.value, 0)

  pieChart1.setOption(
    {
      tooltip: { trigger: 'item' },
      legend: {
        orient: 'vertical',
        right: '8%',
        top: 'center',
        itemWidth: 8,
        itemHeight: 8,
        icon: 'circle',
        textStyle: { color: 'var(--my-text-sub)' },
      },
      title: [
        {
          text: '设备总数',
          subtext: total > 0 ? String(total) : '暂无数据',
          left: '33%',
          top: '38%',
          textAlign: 'center',
          textStyle: { fontSize: 12, color: 'var(--my-text-sub)' },
          subtextStyle:
            total > 0
              ? { fontSize: 20, color: 'var(--my-text-main)', fontWeight: 'bold' }
              : { fontSize: 13, color: 'var(--my-text-sub)' },
        },
      ],
      series: [
        {
          type: 'pie',
          radius: ['55%', '75%'],
          center: ['35%', '50%'],
          avoidLabelOverlap: false,
          label: { show: false },
          labelLine: { show: false },
          data: rows.map((item) => ({
            ...item,
            itemStyle: { color: DEVICE_COLORS[item.name] ?? FALLBACK_COLOR },
          })),
        },
      ],
    },
    true // notMerge：切换范围时清掉上一批扇区
  )
}

/** 拉真实数据 */
const loadPieChart1 = async () => {
  try {
    const res = await getDevices(timeRange.value as 'week' | 'month')
    renderPieChart1(res.data ?? [])
  } catch {
    renderPieChart1([]) // 接口挂了就显示空图
  }
}

const initPieChart1 = () => {
  if (!pieChart1Ref.value) return
  pieChart1 = echarts.init(pieChart1Ref.value)
  renderPieChart1([]) // 先画空饼，等接口回来再填
  loadPieChart1()
}

/**
 * 内容类型的固定配色：按「类型名」取色，不按数组顺序。
 *
 * 为什么不能按索引取色：某周如果「图库」的浏览量超过「文章」，
 * 排序一变颜色就跟着换了，看起来像数据错了。按名字定死就不会。
 */
const TYPE_COLORS: Record<string, string> = {
  文章: '#2b5cff',
  图库: '#fbc02d',
  随笔: '#25df06',
  留言板: '#f56c6c',
  首页: '#9c27b0',
  其他: '#909399',
}

/**
 * 数据监测 · 右图：内容类型浏览占比。
 *
 * 数据来源：page_views 表（前台每次切页上报一条），按 path 前缀归类成
 * 文章 / 图库 / 随笔 / 留言板 / 首页 / 其他。
 * 没有数据时显示「暂无数据」，绝不回退到假数据。
 */
const renderPieChart2 = (rows: { name: string; value: number }[]) => {
  if (!pieChart2) return

  const total = rows.reduce((sum, item) => sum + item.value, 0)

  pieChart2.setOption(
    {
      tooltip: { trigger: 'item' },
      // 图例：没有它，固定的颜色也看不出哪个是哪个
      legend: {
        orient: 'vertical',
        right: '8%',
        top: 'center',
        itemWidth: 8,
        itemHeight: 8,
        icon: 'circle',
        textStyle: { color: 'var(--my-text-sub)' },
      },
      title: [
        {
          text: '浏览总数',
          subtext: total > 0 ? String(total) : '暂无数据',
          left: '33%',
          top: '38%',
          textAlign: 'center',
          textStyle: { fontSize: 12, color: 'var(--my-text-sub)' },
          subtextStyle:
            total > 0
              ? { fontSize: 20, color: 'var(--my-text-main)', fontWeight: 'bold' }
              : { fontSize: 13, color: 'var(--my-text-sub)' },
        },
      ],
      series: [
        {
          type: 'pie',
          radius: ['55%', '75%'],
          center: ['35%', '50%'],
          avoidLabelOverlap: false,
          label: { show: false },
          labelLine: { show: false },
          data: rows.map((item) => ({
            ...item,
            itemStyle: { color: TYPE_COLORS[item.name] ?? FALLBACK_COLOR },
          })),
        },
      ],
    },
    true // notMerge：切换「近一周/近一月」时清掉上一批扇区
  )
}

/** 拉真实数据 */
const loadPieChart2 = async () => {
  try {
    const res = await getPageTypes(timeRange.value as 'week' | 'month')
    renderPieChart2(res.data ?? [])
  } catch {
    renderPieChart2([]) // 接口挂了就显示空图，不显示假数据
  }
}

const initPieChart2 = () => {
  if (!pieChart2Ref.value) return
  pieChart2 = echarts.init(pieChart2Ref.value)
  renderPieChart2([]) // 先画个空饼，等接口回来再填
  loadPieChart2()
}

const handleResize = () => {
  lineChart?.resize()
  pieChart1?.resize()
  pieChart2?.resize()
}

watch(timeRange, (val) => {
  const newData =
    val === 'week'
      ? [60, 45, 60, 45, 60, 45, 55]
      : [30, 40, 50, 60, 70, 80, 90, 100, 90, 80, 70, 60, 50, 40, 30]
  lineChart?.setOption({
    xAxis: {
      data:
        val === 'week'
          ? ['01-12', '01-13', '01-14', '01-15', '01-16', '01-17', '01-18']
          : Array.from({ length: 15 }, (_, i) => `01-${i + 1}`),
    },
    series: [{ data: newData }],
  })

  // 两张饼图都是真实数据，切范围要一起刷新
  loadPieChart1()
  loadPieChart2()
})

onMounted(() => {
  initLineChart()
  initPieChart1()
  initPieChart2()
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  lineChart?.dispose()
  pieChart1?.dispose()
  pieChart2?.dispose()
})
</script>

<style scoped lang="scss">
.datas-container {
  display: flex;
  flex-direction: column;
  gap: 20px;
  // 这里不再写 background-color，交给父级控制
}

.chart-card {
  background-color: $my-bg-card; // 卡片背景（白天白色/夜间深色）
  border-radius: 8px;
  padding: 20px;
  box-shadow: 0 2px 12px $my-shadow-color; // 阴影适配
  transition:
    background-color 0.3s,
    box-shadow 0.3s;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;

  .title {
    font-size: 16px;
    font-weight: 600;
    // 之前你写成了 $my-bg-color，这里修正为 $my-text-main
    color: $my-text-main;
  }
}

.chart-box {
  width: 100%;
}

.line-chart {
  height: 280px;
}

.pie-charts-wrapper {
  display: flex;
  justify-content: space-around;
  align-items: center;
  gap: 20px;

  .pie-item {
    flex: 1;
    display: flex;
    justify-content: center;
  }
}

.pie-chart {
  height: 220px;
  width: 100%;
  max-width: 400px;
}

/* 覆写 Element Plus 的 Radio Button 样式以更贴合设计图 */
:deep(.el-radio-button__inner) {
  border-color: $my-border-color;
  color: $my-text-sub;
  background-color: $my-bg-page;
  border-radius: 4px !important;
  margin-left: 8px;
  border: none;

  &:hover {
    color: #2b5cff;
  }
}

:deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
  background-color: #2b5cff;
  color: #ffffff;
  box-shadow: -1px 0 0 0 #2b5cff;
}
</style>
