import { ITag } from './tag.model'

export interface ILoginResponse {
  access_token: string
  expired_in: number
  refresh_token: string
  token_type: string
}
export type TRole = 'admin' | 'moderator' | 'user'
export interface IUserConfig<R = number[]> {
  numberOfWordsInStudySet: number
  numberOfPhraseInStudySet: number
  numberOfIdiomInStudySet: number
  numberOfSlangInStudySet: number
  numberOfCollocationsInStudySet: number
  numberOfSentencesInStudySet: number
  numberOfInteractiveQuiz: number
  numberOfDictationSentences: number
  references: R
  community: boolean
  showPlayer: boolean
  showSyncModal?: boolean
  itemTags?: ITag[]
  blogTags?: ITag[]
  role: TRole
  defaultAiModel?: string
  defaultTtsModel?: string
  defaultTtsVoice?: string
}

export interface IUser<R = number[]> {
  uid?: string
  displayName: string
  photoURL: string
  email: string
  password?: string
  cpassword?: string
  firstName: string
  lastName: string
  provider: string
  createdAt?: number
  updatedAt?: number
  configuration: IUserConfig<R>
}

export interface ILogin {
  email: string
  password: string
}
