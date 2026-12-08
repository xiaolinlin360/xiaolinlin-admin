import axios from 'axios'
import { useUserStore } from '@/stores/index.ts'
import { ElMessage } from 'element-plus'
import router from '@/router/index.ts'

/**
 * 后端地址必须来自环境变量，绝不要把 localhost 写死：
 * 生产包一旦写死 localhost，线上页面连的是「访问者自己的电脑」，
 * 只有你自己能登录，别人打开就是一堆 401 / 连接失败。
 *
 *   .env.development → http://localhost:3001
 *   .env.production  → https://api.xiaolinlin.xyz
 */
const url = import.meta.env.VITE_API_BASE

const http = axios.create({
  baseURL: url,
  timeout: 5000,
})

/** 登录接口的 401 含义是「账号或密码错」，不能当成会话过期 */
const LOGIN_PATH = '/user/login'

/**
 * 后端契约
 *   { code, message, data }
 */
const pickMessage = (error: any): string =>
  error?.response?.data?.message || error?.message || '请求失败'

// 添加请求拦截器
http.interceptors.request.use(
  (config) => {
    // 在发送请求之前做些什么
    const userStore = useUserStore()

    if (userStore.token) {
      config.headers.Authorization = userStore.token
    }
    return config
  },
  (error) => {
    // 对请求错误做些什么
    return Promise.reject(error)
  }
)

// 添加响应拦截器
http.interceptors.response.use(
  (response) => {
    // 2xx 范围内的状态码都会触发该函数。
    // 对响应数据做点什么
    if (response.data?.code === 200) {
      return response.data
    }
    // 兜底：2xx 里仍然带了非 200 的 code（正常不该出现）
    ElMessage.error(pickMessage({ response }))
    return Promise.reject(response.data)
  },
  (error) => {
    const status = error?.response?.status
    const isLoginRequest = String(error?.config?.url ?? '').includes(LOGIN_PATH)

    // 401 且不是登录请求 = token 过期/无效：清登录态并回登录页
    if (status === 401 && !isLoginRequest) {
      const userStore = useUserStore()
      // 区分「本来就没登录态」和「登录态失效」，否则排查时永远看到同一句提示
      const hadToken = Boolean(userStore.token)
      userStore.logout()
      ElMessage.error(hadToken ? '登录已过期，请重新登录' : '未登录或登录信息丢失，请重新登录')

      const current = router.currentRoute.value
      if (current.path !== '/login') {
        router.push({ path: '/login', query: { redirect: current.fullPath } })
      }
      return Promise.reject(error)
    }

    // 其余 4xx / 5xx（400 参数错、404 不存在、429 太频繁、500 服务端错）
    // 统一把后端 message 弹出来 —— 以前 400 是静默的，用户表现为"点了没反应"
    ElMessage.error(pickMessage(error))
    return Promise.reject(error)
  }
)

export default http
export { url }
