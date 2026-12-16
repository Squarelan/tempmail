# ============================================================
# Postfix 收件容器 - 多阶段构建内置 Go LMTP 常驻守护进程
# ============================================================
FROM golang:1.23-alpine AS lmtpd-builder

WORKDIR /build
COPY postfix/go.mod postfix/go.sum* ./
RUN go mod tidy && go mod download
COPY postfix/mail-receiver-lmtpd.go ./
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /build/mail-receiver-lmtpd .

# ==================== 运行阶段 ====================
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive
ENV TZ=Asia/Shanghai

RUN apt-get update && apt-get install -y --no-install-recommends \
    postfix \
    curl \
    jq \
    openssl \
    ca-certificates \
    tzdata \
    && rm -rf /var/lib/apt/lists/*

COPY --from=lmtpd-builder /build/mail-receiver-lmtpd /usr/local/bin/mail-receiver-lmtpd
COPY postfix/main.cf /etc/postfix/main.cf
COPY postfix/master.cf /etc/postfix/master.cf
COPY postfix/entrypoint.sh /entrypoint.sh

RUN sed -i 's/\r$//' /entrypoint.sh /etc/postfix/main.cf /etc/postfix/master.cf \
    && chmod +x /usr/local/bin/mail-receiver-lmtpd /entrypoint.sh \
    && touch /etc/postfix/virtual_domains

EXPOSE 25

CMD ["/entrypoint.sh"]
