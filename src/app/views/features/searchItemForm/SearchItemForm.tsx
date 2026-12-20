import appStyle from '@/style/appStyle.module.scss'
import {
  FilterOutlined,
  SyncOutlined,
  SearchOutlined,
  Loading3QuartersOutlined,
  CloseCircleOutlined,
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
import { orderByOptions, orderOptions } from '@/models/app.model'
import { IFormSearchItem } from '@/models/formSearch.model'
import { ECategory } from '@/models/item.model'
import {
  theme,
  Button,
  AutoComplete,
  Input,
  Dropdown,
  Checkbox,
  Select,
  Flex,
  MenuProps,
} from 'antd'
import { useEffect, useMemo, useRef } from 'react'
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
  resetForm?: boolean
  submit?: boolean
}

export const SearchItemForm: React.FC<ISearchFormComp> = ({ filter = true, resetForm = true }) => {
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
                      style={{ borderRadius: '999px', paddingLeft: token.size }}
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
            arrow
            popupRender={() => (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: token.size / 2,
                  width: 280,
                  background: isLight
                    ? 'color-mix(in srgb, #ffffff 94%, #edebff 6%)'
                    : 'rgba(10, 12, 44, 0.92)',
                  border: `1px solid ${
                    isLight
                      ? 'color-mix(in srgb, #d7d9ef 80%, transparent)'
                      : 'rgba(120, 100, 255, 0.18)'
                  }`,
                  borderRadius: token.size * 0.75,
                  padding: token.size / 2,
                  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
                  backdropFilter: token.colorBgBase === '#ffffff' ? 'none' : 'blur(20px)',
                  WebkitBackdropFilter: token.colorBgBase === '#ffffff' ? 'none' : 'blur(20px)',
                }}
              >
                <Controller
                  control={control}
                  name={`archive`}
                  render={({ field: { onChange, value } }) => (
                    <Checkbox
                      className={appStyle.full}
                      checked={value}
                      onChange={(e) => onChange(e.target.checked)}
                    >
                      Archive
                    </Checkbox>
                  )}
                />

                <Controller
                  control={control}
                  name={`favorite`}
                  render={({ field: { onChange, value } }) => (
                    <Checkbox
                      className={appStyle.full}
                      checked={value}
                      onChange={(e) => onChange(e.target.checked)}
                    >
                      Favorite
                    </Checkbox>
                  )}
                />

                <Flex align={'center'} gap={token.size / 2}>
                  <p style={{ margin: 0 }}>Tags:</p>
                </Flex>

                <Controller
                  control={control}
                  name={`tags`}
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

                <p style={{ margin: 0 }}>Category:</p>

                <Controller
                  control={control}
                  name={`cat`}
                  render={({ field: { onChange, value } }) => (
                    <Select
                      className={appStyle.full}
                      value={value}
                      onChange={(e) => onChange(e)}
                      options={categories}
                      defaultValue={ECategory.ALL}
                      placeholder={'Category'}
                    />
                  )}
                />

                <p style={{ margin: 0 }}>Order By:</p>

                <Controller
                  control={control}
                  name={`orderBy`}
                  render={({ field: { onChange, value } }) => (
                    <Select
                      className={appStyle.full}
                      value={value}
                      onChange={(e) => onChange(e)}
                      options={orderByOptions}
                      defaultValue={'created_date'}
                    />
                  )}
                />

                <p style={{ margin: 0 }}>Order:</p>

                <Controller
                  control={control}
                  name={`order`}
                  render={({ field: { onChange, value } }) => (
                    <Select
                      className={appStyle.full}
                      value={value}
                      onChange={(e) => onChange(e)}
                      options={orderOptions}
                      defaultValue={'DESC'}
                    />
                  )}
                />

                <Flex gap={token.size / 2}>
                  <Button className={appStyle.full} onClick={() => onReset()}>
                    Reset
                  </Button>
                  <Button
                    type={'primary'}
                    htmlType='submit'
                    className={appStyle.full}
                    onClick={() => handleSubmit(onSubmit)()}
                  >
                    Apply
                  </Button>
                </Flex>
              </div>
            )}
          >
            <Button
              type='text'
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <FilterOutlined />
            </Button>
          </Dropdown>
        )}

        {resetForm && (
          <Button
            type='text'
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            onClick={() => onResetForm()}
          >
            <SyncOutlined />
          </Button>
        )}

        <Dropdown
          trigger={['click']}
          menu={{ items: addNewType, onClick: handleAddMenuClick }}
          placement='bottomRight'
        >
          <Button type='primary' shape='round' icon={<PlusOutlined />}>
            <span className={appStyle.fromTablet}>Add</span>
          </Button>
        </Dropdown>
      </form>
    </div>
  )
}
