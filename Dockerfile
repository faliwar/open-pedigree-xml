FROM docker.io/library/node:22

WORKDIR /usr/src/app

COPY package*.json ./

RUN npm ci --include=dev && npm cache clean --force

COPY . .

RUN npm run build

# Copy static files into dist/ so serve can find them
RUN cp index.html manifest.webmanifest sw.js dist/ && cp -r assets public dist/

RUN npm install -g serve@14

EXPOSE 9000

CMD ["serve", "-s", "dist", "-l", "9000"]