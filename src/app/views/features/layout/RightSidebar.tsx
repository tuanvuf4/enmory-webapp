import { Skeleton, Space } from 'antd'
import { useItem, usePrefetchAllIotd, useSelector } from '@/core/hooks'
import { IIotdDoc } from '@/models/item.model'
import { Item } from '@/views/features/item/Item'
import { Widget } from '@/views/features/widget/Widget'
import { InteractiveQuiz } from '../interactiveQuiz'

interface IIotdItemRowProps {
  iotd?: IIotdDoc | null
  isLoadingPrefetch?: boolean
}

const IotdCompactRow: React.FC<IIotdItemRowProps> = ({ iotd, isLoadingPrefetch }) => {
  const itemId = iotd?.itemId || (iotd as any)?.item?.id
  const { data: item, isLoading } = useItem(itemId || '', !!itemId)

  if (!itemId) return null

  if (isLoading || isLoadingPrefetch) {
    return <Skeleton active title={false} paragraph={{ rows: 2 }} />
  }

  const displayItem = item || (iotd as any)?.item
  if (!displayItem || !displayItem.origin) return null

  if (iotd?.catId && displayItem?.catId && Number(iotd.catId) !== Number(displayItem.catId)) {
    return null
  }

  return <Item compact reload data={displayItem} />
}

export const RightSidebar: React.FC = () => {
  const { isAuth } = useSelector((state) => state.auth)
  const iotdState = useSelector((state) => state.iotd) || {}
  const {
    word = null,
    phrase = null,
    idiom = null,
    slang = null,
    collocation = null,
    sentence = null,
  } = iotdState

  const { isLoading, isError } = usePrefetchAllIotd(isAuth)
  const iotdList = [word, phrase, collocation, sentence, idiom, slang]
  const hasAnyIotd = iotdList.some((entry) => Boolean(entry?.itemId || (entry as any)?.item?.id))

  return (
    <div className='lg:sticky lg:top-4'>
      <Space direction='vertical' size={16} style={{ width: '100%' }}>
        <Widget title='Interactive Quiz'>
          <InteractiveQuiz />
        </Widget>

        {hasAnyIotd && (
          <Widget title='Items of the day'>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {iotdList.map((entry, idx) => (
                <IotdCompactRow
                  key={entry?.itemId || (entry as any)?.item?.id || idx}
                  iotd={entry}
                  isLoadingPrefetch={isLoading && !isError}
                />
              ))}
            </div>
          </Widget>
        )}
      </Space>
    </div>
  )
}
