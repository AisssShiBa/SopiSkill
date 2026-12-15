import demo from '../../handoff/demo.json'
import Icon from '../../handoff/Icon'
import { DemoNote, Progress } from '../../shared/ui/primitives'

const featuredCourse = demo.courseDetail
const recommendation = demo.learningPath.nextLesson

export function PreviewCoursePath({ courseId, openGlossary }: { courseId: string; openGlossary: () => void }) {
  const course = demo.courses.items.find(item => item.id === courseId)
  const { completed, total, percent } = featuredCourse.progress
  if (!course) return <section className="preview-stack"><h1>Không tìm thấy khóa học</h1><a href="/">Về trang chủ</a></section>
  if (course.id !== featuredCourse.id) return <section className="course-page preview-stack"><h1>{course.topic}</h1><Progress value={course.progress.percent} label="Tiến độ khóa mẫu" /><DemoNote>Gói demo có bài học tương tác trong khóa Kiến trúc Transformer &amp; Self-Attention từ gốc.</DemoNote><a href={'/course/' + featuredCourse.id}>Mở khóa có bài học demo</a></section>

  return <article className="course-page">
    <header className="course-head"><div>
      <p className="eyebrow">Khóa học xem thử</p><h1 className="course-topic">{featuredCourse.topic}</h1>
      <div className="course-progress-row"><Progress value={percent} label="Tiến độ khóa học" /><span className="course-progress-text">{percent}% · còn {total - completed}/{total}</span></div>
    </div>
    <div className="preview-chips"><button className="btn btn-secondary btn-lg" onClick={openGlossary}><Icon name="book" /> Thuật ngữ</button><a href={'/lesson/' + recommendation.lessonId} className="btn btn-light btn-lg course-resume"><Icon name="play" /> Tiếp tục</a></div></header>
    <a href="/sources" className="course-source-chip"><span className="course-source-glyph"><Icon name="file" /></span><span className="course-source-body"><span className="course-source-eyebrow">Nguồn của khóa học</span><strong className="course-source-title">{demo.sources.items[0].title}</strong></span></a>
    <div className="course-timeline">
      {featuredCourse.units.map((unit, unitIndex) => <section className="course-unit" key={unit.id}>
        <p className="eyebrow course-unit-eyebrow">Trang {unitIndex + 1} · đã xong {unit.lessons.filter(lesson => lesson.completed).length}/{unit.lessons.length}</p>
        <h2 className="course-unit-title">{unit.title}</h2><p className="course-unit-blurb">{unit.blurb}</p>
        <ol className="course-lessons">{unit.lessons.map((lesson) => <li key={lesson.id} className={'course-lesson is-' + lesson.state}>
          <div className="course-rail"><span className="course-rail-node">{lesson.state === 'done' ? <Icon name="check" /> : lesson.state === 'next' ? <Icon name="play" /> : <span className="course-rail-num">{lesson.orderIndex + 1}</span>}</span></div>
          {lesson.state === 'next' ? <div className="course-next-card"><p className="course-next-eyebrow">Học tiếp · ~{lesson.estimatedMinutes} phút · {recommendation.reason.message}</p><h3 className="course-next-title">{lesson.title}</h3><a className="course-next-cta" href={'/lesson/' + lesson.id}><Icon name="play" /> Bắt đầu bài học</a></div> : <div className="course-lesson-row"><div><span className="course-lesson-title">{lesson.title}</span><span className="course-lesson-meta">~{lesson.estimatedMinutes} phút · {lesson.completed ? 'Đã học' : 'Sẵn sàng'}</span></div></div>}
        </li>)}</ol>
        {unit.lessons.some(lesson => lesson.completed) && <a className="btn btn-secondary" href="/review">Tạo bài củng cố 3 phút</a>}
      </section>)}
    </div>
    <a className="course-nudge is-link" href="/review"><span className="course-nudge-title">{demo.courseMastery.reviewDueCount} thẻ đến hạn ôn</span><span className="course-nudge-sub">Ôn đúng lúc để điểm nắm kỹ năng không tụt</span></a>
    <details className="course-disclosure" open><summary>Bản đồ năng lực &amp; Trí nhớ (Open Learner Model)</summary><p className="caption muted">Năng lực và độ nhớ theo dữ liệu minh họa.</p><ul className="preview-list">
      {demo.courseMastery.items.map(skill => <li className="preview-row" key={skill.skillId}><div><strong>{skill.title}</strong><p className="caption muted">Năng lực P: {Math.round(skill.proficiencyScore * 100)}% · Độ nhớ R: {Math.round(skill.retrievability * 100)}%</p></div><span className="pill">{Math.round(skill.masteryScore * 100)}%</span></li>)}
    </ul></details>
    <details className="course-disclosure"><summary>Nguồn tham khảo ({demo.courseSources.total})</summary><a href="/sources">{demo.sources.items[0].title}</a></details>
    <DemoNote />
  </article>
}
