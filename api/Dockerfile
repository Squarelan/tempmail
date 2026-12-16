# ============================================================
# Go API 多阶段构建 - 依赖缓存优化 + 非 root 运行
# ============================================================
FROM golang:1.23-alpine AS builder

WORKDIR /build

# 优先复制 go.mod / go.sum 以最大化利用 Docker 依赖层缓存
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /build/api-server ./cmd/api

# ==================== 运行阶段 ====================
FROM alpine:3.20

RUN apk --no-cache add ca-certificates tzdata \
    && addgroup -S appgroup \
    && adduser -S appuser -G appgroup \
    && mkdir -p /data \
    && chown -R appuser:appgroup /data

ENV TZ=Asia/Shanghai

COPY --from=builder /build/api-server /usr/local/bin/api-server

USER appuser

EXPOSE 8080

CMD ["api-server"]
