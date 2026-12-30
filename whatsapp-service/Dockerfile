FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.js whatsappManager.js ./

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4050

EXPOSE 4050

CMD ["npm", "start"]
