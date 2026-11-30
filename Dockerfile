FROM python:3.11-slim

WORKDIR /app

# keyless offline speech fallback (no audio is stored; bytes are generated in memory)
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends espeak-ng && rm -rf /var/lib/apt/lists/*

# install Python deps first for layer caching
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# app code + plain JSON data (no database, no build step)
COPY app ./app
COPY static ./static
COPY data ./data
COPY tests ./tests
# data files are ALSO available at /data (app reads DATA_DIR, default ./data)
COPY data /data

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATA_DIR=/data

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
