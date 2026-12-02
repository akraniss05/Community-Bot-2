FROM python:3.12-slim-bookworm

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    TZ=Europe/Berlin

WORKDIR /app

# Keep dependencies cached independently of bot changes. Include time-zone data
# for weekly order numbering and scheduled jobs.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 10001 novalab \
    && useradd --system --uid 10001 --gid novalab --no-create-home --shell /usr/sbin/nologin novalab

COPY bot/requirements.txt ./bot/requirements.txt
RUN pip install --no-cache-dir -r bot/requirements.txt

COPY main.py ./main.py
COPY bot/*.py ./bot/

USER 10001:10001
STOPSIGNAL SIGINT
CMD ["python", "main.py"]
