# EduTrack: one container = FastAPI API + built Vite SPA (same origin, no CORS setup)

# 1) Build the frontend
FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json ./
COPY shared ./shared
COPY public ./public
COPY src ./src
RUN npm run build

# 2) Python runtime
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend ./backend
COPY shared ./shared
COPY --from=web /app/dist ./dist
WORKDIR /app/backend
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port \"$PORT\" --workers 1"]
