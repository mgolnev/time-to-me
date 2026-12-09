FROM node:24-alpine
RUN apk add --no-cache su-exec
WORKDIR /app
COPY --chown=node:node app/server.mjs app/cloud-store.mjs app/cloud-api.mjs ./
COPY --chown=node:node app/dist/ ./dist/
COPY app/entrypoint.sh /entrypoint.sh
ENV DATA_DIR=/data/time-to-me
EXPOSE 8080
ENTRYPOINT ["/bin/sh", "/entrypoint.sh"]
CMD ["node", "server.mjs"]
