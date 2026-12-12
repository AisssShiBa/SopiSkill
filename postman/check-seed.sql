-- Chạy trên database demo mới, trước khi mở Postman.
SELECT
    (SELECT count(*) FROM users) AS users,
    (SELECT count(*) FROM courses) AS courses,
    (SELECT count(*) FROM lessons) AS lessons,
    (SELECT count(*) FROM skills) AS skills,
    (SELECT count(*) FROM skill_mapping_versions) AS mappings,
    (SELECT count(*) FROM skill_prerequisites) AS edges,
    (SELECT count(*) FROM questions) AS questions,
    (SELECT count(*) FROM question_versions) AS versions,
    (SELECT count(*) FROM question_skills) AS question_skills;

SELECT c.status, l.position, l.title
FROM courses c
JOIN lessons l ON l.course_id = c.id
WHERE c.title = '[DEMO] Danh sách liên kết đơn trong C++'
ORDER BY l.position;

SELECT
    (SELECT count(*) FROM quiz_attempts) AS attempts,
    (SELECT count(*) FROM learning_events) AS events,
    (SELECT count(*) FROM learner_skill_states) AS states,
    (SELECT count(*) FROM policy_decisions) AS decisions;
