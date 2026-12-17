import React, { PropsWithChildren } from 'react'
import { theme } from 'antd'

interface IProps {
  title?: string
  styles?: {
    wrapper?: React.CSSProperties
    title?: React.CSSProperties
    content?: React.CSSProperties
  }
}

export const Widget: React.FC<PropsWithChildren & IProps> = ({ children, title, styles }) => {
  const { token } = theme.useToken()

  return (
    <div
      className='transition-[border-color,box-shadow] duration-300'
      style={{
        padding: 20,
        borderRadius: 24,
        background: token.colorBgWidget,
        border: `1px solid ${token.colorBorder}`,
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        boxShadow: '0 12px 36px rgba(0, 0, 0, 0.14)',
        ...styles?.wrapper,
      }}
    >
      {title && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 14,
            ...styles?.title,
          }}
        >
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
        </div>
      )}

      <div style={{ ...styles?.content }}>{children}</div>
    </div>
  )
}
