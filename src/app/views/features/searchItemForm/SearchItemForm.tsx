import appStyle from '@/style/appStyle.module.scss'
import {
  FilterOutlined,
  SyncOutlined,
  SearchOutlined,
  Loading3QuartersOutlined,
  CloseCircleOutlined,
  CloseOutlined,
  InboxOutlined,
  StarOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
  PlusOutlined,
} from '@ant-design/icons'
import { useItemSearchParams, useSelector } from '@/core/hooks'
import {
  useAutoComplete,
  useBlogModal,
  useItemModal,
  useLoading,
  useMediaUploadModal,
} from '@/helpers/hooks'
import { orderByOptions } from '@/models/app.model'
import { IFormSearchItem } from '@/models/formSearch.model'
import { ECategory } from '@/models/item.model'
import { theme, Button, AutoComplete, Input, Dropdown, Select, Switch, MenuProps } from 'antd'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { useLocation } from 'react-router-dom'
import { NotFound, TagSelect } from '@/views/components'
import { initSearchFormItem } from '@/constant/index'
import { initItem } from '../modals/itemModal'
import { BaseOptionType } from 'antd/es/select'
import { itemApi } from '@/services/firebase'
import { addNewType } from '../header'

interface ISearchFormComp {
  filter?: boolean
  submit?: boolean
}

