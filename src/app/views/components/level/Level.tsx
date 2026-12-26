import { Flex, Rate, theme, Typography } from 'antd'
import styles from './level.module.scss'
import { EItemLevel } from '../../features/modals/itemModal/data'
import clsx from 'clsx'
import { Star } from 'lucide-react'

interface IPros {
  level: number
  disabled?: boolean
  max?: number
  size?: number
  onChange?: (rate: number) => void
}

export const Level: React.FC<IPros> = ({
  level = EItemLevel.ZERO,
  disabled = true,
  max = EItemLevel.FIVE,
  size = 14,
  onChange,
}) => {
  const { token } = theme.useToken()

  const { Text } = Typography

  return (
    <Flex align='center' justify='center'>
      <Rate
        className={styles.rate}
        character={(item) => {
          return (item.index as number) < level ? (
            <Star
              size={16}
              fill='currentColor'
              strokeWidth={0}
              style={{ fontSize: size }}
              className={clsx(styles.rateItemActive)}
            />
          ) : (
            <Star
              size={16}
              fill='currentColor'
              strokeWidth={0}
              style={{ fontSize: size }}
              className={clsx(styles.rateItemDefault)}
            />
          )
        }}
        disabled={disabled}
        value={level}
        count={disabled ? 1 : max}
        onChange={(rate) => (onChange ? onChange(rate) : '')}
      />
      {disabled && (
        <Text type='secondary' style={{ fontSize: token.fontSizeSM }}>
          ({level})
        </Text>
      )}
    </Flex>
  )
}
