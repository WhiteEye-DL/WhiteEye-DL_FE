# 화면을 빌드해 nginx로 내준다. /api · /ws · /prom은 같은 주소에서 BE · Prometheus로 전달한다(nginx.conf.template).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_GRAFANA_URL=http://localhost:3000
ENV VITE_GRAFANA_URL=$VITE_GRAFANA_URL
RUN npm run build

FROM nginx:1.29-alpine
ENV WHITEEYE_API=api:8000 \
    WHITEEYE_PROMETHEUS=prometheus:9090
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=6 CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
