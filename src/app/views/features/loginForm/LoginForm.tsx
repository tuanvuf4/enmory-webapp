import { GoogleOutlined, LockOutlined, UserOutlined } from '@ant-design/icons'
import { Button, Divider, Input, Space, theme } from 'antd'
import { Controller, useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { appConfig, EAppType } from '@/config/appConfig'
import { useFirebaseAuth } from '@/core/hooks'
import { ILogin, IUser } from '@/models/user.model'
import appStyle from '@/style/appStyle.module.scss'

interface Login {
  onLoginSuccess?: (uid: IUser) => void
  showBanner?: boolean
}

export const LoginForm: React.FC<Login> = ({ onLoginSuccess, showBanner = true }) => {
  const { token } = theme.useToken()

  const { loginWithEmail, loginWithGoogle, isLoading, authError, errorMsg } = useFirebaseAuth({
    onLoginSuccess,
  })

  const { control, handleSubmit } = useForm<ILogin>({
    defaultValues: {
      email: '',
      password: '',
    },
  })

  const onSubmit = async (data: ILogin) => {
    await loginWithEmail(data)
  }

  const handleGoogleLogin = async () => {
    await loginWithGoogle()
  }

  return (
    <div
      style={{
        width: 440,
        maxWidth: '100%',
        margin: '24px auto',
        padding: '32px 28px',
        borderRadius: 24,
        background: token.colorBgWidget,
        border: `1px solid ${token.colorBorder}`,
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        boxShadow: '0 20px 60px rgba(0, 0, 0, 0.25)',
      }}
    >
      {showBanner && (
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div
            style={{
              width: 52,
              height: 52,
              margin: '0 auto 14px',
              borderRadius: 16,
              background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
              boxShadow: '0 8px 24px rgba(99, 102, 241, 0.45)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 24,
              fontWeight: 800,
            }}
          >
            E
          </div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: token.colorPrimary,
              marginBottom: 6,
            }}
          >
            ENMORY MASTER CLASS
          </div>
          <h2
            style={{
              fontSize: 26,
              fontWeight: 800,
              margin: '0 0 6px',
              color: token.colorTextHeading,
              lineHeight: 1.25,
            }}
          >
            Welcome Back
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: token.colorTextSecondary }}>
            Sign in to continue your vocabulary &amp; fluency journey
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)}>
        <Space direction='vertical' size={14} className={appStyle.full}>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: token.colorTextSecondary,
                marginBottom: 6,
              }}
            >
              Email or Username
            </label>
            <Controller
              control={control}
              name='email'
              render={({ field: { onChange, value } }) => (
                <Input
                  size='large'
                  prefix={<UserOutlined style={{ color: token.colorTextSecondary }} />}
                  value={value}
                  onChange={onChange}
                  placeholder='name@example.com'
                  type='text'
                />
              )}
            />
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: token.colorTextSecondary,
                marginBottom: 6,
              }}
            >
              Password
            </label>
            <Controller
              control={control}
              name='password'
              render={({ field: { onChange, value } }) => (
                <Input.Password
                  size='large'
                  prefix={<LockOutlined style={{ color: token.colorTextSecondary }} />}
                  value={value}
                  onChange={onChange}
                  placeholder='Enter your password'
                />
              )}
            />
          </div>

          {(errorMsg || authError) && (
            <div
              style={{
                color: token.colorError,
                fontSize: 13,
                textAlign: 'center',
                padding: '8px 12px',
                borderRadius: 12,
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
              }}
            >
              {errorMsg || authError}
            </div>
          )}

          <Button
            className={appStyle.full}
            type='primary'
            size='large'
            shape='round'
            htmlType='submit'
            loading={isLoading}
            style={{
              height: 44,
              fontWeight: 700,
              marginTop: 4,
              background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
              border: 'none',
              boxShadow: '0 6px 20px rgba(99, 102, 241, 0.35)',
            }}
          >
            {isLoading ? 'Signing in...' : 'Sign In'}
          </Button>

          <Divider style={{ margin: '8px 0', borderColor: token.colorBorder }}>
            <span style={{ fontSize: 12, color: token.colorTextSecondary }}>Or continue with</span>
          </Divider>

          <Button
            size='large'
            shape='round'
            icon={<GoogleOutlined />}
            className={appStyle.full}
            onClick={handleGoogleLogin}
            loading={isLoading}
            style={{ height: 44, fontWeight: 600 }}
          >
            Continue with Google
          </Button>

          {appConfig.appType !== EAppType.EXTENSION && (
            <div style={{ textAlign: 'center', marginTop: 6, fontSize: 13.5 }}>
              <span style={{ color: token.colorTextSecondary }}>Don&apos;t have an account? </span>
              <Link to='/register' style={{ fontWeight: 700 }}>
                Create account
              </Link>
            </div>
          )}
        </Space>
      </form>
    </div>
  )
}
