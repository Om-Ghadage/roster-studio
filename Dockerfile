FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY roster.py server.py ./
COPY web ./web
ENV PORT=8000 ROSTER_DB=/data/roster.sqlite3
VOLUME /data
EXPOSE 8000
CMD ["sh", "-c", "gunicorn server:app --bind 0.0.0.0:${PORT} --workers 1 --threads 4"]
