FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8787

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src

USER node

EXPOSE 8787

CMD ["node", "src/server.mjs"]
