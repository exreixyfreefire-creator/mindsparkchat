FROM python:3.11-slim AS builder
RUN apt-get update && apt-get install -y --no-install-recommends g++ gcc cmake make libssl-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY backend/cpp_pdf_engine ./cpp_pdf_engine
COPY backend/c_watchdog ./c_watchdog
RUN cmake -S cpp_pdf_engine -B cpp_pdf_engine/build && cmake --build cpp_pdf_engine/build --config Release
RUN make -C c_watchdog

FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends libssl3 curl ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/python_core/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/python_core ./python_core
COPY --from=builder /build/cpp_pdf_engine/build/pdf_sanitizer /app/bin/pdf_sanitizer
COPY --from=builder /build/c_watchdog/lumina_watchdog /app/bin/lumina_watchdog
ENV CPP_PDF_SANITIZER_BIN=/app/bin/pdf_sanitizer
EXPOSE 8000
CMD ["/app/bin/lumina_watchdog", "uvicorn", "main:app", "--app-dir", "/app/python_core", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
