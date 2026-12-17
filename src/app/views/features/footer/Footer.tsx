import { useEffect, useRef } from 'react'
import { Layout } from 'antd'
import { useSelector } from '@/core/hooks'
import { PlayerDock } from '../player/PlayerDock'

export const AppFooter = () => {
  const footerRef = useRef<HTMLDivElement>(null)
  const { isAuth } = useSelector((state) => state.auth)

  useEffect(() => {
    const el = footerRef.current
    if (!el) return

    const updateHeight = () => {
      const height = Math.round(el.getBoundingClientRect().height)
      document.documentElement.style.setProperty('--app-footer-height', `${height}px`)
    }

    updateHeight()
    const observer = new ResizeObserver(updateHeight)
    observer.observe(el)

    return () => {
      observer.disconnect()
      document.documentElement.style.setProperty('--app-footer-height', '0px')
    }
  }, [])

  return (
    <Layout.Footer className='sticky bottom-0 w-full !py-0 !px-4' style={{ zIndex: 999 }}>
      <div ref={footerRef}>{isAuth && <PlayerDock />}</div>
    </Layout.Footer>
  )
}
