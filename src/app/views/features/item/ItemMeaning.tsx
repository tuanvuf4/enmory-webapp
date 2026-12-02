import React, { useState } from 'react'
import {
  SoundOutlined,
  StarFilled,
  TranslationOutlined,
  BulbOutlined,
  ApartmentOutlined,
  ReadOutlined,
  MoreOutlined,
  DeleteOutlined,
  CheckSquareOutlined,
  CommentOutlined,
} from '@ant-design/icons'
import { appSetting } from '@/config/appConfig'
import { getType } from '@/helpers/item'
import { IMeaning, ECategory, IExample, EType, IItem } from '@/models/item.model'
import { Tags } from '@/views/components'
import { Button, Dropdown, Tag, Tooltip } from 'antd'
import { useChecklist, useSpeakingSet } from '@/core/hooks'
import { usePrompt } from '@/helpers/hooks'
import { useNavigate } from 'react-router-dom'
import styles from './item.module.scss'
import appStyle from '@/style/appStyle.module.scss'
import clsx from 'clsx'
import { speakWord, speakSentence } from '@/helpers/mics'
import { sanitizePronunciation } from '@/core/utils'

interface IMeaningProps {
  itemData?: IItem
  itemId?: string
  origin: string
  meaning: IMeaning
  catId: ECategory
  onDeleteExample?: (exampleIndex: number) => void
}

const getTypeColor = (type: EType): string => {
  switch (type) {
    case EType.NOUN:
      return 'geekblue'
    case EType.VERB:
      return 'green'
    case EType.ADJECTIVE:
      return 'gold'
    case EType.ADVERB:
      return 'cyan'
    case EType.PREPOSITION:
      return 'purple'
    case EType.CONJUNCTION:
      return 'magenta'
    case EType.PRONOUN:
      return 'blue'
    case EType.INTERJECTION:
      return 'volcano'
    default:
      return 'default'
  }
}

const stripHtml = (html?: string) => {
  if (!html) return ''
  return html.replace(/<[^>]*>?/gm, '').trim()
}

const Pronunciation = ({ catId, origin, meaning }: IMeaningProps) => {
  const { pronunciation = { uk: '', us: '', common: '' } } = meaning
  const cleanUk = sanitizePronunciation(pronunciation.uk)
  const cleanUs = sanitizePronunciation(pronunciation.us)
  const cleanCommon = sanitizePronunciation(pronunciation.common)
  const [speakingType, setSpeakingType] = useState<string | null>(null)

  const handlePlayWord = (lang: string, type: string) => {
    setSpeakingType(type)
    speakWord(origin, lang, 0.8, {
      onEnd: () => setSpeakingType(null),
      onError: () => setSpeakingType(null),
    })
  }

  if (catId === ECategory.WORD && (cleanUs || cleanUk)) {
    return (
      <div className={styles.pronounceList}>
        {cleanUk && (
          <Tooltip title='Phát âm tiếng Anh - Anh (UK)'>
            <button
              type='button'
              className={clsx(
                styles.audioPill,
                styles.audioPillUk,
                speakingType === 'uk' && styles.audioPillPlaying,
              )}
              onClick={() => handlePlayWord('en-GB', 'uk')}
            >
              <span className={styles.accentLabel}>UK</span>
              <span className={styles.phoneticText}>{cleanUk}</span>
              <SoundOutlined
                className={clsx(styles.audioIcon, speakingType === 'uk' && appStyle.soundPlaying)}
              />
            </button>
          </Tooltip>
        )}

        {cleanUs && (
          <Tooltip title='Phát âm tiếng Anh - Mỹ (US)'>
            <button
              type='button'
              className={clsx(
                styles.audioPill,
                styles.audioPillUs,
                speakingType === 'us' && styles.audioPillPlaying,
              )}
              onClick={() => handlePlayWord('en-US', 'us')}
            >
              <span className={styles.accentLabel}>US</span>
              <span className={styles.phoneticText}>{cleanUs}</span>
              <SoundOutlined
                className={clsx(styles.audioIcon, speakingType === 'us' && appStyle.soundPlaying)}
              />
            </button>
          </Tooltip>
        )}
      </div>
    )
  }

  if (catId !== ECategory.WORD && cleanCommon) {
    return (
      <div className={styles.pronounceList}>
        <Tooltip title='Nghe phát âm'>
          <button
            type='button'
            className={clsx(styles.audioPill, speakingType === 'common' && styles.audioPillPlaying)}
            onClick={() => handlePlayWord('en-US', 'common')}
          >
            <span className={styles.phoneticText}>{cleanCommon}</span>
            <SoundOutlined
              className={clsx(styles.audioIcon, speakingType === 'common' && appStyle.soundPlaying)}
            />
          </button>
        </Tooltip>
      </div>
    )
  }

  return null
}

