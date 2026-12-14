import { lazy, Suspense, useEffect, useState } from 'react'
import { AppFrame, type Overlay } from './app/AppFrame'
import { Landing, Login, Onboarding } from './features/auth/AuthPages'
import { CoursePath, Home } from './features/courses/CoursePages'
import { CreateCourse, Generating, Interview, Proposal } from './features/courses/CreateCoursePages'
import { League, Profile, Settings } from './features/profile/ProfilePages'
import { Review, Sources } from './features/resources/ResourcePages'
import demo from './handoff/demo.json'
import { applyTheme, hasDemoSession, readTheme } from './shared/demo/session'

const Lesson = lazy(() => import('./features/learning/LessonPages').then(module => ({ default: module.Lesson })))
const LessonComplete = lazy(() => import('./features/learning/LessonPages').then(module => ({ default: module.LessonComplete })))
const Overlays = lazy(() => import('./app/Overlays').then(module => ({ default: module.Overlays })))

export default function App() {
  const pathname = window.location.pathname.replace(/\/$/, '') || '/'
  const [theme, setTheme] = useState(readTheme)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  const dark = theme === 'dark'
  const signedIn = hasDemoSession()
  const focused = pathname.startsWith('/lesson/')

  useEffect(() => { applyTheme(theme) }, [theme])

  if (pathname === '/') {
    if (!signedIn) return <Landing toggleTheme={toggleTheme} dark={dark} />
  }
  if (pathname === '/login' || !signedIn) return <Login />

  const courseId = /^\/course\/([^/]+)$/.exec(pathname)?.[1]
  const demoLessonPath = '/lesson/' + demo.lesson.id
  const screens: Record<string, React.ReactNode> = {
    '/': <Home />,
    '/onboarding': <Onboarding />,
    '/new': <CreateCourse />,
    '/new/source': <CreateCourse fromSource />,
    '/new/interview': <Interview />,
    '/new/proposal': <Proposal />,
    '/new/generating': <Generating />,
    '/sources': <Sources />,
    '/review': <Review />,
    '/league': <League />,
    '/profile': <Profile />,
    '/settings': <Settings dark={dark} toggleTheme={toggleTheme} openAvatar={() => setOverlay('avatar')} />,
    [demoLessonPath]: <Lesson openGlossary={() => setOverlay('glossary')} openTutor={() => setOverlay('tutor')} />,
    [demoLessonPath + '/complete']: <LessonComplete />,
  }

  return <>
    <AppFrame pathname={pathname} focused={focused} dark={dark} toggleTheme={toggleTheme} open={setOverlay}>
      <Suspense fallback={<p role="status">Đang tải…</p>}>
        {courseId ? <CoursePath courseId={courseId} openGlossary={() => setOverlay('glossary')} /> : screens[pathname] ?? <section className="preview-stack"><h1>Trang này chưa có trong bản demo</h1><a href="/">Về trang chủ</a></section>}
      </Suspense>
    </AppFrame>
    <Suspense fallback={null}>
      {overlay && <Overlays overlay={overlay} close={() => setOverlay(null)} />}
    </Suspense>
  </>
}
