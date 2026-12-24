import appStyle from '@/style/appStyle.module.scss'
import { appConfig, appSetting } from '@/config/appConfig'
import { useSelector, useDispatch } from '@/core/hooks'
import { IUserConfig } from '@/models/user.model'
import { apiUser } from '@/services/firebase/api/user.api'
import { authAction } from '@/store/reducers/auth.reducer'
import {
  theme,
  Row,
  Col,
  Space,
  Select,
  Switch,
  Button,
  Card,
  Divider,
  Typography,
  Badge,
  Tooltip,
  Flex,
} from 'antd'
import {
  BookOutlined,
  TeamOutlined,
  SoundOutlined,
  LinkOutlined,
  TagsOutlined,
  AppstoreOutlined,
  SaveOutlined,
  RobotOutlined,
  PlayCircleOutlined,
  PauseCircleOutlined,
  CloudSyncOutlined,
} from '@ant-design/icons'
import { useForm, Controller } from 'react-hook-form'
import { useState, useEffect } from 'react'
import clsx from 'clsx'
import { usePrompt } from '@/helpers/hooks'
import { TagManagerForm, BlogTagManagerForm } from '@/views/components'
import {
  GEMINI_MODEL_OPTIONS,
  setUserDefaultAiModel,
  DEFAULT_USER_AI_MODEL,
  GEMINI_TTS_MODEL_OPTIONS,
  DEFAULT_USER_TTS_MODEL,
  setUserDefaultTtsModel,
  TGeminiTtsModel,
  GEMINI_VOICES,
  DEFAULT_USER_TTS_VOICE,
  setUserDefaultTtsVoice,
  TGeminiVoice,
  geminiTtsService,
} from '@/services/gemini'
import { SyncDataCard } from '../profile/SyncDataCard'

const { Text } = Typography

// ─── Reusable sub-components ────────────────────────────────────────────────

interface SectionCardProps {
  icon: React.ReactNode
  title: string
  description?: string
  children: React.ReactNode
}

const SectionCard = ({ icon, title, description, children }: SectionCardProps) => {
  const { token } = theme.useToken()
  return (
    <Card
      style={{
        borderRadius: token.borderRadiusLG,
        border: `1px solid ${token.colorBorder}`,
        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
        overflow: 'hidden',
      }}
      styles={{ body: { padding: 0 } }}
    >
      {/* Card header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: token.sizeSM,
          padding: `${token.sizeMD}px ${token.sizeLG}px`,
          borderBottom: `1px solid ${token.colorBorder}`,
          background: token.colorFillAlter,
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 36,
            height: 36,
            borderRadius: token.borderRadius,
            background: token.colorPrimaryBg,
            color: token.colorPrimary,
            fontSize: 18,
            flexShrink: 0,
          }}
        >
          {icon}
        </span>
        <div style={{ lineHeight: 1.3 }}>
          <div style={{ fontWeight: 600, fontSize: token.fontSizeLG, color: token.colorText }}>
            {title}
          </div>
          {description && (
            <div style={{ fontSize: token.fontSizeSM, color: token.colorTextDescription }}>
              {description}
            </div>
          )}
        </div>
      </div>

      {/* Card body */}
      <div style={{ padding: `${token.sizeMD}px ${token.sizeLG}px` }}>{children}</div>
    </Card>
  )
}

interface SettingRowProps {
  label: string
  hint?: string
  children: React.ReactNode
  last?: boolean
  stackOnMobile?: boolean
}

const SettingRow = ({ label, hint, children, last, stackOnMobile }: SettingRowProps) => {
  const { token } = theme.useToken()
  return (
    <>
      <Row
        align='middle'
        gutter={[token.size, token.sizeXS]}
        style={{ padding: `${token.sizeXS}px 0` }}
      >
        <Col xs={stackOnMobile ? 24 : 18} sm={14}>
          <Text style={{ fontWeight: 500, color: token.colorText }}>{label}</Text>
          {hint && (
            <div>
              <Text type='secondary' style={{ fontSize: token.fontSizeSM }}>
                {hint}
              </Text>
            </div>
          )}
        </Col>
        <Col
          xs={stackOnMobile ? 24 : 6}
          sm={10}
          style={{ display: 'flex', justifyContent: stackOnMobile ? 'flex-start' : 'flex-end' }}
          className={stackOnMobile ? 'sm:!justify-end' : undefined}
        >
          {children}
        </Col>
      </Row>
      {!last && <Divider style={{ margin: `${token.sizeXS}px 0` }} />}
    </>
  )
}

