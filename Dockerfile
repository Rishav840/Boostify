# Node 22 LTS (Node 20 is end-of-life)
FROM node:22-alpine
RUN apk add --no-cache openssl

EXPOSE 3000

WORKDIR /app

ENV NODE_ENV=production

# The lockfile includes the discount function's workspace, so its package.json must be there too
COPY package.json package-lock.json* ./
COPY extensions/bundle-discount/package.json ./extensions/bundle-discount/

RUN npm ci --omit=dev && npm cache clean --force

COPY . .

RUN npm run build

CMD ["npm", "run", "docker-start"]
