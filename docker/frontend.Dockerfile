# Build the React application.
FROM node:22-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# Serve the application and forward API requests to the backend container.
FROM nginx:stable-alpine
# Links the image published to GitHub Container Registry to this repository.
LABEL org.opencontainers.image.source="https://github.com/Anishpandey00/ssp-web"

COPY docker/nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
