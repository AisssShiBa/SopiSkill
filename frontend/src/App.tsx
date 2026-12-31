import { lazy, Suspense, useEffect, useState } from 'react'
import { AppFrame, type Overlay } from './app/AppFrame'
import { Login, Onboarding } from './features/auth/AuthPages'
import { navigateTo } from './shared/navigation'
import { useAuth } from './features/auth/auth-context'
import { CoursePath, Home } from './features/courses/CoursePages'
import { GenerationForm, GenerationJob } from './features/courses/GenerationPages'
import { DraftCourse } from './features/courses/DraftCourse'
import { CourseLesson, LessonResults, type TutorContext } from './features/learning/CourseLesson'
import { ReviewPage } from './features/learning/ReviewPage'
import { PreviewCoursePath } from './features/courses/PreviewCoursePath'
import { CreateCourse, Generating, Interview, Proposal } from './features/courses/CreateCoursePages'
import { League, Profile, Settings } from './features/profile/ProfilePages'
import { Sources } from './features/resources/ResourcePages'
import demo from './handoff/demo.json'
import { applyTheme, readTheme } from './shared/demo/session'

const Lesson = lazy(() => import('./features/learning/LessonPages').then(module => ({ default: module.Lesson })))
const LessonComplete = lazy(() => import('./features/learning/LessonPages').then(module => ({ default: module.LessonComplete })))
const Overlays = lazy(() => import('./app/Overlays').then(module => ({ default: module.Overlays })))

export default function App() {
  const [location, setLocation] = useState(() => ({
    pathname: window.location.pathname.replace(/\/$/, '') || '/',
    search: window.location.search,
  }))
  const { pathname, search } = location
  const [theme, setTheme] = useState(readTheme)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [tutorContext, setTutorContext] = useState<TutorContext | undefined>(undefined)
  const auth = useAuth()
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  const dark = theme === 'dark'
  const focused = pathname.startsWith('/lesson/')

  useEffect(() => { applyTheme(theme) }, [theme])
  useEffect(() => {
    const updatePath = () => {
      setLocation({
        pathname: window.location.pathname.replace(/\/$/, '') || '/',
        search: window.location.search,
      })
      setOverlay(null)
    }
    const handleLinkClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return
      }
      const target = event.target instanceof Element ? event.target.closest('a') : null
      if (!target || target.target || target.hasAttribute('download')) return
      const href = target.getAttribute('href')
      if (!href || href.startsWith('#')) return
      const url = new URL(target.href, window.location.href)
      if (url.origin !== window.location.origin) return
      event.preventDefault()
      const nextPath = (url.pathname.replace(/\/$/, '') || '/') + url.search
      navigateTo(nextPath)
      window.scrollTo(0, 0)
    }
    window.addEventListener('popstate', updatePath)
    document.addEventListener('click', handleLinkClick)
    return () => {
      window.removeEventListener('popstate', updatePath)
      document.removeEventListener('click', handleLinkClick)
    }
  }, [])

  useEffect(() => {
    if (auth.status === 'loading') return
    if (auth.status === 'anonymous' && pathname !== '/login') {
      auth.rememberRequestedPath(pathname + search)
      navigateTo('/login')
    } else if (auth.status === 'authenticated' && pathname === '/login') {
      navigateTo(auth.consumeRequestedPath())
    }
  }, [auth, pathname, search])

  if (auth.status === 'loading') {
    return <p className="auth-loading" role="status">Đang kiểm tra phiên…</p>
  }
  if (auth.status === 'anonymous') {
    return pathname === '/login' ? <Login /> : <p className="auth-loading" role="status">Đang chuyển đến trang đăng nhập…</p>
  }
  if (pathname === '/login') return <p className="auth-loading" role="status">Đang chuyển đến trang chủ…</p>

  const jobId = /^\/new\/generating\/([^/]+)$/.exec(pathname)?.[1]
  const courseId = /^\/course\/([^/]+)$/.exec(pathname)?.[1]
  const lessonId = /^\/lesson\/([^/]+)$/.exec(pathname)?.[1]
  const completedId = /^\/lesson\/([^/]+)\/complete$/.exec(pathname)?.[1]
  const demoLessonPath = '/lesson/' + demo.lesson.id
  const screens: Record<string, React.ReactNode> = {
    '/': <Home />,
    '/onboarding': <Onboarding />,
    '/new': auth.user && <CreateCourse key={auth.user.id} userId={auth.user.id} />,
    '/new/quick': auth.user && <GenerationForm key={auth.user.id} userId={auth.user.id} />,
    '/new/draft': <DraftCourse />,
    '/preview/new': auth.user && <CreateCourse key={auth.user.id} userId={auth.user.id} />,
    '/new/source': auth.user && <Sources userId={auth.user.id} />,
    '/new/interview': auth.user && <Interview key={`${auth.user.id}${search}`} userId={auth.user.id} />,
    '/new/proposal': <Proposal />,
    '/new/generating': <Generating />,
    '/sources': auth.user && <Sources userId={auth.user.id} />,
    '/review': (
      <ReviewPage
        openTutor={context => {
          setTutorContext(context)
          setOverlay('tutor')
        }}
      />
    ),
    '/league': <League />,
    '/profile': <Profile user={auth.user} />,
    '/settings': <Settings dark={dark} toggleTheme={toggleTheme} openAvatar={() => setOverlay('avatar')} />,
    [demoLessonPath]: <Lesson openGlossary={() => setOverlay('glossary')} openTutor={() => { setTutorContext(undefined); setOverlay('tutor') }} />,
    [demoLessonPath + '/complete']: <LessonComplete />,
  }

  const routeCourseId = courseId && !demo.courses.items.some(item => item.id === courseId) ? courseId : undefined

  let screen = screens[pathname]
  if (completedId && !screen) {
    screen = <LessonResults lessonId={completedId} />
  } else if (jobId) {
    screen = <GenerationJob key={jobId} jobId={jobId} />
  } else if (courseId) {
    screen = demo.courses.items.some(item => item.id === courseId)
      ? <PreviewCoursePath courseId={courseId} openGlossary={() => setOverlay('glossary')} />
      : <CoursePath courseId={courseId} />
  } else if (lessonId && pathname !== demoLessonPath) {
    screen = (
      <CourseLesson
        key={`${lessonId}${search}`}
        lessonId={lessonId}
        openTutor={context => {
          setTutorContext(context)
          setOverlay('tutor')
        }}
      />
    )
  }

  return <>
    <AppFrame
      pathname={pathname}
      focused={focused}
      dark={dark}
      toggleTheme={toggleTheme}
      open={nextOverlay => {
        if (nextOverlay === 'globalTutor') {
          setTutorContext(routeCourseId ? { courseId: routeCourseId } : undefined)
        }
        setOverlay(nextOverlay)
      }}
      user={auth.user}
    >
      <Suspense fallback={<p role="status">Đang tải…</p>}>
        {screen ?? (
          <section className="card preview-stack">
            <h1>Không tìm thấy trang này</h1>
            <p className="muted">Đường dẫn không tồn tại hoặc đã thay đổi.</p>
            <div><a className="btn btn-light" href="/">Về trang chủ</a></div>
          </section>
        )}
      </Suspense>
    </AppFrame>
    <Suspense fallback={null}>
      {overlay && auth.user && (
        <Overlays
          overlay={overlay}
          close={() => setOverlay(null)}
          user={auth.user}
          tutorContext={tutorContext}
        />
      )}
    </Suspense>
  </>
}
