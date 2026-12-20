import React, { PropsWithChildren } from 'react'
import { Flex, theme } from 'antd'
import appStyle from '@/style/appStyle.module.scss'
import clsx from 'clsx'

interface IProps {
  title?: string
  titleIcon?: string | React.ReactNode
  className?: {
    wrapper: string
  }
  styles?: {
    wrapper?: React.CSSProperties
    title?: React.CSSProperties
    content?: React.CSSProperties
  }
}

export const Widget: React.FC<PropsWithChildren & IProps> = ({
  children,
  title,
  titleIcon,
  styles,
}) => {
  const { token } = theme.useToken()

  return (
    <div
      className={clsx(appStyle.box, 'transition-[border-color,box-shadow] duration-300')}
      style={{ ...styles?.wrapper }}
    >
      {title && (
        <Flex
          align='center'
          gap={token.size / 2}
          style={{
            marginBottom: 14,
            ...styles?.title,
          }}
        >
          {titleIcon ? (
            titleIcon
          ) : (
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '9999px',
                background: token.colorPrimary,
                boxShadow: `0 0 10px ${token.colorPrimary}`,
                flexShrink: 0,
              }}
            />
          )}
          <h3
            className='m-0'
            style={{
              fontSize: 13,
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: token.colorTextHeading,
            }}
          >
            {title}
          </h3>
        </Flex>
      )}

      {styles?.content ? <div style={{ ...styles?.content }}>{children}</div> : children}
    </div>
  )
}
