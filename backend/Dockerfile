FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

# Where the ClamAV container listens (see deploy/sagarmanthan-clamav.container).
# docker-compose.yml and the server's env file can still override these.
ENV CLAMD_HOST=sagarmanthan-clamav \
    CLAMD_PORT=3310

EXPOSE 3000

CMD ["node", "server.js"]
