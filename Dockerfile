FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src/ ./src/
COPY knowledge/ ./knowledge/
RUN npm run build

FROM node:20-alpine
# docker CLI: used when QWEN_MODE=container (docker run against mounted /var/run/docker.sock)
RUN apk add --no-cache docker-cli
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY --from=build /app/dist/ ./dist/
COPY --from=build /app/knowledge/ ./knowledge/
EXPOSE 3000
CMD ["node", "dist/index.js"]
