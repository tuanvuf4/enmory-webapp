import React, { useEffect } from 'react'
import { Button, Form, Input, Modal, Space } from 'antd'
import { PlusOutlined, SaveOutlined } from '@ant-design/icons'
import { ICreateFlashCardPayload, IFlashCard } from '@/models/flashCard.model'

interface FlashCardModalProps {
  open: boolean
  editingCard?: IFlashCard | null
  onClose: () => void
  onSave: (payload: ICreateFlashCardPayload, cardId?: string) => void
}

export const FlashCardModal: React.FC<FlashCardModalProps> = ({
  open,
  editingCard,
  onClose,
  onSave,
}) => {
  const [form] = Form.useForm<ICreateFlashCardPayload>()
  const isEditing = Boolean(editingCard)

  useEffect(() => {
    if (!open) return
    if (editingCard) {
      form.setFieldsValue({
        front: editingCard.front,
        back: editingCard.back,
        note: editingCard.note || '',
      })
    } else {
      form.resetFields()
    }
  }, [open, editingCard, form])

  const handleSubmit = async (keepOpen = false) => {
    try {
      const values = await form.validateFields()
      onSave(values, editingCard?.id)
      if (keepOpen && !isEditing) {
        form.resetFields()
      } else {
        onClose()
      }
    } catch {
      // Form validation errors are displayed inline
    }
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={isEditing ? 'Edit Flash Card' : 'Create Local Flash Card'}
      destroyOnClose
      width={500}
      footer={
        <Space>
          <Button onClick={onClose}>Cancel</Button>
          {!isEditing && (
            <Button icon={<PlusOutlined />} onClick={() => handleSubmit(true)}>
              Save &amp; Add Another
            </Button>
          )}
          <Button type='primary' icon={<SaveOutlined />} onClick={() => handleSubmit(false)}>
            {isEditing ? 'Update' : 'Save'}
          </Button>
        </Space>
      }
    >
      <Form form={form} layout='vertical' style={{ marginTop: 12 }}>
        <Form.Item
          name='front'
          label='Front (Word / Phrase / Question)'
          rules={[
            { required: true, message: 'Please enter the front content' },
            { whitespace: true, message: 'Front content cannot be empty' },
          ]}
        >
          <Input.TextArea
            rows={2}
            placeholder='e.g. Serendipity'
            autoFocus
            maxLength={500}
            showCount
          />
        </Form.Item>

        <Form.Item
          name='back'
          label='Back (Meaning / Translation / Answer)'
          rules={[
            { required: true, message: 'Please enter the back content' },
            { whitespace: true, message: 'Back content cannot be empty' },
          ]}
        >
          <Input.TextArea
            rows={2}
            placeholder='e.g. Tình cờ gặp may mắn'
            maxLength={500}
            showCount
          />
        </Form.Item>

        <Form.Item name='note' label='Note / Example (Optional)'>
          <Input.TextArea
            rows={2}
            placeholder='e.g. /ˌser.ənˈdɪp.ə.ti/ — Finding this café was pure serendipity.'
            maxLength={500}
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