// ─── Main component ──────────────────────────────────────────────────────────

const Setting = () => {
  const { token } = theme.useToken()
  const { message } = usePrompt()

  // User info comes from Firebase auth state
  const { user } = useSelector((state) => state.auth)
  const dispatch = useDispatch()
  const [isLoading, setIsLoading] = useState(false)
  const [isTestingVoice, setIsTestingVoice] = useState(false)

  const sanitizeConfig = (config?: Partial<IUserConfig> | null): IUserConfig => {
    const cleanConfig = Object.fromEntries(
      Object.entries(config || {}).filter(([_, v]) => v !== undefined),
    )
    return {
      ...appSetting.meta,
      ...cleanConfig,
      itemTags: user?.configuration?.itemTags || [],
      blogTags: user?.configuration?.blogTags || [],
      numberOfDictationSentences:
        config?.numberOfDictationSentences ?? appSetting.meta.numberOfDictationSentences,
      showSyncModal: config?.showSyncModal ?? appSetting.meta.showSyncModal,
      defaultAiModel: config?.defaultAiModel || appSetting.meta.defaultAiModel,
      defaultTtsModel: config?.defaultTtsModel || appSetting.meta.defaultTtsModel,
      defaultTtsVoice: config?.defaultTtsVoice || appSetting.meta.defaultTtsVoice,
    }
  }

  const { control, handleSubmit, reset, watch } = useForm<IUserConfig>({
    defaultValues: sanitizeConfig(user?.configuration),
  })

  useEffect(() => {
    if (user?.configuration) {
      reset(sanitizeConfig(user.configuration))
    }
  }, [user?.configuration, reset])

  useEffect(() => {
    return () => {
      geminiTtsService.stop()
    }
  }, [])

  const watchedTtsVoice = (watch('defaultTtsVoice') as TGeminiVoice) || DEFAULT_USER_TTS_VOICE
  const watchedTtsModel = (watch('defaultTtsModel') as TGeminiTtsModel) || DEFAULT_USER_TTS_MODEL

  const handleTestVoice = async () => {
    if (isTestingVoice) {
      geminiTtsService.stop()
      setIsTestingVoice(false)
      return
    }
    setIsTestingVoice(true)
    try {
      await geminiTtsService.playSpeech(
        'Hello! This is your default Gemini voice for English practice.',
        {
          voice: watchedTtsVoice,
          model: watchedTtsModel,
          onEnd: () => setIsTestingVoice(false),
          onError: () => {
            setIsTestingVoice(false)
            message({
              type: 'warning',
              content: 'Không thể phát thử giọng Gemini TTS. Vui lòng kiểm tra API key.',
            })
          },
        },
      )
    } catch {
      setIsTestingVoice(false)
    }
  }

  const onSubmit = async (data: IUserConfig) => {
    setIsLoading(true)
    try {
      const sanitizedData = sanitizeConfig(data)
      const result = await apiUser.updateUserConfig(sanitizedData)

      if (result.isSuccess) {
        if (sanitizedData.defaultAiModel) {
          setUserDefaultAiModel(sanitizedData.defaultAiModel as any)
        }
        if (sanitizedData.defaultTtsModel) {
          setUserDefaultTtsModel(sanitizedData.defaultTtsModel as TGeminiTtsModel)
        }
        if (sanitizedData.defaultTtsVoice) {
          setUserDefaultTtsVoice(sanitizedData.defaultTtsVoice as TGeminiVoice)
        }
        message({ type: 'success', content: 'Settings saved successfully!' })
        // Update user configuration in Redux store
        dispatch(authAction.updateUserConfig(sanitizedData))
      } else {
        message({ type: 'error', content: result.message || 'Failed to save settings' })
      }
    } catch (error) {
      console.error('Error saving settings:', error)
      message({ type: 'error', content: 'Failed to save settings. Please try again.' })
    } finally {
      setIsLoading(false)
    }
  }

  const plainOptions: Array<{ label: string; value: number }> = appConfig.references.map(
    (refs) => ({
      label: refs.src,
      value: refs.id,
    }),
  )

  // Study set fields config — avoids repetitive JSX blocks
  type SelectOption = { value: number; label: number }
  const studySetFields: Array<{
    label: string
    name: keyof Pick<
      IUserConfig,
      | 'numberOfWordsInStudySet'
      | 'numberOfPhraseInStudySet'
      | 'numberOfIdiomInStudySet'
      | 'numberOfSlangInStudySet'
      | 'numberOfCollocationsInStudySet'
      | 'numberOfSentencesInStudySet'
      | 'numberOfInteractiveQuiz'
      | 'numberOfDictationSentences'
    >
    defaultKey: keyof typeof appSetting.meta
    options: SelectOption[]
    hint?: string
  }> = [
    {
      label: 'Words',
      name: 'numberOfWordsInStudySet',
      defaultKey: 'numberOfWordsInStudySet',
      options: appSetting.options.secondary,
      hint: 'Vocabulary words per study session',
    },
    {
      label: 'Phrases',
      name: 'numberOfPhraseInStudySet',
      defaultKey: 'numberOfPhraseInStudySet',
      options: appSetting.options.secondary,
      hint: 'Common phrases per session',
    },
    {
      label: 'Idioms',
      name: 'numberOfIdiomInStudySet',
      defaultKey: 'numberOfIdiomInStudySet',
      options: appSetting.options.secondary,
    },
    {
      label: 'Slangs',
      name: 'numberOfSlangInStudySet',
      defaultKey: 'numberOfSlangInStudySet',
      options: appSetting.options.secondary,
    },
    {
      label: 'Collocations',
      name: 'numberOfCollocationsInStudySet',
      defaultKey: 'numberOfCollocationsInStudySet',
      options: appSetting.options.secondary,
    },
    {
      label: 'Sentences',
      name: 'numberOfSentencesInStudySet',
      defaultKey: 'numberOfSentencesInStudySet',
      options: appSetting.options.secondary,
    },
    {
      label: 'Interactive Quiz',
      name: 'numberOfInteractiveQuiz',
      defaultKey: 'numberOfInteractiveQuiz',
      options: appSetting.options.secondary,
      hint: 'Questions used in Interactive Quiz',
    },
    {
      label: 'Dictation',
      name: 'numberOfDictationSentences',
      defaultKey: 'numberOfDictationSentences',
      options: appSetting.options.secondary,
      hint: 'Sentences used in Dictation',
    },
  ]

  return (
    <>
      <h2 className={appStyle.pageTitle}>Settings</h2>

      <div className={clsx(appStyle.bodyContent)}>
        <SyncDataCard />

        <form onSubmit={handleSubmit(onSubmit)}>
          <Flex
            gap={token.size}
            style={{
              flexDirection: 'column',
              margin: '24px auto 0',
            }}
          >
            <Row gutter={[token.size, token.size]}>
              <Col xs={24} sm={12}>
                {/* ── Study Set ── */}
                <SectionCard
                  icon={<BookOutlined />}
                  title='Study Set'
                  description='Configure how many items appear in each study session'
                >
                  {studySetFields.map((field, idx) => (
                    <SettingRow
                      key={field.name}
                      label={field.label}
                      hint={field.hint}
                      last={idx === studySetFields.length - 1}
                    >
                      <Controller
                        control={control}
                        name={field.name}
                        render={({ field: { onChange, value } }) => (
                          <Select
                            style={{ minWidth: 80 }}
                            value={
                              (value as number) ?? (appSetting.meta[field.defaultKey] as number)
                            }
                            defaultValue={appSetting.meta[field.defaultKey] as number}
                            onChange={onChange}
                            options={field.options}
                            size='small'
                          />
                        )}
                      />
                    </SettingRow>
                  ))}
                </SectionCard>
              </Col>
              <Col xs={24} sm={12}>
                {/* ── References ── */}
                <SectionCard
                  icon={<LinkOutlined />}
                  title='References'
                  description='Select active reference sources'
                >
                  <Controller
                    control={control}
                    name='references'
                    render={({ field: { onChange, value } }) => (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: token.sizeSM }}>
                        {plainOptions.map((opt) => {
                          const activeRefs = (value as number[] | undefined) ?? []
                          const isActive = activeRefs.includes(opt.value)
                          return (
                            <div
                              key={opt.value}
                              onClick={() => {
                                const next = isActive
                                  ? activeRefs.filter((v) => v !== opt.value)
                                  : [...activeRefs, opt.value]
                                onChange(next)
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: `${token.sizeXS}px ${token.sizeSM}px`,
                                borderRadius: token.borderRadius,
                                border: `1px solid ${isActive ? token.colorPrimary : token.colorBorder}`,
                                background: isActive
                                  ? token.colorPrimaryBg
                                  : token.colorBgContainer,
                                cursor: 'pointer',
                                transition: 'all 0.2s',
                              }}
                            >
                              <Text style={{ fontWeight: 500, color: token.colorText }}>
                                {opt.label}
                              </Text>
                              <Badge
                                status={isActive ? 'processing' : 'default'}
                                text={
                                  <Text
                                    style={{
                                      fontSize: token.fontSizeSM,
                                      color: isActive
                                        ? token.colorPrimary
                                        : token.colorTextDescription,
                                    }}
                                  >
                                    {isActive ? 'Active' : 'Inactive'}
                                  </Text>
                                }
                              />
                            </div>
                          )
                        })}
                      </div>
                    )}
                  />
                </SectionCard>
              </Col>
            </Row>

            {/* ── Community, Player & Sync Modal ── */}
            <Row gutter={[token.size, token.size]}>
              <Col xs={24} sm={8}>
                <SectionCard
                  icon={<TeamOutlined />}
                  title='Community'
                  description='Sharing resources & features'
                >
                  <SettingRow label='Community' last>
                    <Controller
                      control={control}
                      name='community'
                      render={({ field: { onChange, value } }) => (
                        <Switch
                          checked={value}
                          onChange={onChange}
                          checkedChildren='On'
                          unCheckedChildren='Off'
                        />
                      )}
                    />
                  </SettingRow>
                </SectionCard>
              </Col>

              <Col xs={24} sm={8}>
                <SectionCard
                  icon={<SoundOutlined />}
                  title='Player'
                  description='Audio player visibility'
                >
                  <SettingRow label='Show Player' last>
                    <Controller
                      control={control}
                      name='showPlayer'
                      render={({ field: { onChange, value } }) => (
                        <Switch
                          checked={value}
                          onChange={onChange}
                          checkedChildren='On'
                          unCheckedChildren='Off'
                        />
                      )}
                    />
                  </SettingRow>
                </SectionCard>
              </Col>

              <Col xs={24} sm={8}>
                <SectionCard
                  icon={<CloudSyncOutlined />}
                  title='Sync Modal'
                  description='Auto sync prompt on load'
                >
                  <SettingRow label='Show Sync Modal' last>
                    <Controller
                      control={control}
                      name='showSyncModal'
                      render={({ field: { onChange, value } }) => (
                        <Switch
                          checked={value !== false}
                          onChange={onChange}
                          checkedChildren='On'
                          unCheckedChildren='Off'
                        />
                      )}
                    />
                  </SettingRow>
                </SectionCard>
              </Col>
            </Row>

            <Row gutter={[token.size, token.size]}>
              <Col xs={24} sm={12}>
                {/* ── AI Preferences & Resilient Fallback ── */}
                <SectionCard
                  icon={<RobotOutlined />}
                  title='Trí tuệ nhân tạo (AI Engine)'
                  description='Cấu hình mô hình AI mặc định và cơ chế tự động chuyển đổi khi vượt hạn mức Free Tier'
                >
                  <SettingRow
                    label='Mô hình AI mặc định'
                    hint='Mô hình được ưu tiên gọi đầu tiên. Nếu gặp giới hạn request (Rate Limit 429 trên gói Free Tier), hệ thống sẽ tự động gọi ngầm các model khác (3.8 Flash, 3.5 Flash, 2.5 Flash...) cho đến khi thành công.'
                    stackOnMobile
                    last
                  >
                    <Controller
                      name='defaultAiModel'
                      control={control}
                      render={({ field: { value, onChange } }) => (
                        <Select
                          value={value || DEFAULT_USER_AI_MODEL}
                          onChange={onChange}
                          options={GEMINI_MODEL_OPTIONS.map((opt) => ({
                            value: opt.value,
                            label: (
                              <Tooltip title={opt.desc} placement='topLeft'>
                                <div style={{ fontWeight: 600 }}>{opt.label}</div>
                              </Tooltip>
                            ),
                          }))}
                          style={{ width: '100%', maxWidth: 280 }}
                          popupMatchSelectWidth={340}
                        />
                      )}
                    />
                  </SettingRow>
                </SectionCard>
              </Col>
              <Col xs={24} sm={12}>
                {/* ── Voice & Gemini TTS Preferences ── */}
                <SectionCard
                  icon={<SoundOutlined />}
                  title='Giọng đọc & Gemini TTS'
                  description='Cấu hình giọng đọc và mô hình Gemini TTS mặc định sử dụng chung cho toàn ứng dụng'
                >
                  <SettingRow
                    label='Mô hình Gemini TTS mặc định'
                    hint='Model TTS ưu tiên khi tạo giọng đọc. Nếu gặp lỗi hoặc vượt hạn mức (429), hệ thống tự động chuyển sang các TTS model dự phòng.'
                    stackOnMobile
                  >
                    <Controller
                      name='defaultTtsModel'
                      control={control}
                      render={({ field: { value, onChange } }) => (
                        <Select
                          value={value || DEFAULT_USER_TTS_MODEL}
                          onChange={onChange}
                          options={GEMINI_TTS_MODEL_OPTIONS.map((opt) => ({
                            value: opt.value,
                            label: (
                              <Tooltip title={opt.desc} placement='topLeft'>
                                <div style={{ fontWeight: 600 }}>{opt.label}</div>
                              </Tooltip>
                            ),
                          }))}
                          style={{ width: '100%', maxWidth: 280 }}
                          popupMatchSelectWidth={340}
                        />
                      )}
                    />
                  </SettingRow>

                  <SettingRow
                    label='Giọng đọc mặc định'
                    hint='Áp dụng mặc định cho phát âm từ vựng, ví dụ, Dictation, Shadowing, Listening Player và TOEIC.'
                    stackOnMobile
                    last
                  >
                    <Space style={{ width: '100%', maxWidth: 280 }} align='center'>
                      <Controller
                        name='defaultTtsVoice'
                        control={control}
                        render={({ field: { value, onChange } }) => (
                          <Select
                            value={value || DEFAULT_USER_TTS_VOICE}
                            onChange={onChange}
                            options={GEMINI_VOICES.map((opt) => ({
                              value: opt.value,
                              label: (
                                <Tooltip title={opt.desc} placement='topLeft'>
                                  <div style={{ fontWeight: 600 }}>{opt.label}</div>
                                </Tooltip>
                              ),
                            }))}
                            style={{ flex: 1, minWidth: 185 }}
                            popupMatchSelectWidth={320}
                          />
                        )}
                      />
                      <Tooltip title={isTestingVoice ? 'Dừng nghe thử' : 'Nghe thử giọng đọc'}>
                        <Button
                          icon={isTestingVoice ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                          onClick={handleTestVoice}
                        >
                          {isTestingVoice ? 'Dừng' : 'Thử'}
                        </Button>
                      </Tooltip>
                    </Space>
                  </SettingRow>
                </SectionCard>
              </Col>
            </Row>

            <Row gutter={[token.size, token.size]}>
              <Col xs={24} sm={12}>
                {/* ── Item Tags ── */}
                <SectionCard
                  icon={<TagsOutlined />}
                  title='Item Tags'
                  description='Manage tags used for vocabulary items'
                >
                  <TagManagerForm />
                </SectionCard>
              </Col>

              <Col xs={24} sm={12}>
                {/* ── Blog Categories ── */}
                <SectionCard
                  icon={<AppstoreOutlined />}
                  title='Blog Categories'
                  description='Manage categories for blog posts'
                >
                  <BlogTagManagerForm />
                </SectionCard>
              </Col>
            </Row>

            {/* ── Save button ── */}
            <div
              style={{
                position: 'sticky',
                bottom: 'var(--app-footer-height, 0px)',
                zIndex: 10,
                display: 'flex',
                justifyContent: 'center',
                padding: `${token.sizeSM}px ${token.sizeMD}px`,
              }}
            >
              <Button
                type='primary'
                htmlType='submit'
                loading={isLoading}
                icon={<SaveOutlined />}
                size='large'
                style={{ minWidth: 220, borderRadius: token.borderRadiusLG }}
              >
                Save Settings
              </Button>
            </div>
          </Flex>
        </form>
      </div>
    </>
  )
}

export default Setting
