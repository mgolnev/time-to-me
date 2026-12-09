FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node server.mjs ./
COPY --chown=node:node dist/ ./dist/
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
