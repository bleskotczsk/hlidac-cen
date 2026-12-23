FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server server
COPY public public
COPY spustit.sh ./
ENV NODE_ENV=production DATA_DIR=/data
EXPOSE 3000
CMD ["sh","spustit.sh"]
