FROM python:3.12-slim

# Solo la Sala Online: el server.py completo es del MacBook (X11, systemd) y no corre en la nube.
WORKDIR /app
COPY online_server.py online.html panas_net.js ./

ENV PORT=19870
EXPOSE 19870

CMD ["python", "online_server.py"]
