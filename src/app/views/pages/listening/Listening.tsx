import { useDispatch, useSelector } from '@/core/hooks'
import { usePrompt } from '@/helpers/hooks'
import { tracksApi } from '@/services/firebase'
import { firebaseAuthService } from '@/services/firebase/authService'
import { listeningAction } from '@/store/reducers/listening.reducer'
import appStyle from '@/style/appStyle.module.scss'
import { Tags } from '@/views/components'
import { PageTitle } from '@/views/components/pageTitle/PageTitle'
import { LiveTranscript, TrackList, TranscriptVocabTabs, Widget } from '@/views/features'
import { Col, Row, Space, theme, Typography } from 'antd'
import { useEffect } from 'react'

export const Listening = () => {
  const { token } = theme.useToken()
  const { message } = usePrompt()
  const dispatch = useDispatch()
  const { currentTrack, tracks } = useSelector((state) => state.listening)

  // Fetch tracks when user is authenticated
  useEffect(() => {
    const unsubscribe = firebaseAuthService.onAuthStateChanged((user) => {
      user ? fetchTracks() : dispatch(listeningAction.setTracks([]))
    })

    return () => unsubscribe()
  }, [])

  const fetchTracks = async () => {
    try {
      const response = await tracksApi.getTracks({
        page: 1,
        size: 100,
        orderBy: 'created_date',
        order: 'DESC',
      })

      if (response.isSuccess && response.content) {
        dispatch(listeningAction.setTracks(response.content))
      } else {
        message({ type: 'error', content: response.message || 'Failed to fetch tracks' })
      }
    } catch (error: any) {
      message({ type: 'error', content: error.message || 'Error fetching tracks' })
    }
  }

  return (
    <>
      <div className={appStyle.container}>
        <PageTitle content={'Listening'} />

        <Row gutter={[token.size, token.size]}>
          <Col span={24} md={16}>
            <Space direction={'vertical'} size={token.size} className={`${appStyle.full}`}>
              <Widget>
                <Typography.Title level={4} style={{ color: token.colorPrimary, margin: 0 }}>
                  {tracks.findIndex((t) => t.id === currentTrack?.id) !== -1
                    ? tracks.find((t) => t.id === currentTrack?.id)?.title
                    : 'No track selected'}
                </Typography.Title>

                <div
                  className={appStyle.article}
                  dangerouslySetInnerHTML={{
                    __html: currentTrack?.description || 'No description available',
                  }}
                />

                {currentTrack?.tags && currentTrack?.tags?.length > 0 && (
                  <Tags label={'Tags'} searchBy={'tags'} tags={currentTrack?.tags} />
                )}

                {currentTrack?.relation && currentTrack?.relation?.length > 0 && (
                  <Tags label={'Relation'} tags={currentTrack?.relation} />
                )}
              </Widget>

              {/* Classification of transcript into words, phrases, collocations by difficulty A1 -> C2 */}
              <Widget>
                <TranscriptVocabTabs
                  track={currentTrack}
                  transcript={currentTrack?.transcript || ''}
                />
              </Widget>
            </Space>
          </Col>

          <Col span={24} md={8}>
            <Space direction={'vertical'} size={token.size} className={`${appStyle.full}`}>
              <Widget styles={{ wrapper: { padding: 0, borderRadius: 4 } }}>
                <TrackList />
              </Widget>

              <Widget styles={{ wrapper: { padding: 0, borderRadius: 4 } }}>
                <LiveTranscript />
              </Widget>
            </Space>
          </Col>
        </Row>
      </div>
    </>
  )
}

export default Listening
