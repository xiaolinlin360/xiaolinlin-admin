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
import { getDevices, getPageTypes, getTraffic } from '@/api/stats'

const timeRange = ref('week')
const lineChartRef = ref<HTMLElement | null>(null)
const pieChart1Ref = ref<HTMLElement | null>(null)
const pieChart2Ref = ref<HTMLElement | null>(null)

let lineChart: echarts.ECharts | null = null
let pieChart1: echarts.ECharts | null = null
let pieChart2: echarts.ECharts | null = null

/** 折线图两条线的配色 */
const LINE_COLORS = {
  pv: '#2b5cff', // 浏览量
  uv: '#25df06', // 访客数
}

/**
 * 渲染「访问量」折线图：每天两个点，PV（浏览量）和 UV（访客数）。
 *
 * - PV = 当天页面被打开的总次数
 * - UV = 当天有多少个不同的访客（后端按 IP 哈希去重）
 *
 * 没数据时也照样画出坐标轴（不显示假数据）。
 */
const renderLineChart = (points: { label: string; pv: number; uv: number }[]) => {
  if (!lineChart) return

  lineChart.setOption(
    {
      grid: { top: 36, right: 20, bottom: 30, left: 40 },
      tooltip: { trigger: 'axis' },
      legend: {
        top: 0,
        right: 0,
        itemWidth: 8,
        itemHeight: 8,
        icon: 'circle',
        textStyle: { color: 'var(--my-text-sub)' },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((p) => p.label),
        axisLine: { lineStyle: { color: 'var(--my-border-color)' } },
        axisLabel: { color: 'var(--my-text-sub)' },
      },
      yAxis: {
        type: 'value',
        // 不要写死 max：真实数据可能超过任何预设值（之前写死 100 会被裁掉）
        minInterval: 1, // 次数是整数，别出现 0.5 这种刻度
        splitLine: { lineStyle: { type: 'dashed', color: 'var(--my-border-color)' } },
        axisLabel: { color: 'var(--my-text-sub)' },
      },
      series: [
        {
          name: '浏览量',
          type: 'line',
          smooth: true,
          symbolSize: 5,
          lineStyle: { color: LINE_COLORS.pv, width: 2 },
          itemStyle: { color: LINE_COLORS.pv },
          areaStyle: { opacity: 0.08, color: LINE_COLORS.pv },
          data: points.map((p) => p.pv),
        },
        {
          name: '访客数',
          type: 'line',
          smooth: true,
          symbolSize: 5,
          lineStyle: { color: LINE_COLORS.uv, width: 2, type: 'dashed' },
          itemStyle: { color: LINE_COLORS.uv },
          data: points.map((p) => p.uv),
        },
      ],
    },
    true // notMerge：切范围时整批替换，别把旧数据留在图上
  )
}

/** 拉真实数据 */
const loadLineChart = async () => {
  try {
    const res = await getTraffic(timeRange.value as 'week' | 'month')
    renderLineChart(res.data ?? [])
  } catch {
    renderLineChart([]) // 接口挂了就画空坐标轴，不显示假数据
  }
}

const initLineChart = () => {
  if (!lineChartRef.value) return
  lineChart = echarts.init(lineChartRef.value)
  renderLineChart([]) // 先画空图，等接口回来再填
  loadLineChart()
}

/** 设备类型的固定配色：和右边「内容类型」用不同的色系，避免两张图同一个颜色代表不同含义 */
const DEVICE_COLORS: Record<string, string> = {
  移动端: '#2b5cff',
  电脑端: '#f56c6c',
  未知端: '#909399',
}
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
            itemStyle: { color: DEVICE_COLORS[item.name] },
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
            itemStyle: { color: TYPE_COLORS[item.name] },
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

watch(timeRange, () => {
  // 三张图现在都是真实数据，切范围就一起重新拉一遍
  loadLineChart()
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
