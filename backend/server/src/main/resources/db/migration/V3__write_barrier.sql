CREATE TABLE IF NOT EXISTS blog_write_barrier (
    id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY
) ENGINE=InnoDB;
INSERT IGNORE INTO blog_write_barrier(id) VALUES('main');
