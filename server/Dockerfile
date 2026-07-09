FROM node:24-alpine

WORKDIR /usr/src/app

COPY package*.json ./

RUN npm ci

COPY . .

# Generate Prisma Client during the build and fail if the schema is invalid.
RUN npm run prisma:generate

EXPOSE 3001

CMD [ "node", "index.js" ]
