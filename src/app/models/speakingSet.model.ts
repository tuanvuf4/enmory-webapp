import { ECategory, IExample, IItem, IMeaning } from './item.model'

export type TSpeakingSetTargetType = 'item' | 'example' | 'custom'

export interface ISpeakingSetDoc {
  id?: string
  speakingSetId?: string
  uid: string
  targetType: TSpeakingSetTargetType
  targetId: string
  itemId?: string
  itemOrigin?: string
  origin: string
  translation?: string
  note?: string
  catId?: ECategory | number
  isCompleted: boolean
  added_date: number
  last_update?: number
}

export interface ISpeakingSetItem {
  speakingSetId: string
  uid: string
  targetType: TSpeakingSetTargetType
  targetId: string
  itemId?: string
  itemOrigin?: string
  origin: string
  translation?: string
  note?: string
  catId?: ECategory | number
  meanings?: IMeaning[]
  level?: number
  isCompleted: boolean
  added_date: number
  last_update?: number
  /** Original hydrated item if targetType === 'item' */
  rawItem?: IItem
  /** Original hydrated example if targetType === 'example' */
  rawExample?: IExample
}
