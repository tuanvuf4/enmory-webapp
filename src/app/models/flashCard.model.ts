import { ECategory } from './item.model'

export interface IFlashCard {
  id: string
  docId?: string
  uid?: string
  front: string
  back: string
  note?: string
  sourceItemId?: string
  catId?: ECategory
  isMastered: boolean
  createdAt: number
  updatedAt: number
  lastReviewedAt?: number
}

export interface ICreateFlashCardPayload {
  front: string
  back: string
  note?: string
  sourceItemId?: string
  catId?: ECategory
}

export interface IUpdateFlashCardPayload {
  front?: string
  back?: string
  note?: string
  isMastered?: boolean
  lastReviewedAt?: number
}
