-- Creates a second, throwaway schema for integration tests (M2+), separate from
-- MYSQL_DATABASE's dev schema so running the test suite never truncates dev data.
-- NOTE: Compose only interpolates ${VARS} inside docker-compose.yml itself, never
-- inside a mounted file like this one -- the username below is hardcoded to match
-- .env.example's MYSQL_USER. If you change MYSQL_USER, update this file too.
CREATE DATABASE IF NOT EXISTS spidr_test;
GRANT ALL PRIVILEGES ON spidr_test.* TO 'spidr_app'@'%';
FLUSH PRIVILEGES;
