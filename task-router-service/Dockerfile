FROM node:18-alpine

WORKDIR /app

COPY package*.json ./

RUN npm install

# Build TypeScript
RUN npm run build

# Remove dev dependencies
RUN npm install --production

EXPOSE 3001

CMD ["npm", "start"]
