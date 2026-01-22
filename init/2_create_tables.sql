CREATE TABLE IF NOT EXISTS nav_links (
  id BIGINT AUTO_INCREMENT PRIMARY KEY NOT NULL COMMENT '主键ID',
  title VARCHAR(255) NOT NULL COMMENT '网站标题名称',
  url TEXT NOT NULL COMMENT '网站访问URL',
  icon TEXT DEFAULT NULL COMMENT '网站图标路径或URL（如favicon）',
  category_id BIGINT COMMENT '所属网站分类ID',
  clicks INT DEFAULT 0 COMMENT '访问点击次数',
  create_time DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME DEFAULT CURRENT_TIMESTAMP 
    ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间'
) ENGINE=InnoDB COMMENT='导航网站链接表';


CREATE TABLE IF NOT EXISTS nav_users (
  id BIGINT AUTO_INCREMENT PRIMARY KEY NOT NULL COMMENT '用户ID',
  username VARCHAR(100) NOT NULL COMMENT '登录用户名',
  password VARCHAR(255) NOT NULL COMMENT '密码哈希值',
  salt VARCHAR(255) COMMENT '密码盐值',
  create_time DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time DATETIME DEFAULT CURRENT_TIMESTAMP 
    ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  UNIQUE KEY uk_username (username)
) ENGINE=InnoDB COMMENT='后台管理用户表';


-- CREATE TABLE IF NOT EXISTS nav_daily_clicks (
--   link_id BIGINT NOT NULL,
--   date DATE NOT NULL,
--   count INT DEFAULT 0,
--   create_time DATETIME DEFAULT CURRENT_TIMESTAMP,
--   PRIMARY KEY (link_id, date)
-- ) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS nav_requests (
  id BIGINT AUTO_INCREMENT PRIMARY KEY NOT NULL COMMENT '申请记录ID',
  applicant VARCHAR(100) NOT NULL COMMENT '申请人姓名',
  phone VARCHAR(20) NOT NULL COMMENT '申请人联系电话',
  title VARCHAR(255) NOT NULL COMMENT '申请网站名称',
  url TEXT NOT NULL COMMENT '申请网站URL',
  category_id BIGINT COMMENT '申请的网站分类ID',
  description TEXT COMMENT '网站描述或备注说明',
  create_time DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '申请时间',
  status VARCHAR(20) DEFAULT 'pending' COMMENT '审核状态（pending/approved/rejected）'
) ENGINE=InnoDB COMMENT='网站收录申请表';


CREATE TABLE IF NOT EXISTS nav_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY NOT NULL COMMENT '日志ID',
  user_id BIGINT COMMENT '操作用户ID',
  username VARCHAR(100) COMMENT '操作用户名',
  action VARCHAR(100) COMMENT '操作类型（如新增、修改、删除）',
  details TEXT COMMENT '操作详情说明',
  ip VARCHAR(45) COMMENT '操作来源IP地址（支持IPv6）',
  create_time DATETIME DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
  INDEX idx_logs_user_id (user_id)
) ENGINE=InnoDB COMMENT='后台操作日志表';


CREATE TABLE nav_categories (
  id bigint NOT NULL AUTO_INCREMENT COMMENT '分类ID',
  category varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '分类名称',
  visibility tinyint(1) DEFAULT 1 COMMENT '是否可见（true显示，false隐藏）',
  description text COLLATE utf8mb4_unicode_ci COMMENT '分类描述',
  create_time datetime DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  update_time datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  sort_order int DEFAULT 0 COMMENT '分类排序顺序，数值越小越靠前',
  isRecommend int NOT NULL DEFAULT 1 COMMENT '是否常用推荐(0否,1是)',
  PRIMARY KEY (id),
  UNIQUE KEY uk_category (category)
) ENGINE=InnoDB AUTO_INCREMENT=20 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='网站分类表';
