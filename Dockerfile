FROM node:24-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

FROM base AS build
RUN npm run build

FROM nginx:alpine AS web
COPY --from=build /app/out /usr/share/nginx/html

FROM base AS worker
ENV DATA_DIR=/data MODEL_DIR=/models ROTATE=1
CMD ["sh", "-c", "while true; do npm run --silent worker || true; sleep $((60 - $(date +%s) % 60)); done"]
