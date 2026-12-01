FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json build.mjs server.mjs check.mjs ./
COPY --chown=node:node src ./src
RUN node build.mjs && mkdir -p /app/data && chown node:node /app/data
USER node
ENV HOST=0.0.0.0 PORT=3000 DATA_DIR=/app/data
EXPOSE 3000
CMD ["node", "server.mjs"]
