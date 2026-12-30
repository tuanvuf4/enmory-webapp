import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Input, Modal, Space, Tag, message, theme } from 'antd'
import {
  CopyOutlined,
  DownloadOutlined,
  EditOutlined,
  SaveOutlined,
  UploadOutlined,
} from '@ant-design/icons'

export interface JsonModalProps {
  open: boolean
  title?: string
  data?: any
  initialEditMode?: boolean
  editOnly?: boolean
  allowImportFile?: boolean
  saveButtonText?: string
  placeholder?: string
  onClose: () => void
  onSaveJson?: (jsonText: string) => Promise<boolean | void> | boolean | void
}

const MAX_PREVIEW_CHARS = 30000

export const JsonModal: React.FC<JsonModalProps> = ({
  open,
  title = 'Record',
  data,
  initialEditMode = false,
  editOnly = false,
  allowImportFile = false,
  saveButtonText = 'Lưu JSON',
  placeholder = 'Dán nội dung JSON vào đây...',
  onClose,
  onSaveJson,
}) => {
  const { token } = theme.useToken()
  const [isEditingJson, setIsEditingJson] = useState<boolean>(initialEditMode)
  const [editingJsonText, setEditingJsonText] = useState<string>('')
  const [showFullJson, setShowFullJson] = useState<boolean>(false)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const formattedJson = useMemo(() => {
    if (data === undefined || data === null) return ''
    try {
      return typeof data === 'string' ? data : JSON.stringify(data, null, 2)
    } catch {
      return ''
    }
  }, [data])

  const isHugeJson = formattedJson.length > MAX_PREVIEW_CHARS

  useEffect(() => {
    if (open) {
      setIsEditingJson(initialEditMode)
      setEditingJsonText(initialEditMode ? formattedJson : '')
      setShowFullJson(false)
    }
  }, [open, initialEditMode, formattedJson])

  const handleClose = () => {
    setIsEditingJson(initialEditMode)
    setShowFullJson(false)
    onClose()
  }

  const handleSave = async (overrideText?: string) => {
    if (!onSaveJson) return
    const text = overrideText !== undefined ? overrideText : editingJsonText
    setIsSaving(true)
    try {
      const result = await onSaveJson(text)
      if (result !== false) {
        if (editOnly) {
          handleClose()
        } else {
          setIsEditingJson(false)
        }
      }
    } finally {
      setIsSaving(false)
    }
  }

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    try {
      const text = await file.text()
      setEditingJsonText(text)
      if (editOnly && onSaveJson) {
        await handleSave(text)
      } else {
        message.success(`Đã nạp nội dung từ "${file.name}"`)
      }
    } catch {
      message.error('Không thể đọc file JSON.')
    }
  }

  const handleDownload = () => {
    try {
      const blob = new Blob([formattedJson], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${title || 'record'}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      message.error('Không thể tạo file tải về')
    }
  }

  const handleCopy = () => {
    const textToCopy = isEditingJson ? editingJsonText : formattedJson
    if (textToCopy) {
      navigator.clipboard.writeText(textToCopy)
      message.success('Đã sao chép JSON!')
    }
  }

  return (
    <Modal
      title={
        <Space wrap>
          <span>Dữ liệu JSON: {title}</span>
          {isEditingJson && <Tag color='orange'>Chế độ chỉnh sửa</Tag>}
          {!isEditingJson && isHugeJson && (
            <Tag color='warning'>~{Math.round(formattedJson.length / 1024)} KB</Tag>
          )}
        </Space>
      }
      open={open}
      onCancel={handleClose}
      width={750}
      destroyOnClose
      footer={
        isEditingJson
          ? [
              ...(allowImportFile
                ? [
                    <Button
                      key='import-file'
                      icon={<UploadOutlined />}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Import JSON
                    </Button>,
                  ]
                : []),
              <Button
                key='cancel-edit'
                onClick={() => {
                  if (editOnly) {
                    handleClose()
                  } else {
                    setIsEditingJson(false)
                  }
                }}
              >
                Cancel
              </Button>,
              <Button
                key='save-edit'
                type='primary'
                icon={<SaveOutlined />}
                loading={isSaving}
                onClick={() => handleSave()}
              >
                {saveButtonText}
              </Button>,
            ]
          : [
              ...(onSaveJson
                ? [
                    <Button
                      key='edit'
                      icon={<EditOutlined />}
                      onClick={() => {
                        setEditingJsonText(formattedJson)
                        setIsEditingJson(true)
                      }}
                    >
                      Sửa JSON
                    </Button>,
                  ]
                : []),
              <Button key='download' icon={<DownloadOutlined />} onClick={handleDownload}>
                Tải file JSON
              </Button>,
              <Button key='copy' icon={<CopyOutlined />} onClick={handleCopy}>
                Copy JSON
              </Button>,
              <Button key='close' type='primary' onClick={handleClose}>
                Đóng
              </Button>,
            ]
      }
    >
      {isEditingJson ? (
        <>
          {allowImportFile && (
            <input
              ref={fileInputRef}
              type='file'
              accept='.json,application/json'
              style={{ display: 'none' }}
              onChange={handleImportFileChange}
            />
          )}
          {!editOnly && isHugeJson && (
            <Alert
              type='warning'
              showIcon
              style={{ marginBottom: 12 }}
              message='Cảnh báo dữ liệu lớn'
              description='Dữ liệu này có kích thước rất lớn, chỉnh sửa trực tiếp trong trình duyệt có thể gây giật lag.'
            />
          )}
          <Input.TextArea
            rows={20}
            value={editingJsonText}
            onChange={(e) => setEditingJsonText(e.target.value)}
            placeholder={placeholder}
            style={{
              fontFamily: 'monospace',
              fontSize: 12,
              backgroundColor: token.colorBgContainerDisabled || '#1f1f1f',
              color: token.colorText,
            }}
          />
        </>
      ) : (
        <>
          {isHugeJson && (
            <Alert
              type='warning'
              showIcon
              style={{ marginBottom: 12 }}
              message={`Dữ liệu JSON lớn (~${Math.round(formattedJson.length / 1024)} KB)`}
              description={
                <Space direction='vertical' size={4}>
                  <span>
                    {showFullJson
                      ? 'Đang hiển thị toàn bộ nội dung JSON (có thể gây giật lag).'
                      : 'Đã giới hạn hiển thị 30,000 ký tự đầu để giao diện luôn mượt mà. Bạn có thể Copy hoặc Tải file JSON về máy.'}
                  </span>
                  <Button size='small' onClick={() => setShowFullJson(!showFullJson)}>
                    {showFullJson ? 'Thu gọn hiển thị' : 'Hiển thị toàn bộ dữ liệu'}
                  </Button>
                </Space>
              }
            />
          )}
          <pre
            style={{
              maxHeight: 500,
              overflow: 'auto',
              backgroundColor: token.colorBgContainerDisabled || '#1f1f1f',
              color: token.colorText,
              padding: 12,
              borderRadius: 6,
              fontSize: 12,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {isHugeJson && !showFullJson
              ? `${formattedJson.slice(0, MAX_PREVIEW_CHARS)}\n\n/* ... Đã ẩn ${formattedJson.length - MAX_PREVIEW_CHARS} ký tự còn lại để tối ưu UI ... */`
              : formattedJson}
          </pre>
        </>
      )}
    </Modal>
  )
}
