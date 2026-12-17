import {
  EyeInvisibleOutlined,
  EyeTwoTone,
  GoogleOutlined,
  LockOutlined,
  MailOutlined,
  PictureOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { Button, Col, Divider, Input, Row, Space, theme } from 'antd'
import { Controller, useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { appConfig, EAppType } from '@/config/appConfig'
import { useFirebaseAuth } from '@/core/hooks'
import { IUser } from '@/models/user.model'
import { initRegisterForm } from '@/services/registerForm'
import appStyle from '@/style/appStyle.module.scss'

export const RegisterForm = ({ showBanner = true }) => {
  const { token } = theme.useToken()

  const {
    register: registerUser,
    loginWithGoogle,
    errorMsg,
    isLoading: firebaseLoading,
    authError,
    isRegistered,
    registerSuccess,
    registerMsg,
    setIsRegistered,
  } = useFirebaseAuth({})

  const { control, handleSubmit, watch } = useForm<IUser>({
    defaultValues: initRegisterForm,
    reValidateMode: 'onChange',
    mode: 'all',
  })

  const handleOk = async (data: IUser) => {
    await registerUser(data)
  }

  const handleGoogleLogin = async () => {
    await loginWithGoogle()
  }

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: token.colorTextSecondary,
    marginBottom: 6,
  }

  return (
    <div
      style={{
        width: 580,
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
            Create Account
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: token.colorTextSecondary }}>
            Start building your personal English mastery studio
          </p>
        </div>
      )}

      {!isRegistered && (
        <form onSubmit={handleSubmit(handleOk)}>
          <Space direction='vertical' size={14} className={appStyle.full}>
            <div>
              <label style={labelStyle}>Email</label>
              <Controller
                name='email'
                rules={{ required: 'Email is required' }}
                control={control}
                render={({ field: { onChange, value }, fieldState: { error } }) => (
                  <>
                    <Input
                      size='large'
                      prefix={<MailOutlined style={{ color: token.colorTextSecondary }} />}
                      value={value}
                      onChange={onChange}
                      placeholder='name@example.com'
                      status={error ? 'error' : ''}
                    />
                    {error && (
                      <span style={{ color: token.colorError, fontSize: 12 }}>{error.message}</span>
                    )}
                  </>
                )}
              />
            </div>

            <Row gutter={[12, 12]}>
              <Col xs={24} md={12}>
                <label style={labelStyle}>Password</label>
                <Controller
                  name='password'
                  control={control}
                  rules={{ required: 'Password is required' }}
                  render={({ field: { onChange, value }, fieldState: { error } }) => (
                    <>
                      <Input.Password
                        size='large'
                        prefix={<LockOutlined style={{ color: token.colorTextSecondary }} />}
                        value={value}
                        onChange={onChange}
                        placeholder='Password'
                        status={error ? 'error' : ''}
                        iconRender={(visible) =>
                          visible ? <EyeTwoTone /> : <EyeInvisibleOutlined />
                        }
                      />
                      {error && (
                        <span style={{ color: token.colorError, fontSize: 12 }}>
                          {error.message}
                        </span>
                      )}
                    </>
                  )}
                />
              </Col>

              <Col xs={24} md={12}>
                <label style={labelStyle}>Confirm Password</label>
                <Controller
                  name='cpassword'
                  rules={{
                    required: 'Confirm password is required',
                    validate: (value) => value === watch('password') || 'Passwords do not match',
                  }}
                  control={control}
                  render={({ field: { onChange, value }, fieldState: { error } }) => (
                    <>
                      <Input.Password
                        size='large'
                        prefix={<LockOutlined style={{ color: token.colorTextSecondary }} />}
                        value={value}
                        onChange={onChange}
                        placeholder='Confirm password'
                        status={error ? 'error' : ''}
                        iconRender={(visible) =>
                          visible ? <EyeTwoTone /> : <EyeInvisibleOutlined />
                        }
                      />
                      {error && (
                        <span style={{ color: token.colorError, fontSize: 12 }}>
                          {error.message}
                        </span>
                      )}
                    </>
                  )}
                />
              </Col>
            </Row>

            <Row gutter={[12, 12]}>
              <Col xs={24} md={12}>
                <label style={labelStyle}>First Name</label>
                <Controller
                  name='firstName'
                  rules={{ required: 'First name is required' }}
                  control={control}
                  render={({ field: { onChange, value }, fieldState: { error } }) => (
                    <>
                      <Input
                        size='large'
                        prefix={<UserOutlined style={{ color: token.colorTextSecondary }} />}
                        value={value}
                        onChange={onChange}
                        placeholder='First name'
                        status={error ? 'error' : ''}
                      />
                      {error && (
                        <span style={{ color: token.colorError, fontSize: 12 }}>
                          {error.message}
                        </span>
                      )}
                    </>
                  )}
                />
              </Col>

              <Col xs={24} md={12}>
                <label style={labelStyle}>Last Name</label>
                <Controller
                  name='lastName'
                  rules={{ required: 'Last name is required' }}
                  control={control}
                  render={({ field: { onChange, value }, fieldState: { error } }) => (
                    <>
                      <Input
                        size='large'
                        prefix={<UserOutlined style={{ color: token.colorTextSecondary }} />}
                        value={value}
                        onChange={onChange}
                        placeholder='Last name'
                        status={error ? 'error' : ''}
                      />
                      {error && (
                        <span style={{ color: token.colorError, fontSize: 12 }}>
                          {error.message}
                        </span>
                      )}
                    </>
                  )}
                />
              </Col>
            </Row>

            <div>
              <label style={labelStyle}>Photo URL (Optional)</label>
              <Controller
                control={control}
                name='photoURL'
                render={({ field: { onChange, value } }) => (
                  <Input
                    size='large'
                    prefix={<PictureOutlined style={{ color: token.colorTextSecondary }} />}
                    value={value}
                    onChange={onChange}
                    placeholder='https://...'
                  />
                )}
              />
            </div>

            {(authError || errorMsg) && (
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
              loading={firebaseLoading}
              style={{
                height: 44,
                fontWeight: 700,
                marginTop: 4,
                background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)',
                border: 'none',
                boxShadow: '0 6px 20px rgba(99, 102, 241, 0.35)',
              }}
            >
              {firebaseLoading ? 'Creating account...' : 'Create Account'}
            </Button>

            <Divider style={{ margin: '8px 0', borderColor: token.colorBorder }}>
              <span style={{ fontSize: 12, color: token.colorTextSecondary }}>
                Or register with
              </span>
            </Divider>

            <Button
              size='large'
              shape='round'
              icon={<GoogleOutlined />}
              className={appStyle.full}
              onClick={handleGoogleLogin}
              loading={firebaseLoading}
              style={{ height: 44, fontWeight: 600 }}
            >
              Continue with Google
            </Button>

            {appConfig.appType !== EAppType.EXTENSION && (
              <div style={{ textAlign: 'center', marginTop: 6, fontSize: 13.5 }}>
                <span style={{ color: token.colorTextSecondary }}>Already have an account? </span>
                <Link to='/login' style={{ fontWeight: 700 }}>
                  Sign in
                </Link>
              </div>
            )}
          </Space>
        </form>
      )}

      {isRegistered && registerSuccess && (
        <div className='text-center' style={{ padding: '12px 0' }}>
          <p style={{ fontSize: 15 }}>
            {registerMsg} <Link to='/login'>Log in</Link>
          </p>
        </div>
      )}

      {isRegistered && !registerSuccess && (
        <div className='text-center' style={{ padding: '12px 0' }}>
          <p style={{ fontSize: 15 }}>
            {registerMsg}{' '}
            <Link to='/register' onClick={() => setIsRegistered(false)}>
              Retry
            </Link>
          </p>
        </div>
      )}
    </div>
  )
}
