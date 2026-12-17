FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN mkdir -p data dist && chown -R node:node data dist
USER node
ENV HOST=0.0.0.0 PORT=4173
EXPOSE 4173
VOLUME /app/data
CMD ["npm","start"]
