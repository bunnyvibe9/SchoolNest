ALTER TABLE `audit_log` ADD `school_id` text REFERENCES school(id);--> statement-breakpoint
CREATE INDEX `audit_log_school_created` ON `audit_log` (`school_id`,`created_at`,`id`);--> statement-breakpoint
-- Actor school is immutable through the application. Never guess ownership for
-- unidentified system events or school-target events whose actor disagrees.
UPDATE audit_log SET school_id = CASE
  WHEN entity_type = 'school' THEN (
    SELECT s.id FROM school s WHERE s.id = audit_log.entity_id
      AND (audit_log.user_id IS NULL OR EXISTS (
        SELECT 1 FROM app_user u WHERE u.id = audit_log.user_id AND u.school_id = s.id
      ))
  )
  ELSE (SELECT u.school_id FROM app_user u WHERE u.id = audit_log.user_id)
END;
