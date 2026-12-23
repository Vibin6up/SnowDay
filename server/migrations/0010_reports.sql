-- P-25: two narrow indexes for the teacher's reports. Everything else a report reads is reached by a key that is there already.
-- Questions a child left without an answer are in no daily total, so they are counted from the answers themselves.
ALTER TABLE answer_events ADD KEY ix_ans_missed (class_id, no_answer, local_day);
-- "Only this game": the daily totals by skill do not know the game, so this too is counted from the answers.
ALTER TABLE answer_events ADD KEY ix_ans_class_game (class_id, game_id, local_day);
