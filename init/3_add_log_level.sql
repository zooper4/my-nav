-- Add level column to nav_logs with default 'info'
ALTER TABLE nav_logs ADD COLUMN level VARCHAR(10) DEFAULT 'info' COMMENT '日志等级: info/warn/error' AFTER action;

-- Add indexes for filtering
ALTER TABLE nav_logs ADD INDEX idx_logs_action (action);
ALTER TABLE nav_logs ADD INDEX idx_logs_create_time (create_time);
ALTER TABLE nav_logs ADD INDEX idx_logs_level (level);
