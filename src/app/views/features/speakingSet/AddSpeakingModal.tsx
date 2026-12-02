import React, { useState, useEffect, useCallback } from 'react'
import { Modal, Tabs, Input, Button, Tag, Empty, Spin, Space, theme, Form } from 'antd'
import {
  SearchOutlined,
  PlusOutlined,
  CheckOutlined,
  BookOutlined,
  MessageOutlined,
  EditOutlined,
} from '@ant-design/icons'
import { useSelector, useSpeakingSet } from '@/core/hooks'
import { usePrompt } from '@/helpers/hooks'
import { queryLocalItems, queryLocalExamples } from '@/services/localDb'
import { IExample, IItem, ECategory } from '@/models/item.model'
import { getCategory } from '@/helpers/item'
import styles from './speakingSet.module.scss'

interface AddSpeakingModalProps {
  open: boolean
  onClose: () => void
}

const stripHtml = (html?: string): string => {
  if (!html) return ''
  return html
    .replace(/<[^>]*>?/gm, '')
    .replace(/&nbsp;/g, ' ')
    .trim()
}

export const AddSpeakingModal: React.FC<AddSpeakingModalProps> = ({ open, onClose }) => {
  const { token } = theme.useToken()
  const { user } = useSelector((state) => state.auth)
  const { message } = usePrompt()
  const { addItem, addExample, addCustom, isItemInSpeakingSet, isExampleInSpeakingSet } =
    useSpeakingSet()

  const [activeTab, setActiveTab] = useState<'item' | 'example' | 'custom'>('item')
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<IItem[]>([])
  const [examples, setExamples] = useState<IExample[]>([])
  const [addingId, setAddingId] = useState<string | null>(null)
  const [customForm] = Form.useForm<{ origin: string; translation?: string; note?: string }>()
  const [submittingCustom, setSubmittingCustom] = useState(false)

  const searchItems = useCallback(
    async (kw: string) => {
      try {
        setLoading(true)
        const res = await queryLocalItems({ keyword: kw, page: 0, size: 20 }, user?.uid)
        setItems(res?.content || [])
      } catch (err) {
        console.error('Error searching items:', err)
      } finally {
        setLoading(false)
      }
    },
    [user?.uid],
  )

  const searchExamples = useCallback(
    async (kw: string) => {
      try {
        setLoading(true)
        const res = await queryLocalExamples({ keyword: kw, page: 0, size: 20 }, user?.uid)
        setExamples(res?.content || [])
      } catch (err) {
        console.error('Error searching examples:', err)
      } finally {
        setLoading(false)
      }
    },
    [user?.uid],
  )

  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => {
      if (activeTab === 'item') {
        searchItems(keyword)
      } else if (activeTab === 'example') {
        searchExamples(keyword)
      }
    }, 200)
    return () => clearTimeout(timer)
  }, [open, activeTab, keyword, searchItems, searchExamples])

  const handleAddItem = async (item: IItem) => {
    if (!item.id) return
    try {
      setAddingId(item.id)
      const res = await addItem(item)
      message({ type: res.isSuccess ? 'success' : 'info', content: res.message })
    } catch (err: any) {
      message({ type: 'error', content: err?.message || 'Failed to add item' })
    } finally {
      setAddingId(null)
    }
  }

  const handleAddExample = async (example: IExample) => {
    const key = example.id || example.origin
    try {
      setAddingId(key)
      const res = await addExample(example)
      message({ type: res.isSuccess ? 'success' : 'info', content: res.message })
    } catch (err: any) {
      message({ type: 'error', content: err?.message || 'Failed to add example' })
    } finally {
      setAddingId(null)
    }
  }

  const handleAddCustom = async (values: {
    origin: string
    translation?: string
    note?: string
  }) => {
    try {
      setSubmittingCustom(true)
      const res = await addCustom(values)
      message({ type: res.isSuccess ? 'success' : 'error', content: res.message })
      if (res.isSuccess) {
        customForm.resetFields()
      }
    } catch (err: any) {
      message({ type: 'error', content: err?.message || 'Failed to add custom sentence' })
    } finally {
      setSubmittingCustom(false)
    }
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      title='Add to Speaking Set'
      width={620}
      destroyOnClose
    >
      <Tabs
        activeKey={activeTab}
        onChange={(key) => {
          setActiveTab(key as 'item' | 'example' | 'custom')
        }}
        items={[
          {
            key: 'item',
            label: (
              <Space size={6}>
                <BookOutlined />
                <span>Items</span>
              </Space>
            ),
            children: (
              <div>
                <Input
                  prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
                  placeholder='Search vocabulary items...'
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  allowClear
                />
                <div className={styles.modalResultList}>
                  {loading ? (
                    <div className='flex justify-center py-6'>
                      <Spin />
                    </div>
                  ) : items.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description='No items found' />
                  ) : (
                    items.map((item) => {
                      const added = isItemInSpeakingSet(item.id)
                      const meaning =
                        item.meanings?.[0]?.translation || item.meanings?.[0]?.definition || ''
                      const catLabel =
                        item.catId !== undefined ? getCategory(item.catId as ECategory) : null

                      return (
                        <div key={item.id} className={styles.modalResultItem}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div className='flex items-center gap-2 flex-wrap'>
                              <span style={{ fontWeight: 600, fontSize: 14 }}>{item.origin}</span>
                              {catLabel && (
                                <Tag style={{ margin: 0, fontSize: 11 }}>{catLabel}</Tag>
                              )}
                            </div>
                            {meaning && (
                              <div
                                style={{
                                  fontSize: 12.5,
                                  color: token.colorTextSecondary,
                                  marginTop: 2,
                                }}
                              >
                                {stripHtml(meaning)}
                              </div>
                            )}
                          </div>
                          <Button
                            size='small'
                            type={added ? 'default' : 'primary'}
                            disabled={added}
                            loading={addingId === item.id}
                            icon={added ? <CheckOutlined /> : <PlusOutlined />}
                            onClick={() => handleAddItem(item)}
                          >
                            {added ? 'Added' : 'Add'}
                          </Button>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            ),
          },
          {
            key: 'example',
            label: (
              <Space size={6}>
                <MessageOutlined />
                <span>Examples</span>
              </Space>
            ),
            children: (
              <div>
                <Input
                  prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
                  placeholder='Search example sentences...'
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  allowClear
                />
                <div className={styles.modalResultList}>
                  {loading ? (
                    <div className='flex justify-center py-6'>
                      <Spin />
                    </div>
                  ) : examples.length === 0 ? (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description='No examples found' />
                  ) : (
                    examples.map((ex, idx) => {
                      const key = ex.id || `${ex.itemId || 'ex'}_${idx}`
                      const added = isExampleInSpeakingSet(ex)
                      return (
                        <div key={key} className={styles.modalResultItem}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 14 }}>
                              {stripHtml(ex.origin)}
                            </div>
                            {ex.translation && (
                              <div
                                style={{
                                  fontSize: 12.5,
                                  color: token.colorTextSecondary,
                                  marginTop: 2,
                                }}
                              >
                                {stripHtml(ex.translation)}
                              </div>
                            )}
                            {ex.itemOrigin && (
                              <Tag style={{ marginTop: 4, fontSize: 11 }}>{ex.itemOrigin}</Tag>
                            )}
                          </div>
                          <Button
                            size='small'
                            type={added ? 'default' : 'primary'}
                            disabled={added}
                            loading={addingId === (ex.id || ex.origin)}
                            icon={added ? <CheckOutlined /> : <PlusOutlined />}
                            onClick={() => handleAddExample(ex)}
                          >
                            {added ? 'Added' : 'Add'}
                          </Button>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            ),
          },
          {
            key: 'custom',
            label: (
              <Space size={6}>
                <EditOutlined />
                <span>Custom</span>
              </Space>
            ),
            children: (
              <Form form={customForm} layout='vertical' onFinish={handleAddCustom}>
                <Form.Item
                  name='origin'
                  label='English sentence or phrase'
                  rules={[{ required: true, message: 'Please enter text to practice speaking' }]}
                >
                  <Input.TextArea
                    rows={3}
                    placeholder='e.g. Could you walk me through how this works?'
                  />
                </Form.Item>
                <Form.Item name='translation' label='Translation / Meaning (optional)'>
                  <Input placeholder='e.g. Bạn có thể hướng dẫn tôi cách hoạt động của cái này không?' />
                </Form.Item>
                <Form.Item style={{ marginBottom: 0 }}>
                  <Button
                    type='primary'
                    htmlType='submit'
                    icon={<PlusOutlined />}
                    loading={submittingCustom}
                    block
                  >
                    Add to Speaking Set
                  </Button>
                </Form.Item>
              </Form>
            ),
          },
        ]}
      />
    </Modal>
  )
}
