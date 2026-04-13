FROM golang:1.22-alpine AS builder
WORKDIR /app
COPY go.mod ./
RUN go mod download
COPY . .
RUN go build -o pms-simulator .

FROM alpine:3.19
WORKDIR /app
COPY --from=builder /app/pms-simulator .
EXPOSE 8080
CMD ["./pms-simulator"]
