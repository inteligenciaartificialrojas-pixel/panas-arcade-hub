FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY server.py index.html online.html mando.html shooter4p.html ./

ENV PORT=19870
EXPOSE 19870

CMD ["python", "server.py"]
