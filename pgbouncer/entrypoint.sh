#!/bin/sh
set -eu

# 从环境变量动态生成 PgBouncer 配置与用户认证文件，消除硬编码
DB_NAME="${POSTGRES_DB:-tempmail}"
DB_USER="${POSTGRES_USER:-tempmail}"
DB_PASS="${POSTGRES_PASSWORD:-}"
POOL_MODE="${PGBOUNCER_POOL_MODE:-transaction}"
MAX_CLIENT_CONN="${PGBOUNCER_MAX_CLIENT_CONN:-2000}"
DEFAULT_POOL_SIZE="${PGBOUNCER_DEFAULT_POOL_SIZE:-50}"
MIN_POOL_SIZE="${PGBOUNCER_MIN_POOL_SIZE:-10}"
RESERVE_POOL_SIZE="${PGBOUNCER_RESERVE_POOL_SIZE:-20}"
MAX_PREPARED_STATEMENTS="${PGBOUNCER_MAX_PREPARED_STATEMENTS:-100}"

# 转义 userlist.txt 中的双引号（PgBouncer 规范用 "" 表示字面引号）
ESCAPED_USER=$(printf '%s' "$DB_USER" | sed 's/"/""/g')
ESCAPED_PASS=$(printf '%s' "$DB_PASS" | sed 's/"/""/g')

PGBOUNCER_AUTH_FILE="/tmp/userlist.txt"
PGBOUNCER_INI_FILE="/tmp/pgbouncer.ini"

umask 077
printf '"%s" "%s"\n' "$ESCAPED_USER" "$ESCAPED_PASS" > "$PGBOUNCER_AUTH_FILE"

cat > "$PGBOUNCER_INI_FILE" <<EOF
[databases]
${DB_NAME} = host=postgres port=5432 dbname=${DB_NAME} auth_user=${DB_USER}

[pgbouncer]
listen_addr = 0.0.0.0
listen_port = 6432
auth_type = scram-sha-256
auth_file = ${PGBOUNCER_AUTH_FILE}
pool_mode = ${POOL_MODE}
max_client_conn = ${MAX_CLIENT_CONN}
default_pool_size = ${DEFAULT_POOL_SIZE}
min_pool_size = ${MIN_POOL_SIZE}
reserve_pool_size = ${RESERVE_POOL_SIZE}
reserve_pool_timeout = 3
max_prepared_statements = ${MAX_PREPARED_STATEMENTS}
server_lifetime = 3600
server_idle_timeout = 600
server_connect_timeout = 5
server_login_retry = 1
query_timeout = 30
query_wait_timeout = 30
client_idle_timeout = 0
log_connections = 0
log_disconnections = 0
log_pooler_errors = 1
stats_period = 60
admin_users = ${DB_USER}
EOF

exec pgbouncer "$PGBOUNCER_INI_FILE"
