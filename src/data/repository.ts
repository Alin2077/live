/**
 * 通用仓储接口：所有功能模块的数据访问都面向它编程。
 * 目前由 IndexedDB 实现；未来要加云同步，只需替换实现而不动业务代码。
 */
export interface Entity {
  id: string
  createdAt: number
  updatedAt: number
}

export interface Repository<T extends Entity> {
  list(): Promise<T[]>
  get(id: string): Promise<T | undefined>
  add(item: T): Promise<void>
  update(id: string, patch: Partial<T>): Promise<void>
  remove(id: string): Promise<void>
}

/** 生成带时间戳的实体基类字段 */
export const newEntity = (id: string): Pick<Entity, 'id' | 'createdAt' | 'updatedAt'> => ({
  id,
  createdAt: Date.now(),
  updatedAt: Date.now(),
})

/** 生成一个唯一 id（本地优先，无需服务端） */
export const uid = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
