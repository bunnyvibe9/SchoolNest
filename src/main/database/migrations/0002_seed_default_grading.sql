-- Backfill the existing single-school installation. UUIDs generated with crypto.randomUUID().
-- Fresh installations have no school yet; SetupService inserts the same default ranges later.
INSERT INTO grading_scheme (id, school_id, name, description, active, created_at, updated_at)
SELECT '9b79d61f-1d84-4a23-bb98-4ab4ba5f475a', id, 'เกณฑ์มาตรฐาน 8 ระดับ', 'ช่วงคะแนนรวมขอบล่าง ไม่รวมขอบบน ยกเว้น 100 คะแนน', 1,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM school ORDER BY created_at, id LIMIT 1;
--> statement-breakpoint
INSERT INTO grading_scheme_item (id, grading_scheme_id, min_score, max_score, grade, grade_point, sort_order)
SELECT '22abd0ae-0d1b-4ee8-898e-60b0ecc6ebaf', id, 80, 100, 'A', 4, 0 FROM grading_scheme WHERE id = '9b79d61f-1d84-4a23-bb98-4ab4ba5f475a'
UNION ALL SELECT 'cf7de789-8e6c-4ae2-818d-ba0f72ef58cf', id, 75, 80, 'B+', 3.5, 1 FROM grading_scheme WHERE id = '9b79d61f-1d84-4a23-bb98-4ab4ba5f475a'
UNION ALL SELECT '30550107-07d9-46c3-b806-927f1b3b6a67', id, 70, 75, 'B', 3, 2 FROM grading_scheme WHERE id = '9b79d61f-1d84-4a23-bb98-4ab4ba5f475a'
UNION ALL SELECT '63983c99-b396-46b1-98aa-bb21d3bab624', id, 65, 70, 'C+', 2.5, 3 FROM grading_scheme WHERE id = '9b79d61f-1d84-4a23-bb98-4ab4ba5f475a'
UNION ALL SELECT 'ccccb68f-b0dc-491d-a930-799d278f07de', id, 60, 65, 'C', 2, 4 FROM grading_scheme WHERE id = '9b79d61f-1d84-4a23-bb98-4ab4ba5f475a'
UNION ALL SELECT 'e5b37046-8563-4489-8d4e-080be7351e21', id, 55, 60, 'D+', 1.5, 5 FROM grading_scheme WHERE id = '9b79d61f-1d84-4a23-bb98-4ab4ba5f475a'
UNION ALL SELECT '2d82b789-3368-4ca2-b829-2c5b0bf7c026', id, 50, 55, 'D', 1, 6 FROM grading_scheme WHERE id = '9b79d61f-1d84-4a23-bb98-4ab4ba5f475a'
UNION ALL SELECT '6590de74-3352-4586-a276-a028373dbd95', id, 0, 50, 'F', 0, 7 FROM grading_scheme WHERE id = '9b79d61f-1d84-4a23-bb98-4ab4ba5f475a';
