FROM node:24-alpine

WORKDIR /app

ENV NODE_ENV=production
ENV NODE_OPTIONS=--dns-result-order=ipv4first

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY scripts ./scripts
USER node
HEALTHCHECK --interval=30s --timeout=3s --start-period=120s CMD node src/healthcheck.js

CMD ["node", "src/index.js"]
