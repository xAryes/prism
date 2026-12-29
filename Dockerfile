# Prism in a container:  docker compose up -d   then http://localhost:3800
FROM node:24-alpine
WORKDIR /app
COPY package.json referrals.json LICENSE NOTICE.md ./
COPY server ./server
COPY public ./public
RUN mkdir /data && chown node:node /data
ENV HOST=0.0.0.0 PRISM_DATA=/data
USER node
VOLUME /data
EXPOSE 3800
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO /dev/null http://127.0.0.1:3800/api/health || exit 1
CMD ["node", "server/index.mjs"]
