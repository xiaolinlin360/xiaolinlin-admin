import http from './http'

/**
 * 文件上传（小文件一次 POST，大文件自动分片）。
 *
 * 为什么要分片：文章附件可能是几十上百 MB 的 apk / zip，一次性 POST 一旦断网就白传，
 * 而且服务端要整份读进内存。切成 2MB 一片之后可以并发、可以断点续传、可以按片显示进度。
 *
 * 一整套流程（和面试里讲的一致）：
 *   切片 → 算指纹 → 问后端传过没（秒传）/ 传到第几片（续传）
 *        → 并发传缺的那些片（失败退避重试）→ 通知后端合并
 */

export interface UploadedFile {
  id: string
  url: string
  file_name: string
  size: number
  type: string
}

interface ApiRes<T> {
  code: number
  message: string
  data: T
}

/** 超过这个大小才分片；小文件切片反而多几次请求，不划算 */
const LARGE_FILE_SIZE = 5 * 1024 * 1024 // 5MB
const CHUNK_SIZE = 2 * 1024 * 1024 // 2MB 一片
const MAX_CONCURRENCY = 3 // 同时传 3 片
const MAX_RETRY = 2 // 单片失败最多再试 2 次

/** 把文件切成若干片 */
const sliceFile = (file: File): Blob[] => {
  const chunks: Blob[] = []
  for (let start = 0; start < file.size; start += CHUNK_SIZE) {
    chunks.push(file.slice(start, start + CHUNK_SIZE))
  }
  return chunks
}

/** 一片的 sha256（浏览器自带 crypto.subtle，不用引 spark-md5） */
const sha256 = async (blob: Blob): Promise<string> => {
  const buffer = await blob.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buffer) //浏览器原生的 crypto.subtle只能支持arrayBuffer
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * 文件指纹 = 首片 sha256 + 末片 sha256 + 文件大小。
 * 只读两片，200MB 的文件也只花几毫秒（整文件哈希要几秒还费内存）。
 */
const fileHash = async (file: File, chunks: Blob[]): Promise<string> => {
  const first = chunks[0] ? await sha256(chunks[0]) : ''
  const last =
    chunks.length > 1 && chunks[chunks.length - 1] ? await sha256(chunks[chunks.length - 1]!) : ''
  return first + last + file.size
}

/**
 * 并发池：最多 limit 个任务同时跑，谁先完成谁补下一个。
 * 比 Promise.all 一把梭好，后者会把几十个请求同时打出去。
 */
const runPool = async <T>(items: T[], limit: number, worker: (item: T) => Promise<void>) => {
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      // cursor++ 是同步的，单线程下不会有两个 runner 拿到同一个下标
      const current = items[cursor++]
      if (current !== undefined) await worker(current)
    }
  })
  await Promise.all(runners)
}

const postJson = async <T>(url: string, body: unknown): Promise<T> => {
  const res = await http.post<any, ApiRes<T>>(url, body)
  if (res.code !== 200) throw new Error(res.message || '请求失败')
  return res.data
}

/** 小文件：和以前一样，一次 POST */
const uploadWhole = async (file: File, onProgress?: (percent: number) => void) => {
  const form = new FormData()
  form.append('file', file)
  const res = await http.post<any, ApiRes<UploadedFile>>('/files/uploadFile', form, {
    timeout: 120000,
    onUploadProgress: (e) => {
      if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100))
    },
  })
  if (res.code !== 200) throw new Error(res.message || '上传失败')
  return res.data
}

/** 传一片，失败就退避重试 */
const uploadOneChunk = async (hash: string, index: number, chunk: Blob) => {
  for (let attempt = 0; attempt <= MAX_RETRY; attempt++) {
    try {
      const form = new FormData()
      form.append('chunk', chunk, `${index}.part`)
      form.append('hash', hash)
      form.append('index', String(index))
      const res = await http.post<any, ApiRes<{ index: number }>>('/files/uploadChunk', form, {
        timeout: 60000,
      })
      if (res.code !== 200) throw new Error(res.message)
      return
    } catch (err) {
      if (attempt === MAX_RETRY) throw err
      // 网络抖动常见，等 300ms / 600ms 再试
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)))
    }
  }
}

/**
 * 统一入口：传封面、传附件都走这里。
 * onProgress 回调 0 ~ 100，大文件会按片推进。
 */
export const uploadFile = async (
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedFile> => {
  if (file.size <= LARGE_FILE_SIZE) {
    return uploadWhole(file, onProgress)
  }

  const chunks = sliceFile(file)
  const hash = await fileHash(file, chunks)

  // ① 问后端：传过没（秒传）/ 传到第几片（断点续传）
  const checked = await postJson<{
    uploaded: boolean
    file?: UploadedFile
    uploadedIndexes: number[]
  }>('/files/uploadCheck', { hash, size: file.size })

  if (checked.uploaded && checked.file) {
    onProgress?.(100)
    return checked.file
  }

  // ② 只传缺的片
  const done = new Set(checked.uploadedIndexes || [])
  const todo = chunks.map((_, index) => index).filter((index) => !done.has(index))
  let finished = done.size
  onProgress?.(Math.round((finished / chunks.length) * 100))

  await runPool(todo, MAX_CONCURRENCY, async (index) => {
    const chunk = chunks[index]
    if (!chunk) return
    await uploadOneChunk(hash, index, chunk)
    finished++
    onProgress?.(Math.round((finished / chunks.length) * 100))
  })

  // ③ 通知后端按顺序合并
  const merged = await postJson<UploadedFile>('/files/uploadMerge', {
    hash,
    name: file.name,
    size: file.size,
    type: file.type,
    chunks: chunks.length,
  })
  onProgress?.(100)
  return merged
}
