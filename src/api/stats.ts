import http from '@/utils/http'

/** 一个扇区的数据（内容类型 / 设备类型都用这个形状） */
export interface TypeShare {
  name: string
  value: number
}

interface TypeShareRes {
  code: number
  message: string
  data: TypeShare[]
}

/**
 * 总览页「数据监测」右图：按内容类型统计浏览量。
 * range: 'week' = 近 7 天，'month' = 近 30 天
 */
export const getPageTypes = (range: 'week' | 'month') => {
  return http.post<any, TypeShareRes>('/stats/pageTypes', { range })
}

/**
 * 总览页「数据监测」左图：按设备类型统计浏览量（移动端 / 电脑端 / 未知端）。
 * 设备由服务端从 User-Agent 判断，前端不用传。
 */
export const getDevices = (range: 'week' | 'month') => {
  return http.post<any, TypeShareRes>('/stats/devices', { range })
}

/** 折线图的一个点：某一天的浏览量与访客数 */
export interface TrafficPoint {
  /** x 轴标签，形如 12-08 */
  label: string
  /** 浏览量：当天页面被打开的总次数 */
  pv: number
  /** 访客数：当天有多少个不同访客（后端按 IP 哈希去重） */
  uv: number
}

interface TrafficRes {
  code: number
  message: string
  data: TrafficPoint[]
}

/**
 * 总览页顶部「访问量」折线图：按天返回 PV / UV。
 * 后端会把区间内没有访问的日子也补成 0，所以点数 = 7 或 30。
 */
export const getTraffic = (range: 'week' | 'month') => {
  return http.post<any, TrafficRes>('/stats/traffic', { range })
}