export const ItemMeaning: React.FC<IMeaningProps> = ({
  itemData,
  itemId,
  catId,
  meaning,
  origin,
  onDeleteExample,
}) => {
  const navigate = useNavigate()
  const { isExampleInSpeakingSet, toggleExampleInSpeakingSet } = useSpeakingSet()
  const { isItemInChecklist, toggleChecklist } = useChecklist()
  const { message } = usePrompt()
  const targetItemId = itemData?.id || itemId
  const inChecklist = isItemInChecklist(targetItemId)

  const handleSpeakExample = (text: string) => {
    speakSentence(text)
  }

  const onSearch = (keyword: string) => {
    const params = new URLSearchParams()
    params.set('keyword', keyword)
    params.set('page', '0')
    params.set('size', appSetting.pagination.size.toString())
    navigate(`/library?${params.toString()}`)
  }

  const wordType = catId === ECategory.WORD ? getType(meaning.typeId) : null

  return (
    <div className={clsx(styles.meaningItem, meaning.common && styles.common)}>
      <div className={styles.meaningHeader}>
        <div className={styles.meaningHeaderLeft}>
          {wordType && (
            <Tag color={getTypeColor(meaning.typeId)} className={styles.posBadge}>
              {wordType.origin}
            </Tag>
          )}

          {meaning.common && (
            <Tag color='gold' icon={<StarFilled />} className={styles.commonBadge}>
              Common
            </Tag>
          )}
        </div>

        {(meaning.pronunciation.uk || meaning.pronunciation.us || meaning.pronunciation.common) && (
          <Pronunciation origin={origin} catId={catId} meaning={meaning} />
        )}
      </div>

      {meaning.note && (
        <div className={styles.noteCallout}>
          <div className={styles.noteHeader}>
            <BulbOutlined /> Lưu ý
          </div>
          <div className={styles.noteContent} dangerouslySetInnerHTML={{ __html: meaning.note }} />
        </div>
      )}

      {meaning.translation && (
        <div className={styles.translationBlock}>
          <TranslationOutlined className={styles.translationIcon} />
          <div
            className={styles.translationText}
            dangerouslySetInnerHTML={{ __html: meaning.translation }}
          />
        </div>
      )}

      {meaning.definition && (
        <div className={styles.subSection}>
          <span className={styles.subSectionLabel}>
            <ReadOutlined style={{ marginRight: 4 }} />
            Definition
          </span>
          <div
            className={styles.subSectionContent}
            dangerouslySetInnerHTML={{ __html: meaning.definition }}
          />
        </div>
      )}

      {meaning.collocations && (
        <div className={styles.subSection}>
          <span className={styles.subSectionLabel}>
            <ApartmentOutlined style={{ marginRight: 4 }} />
            Collocations
          </span>
          <div
            className={styles.subSectionContent}
            dangerouslySetInnerHTML={{ __html: meaning.collocations }}
          />
        </div>
      )}

      {meaning.grammar && (
        <div className={styles.subSection}>
          <span className={styles.subSectionLabel}>
            <ReadOutlined style={{ marginRight: 4 }} />
            Grammar
          </span>
          <div
            className={styles.subSectionContent}
            dangerouslySetInnerHTML={{ __html: meaning.grammar }}
          />
        </div>
      )}

      {meaning.synonyms && meaning.synonyms.length > 0 && (
        <Tags label={'Synonyms'} tags={meaning.synonyms} onSearch={onSearch} />
      )}

      {meaning.antonyms && meaning.antonyms.length > 0 && (
        <Tags label={'Antonyms'} tags={meaning.antonyms} onSearch={onSearch} />
      )}

      {meaning.examples && meaning.examples.length > 0 && (
        <div className={styles.examplesSection}>
          <div className={styles.examplesHeader}>
            <ReadOutlined style={{ marginRight: 4 }} /> Examples
          </div>
          <div className={styles.examplesList}>
            {(meaning.examples as IExample[]).map((example, key) => {
              const plainOrigin = stripHtml(example.origin)
              const enrichedExample: IExample = {
                ...example,
                itemId: example.itemId || itemId,
                itemOrigin: example.itemOrigin || origin,
                catId: example.catId ?? catId,
              }
              const inSpeakingSet = isExampleInSpeakingSet(enrichedExample)

              return (
                <div key={example.id || key} className={styles.exampleCard}>
                  <div className={styles.exampleOriginRow}>
                    <div
                      className={styles.exampleOriginText}
                      dangerouslySetInnerHTML={{ __html: example.origin }}
                    />
                    <div className='flex items-center gap-1 shrink-0'>
                      <Dropdown
                        trigger={['click']}
                        placement='bottomRight'
                        menu={{
                          items: [
                            ...(plainOrigin
                              ? [
                                  {
                                    key: 'listen',
                                    icon: <SoundOutlined />,
                                    label: 'Listen',
                                    onClick: () => handleSpeakExample(plainOrigin),
                                  },
                                ]
                              : []),
                            {
                              key: 'speaking-set',
                              icon: (
                                <CommentOutlined
                                  style={{ color: inSpeakingSet ? '#52c41a' : undefined }}
                                />
                              ),
                              label: 'Speaking',
                              onClick: async () => {
                                try {
                                  const res = await toggleExampleInSpeakingSet(enrichedExample)
                                  message({
                                    type: res.isSuccess ? 'success' : 'info',
                                    content: res.message,
                                  })
                                } catch (err: any) {
                                  message({
                                    type: 'error',
                                    content: err?.message || 'Failed to update Speaking Set',
                                  })
                                }
                              },
                            },
                            ...(itemData?.id
                              ? [
                                  {
                                    key: 'checklist',
                                    icon: (
                                      <CheckSquareOutlined
                                        style={{ color: inChecklist ? '#52c41a' : undefined }}
                                      />
                                    ),
                                    label: 'Checklist',
                                    onClick: async () => {
                                      try {
                                        const res = await toggleChecklist(itemData)
                                        message({
                                          type: res.isSuccess ? 'success' : 'info',
                                          content: res.message,
                                        })
                                      } catch (err: any) {
                                        message({
                                          type: 'error',
                                          content: err?.message || 'Failed to update Checklist',
                                        })
                                      }
                                    },
                                  },
                                ]
                              : []),
                            ...(onDeleteExample
                              ? [
                                  {
                                    key: 'delete',
                                    danger: true,
                                    icon: <DeleteOutlined />,
                                    label: 'Delete',
                                    onClick: () => onDeleteExample(key),
                                  },
                                ]
                              : []),
                          ],
                        }}
                      >
                        <Button
                          type='text'
                          size='small'
                          icon={<MoreOutlined />}
                          onClick={(e) => e.stopPropagation()}
                        />
                      </Dropdown>
                    </div>
                  </div>
                  {example.translation && (
                    <div
                      className={styles.exampleTranslationText}
                      dangerouslySetInnerHTML={{ __html: example.translation }}
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

export const MeaningItem = ItemMeaning
