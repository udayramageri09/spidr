# syntax=docker/dockerfile:1

# ---- build: compile the Vite production bundle ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Vite inlines import.meta.env.VITE_API_URL into the built JS at compile time,
# so this has to be a build arg, not a runtime environment variable -- changing
# it means rebuilding the image, not just restarting the container.
ARG VITE_API_URL=http://localhost:4000/api
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# ---- production: static files served by nginx ----
FROM nginx:1.27-alpine AS production
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