export const SearchItemForm: React.FC<ISearchFormComp> = ({ filter = true }) => {
  const { token } = theme.useToken()

  const themeMode = useSelector((state) => state.setting.themeMode)

  const isLight = themeMode === 'light'

  const location = useLocation()
  const { showLoading, hideLoading } = useLoading()

  const { urlParams, setUrlParams, navigateWithParams } = useItemSearchParams()

  const { openItemModal } = useItemModal()
  const { openBlogModal } = useBlogModal()
  const { openMediaUploadModal } = useMediaUploadModal()

  const isSelectingRef = useRef(false)

  const { categories } = useSelector((state) => state.setting)

  const { control, handleSubmit, reset, watch, getValues, setValue } = useForm<IFormSearchItem>({
    defaultValues: urlParams || initSearchFormItem,
  })

  const keyword = watch('keyword')
  const cat = watch('cat')
  const archive = watch('archive')
  const favorite = watch('favorite')
  const tags = watch('tags')
  const [filterOpen, setFilterOpen] = useState(false)

  const activeFilterCount =
    (archive ? 1 : 0) +
    (favorite ? 1 : 0) +
    (tags && tags.length > 0 ? 1 : 0) +
    (cat !== undefined && cat !== ECategory.ALL ? 1 : 0)

  const handleTagUpdated = (previousValue: string, nextValue: string) => {
    const currentTags = getValues('tags') || []
    const nextTags = Array.from(
      new Set(currentTags.map((tag) => (tag === previousValue ? nextValue : tag))),
    )
    setValue('tags', nextTags)
  }

  const handleTagDeleted = (deletedValue: string) => {
    const currentTags = getValues('tags') || []
    setValue(
      'tags',
      currentTags.filter((tag) => tag !== deletedValue),
    )
  }

  const { options, isSearching } = useAutoComplete(
    {
      keyword: keyword || '',
      cat: cat === ECategory.ALL ? 0 : Number(cat),
    },
    'item',
    false,
  )

  const trimmedKeyword = (keyword || '').trim()

  const hasExactMatch = useMemo(() => {
    if (!trimmedKeyword) return true
    return options.some(
      (opt) =>
        (opt.origin || opt.value || '').trim().toLowerCase() === trimmedKeyword.toLowerCase(),
    )
  }, [options, trimmedKeyword])

  const searchOptions = useMemo(() => {
    if (!trimmedKeyword || hasExactMatch || options.length === 0) {
      return options
    }

    const addOption: BaseOptionType = {
      key: '__ADD_NEW_ITEM__',
      id: '__ADD_NEW_ITEM__',
      value: trimmedKeyword,
      origin: trimmedKeyword,
      isAddOption: true,
      label: (
        <NotFound
          label={<span style={{ color: token.colorText }}>Add this item</span>}
          onClickBtn={() => {
            openItemModal('add', {
              ...initItem,
              origin: getValues('keyword'),
            })
          }}
        />
      ),
    }

    return [...options, addOption]
  }, [options, trimmedKeyword, hasExactMatch, token])

  const handleAddMenuClick: MenuProps['onClick'] = (e) => {
    if (e.key === 'ADD_ITEM') openItemModal('add')
    if (e.key === 'ADD_POST' || e.key === 'ADD_BLOG') openBlogModal('add')
    if (e.key === 'ADD_MEDIA') openMediaUploadModal('add')
  }

  const onSelect = async (value: string, option: BaseOptionType) => {
    const currentKeyword = getValues('keyword') || ''
    isSelectingRef.current = true
    setTimeout(() => {
      setValue('keyword', currentKeyword)
      isSelectingRef.current = false
    }, 100)

    if (option.id === '__ADD_NEW_ITEM__' || (option as any).isAddOption) {
      openItemModal('add', {
        ...initItem,
        origin: trimmedKeyword || value,
      })
      return
    }

    const itemToView = (option as any).item
    if (itemToView) {
      openItemModal('view', itemToView)
      return
    }

    try {
      showLoading()

      const { isSuccess, content } = await itemApi.getItemById(option.id)
      if (isSuccess && content) {
        openItemModal('view', content)
      }
    } catch (error) {
      console.error('Error fetching item for view:', error)
    } finally {
      hideLoading()
    }
  }

  const onResetForm = () => {
    location.pathname.includes('library')
      ? setUrlParams(initSearchFormItem, true)
      : onReset({ keyword: '' })
  }

  const onReset = (item?: Partial<IFormSearchItem>) => {
    reset({
      ...getValues(),
      ...item,
      archive: initSearchFormItem.archive,
      favorite: initSearchFormItem.favorite,
      tags: initSearchFormItem.tags,
      cat: initSearchFormItem.cat,
      orderBy: initSearchFormItem.orderBy,
      order: initSearchFormItem.order,
    })
  }

  const onSubmit = (data: IFormSearchItem) => {
    location.pathname.includes('library')
      ? setUrlParams(data, true)
      : navigateWithParams(data, 'library')

    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Sync form with URL params on mount and when URL changes
  useEffect(() => reset(urlParams), [urlParams])

  return (
    <div style={{ color: token.colorText }}>
      <form
        onSubmit={handleSubmit(onSubmit)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: token.size / 2,
        }}
      >
        <Controller
          control={control}
          name={`keyword`}
          render={({ field: { onChange, value } }) => {
            return (
              <div style={{ display: 'flex', flex: '1 0' }}>
                <AutoComplete
                  value={value}
                  notFoundContent={
                    <NotFound
                      label={<span style={{ color: token.colorText }}>Not found</span>}
                      onClickBtn={() => {
                        openItemModal('add', {
                          ...initItem,
                          origin: getValues('keyword'),
                        })
                      }}
                    />
                  }
                  children={
                    <Input
                      style={{ paddingLeft: token.size }}
                      placeholder='Enter keyword...'
                      prefix={
                        <SearchOutlined
                          style={{ color: token.colorTextSecondary, marginRight: token.size / 2 }}
                          onClick={() => handleSubmit(onSubmit)()}
                        />
                      }
                      suffix={
                        isSearching ? (
                          <Loading3QuartersOutlined spin />
                        ) : value ? (
                          <CloseCircleOutlined
                            style={{ fontSize: 16, cursor: 'pointer' }}
                            onClick={() => {
                              onChange('')
                              setUrlParams({ keyword: '' })
                            }}
                          />
                        ) : null
                      }
                    />
                  }
                  style={{
                    flex: '1 0',
                    borderRadius: '999px',
                  }}
                  filterOption={false}
                  options={searchOptions}
                  onSelect={async (value, option) => await onSelect(value, option)}
                  onChange={(text, opt) => {
                    if (isSelectingRef.current || (opt && (opt as any).id)) {
                      return
                    }
                    onChange(text)
                  }}
                />
              </div>
            )
          }}
        />

        {filter && (
          <Dropdown
            trigger={['click']}
            open={filterOpen}
            onOpenChange={setFilterOpen}
            popupRender={() => {
              const borderCol = isLight ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.12)'
              const panelBg = isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(18, 21, 48, 0.95)'
              const sectionDivider = `1px solid ${borderCol}`

              return (
                <div
                  style={{
                    width: 340,
                    maxWidth: 'calc(100vw - 24px)',
                    background: panelBg,
                    border: `1px solid ${borderCol}`,
                    borderRadius: 18,
                    boxShadow: isLight
                      ? '0 20px 50px rgba(15, 23, 42, 0.14)'
                      : '0 20px 50px rgba(0, 0, 0, 0.55)',
                    backdropFilter: 'blur(20px)',
                    WebkitBackdropFilter: 'blur(20px)',
                    overflow: 'hidden',
                  }}
                >
                  {/* Header */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '14px 16px',
                      borderBottom: sectionDivider,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        color: token.colorTextHeading,
                      }}
                    >
                      Filters
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 12.5, color: token.colorTextSecondary }}>
                        {activeFilterCount} active
                      </span>
                      <button
                        type='button'
                        aria-label='Close filters'
                        onClick={() => setFilterOpen(false)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: token.colorTextSecondary,
                          cursor: 'pointer',
                          padding: 2,
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        <CloseOutlined style={{ fontSize: 13 }} />
                      </button>
                    </div>
                  </div>

                  {/* Toggles: Archive & Favorite */}
                  <div
                    style={{
                      padding: '12px 16px',
                      borderBottom: sectionDivider,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          fontSize: 13.5,
                          fontWeight: 500,
                          color: token.colorText,
                        }}
                      >
                        <InboxOutlined style={{ color: token.colorTextSecondary, fontSize: 15 }} />
                        Archive
                      </span>
                      <Controller
                        control={control}
                        name='archive'
                        render={({ field: { onChange, value } }) => (
                          <Switch size='small' checked={Boolean(value)} onChange={onChange} />
                        )}
                      />
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          fontSize: 13.5,
                          fontWeight: 500,
                          color: token.colorText,
                        }}
                      >
                        <StarOutlined style={{ color: token.colorTextSecondary, fontSize: 15 }} />
                        Favorite
                      </span>
                      <Controller
                        control={control}
                        name='favorite'
                        render={({ field: { onChange, value } }) => (
                          <Switch size='small' checked={Boolean(value)} onChange={onChange} />
                        )}
                      />
                    </div>
                  </div>

                  {/* Body: Tags, Category, Sort by */}
                  <div
                    style={{
                      padding: '14px 16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 14,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: token.colorTextHeading,
                          marginBottom: 6,
                        }}
                      >
                        Tags
                      </div>
                      <Controller
                        control={control}
                        name='tags'
                        render={({ field: { onChange, value } }) => (
                          <TagSelect
                            className={appStyle.full}
                            value={value || []}
                            onChange={onChange}
                            onTagUpdated={handleTagUpdated}
                            onTagDeleted={handleTagDeleted}
                          />
                        )}
                      />
                    </div>

                    <div>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: token.colorTextHeading,
                          marginBottom: 6,
                        }}
                      >
                        Category
                      </div>
                      <Controller
                        control={control}
                        name='cat'
                        render={({ field: { onChange, value } }) => (
                          <Select
                            className={appStyle.full}
                            value={value}
                            onChange={onChange}
                            options={categories}
                            defaultValue={ECategory.ALL}
                            placeholder='Category'
                          />
                        )}
                      />
                    </div>

                    <div>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: token.colorTextHeading,
                          marginBottom: 6,
                        }}
                      >
                        Sort by
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Controller
                          control={control}
                          name='orderBy'
                          render={({ field: { onChange, value } }) => (
                            <Select
                              style={{ flex: 1, minWidth: 0 }}
                              value={value}
                              onChange={onChange}
                              options={orderByOptions}
                              defaultValue='created_date'
                            />
                          )}
                        />

                        <Controller
                          control={control}
                          name='order'
                          render={({ field: { onChange, value } }) => {
                            const currentOrder = (value || 'DESC').toUpperCase()
                            return (
                              <div
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  padding: 3,
                                  borderRadius: 10,
                                  border: `1px solid ${borderCol}`,
                                  background: isLight
                                    ? 'rgba(15, 23, 42, 0.03)'
                                    : 'rgba(255, 255, 255, 0.04)',
                                  flexShrink: 0,
                                }}
                              >
                                <button
                                  type='button'
                                  onClick={() => onChange('DESC')}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '5px 9px',
                                    borderRadius: 8,
                                    border: 'none',
                                    fontSize: 12.5,
                                    fontWeight: currentOrder === 'DESC' ? 600 : 500,
                                    cursor: 'pointer',
                                    background:
                                      currentOrder === 'DESC'
                                        ? 'rgba(99, 102, 241, 0.16)'
                                        : 'transparent',
                                    color:
                                      currentOrder === 'DESC'
                                        ? token.colorPrimary
                                        : token.colorTextSecondary,
                                  }}
                                >
                                  <ArrowDownOutlined style={{ fontSize: 11 }} />
                                  Desc
                                </button>
                                <button
                                  type='button'
                                  onClick={() => onChange('ASC')}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '5px 9px',
                                    borderRadius: 8,
                                    border: 'none',
                                    fontSize: 12.5,
                                    fontWeight: currentOrder === 'ASC' ? 600 : 500,
                                    cursor: 'pointer',
                                    background:
                                      currentOrder === 'ASC'
                                        ? 'rgba(99, 102, 241, 0.16)'
                                        : 'transparent',
                                    color:
                                      currentOrder === 'ASC'
                                        ? token.colorPrimary
                                        : token.colorTextSecondary,
                                  }}
                                >
                                  <ArrowUpOutlined style={{ fontSize: 11 }} />
                                  Asc
                                </button>
                              </div>
                            )
                          }}
                        />
                      </div>
                    </div>

                    {/* Footer actions */}
                    <div style={{ display: 'flex', gap: 8, paddingTop: 4 }}>
                      <Button
                        style={{ flex: 1, borderRadius: 12, height: 38, fontWeight: 600 }}
                        onClick={() => onResetForm()}
                      >
                        Reset
                      </Button>
                      <Button
                        type='primary'
                        htmlType='submit'
                        style={{
                          flex: 1.4,
                          borderRadius: 12,
                          height: 38,
                          fontWeight: 600,
                          background: '#4f46e5',
                          borderColor: '#4f46e5',
                        }}
                        onClick={() => {
                          handleSubmit(onSubmit)()
                          setFilterOpen(false)
                        }}
                      >
                        Apply filters
                      </Button>
                    </div>
                  </div>
                </div>
              )
            }}
          >
            <Button
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                borderRadius: 12,
                paddingInline: 12,
                height: 38,
                fontWeight: 600,
                borderColor:
                  activeFilterCount > 0 || filterOpen ? token.colorPrimary : token.colorBorder,
                color: activeFilterCount > 0 || filterOpen ? token.colorPrimary : token.colorText,
              }}
            >
              <FilterOutlined />
              <span className={appStyle.fromTablet}>Filters</span>
              {activeFilterCount > 0 && (
                <span
                  className={appStyle.fromTablet}
                  style={{
                    minWidth: 18,
                    height: 18,
                    padding: '0 5px',
                    borderRadius: 9999,
                    background: '#4f46e5',
                    color: '#ffffff',
                    fontSize: 11,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {activeFilterCount}
                </span>
              )}
            </Button>
          </Dropdown>
        )}

        <Button
          className={appStyle.fromTablet}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={() => onResetForm()}
        >
          <SyncOutlined />
        </Button>

        <Dropdown
          trigger={['click']}
          menu={{ items: addNewType, onClick: handleAddMenuClick }}
          placement='bottomRight'
        >
          <Button type='primary' icon={<PlusOutlined />}>
            <span className={appStyle.fromTablet}>Add</span>
          </Button>
        </Dropdown>
      </form>
    </div>
  )
}
