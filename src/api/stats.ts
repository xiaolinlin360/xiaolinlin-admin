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
