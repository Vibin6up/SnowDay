-- D85, D97: the question level "K" for math and ELA, below 1. It is stored as 0. Only question levels get it: the grade a child
-- looks like (appearance_grade, users.self_grade) and the grade of a class stay 1 to 5.
-- Each check gets a new name, so that a half-applied file shows which tables are done.
ALTER TABLE users DROP CONSTRAINT ck_users_grades, ADD CONSTRAINT ck_users_levels CHECK ((self_grade IS NULL OR self_grade BETWEEN 1 AND 5) AND (frozen_q_math IS NULL OR frozen_q_math BETWEEN 0 AND 5) AND (frozen_q_ela IS NULL OR frozen_q_ela BETWEEN 0 AND 5));
ALTER TABLE class_settings DROP CONSTRAINT ck_class_settings_grades, ADD CONSTRAINT ck_class_settings_levels CHECK (appearance_grade BETWEEN 1 AND 5 AND q_grade_math BETWEEN 0 AND 5 AND q_grade_ela BETWEEN 0 AND 5);
ALTER TABLE student_settings DROP CONSTRAINT ck_student_settings_grades, ADD CONSTRAINT ck_student_settings_levels CHECK ((appearance_grade IS NULL OR appearance_grade BETWEEN 1 AND 5) AND (q_grade_math IS NULL OR q_grade_math BETWEEN 0 AND 5) AND (q_grade_ela IS NULL OR q_grade_ela BETWEEN 0 AND 5));
ALTER TABLE skill_standards DROP CONSTRAINT ck_skill_standards_grade, ADD CONSTRAINT ck_skill_standards_level CHECK (question_grade BETWEEN 0 AND 5);
ALTER TABLE skill_state DROP CONSTRAINT ck_skill_state_grade, ADD CONSTRAINT ck_skill_state_level CHECK (question_grade BETWEEN 0 AND 5);
ALTER TABLE answer_events DROP CONSTRAINT ck_ans_grade, ADD CONSTRAINT ck_ans_level CHECK (question_grade BETWEEN 0 AND 5);
ALTER TABLE daily_skill_stats DROP CONSTRAINT ck_dss_grade, ADD CONSTRAINT ck_dss_level CHECK (question_grade BETWEEN 0 AND 5);
ALTER TABLE level_suggestions DROP CONSTRAINT ck_sugg_grades, ADD CONSTRAINT ck_sugg_levels CHECK (from_grade BETWEEN 0 AND 5 AND to_grade BETWEEN 0 AND 5);
