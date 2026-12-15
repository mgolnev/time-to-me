FROM node:24-alpine
RUN apk add --no-cache su-exec
WORKDIR /app
COPY --chown=node:node server.mjs cloud-store.mjs cloud-api.mjs ./
COPY --chown=node:node dist/ ./dist/
COPY entrypoint.sh /entrypoint.sh
ENV DATA_DIR=/data/time-to-me
EXPOSE 8080
ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
CMD ["node", "server.mjs"]
